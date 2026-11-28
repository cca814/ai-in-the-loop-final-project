import { stat } from 'node:fs/promises';
import { join } from 'node:path';
import { createJob, removeJob, execute, renderEnvironment } from './runtime.js';

// Caller owns the returned job and must release it after local publication/archive.
export async function buildSlides(slides, { base = '/', signal, run = execute, create = createJob } = {}) {
  const { job, cli } = await create(slides);
  try {
    await run(process.execPath, [cli, 'build', join(job, 'slides.md'), '--base', base, '--out', join(job, 'dist')],
      { cwd: job, env: renderEnvironment(job), signal, timeout: 180_000, maxBuffer: 2_000_000, windowsHide: true });
    await stat(join(job, 'dist', 'index.html'));
    return job;
  } catch (error) { await removeJob(job); throw error; }
}
