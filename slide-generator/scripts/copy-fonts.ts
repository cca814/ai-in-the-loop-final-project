// Copies the Noto Sans TC files the web slides use into public/fonts, where
// the web export loads them. Runs before `npm run dev` and `npm run build`;
// public/fonts is not committed.

import { copyFile, mkdir, readdir, rm } from "node:fs/promises";
import path from "node:path";
import { FONT_PACKAGE_DIR, fontFaceCss } from "../lib/deck/fonts.ts";

const target = path.join(process.cwd(), "public", "fonts");
const { files } = await fontFaceCss(file => file);

await mkdir(target, { recursive: true });
const wanted = new Set(files);
for (const old of await readdir(target)) {
  if (!wanted.has(old)) await rm(path.join(target, old));
}
await Promise.all(files.map(file => copyFile(path.join(FONT_PACKAGE_DIR, "files", file), path.join(target, file))));
console.log(`Copied ${files.length} font files to public/fonts.`);
