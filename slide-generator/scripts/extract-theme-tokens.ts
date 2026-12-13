// Measures the Marp deck theme (uncover plus lib/deck/theme.ts) in Chromium
// and writes the values the PPTX renderer and the text measurer need to
// lib/deck/uncover-tokens.json. Run it after changing the theme or upgrading
// @marp-team/marp-core: npm run theme:tokens
//
// Needs Playwright's Chromium: npx playwright install chromium
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { Marp } from '@marp-team/marp-core';
import { chromium } from 'playwright';
import { FONT_FAMILY, FONT_PACKAGE_DIR, fontFaceCss } from '../lib/deck/fonts.ts';
import { THEME_CSS, THEME_NAME } from '../lib/deck/theme.ts';

const OUTPUT = new URL('../lib/deck/uncover-tokens.json', import.meta.url);
const marpVersion = JSON.parse(readFileSync(new URL('../node_modules/@marp-team/marp-core/package.json', import.meta.url), 'utf8')).version;

const SAMPLE = `---
marp: true
theme: ${THEME_NAME}
paginate: true
footer: Footer
---

# Heading **strong**

## Second **strong**

Paragraph with a [link](https://example.com)

| a | b |
| - | - |
| 1 | 2 |
| 3 | 4 |

---

<!-- _class: invert -->

# Inverted

Paragraph
`;

// Initialize a clean Marp instance without extra plugins and render the sample slide.
const marp = new Marp({ math: false, emoji: { shortcode: false, unicode: false }, script: false });
marp.themeSet.add(THEME_CSS);
const { html, css } = marp.render(SAMPLE);
// Generate @font-face CSS rules pointing to local font files (file:// URLs).
const fonts = await fontFaceCss(file => pathToFileURL(path.join(FONT_PACKAGE_DIR, 'files', file)).href);
// Printable ASCII characters (codes 32 to 126) for width probing.
const ASCII = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i));
// Assemble an isolated HTML document for headless browser font-metrics measurement.
// .probe uses a 100px font size to minimize sub-pixel rounding errors.
const page = `<!doctype html><meta charset="utf-8"><style>${fonts.css}${css}
.probe { font-family: '${FONT_FAMILY}'; font-size: 100px; letter-spacing: 0; white-space: pre; position: absolute; }
</style>${html}<div id="probes"></div>`;

const dir = await mkdtemp(path.join(tmpdir(), 'deck-tokens-'));
const browser = await chromium.launch();
try {
  const file = path.join(dir, 'index.html');
  await writeFile(file, page);
  const tab = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await tab.goto(pathToFileURL(file).href);
  const tokens = await tab.evaluate(async ({ family, ascii }) => {
    await document.fonts.load(`400 100px "${family}"`, 'Aa中');
    await document.fonts.load(`700 100px "${family}"`, 'Aa中');
    await document.fonts.ready;

    // Runtime null-check assertion; fails loudly when the sample does not render a required element.
    const must = <T,>(value: T | null, what: string): T => {
      if (value == null) throw new Error(`The sample has no ${what}.`);
      return value;
    };
    const [light, dark] = document.querySelectorAll('section');
    // Marp themes normalize layout metrics to explicit "px" strings in computed styles, so parseFloat safely extracts the numeric value.
    const px = (value: string) => Number.parseFloat(value);

    // A CSS color as RRGGBB, with any alpha mixed onto the background, because
    // the PPTX colors here are all solid.
    const solid = (color: string, background: string) => {
      const canvas = must(document.createElement('canvas').getContext('2d'), '2D canvas');
      canvas.fillStyle = background;
      canvas.fillRect(0, 0, 1, 1);
      canvas.fillStyle = color;
      canvas.fillRect(0, 0, 1, 1);
      const [r, g, b] = canvas.getImageData(0, 0, 1, 1).data;
      return [r, g, b].map(n => n.toString(16).padStart(2, '0')).join('').toUpperCase();
    };
    const colorOf = (section: HTMLElement, cssValue: string) => {
      const probe = document.createElement('span');
      probe.style.color = cssValue;
      section.appendChild(probe);
      const value = getComputedStyle(probe).color;
      probe.remove();
      return value;
    };
    const palette = (section: HTMLElement) => {
      const background = getComputedStyle(section).backgroundColor;
      const get = (name: string) => solid(colorOf(section, `var(${name})`), background);
      return {
        background: solid(background, '#ffffff'),
        foreground: get('--color-foreground'),
        highlight: get('--color-highlight'),
        headingStrong: get('--color-highlight-heading'),
        header: get('--color-header'),
        paginate: get('--color-background-paginate'),
        done: get('--color-done'),
        blocked: get('--color-blocked'),
      };
    };

    const section = getComputedStyle(light);
    const fontSize = px(section.fontSize);
    const h1 = getComputedStyle(must(light.querySelector('h1'), 'h1'));
    const h2 = getComputedStyle(must(light.querySelector('h2'), 'h2'));
    const after = getComputedStyle(light, '::after');
    const footer = getComputedStyle(must(light.querySelector('footer'), 'footer'));
    // width and height include the padding when box-sizing is border-box.
    const outer = (size: string, start: string, end: string) =>
      after.boxSizing === 'border-box' ? px(size) : px(size) + px(start) + px(end);
    const th = getComputedStyle(must(light.querySelector('th'), 'table header'));
    const td = getComputedStyle(must(light.querySelector('td'), 'table cell'));

    const widths = (weight: string) => {
      const probes = must(document.getElementById('probes'), 'probe container');
      const result: Record<string, number> = {};
      for (const character of [...ascii, '中']) {
        const span = document.createElement('span');
        span.className = 'probe';
        span.style.fontWeight = weight;
        span.textContent = character;
        probes.appendChild(span);
        result[character === '中' ? 'wide' : character] = Math.round(span.getBoundingClientRect().width) / 100;
        span.remove();
      }
      return result;
    };

    return {
      page: { width: light.offsetWidth, height: light.offsetHeight },
      padding: { x: px(section.paddingLeft), y: px(section.paddingTop) },
      fontSize,
      letterSpacing: px(section.letterSpacing),
      lineHeight: Math.round((px(section.lineHeight) / fontSize) * 1000) / 1000,
      heading: {
        h1: px(h1.fontSize) / fontSize,
        h2: px(h2.fontSize) / fontSize,
        weight: Number(h1.fontWeight),
      },
      colors: { light: palette(light), dark: palette(dark) },
      pagination: {
        width: outer(after.width, after.paddingLeft, after.paddingRight),
        height: outer(after.height, after.paddingTop, after.paddingBottom),
        padding: px(after.paddingRight),
        fontSize: px(after.fontSize) / fontSize,
      },
      footer: { fontSize: px(footer.fontSize) / fontSize, bottom: px(footer.bottom), letterSpacing: px(footer.letterSpacing) },
      table: { headBorder: px(th.borderBottomWidth), rowBorder: px(td.borderBottomWidth) },
      charWidths: { regular: widths('400'), bold: widths('700') },
    };
  }, { family: FONT_FAMILY, ascii: ASCII });

  const output = {
    $comment: 'Measured from the Marp deck theme by scripts/extract-theme-tokens.ts. Do not edit by hand.',
    theme: 'uncover',
    marpCore: marpVersion,
    fontFamily: FONT_FAMILY,
    ...tokens,
  };
  await writeFile(OUTPUT, JSON.stringify(output, null, 2) + '\n');
  console.log(`Wrote ${OUTPUT.pathname}`);
} finally {
  await browser.close();
  await rm(dir, { recursive: true, force: true });
}
