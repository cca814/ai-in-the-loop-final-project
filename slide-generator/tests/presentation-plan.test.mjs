import test from 'node:test';
import assert from 'node:assert/strict';
import { planPresentation, validatePresentationPlan } from '../slide-export/presentation-plan.js';
import { reportToSlides, parseReport } from '../slide-export/convert.js';

const report = '# Summary\n\n- Original fact\n- Manual wording\n\n## Speaker Notes\n\nExact speaker notes.\n\n---\n\n# Details\n\n- Other fact\n\n## 講稿\n\n原本的講稿。\n\n## Sources\n\n- [PR](https://example.com/pr)';
const effect = { transition: 'fade', layout: 'default', reveal: true, clickAnimation: 'up' };
const plan = { pages: [effect, { ...effect, transition: 'slide-left', reveal: false, layout: 'center' }] };

test('model selects per-page effects while converter keeps confirmed wording, notes, citations and order', async () => {
  const selected = await planPresentation(parseReport(report), { complete: async messages => {
    const input = JSON.parse(messages[1].content);
    assert.equal(input.pages.length, 2);
    assert.match(input.pages[0].content, /Manual wording/);
    assert.equal(input.pages[0].speaker_notes, 'Exact speaker notes.');
    assert.match(messages[0].content, /untrusted data/);
    return JSON.stringify(plan);
  } });
  const slides = reportToSlides(report, { presentationPlan: selected });
  assert.match(slides, /theme: default\nlayout: default\ntransition: fade\nclickAnimation: up\n---/);
  assert.match(slides, /---\nlayout: center\ntransition: slide-left\nclickAnimation: up\n---\n\n# Details/);
  assert.match(slides, /<v-clicks>\n\n- Original fact\n- Manual wording\n\n<\/v-clicks>/);
  assert.match(slides, /<!--\nExact speaker notes\.\n-->/);
  assert.match(slides, /<!--\n原本的講稿。\n-->/);
  assert.ok(slides.includes('- [PR](https://example.com/pr)'));
  assert.equal((slides.match(/<v-clicks>/g) || []).length, 1);
  assert.ok(slides.indexOf('Original fact') < slides.indexOf('Other fact'));
});

test('rejects invalid counts, executable settings, extra text and wrong field types', () => {
  for (const invalid of [null, {}, { pages: [] }, { ...plan, script: '<script/>' }, { pages: [{ ...effect, transition: 'fade\nsrc: ./private' }, effect] }, { pages: [{ ...effect, layout: 'iframe' }, effect] }, { pages: [{ ...effect, reveal: 'true' }, effect] }, { pages: [{ ...effect, clickAnimation: 'custom' }, effect] }, { pages: [{ ...effect, html: '<script>bad</script>' }, effect] }]) {
    assert.throws(() => validatePresentationPlan(invalid, 2), error => error.code === 'SLIDE_PLAN_INVALID');
  }
  assert.throws(() => reportToSlides(report, { presentationPlan: plan, transition: 'fade' }));
});

test('repairs invalid JSON once without accepting content changes and does not resend provider failures', async () => {
  let calls = 0;
  assert.deepEqual(await planPresentation(parseReport(report), { complete: async messages => {
    calls++;
    if (calls === 1) return JSON.stringify({ pages: [{ ...effect, content: 'Invented progress' }] });
    assert.match(messages.at(-1).content, /exactly 2 pages/);
    return JSON.stringify(plan);
  } }), plan);
  assert.equal(calls, 2);
  calls = 0;
  await assert.rejects(planPresentation(parseReport(report), { complete: async () => { calls++; return 'not JSON'; } }), error => error.code === 'SLIDE_PLAN_INVALID');
  assert.equal(calls, 2);
  calls = 0;
  const providerFailure = new Error('Provider unavailable');
  await assert.rejects(planPresentation(parseReport(report), { complete: async () => { calls++; throw providerFailure; } }), error => error === providerFailure);
  assert.equal(calls, 1);
});
