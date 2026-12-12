import { isRecord } from "@/lib/json-utils";
import { PROJECT_ID } from "@/lib/project-state";
import { MAX_REPORT_CHARACTERS, readReport, saveReport } from "@/lib/store/report";

type Params = { params: Promise<{ projectId: string }> };

const notFound = () => Response.json({ error: "project_not_found" }, { status: 404 });

// GET /api/projects/{projectId}/report -> { "report": "<report.md>" }
export async function GET(_request: Request, { params }: Params) {
  const { projectId } = await params;
  if (!PROJECT_ID.test(projectId)) return notFound();

  const result = await readReport(projectId);
  if (result.status === "project_not_found") return notFound();
  if (result.status === "report_not_found") {
    return Response.json({ error: "report_not_found" }, { status: 404 });
  }
  if (result.status === "file_missing") {
    return Response.json({ error: "content_not_found" }, { status: 500 });
  }
  return Response.json({ report: result.report });
}

// PUT /api/projects/{projectId}/report  { "report": "<report.md>" } -> 204
// Saves the report, replacing the old one, and deletes its slides. The
// frontend calls it only when the text changed.
export async function PUT(request: Request, { params }: Params) {
  const { projectId } = await params;
  if (!PROJECT_ID.test(projectId)) return notFound();

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "invalid_json" }, { status: 400 });
  }
  const report = isRecord(body) ? body.report : undefined;
  if (typeof report !== "string" || !report.trim()) {
    return Response.json({ error: "invalid_report", details: ["report must be non-empty text"] }, { status: 400 });
  }
  if (report.length > MAX_REPORT_CHARACTERS) {
    return Response.json({ error: "request_too_large" }, { status: 413 });
  }

  const result = await saveReport(projectId, report);
  if (result.status === "project_not_found") return notFound();
  return new Response(null, { status: 204 });
}
