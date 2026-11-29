import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { prepareStates } from '../report-agent/state.js';
import { buildMessages } from '../report-agent/prompt.js';
import { generateReport } from '../report-agent/index.js';
import { reportHandler } from '../report-agent/http.js';
import { createOperation } from '../report-agent/operation.js';
import { states, page, output } from './fixtures/states.mjs';

test('current schema examples validate, sort and remain unchanged', () => {
  const input = [states[1], states[0]];
  const original = structuredClone(input);
  assert.equal(prepareStates(input)[0].event_id, states[0].event_id);
  assert.deepEqual(input, original);
});

test('reject old schema, mixed projects, duplicates and empty content', () => {
  for (const input of [{ features: [] }, [states[0], states[0]],
    [states[0], { ...states[1], project_id: 'other' }], { ...states[0], content: ' ' }]) {
    assert.throws(() => prepareStates(input));
  }
});

test('range sends full snapshot Markdown, not invented structured sections', async () => {
  let received;
  const report = await generateReport(states, { focus: 'Explain outcomes to a nontechnical supervisor.',
    complete: async messages => { received = JSON.parse(messages[1].content); return output(); } });
  assert.equal(received.snapshots.length, 2);
  assert.equal(received.snapshots[0].content, states[0].content);
  assert.match(received.generation_request, /nontechnical/);
  assert.match(report, /## Speaker Notes/);
  assert.doesNotMatch(report, /## Sources/);
});

test('citations resolve only to supplied State sources', async () => {
  const report = await generateReport(states, { complete: async () => output([{ ...page, source_ids: [`state:${states[0].event_id}`] }]) });
  assert.ok(report.includes(states[0].pull_request.url));
  await assert.rejects(generateReport(states, { complete: async () => output([{ ...page, source_ids: ['invented'] }]) }));
});

test('source labels cannot introduce page separators and parentheses in URLs remain linked', async () => {
  const state = structuredClone(states[0]);
  state.pull_request.title = 'Change title\r\n\r\n---\n\nUnexpected section';
  state.pull_request.url = 'https://example.com/change(1)';
  const report = await generateReport(state, {
    complete: async () => output([{ ...page, source_ids: [`state:${state.event_id}`] }]),
  });
  assert.doesNotMatch(report, /^---$/m);
  assert.ok(report.includes('[Change title --- Unexpected section](https://example.com/change%281%29)'));
  assert.equal(report.match(/## Speaker Notes/g).length, 1);
});

test('CLI rejects existing files and missing output directories before calling the model', async () => {
  const root = await mkdtemp(join(await realpath(tmpdir()), 'report-cli-'));
  const cli = new URL('../report-agent/cli.js', import.meta.url).href;
  const input = fileURLToPath(new URL('../schemas/examples/gh-run-1002.json', import.meta.url));
  const existing = join(root, 'existing.md');
  const env = { LLM_PROVIDER: 'gemini', GEMINI_API_KEY: 'fixture-key', GEMINI_MODEL: 'fixture-model' };
  for (const key of ['PATH', 'SystemRoot', 'TEMP', 'TMP']) if (process.env[key]) env[key] = process.env[key];
  const script = `process.argv = [process.execPath, 'cli.js', ...process.argv.slice(1)];
    globalThis.fetch = async () => { process.stderr.write('UNEXPECTED_NETWORK'); throw new Error('Network disabled'); };
    await import(${JSON.stringify(cli)});`;
  try {
    await writeFile(existing, 'Keep this report.');
    for (const [outputPath, expected] of [[existing, /Output already exists/], [join(root, 'missing', 'report.md'), /ENOENT/]]) {
      await assert.rejects(promisify(execFile)(process.execPath,
        ['--input-type=module', '--eval', script, input, outputPath], { env, timeout: 10_000, windowsHide: true }), error => {
        assert.equal(error.code, 1);
        assert.match(error.stderr, expected);
        assert.doesNotMatch(error.stderr, /UNEXPECTED_NETWORK/);
        return true;
      });
    }
    assert.equal(await readFile(existing, 'utf8'), 'Keep this report.');
  } finally {
    const target = await realpath(root);
    assert.equal(dirname(target), await realpath(tmpdir()));
    assert.match(basename(target), /^report-cli-[A-Za-z0-9]+$/);
    await rm(target, { recursive: true, force: true });
  }
});

test('every new page requires notes; invalid output gets at most one correction', async () => {
  let calls = 0;
  const report = await generateReport(states, { complete: async () => ++calls === 1 ? output([{ ...page, script: '' }]) : output([page, page]) });
  assert.equal(calls, 2);
  assert.equal(report.match(/## Speaker Notes/g).length, 2);
  calls = 0;
  await assert.rejects(generateReport(states, { complete: async () => { calls++; return 'not JSON'; } }));
  assert.equal(calls, 2);
});

test('prompt preserves uncertainty, single-merge scope and untrusted data', () => {
  const text = buildMessages(states)[0].content;
  for (const term of ['untrusted evidence', 'one merge', 'not assessed', 'cannot read repository', 'plain audience-facing']) assert.ok(text.includes(term));
});

const request = (body, origin = 'http://localhost') => new Request('http://localhost/api/reports/generate', {
  method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: JSON.stringify(body),
});
test('HTTP accepts current States without Mock or Firebase imports', async () => {
  const response = await reportHandler({ complete: async () => output() })(request({ states, brief: '' }));
  assert.equal(response.status, 200);
  assert.match((await response.json()).report, /# Progress/);
});
test('HTTP rejects obsolete controls, invalid input and foreign origin before LLM', async () => {
  let calls = 0;
  const handler = reportHandler({ complete: async () => { calls++; return output(); } });
  assert.equal((await handler(request({ states, brief: '', useRepository: true }))).status, 400);
  assert.equal((await handler(request({ states, brief: '' }, 'https://elsewhere.example'))).status, 403);
  assert.equal((await handler(request(null))).status, 400);
  assert.equal((await handler(request({ states: [{ features: [] }], brief: '' }))).status, 400);
  assert.equal(calls, 0);
});

test('HTTP rejects invalid States before configuring the real provider', async () => {
  const response = await reportHandler()(request({ states: [{ features: [] }], brief: '' }));
  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { error: 'invalid_request' });
});

test('operation call and input limits prevent additional model requests', async () => {
  let calls = 0;
  const complete = async () => { calls++; return 'result'; };
  const limited = createOperation({ maxCalls: 1 }).wrap(complete);
  assert.equal(await limited([]), 'result');
  await assert.rejects(limited([]), error => error.code === 'MODEL_BUDGET_EXCEEDED');
  await assert.rejects(createOperation().wrap(complete)([{ content: 'x'.repeat(220_001) }]),
    error => error.code === 'CONTEXT_TOO_LARGE');
  assert.equal(calls, 1);
});

test('operation cancellation stops waiting and prevents later model calls', async () => {
  const controller = new AbortController();
  const operation = createOperation({ signal: controller.signal });
  let started;
  const ready = new Promise(resolve => { started = resolve; });
  let calls = 0;
  const call = operation.wrap(async () => { calls++; started(); return new Promise(() => {}); });
  const pending = call([]);
  await ready;
  controller.abort();
  await assert.rejects(pending, error => error.code === 'OPERATION_CANCELLED');
  await assert.rejects(call([]), error => error.code === 'OPERATION_CANCELLED');
  assert.equal(calls, 1);
});
test('HTTP never exposes raw provider or exception messages', async () => {
  const response = await reportHandler({ complete: async () => { throw new Error('private provider response'); } })(request({ states, brief: '' }));
  assert.equal(response.status, 500);
  assert.deepEqual(await response.json(), { error: 'operation_failed' });
});
