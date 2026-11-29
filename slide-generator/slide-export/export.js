import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { createJob, removeJob, execute, renderEnvironment, browserExecutable } from './runtime.js';

export async function exportPptx(slides, { run = execute, signal, create = createJob, browser = browserExecutable } = {}) {
  const { job, cli } = await create(slides);
  try {
    const executable = await browser(job);
    const output = join(job, 'slides.pptx');
    await run(process.execPath, [cli, 'export', join(job, 'slides.md'), '--format', 'pptx', '--output', output,
      '--with-clicks', 'false', ...(executable ? ['--executable-path', executable] : [])],
      { cwd: job, env: { ...renderEnvironment(job), NODE_ENV: 'development' }, signal, timeout: 180_000, maxBuffer: 2_000_000, windowsHide: true });
    if ((await stat(output)).size > 50_000_000) throw new Error('Export too large');
    const buffer = await readFile(output);
    if (buffer[0] !== 0x50 || buffer[1] !== 0x4b) throw new Error('Invalid PPTX output');
    return buffer;
  } finally { await removeJob(job); }
}
