import { Timestamp } from "firebase-admin/firestore";
import { JSON_TYPE, MARKDOWN, readBlob, reportFilePaths, writeBlob } from "@/lib/content-store";
import { db } from "@/lib/firebase-admin";
import { PROJECT_ID } from "@/lib/project-state";
import { readReport, REPORT_ID } from "@/lib/report";

type Params = { params: Promise<{ projectId: string; reportId: string }> };

function reportRefFor(projectId: string, reportId: string) {
  return db.collection("projects").doc(projectId).collection("reports").doc(reportId);
}

export async function GET(_request: Request, { params }: Params) {
  const { projectId, reportId } = await params;
  if (!PROJECT_ID.test(projectId) || !REPORT_ID.test(reportId)) {
    return Response.json({ error: "report_not_found" }, { status: 404 });
  }

  const record = (await reportRefFor(projectId, reportId).get()).data();
  if (!record) {
    return Response.json({ error: "report_not_found" }, { status: 404 });
  }

  const [report, slide] = await Promise.all([
    readBlob(record.report_path),
    readBlob(record.slide_path),
  ]);
  if (report === null || slide === null) {
    return Response.json({ error: "content_not_found" }, { status: 500 });
  }

  return Response.json({
    id: reportId,
    name: record.name,
    report,
    slide: JSON.parse(slide),
    created_at: (record.created_at as Timestamp).toDate().toISOString(),
    updated_at: (record.updated_at as Timestamp).toDate().toISOString(),
  });
}

export async function PUT(request: Request, { params }: Params) {
  const { projectId, reportId } = await params;
  if (!PROJECT_ID.test(projectId) || !REPORT_ID.test(reportId)) {
    return Response.json({ error: "report_not_found" }, { status: 404 });
  }

  const parsed = await readReport(request);
  if (parsed.error) return parsed.error;
  const { name, report, slide } = parsed.value;

  const reportRef = reportRefFor(projectId, reportId);
  if (!(await reportRef.get()).exists) {
    return Response.json({ error: "report_not_found" }, { status: 404 });
  }

  // Only the latest files are kept: this replaces both at the same paths.
  const paths = reportFilePaths(projectId, reportId);
  await Promise.all([
    writeBlob(paths.report, report, MARKDOWN),
    writeBlob(paths.slide, JSON.stringify(slide), JSON_TYPE),
  ]);

  const now = Timestamp.now();
  await reportRef.update({ name, updated_at: now });

  return Response.json({ id: reportId, name, updated_at: now.toDate().toISOString() });
}
