import { VendorError, invalid } from "@/lib/vendor/errors";
import { perMinute, preflight, readJson, vendorRoute } from "@/lib/vendor/http";
import { scrubContact } from "@/lib/vendor/orders";
import { applicationRef, loadVendor, operatorOf, patchCachedApplication } from "@/lib/vendor/store";

import { noteVendorActivity } from "@/lib/vendor/activityStore";
import { after } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { touchLive } from "@/lib/shop/live";
import { db } from "@/lib/shop/server";
import { sweepWaitingOrders } from "@/lib/shop/waitingOrders";
import { sweepPromises } from "@/lib/promise/sweep";
import { offlineOf, parseOffline, waitsForPickup } from "@/lib/vendor/offline";
import { istClock } from "@/lib/shop/slots";

export const dynamic = "force-dynamic";
// The promises of waiting orders are looked at again after the answer.
export const maxDuration = 300;

/** True while an order this store accepted still waits for its rider (./offline.ts waitsForPickup). */
async function hasOrderWaiting(uid: string, now: number): Promise<boolean> {
  const snap = await db().collection("orders").where("vendorUid", "==", uid).where("status", "in", ["VENDOR_ACCEPTED", "PACKED", "READY_FOR_PICKUP"]).limit(50).get();
  return snap.docs.some((d) => waitsForPickup(d.data(), now));
}

/** Minutes on a break, added up per day for the admin (promiseDays/{date}). A lost count changes nothing for the store. */
async function countBreak(from: number, now: number): Promise<void> {
  const minutes = Math.round((now - from) / 60_000);
  if (from <= 0 || minutes <= 0 || minutes > 1440) return;
  const c = istClock(now);
  const day = `${c.year}-${String(c.month + 1).padStart(2, "0")}-${String(c.day).padStart(2, "0")}`;
  await db().collection("promiseDays").doc(day).set({ breakMinutes: FieldValue.increment(minutes), updatedAt: now }, { merge: true }).catch(() => undefined);
}

// A heartbeat younger than this with the same online flag is not written again (saves Firestore writes).
const HEARTBEAT_SKIP_MS = 45_000;

// Goes online or offline. With heartbeat: true it only records that the store was seen and returns the saved switch: a
// heartbeat never changes the switch, so a store switched off on one device is not switched on by another.
// Older installed apps still send { isOnline: true } every 60 s without the flag; that body works as before.
export const POST = vendorRoute({ route: "status", ip: perMinute(30), user: perMinute(20) }, async ({ req, me }) => {
  const body = (await readJson(req)) as Record<string, unknown> | null;
  const heartbeat = body?.heartbeat === true;
  if (!body || (!heartbeat && typeof body.isOnline !== "boolean")) throw invalid("Send isOnline as true or false.", { field: "isOnline" });
  const isOnline = body.isOnline === true;
  // Closing the store may carry a reason (3 to 120 characters) the admin sees; opening again clears it.
  const rawReason = typeof body.reason === "string" ? body.reason.trim() : "";
  if (rawReason && (rawReason.length < 3 || rawReason.length > 120)) throw invalid("The reason must be 3 to 120 characters.", { field: "reason" });

  // Read fresh: a cached switch from another server instance could make a real change look like "nothing to do".
  const record = await loadVendor(me.uid, { fresh: true });
  const vendor = operatorOf(record);
  if (!record.app) throw new VendorError("NOT_APPROVED", 403);
  if (heartbeat) {
    if (!vendor.canOperate) throw new VendorError("NOT_APPROVED", 403);
    const seenAt = Date.now();
    if (vendor.lastSeenAt !== null && seenAt - vendor.lastSeenAt < HEARTBEAT_SKIP_MS) return { isOnline: vendor.isOnline, lastSeenAt: vendor.lastSeenAt };
    await applicationRef(me.uid).update({ lastSeenAt: seenAt });
    patchCachedApplication(me.uid, { lastSeenAt: seenAt });
    return { isOnline: vendor.isOnline, lastSeenAt: seenAt };
  }
  // Going offline needs no approval (a paused store should not stay shown as online); going online does.
  if (isOnline && !vendor.canOperate) throw new VendorError("NOT_APPROVED", 403);

  const now = Date.now();
  const offline = parseOffline(body.offline, now);
  if (!isOnline && !offline.ok) throw invalid(offline.error, { field: offline.field });
  // A parcel a rider is coming for keeps the store open until it is handed over (owner decision, 2 Jan 2027).
  if (!isOnline && vendor.isOnline && (await hasOrderWaiting(me.uid, now))) throw new VendorError("ORDER_WAITING_PICKUP", 409);
  if (vendor.isOnline === isOnline && !rawReason && body.offline === undefined && vendor.lastSeenAt !== null && now - vendor.lastSeenAt < HEARTBEAT_SKIP_MS) {
    return { isOnline, lastSeenAt: vendor.lastSeenAt };
  }
  // onlineAt: when the store really switched itself on, so closing time does not undo a later choice (lib/vendor/closingRules.ts).
  const patch: Record<string, unknown> = isOnline
    ? { isOnline, lastSeenAt: now, updatedAt: now, pauseReason: null, pausedAt: null, offline: null, ...(vendor.isOnline ? {} : { onlineAt: now, autoClosedAt: null }) }
    : { isOnline, lastSeenAt: now, updatedAt: now, offline: offline.ok ? offline.value : null, ...(rawReason ? { pauseReason: scrubContact(rawReason), pausedAt: now } : {}) };
  await applicationRef(me.uid).update(patch);
  if (vendor.isOnline !== isOnline) await touchLive(db(), "stockAt");
  if (vendor.isOnline !== isOnline) await noteVendorActivity(me.uid, [{ kind: isOnline ? "ONLINE" : "OFFLINE", from: "", to: rawReason ? scrubContact(rawReason) : "" }], now);
  patchCachedApplication(me.uid, patch);
  const was = offlineOf(record.app);
  if (isOnline && was?.kind === "BREAK") await countBreak(was.at, now);
  // On again: the orders that waited are offered now, oldest first. Off: what was promised may no longer hold.
  after(async () => {
    if (isOnline) await sweepWaitingOrders(db());
    else await sweepPromises(db());
  });
  return { isOnline, lastSeenAt: now, offline: isOnline || !offline.ok ? null : { kind: offline.value.kind, backAt: offline.value.backAt } };
});

export const OPTIONS = preflight;
