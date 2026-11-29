import JSZip from 'jszip';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { buildSlides } from './build.js';
import { removeJob } from './runtime.js';
import { collectArtifacts } from './artifacts.js';

export async function exportPortable(slides, { build = buildSlides, signal } = {}) {
  const job = await build(slides, { base: '/', signal });
  try {
    const zip = new JSZip();
    const folder = zip.folder('presentation');
    for (const file of await collectArtifacts(join(job, 'dist'))) folder.file('site/' + file.path, file.data);
    folder.file('slides.md', slides);
    folder.file('serve.mjs', await readFile(new URL('./portable-server.mjs', import.meta.url)));
    folder.file('start.cmd', '@echo off\r\ncd /d "%~dp0"\r\nnode serve.mjs\r\npause\r\n');
    folder.file('README.txt', 'Unzip the complete folder. Install Node.js 22.22 or newer.\nOn macOS/Linux run: node serve.mjs\nOn Windows run start.cmd, or node serve.mjs.\nOpen the local URL printed in the terminal; keep the terminal running.\nPlayback needs no repository, API key or npm install. External source links still need internet.\nDo not open site/index.html directly. slides.md is the original source; editing it does not rebuild site/.\n');
    return await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
  } finally { await removeJob(job); }
}
