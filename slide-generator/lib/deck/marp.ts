import { Marp } from "@marp-team/marp-core";
import { layoutDeck, PAGE, type ColorRole, type Element, type Frame, type Run, type TextBox } from "./layout.ts";
import type { Deck } from "./schema.ts";
import { escapeHtml } from "./text.ts";
import { THEME_CSS, THEME_NAME } from "./theme.ts";

// slide.json -> Marp Markdown -> HTML and CSS.
//
// Each slide is a Marp slide whose body is one line of HTML: the boxes from
// layout.ts, each placed with an inline style. All slide text is escaped as
// HTML here, and Marp's HTML allowlist below admits only the tags and
// attributes this file writes, so no slide text can add markup or scripts.

const COLOR_VARS: Record<ColorRole, string> = {
  foreground: "var(--color-foreground)",
  highlight: "var(--color-highlight)",
  headingStrong: "var(--color-highlight-heading)",
  header: "var(--color-header)",
  paginate: "var(--color-background-paginate)",
  background: "var(--color-background)",
  done: "var(--color-done)",
  blocked: "var(--color-blocked)",
};

const ALLOWED_HTML = {
  div: ["class", "style"],
  h1: ["style"],
  h2: ["style"],
  p: ["style"],
  ul: ["style"],
  ol: ["style"],
  li: ["style"],
  span: ["style"],
  strong: ["style"],
  a: ["href", "style"],
};

const px = (n: number) => `${Math.round(n * 100) / 100}px`;
const isHttps = (url: string) => /^https:\/\/[^\s"'<>]+$/.test(url);

// Strong text uses <strong>, so uncover styles it: in a heading it changes
// color, elsewhere it is bold. pptx.ts follows the same rule.
function runHtml(run: Run): string {
  const text = escapeHtml(run.text);
  const color = run.color ? `color:${COLOR_VARS[run.color]}` : "";
  let html = run.strong ? `<strong>${text}</strong>` : text;
  if (run.link && isHttps(run.link)) return `<a href="${escapeHtml(run.link)}" style="${color}">${html}</a>`;
  if (color) html = `<span style="${color}">${html}</span>`;
  return html;
}

function textHtml(box: TextBox): string {
  const outer = [
    `left:${px(box.x)}`,
    `top:${px(box.y)}`,
    `width:${px(box.w)}`,
    `height:${px(box.h)}`,
    `text-align:${box.align}`,
    ...(box.anchor === "bottom" ? ["justify-content:flex-end"] : []),
  ].join(";");
  const inner = [
    `font-size:${px(box.size)}`,
    `line-height:${box.lineHeight}`,
    `letter-spacing:${px(box.letterSpacing)}`,
    `font-weight:${box.bold ? 700 : 400}`,
    `color:${COLOR_VARS[box.color]}`,
  ].join(";");
  const runsOf = (runs: Run[]) => runs.map(runHtml).join("");

  let body: string;
  if (box.tag === "ul" || box.tag === "ol") {
    const items = box.paragraphs.map((paragraph, i) => {
      const last = i === box.paragraphs.length - 1;
      const style = [
        last ? "" : `margin-bottom:${px(box.gap)}`,
        paragraph.level ? `margin-left:${px(box.indent)};list-style-type:circle` : "",
      ].filter(Boolean).join(";");
      return `<li${style ? ` style="${style}"` : ""}>${runsOf(paragraph.runs)}</li>`;
    });
    body = `<${box.tag} style="${inner};padding-left:${px(box.indent)}">${items.join("")}</${box.tag}>`;
  } else {
    body = box.paragraphs
      .map((paragraph, i) => {
        const last = i === box.paragraphs.length - 1;
        const gap = last ? "" : `;margin-bottom:${px(box.gap)}`;
        return `<${box.tag} style="${inner}${gap}">${runsOf(paragraph.runs)}</${box.tag}>`;
      })
      .join("");
  }
  return `<div class="el" style="${outer}">${body}</div>`;
}

function shapeHtml(shape: Exclude<Element, TextBox>): string {
  const place = (x: number, y: number, w: number, h: number) =>
    `left:${px(x)};top:${px(y)};width:${px(w)};height:${px(h)}`;
  switch (shape.kind) {
    case "rect":
      return `<div class="shape" style="${place(shape.x, shape.y, shape.w, shape.h)};background:${COLOR_VARS[shape.fill!]}"></div>`;
    case "ellipse":
      return `<div class="shape" style="${place(shape.x, shape.y, shape.w, shape.h)};background:${COLOR_VARS[shape.fill!]};border-radius:50%"></div>`;
    case "hline": {
      const weight = shape.weight ?? 1;
      return `<div class="shape" style="${place(shape.x, shape.y - weight / 2, shape.w, weight)};background:${COLOR_VARS[shape.color!]}"></div>`;
    }
    case "vline": {
      const weight = shape.weight ?? 1;
      return `<div class="shape" style="${place(shape.x - weight / 2, shape.y, weight, shape.h)};background:${COLOR_VARS[shape.color!]}"></div>`;
    }
  }
}

function frameMarkdown(frame: Frame): string {
  const directives = [
    ...(frame.invert ? ["<!-- _class: invert -->"] : []),
    ...(frame.paginate ? [] : ["<!-- _paginate: false -->"]),
  ];
  const body = frame.elements.map(element => (element.kind === "text" ? textHtml(element) : shapeHtml(element))).join("");
  return [...directives, body].join("\n\n");
}

// The Marp Markdown of a deck. Values in the front matter are written as JSON
// strings, which YAML reads as plain strings.
export function deckToMarp(deck: Deck): string {
  const front = [
    "---",
    "marp: true",
    `theme: ${THEME_NAME}`,
    `size: 16:9`,
    `title: ${JSON.stringify(deck.title)}`,
    `lang: ${JSON.stringify(deck.lang)}`,
    "paginate: true",
    "---",
  ].join("\n");
  const slides = layoutDeck(deck).map(frameMarkdown);
  return `${front}\n\n${slides.join("\n\n---\n\n")}\n`;
}

export function createMarp(): Marp {
  const marp = new Marp({
    html: ALLOWED_HTML,
    math: false,
    emoji: { shortcode: false, unicode: false },
    minifyCSS: true,
  });
  marp.themeSet.add(THEME_CSS);
  return marp;
}

export type RenderedDeck = { html: string; css: string; width: number; height: number };

// The deck as Marp HTML and CSS. The HTML includes Marp's inline script that
// fixes how Safari draws the slides.
export function renderDeck(deck: Deck): RenderedDeck {
  const { html, css } = createMarp().render(deckToMarp(deck));
  return { html, css, width: PAGE.width, height: PAGE.height };
}
