import { layoutSlide } from "./layout.ts";
import { DECK_RULES, type LayoutName } from "./layouts.ts";
import { deckProblems, type Deck } from "./schema.ts";

// Checks a generated deck beyond its schema. Hard problems make the deck
// unusable: it breaks the schema, text overflows a slide, or a slide cites a
// link that is not in the report. Soft problems make it monotonous. Both are
// sent back to the model to fix; a deck with only soft problems left is still
// accepted.
export type DeckIssues = { hard: string[]; soft: string[] };

const slideName = (index: number, layout: string) => `Slide ${index + 1} (${layout})`;

// Layout variety, also used for the outline before the slides are written.
export function layoutIssues(layouts: LayoutName[]): string[] {
  const issues: string[] = [];
  const n = layouts.length;
  if (layouts[0] !== "title") issues.push('Slide 1 must use the "title" layout.');
  layouts.forEach((layout, i) => {
    if (layout === "title" && i > 0) issues.push(`${slideName(i, layout)}: "title" is only for the first slide.`);
    if (layout === "closing" && i < n - 1) issues.push(`${slideName(i, layout)}: "closing" is only for the last slide.`);
    if (layout === "section" && (layouts[i + 1] === "section" || i === n - 1)) {
      issues.push(`${slideName(i, layout)}: a "section" divider must be followed by content.`);
    }
  });
  for (let i = DECK_RULES.maxSameInARow; i < n; i++) {
    const run = layouts.slice(i - DECK_RULES.maxSameInARow, i + 1);
    if (run.every(layout => layout === layouts[i])) {
      issues.push(
        `Slides ${i - DECK_RULES.maxSameInARow + 1}–${i + 1} all use "${layouts[i]}"; use at most ${DECK_RULES.maxSameInARow} of the same layout in a row.`,
      );
    }
  }
  const bullets = layouts.filter(layout => layout === "bullets").length;
  if (n >= 5 && bullets / n > DECK_RULES.maxBulletsShare) {
    issues.push(
      `${bullets} of ${n} slides use "bullets"; use it for at most ${Math.floor(DECK_RULES.maxBulletsShare * 100)}% of the slides and pick layouts that fit the content.`,
    );
  }
  const distinct = new Set(layouts).size;
  if (n >= DECK_RULES.distinctFrom && distinct < DECK_RULES.minDistinct) {
    issues.push(`The deck uses only ${distinct} different layouts; use at least ${DECK_RULES.minDistinct}.`);
  }
  return issues;
}

// The https links a report mentions, compared without a trailing slash.
function reportLinks(report: string): Set<string> {
  const links = report.match(/https:\/\/[^\s)<>\]"']+/g) ?? [];
  return new Set(links.map(link => link.replace(/[.,;:!?]+$/, "").replace(/\/$/, "")));
}

export function deckIssues(value: unknown, report: string): DeckIssues {
  const schema = deckProblems(value);
  if (schema.length) return { hard: schema.map(problem => `Schema: ${problem}`), soft: [] };
  const deck = value as Deck;

  const hard: string[] = [];
  const links = reportLinks(report);
  deck.slides.forEach((slide, i) => {
    for (const problem of layoutSlide(slide, deck.lang).overflow) {
      hard.push(`${slideName(i, slide.layout)}: ${problem}. Shorten it or split it across slides.`);
    }
    for (const source of slide.sources ?? []) {
      if (!links.has(source.url.replace(/\/$/, ""))) {
        hard.push(`${slideName(i, slide.layout)}: the source ${source.url} is not in the report. Cite only links from the report.`);
      }
    }
  });
  return { hard, soft: layoutIssues(deck.slides.map(slide => slide.layout)) };
}
