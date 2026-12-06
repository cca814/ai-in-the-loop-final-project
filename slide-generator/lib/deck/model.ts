import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import schema from "../../schemas/slide.schema.json" with { type: "json" };

// The Deck is slide.json, defined in schemas/slide.schema.json. All text is
// plain text, so each output format escapes it in its own way.
export type DeckSource = { label: string; url: string };
export type DeckPage = { title: string; bullets: string[]; notes: string; sources: DeckSource[] };
export type Deck = { version: 1; pages: DeckPage[] };

const ajv = new Ajv2020({ allErrors: true });
addFormats(ajv);
const validate = ajv.compile<Deck>(schema);

// Returns null for a valid deck, or the first problem as text.
export function deckProblem(value: unknown): string | null {
  if (validate(value)) return null;
  const [error] = validate.errors ?? [];
  return error ? `${error.instancePath || "/"} ${error.message}` : "invalid deck";
}

export function isDeck(value: unknown): value is Deck {
  return deckProblem(value) === null;
}
