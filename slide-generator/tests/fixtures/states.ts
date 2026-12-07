import { readFileSync } from 'node:fs';
import type { ProjectState } from '../../lib/project-state.ts';

// Official examples are the fixture source; do not maintain a second schema.
export const states: ProjectState[] = ['gh-run-1002', 'gh-run-1003'].map(name =>
  JSON.parse(readFileSync(new URL(`../../schemas/examples/${name}.json`, import.meta.url), 'utf8')));
