import JSZip from "jszip";
import { fontFaceCss, readFontFile } from "./fonts.ts";
import { renderDeck } from "./marp.ts";
import type { Deck } from "./schema.ts";
import { escapeHtml } from "./text.ts";

// slide.json -> a ZIP that opens offline in a browser: index.html holds the
// slides, their CSS and a small viewer, and fonts/ holds only the Noto Sans TC
// files for the characters on the slides.

const VIEWER_CSS = `
html, body { margin: 0; height: 100%; background: #000; overflow: hidden; }
.marpit > svg { display: none; position: fixed; inset: 0; width: 100vw; height: 100vh; }
.marpit > svg.active { display: block; }
.deck-hint { position: fixed; left: 12px; bottom: 8px; color: #888; font: 12px sans-serif; opacity: 0; transition: opacity .3s; }
.deck-hint.visible { opacity: 1; }
@media print {
  html, body { height: auto; overflow: visible; background: none; }
  .marpit > svg { display: block; position: static; width: 100%; height: auto; break-after: page; }
  .deck-hint { display: none; }
}
`;

// Arrow keys, Page Up/Down, space, Home and End move between slides; a click
// on the right or left half goes forward or back; F toggles full screen. The
// slide number is kept in the URL hash, so a reload stays on the same slide.
const VIEWER_JS = `
(() => {
  const slides = [...document.querySelectorAll('.marpit > svg')];
  const hint = document.querySelector('.deck-hint');
  let current = 0;
  const show = (index) => {
    current = Math.max(0, Math.min(slides.length - 1, index));
    slides.forEach((slide, i) => slide.classList.toggle('active', i === current));
    hint.textContent = (current + 1) + ' / ' + slides.length + '  ·  ← → to move, F for full screen';
    hint.classList.add('visible');
    clearTimeout(show.timer);
    show.timer = setTimeout(() => hint.classList.remove('visible'), 1500);
    history.replaceState(null, '', '#' + (current + 1));
  };
  const fromHash = () => (Number.parseInt(location.hash.slice(1), 10) || 1) - 1;
  document.addEventListener('keydown', (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const forward = ['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter'];
    const back = ['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'];
    if (forward.includes(event.key)) show(current + 1);
    else if (back.includes(event.key)) show(current - 1);
    else if (event.key === 'Home') show(0);
    else if (event.key === 'End') show(slides.length - 1);
    else if (event.key === 'f' || event.key === 'F') {
      if (document.fullscreenElement) document.exitFullscreen();
      else document.documentElement.requestFullscreen?.();
    } else return;
    event.preventDefault();
  });
  document.addEventListener('click', (event) => {
    if (event.target.closest('a')) return;
    show(current + (event.clientX > innerWidth / 2 ? 1 : -1));
  });
  addEventListener('hashchange', () => { if (fromHash() !== current) show(fromHash()); });
  show(fromHash());
})();
`;

// With subset, only the font files the slides' characters need are named.
export async function deckToHtml(
  deck: Deck,
  fontUrl: (file: string) => string,
  { subset = false } = {},
): Promise<{ html: string; fonts: string[] }> {
  const rendered = renderDeck(deck);
  const fonts = await fontFaceCss(fontUrl, subset ? rendered.html + JSON.stringify(deck) : undefined);
  const html = `<!doctype html>
<html lang="${escapeHtml(deck.lang)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(deck.title)}</title>
<style>${fonts.css}</style>
<style>${rendered.css}</style>
<style>${VIEWER_CSS}</style>
</head>
<body>
${rendered.html}
<div class="deck-hint" aria-live="polite"></div>
<script>${VIEWER_JS}</script>
</body>
</html>
`;
  return { html, fonts: fonts.files };
}

// The page served by the web export. The fonts are the same files, copied to
// public/fonts by scripts/copy-fonts.ts; fontUrl gives their URL relative to
// the page, so it works under any path prefix.
export async function deckToWebPage(deck: Deck, fontUrl: (file: string) => string): Promise<Buffer> {
  const { html } = await deckToHtml(deck, fontUrl);
  return Buffer.from(html);
}

export async function deckToZip(deck: Deck): Promise<Buffer> {
  const { html, fonts } = await deckToHtml(deck, file => `fonts/${file}`, { subset: true });
  const zip = new JSZip();
  const folder = zip.folder("presentation")!;
  folder.file("index.html", html);
  const fontFolder = folder.folder("fonts")!;
  await Promise.all(fonts.map(async file => fontFolder.file(file, await readFontFile(file), { compression: "STORE" })));
  folder.file(
    "README.txt",
    "Open index.html in a browser. Use the arrow keys to move between slides and F for full screen.\n" +
      "Keep the fonts folder next to index.html.\n\n" +
      "The font is Noto Sans TC, licensed under the SIL Open Font License 1.1.\n",
  );
  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE", compressionOptions: { level: 6 } });
}
