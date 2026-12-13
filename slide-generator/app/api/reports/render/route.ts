import type { NextRequest } from "next/server";
import { deckToPptx } from "@/lib/deck/pptx";
import { deckProblems, type Deck } from "@/lib/deck/schema";
import { PROJECT_ID } from "@/lib/project-state";
import { REPORT_ID } from "@/lib/report";
import { readSavedSlide } from "@/lib/store/reports";

const PPTX_TYPE = "application/vnd.openxmlformats-officedocument.presentationml.presentation";

// The download is named after the report. filename is an ASCII fallback, and
// filename* carries the real name, which may contain Chinese characters.
function contentDisposition(name: string): string {
  const safe = name.replace(/[\u0000-\u001f\u007f/\\:*?"<>|]+/g, " ").trim() || "report";
  const encoded = encodeURIComponent(`${safe}.pptx`).replace(/['()*]/g, c => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return `attachment; filename="report.pptx"; filename*=UTF-8''${encoded}`;
}

// GET /api/reports/render?projectId=...&reportId=...&format=pptx
// Renders a saved report's slide.json from Vercel Blob. Only pptx for now.
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const projectId = params.get("projectId") ?? "";
  const reportId = params.get("reportId") ?? "";

  if (params.get("format") !== "pptx") {
    return Response.json({ error: "unsupported_format", formats: ["pptx"] }, { status: 400 });
  }
  if (!PROJECT_ID.test(projectId) || !REPORT_ID.test(reportId)) {
    return Response.json({ error: "report_not_found" }, { status: 404 });
  }

  const saved = await readSavedSlide(projectId, reportId);
  if (saved.status === "not_found") {
    return Response.json({ error: "report_not_found" }, { status: 404 });
  }
  if (saved.status === "file_missing") {
    return Response.json({ error: "content_not_found" }, { status: 500 });
  }
  const [problem] = deckProblems(saved.slide);
  if (problem) {
    return Response.json({ error: "invalid_slides", message: problem }, { status: 422 });
  }

  const file = await deckToPptx(saved.slide as Deck);
  return new Response(new Uint8Array(file), {
    headers: {
      "Content-Type": PPTX_TYPE,
      "Content-Disposition": contentDisposition(saved.name),
      "Cache-Control": "no-store",
    },
  });
}
