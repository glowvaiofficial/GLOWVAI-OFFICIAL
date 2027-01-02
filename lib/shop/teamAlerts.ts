// Finds what the team must know (./teamAlertRules.ts), tells it once, and closes what is over. Run every 15 minutes by
// app/api/cron/stuck-orders. Late orders come from the same look at open orders that finds the stuck ones.
import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { ENROLMENTS, pilotSeats } from "@/lib/refundProgram/store";
import { operatingVendor } from "@/lib/vendor/state";
import { isShopOpen } from "./slots";
import type { StuckItem } from "./opsAlertRules";
import { bigRefund, closedStore, manyUninstalls, seatsFull, waitingTicket } from "./teamAlertRules";
import { closeIncident, raise, type Incident } from "./watch";
import { TEAM_KINDS } from "./watchRules";

const PAGE = 200;

const isLate = (i: StuckItem) => i.key.endsWith("__late");
const owesMoney = (i: StuckItem) => /__(refund|refund-failed|review)$/.test(i.key);

/** `stuck`: what opsAlerts.findStuck found: orders past their promised time, and money that waits to go back. */
export async function findTeamAlerts(store: Firestore, stuck: StuckItem[], now: number): Promise<Incident[]> {
  const [tickets, apps, claims, seats, play] = await Promise.all([
    store.collection("admin_tickets").where("status", "==", "OPEN").limit(PAGE).get(),
    store.collection("vendorApplications").where("isOnline", "==", false).limit(PAGE).get(),
    store.collection(ENROLMENTS).where("status", "==", "CLAIMED").limit(PAGE).get(),
    pilotSeats(store, now),
    store.collection("playStats").orderBy("day", "desc").limit(15).get(),
  ]);
  const off = apps.docs.filter((d) => d.id.startsWith("VAPP-"));
  const overlays = off.length ? await store.getAll(...off.map((d) => store.collection("admin_vendors").doc(d.id))) : [];
  const open = isShopOpen(now);
  const found: (Incident | null)[] = [
    ...stuck.filter(isLate).map((l): Incident => ({ kind: "LATE_ORDER", side: "ORDER", orderId: l.id, partyId: l.id, partyName: "", detail: "It is past the time the customer was promised." })),
    ...tickets.docs.map((d) => waitingTicket(d.id, d.data(), now)),
    ...off.map((d, i) => {
      const uid = d.id.slice(5);
      const v = operatingVendor(uid, d.data(), overlays[i]?.data() ?? null);
      return closedStore(d.data(), { uid, name: v.storeName, operating: v.canOperate }, open, now);
    }),
    ...stuck.filter(owesMoney).map((i) => bigRefund(i.id, i.id, i.amount ?? 0)),
    ...claims.docs.map((d) => bigRefund(`bharosa-${d.id}`, d.id, Number(d.data().refundable) || 0)),
    seats ? seatsFull(seats.taken, seats.limit, now) : null,
    manyUninstalls(play.docs.map((d) => ({ day: String(d.data().day), uninstalls: Number(d.data().uninstalls) || 0 }))),
  ];
  return found.filter((i): i is Incident => i !== null);
}

/** Never throws: the other checks of the schedule must still run. */
export async function sweepTeamAlerts(store: Firestore, stuck: StuckItem[], now = Date.now()): Promise<{ raised: number; closed: number }> {
  try {
    const found = await findTeamAlerts(store, stuck, now);
    for (const i of found) await raise(store, i, now);
    const ids = new Set(found.map((i) => i.id ?? `${i.orderId}__${i.kind}__${i.partyId}`));
    const open = await store.collection("opsIncidents").where("status", "==", "OPEN").limit(PAGE).get();
    const over = open.docs.filter((d) => TEAM_KINDS.has(d.data().kind) && d.data().kind !== "UNINSTALLS_HIGH" && !ids.has(d.id));
    for (const d of over) await closeIncident(d.ref, now);
    return { raised: found.length, closed: over.length };
  } catch (err) {
    console.error("[team-alerts] check failed", (err as { code?: string })?.code ?? "UNKNOWN");
    return { raised: 0, closed: 0 };
  }
}
