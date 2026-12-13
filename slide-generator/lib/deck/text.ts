import tokens from "./uncover-tokens.json" with { type: "json" };

// Text helpers shared by both renderers.

export type Piece = { text: string; strong: boolean };

// Splits slide text on **double asterisks**. A marker without a partner is
// kept as text.
export function pieces(value: string): Piece[] {
  const parts = value.split("**");
  if (parts.length % 2 === 0) {
    const last = parts.pop()!;
    parts[parts.length - 1] += "**" + last;
  }
  return parts
    .map((text, index) => ({ text, strong: index % 2 === 1 }))
    .filter(piece => piece.text.length > 0);
}

export function plain(value: string): string {
  return pieces(value).map(piece => piece.text).join("");
}

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
}

// Characters drawn one em wide: Chinese, Japanese and Korean characters, their
// punctuation, and full-width forms.
const WIDE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}⺀-⿟　-〿㈀-㏿︰-﹏＀-｠￠-￦]/u;

type Widths = Record<string, number>;
const WIDTHS: { regular: Widths; bold: Widths } = tokens.charWidths;
// Other characters (accented letters, symbols) count as a wide-ish average.
const FALLBACK = 0.6;

// Width in px of text at a font size, including letter spacing after every
// character, as browsers draw it.
export function textWidth(value: string, size: number, letterSpacing: number, bold = false): number {
  const table = bold ? WIDTHS.bold : WIDTHS.regular;
  let width = 0;
  for (const character of value) {
    const em = WIDE.test(character) ? table.wide : table[character] ?? FALLBACK;
    width += em * size + letterSpacing;
  }
  return width;
}

// Wrapping happens between words and around wide characters, never inside a
// word unless the word alone is wider than the line.
const TOKEN = new RegExp(`${WIDE.source}|[^\\s${WIDE.source.slice(1, -1)}]+|\\s+`, "gu");

export type TextStyle = { size: number; letterSpacing: number; bold?: boolean };

// Estimated number of lines the text wraps to in a box of the given width.
// Emphasized pieces are measured as bold.
export function lineCount(value: string, width: number, style: TextStyle): number {
  let lines = 1;
  let used = 0;
  for (const piece of pieces(value)) {
    const bold = style.bold || piece.strong;
    for (const token of piece.text.match(TOKEN) ?? []) {
      const tokenWidth = textWidth(token, style.size, style.letterSpacing, bold);
      if (/^\s+$/.test(token)) {
        used += tokenWidth;
        continue;
      }
      if (used > 0 && used + tokenWidth > width) {
        lines++;
        used = 0;
      }
      if (tokenWidth > width) {
        // A word longer than the line breaks anywhere.
        lines += Math.floor(tokenWidth / width);
        used = tokenWidth % width;
      } else {
        used += tokenWidth;
      }
    }
  }
  return lines;
}

// The width of the longest line when the text does not need to wrap, capped at
// the box width. Used to center a list block on its contents.
export function naturalWidth(value: string, maxWidth: number, style: TextStyle): number {
  const width = pieces(value).reduce(
    (sum, piece) => sum + textWidth(piece.text, style.size, style.letterSpacing, style.bold || piece.strong),
    0,
  );
  return Math.min(width, maxWidth);
}
