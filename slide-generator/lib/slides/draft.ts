import { z } from "zod";
import { layoutDescription, type LayoutName } from "../deck/layouts.ts";
import type { Deck } from "../deck/schema.ts";

// The shape the model is asked for: the Deck in lib/deck/schema.ts, made
// small enough for the providers' constrained decoding.
//
// - No optional fields. Gemini counts every optional field as a branch, and
//   the Anthropic provider of the AI SDK stops enforcing a schema with more
//   than 10 of them. Each field the Deck leaves optional is required here,
//   and an empty string or list means "leave it out".
// - No length, count or format bounds. They grow Gemini's state machine and
//   Anthropic drops them anyway. Each limit is written in the description
//   instead, and checked locally against the Deck (lib/deck/checks.ts), which
//   sends any problem back to the model.
// - Unknown keys are dropped instead of rejected.
//
// fromDraft turns a draft into a Deck candidate; a test checks that every
// Deck survives toDraft and fromDraft unchanged.

const EMPHASIS = "Plain text on one line. Wrap words in **double asterisks** to emphasize them; no other markup.";

const text = (max: number) => z.string().describe(`${EMPHASIS} At most ${max} characters.`);
const maybeText = (max: number) =>
  z.string().describe(`${EMPHASIS} At most ${max} characters. An empty string leaves it out.`);
const list = <T extends z.ZodType>(item: T, min: number, max: number) =>
  z.array(item).describe(min === max ? `Exactly ${min} items.` : `${min} to ${max} items.`);

const Source = z.object({
  label: z.string().describe("Short link text, such as the PR title or number. At most 60 characters."),
  url: z.string().describe("An https URL copied exactly from the report."),
});

const sources = list(Source, 0, 3).describe(
  "0 to 3 links from the report that support this slide. An empty list leaves them out.",
);

const slide = <L extends LayoutName, S extends z.ZodRawShape>(layout: L, shape: S) =>
  z.object({ layout: z.literal(layout), ...shape, sources }).describe(layoutDescription(layout));

const Side = z.object({ heading: text(40), items: list(text(90), 1, 5) });

const DraftSlide = z.discriminatedUnion("layout", [
  slide("title", { title: text(80), subtitle: maybeText(120) }),
  slide("section", { title: text(60), subtitle: maybeText(120) }),
  slide("agenda", { title: text(60), items: list(text(60), 2, 6) }),
  slide("bullets", {
    title: text(60),
    bullets: list(z.object({ text: text(120), sub: list(text(100), 0, 3) }), 1, 6),
  }),
  slide("two-column", { title: text(60), left: list(text(90), 1, 5), right: list(text(90), 1, 5) }),
  slide("comparison", { title: text(60), left: Side, right: Side }),
  slide("metrics", { title: text(60), metrics: list(z.object({ value: text(12), label: text(50) }), 2, 4) }),
  slide("statement", { text: text(200), attribution: maybeText(80) }),
  slide("timeline", { title: text(60), events: list(z.object({ date: text(20), text: text(70) }), 3, 6) }),
  slide("steps", { title: text(60), steps: list(z.object({ title: text(30), text: maybeText(90) }), 3, 5) }),
  slide("table", {
    title: text(60),
    header: list(text(30), 2, 5),
    rows: list(list(text(40), 2, 5), 1, 6).describe("1 to 6 rows. Each row has exactly one cell per header column."),
  }),
  slide("status", {
    title: text(60),
    done: list(text(80), 0, 5),
    inProgress: list(text(80), 0, 5),
    blocked: list(text(80), 0, 5),
  }),
  slide("closing", { title: text(60), points: list(text(100), 0, 4) }),
]);

export const DraftDeck = z.object({
  title: z.string().describe("The deck title, used as the file and page title. At most 120 characters."),
  lang: z.string().describe("The BCP 47 language of the report and the slides, such as en or zh-TW."),
  slides: list(DraftSlide, 1, 40),
});
export type DraftDeck = z.infer<typeof DraftDeck>;

// The Deck fields that are optional, and the draft's "empty" value for each.
const OPTIONAL_TEXT = ["subtitle", "attribution"] as const;
const OPTIONAL_LIST = ["sources", "points"] as const;

const isEmpty = (value: unknown) => value === "" || (Array.isArray(value) && !value.length);

function dropEmpty<T extends Record<string, unknown>>(object: T, keys: readonly string[]): T {
  return Object.fromEntries(Object.entries(object).filter(([key, value]) => !(keys.includes(key) && isEmpty(value)))) as T;
}

// A draft as a Deck candidate. It still has to pass the Deck schema.
export function fromDraft(draft: DraftDeck): unknown {
  return {
    version: 2,
    title: draft.title,
    lang: draft.lang,
    slides: draft.slides.map(slide => {
      const out: Record<string, unknown> = dropEmpty(slide, [...OPTIONAL_TEXT, ...OPTIONAL_LIST]);
      if (slide.layout === "bullets") out.bullets = slide.bullets.map(bullet => dropEmpty(bullet, ["sub"]));
      if (slide.layout === "steps") out.steps = slide.steps.map(step => dropEmpty(step, ["text"]));
      return out;
    }),
  };
}

// A Deck as a draft: the inverse of fromDraft.
export function toDraft(deck: Deck): DraftDeck {
  return {
    title: deck.title,
    lang: deck.lang,
    slides: deck.slides.map(slide => {
      const out: Record<string, unknown> = { sources: [], ...slide };
      if (slide.layout === "title" || slide.layout === "section") out.subtitle = slide.subtitle ?? "";
      if (slide.layout === "statement") out.attribution = slide.attribution ?? "";
      if (slide.layout === "closing") out.points = slide.points ?? [];
      if (slide.layout === "bullets") out.bullets = slide.bullets.map(bullet => ({ sub: [], ...bullet }));
      if (slide.layout === "steps") out.steps = slide.steps.map(step => ({ ...step, text: step.text ?? "" }));
      return out;
    }),
  } as DraftDeck;
}
