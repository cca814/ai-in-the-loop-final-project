import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { reportToSlides } from '../slide-export/convert.js';
import { generateReport } from '../report-agent/index.js';
import { states, page, output } from './fixtures/states.mjs';

test('AI CLI checks output paths and report format before calling Gemini', async () => {
  const root = await mkdtemp(join(await realpath(tmpdir()), 'slide-cli-'));
  const cli = new URL('../slide-export/cli.js', import.meta.url).href;
  const input = join(root, 'report.md');
  const existing = join(root, 'slides.md');
  const env = { LLM_PROVIDER: 'gemini', GEMINI_API_KEY: 'fixture-key', GEMINI_MODEL: 'fixture-model' };
  for (const key of ['PATH', 'SystemRoot', 'TEMP', 'TMP']) if (process.env[key]) env[key] = process.env[key];
  const script = `process.argv = [process.execPath, 'cli.js', ...process.argv.slice(1)];
    globalThis.fetch = async () => { process.stderr.write('UNEXPECTED_NETWORK'); throw new Error('Network disabled'); };
    await import(${JSON.stringify(cli)});`;
  async function fails(output, expected) {
    await assert.rejects(promisify(execFile)(process.execPath,
      ['--input-type=module', '--eval', script, input, output, '--ai'], { env, timeout: 10_000, windowsHide: true }), error => {
      assert.equal(error.code, 1);
      assert.match(error.stderr, expected);
      assert.doesNotMatch(error.stderr, /UNEXPECTED_NETWORK/);
      return true;
    });
  }
  try {
    await writeFile(input, '# Title\n\n- Result.\n\n## Speaker Notes\n\nExplain.');
    await writeFile(existing, 'Keep this source.');
    await fails(existing, /Output already exists/);
    await fails(join(root, 'missing', 'slides.md'), /ENOENT/);
    await writeFile(input, '# Missing notes');
    await fails(join(root, 'new.md'), /Speaker Notes/);
    assert.equal(await readFile(existing, 'utf8'), 'Keep this source.');
  } finally {
    const target = await realpath(root);
    assert.equal(dirname(target), await realpath(tmpdir()));
    assert.match(basename(target), /^slide-cli-[A-Za-z0-9]+$/);
    await rm(target, { recursive: true, force: true });
  }
});

test('preserves report content and links, and moves notes to Slidev comments', () => {
  const report = '# First\n\n- Fact\n\n## Speaker Notes\n\nA note.\n\n## Sources\n\n- [PR](https://example.com/pr/1)\n\n---\n\n# Second\n\n- Other\n\n## Speaker Notes\n\nAnother note.\n\n## Sources\n\n- [Doc](https://example.com/doc)\n';
  const slides = reportToSlides(report);
  assert.match(slides, /^---\ntheme: default\n---/);
  for (const text of ['# First', '- Fact', '- [PR](https://example.com/pr/1)', '<!--\nA note.\n-->', '# Second', '<!--\nAnother note.\n-->']) assert.ok(slides.includes(text));
  assert.ok(slides.includes('- [PR](https://example.com/pr/1) — https://example.com/pr/1'));
  assert.equal((slides.match(/^---$/gm) || []).length, 3);
});

test('rejects unsupported and ambiguous content instead of silently losing it', () => {
  assert.throws(() => reportToSlides('# Test\n```\n---\n```'), /Code fences/);
  assert.throws(() => reportToSlides('# Test\n\n- Missing notes'), /Speaker Notes/);
  assert.throws(() => reportToSlides('# T\n\n## Speaker Notes\n\nUnsafe --> text\n\n## Sources\n\n- [A](https://a.example)'), /invalid speaker notes/);
  for (const source of ['- [](https://example.com)', '- [Broken\\](https://example.com)', '- [PR](http://example.com)']) {
    assert.throws(() => reportToSlides('# T\n\n## Speaker Notes\n\nNote.\n\n## Sources\n\n' + source), /needs a source link/);
  }
});

test('generated citations with escaped brackets survive conversion and retain a printed URL', async () => {
  for (const title of ['Fix [queue] handling', String.raw`Fix \[queue\] handling`, 'Fix closing ] bracket', '修正 [queue] 與 \\ 路徑']) {
    const state = structuredClone(states[0]);
    state.pull_request.title = title;
    state.pull_request.url = 'https://example.com/change(1)';
    const report = await generateReport(state, {
      complete: async () => output([{ ...page, source_ids: [`state:${state.event_id}`] }]),
    });
    const citation = report.split('\n').find(line => line.startsWith('- ['));
    const slides = reportToSlides(report);
    assert.ok(slides.includes(citation + ' — https://example.com/change%281%29'), title);
    assert.ok(slides.includes(`<!--\n${page.script}\n-->`));
  }
});

test('supports built-in transition choices and rejects unexpected settings', () => {
  const report = '# T\n\n## Speaker Notes\n\nNote\n\n## Sources\n\n- [A](https://a.example)';
  for (const transition of ['fade', 'fade-out', 'slide-left', 'slide-right', 'slide-up', 'slide-down']) assert.ok(reportToSlides(report, { transition }).includes(`transition: ${transition}\n`));
  assert.throws(() => reportToSlides(report, { transition: 'unexpected' }), /Unsupported transition/);
});

test('preserves translated report text while recognizing Chinese section headings', () => {
  for (const notes of ['講者備忘', '講者備註', '講者筆記', '講稿']) {
    for (const sources of ['來源', '來源連結', '參考來源', '參考資料']) {
      const report = `# 專案概述\n\n- 專案名稱：Demo App\n\n## ${notes}\n\n這是中文講稿。\n\n## ${sources}\n\n- [路線圖](https://example.com/roadmap)`;
      const slides = reportToSlides(report);
      assert.ok(slides.includes('# 專案概述'));
      assert.ok(slides.includes('<!--\n這是中文講稿。\n-->'));
      assert.ok(slides.includes(`## ${sources}`));
      assert.ok(slides.includes('[路線圖](https://example.com/roadmap)'));
    }
  }
});

test('supports mixed-language pages and rejects ambiguous duplicate headings', () => {
  const report = '# T\n\n## Speaker Notes\n\nNote\n\n## 來源\n\n- [A](https://a.example)';
  assert.ok(reportToSlides(report).includes('<!--\nNote\n-->'));
  assert.throws(() => reportToSlides(report.replace('Note\n\n', 'Note\n\n## 講者備忘\n\nExtra\n\n')), /needs one Speaker Notes/);
});


test('allows optional Sources and restores missing separators without changing notes', () => {
  const report = '# Summary\n\n- Result\n\n## Speaker Notes\n\nFirst note.\n\n# Details\n\n- Detail\n\n## 講稿\n\nSecond note.\n\n## Sources\n\n- [PR](https://example.com/pr)';
  const slides = reportToSlides(report);
  assert.equal((slides.match(/<!--/g) || []).length, 2);
  assert.equal((slides.match(/## Sources/g) || []).length, 1);
  assert.match(slides, /First note\.\n-->/);
  assert.match(slides, /Second note\.\n-->/);
  assert.match(slides, /---\n\n# Details/);
  assert.match(slides, /https:\/\/example.com\/pr/);
});
