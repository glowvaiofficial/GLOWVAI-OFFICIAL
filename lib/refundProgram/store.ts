// The Refund Program in Firestore (Admin SDK only; the database rules give clients no access to these collections):
//   admin_config/refundProgram   the owner's settings
//   refund_counters/main         orders enrolled, and rupees approved per month
//   refund_enrolments/{orderId}  one per order
//   refund_media/{orderId}_{slot} one per file: where it is and what was found
//   refund_claims/{orderId}      one per enrolment; the payout details sit in refund_claims/{orderId}/private/payout
//   refund_audit_log             who did what, and when files were deleted
import "server-only";
import { FieldValue, type Firestore, type Transaction } from "firebase-admin/firestore";
import { claimNotification, releaseNotificationClaim } from "@/lib/shop/notifyStore";
import { notifyOnce } from "@/lib/shop/internalNotify";
import { notifyCustomer } from "@/lib/shop/notify";
import { indianNationalNumber } from "@/lib/shop/account/rules";
import { customerStatus, deliveredAtOf, isDelivered } from "@/lib/shop/orderState";
import {
  BLOCKED_TEXT, OPEN_STATUSES, advance, claimView, closePatch, enrolmentView, monthKey, nextLookAt, progressAt, readEnrolment, readSettings, refundableFor, termsOf, useKey, whyNot,
  type Blocked, type Enrolment, type JoinRequest, type ProgramNotice, type ProgramSettings, type SkinFacts,
} from "./rules";

type Doc = Record<string, unknown>;
export const ENROLMENTS = "refund_enrolments";
export const CLAIMS = "refund_claims";
export const MEDIA = "refund_media";
export const AUDIT = "refund_audit_log";
const COUNTERS = "refund_counters";

const settingsRef = (s: Firestore) => s.collection("admin_config").doc("refundProgram");
const counterRef = (s: Firestore) => s.collection(COUNTERS).doc("main");

let cache: { at: number; value: ProgramSettings } | null = null;
/** The settings, kept for 30 seconds. Unreadable settings mean the program is off: never an order that fails. */
export async function programSettings(store: Firestore, now = Date.now()): Promise<ProgramSettings> {
  if (cache && now >= cache.at && now - cache.at < 30_000) return cache.value;
  let value = readSettings(null);
  try {
    value = readSettings((await settingsRef(store).get()).data());
  } catch {
    // Off.
  }
  cache = { at: now, value };
  return value;
}
export const resetSettingsCache = (): void => void (cache = null);

export async function audit(store: Firestore, entry: { action: string; enrolmentId: string; actor: string; detail?: string; now: number }): Promise<void> {
  await store.collection(AUDIT).add({ action: entry.action, enrolmentId: entry.enrolmentId, actor: entry.actor, detail: entry.detail ?? "", at: entry.now });
}

// ---- Joining -------------------------------------------------------------------------------------------------------

interface Who { phone: string | null; deviceId: string | null }
const keysOf = (who: Who) => {
  const phone = who.phone ? indianNationalNumber(who.phone) : null;
  return { phoneKey: phone ? useKey("phone", phone) : null, deviceKey: who.deviceId ? useKey("device", who.deviceId) : null };
};

const ENDED = ["CANCELLED", "RETURNED_TO_STORE", "EXPIRED", "FAILED", "REFUNDED"];
const orderEnded = (order: Doc | undefined, overlay: Doc | null | undefined): boolean => !order || ENDED.includes(customerStatus(order, overlay).toUpperCase());

async function joinState(store: Firestore, who: Who, now: number, tx?: Transaction) {
  const { phoneKey, deviceKey } = keysOf(who);
  const col = store.collection(ENROLMENTS);
  const query = (field: string, key: string | null) => {
    if (!key) return Promise.resolve([]);
    const q = col.where(field, "==", key).limit(50);
    return (tx ? tx.get(q) : q.get()).then((s) => s.docs);
  };
  const counters = await (tx ? tx.get(counterRef(store)) : counterRef(store).get());
  const found = [...(await query("phoneKey", phoneKey)), ...(await query("deviceKey", deviceKey))];
  const uses = new Set<string>();
  for (const d of found) {
    const x = d.data();
    if (x.refundUsed !== true && !(OPEN_STATUSES as readonly string[]).includes(String(x.status))) continue;
    // An order that was closed unpaid a moment ago may not have reached its enrolment yet.
    if (x.status === "WAITING_DELIVERY") {
      const order = store.collection("orders").doc(d.id);
      const o = await (tx ? tx.get(order) : order.get());
      if (orderEnded(o.data() as Doc | undefined, null)) continue;
    }
    uses.add(d.id);
  }
  const c = (counters.data() ?? {}) as Doc;
  return {
    phoneKey, deviceKey, hasPhone: phoneKey !== null, usesOnPhone: uses.size,
    enrolled: Number(c.enrolled) || 0, approvedThisMonth: Number((c.approved as Doc | undefined)?.[monthKey(now)]) || 0,
  };
}

/** May this customer see the option? The target amount is left out here: below it the app says how much is missing. */
export async function canJoin(store: Firestore, who: Who, skin: SkinFacts | null, now: number): Promise<{ settings: ProgramSettings; blocked: Blocked | null }> {
  const settings = await programSettings(store, now);
  const base = { settings, skin, product: null, cartValue: null, now };
  // What needs no other read first: while the program is off this costs nothing.
  const early = whyNot({ ...base, enrolled: 0, approvedThisMonth: 0, hasPhone: who.phone !== null, usesOnPhone: 0 });
  if (early) return { settings, blocked: early };
  return { settings, blocked: whyNot({ ...base, ...(await joinState(store, who, now)) }) };
}

export interface JoinOrder {
  orderId: string;
  uid: string;
  who: Who;
  items: Doc[];
  categoryOf: (productId: string) => string;
  subtotal: number;
  discount: number;
  now: number;
}

/**
 * Joins one product of an order that is being placed, inside the order's own transaction: the order and the enrolment are
 * saved together or not at all. Reads only until `commit`. The order is refused when the program cannot be added, so nobody
 * pays believing they joined.
 */
export async function planJoinTx(tx: Transaction, store: Firestore, join: JoinRequest | null | undefined, o: JoinOrder): Promise<{ ok: true; mark: Doc; commit: () => void } | { ok: false; error: string }> {
  if (!join) return { ok: true, mark: {}, commit: () => undefined };
  const settings = readSettings((await tx.get(settingsRef(store))).data());
  if (settings.enabled && settings.rulesVersion !== join.rulesVersion) return { ok: false, error: "The Refund Program rules have changed. Read them again, then place the order." };
  const line = o.items.find((i) => String(i.productId) === join.productId);
  if (!line) return { ok: false, error: BLOCKED_TEXT.PRODUCT_NOT_ELIGIBLE };
  const state = await joinState(store, o.who, o.now, tx);
  const blocked = whyNot({ settings, ...state, skin: join.skin, product: { id: join.productId, category: o.categoryOf(join.productId) }, cartValue: o.subtotal - o.discount, now: o.now });
  if (blocked) return { ok: false, error: BLOCKED_TEXT[blocked] };
  const refundable = refundableFor({ totalPrice: Number(line.totalPrice), quantity: Number(line.quantity) }, o.subtotal, o.discount, settings.maxRefund);
  if (refundable < 1) return { ok: false, error: BLOCKED_TEXT.PRODUCT_NOT_ELIGIBLE };
  return {
    ok: true,
    mark: { refundProgram: { productId: join.productId } },
    commit: () => {
      tx.create(store.collection(ENROLMENTS).doc(o.orderId), {
        uid: o.uid, orderId: o.orderId, phoneKey: state.phoneKey, deviceKey: state.deviceKey,
        productId: join.productId, productName: String(line.productName ?? line.title ?? ""), brand: String(line.brand ?? ""), category: o.categoryOf(join.productId), imageUrl: String(line.imageUrl ?? ""),
        refundable, terms: termsOf(settings), rulesText: settings.rulesText, agreedAt: o.now, skinAtJoin: join.skin,
        status: "WAITING_DELIVERY", reminderMinute: join.reminderMinute, createdAt: o.now, updatedAt: o.now,
        deliveredAt: null, startAt: null, beforeScan: null, afterScan: null, daysUploaded: [], daysMissed: 0, currentRefundPercent: 100,
        reactionAt: null, refundUsed: false, closedAt: null, mediaDeleteAt: null, mediaDeletedAt: null, nextLookAt: o.now + 3 * 3_600_000,
      });
      tx.set(counterRef(store), { enrolled: FieldValue.increment(1), updatedAt: o.now }, { merge: true });
      tx.create(store.collection(AUDIT).doc(), { action: "enrolled", enrolmentId: o.orderId, actor: "customer", detail: join.productId, at: o.now });
    },
  };
}

// ---- Telling the customer --------------------------------------------------------------------------------------------

export async function tell(uid: string, enrolmentId: string, type: ProgramNotice, step: string): Promise<void> {
  try {
    await notifyOnce({ claim: (u, id) => claimNotification(u, id, Date.now()), release: releaseNotificationClaim }, notifyCustomer, { uid, type, relatedId: enrolmentId, step });
  } catch (err) {
    console.error("[refund-program] notice failed", { type, code: String((err as { code?: unknown })?.code ?? "unknown") });
  }
}

// ---- Moving on -------------------------------------------------------------------------------------------------------

/** Changes one enrolment under a transaction. `fn` gets the fresh state and returns the change, or a refusal. */
export async function changeEnrolment<T extends { ok: boolean }>(
  store: Firestore, id: string, now: number,
  fn: (e: Enrolment, tx: Transaction, raw: Doc) => Promise<{ result: T; patch?: Partial<Enrolment> & Doc; write?: () => void }>,
): Promise<T | null> {
  const ref = store.collection(ENROLMENTS).doc(id);
  return store.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) return null;
    const raw = snap.data() as Doc;
    const e = readEnrolment(id, raw);
    const { result, patch, write } = await fn(e, tx, raw);
    if (patch) tx.update(ref, { ...patch, updatedAt: now, nextLookAt: nextLookAt({ ...e, ...patch }, now) });
    write?.();
    return result;
  });
}

/** Reads where the order is: delivered opens the before scan, an order that ended without delivery gives the place back. */
async function followOrder(store: Firestore, e: Enrolment, now: number): Promise<Enrolment> {
  const [order, overlay] = await store.getAll(store.collection("orders").doc(e.orderId), store.collection("admin_orders").doc(e.orderId));
  const o = (order.data() ?? {}) as Doc;
  const ended = orderEnded(order.data() as Doc | undefined, overlay.data() as Doc | undefined);
  const delivered = !ended && isDelivered(o, overlay.data());
  const patch: Partial<Enrolment> = ended ? { status: "ORDER_CANCELLED", closedAt: now, mediaDeletedAt: now } : delivered ? { status: "BEFORE_SCAN", deliveredAt: deliveredAtOf(o) ?? now } : {};
  let changed = false;
  await changeEnrolment(store, e.id, now, async (fresh, tx) => {
    if (fresh.status !== "WAITING_DELIVERY") return { result: { ok: true } };
    changed = patch.status !== undefined;
    return { result: { ok: true }, patch, write: ended ? () => tx.set(counterRef(store), { enrolled: FieldValue.increment(-1) }, { merge: true }) : undefined };
  });
  if (changed && delivered) await tell(e.uid, e.id, "refund_program_before_scan", "delivered");
  return changed ? { ...e, ...patch } : e;
}

/** Called when an order is placed or delivered. Never throws: it must not decide what happens to the order. */
export async function onOrderEvent(store: Firestore, orderId: string, event: string): Promise<void> {
  if (event !== "placed" && event !== "delivered" && event !== "cancelled") return;
  try {
    const snap = await store.collection(ENROLMENTS).doc(orderId).get();
    if (!snap.exists) return;
    const e = readEnrolment(orderId, snap.data() as Doc);
    if (event === "placed") await tell(e.uid, e.id, "refund_program_joined", "joined");
    else if (e.status === "WAITING_DELIVERY") await followOrder(store, e, Date.now());
  } catch (err) {
    console.error("[refund-program] order event failed", { event, code: String((err as { code?: unknown })?.code ?? "unknown") });
  }
}

export interface MediaDeleter { deleteFolder(id: string): Promise<number> }

/** Deletes the files of one closed program, then their records, then says so. Nothing is marked deleted unless it is. */
export async function deleteMedia(store: Firestore, e: Enrolment, files: MediaDeleter, now: number, actor = "scheduled job"): Promise<number> {
  const count = await files.deleteFolder(e.id);
  const docs = await store.collection(MEDIA).where("enrolmentId", "==", e.id).limit(200).get();
  const batch = store.batch();
  docs.docs.forEach((d) => batch.delete(d.ref));
  batch.update(store.collection(ENROLMENTS).doc(e.id), { mediaDeletedAt: now, mediaDeleteAt: null, nextLookAt: null, updatedAt: now });
  batch.delete(store.collection(CLAIMS).doc(e.id).collection("private").doc("payout"));
  batch.create(store.collection(AUDIT).doc(), { action: "media_deleted", enrolmentId: e.id, actor, detail: `${count} files`, at: now });
  await batch.commit();
  return count;
}

export interface SweepResult { looked: number; closed: number; filesDeleted: number; failed: number }

/** The scheduled job, every 15 minutes: reminders, missed days, closing, and deleting files. Costs one read when nothing is due. */
export async function sweepProgram(store: Firestore, files: MediaDeleter, now = Date.now()): Promise<SweepResult> {
  const out: SweepResult = { looked: 0, closed: 0, filesDeleted: 0, failed: 0 };
  const due = await store.collection(ENROLMENTS).where("nextLookAt", "<=", now).orderBy("nextLookAt").limit(100).get();
  for (const d of due.docs) {
    out.looked++;
    let e = readEnrolment(d.id, d.data() as Doc);
    try {
      if (e.status === "WAITING_DELIVERY") {
        e = await followOrder(store, e, now);
        continue;
      }
      const planned = advance(e, now);
      if (planned.deleteMedia) {
        const n = await deleteMedia(store, e, files, now);
        out.filesDeleted += n;
        if (n > 0) await tell(e.uid, e.id, "refund_program_media_deleted", "deleted");
        continue;
      }
      let notices = planned.notices;
      await changeEnrolment(store, e.id, now, async (fresh) => {
        const step = advance(fresh, now);
        notices = step.notices;
        if (step.patch.closedAt) out.closed++;
        return { result: { ok: true }, patch: step.patch };
      });
      for (const n of notices) await tell(e.uid, e.id, n.type, n.step);
    } catch (err) {
      out.failed++;
      console.error("[refund-program] sweep failed", { code: String((err as { code?: unknown })?.code ?? (err as Error)?.message ?? "unknown").slice(0, 80) });
      // Looked at again in an hour, so one broken record never blocks the others.
      await d.ref.update({ nextLookAt: now + 3_600_000 }).catch(() => undefined);
    }
  }
  return out;
}

// ---- Reading for the customer ----------------------------------------------------------------------------------------

export async function listMine(store: Firestore, uid: string, now: number) {
  const snap = await store.collection(ENROLMENTS).where("uid", "==", uid).limit(30).get();
  const mine = snap.docs.map((d) => readEnrolment(d.id, d.data() as Doc)).sort((a, b) => b.createdAt - a.createdAt);
  const claims = mine.length ? await store.getAll(...mine.map((e) => store.collection(CLAIMS).doc(e.id))) : [];
  return mine.map((e, i) => enrolmentView(e, now, claims[i].data() as Doc | undefined));
}

export async function oneOfMine(store: Firestore, uid: string, id: string, now: number) {
  const snap = await store.collection(ENROLMENTS).doc(id).get();
  if (!snap.exists || snap.data()?.uid !== uid) return null;
  let e = readEnrolment(id, snap.data() as Doc);
  if (e.status === "WAITING_DELIVERY") e = await followOrder(store, e, now);
  const [claim, media, order] = await Promise.all([
    store.collection(CLAIMS).doc(id).get(),
    store.collection(MEDIA).where("enrolmentId", "==", id).limit(100).get(),
    store.collection("orders").doc(id).get(),
  ]);
  const files = media.docs.map((d) => d.data()).filter((m) => m.state === "SAVED").map((m) => ({ slot: String(m.slot), at: Number(m.recordedAt) || 0 })).sort((a, b) => a.at - b.at);
  return { ...enrolmentView(e, now, claim.data() as Doc | undefined, files), rulesText: String(snap.data()?.rulesText ?? ""), paidOnline: paidOnline(order.data() as Doc | undefined) };
}

export const paidOnline = (order: Doc | undefined): boolean => {
  const p = (order?.payment ?? {}) as Doc;
  return p.method === "ONLINE" && ["PAID", "PARTIALLY_REFUNDED"].includes(String(p.status)) && typeof p.paymentId === "string" && p.paymentId !== "";
};

// ---- Erasing a customer -----------------------------------------------------------------------------------------------

/** Account deletion: files go at once, and the kept records (amounts, dates, decisions) lose the person. */
export async function eraseProgram(store: Firestore, files: MediaDeleter, uid: string, owner: string, now: number): Promise<number> {
  const snap = await store.collection(ENROLMENTS).where("uid", "==", uid).limit(50).get();
  for (const d of snap.docs) {
    const e = readEnrolment(d.id, d.data() as Doc);
    if (e.mediaDeletedAt === null) await deleteMedia(store, e, files, now, "account deletion");
    await d.ref.update({ uid: owner, skinAtJoin: null, beforeScan: null, afterScan: null, deviceKey: null, nextLookAt: null, ...(e.closedAt === null ? { status: "EXPIRED", closedAt: now } : {}) });
    const claim = store.collection(CLAIMS).doc(d.id);
    if ((await claim.get()).exists) await claim.update({ uid: owner, description: "", customerReason: "", notes: "" });
  }
  return snap.size;
}

export { claimView, closePatch, progressAt };
