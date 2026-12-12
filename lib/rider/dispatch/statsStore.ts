// Writes the partner reliability counters. Best effort: runs after the rider's action has been answered, outside every
// transaction, and can never fail it.
import "server-only";
import { FieldValue } from "firebase-admin/firestore";
import { db } from "@/lib/shop/server";
import { runAfter } from "@/lib/shop/timing";
import { STAT_EVENTS, cleanStats, acceptRateOf, completionRateOf, type StatEvent } from "./stats";
import type { PartnerRates } from "./score";

/** Adds one to `event` for each partner. Never throws. */
export async function recordPartnerEvent(partnerIds: readonly string[], event: StatEvent): Promise<void> {
  try {
    if (!STAT_EVENTS.includes(event)) return;
    const ids = [...new Set(partnerIds.filter((id) => typeof id === "string" && id))];
    if (ids.length === 0) return;
    await runAfter(`partner stats: ${event}`, async () => {
      await Promise.all(ids.map((id) => db().collection("partnerStats").doc(id).set({ [event]: FieldValue.increment(1), updatedAt: Date.now() }, { merge: true })));
    });
  } catch {
    // Statistics must never stop a rider action.
  }
}

/** Stored rates for these partners (null rates when none). Never throws. */
export async function readPartnerRates(ids: readonly string[]): Promise<Map<string, PartnerRates>> {
  const out = new Map<string, PartnerRates>();
  try {
    if (ids.length === 0) return out;
    const snaps = await db().getAll(...ids.map((id) => db().collection("partnerStats").doc(id)));
    snaps.forEach((s, i) => {
      if (!s.exists) return;
      const st = cleanStats(s.data() as Record<string, unknown>);
      out.set(ids[i], { acceptRate: acceptRateOf(st), completionRate: completionRateOf(st) });
    });
  } catch {
    // Unreadable statistics: every rider is treated as new.
  }
  return out;
}
