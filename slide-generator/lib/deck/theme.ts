import { FONT_FAMILY } from "./fonts.ts";

// The Marp theme of the web slides: Marp's built-in uncover theme, with three
// changes.
//
// 1. The font is Noto Sans TC, because the PPTX must name a font that covers
//    Chinese, and uncover's system font stack differs on every computer.
// 2. Colors for the status layout, which uncover has no equivalent for.
// 3. Classes for boxes placed at fixed positions. layout.ts decides where
//    every box goes, and both renderers draw those boxes, so the web slides
//    and the PPTX share one arrangement. Everything else (colors, sizes,
//    letter spacing, line height, heading and link styles, the page number
//    corner) comes from uncover.
//
// The PPTX reads the same values from uncover-tokens.json, which
// scripts/extract-theme-tokens.ts measures from this theme in Chromium.
export const THEME_NAME = "deck";

export const STATUS_COLORS = { done: "#2e9e5b", blocked: "#d64545" } as const;

export const THEME_CSS = `/* @theme ${THEME_NAME} */
@import 'uncover';

section {
  font-family: '${FONT_FAMILY}', sans-serif;
  --color-done: ${STATUS_COLORS.done};
  --color-blocked: ${STATUS_COLORS.blocked};
}
section .el {
  position: absolute;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 0;
  overflow-wrap: break-word;
}
section .el > * { margin: 0; }
section .el ul, section .el ol { margin: 0; text-align: left; }
section .el li > ul { margin: 0; }
section .shape { position: absolute; box-sizing: border-box; }
`;

// The PPTX's own colors and sizes, until it draws the boxes that layout.ts
// places with uncover's values from uncover-tokens.json.
export const THEME = {
  font: "Arial",
  colors: {
    background: "FFFFFF",
    title: "1F2937",
    text: "374151",
    accent: "2563EB",
    muted: "6B7280",
  },
  // Font sizes in points, largest first; the largest that fits is used.
  sizes: {
    title: [32, 28, 24, 20],
    body: [24, 22, 20, 18, 16, 14, 12],
    sources: 11,
    pageNumber: 10,
  },
} as const;
