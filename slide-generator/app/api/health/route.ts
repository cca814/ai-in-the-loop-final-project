import { connection } from "next/server";

// Writes and reads _health/ping. On failure it answers 503 with an error code
// instead of an empty 500, and logs the reason. Firebase is imported here, not
// at the top, because a missing or malformed credential throws while the
// module loads, before GET could catch it.
export async function GET() {
  await connection();
  try {
    const { db } = await import("@/lib/firebase-admin");
    const ref = db.collection("_health").doc("ping");
    await ref.set({ checked_at: new Date() });
    const snapshot = await ref.get();
    return Response.json({ ok: true, firestore: snapshot.exists });
  } catch (error) {
    console.error("[health:firestore_unavailable]", error);
    return Response.json({ ok: false, firestore: false, error: "firestore_unavailable" }, { status: 503 });
  }
}
