import type { LayoutName } from "./layouts.ts";
import type { Deck, Slide, SlideOf, Source } from "./schema.ts";
import { lineCount, naturalWidth, pieces, plain, type TextStyle } from "./text.ts";
import tokens from "./uncover-tokens.json" with { type: "json" };

// The arrangement of every slide, shared by both renderers. A slide becomes a
// Frame: boxes at fixed positions in px on the 1280 × 720 page. marp.ts draws
// each box as an absolutely placed element inside a Marp slide, and pptx.ts as
// a PPTX text box or shape, so the two outputs differ only where a browser and
// PowerPoint wrap a line differently.
//
// Sizes follow uncover: a 40px base, headings at 2em and 1.7em, line height
// 1.4 and 3px letter spacing. As in uncover, a slide's content is centered
// vertically. When it does not fit, every size shrinks by the same scale.

export const PAGE = tokens.page;
const BASE = tokens.fontSize;
const LETTER_SPACING = tokens.letterSpacing;
const LINE_HEIGHT = tokens.lineHeight;
const CONTENT = {
  x: tokens.padding.x,
  width: PAGE.width - 2 * tokens.padding.x,
  // Clear of the page number corner and the footer.
  top: tokens.padding.y + 10,
  bottom: PAGE.height - 80,
};
const SCALES = [1, 0.9, 0.8, 0.7, 0.6, 0.5];
// Estimates wrap against a slightly narrower box, so a line that only just
// fits is counted as wrapping rather than overflowing.
const MEASURE = 0.96;

export type ColorRole =
  | "foreground" | "highlight" | "headingStrong" | "header" | "paginate" | "background" | "done" | "blocked";

export type Run = { text: string; strong: boolean; link?: string; color?: ColorRole };
export type Paragraph = { runs: Run[]; level?: 0 | 1 };
export type Tag = "h1" | "h2" | "p" | "ul" | "ol";

export type TextBox = {
  kind: "text";
  x: number; y: number; w: number; h: number;
  tag: Tag;
  paragraphs: Paragraph[];
  size: number;
  bold: boolean;
  color: ColorRole;
  align: "left" | "center";
  letterSpacing: number;
  lineHeight: number;
  // Space after every paragraph but the last.
  gap: number;
  // List indent per level.
  indent: number;
  // The edge the text keeps to. A box whose text wraps to more lines than
  // estimated, as in a PPTX opened without the deck's font, grows from the
  // other edge. Text with more text below it keeps to the bottom, so it grows
  // up into the free space rather than over the text below.
  anchor: "top" | "bottom";
};

export type Shape = {
  kind: "rect" | "ellipse" | "hline" | "vline";
  x: number; y: number; w: number; h: number;
  fill?: ColorRole;
  // Line thickness for hline and vline.
  weight?: number;
  color?: ColorRole;
};

export type Element = TextBox | Shape;

export type Frame = {
  layout: LayoutName;
  invert: boolean;
  paginate: boolean;
  scale: number;
  elements: Element[];
  // Text that does not fit even at the smallest scale.
  overflow: string[];
};

const LABELS = {
  en: { sources: "Sources: ", done: "Done", inProgress: "In progress", blocked: "Blocked" },
  zh: { sources: "來源：", done: "已完成", inProgress: "進行中", blocked: "受阻" },
};
export const labels = (lang: string) => (lang.toLowerCase().startsWith("zh") ? LABELS.zh : LABELS.en);

const runs = (value: string, color?: ColorRole): Run[] =>
  pieces(value).map(piece => ({ ...piece, ...(color ? { color } : {}) }));

type TextSpec = {
  tag: Tag;
  items: (string | { text: string; level: 0 | 1 })[];
  size: number;
  bold?: boolean;
  color?: ColorRole;
  align?: "left" | "center";
  gap?: number;
  anchor?: "top" | "bottom";
};

const styleOf = (spec: { size: number; bold?: boolean }): TextStyle => ({
  size: spec.size,
  letterSpacing: LETTER_SPACING,
  bold: spec.bold,
});
const isList = (tag: Tag) => tag === "ul" || tag === "ol";
const indentOf = (size: number) => Math.round(size * 1.3);
const itemOf = (item: TextSpec["items"][number]) => (typeof item === "string" ? { text: item, level: 0 as const } : item);

// The height of text set in a box of the given width.
function textHeight(spec: TextSpec, width: number): number {
  const indent = isList(spec.tag) ? indentOf(spec.size) : 0;
  const gap = spec.gap ?? 0;
  const lines = spec.items.map(item => {
    const { text, level } = itemOf(item);
    return lineCount(text, (width - indent * (level + 1)) * MEASURE, styleOf(spec));
  });
  return lines.reduce((sum, n) => sum + n * spec.size * LINE_HEIGHT, 0) + gap * (spec.items.length - 1);
}

// A list block is as wide as its longest item, up to maxWidth, so that short
// lists sit in the middle of the slide as uncover's centered text does.
function listWidth(spec: TextSpec, maxWidth: number): number {
  const indent = indentOf(spec.size);
  const widest = Math.max(
    ...spec.items.map(item => {
      const { text, level } = itemOf(item);
      return naturalWidth(text, maxWidth, styleOf(spec)) / MEASURE + indent * (level + 1);
    }),
  );
  return Math.min(maxWidth, Math.ceil(widest) + 4);
}

function textBox(spec: TextSpec, x: number, y: number, w: number, h: number): TextBox {
  return {
    kind: "text",
    x, y, w, h,
    tag: spec.tag,
    paragraphs: spec.items.map(item => {
      const { text, level } = itemOf(item);
      return { runs: runs(text), ...(level ? { level } : {}) };
    }),
    size: spec.size,
    bold: spec.bold ?? (spec.tag === "h1" || spec.tag === "h2"),
    color: spec.color ?? "foreground",
    align: spec.align ?? (isList(spec.tag) ? "left" : "center"),
    letterSpacing: LETTER_SPACING,
    lineHeight: LINE_HEIGHT,
    gap: spec.gap ?? 0,
    indent: isList(spec.tag) ? indentOf(spec.size) : 0,
    anchor: spec.anchor ?? (spec.tag === "h1" || spec.tag === "h2" ? "bottom" : "top"),
  };
}

// A block is a horizontal band of the slide. Blocks are stacked from the top
// with gaps between them, then the stack is centered vertically.
type Block = { height: number; gapAfter: number; place: (y: number) => Element[] };

// Text across a band, centered horizontally.
function textBlock(spec: TextSpec, width = CONTENT.width, gapAfter = 0): Block {
  const w = isList(spec.tag) ? listWidth(spec, width) : width;
  const height = textHeight(spec, w);
  const x = CONTENT.x + (CONTENT.width - w) / 2;
  return { height, gapAfter, place: y => [textBox(spec, x, y, w, height)] };
}

// Columns side by side; the band is as tall as its tallest column.
type Column = { height: number; place: (x: number, y: number, w: number) => Element[] };
function columnsBlock(columns: ((w: number) => Column)[], gutter: number, width = CONTENT.width): Block {
  const w = (width - gutter * (columns.length - 1)) / columns.length;
  const built = columns.map(column => column(w));
  const height = Math.max(...built.map(column => column.height));
  const left = CONTENT.x + (CONTENT.width - width) / 2;
  return {
    height,
    gapAfter: 0,
    place: y => built.flatMap((column, i) => column.place(left + i * (w + gutter), y, w)),
  };
}

// Text stacked inside a column.
function stackColumn(specs: TextSpec[], gaps: number[]): (w: number) => Column {
  return w => {
    const heights = specs.map(spec => textHeight(spec, w));
    const height = heights.reduce((a, b) => a + b, 0) + gaps.slice(0, specs.length - 1).reduce((a, b) => a + b, 0);
    return {
      height,
      place: (x, y) => {
        let top = y;
        return specs.map((spec, i) => {
          const box = textBox(spec, x, top, w, heights[i]);
          top += heights[i] + (gaps[i] ?? 0);
          return box;
        });
      },
    };
  };
}

type Sizes = ReturnType<typeof sizesAt>;
function sizesAt(scale: number) {
  const s = (factor: number) => Math.round(BASE * factor * scale * 10) / 10;
  return {
    h1: s(tokens.heading.h1),
    h2: s(tokens.heading.h2),
    lead: s(1),
    body: s(0.85),
    small: s(0.7),
    tiny: s(0.65),
    headingGap: Math.round(30 * scale),
    gap: Math.round(16 * scale),
  };
}

const heading = (text: string, z: Sizes): Block =>
  textBlock({ tag: "h2", items: [text], size: z.h2 }, CONTENT.width, z.headingGap);

// The blocks of one slide at one scale, by layout.
const ARRANGE: { [L in LayoutName]: (slide: SlideOf<L>, z: Sizes, lang: string) => Block[] } = {
  title: (slide, z) => [
    textBlock({ tag: "h1", items: [slide.title], size: z.h1 }, CONTENT.width, z.headingGap),
    ...(slide.subtitle ? [textBlock({ tag: "p", items: [slide.subtitle], size: z.lead })] : []),
  ],
  section: (slide, z) => [
    textBlock({ tag: "h1", items: [slide.title], size: z.h1 }, CONTENT.width, z.headingGap),
    ...(slide.subtitle ? [textBlock({ tag: "p", items: [slide.subtitle], size: z.lead })] : []),
  ],
  closing: (slide, z) => [
    textBlock({ tag: "h1", items: [slide.title], size: z.h1 }, CONTENT.width, z.headingGap),
    ...(slide.points?.length
      ? [textBlock({ tag: "ul", items: slide.points, size: z.body, gap: z.gap })]
      : []),
  ],
  agenda: (slide, z) => [
    heading(slide.title, z),
    textBlock({ tag: "ol", items: slide.items, size: z.lead, gap: z.gap }),
  ],
  bullets: (slide, z) => [
    heading(slide.title, z),
    textBlock({
      tag: "ul",
      items: slide.bullets.flatMap(b => [b.text, ...(b.sub ?? []).map(text => ({ text, level: 1 as const }))]),
      size: z.body,
      gap: z.gap,
    }),
  ],
  "two-column": (slide, z) => [
    heading(slide.title, z),
    columnsBlock(
      [slide.left, slide.right].map(items => stackColumn([{ tag: "ul", items, size: z.body, gap: z.gap }], [])),
      Math.round(60 * z.lead / BASE),
    ),
  ],
  comparison: (slide, z) => {
    const gutter = Math.round(80 * z.lead / BASE);
    const side = (s: SlideOf<"comparison">["left"]) =>
      stackColumn(
        [
          { tag: "p", items: [s.heading], size: z.lead, bold: true, color: "highlight", align: "left" },
          { tag: "ul", items: s.items, size: z.small, gap: z.gap },
        ],
        [z.gap],
      );
    const columns = columnsBlock([side(slide.left), side(slide.right)], gutter);
    return [
      heading(slide.title, z),
      {
        ...columns,
        place: y => [
          ...columns.place(y),
          { kind: "vline", x: CONTENT.x + CONTENT.width / 2, y, w: 0, h: columns.height, weight: 2, color: "header" },
        ],
      },
    ];
  },
  metrics: (slide, z) => [
    heading(slide.title, z),
    columnsBlock(
      slide.metrics.map(m =>
        stackColumn(
          [
            { tag: "p", items: [m.value], size: z.h1, bold: true, color: "highlight" },
            { tag: "p", items: [m.label], size: z.small },
          ],
          [Math.round(z.gap / 2)],
        ),
      ),
      Math.round(40 * z.lead / BASE),
    ),
  ],
  statement: (slide, z) => [
    textBlock(
      { tag: "p", items: [slide.text], size: Math.round(z.lead * 1.4), anchor: "bottom" },
      Math.min(CONTENT.width, 1000),
      z.headingGap,
    ),
    ...(slide.attribution
      ? [textBlock({ tag: "p", items: [`— ${slide.attribution}`], size: z.small, color: "header" })]
      : []),
  ],
  timeline: (slide, z) => {
    const n = slide.events.length;
    const slot = CONTENT.width / n;
    const inner = slot - Math.round(24 * z.lead / BASE);
    const dateSpec = (date: string): TextSpec => ({ tag: "p", items: [date], size: z.small, bold: true, color: "highlight" });
    const textSpec = (text: string): TextSpec => ({ tag: "p", items: [text], size: z.tiny });
    const dateHeight = Math.max(...slide.events.map(e => textHeight(dateSpec(e.date), inner)));
    const textHeightMax = Math.max(...slide.events.map(e => textHeight(textSpec(e.text), inner)));
    const dot = Math.round(22 * z.lead / BASE);
    const height = dateHeight + z.gap + dot + z.gap + textHeightMax;
    return [
      heading(slide.title, z),
      {
        height,
        gapAfter: 0,
        place: y => {
          const lineY = y + dateHeight + z.gap + dot / 2;
          const first = CONTENT.x + slot / 2;
          const elements: Element[] = [
            { kind: "hline", x: first, y: lineY, w: slot * (n - 1), h: 0, weight: 4, color: "header" },
          ];
          slide.events.forEach((event, i) => {
            const center = CONTENT.x + slot * i + slot / 2;
            const x = center - inner / 2;
            elements.push(
              textBox(dateSpec(event.date), x, y, inner, dateHeight),
              { kind: "ellipse", x: center - dot / 2, y: lineY - dot / 2, w: dot, h: dot, fill: "highlight" },
              textBox(textSpec(event.text), x, lineY + dot / 2 + z.gap, inner, textHeightMax),
            );
          });
          return elements;
        },
      },
    ];
  },
  steps: (slide, z) => {
    const n = slide.steps.length;
    const slot = CONTENT.width / n;
    const inner = slot - Math.round(30 * z.lead / BASE);
    const circle = Math.round(64 * z.lead / BASE);
    const titleSpec = (title: string): TextSpec => ({ tag: "p", items: [title], size: z.small, bold: true });
    const textSpec = (text: string): TextSpec => ({ tag: "p", items: [text], size: z.tiny });
    const titleHeight = Math.max(...slide.steps.map(s => textHeight(titleSpec(s.title), inner)));
    const bodyHeight = Math.max(0, ...slide.steps.map(s => (s.text ? textHeight(textSpec(s.text), inner) : 0)));
    const height = circle + z.gap + titleHeight + (bodyHeight ? Math.round(z.gap / 2) + bodyHeight : 0);
    return [
      heading(slide.title, z),
      {
        height,
        gapAfter: 0,
        place: y => {
          const first = CONTENT.x + slot / 2;
          const elements: Element[] = [
            { kind: "hline", x: first, y: y + circle / 2, w: slot * (n - 1), h: 0, weight: 3, color: "header" },
          ];
          slide.steps.forEach((step, i) => {
            const center = CONTENT.x + slot * i + slot / 2;
            const x = center - inner / 2;
            const numberSize = Math.round(circle * 0.45);
            elements.push(
              // Circle
              { kind: "ellipse", x: center - circle / 2, y, w: circle, h: circle, fill: "highlight" },
              // Number in the cricle
              {
                ...textBox({ tag: "p", items: [String(i + 1)], size: numberSize, bold: true, color: "background" },
                  center - circle / 2, y + (circle - numberSize * LINE_HEIGHT) / 2, circle, numberSize * LINE_HEIGHT),
                letterSpacing: 0,
              },
              // Title
              textBox(titleSpec(step.title), x, y + circle + z.gap, inner, titleHeight),
            );
            if (step.text) {
              elements.push(textBox(textSpec(step.text), x, y + circle + z.gap + titleHeight + Math.round(z.gap / 2), inner, bodyHeight));
            }
          });
          return elements;
        },
      },
    ];
  },
  table: (slide, z) => {
    const columns = slide.header.length;
    const width = CONTENT.width;
    const cellWidth = width / columns;
    const headSpec = (text: string): TextSpec => ({ tag: "p", items: [text], size: z.body, bold: true });
    const cellSpec = (text: string): TextSpec => ({ tag: "p", items: [text], size: z.small });
    const padX = (spec: TextSpec) => Math.round(spec.size * 0.5);
    const padY = (spec: TextSpec) => Math.round(spec.size * 0.35);
    const rowHeight = (cells: string[], spec: (text: string) => TextSpec) =>
      Math.max(...cells.map(text => textHeight(spec(text), cellWidth - 2 * padX(spec(text))) + 2 * padY(spec(text))));
    const headHeight = rowHeight(slide.header, headSpec);
    const bodyHeights = slide.rows.map(row => rowHeight(row, cellSpec));
    const height = headHeight + bodyHeights.reduce((a, b) => a + b, 0);
    return [
      heading(slide.title, z),
      {
        height,
        gapAfter: 0,
        place: y => {
          const elements: Element[] = [];
          const row = (cells: string[], top: number, h: number, spec: (text: string) => TextSpec) =>
            cells.forEach((text, i) => {
              const s = spec(text);
              elements.push(textBox(s, CONTENT.x + i * cellWidth + padX(s), top + padY(s), cellWidth - 2 * padX(s), h - 2 * padY(s)));
            });
          row(slide.header, y, headHeight, headSpec);
          elements.push({ kind: "hline", x: CONTENT.x, y: y + headHeight, w: width, h: 0, weight: tokens.table.headBorder, color: "foreground" });
          let top = y + headHeight;
          slide.rows.forEach((cells, i) => {
            row(cells, top, bodyHeights[i], cellSpec);
            top += bodyHeights[i];
            if (i < slide.rows.length - 1) {
              elements.push({ kind: "hline", x: CONTENT.x, y: top, w: width, h: 0, weight: tokens.table.rowBorder, color: "foreground" });
            }
          });
          return elements;
        },
      },
    ];
  },
  status: (slide, z, lang) => {
    const names = labels(lang);
    const groups = (
      [
        { label: names.done, items: slide.done, color: "done" },
        { label: names.inProgress, items: slide.inProgress, color: "highlight" },
        { label: names.blocked, items: slide.blocked, color: "blocked" },
      ] as const
    ).filter(group => group.items.length > 0);
    const bar = Math.max(3, Math.round(8 * z.lead / BASE));
    return [
      heading(slide.title, z),
      columnsBlock(
        groups.map(group => (w: number) => {
          const column = stackColumn(
            [
              { tag: "p", items: [group.label], size: z.lead, bold: true, color: group.color, align: "left" },
              { tag: "ul", items: [...group.items], size: z.tiny, gap: Math.round(z.gap / 2) },
            ],
            [Math.round(z.gap / 2)],
          )(w);
          return {
            height: bar + z.gap + column.height,
            place: (x, y) => [
              { kind: "rect", x, y, w, h: bar, fill: group.color },
              ...column.place(x, y + bar + z.gap, w),
            ],
          };
        }),
        Math.round(40 * z.lead / BASE),
      ),
    ];
  },
};

function arrange(slide: Slide, scale: number, lang: string) {
  // First () is a function, and the second () is the argument of the function.
  const blocks = (ARRANGE[slide.layout] as (s: Slide, z: Sizes, lang: string) => Block[])(slide, sizesAt(scale), lang);
  const height = blocks.reduce((sum, block, i) => sum + block.height + (i < blocks.length - 1 ? block.gapAfter : 0), 0);
  return { blocks, height };
}

const FOOTER_SIZE = Math.round(BASE * tokens.footer.fontSize);
const FOOTER_HEIGHT = Math.ceil(FOOTER_SIZE * LINE_HEIGHT);

function footer(sources: Source[], lang: string): TextBox {
  const y = PAGE.height - tokens.footer.bottom - FOOTER_HEIGHT;
  const w = PAGE.width - tokens.padding.x - tokens.pagination.width;
  const separator = { text: "  ·  ", strong: false };
  return {
    kind: "text",
    x: tokens.padding.x, y, w, h: FOOTER_HEIGHT,
    tag: "p",
    paragraphs: [{
      runs: [
        { text: labels(lang).sources, strong: false },
        ...sources.flatMap((source, i) => [
          ...(i ? [separator] : []),
          { text: plain(source.label), strong: false, link: source.url, color: "highlight" as const },
        ]),
      ],
    }],
    size: FOOTER_SIZE,
    bold: false,
    color: "header",
    align: "left",
    letterSpacing: tokens.footer.letterSpacing,
    lineHeight: LINE_HEIGHT,
    gap: 0,
    indent: 0,
    // The footer sits at the page bottom, so a second line goes up.
    anchor: "bottom",
  };
}

export function layoutSlide(slide: Slide, lang: string): Frame {
  const available = CONTENT.bottom - CONTENT.top;
  let scale = SCALES[0];
  let result = arrange(slide, scale, lang);
  for (const next of SCALES.slice(1)) {
    if (result.height <= available) break;
    scale = next;
    result = arrange(slide, scale, lang);
  }
  const overflow: string[] = [];
  if (result.height > available) overflow.push("its text is too long to fit on one slide");

  let y = CONTENT.top + Math.max(0, (available - result.height) / 2);
  const elements = result.blocks.flatMap((block, i) => {
    const placed = block.place(y);
    y += block.height + (i < result.blocks.length - 1 ? block.gapAfter : 0);
    return placed;
  });

  if (slide.sources?.length) {
    const box = footer(slide.sources, lang);
    const text = box.paragraphs[0].runs.map(run => run.text).join("");
    if (lineCount(text, box.w * MEASURE, { size: box.size, letterSpacing: box.letterSpacing }) > 1) {
      overflow.push("its source labels are too long to fit on one line");
    }
    elements.push(box);
  }

  return {
    layout: slide.layout,
    invert: slide.layout === "section",
    paginate: slide.layout !== "title",
    scale,
    elements,
    overflow,
  };
}

export function layoutDeck(deck: Deck): Frame[] {
  return deck.slides.map(slide => layoutSlide(slide, deck.lang));
}

export const LAYOUT_ARRANGEMENTS = Object.keys(ARRANGE) as LayoutName[];
