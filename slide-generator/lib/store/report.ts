import "server-only";
import { randomUUID } from "node:crypto";
import { Timestamp } from "firebase-admin/firestore";
import { deleteBlobs, JSON_TYPE, MARKDOWN, readBlob, reportFilePaths, writeBlob } from "@/lib/content-store";
import { deckProblems, type Deck } from "@/lib/deck/schema";
import { db } from "@/lib/firebase-admin";

// Each project keeps at most one report.md and one slide.json, made from that
// report. Both are files in Vercel Blob (see reportFilePaths); the project's
// Firestore document points at them in its `report` field:
//
//   report: {
//     revision: string,      // made new on every save, and the name of its folder
//     updated_at: Timestamp,
//     range: { from_event_id, to_event_id } | null,  // the States it was written from
//     slide: { updated_at: Timestamp } | null,
//   }
//
// The field changes only in transactions, so a slide.json is recorded only
// while the report it was made from is still the current one.

export const MAX_REPORT_CHARACTERS = 200_000;

export type ReportRange = { from_event_id: string; to_event_id: string };
type SlideRecord = { updated_at: Timestamp };
type ReportRecord = { revision: string; updated_at: Timestamp; range: ReportRange | null; slide: SlideRecord | null };

const projectRef = (projectId: string) => db.collection("projects").doc(projectId);

async function readRecord(projectId: string): Promise<ReportRecord | null | "project_not_found"> {
  const snap = await projectRef(projectId).get();
  if (!snap.exists) return "project_not_found";
  return snap.get("report") ?? null;
}

export type ReportRead =
  | { status: "project_not_found" }
  | { status: "report_not_found" }
  | { status: "file_missing" }
  | { status: "ok"; report: string; revision: string };

// Reads the project's saved report.md.
export async function readReport(projectId: string): Promise<ReportRead> {
  const record = await readRecord(projectId);
  if (record === "project_not_found") return { status: "project_not_found" };
  if (!record) return { status: "report_not_found" };
  const report = await readBlob(reportFilePaths(projectId, record.revision).report);
  if (report === null) return { status: "file_missing" };
  return { status: "ok", report, revision: record.revision };
}

export type SlideRead =
  | { status: "project_not_found" }
  | { status: "slide_not_found" }
  // One saved before a schema change.
  | { status: "invalid_slides"; message: string }
  | { status: "ok"; deck: Deck };

// Reads the project's saved slide.json. A recorded slide.json whose file is
// gone counts as no slides.
export async function readSlide(projectId: string): Promise<SlideRead> {
  const record = await readRecord(projectId);
  if (record === "project_not_found") return { status: "project_not_found" };
  if (!record?.slide) return { status: "slide_not_found" };
  const text = await readBlob(reportFilePaths(projectId, record.revision).slide);
  if (text === null) return { status: "slide_not_found" };
  const slide: unknown = JSON.parse(text);
  const [problem] = deckProblems(slide);
  if (problem) return { status: "invalid_slides", message: problem };
  return { status: "ok", deck: slide as Deck };
}

// Saves report.md as the project's report, replacing the old report, and
// deletes the old slides. `range` records the States a generated report was
// written from; leave it out to keep the saved one (an edit of the same report).
export async function saveReport(
  projectId: string,
  report: string,
  range?: ReportRange,
): Promise<{ status: "project_not_found" | "ok" }> {
  const ref = projectRef(projectId);
  if (!(await ref.get()).exists) return { status: "project_not_found" };

  const revision = randomUUID();
  const paths = reportFilePaths(projectId, revision);
  // Save the file before the record, so a recorded report always has its file.
  await writeBlob(paths.report, report, MARKDOWN);

  const result = await db.runTransaction(async tx => {
    const snap = await tx.get(ref);
    if (!snap.exists) return { status: "project_not_found" as const };
    const previous: ReportRecord | null = snap.get("report") ?? null;
    const record: ReportRecord = {
      revision,
      updated_at: Timestamp.now(),
      range: range ?? previous?.range ?? null,
      slide: null,
    };
    tx.update(ref, { report: record });
    return { status: "ok" as const, previous };
  });
  if (result.status !== "ok") return result;

  // Every save has its own folder, so the old one is no longer used.
  const { previous } = result;
  if (previous) {
    const old = reportFilePaths(projectId, previous.revision);
    await deleteBlobs([old.report, old.slide]);
  }
  return { status: "ok" };
}

// Saves slide.json for the report saved as `revision`. If that report is no
// longer the current one (it was saved again while the slides were being
// made), nothing is saved.
export async function saveSlide(
  projectId: string,
  revision: string,
  slide: unknown,
): Promise<{ status: "report_changed" | "ok" }> {
  const ref = projectRef(projectId);
  const path = reportFilePaths(projectId, revision).slide;
  await writeBlob(path, JSON.stringify(slide), JSON_TYPE);

  const saved = await db.runTransaction(async tx => {
    const record: ReportRecord | undefined = (await tx.get(ref)).get("report");
    if (record?.revision !== revision) return false;
    tx.update(ref, { "report.slide": { updated_at: Timestamp.now() } satisfies SlideRecord });
    return true;
  });
  if (!saved) {
    // The folder belongs to a report that is gone, so nothing else uses it.
    await deleteBlobs([path]);
    return { status: "report_changed" };
  }
  return { status: "ok" };
}
