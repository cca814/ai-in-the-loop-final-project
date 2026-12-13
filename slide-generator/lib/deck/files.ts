import { deckToPptx } from "./pptx.ts";
import type { Deck } from "./schema.ts";
import { deckToWebPage, deckToZip } from "./zip.ts";

// The web page is served at /slides/{id}, one folder below the site root,
// where public/fonts is served.
const WEB_FONT_URL = (file: string) => `../fonts/${file}`;

export const MAX_RESPONSE_BYTES = 4_500_000;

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

// The download formats of a deck.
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

// Both expect a valid deck: deckProblems(deck) is empty.
export async function deckResponse(deck: Deck, format: Format, name: string): Promise<Response> {
  const { type, build } = FORMATS[format];
  return fileResponse(await build(deck), { "Content-Type": type, "Content-Disposition": contentDisposition(name, format) });
}

export async function webPageResponse(deck: Deck): Promise<Response> {
  return fileResponse(await deckToWebPage(deck, WEB_FONT_URL), {
    "Content-Type": "text/html; charset=utf-8",
    "Content-Security-Policy": WEB_PAGE_POLICY,
  });
}

function fileResponse(file: Buffer, headers: Record<string, string>): Response {
  // Vercel fails a function response over 4.5 MB.
  if (file.length > MAX_RESPONSE_BYTES) return Response.json({ error: "export_too_large" }, { status: 413 });
  return new Response(new Uint8Array(file), {
    headers: { ...headers, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
  });
}
