// Browser adapter for the existing project API. No Firebase SDK or credentials.
import { checkReportInputSize, jsonByteLength, isRecord } from '../lib/json-utils.ts';
import { PROJECT_ID, HISTORY_LIMIT } from '../lib/state-rules.ts';
import { isValidSnapshot, checkState } from '../lib/state-response-validation.ts';
import { ReportError } from './workspace-errors.ts';
import type { WorkspaceProject, WorkspaceSnapshot, WorkspaceState } from './workspace-types.ts';

// The adapter only passes a URL string and RequestInit to the injected fetch.
type ApiFetch = (path: string, options: RequestInit) => Promise<Response>;

export const STATE_READ_CONCURRENCY = 4;
// Apply the existing request deadline to the entire range, not to each batch.
export const STATE_RANGE_TIMEOUT_MS = 290_000;

// Error codes the API returns that the page has a message for. Any other failure
// is reported by its status, never as a problem with the data.
const SERVER_ERRORS = ['not_configured', 'invalid_model_output', 'invalid_report', 'invalid_request',
  'request_too_large', 'invalid_slides', 'render_not_configured', 'render_busy', 'render_failed', 'rate_limited',
  'authentication_failed', 'billing_error', 'permission_denied', 'report_changed'] as const;

export async function responseError(response: Response): Promise<ReportError> {
  let detail: unknown;
  try { detail = await response.json(); } catch { /* Never display arbitrary server text. */ }
  const serverCode = isRecord(detail) ? detail.error : undefined;
  const code = SERVER_ERRORS.find(code => code === serverCode)
    ?? (response.status === 429 ? 'rate_limited' : response.status === 404 ? 'not_found' : 'unavailable');
  return new ReportError(code);
}

export async function apiRequest(path: string, options: RequestInit = {}, fetchImpl: ApiFetch = fetch): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 290_000);
  const signal = options.signal
    ? AbortSignal.any([controller.signal, options.signal])
    : controller.signal;
  try {
    const response = await fetchImpl(path, { ...options, cache: 'no-store', signal });
    if (!response.ok) throw await responseError(response);
    // Read under the same deadline; a server may send headers then stall.
    const reader = response.body?.getReader();
    const chunks = [];
    let total = 0;
    try {
      if (reader) for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.length;
        if (total > 50_000_000) { await reader.cancel(); throw new ReportError('request_too_large'); }
        chunks.push(value);
      }
    } finally { reader?.releaseLock(); }
    return new Response(new Blob(chunks), { status: response.status, headers: response.headers });
  } catch (error) {
    if (error instanceof ReportError) throw error;
    throw new ReportError('unavailable');
  } finally { clearTimeout(timer); }
}

export async function apiJson(path: string, options: RequestInit = {}, fetchImpl: ApiFetch = fetch): Promise<unknown> {
  try { return await (await apiRequest(path, options, fetchImpl)).json(); }
  catch (error) { if (error instanceof ReportError) throw error; throw new ReportError('invalid_response'); }
}

export async function listProjects(fetchImpl: ApiFetch = fetch): Promise<WorkspaceProject[]> {
  const result = await apiJson('/api/projects', {}, fetchImpl);
  if (!isRecord(result) || !Array.isArray(result.projects)) throw new ReportError('invalid_response');
  const projects = result.projects.map((project: unknown) => {
    if (!isRecord(project) || typeof project.id !== 'string' || !PROJECT_ID.test(project.id) ||
        typeof project.name !== 'string' || !project.name.trim()) throw new ReportError('invalid_response');
    return { id: project.id, name: project.name, hasReport: project.report === true, hasSlide: project.slide === true };
  });
  if (new Set(projects.map(project => project.id)).size !== projects.length) throw new ReportError('invalid_response');
  return projects;
}

export async function loadProjectState(projectId: string, fetchImpl: ApiFetch = fetch): Promise<WorkspaceState> {
  if (!PROJECT_ID.test(projectId)) throw new ReportError('invalid_request');

  const path = '/api/projects/' + encodeURIComponent(projectId) + '/state';
  const state = await apiJson(path, {}, fetchImpl);
  return checkState(state, projectId);
}

// History contains metadata only. Fetch Markdown when the selected range is used.
export async function listProjectStates(projectId: string, fetchImpl: ApiFetch = fetch): Promise<WorkspaceSnapshot[]> {
  if (!PROJECT_ID.test(projectId)) throw new ReportError('invalid_request');

  const path = '/api/projects/' + encodeURIComponent(projectId) + '/states';
  const result = await apiJson(path, {}, fetchImpl);
  const validEnvelope = isRecord(result) && result.project_id === projectId &&
    Array.isArray(result.snapshots) && typeof result.truncated === 'boolean';

  if (!validEnvelope) throw new ReportError("invalid_response");

  const snapshots = result.snapshots as unknown[];
  if (snapshots.length === 0 || snapshots.length > HISTORY_LIMIT) {
    throw new ReportError('invalid_response');
  }

  const seenIds = new Set();
  let previousTime = -Infinity;
  for (const snapshot of snapshots) {
    if (!isValidSnapshot(snapshot)) throw new ReportError('invalid_response');

    const time = Date.parse(snapshot.updated_at);
    if (time < previousTime || seenIds.has(snapshot.event_id)) {
      throw new ReportError('invalid_response');
    }
    seenIds.add(snapshot.event_id);
    previousTime = time;
  }
  return snapshots as WorkspaceSnapshot[];
}

async function readSnapshot(projectId: string, snapshot: WorkspaceSnapshot, fetchImpl: ApiFetch, signal: AbortSignal): Promise<WorkspaceState> {
  const path = '/api/projects/' + encodeURIComponent(projectId) +
    '/states/' + encodeURIComponent(snapshot.event_id);
  const state = checkState(await apiJson(path, { signal }, fetchImpl), projectId);
  const matchesSnapshot = state.event_id === snapshot.event_id &&
    state.updated_at === snapshot.updated_at &&
    state.source_commit_sha === snapshot.source_commit_sha &&
    state.pull_request.number === snapshot.pull_request.number;

  if (!matchesSnapshot) throw new ReportError('invalid_response');
  return state;
}

export async function loadRangeStates(projectId: string, snapshots: unknown, fetchImpl: ApiFetch = fetch): Promise<WorkspaceState[]> {
  const validRange = Array.isArray(snapshots) && snapshots.length > 0 &&
    snapshots.length <= HISTORY_LIMIT && snapshots.every(isValidSnapshot);
  if (!PROJECT_ID.test(projectId) || !validRange) {
    throw new ReportError('invalid_request');
  }

  const range = snapshots as WorkspaceSnapshot[];
  const states: WorkspaceState[] = [];
  let totalBytes = 0;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), STATE_RANGE_TIMEOUT_MS);

  try {
    // Limit concurrent reads while keeping the final States in timeline order.
    for (let index = 0; index < range.length; index += STATE_READ_CONCURRENCY) {
      controller.signal.throwIfAborted();
      const batchSnapshots = range.slice(index, index + STATE_READ_CONCURRENCY);
      const batch = await Promise.all(batchSnapshots.map(async snapshot => {
        const state = await readSnapshot(projectId, snapshot, fetchImpl, controller.signal);
        totalBytes += jsonByteLength(state);
        const sizeError = checkReportInputSize(totalBytes);
        if (sizeError) throw new ReportError(sizeError);
        return state;
      }));
      states.push(...batch);
    }
    controller.signal.throwIfAborted();
    return states;
  } catch (error) {
    // Stop sibling requests too; never return a partially loaded range.
    controller.abort();
    if (error instanceof ReportError) throw error;
    throw new ReportError('unavailable');
  } finally {
    clearTimeout(timer);
  }
}

export async function generateReport(
  project_id: string,
  brief: string,
  from_event_id: string,
  to_event_id: string,
): Promise<string> {
  if (!project_id || !from_event_id || !to_event_id || !brief) {
    throw new ReportError("invalid_request");
  }

  const response = await fetch(
    `/api/projects/${encodeURIComponent(project_id)}/report/generate`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        brief: brief,
        from_event_id: from_event_id,
        to_event_id: to_event_id,
      }),
    },
  );

  if (!response.ok) {
    throw await responseError(response);
  }

  const result = await response.json();

  if (!result.report) {
    throw new ReportError("invalid_response");
  }

  return result.report;
}

export async function getReport(project_id: string): Promise<string> {
  if (!project_id) {
    throw new ReportError("invalid_request");
  }

  const response = await fetch(
    `/api/projects/${encodeURIComponent(project_id)}/report`,
  );

  if (!response.ok) {
    throw new ReportError("not_found");
  }

  const result = await response.json();

  if (!result.report) {
    throw new ReportError("not_found");
  }

  return result.report;
}

export async function updateReport(project_id: string, report: string) {
  if (!project_id || !report) {
    throw new ReportError("invalid_request");
  }

  const response = await fetch(
    `/api/projects/${encodeURIComponent(project_id)}/report`,
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ report: report }),
    },
  );

  if (!response.ok) {
    throw await responseError(response);
  }

  return;
}

export async function generateSlide(project_id: string) {
  if (!project_id) {
    throw new ReportError("invalid_request");
  }

  const response = await fetch(
    `/api/projects/${encodeURIComponent(project_id)}/slide/generate`,
    { method: "POST" },
  );

  if (!response.ok) {
    throw await responseError(response);
  }

  return;
}

export async function downloadSlide(project_id: string, type: "pptx" | "zip") {
  if (!project_id || !type) {
    throw new ReportError("invalid_request");
  }

  const response = await fetch(
    `/api/projects/${encodeURIComponent(project_id)}/slide/export?format=${encodeURIComponent(type)}`,
  );

  if (!response.ok) {
    throw new ReportError(
      response.status === 404 ? "not_found" : "unavailable",
    );
  }

  return response.blob();
}
