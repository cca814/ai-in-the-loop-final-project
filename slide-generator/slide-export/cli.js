import { access, lstat, readFile, writeFile } from 'node:fs/promises';
import { constants } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { reportToSlides, parseReport } from './convert.js';
import { planPresentation } from './presentation-plan.js';
import { createClient } from '../report-agent/llm.js';

try {
  const [input, output, option, transition] = process.argv.slice(2);
  const automatic = option === '--ai' && process.argv.length === 5;
  if (!input || !output || (!automatic && process.argv.length !== 4 && (process.argv.length !== 6 || option !== '--transition' || !transition))) throw new Error('Usage: node cli.js <report.md> <slides.md> [--ai | --transition <name>]');
  const existing = await lstat(output).catch(error => { if (error.code !== 'ENOENT') throw error; return null; });
  if (existing) throw new Error('Output already exists. Choose a different file.');
  await access(dirname(resolve(output)), constants.W_OK);
  const report = (await readFile(input, 'utf8')).replace(/^\uFEFF/, '');
  let slides = reportToSlides(report, { transition });
  if (automatic) {
    const presentationPlan = await planPresentation(parseReport(report), { complete: createClient() });
    slides = reportToSlides(report, { presentationPlan });
  }
  await writeFile(output, slides, { encoding: 'utf8', flag: 'wx' });
  console.log(`Slides written to ${output}`);
} catch (error) {
  console.error(error.code === 'SLIDE_PLAN_INVALID' ? 'Model returned an invalid presentation plan; no output was written.' : error.message);
  process.exitCode = 1;
}
