// Renders a deck both ways and compares them slide by slide:
//   web:  Marp HTML -> PNG with Playwright's Chromium
//   PPTX: PptxGenJS -> PDF with LibreOffice -> PNG with pdftoppm
// For each slide it writes web, PPTX and difference images side by side, and
// prints the share of pixels that differ.
//
// Usage: npm run visual:diff -- [deck.json] [output folder] [--max 0.05]
// Defaults: schemas/examples/slide.json, .visual-diff/, no maximum.
//
// Needs Playwright's Chromium (npx playwright install chromium), LibreOffice
// (soffice), pdftoppm (poppler-utils) and Noto Sans TC or Noto Sans CJK TC
// installed for LibreOffice. LibreOffice does not draw exactly like
// PowerPoint, so open the PPTX in PowerPoint too after larger changes.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import pixelmatch from 'pixelmatch';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { FONT_PACKAGE_DIR } from '../lib/deck/fonts.ts';
import { deckToPptx } from '../lib/deck/pptx.ts';
import { deckProblems } from '../lib/deck/schema.ts';
import { deckToHtml } from '../lib/deck/zip.ts';

const args = process.argv.slice(2);
const maxIndex = args.indexOf('--max');
const max = maxIndex >= 0 ? Number(args.splice(maxIndex, 2)[1]) : Infinity;
const deckPath = path.resolve(args[0] ?? 'schemas/examples/slide.json');
const out = path.resolve(args[1] ?? '.visual-diff');

const deck = JSON.parse(readFileSync(deckPath, 'utf8'));
const [problem] = deckProblems(deck);
if (problem) throw new Error(`${deckPath} is not a valid deck: ${problem}`);

rmSync(out, { recursive: true, force: true });
mkdirSync(path.join(out, 'pdf'), { recursive: true });

// Web slides.
const { html } = await deckToHtml(deck, file => pathToFileURL(path.join(FONT_PACKAGE_DIR, 'files', file)).href);
writeFileSync(path.join(out, 'index.html'), html);
const browser = await chromium.launch();
const web = [];
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await page.goto(pathToFileURL(path.join(out, 'index.html')).href);
  await page.addStyleTag({ content: '.deck-hint { display: none !important; }' });
  const count = await page.evaluate(() => document.querySelectorAll('.marpit > svg').length);
  for (let i = 1; i <= count; i++) {
    await page.evaluate(n => { location.hash = `#${n}`; }, i);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(100);
    web.push(PNG.sync.read(await page.screenshot()));
  }
} finally {
  await browser.close();
}

// PPTX slides. LibreOffice finds Noto Sans TC, or Noto Sans CJK TC under that
// name through a temporary fontconfig alias.
const pptxFile = path.join(out, 'deck.pptx');
writeFileSync(pptxFile, await deckToPptx(deck));
const fontConfig = path.join(out, 'fonts.conf');
writeFileSync(fontConfig, `<?xml version="1.0"?>
<!DOCTYPE fontconfig SYSTEM "fonts.dtd">
<fontconfig>
  <include ignore_missing="yes">/etc/fonts/fonts.conf</include>
  <match target="pattern">
    <test qual="any" name="family"><string>Noto Sans TC</string></test>
    <edit name="family" mode="append" binding="weak"><string>Noto Sans CJK TC</string></edit>
  </match>
</fontconfig>
`);
const env = { ...process.env, FONTCONFIG_FILE: fontConfig };
execFileSync('soffice', [
  `-env:UserInstallation=${pathToFileURL(path.join(out, 'lo-profile')).href}`,
  '--headless', '--convert-to', 'pdf', '--outdir', path.join(out, 'pdf'), pptxFile,
], { env, stdio: 'ignore' });
execFileSync('pdftoppm', ['-png', '-r', '96', '-scale-to-x', '1280', '-scale-to-y', '720',
  path.join(out, 'pdf', 'deck.pdf'), path.join(out, 'pdf', 'slide')], { env });
const pptx = readdirSync(path.join(out, 'pdf'))
  .filter(name => name.endsWith('.png'))
  .sort()
  .map(name => PNG.sync.read(readFileSync(path.join(out, 'pdf', name))));

if (pptx.length !== web.length) throw new Error(`web has ${web.length} slides, PPTX has ${pptx.length}`);

let worst = 0;
console.log('slide  layout        differing pixels');
web.forEach((a, i) => {
  const b = pptx[i];
  const { width, height } = a;
  const diff = new PNG({ width, height });
  const changed = pixelmatch(a.data, b.data, diff.data, width, height, { threshold: 0.2 });
  const share = changed / (width * height);
  worst = Math.max(worst, share);

  // web | PPTX | difference, side by side.
  const sheet = new PNG({ width: width * 3, height });
  for (const [index, image] of [a, b, diff].entries()) PNG.bitblt(image, sheet, 0, 0, width, height, index * width, 0);
  const name = `slide-${String(i + 1).padStart(2, '0')}.png`;
  writeFileSync(path.join(out, name), PNG.sync.write(sheet));
  console.log(`${String(i + 1).padStart(5)}  ${deck.slides[i].layout.padEnd(12)}  ${(share * 100).toFixed(2)}%`);
});
console.log(`\nImages: ${out}`);
if (worst > max) {
  console.error(`The largest difference, ${(worst * 100).toFixed(2)}%, is above --max ${max * 100}%.`);
  process.exit(1);
}
