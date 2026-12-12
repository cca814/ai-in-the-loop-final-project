import "server-only";
import { del, get, put } from "@vercel/blob";
import type { DocumentData } from "firebase-admin/firestore";

// Markdown and JSON files are stored as private files in Vercel Blob.
// Firestore keeps only their paths.
export const MARKDOWN = "text/markdown; charset=utf-8";
export const JSON_TYPE = "application/json; charset=utf-8";

export function stateContentPath(projectId: string, eventId: string): string {
  return `states/${projectId}/${eventId}.md`;
}

// A project's report and its slides live in a folder named after the save's
// revision, a new id on every save, so a late write or delete for an old save
// never touches the current files.
export function reportFilePaths(projectId: string, revision: string) {
  const folder = `reports/${projectId}/${revision}`;
  return { report: `${folder}/report.md`, slide: `${folder}/slide.json` };
}

// Writes a file, replacing any file already at that path.
export async function writeBlob(pathname: string, body: string, contentType: string): Promise<void> {
  await put(pathname, body, {
    access: "private",
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType,
  });
}

// Returns the file's text, or null if there is no file at that path.
export async function readBlob(pathname: string): Promise<string | null> {
  const result = await get(pathname, { access: "private", useCache: false });
  if (!result || result.statusCode !== 200) return null;
  return new Response(result.stream).text();
}

// Deletes files; a path with no file is skipped.
export async function deleteBlobs(pathnames: string[]): Promise<void> {
  if (pathnames.length) await del(pathnames);
}

// A stored state as the API returns it: internal fields removed and content read back
// from the Blob file at content_path.
export async function stateResponse(data: DocumentData): Promise<Response> {
  const contentPath: string | undefined = data.content_path;
  delete data.updated_at_ts;
  delete data.received_at;
  delete data.content_path;

  const content = contentPath ? await readBlob(contentPath) : null;
  if (content === null) {
    return Response.json({ error: "content_not_found" }, { status: 500 });
  }
  data.content = content;
  return Response.json(data);
}
