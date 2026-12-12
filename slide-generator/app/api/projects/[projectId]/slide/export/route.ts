import type { NextRequest } from "next/server";
import { deckResponse, FORMAT_NAMES, isFormat } from "@/lib/deck/files";
import { PROJECT_ID } from "@/lib/project-state";
import { readSlide } from "@/lib/store/report";

type Params = { params: Promise<{ projectId: string }> };

// GET /api/projects/{projectId}/slide/export?format=pptx|zip
// Draws the project's saved slide.json as a download. 404 slide_not_found
// means the project has no slides yet. The web slides are at /slides/{id}.
export async function GET(request: NextRequest, { params }: Params) {
  const { projectId } = await params;
  const format = request.nextUrl.searchParams.get("format");

  if (!isFormat(format)) {
    return Response.json({ error: "unsupported_format", formats: FORMAT_NAMES }, { status: 400 });
  }
  if (!PROJECT_ID.test(projectId)) {
    return Response.json({ error: "project_not_found" }, { status: 404 });
  }

  const saved = await readSlide(projectId);
  if (saved.status === "invalid_slides") {
    return Response.json({ error: saved.status, message: saved.message }, { status: 422 });
  }
  if (saved.status !== "ok") {
    return Response.json({ error: saved.status }, { status: 404 });
  }
  return deckResponse(saved.deck, format, saved.deck.title);
}
