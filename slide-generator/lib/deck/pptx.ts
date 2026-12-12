import PptxGenJS from "pptxgenjs";
import { layoutDeck, PAGE, type ColorRole, type Element, type Frame, type Run, type TextBox } from "./layout.ts";
import type { Deck } from "./schema.ts";
import tokens from "./uncover-tokens.json" with { type: "json" };

// slide.json -> .pptx with editable text. Every box comes from layout.ts, the
// same arrangement the web slides use, and every color, size and spacing from
// uncover-tokens.json, measured from the web slides' theme. PptxGenJS writes
// the file directly, without a browser, so this also runs on Vercel.

const inch = (px: number) => px / 96;
const pt = (px: number) => Math.round(px * 0.75 * 100) / 100;

type Palette = Record<ColorRole, string>;
const palette = (invert: boolean): Palette => (invert ? tokens.colors.dark : tokens.colors.light);

// Strong text follows uncover: in a heading it takes the heading highlight
// color at the heading's weight, elsewhere it is bold.
function runOptions(run: Run, box: TextBox, colors: Palette, lang: string) {
  const inHeading = box.tag === "h1" || box.tag === "h2";
  const color = run.color
    ? colors[run.color]
    : run.strong && inHeading
      ? colors.headingStrong
      : colors[box.color];
  return {
    bold: box.bold || run.strong,
    color,
    lang,
    ...(run.link ? { hyperlink: { url: run.link }, underline: { style: "none" as const } } : {}),
  };
}

function addText(slide: PptxGenJS.Slide, box: TextBox, colors: Palette, lang: string) {
  const size = pt(box.size);
  const list = box.tag === "ul" || box.tag === "ol";
  const paragraphs = box.paragraphs.flatMap((paragraph, index) => {
    const last = index === box.paragraphs.length - 1;
    const paragraphOptions = {
      align: box.align,
      lineSpacing: Math.round(size * box.lineHeight * 100) / 100,
      paraSpaceAfter: last ? 0 : pt(box.gap),
      ...(list
        ? {
            // A filled bullet, a hollow one for sub-items as in the browser,
            // or a number.
            bullet: box.tag === "ol"
              ? { type: "number" as const, indent: pt(box.indent) }
              : { characterCode: paragraph.level ? "25E6" : "2022", indent: pt(box.indent) },
            indentLevel: paragraph.level ?? 0,
          }
        : {}),
    };
    // PptxGenJS reads paragraph options from more than the first run, so
    // every run of a paragraph carries them. breakLine on the last run ends
    // the paragraph.
    return paragraph.runs.map((run, i) => ({
      text: run.text,
      options: {
        ...runOptions(run, box, colors, lang),
        ...paragraphOptions,
        ...(i === paragraph.runs.length - 1 && !last ? { breakLine: true } : {}),
      },
    }));
  });
  slide.addText(paragraphs, {
    x: inch(box.x),
    y: inch(box.y),
    w: inch(box.w),
    h: inch(box.h),
    margin: 0,
    valign: box.anchor,
    fit: "none",
    wrap: true,
    fontFace: tokens.fontFamily,
    fontSize: size,
    charSpacing: pt(box.letterSpacing),
    color: colors[box.color],
    bold: box.bold,
  });
}

function addShape(pptx: PptxGenJS, slide: PptxGenJS.Slide, shape: Exclude<Element, TextBox>, colors: Palette) {
  switch (shape.kind) {
    case "rect":
    case "ellipse":
      slide.addShape(shape.kind === "rect" ? pptx.ShapeType.rect : pptx.ShapeType.ellipse, {
        x: inch(shape.x), y: inch(shape.y), w: inch(shape.w), h: inch(shape.h),
        fill: { color: colors[shape.fill!] },
        line: { type: "none" },
      });
      return;
    // A line spans the bounding box from (x, y) to (x + w, y + h):
    // h = 0 produces a horizontal line; w = 0 produces a vertical line.
    case "hline":
    case "vline":
      slide.addShape(pptx.ShapeType.line, {
        x: inch(shape.x), y: inch(shape.y), w: inch(shape.w), h: inch(shape.h),
        line: { color: colors[shape.color!], width: pt(shape.weight ?? 1) },
      });
  }
}

// uncover's page number: a triangle in the bottom-right corner, with the
// number inside it, right-aligned in the corner's padding.
function addPageNumber(pptx: PptxGenJS, slide: PptxGenJS.Slide, colors: Palette) {
  const { width, height, padding, fontSize } = tokens.pagination;
  slide.addShape(pptx.ShapeType.rtTriangle, {
    x: inch(PAGE.width - width), y: inch(PAGE.height - height), w: inch(width), h: inch(height),
    flipH: true,
    fill: { color: colors.paginate },
    line: { type: "none" },
  });
  const size = tokens.fontSize * fontSize;
  const lineHeight = size * tokens.lineHeight;
  slide.slideNumber = {
    x: inch(PAGE.width - width + padding),
    y: inch(PAGE.height - padding - lineHeight),
    w: inch(width - 2 * padding),
    h: inch(lineHeight),
    fontFace: tokens.fontFamily,
    fontSize: pt(size),
    color: colors.foreground,
    align: "right",
  };
}

function addFrame(pptx: PptxGenJS, frame: Frame, lang: string) {
  const colors = palette(frame.invert);
  const slide = pptx.addSlide();
  slide.background = { color: colors.background };
  if (frame.paginate) addPageNumber(pptx, slide, colors);
  for (const element of frame.elements) {
    if (element.kind === "text") addText(slide, element, colors, lang);
    else addShape(pptx, slide, element, colors);
  }
}

// Expects a valid deck: deckProblems(deck) is empty.
export async function deckToPptx(deck: Deck): Promise<Buffer> {
  const pptx = new PptxGenJS();
  pptx.defineLayout({ name: "MARP_16_9", width: inch(PAGE.width), height: inch(PAGE.height) });
  pptx.layout = "MARP_16_9";
  pptx.title = deck.title;
  pptx.theme = { headFontFace: tokens.fontFamily, bodyFontFace: tokens.fontFamily };
  for (const frame of layoutDeck(deck)) addFrame(pptx, frame, deck.lang);
  return (await pptx.write({ outputType: "nodebuffer" })) as Buffer;
}
