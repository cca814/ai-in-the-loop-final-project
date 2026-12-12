import "server-only";
import type { DocumentData } from "firebase-admin/firestore";
import { readBlob } from "@/lib/content-store";
import { db } from "@/lib/firebase-admin";
import { jsonByteLength, MAX_REPORT_INPUT_BYTES } from "@/lib/json-utils";
import { HISTORY_LIMIT } from "@/lib/state-rules";

const READ_CONCURRENCY = 5;

export type StateRange =
  | { status: "project_not_found" | "state_not_found" | "invalid_range" | "too_many_states" | "request_too_large" | "file_missing" }
  | { status: "ok"; states: Record<string, unknown>[] };

// A stored state as GET /api/projects/{id}/states/{eventId} returns it:
// internal fields removed and content read from its Blob file.
async function readState(data: DocumentData): Promise<Record<string, unknown> | null> {
  const contentPath = data.content_path;
  delete data.content_path;
  delete data.updated_at_ts;
  delete data.received_at;
  const content = typeof contentPath === "string" ? await readBlob(contentPath) : null;
  return content === null ? null : { ...data, content };
}

// The States from one snapshot to another, both included, oldest first, in
// the timeline order of GET /api/projects/{id}/states. At most HISTORY_LIMIT
// States and MAX_REPORT_INPUT_BYTES of JSON, the limits the report editor had.
export async function readStateRange(projectId: string, fromEventId: string, toEventId: string): Promise<StateRange> {
  const projectRef = db.collection("projects").doc(projectId);
  if (!(await projectRef.get()).exists) return { status: "project_not_found" };

  const states = projectRef.collection("states");
  const [from, to] = await Promise.all([states.doc(fromEventId).get(), states.doc(toEventId).get()]);
  if (!from.exists || !to.exists) return { status: "state_not_found" };
  const fromTime = from.get("updated_at_ts");
  const toTime = to.get("updated_at_ts");
  if (fromTime.toMillis() > toTime.toMillis()) return { status: "invalid_range" };

  const snapshot = await states
    .where("updated_at_ts", ">=", fromTime)
    .where("updated_at_ts", "<=", toTime)
    .orderBy("updated_at_ts", "asc")
    .limit(HISTORY_LIMIT + 1)
    .get();
  if (snapshot.docs.length > HISTORY_LIMIT) return { status: "too_many_states" };

  const result: Record<string, unknown>[] = [];
  let bytes = 0;
  for (let index = 0; index < snapshot.docs.length; index += READ_CONCURRENCY) {
    const batch = await Promise.all(snapshot.docs.slice(index, index + READ_CONCURRENCY).map(doc => readState(doc.data())));
    for (const state of batch) {
      if (!state) return { status: "file_missing" };
      bytes += jsonByteLength(state);
      if (bytes > MAX_REPORT_INPUT_BYTES) return { status: "request_too_large" };
      result.push(state);
    }
  }
  return { status: "ok", states: result };
}
