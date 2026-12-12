import { getAIErrorCode } from "@/lib/ai/errors";
import getAIClient from "@/lib/ai/index.ts";
import { PROJECT_ID } from "@/lib/project-state";
import { DeckGenerationError, generateDeck } from "@/lib/slides/generate.ts";
import { readReport, saveSlide } from "@/lib/store/report";

// Two model calls with up to two retries each can take a while.
export const maxDuration = 300;

type Params = { params: Promise<{ projectId: string }> };

// POST /api/projects/{projectId}/slide/generate -> 204
// Makes slides from the project's saved report and saves them as its
// slide.json, replacing any slides it had. Open them with GET .../slide/export.
export async function POST(request: Request, { params }: Params) {
  const { projectId } = await params;
  if (!PROJECT_ID.test(projectId)) {
    return Response.json({ error: "project_not_found" }, { status: 404 });
  }

  const saved = await readReport(projectId);
  if (saved.status === "project_not_found" || saved.status === "report_not_found") {
    return Response.json({ error: saved.status }, { status: 404 });
  }
  if (saved.status === "file_missing") {
    return Response.json({ error: "content_not_found" }, { status: 500 });
  }

  let slide;
  try {
    slide = await generateDeck(saved.report, getAIClient(), request.signal);
  } catch (error) {
    if (error instanceof DeckGenerationError) {
      console.error("[slides:invalid_model_output]", error.issues);
      return Response.json({ error: "invalid_model_output", details: error.issues }, { status: 502 });
    }
    const code = getAIErrorCode(error);
    if (!code) throw error;
    console.error(`[ai:${code}]`, error);
    return Response.json({ error: code }, { status: code === "rate_limited" ? 429 : 500 });
  }

  const result = await saveSlide(projectId, saved.revision, slide);
  if (result.status === "report_changed") {
    return Response.json({ error: "report_changed" }, { status: 409 });
  }
  return new Response(null, { status: 204 });
}
