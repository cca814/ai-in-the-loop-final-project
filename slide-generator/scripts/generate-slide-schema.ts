// Writes schemas/slide.schema.json from lib/deck/schema.ts, the deck schema's
// only hand-written definition: npm run schema
// tests/deck.test.ts fails when the committed file is out of date.
import { writeFileSync } from 'node:fs';
import { deckJsonSchema } from '../lib/deck/schema.ts';

const output = new URL('../schemas/slide.schema.json', import.meta.url);
writeFileSync(output, JSON.stringify(deckJsonSchema(), null, 2) + '\n');
console.log(`Wrote ${output.pathname}`);
