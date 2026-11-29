import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, stat, realpath } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, parse } from 'node:path';
import { createJob, removeJob, renderEnvironment } from '../slide-export/runtime.js';
import { buildSlides } from '../slide-export/build.js';
import { exportPptx } from '../slide-export/export.js';
import { exportPortable } from '../slide-export/portable.js';
import { buildWebSlides, serveWebSlides } from '../slide-export/web.js';
import { slideHandler } from '../slide-export/http.js';
import { reportToSlides } from '../slide-export/convert.js';

const slides = reportToSlides('# Progress\n\n- Editor implemented.\n\n## Speaker Notes\n\nExplain the editor.');
async function jobFixture() {
  const job = await mkdtemp(join(await realpath(tmpdir()), 'report-slidev-'));
  return { job, cli: 'unused-cli' };
}
async function buildFixture() {
  const { job } = await jobFixture();
  await mkdir(join(job, 'dist/assets'), { recursive: true });
  await writeFile(join(job, 'dist/index.html'), '<h1>Slides</h1>');
  await writeFile(join(job, 'dist/assets/deck.js'), 'export const ready = true;');
  return job;
}
const exists = path => stat(path).then(() => true, () => false);

// Opt in against a running local Next.js server to catch bundling failures that
// injected render functions cannot detect. This never calls Gemini or Firebase.
test('Next routes build real web, PPTX and portable outputs', {
  skip: !process.env.REPORT_TEST_BASE_URL, timeout: 240_000,
}, async () => {
  const base = new URL(process.env.REPORT_TEST_BASE_URL);
  assert.ok(['localhost', '127.0.0.1'].includes(base.hostname));
  const post = (mode, body) => fetch(new URL(`/api/reports/${mode}`, base), {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    signal: AbortSignal.timeout(240_000),
  });
  for (const mode of ['web', 'export', 'portable']) {
    assert.equal((await post(mode, {})).status, 400, `${mode} must compile and reject invalid input`);
    const response = await post(mode, { slides });
    assert.equal(response.status, 200, `${mode} render failed`);
    if (mode === 'web') {
      const { url } = await response.json();
      assert.match(url, /^\/api\/reports\/present\/[a-f0-9-]+\/$/);
      const page = await fetch(new URL(url, base));
      assert.equal(page.status, 200);
      assert.match(page.headers.get('Content-Type'), /text\/html/);
    } else {
      const { default: JSZip } = await import('../slide-export/node_modules/jszip/lib/index.js');
      const zip = await JSZip.loadAsync(await response.arrayBuffer());
      if (mode === 'export') assert.ok(zip.file('ppt/presentation.xml'));
      else {
        assert.ok(zip.file('presentation/site/index.html'));
        for (const file of Object.values(zip.files)) {
          if (!file.dir && file.name.startsWith('presentation/site/') && file.name.endsWith('.js')) {
            assert.doesNotMatch(await file.async('string'), /import\.meta\.glob\s*\(/,
              `${file.name} contains untransformed imports that leave the browser blank`);
          }
        }
        assert.equal(await zip.file('presentation/slides.md').async('string'), slides);
        const { readFile } = await import('node:fs/promises');
        assert.equal(await zip.file('presentation/serve.mjs').async('string'),
          await readFile(new URL('../slide-export/portable-server.mjs', import.meta.url), 'utf8'));
      }
    }
  }
});

test('render environment has no model, Firebase or storage credentials', () => {
  const env = renderEnvironment('job');
  for (const key of ['GEMINI_API_KEY', 'FIREBASE_PRIVATE_KEY', 'BLOB_READ_WRITE_TOKEN', 'NODE_OPTIONS']) assert.equal(Object.hasOwn(env, key), false);
});

test('temporary jobs share the package drive and cleanup refuses a non-job directory', async () => {
  await assert.rejects(removeJob(tmpdir()), /Invalid temporary job path/);
  const { job } = await createJob(slides);
  try {
    assert.equal(parse(await realpath(job)).root, parse(await realpath(join(job, 'node_modules'))).root);
  } finally { await removeJob(job); }
});

test('build and export clean up after subprocess failure', async () => {
  for (const task of [buildSlides, exportPptx]) {
    let job;
    await assert.rejects(task(slides, { create: async () => {
      const result = await jobFixture(); job = result.job; return result;
    }, browser: async () => undefined, run: async () => { throw new Error('fixture failure'); } }));
    assert.equal(await exists(job), false);
  }
});

test('PPTX bytes are checked and temp output is removed after success', async () => {
  let job;
  const file = await exportPptx(slides, { create: async () => {
    const result = await jobFixture(); job = result.job; return result;
  }, browser: async () => '/browser', run: async (_node, args, options) => {
    assert.equal(options.cwd, job);
    assert.ok(args.includes('--executable-path'));
    assert.equal(Object.hasOwn(options.env, 'GEMINI_API_KEY'), false);
    await writeFile(join(job, 'slides.pptx'), Buffer.from([0x50, 0x4b, 0xff, 0x00]));
  } });
  assert.deepEqual([...file], [0x50, 0x4b, 0xff, 0]);
  assert.equal(await exists(job), false);
});

test('local web playback preserves built files, rejects traversal and expires links', async () => {
  const { job: root } = await jobFixture();
  let job;
  try {
  const deck = await buildWebSlides(slides, { root, build: async () => { job = await buildFixture(); return job; } });
  assert.equal(await exists(job), false);
  const id = deck.url.split('/').at(-2);
  const response = await serveWebSlides(id, ['1'], { root });
  assert.equal(response.status, 200);
  assert.equal(await response.text(), '<h1>Slides</h1>');
  assert.equal((await serveWebSlides(id, ['..', 'secret'], { root })).status, 404);
  assert.equal((await serveWebSlides(id, ['absent.js'], { root })).status, 404);
  assert.match(await (await serveWebSlides(id, ['assets', 'deck.js'], { root })).text(), /ready/);
  await writeFile(join(root, id, 'manifest.json'), JSON.stringify({ expiresAt: '2000-01-01T00:00:00Z' }));
  assert.equal((await serveWebSlides(id, [], { root })).status, 410);
  } finally { await removeJob(root); }
});

test('failed local web publication removes partial files and its temporary job', async () => {
  const { job: root } = await jobFixture();
  let job;
  try {
  await assert.rejects(buildWebSlides(slides, { root, build: async () => { const result = await jobFixture(); job = result.job; return job; } }));
  assert.equal(await exists(job), false);
  const { readdir } = await import('node:fs/promises');
  assert.deepEqual(await readdir(root), []);
  } finally { await removeJob(root); }
});

test('portable ZIP includes the built site and a dependency-free launcher', async () => {
  let job;
  const zip = await exportPortable(slides, { build: async () => { job = await buildFixture(); return job; } });
  assert.equal(zip[0], 0x50);
  assert.equal(zip[1], 0x4b);
  assert.equal(await exists(job), false);
});

const request = value => new Request('http://localhost/api/reports/export', { method: 'POST', body: JSON.stringify(value) });
test('render endpoints reject missing bodies before rendering', async () => {
  let calls = 0;
  const task = async () => { calls++; throw new Error('Must not render'); };
  for (const mode of ['web', 'export', 'portable']) {
    const handler = slideHandler(mode, { render: task, buildWeb: task, archive: task });
    const response = await handler(new Request('http://localhost/api/reports/' + mode, { method: 'POST' }));
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), { error: 'invalid_slides' });
  }
  assert.equal(calls, 0);
});

test('local production rendering and playback are allowed, while Vercel is rejected', async () => {
  const options = { render: async () => Buffer.from([0x50, 0x4b, 0xff, 0]) };
  const previousNodeEnv = process.env.NODE_ENV;
  const previousVercel = process.env.VERCEL;
  try {
    process.env.NODE_ENV = 'production';
    process.env.VERCEL = '1';
    const mustNotRender = async () => { assert.fail('Vercel must not render'); };
    for (const mode of ['web', 'export', 'portable']) {
      const blocked = await slideHandler(mode, { render: mustNotRender, archive: mustNotRender, buildWeb: mustNotRender })(request({ slides }));
      assert.equal(blocked.status, 403);
      assert.deepEqual(await blocked.json(), { error: 'render_not_configured' });
    }
    assert.equal((await serveWebSlides('invalid')).status, 403);
    delete process.env.VERCEL;
    // Invalid IDs return 404 rather than a production-mode 403.
    assert.equal((await serveWebSlides('invalid')).status, 404);
    const response = await slideHandler('export', options)(request({ slides }));
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('content-length'), null);
    assert.deepEqual([...new Uint8Array(await response.arrayBuffer())], [0x50, 0x4b, 0xff, 0]);
  } finally {
    if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousNodeEnv;
    if (previousVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = previousVercel;
  }
});

test('unsafe slide source is rejected before rendering', async () => {
  let calls = 0;
  const handler = slideHandler('export', { render: async () => { calls++; return Buffer.from('PK'); } });
  for (const source of [slides.replace('theme: default', 'theme: ../other'), slides + '<script>run()</script>', slides.replace('Editor implemented.', '{{ process.env }}')]) {
    assert.equal((await handler(request({ slides: source }))).status, 400);
  }
  assert.equal(calls, 0);
});
