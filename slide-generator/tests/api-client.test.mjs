import test from 'node:test';
import assert from 'node:assert/strict';
import { listProjects, loadProjectState, apiJson, apiRequest } from '../app/reports/api-client.mjs';
import { states } from './fixtures/states.mjs';
test('lists existing projects through the official API and allows an empty list', async () => {
  const projects = [{ id: 'demo-app', name: 'Demo App' }];
  assert.deepEqual(await listProjects(async path => {
    assert.equal(path, '/api/projects');
    return Response.json({ projects: projects.map(project => ({ ...project, current_state_id: 'event-1' })) });
  }), projects);
  assert.deepEqual(await listProjects(async () => Response.json({ projects: [] })), []);
});

test('project listing rejects malformed or duplicate records and never substitutes fixtures on failure', async () => {
  const project = { id: 'demo-app', name: 'Demo App' };
  for (const value of [null, {}, { projects: null }, { projects: [null] },
    { projects: [{ ...project, id: '../invalid' }] }, { projects: [{ ...project, name: '' }] },
    { projects: [project, project] }]) {
    await assert.rejects(listProjects(async () => Response.json(value)), error => error.code === 'invalid_response');
  }
  await assert.rejects(listProjects(async () => new Response('private details', { status: 500 })),
    error => error.code === 'unavailable' && !error.message.includes('private'));
});

test('loads the current State in one request without reading history', async () => {
  const paths = [];
  const state = states.at(-1);
  const result = await loadProjectState(state.project_id, async path => {
    paths.push(path);
    return Response.json(state);
  });
  assert.deepEqual(result, state);
  assert.deepEqual(paths, ['/api/projects/' + state.project_id + '/state']);
});

test('current State rejects invalid identity or fields before use', async () => {
  let calls = 0;
  await assert.rejects(loadProjectState('../invalid', async () => { calls++; }), error => error.code === 'invalid_request');
  assert.equal(calls, 0);
  const state = states.at(-1);
  for (const value of [null, {}, { ...state, project_id: 'other-project' }, { ...state, content: '' },
    { ...state, event_id: '../invalid' }, { ...state, source_commit_sha: 'invalid' },
    { ...state, updated_at: 'invalid' }, { ...state, project_name: '' },
    { ...state, repository: null }, { ...state, pull_request: null }]) {
    await assert.rejects(loadProjectState(state.project_id, async () => Response.json(value)), error => error.code === 'invalid_response');
  }
});

test('current State failures never retry or fall back to old snapshots', async () => {
  for (const status of [404, 500]) {
    let calls = 0;
    await assert.rejects(loadProjectState(states[0].project_id, async path => {
      calls++;
      assert.ok(path.endsWith('/state'));
      return new Response('private details', { status });
    }), error => error.code === (status === 404 ? 'not_found' : 'unavailable') && !error.message.includes('private'));
    assert.equal(calls, 1);
  }
});

test('raw API error bodies and malformed JSON are not exposed', async () => {
  await assert.rejects(apiJson('/api/projects', {}, async () => new Response('private stack', { status: 500 })),
    error => error.code === 'unavailable' && !error.message.includes('private'));
  await assert.rejects(apiJson('/api/projects', {}, async () => new Response('invalid JSON')), error => error.code === 'invalid_response');
});

test('binary downloads preserve bytes and renderer failures use fixed codes', async () => {
  const response = await apiRequest('/api/reports/export', {}, async () => new Response(new Uint8Array([0x50, 0x4b, 0xff, 0]), { headers: { 'Content-Type': 'application/zip' } }));
  assert.deepEqual([...new Uint8Array(await response.arrayBuffer())], [0x50, 0x4b, 0xff, 0]);
  await assert.rejects(apiJson('/api/reports/web', {}, async () => Response.json({ error: 'render_not_configured', details: 'private' }, { status: 503 })),
    error => error.code === 'render_not_configured' && !error.message.includes('private'));
});
