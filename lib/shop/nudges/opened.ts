// Remembers that a customer opened a message, on their own document so that it goes when the account goes. Server only.
import "server-only";
import { FieldValue, type Firestore } from "firebase-admin/firestore";

export async function noteOpened(store: Firestore, uid: string, productId: string | null, now: number): Promise<void> {
  await store
    .collection("users")
    .doc(uid)
    .set({ nudgeOpened: { at: now, times: FieldValue.increment(1), ...(productId ? { productId } : {}) } }, { merge: true });
}
