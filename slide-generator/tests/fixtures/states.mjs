import { readFileSync } from 'node:fs';

// Official examples are the fixture source; do not maintain a second schema.
export const states = ['gh-run-1002', 'gh-run-1003'].map(name =>
  JSON.parse(readFileSync(new URL(`../../schemas/examples/${name}.json`, import.meta.url), 'utf8')));
export const page = { title: 'Progress', bullets: ['The editor supports preview.'], script: 'The supplied snapshot records the implementation.' };
export const output = (pages = [page]) => JSON.stringify({ pages });
