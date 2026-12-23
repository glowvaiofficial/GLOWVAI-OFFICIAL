// Firestore side of the catalogue feed (see ./feed.ts). Admin SDK, server only.
//
// Reads, per rebuild:
//  - full: every published product, in chunks of CHUNK documents (documentId order). Roughly N reads; done once when the
//    instance starts and then every FULL_REFRESH_MS (6 h).
//  - delta: products whose `updatedAt` is after a time, any status (so an unpublished product is seen and dropped).
//    Single-field query on `updatedAt` (+ orderBy on the same field): served by the automatic single-field index, no
//    composite index is needed. Status is filtered in memory for exactly that reason.
//  - unlisted: products whose status is not a published one (single-field query on `status`); the time is filtered in memory.
import "server-only";
import { db } from "@/lib/shop/server";
import { toMillis, type FeedSource, type RawProduct } from "./feed";

const CHUNK = 1000;
const MAX_CHUNKS = 40; // a hard stop (40,000 documents) so a bug can never turn into an endless read loop

export const feedSource: FeedSource = {
  async full() {
    const out: RawProduct[] = [];
    let last: string | null = null;
    for (let i = 0; i < MAX_CHUNKS; i++) {
      let q = db().collection("products").where("status", "in", ["PUBLISHED", "PUBLISHED_V2"]).orderBy("__name__").limit(CHUNK);
      if (last) q = q.startAfter(last);
      const snap = await q.get();
      for (const d of snap.docs) out.push({ id: d.id, data: d.data() });
      if (snap.size < CHUNK) break;
      last = snap.docs[snap.docs.length - 1].id;
    }
    return out;
  },
  async delta(sinceMs: number) {
    // The admin panel writes updatedAt as an ISO string, which sorts like time.
    const since = new Date(sinceMs).toISOString();
    const out: RawProduct[] = [];
    let cursor = since;
    for (let i = 0; i < MAX_CHUNKS; i++) {
      const snap = await db().collection("products").where("updatedAt", ">", cursor).orderBy("updatedAt").limit(CHUNK).get();
      for (const d of snap.docs) out.push({ id: d.id, data: d.data() });
      if (snap.size < CHUNK) break;
      const next = snap.docs[snap.docs.length - 1].get("updatedAt");
      if (typeof next !== "string" || next <= cursor) break;
      cursor = next;
    }
    return out;
  },
  async unlisted(sinceMs: number) {
    const snap = await db().collection("products").where("status", "not-in", ["PUBLISHED", "PUBLISHED_V2"]).limit(CHUNK).get();
    return snap.docs.map((d) => ({ id: d.id, data: d.data() })).filter((p) => (toMillis(p.data.updatedAt) ?? 0) > sinceMs);
  },
};
