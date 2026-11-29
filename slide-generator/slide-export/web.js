import { randomUUID } from 'node:crypto';
import { cp, mkdir, readFile, readdir, realpath, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSlides } from './build.js';
import { removeJob } from './runtime.js';
import { artifactTypes, validId, safeParts } from './artifacts.js';

const decksRoot = join(dirname(fileURLToPath(import.meta.url)), 'node_modules', '.report-presentations');
const lifetime = 2 * 60 * 60 * 1000;

async function removeDeck(root, id) {
  const directory = resolve(root, id);
  if (!validId.test(id) || dirname(directory) !== resolve(root)) throw new Error('Invalid presentation path');
  await rm(directory, { recursive: true, force: true });
}

async function cleanExpired(root) {
  await mkdir(root, { recursive: true });
  for (const entry of await readdir(root, { withFileTypes: true })) {
    if (!entry.isDirectory() || !validId.test(entry.name)) continue;
    try {
      if (Date.now() - (await stat(join(root, entry.name))).mtimeMs > lifetime) await removeDeck(root, entry.name);
    } catch { /* Another local request may already have removed an expired deck. */ }
  }
}

export async function buildWebSlides(slides, { build = buildSlides, signal, root = decksRoot } = {}) {
  await cleanExpired(root);
  root = await realpath(root);
  const id = randomUUID();
  const base = `/api/reports/present/${id}/`;
  const job = await build(slides, { base, signal });
  try {
    const directory = join(root, id);
    await mkdir(directory);
    await cp(join(job, 'dist'), join(directory, 'dist'), { recursive: true });
    await stat(join(directory, 'dist/index.html'));
    const expiresAt = new Date(Date.now() + lifetime).toISOString();
    await writeFile(join(directory, 'manifest.json'), JSON.stringify({ expiresAt }));
    return { url: base, expiresAt };
  } catch (error) {
    await removeDeck(root, id);
    throw error;
  } finally { await removeJob(job); }
}

export async function serveWebSlides(id, assets = [], { root = decksRoot, vercel = process.env.VERCEL === '1' } = {}) {
  if (vercel) return new Response('Presentation playback is not supported on Vercel.', { status: 403 });
  if (!validId.test(id) || !safeParts(assets)) return new Response('Not found', { status: 404 });
  try {
    const directory = join(root, id);
    const manifest = JSON.parse(await readFile(join(directory, 'manifest.json'), 'utf8'));
    if (!Number.isFinite(Date.parse(manifest.expiresAt))) return new Response('Not found', { status: 404 });
    if (Date.parse(manifest.expiresAt) <= Date.now()) return new Response('Presentation expired. Generate it again.', { status: 410 });
    const path = !assets.length || !extname(assets.at(-1)) ? 'index.html' : assets.join('/');
    const file = await readFile(/* turbopackIgnore: true */ join(directory, 'dist', path));
    return new Response(new Uint8Array(file), { headers: {
      'Content-Type': artifactTypes[extname(path)] || 'application/octet-stream',
      'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
    } });
  } catch { return new Response('Not found', { status: 404 }); }
}
