import test from 'node:test';
import assert from 'node:assert/strict';
import { listProjects, loadProjectState, listProjectStates, loadRangeStates, apiJson,
  generateReport, generateSlide, updateReport,
  STATE_READ_CONCURRENCY,
  STATE_RANGE_TIMEOUT_MS } from '../app/api-client.ts';
import { checkReportInputSize, MAX_REPORT_INPUT_BYTES } from '../lib/json-utils.ts';
import { HISTORY_LIMIT, keepNewest } from '../lib/state-rules.ts';
import { ReportError } from '../app/workspace-errors.ts';
import { states } from './fixtures/states.ts';
import type { WorkspaceSnapshot } from '../app/workspace-types.ts';
test('maps report and slide availability and allows an empty project list', async () => {
  const projects = [
    { id: 'demo-app', name: 'Demo App', report: true, slide: true },
    { id: 'report-only', name: 'Report Only', report: true, slide: false },
    { id: 'new-app', name: 'New App', report: false, slide: false },
    { id: 'legacy-app', name: 'Legacy App' },
  ];
  assert.deepEqual(await listProjects(async path => {
    assert.equal(path, '/api/projects');
    return Response.json({ projects: projects.map(project => ({ ...project, current_state_id: 'event-1' })) });
  }), [
    { id: 'demo-app', name: 'Demo App', hasReport: true, hasSlide: true },
    { id: 'report-only', name: 'Report Only', hasReport: true, hasSlide: false },
    { id: 'new-app', name: 'New App', hasReport: false, hasSlide: false },
    { id: 'legacy-app', name: 'Legacy App', hasReport: false, hasSlide: false },
  ]);
  assert.deepEqual(await listProjects(async () => Response.json({ projects: [] })), []);
});

test('project listing rejects malformed or duplicate records and never substitutes fixtures on failure', async () => {
  const project = { id: 'demo-app', name: 'Demo App' };
  for (const value of [null, {}, { projects: null }, { projects: [null] },
    { projects: [{ ...project, id: '../invalid' }] }, { projects: [{ ...project, name: '' }] },
    { projects: [project, project] }]) {
    await assert.rejects(listProjects(async () => Response.json(value)), error => error instanceof ReportError && error.code === 'invalid_response');
  }
  await assert.rejects(listProjects(async () => new Response('private details', { status: 500 })),
    error => error instanceof ReportError && error.code === 'unavailable' && !error.message.includes('private'));
});

test('loads the current State in one request without reading history', async () => {
  const paths: string[] = [];
  const state = states.at(-1);
  assert.ok(state);
  const result = await loadProjectState(state.project_id, async path => {
    paths.push(path);
    return Response.json(state);
  });
  assert.deepEqual(result, state);
  assert.deepEqual(paths, ['/api/projects/' + state.project_id + '/state']);
});

test('current State rejects invalid identity or fields before use', async () => {
  let calls = 0;
  await assert.rejects(loadProjectState('../invalid', async () => { calls++; throw new Error('Must not fetch'); }), error => error instanceof ReportError && error.code === 'invalid_request');
  assert.equal(calls, 0);
  const state = states.at(-1);
  assert.ok(state);
  for (const value of [null, {}, { ...state, project_id: 'other-project' }, { ...state, content: '' },
    { ...state, event_id: '../invalid' }, { ...state, source_commit_sha: 'invalid' },
    { ...state, updated_at: 'invalid' }, { ...state, project_name: '' },
    { ...state, repository: null }, { ...state, pull_request: null }]) {
    await assert.rejects(loadProjectState(state.project_id, async () => Response.json(value)), error => error instanceof ReportError && error.code === 'invalid_response');
  }
});

test('current State failures never retry or fall back to old snapshots', async () => {
  for (const status of [404, 500]) {
    let calls = 0;
    await assert.rejects(loadProjectState(states[0].project_id, async path => {
      calls++;
      assert.ok(path.endsWith('/state'));
      return new Response('private details', { status });
    }), error => error instanceof ReportError && error.code === (status === 404 ? 'not_found' : 'unavailable') && !error.message.includes('private'));
    assert.equal(calls, 1);
  }
});

test('raw API error bodies and malformed JSON are not exposed', async () => {
  await assert.rejects(apiJson('/api/projects', {}, async () => new Response('private stack', { status: 500 })),
    error => error instanceof ReportError && error.code === 'unavailable' && !error.message.includes('private'));
  for (const code of ['private stack', 'popup_blocked']) {
    await assert.rejects(apiJson('/api/projects', {}, async () => Response.json({ error: code }, { status: 500 })),
      error => error instanceof ReportError && error.code === 'unavailable');
  }
  await assert.rejects(apiJson('/api/projects', {}, async () => Response.json({ error: 'not_configured' }, { status: 500 })),
    error => error instanceof ReportError && error.code === 'not_configured');
  await assert.rejects(apiJson('/api/projects', {}, async () => new Response('invalid JSON')), error => error instanceof ReportError && error.code === 'invalid_response');
});

test('report and slide calls show the error code the server sent, not a data problem', async context => {
  const answer = (body: string | object, status: number) => context.mock.method(globalThis, 'fetch',
    async () => typeof body === 'string' ? new Response(body, { status }) : Response.json(body, { status }));
  const rejectsWith = (call: Promise<unknown>, code: string) =>
    assert.rejects(call, error => error instanceof ReportError && error.code === code);
  const report = () => generateReport('demo-app', 'brief', 'gh-run-1', 'gh-run-2');

  for (const code of ['authentication_failed', 'billing_error', 'permission_denied', 'not_configured']) {
    answer({ error: code }, 500);
    await rejectsWith(report(), code);
  }
  answer({ error: 'rate_limited' }, 429);
  await rejectsWith(report(), 'rate_limited');
  answer('private stack', 500);
  await rejectsWith(report(), 'unavailable');
  answer({ error: 'invalid_report', details: ['report must be non-empty text'] }, 400);
  await rejectsWith(updateReport('demo-app', 'text'), 'invalid_report');
  answer({ error: 'invalid_model_output', details: [] }, 502);
  await rejectsWith(generateSlide('demo-app'), 'invalid_model_output');
  answer({ error: 'report_changed' }, 409);
  await rejectsWith(generateSlide('demo-app'), 'report_changed');
});

const snapshotOf = ({ event_id, updated_at, source_commit_sha, pull_request }: WorkspaceSnapshot) =>
  ({ event_id, updated_at, source_commit_sha, pull_request });

test('timeline reads metadata without fetching historical Markdown', async () => {
  const snapshots = states.map(snapshotOf);
  const result = await listProjectStates(states[0].project_id, async path => {
    assert.equal(path, `/api/projects/${states[0].project_id}/states`);
    return Response.json({ project_id: states[0].project_id, snapshots, truncated: false });
  });
  assert.deepEqual(result, snapshots);
});

test('timeline accepts a truncated history, which holds the newest States', async () => {
  const snapshots = states.map(snapshotOf);
  const result = await listProjectStates(states[0].project_id,
    async () => Response.json({ project_id: states[0].project_id, snapshots, truncated: true }));
  assert.deepEqual(result, snapshots);
});

test('keepNewest keeps the newest States, oldest first, including the latest', () => {
  const ids = (n: number) => Array.from({ length: n }, (_, i) => i + 1);
  // The route reads HISTORY_LIMIT + 1 States to detect truncation; the extra one is the oldest.
  assert.deepEqual(keepNewest(ids(HISTORY_LIMIT + 1)), ids(HISTORY_LIMIT + 1).slice(1));
  assert.equal(keepNewest(ids(HISTORY_LIMIT + 1)).at(-1), HISTORY_LIMIT + 1);
  assert.equal(keepNewest(ids(HISTORY_LIMIT + 1)).length, HISTORY_LIMIT);
  assert.deepEqual(keepNewest(ids(HISTORY_LIMIT)), ids(HISTORY_LIMIT));
  assert.deepEqual(keepNewest(ids(3)), [1, 2, 3]);
  assert.deepEqual(keepNewest([]), []);
  assert.deepEqual(keepNewest(ids(5), 2), [4, 5]);
});

test('timeline rejects unordered, duplicate and malformed metadata', async () => {
  const snapshots = states.map(snapshotOf);
  const valid = { project_id: states[0].project_id, snapshots, truncated: false };
  for (const data of [null, {}, { ...valid, project_id: 'other-project' }, { ...valid, snapshots: [] },
    { ...valid, snapshots: [...snapshots].reverse() }, { ...valid, snapshots: [snapshots[0], snapshots[0]] },
    ...[null, { ...snapshots[0], event_id: '../invalid' }, { ...snapshots[0], updated_at: 'invalid' },
      { ...snapshots[0], source_commit_sha: 'invalid' }, { ...snapshots[0], pull_request: null },
      { ...snapshots[0], pull_request: { ...snapshots[0].pull_request, title: '' } }]
      .map(value => ({ ...valid, snapshots: [value] }))]) {
    await assert.rejects(listProjectStates(valid.project_id, async () => Response.json(data)), error => error instanceof ReportError && error.code === 'invalid_response');
  }
});

test('range selection includes the starting State and the latest, in timeline order', async () => {
  for (const start of [0, 1]) {
    const expected = states.slice(start);
    const paths: string[] = [];
    const result = await loadRangeStates(states[0].project_id, expected.map(snapshotOf), async path => {
      paths.push(path);
      return Response.json(states.find(state => path.endsWith('/' + state.event_id)));
    });
    assert.deepEqual(result, expected);
    assert.deepEqual(paths, expected.map(state => `/api/projects/${state.project_id}/states/${state.event_id}`));
  }
});

test('range loading rejects missing or mismatched States instead of returning a partial range', async () => {
  const state = states[0];
  const snapshots = [snapshotOf(state)];
  for (const value of [{ ...state, event_id: 'wrong-event' }, { ...state, project_id: 'other-project' },
    { ...state, content: '' }, { ...state, updated_at: states[1].updated_at },
    { ...state, source_commit_sha: 'a'.repeat(40) }, { ...state, pull_request: { ...state.pull_request, number: 9999 } }]) {
    await assert.rejects(loadRangeStates(state.project_id, snapshots, async () => Response.json(value)),
      error => error instanceof ReportError && error.code === 'invalid_response');
  }
  await assert.rejects(loadRangeStates(state.project_id, snapshots, async () => new Response(null, { status: 404 })),
    error => error instanceof ReportError && error.code === 'not_found');
});

test('range loading limits concurrent reads while preserving response order', async () => {
  const history = Array.from({ length: 9 }, (_, index) => ({ ...states[0], event_id: `event-${index}` }));
  let active = 0;
  let peak = 0;
  const result = await loadRangeStates(states[0].project_id, history.map(snapshotOf), async path => {
    active++;
    peak = Math.max(peak, active);
    await new Promise(resolve => setTimeout(resolve, path.endsWith('0') ? 15 : 1));
    active--;
    return Response.json(history.find(state => path.endsWith('/' + state.event_id)));
  });
  assert.equal(peak, STATE_READ_CONCURRENCY);
  assert.deepEqual(result, history);
});

test('range rejects invalid input before issuing requests', async () => {
  let calls = 0;
  const fetchImpl = async () => { calls++; throw new Error('Must not fetch'); };
  for (const snapshots of [null, [], {}, [null], [snapshotOf({ ...states[0], event_id: '../bad' })],
    Array(HISTORY_LIMIT + 1).fill(snapshotOf(states[0]))]) {
    await assert.rejects(loadRangeStates(states[0].project_id, snapshots, fetchImpl), error => error instanceof ReportError && error.code === 'invalid_request');
  }
  assert.equal(calls, 0);
});

test('range byte limit counts UTF-8 and stops before reading another batch', async () => {
  const history = Array.from({ length: STATE_READ_CONCURRENCY + 1 }, (_, index) => ({
    ...states[0], event_id: `large-${index}`, content: '漢'.repeat(Math.ceil(MAX_REPORT_INPUT_BYTES / STATE_READ_CONCURRENCY / 3)),
  }));
  let calls = 0;
  await assert.rejects(loadRangeStates(states[0].project_id, history.map(snapshotOf), async path => {
    calls++;
    return Response.json(history.find(state => path.endsWith('/' + state.event_id)));
  }), error => error instanceof ReportError && error.code === 'request_too_large');
  assert.equal(calls, STATE_READ_CONCURRENCY);
});

test('complete report input includes the brief and JSON overhead in its byte limit', () => {
  assert.equal(checkReportInputSize(MAX_REPORT_INPUT_BYTES), null);
  assert.equal(checkReportInputSize(MAX_REPORT_INPUT_BYTES + 1), 'request_too_large');
  const state = { ...states[0], content: 'x'.repeat(MAX_REPORT_INPUT_BYTES - 2000) };
  assert.equal(checkReportInputSize({ states: [state], brief: '' }), null);
  assert.equal(checkReportInputSize({ states: [state], brief: '漢'.repeat(2000) }), 'request_too_large');
});

test('a later batch failure rejects the range and aborts siblings without starting another batch', async () => {
  const history = Array.from({ length: STATE_READ_CONCURRENCY * 3 }, (_, index) => ({
    ...states[0], event_id: `failure-${index}`,
  }));
  const requested: number[] = [];
  const aborted: number[] = [];

  const fetchImpl = async (path: string, { signal }: RequestInit): Promise<Response> => {
    assert.ok(signal);
    const index = history.findIndex(state => path.endsWith('/' + state.event_id));
    requested.push(index);

    if (index < STATE_READ_CONCURRENCY) {
      return Response.json(history[index]);
    }
    if (index === STATE_READ_CONCURRENCY) {
      return new Response(null, { status: 404 });
    }

    return new Promise<Response>((resolve, reject) => {
      signal.addEventListener('abort', () => {
        aborted.push(index);
        reject(signal.reason);
      }, { once: true });
    });
  };

  await assert.rejects(
    loadRangeStates(states[0].project_id, history.map(snapshotOf), fetchImpl),
    error => error instanceof ReportError && error.code === 'not_found',
  );
  const secondBatchEnd = STATE_READ_CONCURRENCY * 2;
  assert.deepEqual(requested, Array.from({ length: secondBatchEnd }, (_, index) => index));
  const pendingSiblings = Array.from(
    { length: STATE_READ_CONCURRENCY - 1 },
    (_, index) => STATE_READ_CONCURRENCY + 1 + index,
  );
  assert.deepEqual(aborted, pendingSiblings);
});

test('the range deadline includes time spent in earlier batches and aborts pending reads', async context => {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  const history = Array.from({ length: STATE_READ_CONCURRENCY * 3 }, (_, index) => ({
    ...states[0], event_id: `timeout-${index}`,
  }));
  let releaseFirstBatch!: () => void;
  const firstBatchGate = new Promise<void>(resolve => { releaseFirstBatch = resolve; });
  let notifySecondBatch!: () => void;
  const secondBatchStarted = new Promise<void>(resolve => { notifySecondBatch = resolve; });
  const requested: number[] = [];
  const aborted: number[] = [];

  const fetchImpl = async (path: string, { signal }: RequestInit): Promise<Response> => {
    assert.ok(signal);
    const index = history.findIndex(state => path.endsWith('/' + state.event_id));
    requested.push(index);
    if (index < STATE_READ_CONCURRENCY) {
      await firstBatchGate;
      return Response.json(history[index]);
    }

    const pending = new Promise<Response>((resolve, reject) => {
      signal.addEventListener('abort', () => {
        aborted.push(index);
        reject(signal.reason);
      }, { once: true });
    });
    if (requested.length === STATE_READ_CONCURRENCY * 2) {
      notifySecondBatch();
    }
    return pending;
  };

  const result = loadRangeStates(states[0].project_id, history.map(snapshotOf), fetchImpl);
  const rejected = assert.rejects(result, error => error instanceof ReportError && error.code === 'unavailable');
  context.mock.timers.tick(STATE_RANGE_TIMEOUT_MS - 1);
  releaseFirstBatch();
  await secondBatchStarted;

  // Only one millisecond remains, even though the second batch has just begun.
  context.mock.timers.tick(1);
  await rejected;
  assert.equal(requested.length, STATE_READ_CONCURRENCY * 2);
  const pendingBatch = Array.from(
    { length: STATE_READ_CONCURRENCY },
    (_, index) => STATE_READ_CONCURRENCY + index,
  );
  assert.deepEqual(aborted, pendingBatch);
});

test('a successful range clears its deadline timer', async context => {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  const signals: AbortSignal[] = [];
  const state = states[0];
  const result = await loadRangeStates(state.project_id, [snapshotOf(state)], async (path, { signal }) => {
    assert.ok(signal);
    signals.push(signal);
    return Response.json(state);
  });

  context.mock.timers.tick(STATE_RANGE_TIMEOUT_MS);
  assert.deepEqual(result, [state]);
  assert.ok(signals.every(signal => !signal.aborted));
});
