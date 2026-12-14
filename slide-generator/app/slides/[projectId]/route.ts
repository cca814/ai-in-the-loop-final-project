import { webPageResponse } from "@/lib/deck/files";
import { PROJECT_ID } from "@/lib/project-state";
import { readSlide } from "@/lib/store/report";

type Params = { params: Promise<{ projectId: string }> };

const text = (message: string, status: number) =>
  new Response(message, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });

// GET /slides/{projectId}
// The project's saved slides as a page to open in the browser.
export async function GET(_request: Request, { params }: Params) {
  const { projectId } = await params;
  const saved = PROJECT_ID.test(projectId) ? await readSlide(projectId) : { status: "project_not_found" as const };

  if (saved.status === "project_not_found") return text("Project not found.", 404);
  if (saved.status === "slide_not_found") return text("No slides yet. Generate them first.", 404);
  if (saved.status === "invalid_slides") return text("These slides are out of date. Generate them again.", 422);
  return webPageResponse(saved.deck);
}
