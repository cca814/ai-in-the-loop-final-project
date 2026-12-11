import { deckToPptx } from "./pptx.ts";
import type { Deck } from "./schema.ts";
import { deckToWebPage, deckToZip } from "./zip.ts";

// The web page is served at /api/projects/{id}/slide/export, four folders
// below the site root, where public/fonts is served.
const WEB_FONT_URL = (file: string) => `../../../../fonts/${file}`;

// The page may run only its own inline script and styles and load only the
// site's fonts: slide text is escaped already, and this stops anything that
// slipped through from loading or sending data.
const WEB_PAGE_POLICY = [
  "default-src 'none'",
  "script-src 'unsafe-inline'",
  "style-src 'unsafe-inline'",
  "font-src 'self'",
  "img-src 'self' data:",
  "base-uri 'none'",
  "form-action 'none'",
].join("; ");

// The formats of a deck. A download is saved as a file; the web page opens
// in the browser.
export const FORMATS = {
  pptx: {
    type: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    extension: "pptx",
    download: true,
    build: deckToPptx,
  },
  zip: {
    type: "application/zip",
    extension: "zip",
    download: true,
    build: deckToZip,
  },
  web: {
    type: "text/html; charset=utf-8",
    extension: "html",
    download: false,
    build: (deck: Deck) => deckToWebPage(deck, WEB_FONT_URL),
  },
} as const;

export type Format = keyof typeof FORMATS;
export const FORMAT_NAMES = Object.keys(FORMATS) as Format[];
export const isFormat = (value: unknown): value is Format => typeof value === "string" && value in FORMATS;

// The download is named after the deck or report. filename is an ASCII
// fallback, and filename* carries the real name, which may contain Chinese.
export function contentDisposition(name: string, format: Format): string {
  const { extension } = FORMATS[format];
  const safe = name.replace(/[\u0000-\u001f\u007f/\\:*?"<>|]+/g, " ").trim() || "slides";
  const encoded = encodeURIComponent(`${safe}.${extension}`).replace(
    /['()*]/g,
    c => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `attachment; filename="slides.${extension}"; filename*=UTF-8''${encoded}`;
}

// Expects a valid deck: deckProblems(deck) is empty.
export async function deckResponse(deck: Deck, format: Format, name: string): Promise<Response> {
  const { type, download, build } = FORMATS[format];
  const file = await build(deck);
  const headers: Record<string, string> = {
    "Content-Type": type,
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  };
  if (download) headers["Content-Disposition"] = contentDisposition(name, format);
  else headers["Content-Security-Policy"] = WEB_PAGE_POLICY;
  return new Response(new Uint8Array(file), { headers });
}
