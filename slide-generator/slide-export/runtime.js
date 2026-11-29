import { OperationError } from '../report-agent/operation.js';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, realpath, symlink, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const jobsRoot = join(dirname(fileURLToPath(import.meta.url)), 'node_modules', '.report-jobs');
export const execute = promisify(execFile);

// Rendering uses isolated temporary jobs, separate from saved local presentations.
export async function removeJob(job) {
  let target;
  try { target = await realpath(job); } catch (error) { if (error.code === 'ENOENT') return; throw error; }
  const parents = await Promise.all([tmpdir(), jobsRoot].map(path => realpath(path).catch(error => {
    if (error.code === 'ENOENT') return null;
    throw error;
  })));
  if (!parents.includes(dirname(target)) || !/^report-slidev-[A-Za-z0-9]+$/.test(basename(target))) throw new Error('Invalid temporary job path');
  await rm(target, { recursive: true, force: true });
}

export async function createJob(slides) {
  // Slidev's import globs must stay on the package's drive on Windows.
  await mkdir(jobsRoot, { recursive: true });
  const job = await mkdtemp(join(await realpath(jobsRoot), 'report-slidev-'));
  try {
    // Resolve the subprocess executable at runtime; Next must not bundle Vite/Slidev.
    const cli = require.resolve(/* turbopackIgnore: true */ '@slidev/cli/bin/slidev.mjs');
    const modules = dirname(dirname(dirname(require.resolve(/* turbopackIgnore: true */ '@slidev/cli/package.json'))));
    await symlink(modules, join(job, 'node_modules'), process.platform === 'win32' ? 'junction' : 'dir');
    await writeFile(join(job, 'package.json'), '{"private":true,"type":"module"}');
    await writeFile(join(job, 'vite.config.mjs'), 'export default { cacheDir: ' + JSON.stringify(join(job, '.vite')) + ' };\n');
    // Keep runtime fonts local; no CDN fetch is required for a simple briefing.
    await writeFile(join(job, 'slides.md'), slides.replace(/^---\r?\n/, '---\nfonts:\n  provider: none\n'));
    return { job, cli };
  } catch (error) { await removeJob(job); throw error; }
}

export function renderEnvironment(job) {
  const env = { NODE_ENV: 'production', XDG_CACHE_HOME: join(job, '.cache') };
  // An explicit allowlist prevents credentials reaching Vite, Slidev or Chrome.
  for (const key of ['PATH', 'SystemRoot', 'TEMP', 'TMP', 'USERPROFILE', 'LD_LIBRARY_PATH', 'FONTCONFIG_PATH', 'PLAYWRIGHT_BROWSERS_PATH']) {
    if (process.env[key]) env[key] = process.env[key];
  }
  if (!env.PLAYWRIGHT_BROWSERS_PATH) {
    try {
      const cache = join(dirname(dirname(require.resolve(/* turbopackIgnore: true */ 'playwright-chromium/package.json'))), '.playwright-browsers');
      if (existsSync(cache)) env.PLAYWRIGHT_BROWSERS_PATH = cache;
    } catch { /* Browser path can be configured explicitly instead. */ }
  }
  return env;
}

export async function browserExecutable() {
  return process.env.BROWSER_EXECUTABLE_PATH;
}

export class RenderBusyError extends Error {}
const slotKey = Symbol.for('slide-generator.render-slots');
const slots = globalThis[slotKey] ??= { active: 0 };

export async function withRenderSlot(task, { signal } = {}) {
  if (signal?.aborted) throw new OperationError('OPERATION_CANCELLED');
  if (slots.active >= 1) throw new RenderBusyError('Renderer is busy');
  slots.active++;
  try {
    const result = await task();
    if (signal?.aborted) throw new OperationError('OPERATION_CANCELLED');
    return result;
  } finally { slots.active--; }
}
