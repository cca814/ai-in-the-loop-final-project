// Browser adapter for the existing project API. No Firebase SDK or credentials.
export class ApiError extends Error {
  constructor(code) { super(code); this.code = code; }
}

/** @param {string} path @param {RequestInit} [options] @param {typeof fetch} [fetchImpl] */
export async function apiRequest(path, options = {}, fetchImpl = fetch) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 290_000);
  try {
    const response = await fetchImpl(path, { ...options, cache: 'no-store', signal: controller.signal });
    if (!response.ok) {
      let detail;
      try { detail = await response.json(); } catch { /* Never display arbitrary server text. */ }
      const known = ['not_configured', 'invalid_model_output', 'invalid_report', 'invalid_request', 'request_too_large',
        'invalid_slides', 'render_not_configured', 'render_busy', 'render_failed'];
      const code = known.includes(detail?.error) ? detail.error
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

/** @param {string} path @param {RequestInit} [options] @param {typeof fetch} [fetchImpl] */
export async function apiJson(path, options = {}, fetchImpl = fetch) {
  try { return await (await apiRequest(path, options, fetchImpl)).json(); }
  catch (error) { if (error instanceof ApiError) throw error; throw new ApiError('invalid_response'); }
}

export function jsonBody(value) {
  return { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(value) };
}

/** @param {typeof fetch} [fetchImpl] */
export async function listProjects(fetchImpl = fetch) {
  const result = await apiJson('/api/projects', {}, fetchImpl);
  if (!result || !Array.isArray(result.projects)) throw new ApiError('invalid_response');
  const projects = result.projects.map(project => {
    if (!project || typeof project.id !== 'string' || !/^[a-z0-9][a-z0-9-]{1,62}$/.test(project.id) ||
        typeof project.name !== 'string' || !project.name.trim()) throw new ApiError('invalid_response');
    return { id: project.id, name: project.name };
  });
  if (new Set(projects.map(project => project.id)).size !== projects.length) throw new ApiError('invalid_response');
  return projects;
}

// Read only the current snapshot; history size does not affect this workflow.
export async function loadProjectState(projectId, fetchImpl = fetch) {
  if (!/^[a-z0-9][a-z0-9-]{1,62}$/.test(projectId)) throw new ApiError('invalid_request');
  const state = await apiJson('/api/projects/' + encodeURIComponent(projectId) + '/state', {}, fetchImpl);
  if (!state || state.project_id !== projectId ||
      typeof state.event_id !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(state.event_id) ||
      typeof state.source_commit_sha !== 'string' || !/^[0-9a-f]{40}$/.test(state.source_commit_sha) ||
      typeof state.updated_at !== 'string' || !Number.isFinite(Date.parse(state.updated_at)) ||
      typeof state.content !== 'string' || !state.content.trim() ||
      typeof state.project_name !== 'string' || !state.project_name.trim() ||
      typeof state.repository?.full_name !== 'string' || !state.repository.full_name.trim() ||
      !Number.isInteger(state.pull_request?.number) || state.pull_request.number < 1) throw new ApiError('invalid_response');
  return state;
}
