import { readFileSync } from 'node:fs';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';

const MAX_STATE_COUNT = 100;
// App-level character budget, not a Gemini token limit. Reserve space for prompts,
// the report brief and correction messages within the overall operation budget.
const MAX_STATE_JSON_CHARS = 200_000;

// Reuse the team's schema without importing server-only modules.
const schema = JSON.parse(readFileSync(new URL('../schemas/project_state.schema.json', import.meta.url), 'utf8'));
const ajv = new Ajv2020({ allErrors: true });
addFormats(ajv);
const validate = ajv.compile(schema);
export class StateInputError extends Error {}

export function prepareStates(input) {
  const states = Array.isArray(input) ? input : [input];
  if (!states.length || states.length > MAX_STATE_COUNT) throw new StateInputError(`Select 1 to ${MAX_STATE_COUNT} Project States.`);
  const ids = new Set();
  for (const state of states) {
    if (!validate(state)) throw new StateInputError('Project State does not match the current schema.');
    if (!state.content.trim()) throw new StateInputError('Project State content is empty.');
    if (state.project_id !== states[0].project_id || state.repository.full_name !== states[0].repository.full_name) {
      throw new StateInputError('Selected States must belong to the same project and repository.');
    }
    if (ids.has(state.event_id)) throw new StateInputError('Duplicate Project State.');
    ids.add(state.event_id);
  }
  const ordered = structuredClone(states).sort((a, b) => Date.parse(a.updated_at) - Date.parse(b.updated_at) || a.event_id.localeCompare(b.event_id));
  if (JSON.stringify(ordered).length > MAX_STATE_JSON_CHARS) throw new StateInputError('Select a smaller reporting range.');
  return ordered;
}

export function stateSources(states) {
  return new Map(states.map(state => [`state:${state.event_id}`, {
    title: state.pull_request.title, url: state.pull_request.url,
  }]));
}
