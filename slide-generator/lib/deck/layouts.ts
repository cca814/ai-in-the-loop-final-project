// The layouts a slide can use. This list is the single place that describes
// them: the schema descriptions, the prompt that teaches the model, the docs
// and the tests are all made from it. Adding a layout means adding an entry
// here, its fields in schema.ts, and its arrangement in layout.ts; a test fails
// until all three exist.
export const LAYOUTS = {
  title: {
    use: "The first slide: the deck title and an optional subtitle, such as the period or the team.",
    avoid: "Anywhere except the first slide.",
    limits: "title ≤ 80 characters, subtitle ≤ 120.",
  },
  section: {
    use: "A divider before each major part of the deck, such as Progress, Issues or Next steps.",
    avoid: "Two in a row, as the last slide, or in decks of fewer than 6 slides.",
    limits: "title ≤ 60 characters, subtitle ≤ 120.",
  },
  agenda: {
    use: "An overview of the parts of the deck, right after the title slide.",
    avoid: "Decks of fewer than 6 slides.",
    limits: "2–6 items, each ≤ 60 characters.",
  },
  bullets: {
    use: "Explaining one topic in a few points. The fallback when no other layout fits.",
    avoid: "Comparisons (use comparison or two-column), numbers (use metrics), dates (use timeline) or work status (use status).",
    limits: "1–6 bullets of ≤ 120 characters, each with at most 3 sub-bullets of ≤ 100 characters.",
  },
  "two-column": {
    use: "Two related groups of points that read side by side, without headings.",
    avoid: "Content that is one list; two sides that need headings (use comparison).",
    limits: "1–5 points per side, each ≤ 90 characters.",
  },
  comparison: {
    use: "Two sides with headings: before and after, planned and actual, option A and option B.",
    avoid: "Content that is not a comparison.",
    limits: "Headings ≤ 40 characters; 1–5 points per side, each ≤ 90 characters.",
  },
  metrics: {
    use: "2–4 key numbers worth remembering, each with a short label.",
    avoid: "Numbers that need explanation, or numbers not stated in the report.",
    limits: "value ≤ 12 characters, label ≤ 50 characters.",
  },
  statement: {
    use: "One key message, decision or quote that deserves a slide of its own.",
    avoid: "More than one statement slide in a row; long text.",
    limits: "text ≤ 200 characters, attribution ≤ 80.",
  },
  timeline: {
    use: "3–6 dated events in order, such as milestones or merged changes.",
    avoid: "Events without dates or an order.",
    limits: "date ≤ 20 characters, text ≤ 70 characters.",
  },
  steps: {
    use: "A process or workflow of 3–5 ordered steps.",
    avoid: "Items that have no order.",
    limits: "step title ≤ 30 characters, text ≤ 90 characters.",
  },
  table: {
    use: "Small structured data: items compared on the same attributes.",
    avoid: "Data that fits in a sentence; more than 5 columns or 6 rows.",
    limits: "2–5 columns and 1–6 rows; header cells ≤ 30 characters, other cells ≤ 40. Every row has one cell per column.",
  },
  status: {
    use: "Work items grouped as done, in progress and blocked.",
    avoid: "Items whose status the report does not state.",
    limits: "0–5 items per group, at least 1 in total, each ≤ 80 characters.",
  },
  closing: {
    use: "The last slide: a summary, next steps or questions.",
    avoid: "Anywhere except the last slide.",
    limits: "title ≤ 60 characters; 0–4 points, each ≤ 100 characters.",
  },
} as const;

export type LayoutName = keyof typeof LAYOUTS;
export const LAYOUT_NAMES = Object.keys(LAYOUTS) as LayoutName[];

export function layoutDescription(name: LayoutName): string {
  const { use, avoid, limits } = LAYOUTS[name];
  return `${use} Avoid: ${avoid} Limits: ${limits}`;
}

// The deck rules that keep slides varied. The prompt states them and
// checks.ts enforces them.
export const DECK_RULES = {
  maxSameInARow: 2,
  maxBulletsShare: 0.4,
  // Decks with at least this many slides must use minDistinct layouts.
  distinctFrom: 6,
  minDistinct: 4,
} as const;
