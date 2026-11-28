import { prepareStates, stateSources } from './state.js';
import { buildMessages } from './prompt.js';
import { GenerationOutputError } from './errors.js';

const isSingleLineText = value => typeof value === 'string' && value.trim() && !/[\r\n<>]|\{\{|\}\}/.test(value) && !/https?:\/\//i.test(value);
const isSpeakerNotes = value => typeof value === 'string' && value.trim() && !/[<>]|\{\{|\}\}/.test(value) && !/https?:\/\//i.test(value) && !/^---\s*$/m.test(value);
const escapeText = value => value.replace(/([\\`*_[\]<>#])/g, '\\$1');

export async function generateReport(state, { complete, focus = '', maxCorrectionRetries = 1 } = {}) {
  if (typeof complete !== 'function') throw new Error('A complete(messages) LLM function is required');
  const prepared = prepareStates(state);
  if (typeof focus !== 'string' || focus.length > 4000) throw new Error('Invalid report brief');
  if (![0, 1].includes(maxCorrectionRetries)) throw new Error('Invalid correction retry limit');
  const refs = stateSources(prepared);
  const messages = buildMessages(prepared, { focus });
  for (let attempt = 0; ; attempt++) {
    const response = await complete(messages);
    try {
      let result;
      try {
        if (typeof response !== 'string' || response.length > 100_000) throw new Error();
        result = JSON.parse(response);
      }
      catch { throw new GenerationOutputError('Could not obtain valid LLM JSON', 'GENERATION_JSON_INVALID'); }
      return renderReport(result, refs);
    } catch (error) {
      if (!(error instanceof GenerationOutputError) || attempt >= maxCorrectionRetries) throw error;
      messages.push({ role: 'user', content: JSON.stringify({
        correction_required: error.code,
        page: error.page,
        field: error.field,
        allowed_source_ids: [...refs.keys()],
        instruction: 'The output failed validation. Return the complete corrected pages JSON using only the earlier evidence and requested audience. Every page needs title, bullets and script. source_ids are optional exact allowed IDs. Do not invent facts to repair formatting.',
      }) });
    }
  }
}

function renderReport(result, refs) {
  if (!result || !Array.isArray(result.pages) || !result.pages.length || result.pages.length > 100) throw new GenerationOutputError('LLM response must contain 1 to 100 pages', 'GENERATION_STRUCTURE_INVALID', undefined, 'pages');
  return result.pages.map((page, index) => {
    let field;
    if (!page || !isSingleLineText(page.title)) field = 'title';
    else if (!isSpeakerNotes(page.script)) field = 'script';
    else if (!Array.isArray(page.bullets) || !page.bullets.length || !page.bullets.every(isSingleLineText)) field = 'bullets';
    else if (page.source_ids !== undefined && !Array.isArray(page.source_ids)) field = 'source_ids';
    if (field) {
      const code = field === 'source_ids' ? 'GENERATION_SOURCE_INVALID' : 'GENERATION_CONTENT_INVALID';
      throw new GenerationOutputError('Invalid page content', code, index + 1, field);
    }
    const links = [...new Set(page.source_ids ?? [])].map(id => {
      const ref = refs.get(id);
      if (typeof id !== 'string' || !ref) throw new GenerationOutputError('Unknown response source', 'GENERATION_SOURCE_INVALID', index + 1, 'source_ids');
      const url = new URL(ref.url);
      if (url.protocol !== 'https:') throw new Error('Source must use HTTPS');
      const label = (ref.title || 'Source').replace(/\s+/g, ' ').trim();
      return `- [${escapeText(label)}](${url.href.replace(/[()]/g, character => character === '(' ? '%28' : '%29')})`;
    });
    const sections = [
      `# ${escapeText(page.title)}`,
      page.bullets.map(bullet => `- ${escapeText(bullet)}`).join('\n'),
      `## Speaker Notes\n\n${escapeText(page.script)}`,
    ];
    if (links.length) sections.push(`## Sources\n\n${links.join('\n')}`);
    return sections.join('\n\n');
  }).join('\n\n---\n\n') + '\n';
}
