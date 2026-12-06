import "server-only";
import { readBlob } from "@/lib/content-store";
import { db } from "@/lib/firebase-admin";

export type SavedSlide =
  | { status: "not_found" }
  | { status: "file_missing" }
  | { status: "ok"; name: string; slide: unknown };

// Reads a saved report's slide.json from Vercel Blob, using the path that
// Firestore keeps in slide_path. The slide is returned unchecked: reports saved
// before slide.json was checked on save may not follow the schema, so the
// caller checks it before using it.
export async function readSavedSlide(projectId: string, reportId: string): Promise<SavedSlide> {
  const record = (await db.collection("projects").doc(projectId).collection("reports").doc(reportId).get()).data();
  if (!record) return { status: "not_found" };

  const text = await readBlob(record.slide_path);
  if (text === null) return { status: "file_missing" };

  return { status: "ok", name: record.name, slide: JSON.parse(text) };
}
