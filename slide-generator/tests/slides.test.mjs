import test from 'node:test';
import assert from 'node:assert/strict';
import { slidesHandler } from '../slide-export/http.js';
import { generateReport } from '../report-agent/index.js';
import { states, page, output } from './fixtures/states.mjs';
import { validateSlideSource } from '../slide-export/validate-slides.js';

const request = (report, automaticEffects = false) => new Request('http://localhost/api/reports/slides', {
  method: 'POST', body: JSON.stringify({ report, automaticEffects }),
});
const report = await generateReport(states, { complete: async () => output([page, { ...page, title: 'Issues', source_ids: [`state:${states[0].event_id}`] }]) });

test('manual effects need no Gemini key and preserve title, bullets, notes and citations', async () => {
  const response = await slidesHandler()(request(report));
  assert.equal(response.status, 200);
  const { slides } = await response.json();
  assert.equal(validateSlideSource(slides), slides);
  assert.match(slides, /theme: default/);
  assert.ok(slides.includes(page.title));
  assert.ok(slides.includes(page.bullets[0]));
  assert.ok(slides.includes(page.script));
  assert.ok(slides.includes(states[0].pull_request.url));
  assert.equal(slides.match(/<!--/g).length, 2);
});

test('automatic effects apply validated settings without rewriting confirmed content', async () => {
  const plan = { pages: [0, 1].map(() => ({ layout: 'default', transition: 'fade', reveal: true, clickAnimation: 'fade' })) };
  const response = await slidesHandler({ complete: async () => JSON.stringify(plan) })(request(report, true));
  assert.equal(response.status, 200);
  const { slides } = await response.json();
  assert.equal(validateSlideSource(slides), slides);
  assert.match(slides, /transition: fade/);
  assert.match(slides, /<v-clicks>/);
  assert.ok(slides.includes(page.script));
});

test('missing notes and executable syntax are rejected before model calls', async () => {
  let calls = 0;
  const handler = slidesHandler({ complete: async () => { calls++; return '{}'; } });
  for (const text of ['# Missing notes', report + '\n<script>alert(1)</script>', report + '\n{{ process.env }}',
    report.replace('- The editor supports preview.', '![Chart](https://example.com/chart.png)'),
    '# Title\n\n- [Unsafe](javascript:alert)\n\n## Speaker Notes\n\nExplain.']) {
    for (const automatic of [false, true]) {
      const response = await handler(request(text, automatic));
      assert.equal(response.status, 400);
      assert.deepEqual(await response.json(), { error: 'invalid_report' });
    }
  }
  assert.equal(calls, 0);
});

test('generation rejects a missing request body as HTTP 400', async () => {
  const response = await slidesHandler()(new Request('http://localhost/api/reports/slides', { method: 'POST' }));
  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { error: 'invalid_request' });
});
