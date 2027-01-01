// One phone, one account per app. A push token stays the same when another person signs in on the same phone, so when an
// account registers it, the copy under the account that had it before is removed. Otherwise the phone would keep showing the
// previous customer's, store's or rider's notifications. pushTokenOwners/{sha256(token)} holds only the path of the one
// current copy, never the token. Server only.
import "server-only";
import type { DocumentReference, Firestore } from "firebase-admin/firestore";

const OWNERS = "pushTokenOwners";

/** Call after the token is saved at `ref`. Never throws: the registration stands even when this fails. */
export async function claimPushToken(store: Firestore, tokenId: string, ref: DocumentReference): Promise<void> {
  try {
    const owner = store.collection(OWNERS).doc(tokenId);
    await store.runTransaction(async (tx) => {
      const before = (await tx.get(owner)).get("path");
      if (before === ref.path) return;
      if (typeof before === "string" && /\/pushTokens\/[^/]+$/.test(before)) tx.delete(store.doc(before));
      tx.set(owner, { path: ref.path, at: Date.now() });
    });
  } catch (err) {
    console.error("[push] token owner not updated", (err as { code?: unknown })?.code ?? "UNKNOWN");
  }
}
