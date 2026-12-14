import { getAIErrorCode } from "@/lib/ai/errors";
import getAIClient from "@/lib/ai/index.ts";
import { isRecord } from "@/lib/json-utils";
import { defaultBrief, systemPrompt } from "@/lib/reports/prompt.ts";
import { EVENT_ID, PROJECT_ID } from "@/lib/state-rules";
import { saveReport } from "@/lib/store/report";
import { readStateRange } from "@/lib/store/state";

const MAX_BRIEF_CHARACTERS = 4000;

type Params = { params: Promise<{ projectId: string }> };

const RANGE_ERRORS = {
  project_not_found: 404,
  state_not_found: 404,
  invalid_range: 400,
  too_many_states: 413,
  request_too_large: 413,
  file_missing: 500,
} as const;

// POST /api/projects/{projectId}/report/generate
//   { "brief": "...", "from_event_id": "...", "to_event_id": "..." } -> { "report": "<report.md>" }
// Writes a report from the States in the range, both ends included, and saves
// it as the project's report: the old report and its slides are deleted.
// The brief is optional. Nothing is saved if generation fails.
export async function POST(request: Request, { params }: Params) {
  const { projectId } = await params;
  if (!PROJECT_ID.test(projectId)) {
    return Response.json({ error: "project_not_found" }, { status: 404 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "invalid_json" }, { status: 400 });
  }
  if (!isRecord(body)) return Response.json({ error: "invalid_request" }, { status: 400 });
  const { brief = "", from_event_id: from, to_event_id: to } = body;
  if (
    typeof brief !== "string" || brief.length > MAX_BRIEF_CHARACTERS ||
    typeof from !== "string" || !EVENT_ID.test(from) ||
    typeof to !== "string" || !EVENT_ID.test(to)
  ) {
    return Response.json({ error: "invalid_request" }, { status: 400 });
  }

  const range = await readStateRange(projectId, from, to);
  if (range.status !== "ok") {
    const status = RANGE_ERRORS[range.status];
    const error = range.status === "file_missing" ? "content_not_found" : range.status;
    return Response.json({ error }, { status });
  }

  let report: string;
  try {
    report = await getAIClient().generateText({
      system: systemPrompt,
      messages: [
        {
          role: "user",
          content: JSON.stringify({ states: range.states, userPrompt: brief.trim() || defaultBrief }),
        },
      ],
      signal: request.signal,
    });
  } catch (error) {
    const code = getAIErrorCode(error);
    if (!code) throw error;
    console.error(`[ai:${code}]`, error);
    return Response.json({ error: code }, { status: code === "rate_limited" ? 429 : 500 });
  }

  const saved = await saveReport(projectId, report, { from_event_id: from, to_event_id: to });
  if (saved.status === "project_not_found") {
    return Response.json({ error: "project_not_found" }, { status: 404 });
  }
  return Response.json({ report });
}
