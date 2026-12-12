// End-to-end test of the Slide Generator API: submits Project State snapshots,
// reads them back, then saves and replaces the project's report, and exports
// its slides. Nothing here calls the AI model: the slides are written
// to Firestore and Vercel Blob directly, the way POST .../slide/generate saves them.
//
// Run from slide-generator/ while `npm run dev` is running:
//   npm run test:api
// To test the deployed site instead (needs the production INGEST_TOKEN in .env.local):
//   BASE_URL=https://slide-generator-delta.vercel.app npm run test:api
//
// Each run uses a new project, api-test-<time>, and deletes it from Firestore and Vercel Blob at the end.
// The snapshots are the examples in schemas/examples, moved to that project.

import { readFileSync } from "node:fs";
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { cert, initializeApp } from "firebase-admin/app";
import { getFirestore, Timestamp } from "firebase-admin/firestore";
import { del, list, put } from "@vercel/blob";
import JSZip from "jszip";

const BASE_URL = (process.env.BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");
const PROJECT = `api-test-${Date.now()}`;
const PROJECT_URL = `${BASE_URL}/api/projects/${PROJECT}`;
const AUTH = { authorization: `Bearer ${process.env.INGEST_TOKEN}` };

// An example snapshot (gh-run-1001, gh-run-1002 or gh-run-1003) with this run's project_id.
// gh-run-1001 is the first snapshot; each later one is built on the one before it.
function example(eventId: string) {
  const file = new URL(`../schemas/examples/${eventId}.json`, import.meta.url);
  return { ...JSON.parse(readFileSync(file, "utf8")), project_id: PROJECT };
}

// The API's JSON responses are checked field by field by the assertions, so
// their bodies are left untyped here.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

async function call(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<{ status: number; body: Json }> {
  const response = await fetch(`${PROJECT_URL}${path}`, {
    method,
    headers: { "content-type": "application/json", ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let json: Json;
  try {
    json = JSON.parse(text);
  } catch {
    json = text;
  }
  return { status: response.status, body: json };
}

const firestore = process.env.FIREBASE_PRIVATE_KEY
  ? getFirestore(initializeApp({
    credential: cert({
      projectId: process.env.FIREBASE_PROJECT_ID,
      clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
      privateKey: process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, "\n"),
    }),
  }))
  : null;

after(async () => {
  if (process.env.BLOB_READ_WRITE_TOKEN) {
    for (const prefix of [`states/${PROJECT}/`, `reports/${PROJECT}/`]) {
      const { blobs } = await list({ prefix });
      if (blobs.length) await del(blobs.map((blob) => blob.url));
    }
  } else {
    console.log(`No Blob token found; delete states/${PROJECT}/ and reports/${PROJECT}/ in Vercel Blob by hand.`);
  }

  if (!firestore) {
    console.log(`No Firebase values found; delete projects/${PROJECT} by hand.`);
    return;
  }
  await firestore.recursiveDelete(firestore.doc(`projects/${PROJECT}`));
});

// Project State

test("the server can reach Firestore", async () => {
  const response = await fetch(`${BASE_URL}/api/health`);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true, firestore: true });
});

test("a snapshot without the token is rejected with 401", async () => {
  const { status } = await call("POST", "/states", example("gh-run-1001"));
  assert.equal(status, 401);
});

test("the first snapshot is stored with 201", async () => {
  const { status, body } = await call("POST", "/states", example("gh-run-1001"), AUTH);
  assert.equal(status, 201);
  assert.equal(body.state_id, "gh-run-1001");
});

test("a repeated event_id returns 200 and is not stored twice", async () => {
  const { status, body } = await call("POST", "/states", example("gh-run-1001"), AUTH);
  assert.equal(status, 200);
  assert.equal(body.duplicate, true);
});

test("a snapshot built on an old base is rejected with 409", async () => {
  // gh-run-1003 is built on gh-run-1002, but the current state is still gh-run-1001.
  const { status, body } = await call("POST", "/states", example("gh-run-1003"), AUTH);
  assert.equal(status, 409);
  assert.equal(body.current_state_id, "gh-run-1001");
});

test("a snapshot that breaks the schema is rejected with 400", async () => {
  const bad = { ...example("gh-run-1002"), content: "" };
  const { status, body } = await call("POST", "/states", bad, AUTH);
  assert.equal(status, 400);
  assert.equal(body.error, "invalid_project_state");
  assert.ok(body.details.length > 0);
});

test("a project_id that differs from the URL is rejected with 400", async () => {
  const bad = { ...example("gh-run-1002"), project_id: "another-project" };
  const { status } = await call("POST", "/states", bad, AUTH);
  assert.equal(status, 400);
});

test("later snapshots are stored in order", async () => {
  assert.equal((await call("POST", "/states", example("gh-run-1002"), AUTH)).status, 201);
  assert.equal((await call("POST", "/states", example("gh-run-1003"), AUTH)).status, 201);
});

test("the list returns every snapshot's PR, oldest first", async () => {
  const { status, body } = await call("GET", "/states");
  assert.equal(status, 200);
  assert.deepEqual(
    body.snapshots.map((s: { event_id: string }) => s.event_id),
    ["gh-run-1001", "gh-run-1002", "gh-run-1003"],
  );
  assert.deepEqual(body.snapshots[0].pull_request, example("gh-run-1001").pull_request);
});

test("the list can be limited to a period", async () => {
  // Only gh-run-1002 (updated_at 2026-11-15) falls between the other two examples.
  const period = new URLSearchParams({
    from: "2026-11-14T00:00:00+08:00",
    to: "2026-11-16T00:00:00+08:00",
  });
  const { status, body } = await call("GET", `/states?${period}`);
  assert.equal(status, 200);
  assert.deepEqual(body.snapshots.map((s: { event_id: string }) => s.event_id), ["gh-run-1002"]);
});

test("the current state is the latest snapshot, with its Markdown", async () => {
  const { status, body } = await call("GET", "/state");
  assert.equal(status, 200);
  assert.equal(body.event_id, "gh-run-1003");
  assert.equal(body.updated_at, example("gh-run-1003").updated_at);
  assert.equal(body.content, example("gh-run-1003").content);
});

test("one snapshot can be read by its event_id", async () => {
  const { status, body } = await call("GET", "/states/gh-run-1001");
  assert.equal(status, 200);
  assert.equal(body.base_state_id, null);
});

// Report and slides: one report.md per project, and one slide.json made from it.

const slide = JSON.parse(readFileSync(new URL("../schemas/examples/slide.json", import.meta.url), "utf8"));
const PPTX_TYPE = "application/vnd.openxmlformats-officedocument.presentationml.presentation";
const exportUrl = (format: string) => `${PROJECT_URL}/slide/export?format=${format}`;
const SLIDES_URL = `${BASE_URL}/slides/${PROJECT}`;
const reportFiles = async () => (await list({ prefix: `reports/${PROJECT}/` })).blobs.map((blob) => blob.pathname).sort();

// Saves slide.json for the current report as POST .../slide/generate does.
async function seedSlide() {
  assert.ok(firestore, "needs Firebase values");
  const data = (await firestore.doc(`projects/${PROJECT}`).get()).data();
  assert.ok(data?.report, "the project has no saved report");
  const { report } = data;
  await put(`reports/${PROJECT}/${report.revision}/slide.json`, JSON.stringify(slide), {
    access: "private", addRandomSuffix: false, allowOverwrite: true, contentType: "application/json",
  });
  await firestore.doc(`projects/${PROJECT}`).update({ "report.slide": { updated_at: Timestamp.now() } });
  return report.revision;
}

const canSeed = !!firestore && !!process.env.BLOB_READ_WRITE_TOKEN;

test("a project without a report returns 404, and so does an unknown project", async () => {
  const { status, body } = await call("GET", "/report");
  assert.equal(status, 404);
  assert.equal(body.error, "report_not_found");
  const unknown = await fetch(`${BASE_URL}/api/projects/no-such-project-${Date.now()}/report`);
  assert.equal(unknown.status, 404);
  assert.equal((await unknown.json()).error, "project_not_found");
});

test("slides need a saved report, and export needs saved slides", async () => {
  const generate = await call("POST", "/slide/generate");
  assert.equal(generate.status, 404);
  assert.equal(generate.body.error, "report_not_found");

  const exported = await fetch(exportUrl("pptx"));
  assert.equal(exported.status, 404);
  assert.equal((await exported.json()).error, "slide_not_found");

  const slides = await fetch(SLIDES_URL);
  assert.equal(slides.status, 404);
  assert.equal(slides.headers.get("content-type"), "text/plain; charset=utf-8");

  const unsupported = await fetch(exportUrl("web"));
  assert.equal(unsupported.status, 400);
  assert.deepEqual(await unsupported.json(), { error: "unsupported_format", formats: ["pptx", "zip"] });
});

test("report generation checks the brief and the range before calling the model", async () => {
  const range = { from_event_id: "gh-run-1001", to_event_id: "gh-run-1003" };
  for (const bad of [{ ...range, brief: "x".repeat(4001) }, { brief: "" }, { ...range, to_event_id: 3 }]) {
    const { status, body } = await call("POST", "/report/generate", bad);
    assert.equal(status, 400);
    assert.equal(body.error, "invalid_request");
  }

  const missing = await call("POST", "/report/generate", { ...range, to_event_id: "gh-run-9999" });
  assert.equal(missing.status, 404);
  assert.equal(missing.body.error, "state_not_found");

  const reversed = await call("POST", "/report/generate", { from_event_id: "gh-run-1003", to_event_id: "gh-run-1001" });
  assert.equal(reversed.status, 400);
  assert.equal(reversed.body.error, "invalid_range");
});

test("an empty report is rejected with 400", async () => {
  for (const bad of [{}, { report: "" }, { report: "   " }, { report: 1 }]) {
    const { status, body } = await call("PUT", "/report", bad);
    assert.equal(status, 400);
    assert.equal(body.error, "invalid_report");
  }
});

test("a saved report is returned by GET", async () => {
  assert.equal((await call("PUT", "/report", { report: "# Week 12" })).status, 204);
  const { status, body } = await call("GET", "/report");
  assert.equal(status, 200);
  assert.deepEqual(body, { report: "# Week 12" });
});

test("saved slides export as PPTX, ZIP and web slides", { skip: !canSeed && "needs Firebase and Blob values" }, async () => {
  await seedSlide();

  const pptx = await fetch(exportUrl("pptx"));
  assert.equal(pptx.status, 200);
  assert.equal(pptx.headers.get("content-type"), PPTX_TYPE);
  assert.match(pptx.headers.get("content-disposition") ?? "", /^attachment;/);
  const pptxZip = await JSZip.loadAsync(await pptx.arrayBuffer());
  assert.equal(pptxZip.file(/^ppt\/slides\/slide\d+\.xml$/).length, slide.slides.length);

  const zip = await fetch(exportUrl("zip"));
  assert.equal(zip.headers.get("content-type"), "application/zip");
  const folder = await JSZip.loadAsync(await zip.arrayBuffer());
  const index = folder.file("presentation/index.html");
  assert.ok(index, "the ZIP has no index.html");
  const html = await index.async("string");
  assert.equal((html.match(/<svg data-marpit-svg/g) ?? []).length, slide.slides.length);
  assert.ok(folder.file(/^presentation\/fonts\/.+\.woff2$/).length > 0);

  const web = await fetch(SLIDES_URL);
  assert.equal(web.headers.get("content-type"), "text/html; charset=utf-8");
  assert.equal(web.headers.get("content-disposition"), null);
  const page = await web.text();
  assert.equal((page.match(/<svg data-marpit-svg/g) ?? []).length, slide.slides.length);
  // The page loads its fonts from public/fonts, relative to its own URL.
  const font = page.match(/url\((\.\.\/[^)]+\.woff2)\)/)?.[1];
  assert.ok(font, "the page names no font file");
  assert.equal((await fetch(new URL(font, SLIDES_URL))).status, 200);
});

test("saving the report deletes its slides, even when the text is the same", { skip: !canSeed && "needs Firebase and Blob values" }, async () => {
  assert.equal((await call("PUT", "/report", { report: "# Week 12" })).status, 204);
  assert.equal((await fetch(SLIDES_URL)).status, 404);
  const sameFolder = await reportFiles();
  assert.equal(sameFolder.length, 1);
  assert.match(sameFolder[0], new RegExp(`^reports/${PROJECT}/[0-9a-f-]{36}/report\\.md$`));

  await seedSlide();
  assert.equal((await call("PUT", "/report", { report: "# Week 12, revised" })).status, 204);
  assert.deepEqual((await call("GET", "/report")).body, { report: "# Week 12, revised" });
  assert.equal((await fetch(SLIDES_URL)).status, 404);

  // Only the new report.md is left in Blob.
  const files = await reportFiles();
  assert.equal(files.length, 1);
  assert.notEqual(files[0], sameFolder[0]);
  assert.match(files[0], new RegExp(`^reports/${PROJECT}/[0-9a-f-]{36}/report\\.md$`));
});
