// Browser adapter for the existing project API. No Firebase SDK or credentials.
import type { WorkspaceProject, WorkspaceSnapshot, WorkspaceState } from './workspace-types.ts';

// The adapter only passes a URL string and RequestInit to the injected fetch.
type ApiFetch = (path: string, options: RequestInit) => Promise<Response>;

const PROJECT_ID = /^[a-z0-9][a-z0-9-]{1,62}$/;
const EVENT_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;

export const HISTORY_LIMIT = 200; // Matches the existing GET /states API cap.
export const STATE_READ_CONCURRENCY = 4;
// Apply the existing request deadline to the entire range, not to each batch.
export const STATE_RANGE_TIMEOUT_MS = 290_000;
// A browser/request-size guard, not an estimate of a provider's token budget.
export const MAX_REPORT_INPUT_BYTES = 1_000_000;

export class ApiError extends Error {
  readonly code: string;

  constructor(code: string) { super(code); this.code = code; }
}

export async function apiRequest(path: string, options: RequestInit = {}, fetchImpl: ApiFetch = fetch): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 290_000);
  const signal = options.signal
    ? AbortSignal.any([controller.signal, options.signal])
    : controller.signal;
  try {
    const response = await fetchImpl(path, { ...options, cache: 'no-store', signal });
    if (!response.ok) {
      let detail: unknown;
      try { detail = await response.json(); } catch { /* Never display arbitrary server text. */ }
      const known = ['not_configured', 'invalid_model_output', 'invalid_report', 'invalid_request', 'request_too_large',
        'invalid_slides', 'render_not_configured', 'render_busy', 'render_failed'];
      const serverCode = isRecord(detail) ? detail.error : undefined;
      const code = typeof serverCode === 'string' && known.includes(serverCode) ? serverCode
        : response.status === 429 ? 'rate_limited' : response.status === 404 ? 'not_found' : 'unavailable';
      throw new ApiError(code);
    }
    // Read under the same deadline; a server may send headers then stall.
    const reader = response.body?.getReader();
    const chunks = [];
    let total = 0;
    try {
      if (reader) for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.length;
        if (total > 50_000_000) { await reader.cancel(); throw new ApiError('request_too_large'); }
        chunks.push(value);
      }
    } finally { reader?.releaseLock(); }
    return new Response(new Blob(chunks), { status: response.status, headers: response.headers });
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError('unavailable');
  } finally { clearTimeout(timer); }
}

export async function apiJson(path: string, options: RequestInit = {}, fetchImpl: ApiFetch = fetch): Promise<unknown> {
  try { return await (await apiRequest(path, options, fetchImpl)).json(); }
  catch (error) { if (error instanceof ApiError) throw error; throw new ApiError('invalid_response'); }
}

export function jsonBody(value: unknown): RequestInit {
  return { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(value) };
}

export async function listProjects(fetchImpl: ApiFetch = fetch): Promise<WorkspaceProject[]> {
  const result = await apiJson('/api/projects', {}, fetchImpl);
  if (!isRecord(result) || !Array.isArray(result.projects)) throw new ApiError('invalid_response');
  const projects = result.projects.map((project: unknown) => {
    if (!isRecord(project) || typeof project.id !== 'string' || !/^[a-z0-9][a-z0-9-]{1,62}$/.test(project.id) ||
        typeof project.name !== 'string' || !project.name.trim()) throw new ApiError('invalid_response');
    return { id: project.id, name: project.name };
  });
  if (new Set(projects.map(project => project.id)).size !== projects.length) throw new ApiError('invalid_response');
  return projects;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function jsonByteLength(value: unknown): number {
  return new TextEncoder().encode(JSON.stringify(value)).byteLength;
}

function isValidSnapshot(snapshot: unknown): snapshot is WorkspaceSnapshot & Record<string, unknown> {
  if (!isRecord(snapshot)) return false;

  const validEventId = typeof snapshot.event_id === 'string' && EVENT_ID.test(snapshot.event_id);
  const validCommit = typeof snapshot.source_commit_sha === 'string' && /^[0-9a-f]{40}$/.test(snapshot.source_commit_sha);
  const validTime = typeof snapshot.updated_at === 'string' && Number.isFinite(Date.parse(snapshot.updated_at));
  const pullRequest = snapshot.pull_request;
  const validPullRequest = isRecord(pullRequest) && typeof pullRequest.number === 'number' && Number.isInteger(pullRequest.number) &&
    pullRequest.number > 0 && isNonEmptyString(pullRequest.title);

  return validEventId && validCommit && validTime && validPullRequest;
}

function checkState(state: unknown, projectId: string): WorkspaceState {
  if (!isValidSnapshot(state) || state.project_id !== projectId) {
    throw new ApiError('invalid_response');
  }

  const hasContent = isNonEmptyString(state.content);
  const hasProjectInfo = isNonEmptyString(state.project_name) &&
    isRecord(state.repository) && isNonEmptyString(state.repository.full_name);

  if (!hasContent || !hasProjectInfo) {
    throw new ApiError('invalid_response');
  }
  return state as WorkspaceState;
}

export async function loadProjectState(projectId: string, fetchImpl: ApiFetch = fetch): Promise<WorkspaceState> {
  if (!PROJECT_ID.test(projectId)) throw new ApiError('invalid_request');

  const path = '/api/projects/' + encodeURIComponent(projectId) + '/state';
  const state = await apiJson(path, {}, fetchImpl);
  return checkState(state, projectId);
}

// History contains metadata only. Fetch Markdown when the selected range is used.
export async function listProjectStates(projectId: string, fetchImpl: ApiFetch = fetch): Promise<WorkspaceSnapshot[]> {
  if (!PROJECT_ID.test(projectId)) throw new ApiError('invalid_request');

  const path = '/api/projects/' + encodeURIComponent(projectId) + '/states';
  const result = await apiJson(path, {}, fetchImpl);
  const validEnvelope = isRecord(result) && result.project_id === projectId &&
    Array.isArray(result.snapshots) && typeof result.truncated === 'boolean';

  if (!validEnvelope) throw new ApiError('invalid_response');
  if (result.truncated) throw new ApiError('history_truncated');

  const snapshots = result.snapshots as unknown[];
  if (snapshots.length === 0 || snapshots.length > HISTORY_LIMIT) {
    throw new ApiError('invalid_response');
  }

  const seenIds = new Set();
  let previousTime = -Infinity;
  for (const snapshot of snapshots) {
    if (!isValidSnapshot(snapshot)) throw new ApiError('invalid_response');

    const time = Date.parse(snapshot.updated_at);
    if (time < previousTime || seenIds.has(snapshot.event_id)) {
      throw new ApiError('invalid_response');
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

  if (!matchesSnapshot) throw new ApiError('invalid_response');
  return state;
}

export async function loadStateRange(projectId: string, snapshots: unknown, fetchImpl: ApiFetch = fetch): Promise<WorkspaceState[]> {
  const validRange = Array.isArray(snapshots) && snapshots.length > 0 &&
    snapshots.length <= HISTORY_LIMIT && snapshots.every(isValidSnapshot);
  if (!PROJECT_ID.test(projectId) || !validRange) {
    throw new ApiError('invalid_request');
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
        if (totalBytes > MAX_REPORT_INPUT_BYTES) {
          throw new ApiError('request_too_large');
        }
        return state;
      }));
      states.push(...batch);
    }
    controller.signal.throwIfAborted();
    return states;
  } catch (error) {
    // Stop sibling requests too; never return a partially loaded range.
    controller.abort();
    if (error instanceof ApiError) throw error;
    throw new ApiError('unavailable');
  } finally {
    clearTimeout(timer);
  }
}

export function checkReportInputSize(input: unknown): void {
  if (jsonByteLength(input) > MAX_REPORT_INPUT_BYTES) {
    throw new ApiError('request_too_large');
  }
}
