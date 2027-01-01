// Erases a customer's personal data once staff complete a deletion request (PRD 11). Server only, Admin SDK. Called by the
// signed internal route /api/shop/internal/privacy/erase, never by a customer. Idempotent: every step looks the customer up
// again and finds nothing the second time. Refused while the customer has an order in progress.
import { balanceOf, moneyPath } from "../money";
import { eraseProgram } from "@/lib/refundProgram/store";
import { deleteFolder } from "@/lib/refundProgram/media";
import "server-only";
import type { Auth } from "firebase-admin/auth";
import { FieldValue, type DocumentReference, type Firestore, type Query, type QueryDocumentSnapshot } from "firebase-admin/firestore";
import {
  anonymiseClaim,
  anonymiseOrder,
  anonymiseQuestion,
  anonymiseReturn,
  anonymiseReview,
  anonymiseTicket,
  buildTombstone,
  erasedOwner,
  erasureTag,
  isOrderInProgress,
  type ErasureCounts,
  type FieldPatch,
} from "./erasureRules";

type Doc = Record<string, unknown>;

export type ErasureResult =
  | { ok: true; alreadyErased: boolean; tombstoneId: string; counts: ErasureCounts; authUserDeleted: boolean }
  | { ok: false; code: "NO_REQUEST" | "NOT_PROCESSING" | "ORDER_IN_PROGRESS"; message: string };

const PAGE = 300;

function toUpdate(p: FieldPatch): Doc {
  const out: Doc = { ...p.set };
  for (const f of p.remove) out[f] = FieldValue.delete();
  return out;
}

// Runs fn for every document of the query, page by page. Documents changed by fn must stop matching the query (or are
// skipped by the cursor when `once` is set), otherwise the loop would never end.
async function forEachDoc(q: Query, fn: (ref: DocumentReference, data: Doc) => Promise<unknown> | void, once = false): Promise<number> {
  let n = 0;
  let last: QueryDocumentSnapshot | undefined;
  for (;;) {
    let page = q.limit(PAGE);
    if (once && last) page = page.startAfter(last);
    const snap = await page.get();
    if (snap.empty) break;
    for (const d of snap.docs) {
      await fn(d.ref, d.data() as Doc);
      n++;
    }
    if (snap.size < PAGE) break;
    last = snap.docs[snap.docs.length - 1];
  }
  return n;
}

export async function eraseCustomer(store: Firestore, auth: Auth, input: { uid: string; requestId: string; actor: string; now: number }): Promise<ErasureResult> {
  const { uid, requestId, actor, now } = input;
  const tag = erasureTag(uid);
  const reqSnap = await store.collection("deletionRequests").doc(requestId).get();
  const req = reqSnap.data() ?? {};
  if (!reqSnap.exists || req.uid !== uid) return { ok: false, code: "NO_REQUEST", message: "No deletion request matches this customer." };
  const status = String(req.status ?? "");
  const tombRef = store.collection("privacyErasures").doc(tag);
  const existing = await tombRef.get();
  if (existing.exists && existing.data()?.authUserDeleted === true) {
    const d = existing.data() ?? {};
    return { ok: true, alreadyErased: true, tombstoneId: tag, counts: (d.counts ?? {}) as ErasureCounts, authUserDeleted: true };
  }
  if (status !== "PROCESSING" && status !== "COMPLETED") return { ok: false, code: "NOT_PROCESSING", message: "The deletion request must be in progress before data is erased." };

  // 1. Refuse while any order is still in progress: it needs the name and address to be delivered.
  const orders: { ref: DocumentReference; data: Doc }[] = [];
  await forEachDoc(store.collection("orders").where("userId", "==", uid), (ref, data) => void orders.push({ ref, data }), true);
  if (orders.length > 0) {
    const overlays = await store.getAll(...orders.map((o) => store.collection("admin_orders").doc(o.ref.id)));
    const open = orders.filter((o, i) => isOrderInProgress(o.data, overlays[i].data()));
    if (open.length > 0) {
      const ids = open.slice(0, 3).map((o) => o.ref.id).join(", ");
      return { ok: false, code: "ORDER_IN_PROGRESS", message: `This customer has ${open.length} order${open.length === 1 ? "" : "s"} in progress (${ids}). Wait until they are delivered or cancelled, then complete the request.` };
    }
  }

  const counts: ErasureCounts = {};
  // 2. Kept records, stripped of personal fields.
  for (const o of orders) {
    // The delivery chat can hold an address or a phone number typed by the customer.
    await store.recursiveDelete(o.ref.collection("chat"));
    await o.ref.update(toUpdate(anonymiseOrder(o.data, uid, now)));
  }
  counts.ordersAnonymised = orders.length;
  counts.returnsAnonymised = await forEachDoc(store.collection("returns").where("uid", "==", uid), (ref) => ref.update(anonymiseReturn(uid)));
  counts.claimsAnonymised = await forEachDoc(store.collection("beautyProtectionClaims").where("userId", "==", uid), (ref) => ref.update(anonymiseClaim(uid)));
  counts.ticketsAnonymised = await forEachDoc(store.collection("admin_tickets").where("customerId", "==", uid), (ref, data) => ref.update(toUpdate(anonymiseTicket(data, uid))));

  // 3. Public authorship: reviews and questions stay, the author goes. A review's id holds the uid, so it is copied to an
  // id built from the tag and the old one removed.
  counts.reviewsAnonymised = await forEachDoc(store.collection("reviews").where("createdBy", "==", uid), async (ref, data) => {
    const productId = typeof data.productId === "string" ? data.productId : ref.id.split("__")[0];
    const target = store.collection("reviews").doc(`${productId}__${erasedOwner(uid).slice(7)}`);
    await target.set({ ...data, ...anonymiseReview(uid) });
    await ref.delete();
  });
  counts.questionsAnonymised = await forEachDoc(store.collection("product_questions").where("createdBy", "==", uid), (ref) => ref.update(anonymiseQuestion(uid)));

  // 4. Records that are only the customer's own: deleted (scans take their photo fields with them).
  counts.scansDeleted = await forEachDoc(store.collection("scans").where("uid", "==", uid), (ref) => ref.delete());
  counts.scansDeleted += await forEachDoc(store.collection("scans").where("user_id", "==", uid), (ref) => ref.delete());
  counts.subscriptionsDeleted = await forEachDoc(store.collection("subscriptions").where("uid", "==", uid), (ref) => ref.delete());
  counts.referralCodesDeleted = await forEachDoc(store.collection("referralCodes").where("ownerUid", "==", uid), (ref) => ref.delete());

  // The Refund Program: videos and photos are deleted now, whatever stage it is in.
  counts.refundProgramsErased = await eraseProgram(store, { deleteFolder }, uid, erasedOwner(uid), now);

  // 5. Documents with subcollections: the profile (addresses, wishlist, activity, devices, notifications, push tokens,
  // payment-method references), the wallet and its ledger, the referral link, and the staff overlay.
  const userRef = store.collection("users").doc(uid);
  counts.userSubdocuments = 0;
  for (const c of await userRef.listCollections()) counts.userSubdocuments += (await c.count().get()).data().count;
  counts.profileDeleted = (await userRef.get()).exists ? 1 : 0;
  // The note of which account a phone belongs to (lib/shop/pushTokenOwner.ts) names the uid.
  await forEachDoc(userRef.collection("pushTokens"), (ref) => store.collection("pushTokenOwners").doc(ref.id).delete(), true);
  await store.recursiveDelete(userRef);
  const walletRef = store.collection("wallets").doc(uid);
  counts.walletEntriesDeleted = 0;
  for (const c of await walletRef.listCollections()) counts.walletEntriesDeleted += (await c.count().get()).data().count;
  await store.recursiveDelete(walletRef);
  // GlowVai Money: the amount left is kept as a number in the tombstone, so staff can settle it if the customer asks.
  const moneyRef = store.doc(moneyPath(uid));
  counts.moneyPaiseLeft = balanceOf((await moneyRef.get()).data());
  await store.recursiveDelete(moneyRef);
  for (const path of [`referrals/${uid}`, `admin_customers/${uid}`]) {
    const ref = store.doc(path);
    counts[`${path.split("/")[0]}Deleted`] = (await ref.get()).exists ? 1 : 0;
    await ref.delete();
  }

  // 6. The sign-in account.
  let authUserDeleted = false;
  try {
    await auth.deleteUser(uid);
    authUserDeleted = true;
  } catch (e) {
    if ((e as { code?: string }).code === "auth/user-not-found") authUserDeleted = true;
    else throw e;
  }

  // 7. The tombstone proves the erasure without holding the uid.
  await tombRef.set(buildTombstone({ uid, requestId, actor, now, counts, authUserDeleted }));
  return { ok: true, alreadyErased: false, tombstoneId: tag, counts, authUserDeleted };
}
