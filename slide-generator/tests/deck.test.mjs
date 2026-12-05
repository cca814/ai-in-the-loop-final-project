import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import JSZip from 'jszip';
import { deckProblem, isDeck } from '../lib/deck/model.ts';
import { deckToPptx, fitFontSize, LAYOUT } from '../lib/deck/pptx.ts';

const example = JSON.parse(readFileSync(new URL('../schemas/examples/slide.json', import.meta.url), 'utf8'));
const slideFiles = zip => zip.file(/^ppt\/slides\/slide\d+\.xml$/);

test('the example slide.json is a valid deck, and invalid decks are reported', () => {
  assert.equal(isDeck(example), true);
  for (const deck of [{}, { version: 2, pages: example.pages }, { version: 1, pages: [] },
    { version: 1, pages: [{ ...example.pages[0], notes: '' }] },
    { version: 1, pages: [{ ...example.pages[0], sources: [{ label: 'a', url: 'http://a.example' }] }] },
    { ...example, extra: true }]) {
    assert.equal(isDeck(deck), false);
    assert.equal(typeof deckProblem(deck), 'string');
  }
});

test('the example deck becomes a PPTX with one slide per page', async () => {
  const zip = await JSZip.loadAsync(await deckToPptx(example));
  assert.equal(slideFiles(zip).length, example.pages.length);
  assert.match(await zip.file('ppt/slides/slide1.xml').async('string'), new RegExp(example.pages[0].title));
});

test('slide text is escaped, and notes and source links are kept', async () => {
  const deck = { version: 1, pages: [
    { title: 'R&D <beta>', bullets: ['First "point"', '中文內容'], notes: 'Say this & that.', sources: [{ label: 'PR #1', url: 'https://example.com/pr/1' }] },
    { title: 'Second', bullets: [], notes: 'More notes.', sources: [] },
  ] };
  const zip = await JSZip.loadAsync(await deckToPptx(deck));
  const read = name => zip.file(name).async('string');

  assert.equal(slideFiles(zip).length, 2);
  const first = await read('ppt/slides/slide1.xml');
  for (const text of ['R&amp;D &lt;beta&gt;', 'First &quot;point&quot;', '中文內容', 'PR #1']) assert.match(first, new RegExp(text), text);
  assert.match(await read('ppt/slides/_rels/slide1.xml.rels'), /Target="https:\/\/example\.com\/pr\/1"/);
  assert.match(await read('ppt/notesSlides/notesSlide1.xml'), /Say this &amp; that\./);
  assert.match(await read('ppt/notesSlides/notesSlide2.xml'), /More notes\./);
});

test('the layout boxes stay on the page and do not overlap from top to bottom', () => {
  const { page, title, rule, body, sources, pageNumber } = LAYOUT;
  const order = [title, rule, body, sources, pageNumber];
  for (const box of order) {
    assert.ok(box.x >= 0 && box.y >= 0 && box.w > 0 && box.h >= 0, JSON.stringify(box));
    assert.ok(box.x + box.w <= page.width && box.y + box.h <= page.height, JSON.stringify(box));
  }
  for (let i = 1; i < order.length; i++) {
    assert.ok(order[i - 1].y + order[i - 1].h <= order[i].y, `box ${i} overlaps the one above it`);
  }
});

test('longer text gets a smaller font', () => {
  const box = { width: 12, height: 5, sizes: [24, 20, 16, 12] };
  assert.equal(fitFontSize(['Short'], box), 24);
  assert.ok(fitFontSize(Array(12).fill('A long bullet '.repeat(12)), box) < 24);
  assert.ok(fitFontSize(['中'.repeat(800)], box) < fitFontSize(['a'.repeat(800)], box));
});
