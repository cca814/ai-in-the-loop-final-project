import "server-only";
import Ajv2020 from "ajv/dist/2020";
import addFormats from "ajv-formats";
import type { Deck } from "@/lib/deck/schema";
import slideSchema from "../schemas/slide.schema.json" with { type: "json" };

// Firestore auto IDs are 20 letters and digits.
export const REPORT_ID = /^[A-Za-z0-9]{20}$/;
const MAX_BYTES = 800 * 1024;

// report.md and slide.json are always generated and saved together. slide
// must follow schemas/slide.schema.json, so every saved slide.json can be
// rendered.
export type ReportInput = { name: string; report: string; slide: Deck };

const ajv = new Ajv2020({ allErrors: true });
addFormats(ajv);
ajv.addSchema(slideSchema);
const validate = ajv.compile<ReportInput>({
  type: "object",
  additionalProperties: false,
  required: ["name", "report", "slide"],
  properties: {
    name: { type: "string", minLength: 1, maxLength: 200 },
    report: { type: "string" },
    slide: { $ref: slideSchema.$id },
  },
});

// Returns the checked body, or an error response to send back as is.
export async function readReport(request: Request) {
  const text = await request.text();
  if (Buffer.byteLength(text) > MAX_BYTES) {
    return { error: Response.json({ error: "payload_too_large" }, { status: 413 }) };
  }

  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return { error: Response.json({ error: "invalid_json" }, { status: 400 }) };
  }

  if (!validate(body)) {
    const details = (validate.errors ?? []).map(
      (e) => `${e.instancePath || "(root)"} ${e.message}`,
    );
    return { error: Response.json({ error: "invalid_report", details }, { status: 400 }) };
  }
  return { value: body };
}
