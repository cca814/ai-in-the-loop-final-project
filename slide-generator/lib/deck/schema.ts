import { z } from "zod";
import { layoutDescription, type LayoutName } from "./layouts.ts";

// schemas/slide.schema.json is generated from it (npm run schema). The model
// is asked for a looser draft of it (lib/slides/draft.ts), which is turned
// into this shape and checked against it.
//
// All text is plain text on one line. The only markup is **double
// asterisks** around words to emphasize. Each output format escapes the text
// in its own way, so no text can become HTML or Markdown.

const EMPHASIS = "Plain text on one line. Wrap words in **double asterisks** to emphasize them; no other markup.";

const text = (max: number) =>
  z.string().min(1).max(max).regex(/^[^\r\n]*$/).describe(EMPHASIS);

const list = <T extends z.ZodType>(item: T, min: number, max: number) => z.array(item).min(min).max(max);

const Source = z.strictObject({
  label: z.string().min(1).max(60).regex(/^[^\r\n]*$/).describe("Short link text, such as the PR title or number."),
  url: z.url({ protocol: /^https$/ }).max(2000).describe("An https URL copied exactly from the report."),
});

// Every slide may cite up to 3 sources, shown in its footer.
const sources = list(Source, 0, 3).optional().describe("Links from the report that support this slide.");

const slide = <L extends LayoutName, S extends z.ZodRawShape>(layout: L, shape: S) =>
  z.strictObject({ layout: z.literal(layout), ...shape, sources }).describe(layoutDescription(layout));

const Title = slide("title", { title: text(80), subtitle: text(120).optional() });
const Section = slide("section", { title: text(60), subtitle: text(120).optional() });
const Agenda = slide("agenda", { title: text(60), items: list(text(60), 2, 6) });
const Bullets = slide("bullets", {
  title: text(60),
  bullets: list(z.strictObject({ text: text(120), sub: list(text(100), 0, 3).optional() }), 1, 6),
});
const TwoColumn = slide("two-column", { title: text(60), left: list(text(90), 1, 5), right: list(text(90), 1, 5) });
const Side = z.strictObject({ heading: text(40), items: list(text(90), 1, 5) });
const Comparison = slide("comparison", { title: text(60), left: Side, right: Side });
const Metrics = slide("metrics", {
  title: text(60),
  metrics: list(z.strictObject({ value: text(12), label: text(50) }), 2, 4),
});
const Statement = slide("statement", { text: text(200), attribution: text(80).optional() });
const Timeline = slide("timeline", {
  title: text(60),
  events: list(z.strictObject({ date: text(20), text: text(70) }), 3, 6),
});
const Steps = slide("steps", {
  title: text(60),
  steps: list(z.strictObject({ title: text(30), text: text(90).optional() }), 3, 5),
});
const Table = slide("table", {
  title: text(60),
  header: list(text(30), 2, 5),
  rows: list(list(text(40), 2, 5), 1, 6).describe("Each row has exactly one cell per header column."),
});
const Status = slide("status", {
  title: text(60),
  done: list(text(80), 0, 5),
  inProgress: list(text(80), 0, 5),
  blocked: list(text(80), 0, 5),
});
const Closing = slide("closing", { title: text(60), points: list(text(100), 0, 4).optional() });

export const Slide = z.discriminatedUnion("layout", [
  Title, Section, Agenda, Bullets, TwoColumn, Comparison, Metrics, Statement, Timeline, Steps, Table, Status, Closing,
]);

export const Deck = z
  .strictObject({
    version: z.literal(2),
    title: z.string().min(1).max(120).regex(/^[^\r\n]*$/).describe("The deck title, used as the file and page title."),
    lang: z
      .string()
      .regex(/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/)
      .describe("The BCP 47 language of the report and the slides, such as en or zh-TW."),
    slides: list(Slide, 1, 40),
  })
  .superRefine((deck, context) => {
    deck.slides.forEach((s, index) => {
      if (s.layout === "table") {
        s.rows.forEach((row, rowIndex) => {
          if (row.length !== s.header.length) {
            context.addIssue({
              code: "custom",
              path: ["slides", index, "rows", rowIndex],
              message: `has ${row.length} cells but the header has ${s.header.length} columns`,
            });
          }
        });
      }
      if (s.layout === "status" && !s.done.length && !s.inProgress.length && !s.blocked.length) {
        context.addIssue({ code: "custom", path: ["slides", index], message: "status needs at least one item" });
      }
    });
  });

export type Deck = z.infer<typeof Deck>;
export type Slide = z.infer<typeof Slide>;
export type SlideOf<L extends LayoutName> = Extract<Slide, { layout: L }>;
export type Source = z.infer<typeof Source>;

// The layouts the schema accepts, in order. A test compares them with LAYOUTS.
export const SCHEMA_LAYOUTS = Slide.options.map(option => option.shape.layout.value);

// Every problem, each as "/path message". Empty for a valid deck.
export function deckProblems(value: unknown): string[] {
  const result = Deck.safeParse(value);
  return result.success ? [] : result.error.issues.map(issue => `/${issue.path.join("/")} ${issue.message}`);
}

// The JSON Schema written to schemas/slide.schema.json.
export function deckJsonSchema(): Record<string, unknown> {
  const generated = z.toJSONSchema(Deck, { target: "draft-2020-12" }) as Record<string, unknown>;
  const { $schema, ...rest } = generated;
  return {
    $schema,
    $id: "https://github.com/cca814/ai-in-the-loop-final-project/slide-generator/schemas/slide.schema.json",
    title: "Slide deck",
    description:
      "The slides of one report, as slide.json. Generated from lib/deck/schema.ts by npm run schema: do not edit by hand. A model writes it from report.md, and every presentation format (the web slides and the PPTX) is rendered from it. Two rules are checked in code only: every table row has one cell per header column, and a status slide has at least one item.",
    ...rest,
  };
}
