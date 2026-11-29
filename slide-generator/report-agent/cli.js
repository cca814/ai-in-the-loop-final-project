import { access, lstat, readFile, writeFile } from 'node:fs/promises';
import { constants } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { generateReport } from './index.js';
import { createClient } from './llm.js';

try {
  const [input, output, focus = ''] = process.argv.slice(2);
  if (!input || !output || process.argv.length > 5) throw new Error('Usage: node cli.js <state.json> <report.md> [generation-request]');
  const existing = await lstat(output).catch(error => { if (error.code !== 'ENOENT') throw error; return null; });
  if (existing) throw new Error('Output already exists. Choose a different file.');
  await access(dirname(resolve(output)), constants.W_OK);
  const state = JSON.parse((await readFile(input, 'utf8')).replace(/^\uFEFF/, ''));
  const report = await generateReport(state, { complete: createClient(), focus });
  await writeFile(output, report, { encoding: 'utf8', flag: 'wx' });
  console.log(`Report written to ${output}`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
