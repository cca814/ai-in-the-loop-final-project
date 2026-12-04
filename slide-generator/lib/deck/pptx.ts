import PptxGenJS from "pptxgenjs";
import type { Deck, DeckPage } from "./model.ts";
import { THEME } from "./theme.ts";

// Deck -> .pptx with editable text boxes and speaker notes. PptxGenJS writes the
// file directly, without a browser, so this also runs on Vercel.

// LAYOUT_WIDE is 13.333 x 7.5 inches (16:9). Positions are in inches.
const PAGE = { width: 13.333, margin: 0.6 };
const WIDTH = PAGE.width - 2 * PAGE.margin;
// Chinese characters, Chinese punctuation and full-width forms.
const WIDE_CHARACTER = /[\p{Script=Han}\u3000-\u303F\uFF00-\uFF60\uFFE0-\uFFE6]/u;

// Rough text width: a wide character is about one em, other
// characters about half an em. Good enough to choose a font size that fits.
function emWidth(text: string): number {
  let width = 0;
  for (const character of text) width += WIDE_CHARACTER.test(character) ? 1 : 0.55;
  return width;
}

type Box = { width: number; height: number; sizes: readonly number[]; lineHeight?: number; gap?: number };

// The largest font size whose wrapped lines fit in the box, or the smallest
// size if none fits. PowerPoint only shrinks text when it is edited, so the
// size is chosen here.
export function fitFontSize(paragraphs: string[], { width, height, sizes, lineHeight = 1.2, gap = 0 }: Box): number {
  for (const size of sizes) {
    const lines = paragraphs.reduce((sum, text) => sum + Math.max(1, Math.ceil((emWidth(text) * size) / (width * 72))), 0);
    if (lines * size * lineHeight + gap * Math.max(0, paragraphs.length - 1) <= height * 72) return size;
  }
  return sizes[sizes.length - 1];
}

function addPage(pptx: PptxGenJS, page: DeckPage): void {
  const { font, colors, sizes } = THEME;
  const slide = pptx.addSlide();
  slide.background = { color: colors.background };

  slide.addText(page.title, {
    x: PAGE.margin, y: 0.4, w: WIDTH, h: 0.95, margin: 0, valign: "bottom",
    fontFace: font, bold: true, color: colors.title,
    fontSize: fitFontSize([page.title], { width: WIDTH, height: 0.95, sizes: sizes.title }),
  });
  slide.addShape(pptx.ShapeType.line, { x: PAGE.margin, y: 1.45, w: WIDTH, h: 0, line: { color: colors.accent, width: 2 } });

  const bodyHeight = page.sources.length ? 4.65 : 5.3;
  if (page.bullets.length) {
    const size = fitFontSize(page.bullets, { width: WIDTH - 0.4, height: bodyHeight, sizes: sizes.body, gap: 8 });
    slide.addText(page.bullets.map(text => ({ text, options: { bullet: { indent: size }, breakLine: true } })), {
      x: PAGE.margin, y: 1.7, w: WIDTH, h: bodyHeight, margin: 0, valign: "top",
      fontFace: font, fontSize: size, color: colors.text, paraSpaceAfter: 8,
    });
  }

  if (page.sources.length) {
    const runs = page.sources.flatMap(({ label, url }, index) => [
      { text: index ? "  ·  " : "Sources: ", options: { color: colors.muted } },
      { text: label, options: { hyperlink: { url, tooltip: url }, color: colors.accent } },
    ]);
    slide.addText(runs, { x: PAGE.margin, y: 6.5, w: WIDTH - 1, h: 0.6, margin: 0, valign: "top", fontFace: font, fontSize: sizes.sources });
  }

  slide.slideNumber = {
    x: PAGE.width - PAGE.margin - 0.6, y: 6.95, w: 0.6, h: 0.3,
    fontFace: font, fontSize: sizes.pageNumber, color: colors.muted, align: "right",
  };
  slide.addNotes(page.notes);
}

// Expects a deck that already passed isDeck.
export async function deckToPptx(deck: Deck): Promise<Buffer> {
  const pptx = new PptxGenJS();
  pptx.layout = "LAYOUT_WIDE";
  pptx.title = deck.pages[0].title;
  for (const page of deck.pages) addPage(pptx, page);
  return (await pptx.write({ outputType: "nodebuffer" })) as Buffer;
}
