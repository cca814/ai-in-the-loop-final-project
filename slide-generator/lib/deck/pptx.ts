import PptxGenJS from "pptxgenjs";
import type { Deck, DeckPage } from "./model.ts";
import { THEME } from "./theme.ts";

// Deck -> .pptx with editable text boxes and speaker notes. PptxGenJS writes the
// file directly, without a browser, so this also runs on Vercel.

// LAYOUT_WIDE is 13.333 x 7.5 inches (16:9). Positions and sizes are in inches.
// Each box is placed from its neighbors, so changing one size moves the others
// instead of making them overlap. Every page has the same layout: the sources
// line is kept even when a page has no sources.
const PAGE = { width: 13.333, height: 7.5, margin: 0.6 };
const WIDTH = PAGE.width - 2 * PAGE.margin;

const title = { x: PAGE.margin, y: 0.4, w: WIDTH, h: 0.95 };
const rule = { x: PAGE.margin, y: title.y + title.h + 0.1, w: WIDTH, h: 0 };
const pageNumber = { x: PAGE.width - PAGE.margin - 0.6, y: PAGE.height - 0.25 - 0.3, w: 0.6, h: 0.3 };
const sources = { x: PAGE.margin, y: pageNumber.y - 0.45, w: pageNumber.x - 0.4 - PAGE.margin, h: 0.45 };
const bodyTop = rule.y + 0.25;
const body = { x: PAGE.margin, y: bodyTop, w: WIDTH, h: sources.y - 0.15 - bodyTop };

export const LAYOUT = { page: PAGE, title, rule, body, sources, pageNumber };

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
    ...title, margin: 0, valign: "bottom",
    fontFace: font, bold: true, color: colors.title,
    fontSize: fitFontSize([page.title], { width: title.w, height: title.h, sizes: sizes.title }),
  });
  slide.addShape(pptx.ShapeType.line, { ...rule, line: { color: colors.accent, width: 2 } });

  if (page.bullets.length) {
    // The text is narrower than the box by the bullet indent.
    const size = fitFontSize(page.bullets, { width: body.w - 0.4, height: body.h, sizes: sizes.body, gap: 8 });
    slide.addText(page.bullets.map(text => ({ text, options: { bullet: { indent: size }, breakLine: true } })), {
      ...body, margin: 0, valign: "top",
      fontFace: font, fontSize: size, color: colors.text, paraSpaceAfter: 8,
    });
  }

  if (page.sources.length) {
    const runs = page.sources.flatMap(({ label, url }, index) => [
      { text: index ? "  ·  " : "Sources: ", options: { color: colors.muted } },
      { text: label, options: { hyperlink: { url, tooltip: url }, color: colors.accent } },
    ]);
    slide.addText(runs, { ...sources, margin: 0, valign: "top", fontFace: font, fontSize: sizes.sources });
  }

  slide.slideNumber = {
    ...pageNumber,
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
