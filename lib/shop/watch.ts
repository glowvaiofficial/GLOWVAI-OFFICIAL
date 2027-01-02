// Watches stores, riders and waiting orders as things happen (each ring round, each "no"), and tells the team at once: one
// record in opsIncidents, which the admin panel shows, and one push to the owner's phone. Rules and words: ./watchRules.ts.
//
// opsIncidents/{id}: { kind, side, orderId, partyId, partyName, title, detail, status OPEN|CLOSED, firstAt, lastAt, ... }.
// opsWatch/{side__partyId}: { declines: [times], pushed: { kind: at } }. Nothing about the customer is stored or sent.
// Never throws: watching must not stop an order.
import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { missingStock } from "@/lib/vendor/orders";
import { readInventoryLines } from "@/lib/vendor/offerStock";
import { neededStock, isStockReason } from "@/lib/vendor/orders";
import { sendStaffPush } from "./notify";
import { staffToTell } from "./opsStaff";
import { addDecline, DECLINES_A_DAY, reasonText, stillTrue, TEAM_KINDS, WATCH_TITLES, type WatchKind } from "./watchRules";

type Doc = Record<string, unknown>;

export interface Incident {
  kind: WatchKind;
  side: "STORE" | "RIDER" | "ORDER" | "APP" | "TEAM";
  orderId: string;
  /** The store or rider it is about; the pincode for an order nobody can take. */
  partyId: string;
  partyName: string;
  detail: string;
  /** One record per id. Left out: one per order, kind and party. */
  id?: string;
}

/** The same problem at the same store or rider is pushed at most this often, however many orders it touches. */
const PUSH_GAP_MS = 10 * 60_000;
const REFRESH_MS = 5 * 60_000;
/** Closed by staff: it comes back only if it still happens after this long. */
const REOPEN_AFTER_MS = 30 * 60_000;

const incidents = (store: Firestore) => store.collection("opsIncidents");
const clean = (id: string) => id.replace(/[^A-Za-z0-9_-]/g, "-").slice(0, 300);
const watchRef = (store: Firestore, side: string, partyId: string) => store.collection("opsWatch").doc(clean(`${side}__${partyId}`));
const failed = (what: string, err: unknown) => console.error(`[watch] ${what}`, (err as { code?: string })?.code ?? "UNKNOWN");

export async function raise(store: Firestore, it: Incident, now = Date.now(), push: typeof sendStaffPush = sendStaffPush): Promise<void> {
  try {
    const ref = incidents(store).doc(clean(it.id ?? `${it.orderId}__${it.kind}__${it.partyId}`));
    const watch = watchRef(store, it.side, it.partyId);
    const tell = await store.runTransaction(async (tx) => {
      const [seen, party] = await tx.getAll(ref, watch);
      const old = seen.data();
      if (old?.status === "OPEN") {
        if (now - Number(old.lastAt) >= REFRESH_MS) tx.update(ref, { detail: it.detail, lastAt: now, times: (Number(old.times) || 1) + 1 });
        return false;
      }
      if (old && (now - Number(old.closedAt) < REOPEN_AFTER_MS || (TEAM_KINDS.has(it.kind) && old.closedBy !== "system"))) return false;
      const { id: _id, ...fields } = it;
      tx.set(ref, { ...fields, title: WATCH_TITLES[it.kind], status: "OPEN", firstAt: now, lastAt: now, times: 1 });
      if (now - (Number(((party.data()?.pushed ?? {}) as Doc)[it.kind]) || 0) < PUSH_GAP_MS) return false;
      tx.set(watch, { pushed: { [it.kind]: now } }, { merge: true });
      return true;
    });
    if (!tell) return;
    const text = { title: WATCH_TITLES[it.kind], body: it.side === "APP" ? `${it.partyName}: ${it.detail}` : it.side === "TEAM" ? it.detail : it.side === "STORE" && !it.orderId ? `${it.partyName}: ${it.detail}` : `${it.side === "STORE" ? `${it.partyName}, ` : ""}${it.orderId}: ${it.detail}` };
    await Promise.all((await staffToTell(store, it.kind)).map((uid) => push(uid, text)));
  } catch (err) {
    failed("alert not saved", err);
  }
}

/** One alert is over. */
export const closeIncident = (ref: FirebaseFirestore.DocumentReference, now: number) => ref.update({ status: "CLOSED", closedAt: now, closedBy: "system" });

/** The order was taken or cancelled: what was said about waiting for it is over. */
export async function closeIncidents(store: Firestore, orderId: string, now = Date.now()): Promise<number> {
  try {
    const [open, order] = await Promise.all([incidents(store).where("orderId", "==", orderId).limit(50).get(), store.collection("orders").doc(orderId).get()]);
    return await closeUntrue(store, open.docs, () => order.data(), now);
  } catch (err) {
    failed("alerts not closed", err);
    return 0;
  }
}

/** Every open alert is checked against its order. Run by the 15-minute schedule. */
export async function sweepIncidents(store: Firestore, now = Date.now()): Promise<number> {
  try {
    const open = await incidents(store).where("status", "==", "OPEN").limit(200).get();
    const ids = [...new Set(open.docs.map((d) => String(d.get("orderId") ?? "")))].filter(Boolean);
    const snaps = ids.length ? await store.getAll(...ids.map((id) => store.collection("orders").doc(id))) : [];
    const orders = new Map(snaps.map((s) => [s.id, s.data()]));
    return await closeUntrue(store, open.docs, (id) => orders.get(id), now);
  } catch (err) {
    failed("sweep", err);
    return 0;
  }
}

async function closeUntrue(store: Firestore, docs: FirebaseFirestore.QueryDocumentSnapshot[], orderOf: (id: string) => Doc | undefined, now: number): Promise<number> {
  const over = docs.filter((d) => d.get("status") === "OPEN" && !stillTrue(d.get("kind") as WatchKind, orderOf(String(d.get("orderId"))), Number(d.get("lastAt")), now));
  if (over.length === 0) return 0;
  const batch = store.batch();
  for (const d of over) batch.update(d.ref, { status: "CLOSED", closedAt: now, closedBy: "system" });
  await batch.commit();
  return over.length;
}

/** Notes a "no" and tells the team when this store or rider says it too often. */
export async function noteDecline(store: Firestore, who: { side: "STORE" | "RIDER"; partyId: string; partyName: string }, orderId: string, reason: string, now = Date.now()): Promise<void> {
  try {
    const ref = watchRef(store, who.side, who.partyId);
    const count = await store.runTransaction(async (tx) => {
      const times = addDecline((await tx.get(ref)).data()?.declines, now);
      tx.set(ref, { declines: times }, { merge: true });
      return times.length;
    });
    if (count < DECLINES_A_DAY) return;
    const day = new Date(now + 19_800_000).toISOString().slice(0, 10);
    await raise(store, { ...who, kind: who.side === "STORE" ? "STORE_KEEPS_DECLINING" : "RIDER_KEEPS_DECLINING", orderId, id: `${day}__${who.side}__${who.partyId}`, detail: `Said no ${count} times in 24 hours. Last reason: ${reasonText(reason)}.` }, now);
  } catch (err) {
    failed("decline not noted", err);
  }
}

/** A store declined, or gave an accepted order back: is it true that it has none? */
export async function noteStoreDecline(store: Firestore, a: { uid: string; storeName: string; orderId: string; order: Doc; reason: string }, now = Date.now()): Promise<void> {
  await noteDecline(store, { side: "STORE", partyId: a.uid, partyName: a.storeName }, a.orderId, a.reason, now);
  if (!isStockReason(a.reason)) return;
  try {
    const need = neededStock(a.order);
    if (need.size === 0 || missingStock(a.order, await readInventoryLines(a.uid, [...need.keys()])).length > 0) return;
    await raise(store, {
      kind: "STORE_REFUSED_WITH_STOCK", side: "STORE", orderId: a.orderId, partyId: a.uid, partyName: a.storeName,
      detail: `It declined as "${reasonText(a.reason)}", but its own stock list has enough. Ask the store, or have it correct the stock, or more orders will fail the same way.`,
    }, now);
  } catch (err) {
    failed("stock not compared", err);
  }
}
