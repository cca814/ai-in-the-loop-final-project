# Slide Generation: How It Works and Why

This document explains how the Slide Generator turns a `slide.json` into slides, and why each part is built the way it is. Read it before reviewing or changing anything under `slide-generator/lib/deck/`.

For the decision, see the [Decisions Log](../DECISIONS.md) entry of 2026-12-09.

## 1. What the flow has to achieve

The design follows from five requirements:

1. **It runs on Vercel.** Serverless functions have no browser. The previous tool, Slidev, needed Vite and Chromium, so it could only run on a local server.
2. **Web slides and PowerPoint look the same.** Users choose a format by where they present, not by which one looks better.
3. **The model's output is always usable.** A deck that breaks the layout, overflows a slide or invents a link must never reach the user.
4. **Decks are not monotonous.** A model left alone writes ten bullet slides in a row.
5. **Chinese and English both work**, including offline.

Each part below exists to meet one or more of these.

## 2. The pipeline at a glance

```mermaid
flowchart LR
  S[slide.json] --> C{checks.ts}
  S --> L[layout.ts<br/>boxes at fixed px]
  L --> M[marp.ts<br/>web slides]
  L --> P[pptx.ts<br/>PowerPoint]
  M --> Z[zip.ts<br/>offline ZIP or web page]
```

A model writes `slide.json` from the report; `checks.ts` decides whether that deck is usable. **Rendering** (`slide.json` to a file) calls no model and runs on every export. It is plain JavaScript and fast, so an export never costs a model call, and the renderers can be tested without one.

## 3. `slide.json`: a fixed set of layouts

`slide.json` is a list of slides, and each slide uses one of 13 layouts: title, section, agenda, bullets, two-column, comparison, metrics, statement, timeline, steps, table, status and closing. Each layout has its own fields and limits, for example `metrics` has 2 to 4 items, each a value of at most 12 characters and a label of at most 50. See [the example](../slide-generator/schemas/examples/slide.json) and [the field guide](../slide-generator/schemas/README.md).

**Why layouts instead of Markdown.** With Markdown as the source, the model could write anything: nested lists, long tables, raw HTML. Each renderer would have to handle all of it, and PowerPoint has no Markdown. A fixed set of layouts limits what the renderers must support, and lets each layout be designed and tested once.

**One list, used everywhere.** [`lib/deck/layouts.ts`](../slide-generator/lib/deck/layouts.ts) describes every layout once: when to use it, when not to, and its limits. The schema descriptions and the tests are built from it.

**One schema, written once.** [`lib/deck/schema.ts`](../slide-generator/lib/deck/schema.ts) defines the deck in Zod. `schemas/slide.schema.json` is generated from it (`npm run schema`), and a test fails if the committed file is out of date.

**Text markup.** Slide text is plain text on one line. `**double asterisks**` mark emphasis; nothing else is markup. This keeps escaping simple and identical in both formats.

## 4. Checks

[`lib/deck/checks.ts`](../slide-generator/lib/deck/checks.ts) checks a deck beyond its schema. Problems are written as plain sentences, such as `Slide 4 (table): its text is too long to fit on one slide. Shorten it or split it across slides.`, so they can be sent back to the model as they are.

| Kind | Checks |
| --- | --- |
| **Hard** | The deck follows the schema. The text of every slide fits on its page. Every cited link appears in the report. |
| **Soft** | The first slide is `title`; `closing` is last; no more than 2 of the same layout in a row; `bullets` on at most 40% of slides; at least 4 different layouts from 6 slides up. |

**Why the split.** A hard problem makes the deck wrong or unreadable: broken layout, cut-off text, an invented source. Such a deck must not be used. A soft problem only makes it dull, and rejecting the deck for that would waste the work.

**Why links are checked.** The report is the only source of facts. A model asked for "sources" will invent plausible URLs; checking each one against the report text stops that.

## 5. Rendering: one arrangement, two renderers

### 5.1 The shared arrangement

[`lib/deck/layout.ts`](../slide-generator/lib/deck/layout.ts) turns every slide into a **frame**: a list of boxes at fixed pixel positions on a 1280 × 720 page. A box is either text (with its paragraphs, size, color and alignment) or a shape (a line or a filled rectangle). Both renderers draw exactly these boxes.

**Why share it.** If each renderer laid out slides its own way, the web slides would use CSS flow and the PPTX would use hand-placed coordinates, and every layout would have to be built twice and kept in step. With one arrangement, the two formats can differ only where a browser and PowerPoint wrap a line differently.

How a slide is placed:

1. Each layout builds its blocks (heading, list, columns, table…) at full size.
2. The blocks are stacked and centered vertically, as in uncover.
3. If they are taller than the page, every size shrinks together: 90%, 80%, down to 50%.
4. If even 50% does not fit, the frame records an overflow. That is the "text does not fit" hard problem in section 4.

### 5.2 Measuring text without a browser

To stack blocks, `layout.ts` must know how tall each text block will be, on a server with no browser. [`lib/deck/text.ts`](../slide-generator/lib/deck/text.ts) estimates it:

- `textWidth` adds up the width of each character from a table of measured widths, plus the letter spacing.
- `lineCount` wraps Latin text between words and Chinese text between any two characters, as browsers do, and counts the lines.
- Lines are measured against a box 4% narrower than the real one, so a line that only just fits counts as wrapping instead of overflowing.

It is an estimate. A real browser or PowerPoint may break a line one word differently, which is the main remaining difference between the formats.

### 5.3 Style: Marp's uncover theme, measured

The style comes from Marp's built-in **uncover** theme. [`lib/deck/theme.ts`](../slide-generator/lib/deck/theme.ts) extends it with three things only:

1. **The font, Noto Sans TC.** uncover uses the system's fonts, which differ on every computer and do not cover Chinese. The PPTX can name only one font, and the text measurement needs to know which font it measures, so both formats use one known font. It is licensed under the SIL Open Font License, so it may be shipped in the ZIP.
2. **Two status colors** for the `status` layout, which uncover has no equivalent for.
3. **Classes for absolutely placed boxes**, so the web slides can draw the frames from `layout.ts`.

The web slides use this theme directly. The PPTX cannot use CSS, so it reads the same values from [`lib/deck/uncover-tokens.json`](../slide-generator/lib/deck/uncover-tokens.json).

**How the tokens are made.** [`scripts/extract-theme-tokens.ts`](../slide-generator/scripts/extract-theme-tokens.ts) (`npm run theme:tokens`) renders a sample deck with marp-core, opens it in Chromium through Playwright, and reads what the browser computed:

- page size, padding, font size, letter spacing, line height and heading sizes from `getComputedStyle`;
- colors by styling a probe element with each of uncover's CSS variables, then painting the result on a 1-pixel canvas to get a solid hex value, once for normal and once for inverted slides;
- the page-number corner from `section::after`, the footer and the table borders;
- the width of every printable ASCII character, regular and bold, by measuring each one at 100px. One Chinese character stands for all of them.

**Why measure instead of copying the values by hand.** Hand-copied values miss inherited styles and drift with every Marp upgrade. Measured values are what the browser actually draws. The script runs on a developer's machine only, after changing `theme.ts` or upgrading `@marp-team/marp-core`. The JSON records the marp-core version it was measured with. Chromium is never needed on the server.

### 5.4 The renderers

| File | Output | How |
| --- | --- | --- |
| [`marp.ts`](../slide-generator/lib/deck/marp.ts) | HTML and CSS | Writes one Marp slide per frame, whose body is one line of HTML: each box as an absolutely placed element. marp-core renders it with the theme. |
| [`pptx.ts`](../slide-generator/lib/deck/pptx.ts) | `.pptx` | Draws each box as a PowerPoint text box or shape with PptxGenJS, converting px to inches and points, with colors from the tokens. The text stays editable. |
| [`zip.ts`](../slide-generator/lib/deck/zip.ts) | ZIP, or a web page | Wraps the Marp HTML in a page with a small viewer (arrow keys, F for full screen, slide number in the URL). The ZIP carries only the font files for the characters on the slides, since Vercel caps a response at 4.5 MB; the web page loads them from the site's `/fonts/`. |
| [`files.ts`](../slide-generator/lib/deck/files.ts) | HTTP response | Builds the `pptx` or `zip` download, or the web page served at `/slides/{id}`, and sets the headers. |

**Security.** All slide text comes from a model and is untrusted. `marp.ts` escapes every piece of text as HTML, and Marp is configured with an allowlist that admits only the tags and attributes `marp.ts` itself writes, so slide text cannot add markup or scripts. The web page is also sent with a Content Security Policy that lets it run only its own inline script and load only the site's fonts.

## 6. How to change things

**Add a layout.**
1. Add it to `layouts.ts` with its use, avoid and limits.
2. Add its fields to `schema.ts`.
3. Add its arrangement to `ARRANGE` in `layout.ts`.
4. Add a slide using it to `schemas/examples/slide.json`.
5. Run `npm run schema`, `npm test` and `npm run visual:diff`.

The tests fail until the schema, the arrangement and the example all have it.

**Change a limit** (such as the maximum title length): change it in `layouts.ts` and `schema.ts`. Run `npm run schema`.

**Change the look** (colors, sizes, font): change `theme.ts`, then run `npm run theme:tokens` so the PPTX follows. Compare both formats with `npm run visual:diff`.

**Upgrade marp-core:** run `npm run theme:tokens` and `npm run visual:diff`, and check the diff of `uncover-tokens.json`.

## 7. How it is tested

| Check | What it covers | Command |
| --- | --- | --- |
| Deck tests ([`deck.test.ts`](../slide-generator/tests/deck.test.ts)) | Schema, generated JSON schema in sync, checks, text measurement, every example slide fits, escaping, PPTX, ZIP and web contents | `npm test` |
| Visual comparison | Draws every example slide as web (Chromium) and PPTX (LibreOffice) and reports the share of pixels that differ | `npm run visual:diff` |

## 8. Known limits

- **Line breaks are estimated.** The two formats can wrap a line one word differently.
- **The PPTX does not contain the font.** On a computer without Noto Sans TC, PowerPoint substitutes another font and line breaks may shift.
- **Only Chromium and LibreOffice have been checked.** Firefox, Safari and real PowerPoint are not yet verified.
- **No images.** There is no image source, so no layout takes one.
- **The example deck is in English**, so the visual comparison does not cover Chinese text unless it is given a Chinese deck.

## 9. File map

| Path | Role |
| --- | --- |
| `lib/deck/layouts.ts` | The 13 layouts and the deck rules |
| `lib/deck/schema.ts` | The deck schema (Zod) |
| `lib/deck/checks.ts` | Hard and soft checks |
| `lib/deck/layout.ts` | Slide to frame: boxes at fixed positions |
| `lib/deck/text.ts` | Emphasis, escaping, text measurement |
| `lib/deck/theme.ts` | The Marp theme: uncover plus three changes |
| `lib/deck/uncover-tokens.json` | Values measured from the theme |
| `lib/deck/fonts.ts` | Noto Sans TC files and `@font-face` rules |
| `lib/deck/marp.ts`, `pptx.ts`, `zip.ts`, `files.ts` | The renderers and the formats |
| `scripts/` | Schema generation, theme measurement, visual comparison, font copying |

All paths are under `slide-generator/`.
