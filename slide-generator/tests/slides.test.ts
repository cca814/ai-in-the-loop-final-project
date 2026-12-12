import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { generateText, NoObjectGeneratedError, Output, type LanguageModelUsage } from 'ai';
import { MockLanguageModelV4 } from 'ai/test';
import { DeckGenerationError, generateDeck, RETRIES } from '../lib/slides/generate.ts';
import { deckSystemPrompt, layoutCatalog, outlineSystemPrompt } from '../lib/slides/prompt.ts';
import { LAYOUT_NAMES } from '../lib/deck/layouts.ts';
import { z } from 'zod';
import { DraftDeck, fromDraft, toDraft } from '../lib/slides/draft.ts';
import type { AIProvider, GenerateObjectInput } from '../lib/ai/type.ts';
import type { Deck } from '../lib/deck/schema.ts';

const example: Deck = JSON.parse(readFileSync(new URL('../schemas/examples/slide.json', import.meta.url), 'utf8'));
const report = '# Week 12\n\nSee [PR #51](https://github.com/cca814/ai-in-the-loop-final-project/pull/51).';
const outline = {
  title: example.title,
  lang: example.lang,
  slides: example.slides.map(slide => ({ layout: slide.layout, purpose: 'x' })),
};

// What the fake model answers: an outline, a slide.json (sent as its draft),
// { draft } to send a draft as is, or an Error to throw.
type Answer = object | { draft: unknown } | Error;
type Call = GenerateObjectInput<unknown>;

// The text of the last message of a call: the problems sent back to the model.
const lastMessage = (call: Call) => call.messages[call.messages.length - 1].content;
const isDraft = (value: unknown): value is { draft: unknown } =>
  typeof value === 'object' && value !== null && 'draft' in value;
const isDeckShaped = (value: unknown): value is Deck =>
  typeof value === 'object' && value !== null && 'slides' in value && Array.isArray(value.slides);

// A fake provider: answers each schema from its own queue and records every call.
function fakeAI({ outlines = [outline], decks = [example] }: { outlines?: Answer[]; decks?: Answer[] } = {}) {
  const calls: Call[] = [];
  const queues: Record<string, Answer[]> = { outline: [...outlines], deck: [...decks] };
  const ai: AIProvider & { calls: Call[] } = {
    calls,
    async generateText() { throw new Error('not used'); },
    async generateObject<T>(input: GenerateObjectInput<T>): Promise<T> {
      calls.push({ ...input, messages: input.messages.map(message => ({ ...message })) });
      let next: unknown = queues[input.schemaName ?? ''].shift();
      if (next instanceof Error) throw next;
      // Decks are queued as slide.json; the model answers with drafts.
      if (isDraft(next)) next = next.draft;
      else if (input.schemaName === 'deck' && isDeckShaped(next)) next = toDraft(next);
      // Run the real schema, as the AI SDK does.
      const parsed = input.schema.safeParse(next);
      if (!parsed.success) {
        throw new NoObjectGeneratedError({
          message: 'No object generated: response did not match schema.',
          text: JSON.stringify(next),
          response: { id: 'fake', timestamp: new Date(0), modelId: 'fake' },
          usage: {} as LanguageModelUsage,
          finishReason: 'stop',
          cause: parsed.error,
        });
      }
      return parsed.data;
    },
  };
  return ai;
}

test('the prompts list every layout and the deck rules', () => {
  for (const name of LAYOUT_NAMES) assert.match(layoutCatalog, new RegExp(`^- ${name}: `, 'm'));
  for (const prompt of [outlineSystemPrompt, deckSystemPrompt]) {
    assert.match(prompt, /more than 2 times in a row/);
    assert.match(prompt, /at most 40% of the slides/);
    assert.match(prompt, /same language as the report/);
  }
});

test('a deck is planned, then written from the report and the outline', async () => {
  const ai = fakeAI();
  assert.deepEqual(await generateDeck(report, ai), example);
  assert.deepEqual(ai.calls.map(call => call.schemaName), ['outline', 'deck']);
  assert.deepEqual(JSON.parse(ai.calls[1].messages[0].content), { report, outline });
});

test('layout problems in the outline are sent back before the slides are written', async () => {
  const monotonous = { ...outline, slides: ['title', 'bullets', 'bullets', 'bullets'].map(layout => ({ layout, purpose: 'x' })) };
  const ai = fakeAI({ outlines: [monotonous, outline] });
  await generateDeck(report, ai);
  assert.deepEqual(ai.calls.map(call => call.schemaName), ['outline', 'outline', 'deck']);
  const retry = ai.calls[1].messages;
  assert.equal(retry[1].role, 'assistant');
  assert.match(retry[2].content, /Slides 2–4 all use "bullets"/);
});

test('a deck that breaks the schema or cites an unknown link is asked for again', async () => {
  const unknownLink = structuredClone(example);
  unknownLink.slides[3].sources = [{ label: 'PR', url: 'https://example.com/made-up' }];
  const ai = fakeAI({ decks: [{ version: 2 }, unknownLink, example] });
  assert.deepEqual(await generateDeck(report, ai), example);
  const [, first, second, third] = ai.calls;
  assert.equal(first.messages.length, 1);
  assert.match(lastMessage(second), /did not match the schema/);
  assert.match(lastMessage(third), /https:\/\/example\.com\/made-up is not in the report/);
});

test('a deck with hard problems after every retry is rejected', async () => {
  const unknownLink = structuredClone(example);
  unknownLink.slides[3].sources = [{ label: 'PR', url: 'https://example.com/made-up' }];
  const ai = fakeAI({ decks: Array(RETRIES + 1).fill(unknownLink) });
  await assert.rejects(generateDeck(report, ai), error => {
    assert.ok(error instanceof DeckGenerationError);
    assert.match(error.issues[0], /not in the report/);
    return true;
  });
  assert.equal(ai.calls.filter(call => call.schemaName === 'deck').length, RETRIES + 1);
});

test('a deck with only layout variety problems left is kept', async () => {
  const plain = {
    ...example,
    slides: [example.slides[0], ...Array(4).fill({ layout: 'bullets', title: 'Point', bullets: [{ text: 'One' }] })],
  };
  const ai = fakeAI({ decks: Array(RETRIES + 1).fill(plain) });
  assert.deepEqual(await generateDeck(report, ai), plain);
  assert.equal(ai.calls.filter(call => call.schemaName === 'deck').length, RETRIES + 1);
});

test('the draft keeps every deck unchanged', () => {
  const draft = toDraft(example);
  assert.ok(DraftDeck.safeParse(draft).success);
  assert.deepEqual(fromDraft(draft), example);
});

test('the draft schema has no optional fields and no bounds', () => {
  const schema = z.toJSONSchema(DraftDeck);
  const banned = ['minLength', 'maxLength', 'pattern', 'minItems', 'maxItems', 'minimum', 'maximum', 'format'];
  const walk = (node: unknown): void => {
    if (!node || typeof node !== 'object') return;
    const object = node as { properties?: object; required?: string[] } & Record<string, unknown>;
    if (object.properties && !Array.isArray(object.properties)) {
      assert.deepEqual([...(object.required ?? [])].sort(), Object.keys(object.properties).sort());
    }
    for (const key of banned) assert.ok(!(key in object) || typeof object[key] === 'object', `has ${key}`);
    Object.values(node).forEach(walk);
  };
  walk(schema);
  const slides = schema.properties?.slides as { items: { oneOf?: unknown[]; anyOf?: unknown[] } };
  assert.equal((slides.items.oneOf ?? slides.items.anyOf)?.length, LAYOUT_NAMES.length);
});

test('unknown keys in a draft are dropped and broken limits are sent back', async () => {
  const draft = toDraft(example);
  const strayTitle = structuredClone(draft);
  // A key the statement layout does not have, which the draft drops.
  const statement = strayTitle.slides.find(slide => slide.layout === 'statement');
  assert.ok(statement);
  Object.assign(statement, { title: 'Extra' });
  const tooLong = structuredClone(draft);
  const first = tooLong.slides[0];
  assert.ok(first.layout === 'title');
  first.title = 'x'.repeat(200);
  const ai = fakeAI({ decks: [{ draft: tooLong }, { draft: strayTitle }] });
  assert.deepEqual(await generateDeck(report, ai), example);
  const deckCalls = ai.calls.filter(call => call.schemaName === 'deck');
  assert.equal(deckCalls.length, 2);
  assert.match(lastMessage(deckCalls[1]), /Schema: \/slides\/0\/title Too big/);
});

test('provider errors are not retried', async () => {
  const ai = fakeAI({ outlines: [new Error('network down')] });
  await assert.rejects(generateDeck(report, ai), /network down/);
  assert.equal(ai.calls.length, 1);
});

// lib/ai/index.ts asks for objects with generateText and Output.object. The
// retries above rely on a schema mismatch surfacing as NoObjectGeneratedError
// with the model's text, so an AI SDK upgrade that changes this fails here.
test('a schema mismatch from Output.object is a NoObjectGeneratedError with the text', async () => {
  const text = JSON.stringify({ title: 'far too long' });
  const model = new MockLanguageModelV4({
    doGenerate: async () => ({
      content: [{ type: 'text', text }],
      finishReason: { unified: 'stop', raw: 'stop' },
      usage: {
        inputTokens: { total: 1, noCache: undefined, cacheRead: undefined, cacheWrite: undefined },
        outputTokens: { total: 1, text: undefined, reasoning: undefined },
      },
      warnings: [],
    }),
  });
  const schema = z.object({ title: z.string().max(5) });
  await assert.rejects(generateText({ model, prompt: 'x', output: Output.object({ schema }) }), error => {
    assert.ok(NoObjectGeneratedError.isInstance(error));
    assert.equal(error.text, text);
    return true;
  });
});
