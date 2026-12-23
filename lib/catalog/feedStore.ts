// The one saved copy of the catalogue feed snapshot, shared by every server instance (see ./feed.ts). Admin SDK, server only.
// Kept in catalogFeedCache/part0, part1, ... : the snapshot text, compressed and cut into pieces below Firestore's 1 MiB
// document limit. All pieces are written in one batch and carry the same build id, so a half-old copy is never used.
// Only card fields of published products are in it. The Firestore rules do not open this collection to any client.
import "server-only";
import { db } from "@/lib/shop/server";
import { packParts, unpackParts, type StoredPart } from "./feedParts";
import type { SnapshotStore } from "./feed";

const col = () => db().collection("catalogFeedCache");

export const feedStore: SnapshotStore = {
  async load() {
    const first = (await col().doc("part0").get()).data() as StoredPart | undefined;
    if (!first) return null;
    const count = Math.min(10, Number(first.parts) || 0);
    const refs = Array.from({ length: Math.max(0, count - 1) }, (_, i) => col().doc(`part${i + 1}`));
    const rest = refs.length ? (await db().getAll(...refs)).map((s) => s.data() as StoredPart | undefined) : [];
    return unpackParts([first, ...rest]);
  },
  async save(text) {
    const parts = packParts(text);
    if (!parts) return;
    const batch = db().batch();
    parts.forEach((p, i) => batch.set(col().doc(`part${i}`), p));
    await batch.commit();
  },
};
