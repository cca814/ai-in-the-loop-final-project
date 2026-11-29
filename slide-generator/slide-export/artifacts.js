import { readFile, readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';

// Bound traversal and the files held in memory when assembling a portable ZIP.
const MAX_ARTIFACT_FILES = 1000;
const MAX_ARTIFACT_BYTES = 50_000_000;
const MAX_PATH_PARTS = 19;

export const artifactTypes = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.woff': 'font/woff', '.woff2': 'font/woff2', '.ico': 'image/x-icon' };
export const validId = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export const safeParts = parts => Array.isArray(parts) && parts.length <= MAX_PATH_PARTS && parts.every(part =>
  typeof part === 'string' && /^[A-Za-z0-9._-]+$/.test(part) && part !== '.' && part !== '..');

export async function collectArtifacts(directory) {
  const files = [];
  let total = 0;
  async function walk(path, prefix = '') {
    for (const entry of await readdir(path, { withFileTypes: true })) {
      if (!safeParts([entry.name])) throw new Error('Invalid artifact path');
      const relative = prefix + entry.name;
      if (!safeParts(relative.split('/'))) throw new Error('Artifact nesting limit exceeded');
      if (entry.isDirectory()) await walk(join(path, entry.name), relative + '/');
      else if (entry.isFile()) {
        total += (await stat(join(path, entry.name))).size;
        if (files.length >= MAX_ARTIFACT_FILES || total > MAX_ARTIFACT_BYTES) throw new Error('Presentation too large');
        const data = await readFile(join(path, entry.name));
        files.push({ path: relative, data });
      } else throw new Error('Unexpected artifact type');
    }
  }
  await walk(directory);
  return files;
}
