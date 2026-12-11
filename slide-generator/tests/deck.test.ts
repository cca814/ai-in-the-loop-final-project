import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import JSZip from 'jszip';
import { deckIssues, layoutIssues } from '../lib/deck/checks.ts';
import { contentDisposition, deckResponse, MAX_RESPONSE_BYTES, webPageResponse } from '../lib/deck/files.ts';
import { LAYOUT_ARRANGEMENTS, layoutDeck, layoutSlide, PAGE, type Frame, type TextBox } from '../lib/deck/layout.ts';
import { LAYOUT_NAMES } from '../lib/deck/layouts.ts';
import { deckToMarp, renderDeck } from '../lib/deck/marp.ts';
import { deckToPptx } from '../lib/deck/pptx.ts';
import { deckJsonSchema, deckProblems, SCHEMA_LAYOUTS, type Deck } from '../lib/deck/schema.ts';
import { escapeHtml, lineCount, pieces } from '../lib/deck/text.ts';
import tokens from '../lib/deck/uncover-tokens.json' with { type: 'json' };
import { deckToZip } from '../lib/deck/zip.ts';

const example: Deck = JSON.parse(readFileSync(new URL('../schemas/examples/slide.json', import.meta.url), 'utf8'));
const committedSchema = JSON.parse(readFileSync(new URL('../schemas/slide.schema.json', import.meta.url), 'utf8'));
// A deck of these slides. The slides may be invalid on purpose, so they are not checked here.
const deckOf = (...slides: object[]) => ({ version: 2, title: 'Test deck', lang: 'en', slides }) as Deck;
const pptxSlides = (zip: JSZip) => zip.file(/^ppt\/slides\/slide\d+\.xml$/);
// The text of a file in a ZIP, failing when the file is missing.
const readText = (zip: JSZip, name: string) => {
  const file = zip.file(name);
  assert.ok(file, `${name} is missing`);
  return file.async('string');
};
// The last box of a frame, which must be text: the source footer.
const lastText = (frame: Frame): TextBox => {
  const box = frame.elements.at(-1);
  assert.ok(box?.kind === 'text');
  return box;
};

test('every layout has a schema and an arrangement, and the example uses them all', () => {
  assert.deepEqual(SCHEMA_LAYOUTS, LAYOUT_NAMES);
  assert.deepEqual([...LAYOUT_ARRANGEMENTS].sort(), [...LAYOUT_NAMES].sort());
  assert.deepEqual(new Set(example.slides.map(slide => slide.layout)), new Set(LAYOUT_NAMES));
});

test('schemas/slide.schema.json is up to date with lib/deck/schema.ts (run npm run schema)', () => {
  assert.deepEqual(committedSchema, deckJsonSchema());
});

test('the example slide.json is a valid deck', () => {
  assert.deepEqual(deckProblems(example), []);
});

test('invalid decks are rejected with a path to the problem', () => {
  const bullets = { layout: 'bullets', title: 'T', bullets: [{ text: 'a' }] };
  const cases: [unknown, RegExp][] = [
    [{}, /^\/version/],
    [{ version: 1, pages: [{ title: 'x', bullets: [], notes: 'n', sources: [] }] }, /./],
    [{ ...deckOf(bullets), extra: true }, /Unrecognized key/],
    [deckOf(), /^\/slides/],
    [deckOf({ layout: 'unknown', title: 'T' }), /^\/slides\/0/],
    [deckOf({ ...bullets, title: 'two\nlines' }), /^\/slides\/0\/title/],
    [deckOf({ ...bullets, sources: [{ label: 'PR', url: 'http://example.com' }] }), /^\/slides\/0\/sources\/0\/url/],
    [deckOf({ ...bullets, sources: [{ label: 'PR', url: 'javascript:alert(1)' }] }), /^\/slides\/0\/sources\/0\/url/],
    [deckOf({ layout: 'table', title: 'T', header: ['a', 'b'], rows: [['1', '2', '3']] }), /^\/slides\/0\/rows\/0 has 3 cells/],
    [deckOf({ layout: 'status', title: 'T', done: [], inProgress: [], blocked: [] }), /^\/slides\/0 status needs/],
  ];
  for (const [deck, expected] of cases) {
    const [problem] = deckProblems(deck);
    assert.ok(problem, `accepted: ${JSON.stringify(deck)}`);
    assert.match(problem, expected);
  }
  assert.ok(deckProblems(deckOf({ layout: 'metrics', title: 'T', metrics: [] })).length >= 1);
});

test('**double asterisks** mark emphasis, and an unpaired marker stays text', () => {
  assert.deepEqual(pieces('a **b** c'), [
    { text: 'a ', strong: false }, { text: 'b', strong: true }, { text: ' c', strong: false },
  ]);
  assert.deepEqual(pieces('2 ** 3'), [{ text: '2 ** 3', strong: false }]);
  assert.equal(escapeHtml(`<a href="x">'&'</a>`), '&#60;a href=&#34;x&#34;&#62;&#39;&#38;&#39;&#60;/a&#62;');
});

test('wrapping is estimated by word, and Chinese takes about twice the width of Latin text', () => {
  const style = { size: 40, letterSpacing: 3 };
  assert.equal(lineCount('Short', 1000, style), 1);
  assert.ok(lineCount('word '.repeat(60), 1000, style) > 1);
  assert.ok(lineCount('中'.repeat(100), 1000, style) > lineCount('a'.repeat(100), 1000, style));
  // A word wider than the line still counts every line it takes.
  assert.ok(lineCount('x'.repeat(200), 300, style) >= 10);
});

test('every slide of the example fits on its page at full or reduced scale', () => {
  for (const frame of layoutDeck(example)) {
    assert.deepEqual(frame.overflow, [], frame.layout);
    assert.ok(frame.scale > 0 && frame.scale <= 1);
    for (const element of frame.elements) {
      const box = JSON.stringify({ layout: frame.layout, ...element });
      assert.ok(element.x >= 0 && element.y >= 0, box);
      assert.ok(element.x + element.w <= PAGE.width + 0.5 && element.y + element.h <= PAGE.height + 0.5, box);
    }
  }
});

test('longer text is set smaller, and text that cannot fit is reported', () => {
  const short = layoutSlide({ layout: 'bullets', title: 'T', bullets: [{ text: 'One point' }] }, 'en');
  const long = layoutSlide({
    layout: 'bullets', title: 'T',
    bullets: Array.from({ length: 6 }, () => ({ text: 'A rather long point that wraps '.repeat(3).trim(), sub: ['x'.repeat(90), 'y'.repeat(90), 'z'.repeat(90)] })),
  }, 'en');
  assert.equal(short.scale, 1);
  assert.ok(long.scale < 1);

  const huge = layoutSlide({
    layout: 'table', title: 'T', header: ['a', 'b', 'c', 'd', 'e'],
    rows: Array.from({ length: 6 }, () => Array.from({ length: 5 }, () => '很長的內容'.repeat(8))),
  }, 'zh-TW');
  assert.deepEqual(huge.overflow, ['its text is too long to fit on one slide']);
});

test('section slides are inverted, the title slide has no page number, and sources go in a footer', () => {
  const [title, , section, bullets] = layoutDeck(example);
  assert.equal(title.paginate, false);
  assert.equal(section.invert, true);
  const footer = lastText(bullets);
  assert.equal(footer.size, Math.round(tokens.fontSize * tokens.footer.fontSize));
  assert.deepEqual(footer.paragraphs[0].runs.map(run => run.text), ['Sources: ', 'PR #51']);
  assert.equal(footer.paragraphs[0].runs[1].link, example.slides[3].sources?.[0].url);
  // Labels follow the deck's language.
  const zhFooter = lastText(layoutSlide(example.slides[3], 'zh-TW'));
  assert.equal(zhFooter.paragraphs[0].runs[0].text, '來源：');
});

test('the Marp Markdown uses the deck theme, and the HTML has one slide per slide', () => {
  const markdown = deckToMarp(example);
  assert.match(markdown, /^---\nmarp: true\ntheme: deck\n/);
  assert.match(markdown, /lang: "en"/);
  assert.match(markdown, /<!-- _class: invert -->/);
  assert.match(markdown, /<!-- _paginate: false -->/);

  const { html, css } = renderDeck(example);
  assert.equal((html.match(/<svg data-marpit-svg/g) ?? []).length, example.slides.length);
  assert.match(css, /Noto Sans TC/);
  assert.match(html, /<strong>Week 12<\/strong>/);
  assert.match(html, /<a href="https:\/\/github\.com\/cca814\/ai-in-the-loop-final-project\/pull\/51"/);
});

test('slide text cannot add markup or scripts to the web slides', () => {
  const evil = '<script>alert(1)</script> <img src=x onerror=alert(1)> <!-- _class: x --> [link](javascript:x)';
  const { html } = renderDeck(deckOf(
    { layout: 'title', title: evil },
    { layout: 'bullets', title: '# heading', bullets: [{ text: evil }], sources: [{ label: '<b>', url: 'https://example.com/?a="b"&c=<d>' }] },
  ));
  // The only script is Marp's own Safari fix; the only tags are the ones marp.ts writes.
  const withoutMarpScript = html.replace(/<script>!function[\s\S]*?<\/script>/g, '');
  assert.doesNotMatch(withoutMarpScript, /<script|<img|<b>|href="javascript/);
  assert.match(html, /&#60;script&#62;alert\(1\)&#60;\/script&#62;/);
  assert.doesNotMatch(html, /data-class="x"/);
  // A URL that could break out of its attribute is not made a link.
  assert.doesNotMatch(html, /<a /);
  assert.match(html, /&#60;b&#62;/);
});

test('the PPTX has one slide per slide, with escaped text, links and the theme font', async () => {
  const zip = await JSZip.loadAsync(await deckToPptx(example));
  const read = (name: string) => readText(zip, name);
  assert.equal(pptxSlides(zip).length, example.slides.length);

  const first = await read('ppt/slides/slide1.xml');
  assert.match(first, /typeface="Noto Sans TC"/);
  assert.match(first, /<a:ea typeface="Noto Sans TC"/);
  assert.match(first, new RegExp(tokens.colors.light.background));

  // Strong text in a heading takes uncover's heading highlight color.
  assert.match(first, new RegExp(`${tokens.colors.light.headingStrong}"/>.*?<a:t>Week 12</a:t>`));
  assert.match(await read('ppt/slides/slide3.xml'), new RegExp(tokens.colors.dark.background));
  assert.match(await read('ppt/slides/_rels/slide4.xml.rels'), /Target="https:\/\/github\.com\/cca814\/ai-in-the-loop-final-project\/pull\/51"/);

  const escaped = await JSZip.loadAsync(await deckToPptx(deckOf({ layout: 'title', title: 'R&D <beta> "x"' })));
  assert.match(await readText(escaped, 'ppt/slides/slide1.xml'), /R&amp;D &lt;beta&gt; &quot;x&quot;/);
});

test('the ZIP opens offline: index.html with the slides, and the fonts beside it', async () => {
  const zip = await JSZip.loadAsync(await deckToZip(example));
  const html = await readText(zip, 'presentation/index.html');
  assert.equal((html.match(/<svg data-marpit-svg/g) ?? []).length, example.slides.length);
  assert.match(html, /<title>AI in the Loop Week 12 Progress Report<\/title>/);
  const fonts = zip.file(/^presentation\/fonts\/.+\.woff2$/).map(file => file.name.replace('presentation/', ''));
  const named = [...html.matchAll(/url\((fonts\/[\w.-]+\.woff2)\)/g)].map(match => match[1]);
  assert.deepEqual(named.sort(), fonts.sort());
  assert.ok(fonts.length > 0 && fonts.length < 50);
  assert.ok(zip.file('presentation/README.txt'));
});

test('a Chinese ZIP stays under the Vercel response limit', async () => {
  const deck = {
    ...deckOf(
      { layout: 'title', title: '人工智慧專題第十二週進度報告', subtitle: '投影片產生器與意圖監督系統' },
      {
        layout: 'bullets',
        title: '本週完成的工作',
        bullets: [
          { text: '投影片改為在使用者儲存報告之後另外產生，模型從十三種版面中挑選，每張投影片在回傳前都會經過檢查' },
          { text: '網頁投影片改用 marp-core，簡報檔改用 PptxGenJS，兩種格式共用同一份資料與同一套版面計算' },
          { text: '部署到 Vercel 時不再需要 Chromium，函式的大小與啟動時間都明顯下降' },
        ],
      },
      {
        layout: 'table',
        title: '遇到的問題與下一步',
        header: ['問題', '原因', '處理方式'],
        rows: [
          ['匯出的壓縮檔超過限制', '字型檔案全部打包', '只放入投影片用到的字'],
          ['模型偶爾輸出過長的文字', '提示沒有說明長度上限', '檢查後要求模型重新修正'],
          ['報告與投影片可能不同步', '兩者在不同時間產生', '儲存報告時刪除舊的投影片'],
        ],
      },
    ),
    lang: 'zh-TW',
  } as Deck;
  const file = await deckToZip(deck);
  assert.ok(file.length < MAX_RESPONSE_BYTES, `${file.length} bytes`);
});
test('the web slides are a page to open, not a download, and load their fonts from the site', async () => {
  const response = await webPageResponse(example);
  assert.equal(response.headers.get('content-type'), 'text/html; charset=utf-8');
  assert.equal(response.headers.get('content-disposition'), null);
  assert.match(response.headers.get('content-security-policy') ?? '', /default-src 'none'.*font-src 'self'/);
  const html = await response.text();
  assert.equal((html.match(/<svg data-marpit-svg/g) ?? []).length, example.slides.length);
  // From /slides/{id}, one folder up is the site root, where public/fonts is served.
  assert.match(html, /url\(\.\.\/fonts\/[\w.-]+\.woff2\)/);
  assert.equal(new URL('../fonts/a.woff2', 'https://x.test/reports/slides/p').pathname, '/reports/fonts/a.woff2');
});

test('downloads are attachments', async () => {
  const response = await deckResponse(example, 'pptx', example.title);
  assert.match(response.headers.get('content-disposition') ?? '', /^attachment;/);
  assert.equal(response.headers.get('content-security-policy'), null);
});

test('layout rules: title first, varied layouts, no runs of the same layout', () => {
  assert.deepEqual(layoutIssues(['title', 'bullets', 'metrics', 'closing']), []);
  const issues = layoutIssues(['bullets', 'bullets', 'bullets', 'section', 'title', 'closing', 'bullets']);
  for (const expected of [/Slide 1 must use/, /Slides 1–3 all use "bullets"/, /Slide 5 \(title\)/, /Slide 6 \(closing\)/, /at most 40% of the slides/]) {
    assert.ok(issues.some(issue => expected.test(issue)), `${expected} in ${issues.join(' | ')}`);
  }
  assert.ok(layoutIssues(['title', 'section', 'section', 'bullets']).some(issue => /divider must be followed/.test(issue)));
});

test('deck checks: links must come from the report, text must fit, and the schema must pass', () => {
  const report = 'See https://github.com/cca814/ai-in-the-loop-final-project/pull/51.';
  assert.deepEqual(deckIssues(example, report).hard, []);
  assert.match(deckIssues(example, 'no links').hard[0], /Slide 4 \(bullets\): the source .* is not in the report/);
  assert.match(deckIssues({ version: 2 }, report).hard[0], /^Schema: /);

  const tooLong = { ...deckOf({
    layout: 'table', title: 'T', header: ['a', 'b', 'c', 'd', 'e'],
    rows: Array.from({ length: 6 }, () => Array.from({ length: 5 }, () => '很長的內容'.repeat(8))),
  }), lang: 'zh-TW' };
  assert.deepEqual(deckIssues(tooLong, report).hard, ['Slide 1 (table): its text is too long to fit on one slide. Shorten it or split it across slides.']);
});

test('downloads are named after the deck, with an ASCII fallback', () => {
  assert.equal(contentDisposition('週報 Week 12', 'pptx'),
    "attachment; filename=\"slides.pptx\"; filename*=UTF-8''%E9%80%B1%E5%A0%B1%20Week%2012.pptx");
  assert.match(contentDisposition('a/b:c', 'zip'), /filename\*=UTF-8''a%20b%20c\.zip$/);
});
