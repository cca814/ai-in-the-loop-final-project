import { NoObjectGeneratedError } from "ai";
import { z } from "zod";
import type { AIProvider } from "../ai/type.ts";
import { deckIssues, layoutIssues } from "../deck/checks.ts";
import { LAYOUT_NAMES } from "../deck/layouts.ts";
import { Deck } from "../deck/schema.ts";
import { DraftDeck, fromDraft } from "./draft.ts";
import { deckSystemPrompt, outlineSystemPrompt } from "./prompt.ts";

// report.md -> slide.json in two steps.
//
// 1. Outline: the model picks a layout and a purpose for each slide. Layout
//    variety is decided here, where it is cheap to redo.
// 2. Slides: the model writes the deck from the report and the outline, as a
//    draft (./draft.ts): the Deck without the bounds and optional fields that
//    the providers' constrained decoding cannot handle. The draft is turned
//    into a Deck and checked against the full schema here.
//
// Each step is checked, and its problems are sent back to the model to fix,
// at most RETRIES times. A deck with hard problems left (schema, overflow,
// unknown links) is rejected; one with only variety problems left is kept.

export const RETRIES = 2;

export const Outline = z.object({
  title: z.string().min(1).max(120),
  lang: z.string().regex(/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/),
  slides: z
    .array(z.object({ layout: z.enum(LAYOUT_NAMES), purpose: z.string().min(1).max(200) }))
    .min(3)
    .max(30),
});
export type Outline = z.infer<typeof Outline>;

export class DeckGenerationError extends Error {
  name = "DeckGenerationError";
  readonly issues: string[];
  constructor(issues: string[]) {
    super(`The generated slides still have problems: ${issues.join(" ")}`);
    this.issues = issues;
  }
}

type Message = { role: "user" | "assistant"; content: string };

const fixRequest = (issues: string[]) =>
  `Fix these problems and return the whole result again:\n${issues.map(issue => `- ${issue}`).join("\n")}`;

// Runs one step: ask, check, and ask again with the problems found.
async function attempt<T>(
  ask: (messages: Message[]) => Promise<T>,
  check: (value: T) => { hard: string[]; soft: string[] },
  firstMessage: string,
): Promise<{ value: T | undefined; hard: string[]; soft: string[] }> {
  const messages: Message[] = [{ role: "user", content: firstMessage }];
  let last: { value: T | undefined; hard: string[]; soft: string[] } = { value: undefined, hard: [], soft: [] };
  for (let round = 0; round <= RETRIES; round++) {
    let value: T;
    try {
      value = await ask(messages);
    } catch (error) {
      if (!NoObjectGeneratedError.isInstance(error)) throw error;
      // The output did not match the schema. Show the model what it wrote
      // and why it was rejected.
      const issue = `The output did not match the schema: ${error.cause instanceof Error ? error.cause.message : error.message}`;
      last = { value: undefined, hard: [issue], soft: [] };
      if (error.text) messages.push({ role: "assistant", content: error.text });
      messages.push({ role: "user", content: fixRequest([issue]) });
      continue;
    }
    const { hard, soft } = check(value);
    last = { value, hard, soft };
    if (!hard.length && !soft.length) break;
    messages.push({ role: "assistant", content: JSON.stringify(value) }, { role: "user", content: fixRequest([...hard, ...soft]) });
  }
  return last;
}

export async function generateDeck(report: string, ai: AIProvider, signal?: AbortSignal): Promise<Deck> {
  const outline = await attempt(
    messages =>
      ai.generateObject({
        system: outlineSystemPrompt,
        messages,
        schema: Outline,
        schemaName: "outline",
        schemaDescription: "The planned slides: a layout and a purpose for each.",
        signal,
      }),
    value => ({ hard: [], soft: layoutIssues(value.slides.map(slide => slide.layout)) }),
    JSON.stringify({ report }),
  );
  if (!outline.value) throw new DeckGenerationError(outline.hard);

  const deck = await attempt(
    messages =>
      ai.generateObject({
        system: deckSystemPrompt,
        messages,
        schema: DraftDeck,
        schemaName: "deck",
        schemaDescription: "The slides of the deck, in order.",
        signal,
      }),
    value => deckIssues(fromDraft(value), report),
    JSON.stringify({ report, outline: outline.value }),
  );
  if (!deck.value || deck.hard.length) throw new DeckGenerationError(deck.hard);
  return Deck.parse(fromDraft(deck.value));
}
