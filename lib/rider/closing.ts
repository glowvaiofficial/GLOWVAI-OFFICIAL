// Riders go off duty by themselves at 9:30 pm (owner decision, 2 Jan 2027) and are reminded once in the morning. A rider who goes
// online again after closing chose to stay and is left alone, and so is one who still has a delivery. Run every 15 minutes.
import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { closingAt } from "@/lib/promise/rules";
import { sendPartnerNotice } from "@/lib/shop/partnerNoticeSend";
import { istClock, istInstant } from "@/lib/shop/slots";

type Doc = Record<string, unknown>;
const PAGE = 300;
const MIN = 60_000;
export const RIDER_CLOSING_REASON = "Closing time (switched off automatically)";

const CLOSED_TEXT = { title: "You are off duty now", body: "It is past 9:30 PM, so we switched you off. Still riding? Go online again on Home." };
const OPEN_TEXT = { title: "Good morning, time to go online", body: "Morning orders are waiting for a rider. Go online in the app to get them." };

const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);

/** Only between 9:30 pm and midnight: later the rider may already be up for the morning orders. */
export const riderGoesOff = (x: { online: boolean; onlineChangedAt: number; open: number }, now: number): boolean => x.online && x.open === 0 && now >= closingAt(now) && x.onlineChangedAt < closingAt(now);

/** From 6:45 am (riders are asked from 7) until noon. */
export const riderReminder = (now: number): boolean => now >= istInstant(now, 0, 7) - 15 * MIN && now < istInstant(now, 0, 12);

export async function sweepRiders(store: Firestore, now = Date.now()): Promise<{ off: number; reminded: number }> {
  const col = store.collection("deliveryPartners");
  let off = 0;
  let reminded = 0;
  if (now >= closingAt(now)) {
    const [on, open] = await Promise.all([
      col.where("online", "==", true).limit(PAGE).get(),
      store.collection("orders").where("status", "in", ["VENDOR_ACCEPTED", "PACKED", "READY_FOR_PICKUP", "OUT_FOR_DELIVERY"]).limit(PAGE).get(),
    ]);
    const busy = new Set(open.docs.map((d) => String((d.data() as Doc).deliveryPartnerId ?? "")));
    for (const d of on.docs) {
      const done = await store.runTransaction(async (tx) => {
        const x = (await tx.get(d.ref)).data() as Doc | undefined;
        if (!x || !riderGoesOff({ online: x.online === true, onlineChangedAt: num(x.onlineChangedAt), open: busy.has(d.id) ? 1 : 0 }, now)) return false;
        tx.update(d.ref, { online: false, onlineChangedAt: now, offlineReason: RIDER_CLOSING_REASON, autoClosedAt: now });
        return true;
      }).catch(() => false);
      if (!done) continue;
      off += 1;
      await sendPartnerNotice(store, { role: "rider", id: d.id, type: "off_duty", key: `off-${now}`, text: CLOSED_TEXT }, now).catch(() => false);
    }
  }
  if (riderReminder(now)) {
    const closed = await col.where("autoClosedAt", ">", 0).limit(PAGE).get();
    for (const d of closed.docs) {
      const x = d.data() as Doc;
      // Cleared either way, so nobody is reminded twice.
      await d.ref.update({ autoClosedAt: null });
      if (x.online === true || x.active !== true) continue;
      const c = istClock(now);
      if (await sendPartnerNotice(store, { role: "rider", id: d.id, type: "go_online", key: `morning-${c.year}-${c.month + 1}-${c.day}`, text: OPEN_TEXT }, now).catch(() => false)) reminded += 1;
    }
  }
  return { off, reminded };
}
