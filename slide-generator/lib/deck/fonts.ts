import { readFile } from "node:fs/promises";
import path from "node:path";

// Noto Sans TC (SIL Open Font License) from @fontsource/noto-sans-tc. It
// covers Chinese and Latin text, so the web slides and the PPTX can name one
// font. The package splits each weight into ~100 small files by Unicode range;
// a browser downloads only the files whose characters a page uses.
//
// The files are read from node_modules at run time, so next.config.ts lists
// them in outputFileTracingIncludes for the routes that build a ZIP.
export const FONT_FAMILY = "Noto Sans TC";
export const FONT_WEIGHTS = [400, 700] as const;
export const FONT_PACKAGE_DIR = path.join(process.cwd(), "node_modules", "@fontsource", "noto-sans-tc");

export type FontFile = { name: string; data: Buffer };

const WOFF2 = /url\(\.\/files\/([\w.-]+\.woff2)\) format\('woff2'\)(?:, url\([^)]*\) format\('woff'\))?/g;
const FONT_FACE = /(?:\/\*[^*]*\*\/\s*)?@font-face\s*\{[^}]*\}/g;

// The @font-face rules for every weight, with each woff2 file's URL made from
// urlFor(fileName). The woff fallbacks are dropped: every current browser reads
// woff2. Given text, only the rules for its characters are kept.
export async function fontFaceCss(
  urlFor: (fileName: string) => string,
  text?: string,
): Promise<{ css: string; files: string[] }> {
  const files: string[] = [];
  const used = text === undefined ? undefined : new Set([...text].map(c => c.codePointAt(0)!));
  const parts = await Promise.all(
    FONT_WEIGHTS.map(weight => readFile(path.join(FONT_PACKAGE_DIR, `${weight}.css`), "utf8")),
  );
  const css = parts
    .join("\n")
    .replace(FONT_FACE, rule => (used && !coversAny(rule, used) ? "" : rule))
    .replace(WOFF2, (_match, file: string) => {
      files.push(file);
      return `url(${urlFor(file)}) format('woff2')`;
    });
  return { css, files };
}

function coversAny(rule: string, used: Set<number>): boolean {
  const ranges = /unicode-range:\s*([^;}]+)/.exec(rule)?.[1];
  if (!ranges) return true;
  return ranges.split(",").some(range => {
    const [low, high = low] = range.trim().replace(/^U\+/i, "").split("-");
    const from = Number.parseInt(low.replace(/\?/g, "0"), 16);
    const to = Number.parseInt(high.replace(/\?/g, "f"), 16);
    for (const c of used) if (c >= from && c <= to) return true;
    return false;
  });
}

export async function readFontFile(name: string): Promise<Buffer> {
  if (!/^[\w.-]+\.woff2$/.test(name)) throw new Error(`not a font file: ${name}`);
  return readFile(path.join(FONT_PACKAGE_DIR, "files", name));
}
