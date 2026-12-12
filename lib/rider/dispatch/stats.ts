// Reliability counters per delivery partner (Phase 5), partnerStats/{partnerId}: offered, accepted, declined, delivered, failed.
// Pure rules only; the best-effort writer is ./statsStore.ts. Rates are null until there is enough history, so a new rider is
// not punished.
export const STAT_EVENTS = ["offered", "accepted", "declined", "delivered", "failed"] as const;
export type StatEvent = (typeof STAT_EVENTS)[number];

export interface PartnerStats {
  offered: number;
  accepted: number;
  declined: number;
  delivered: number;
  failed: number;
}

/** Fewest offers / finished deliveries before a rate is trusted. */
export const MIN_OFFERS = 5;
export const MIN_FINISHED = 3;

const count = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);

export function cleanStats(doc: Record<string, unknown> | null | undefined): PartnerStats {
  const x = doc ?? {};
  return { offered: count(x.offered), accepted: count(x.accepted), declined: count(x.declined), delivered: count(x.delivered), failed: count(x.failed) };
}

/** accepted / offered, 0 to 1, or null with too little history. */
export function acceptRateOf(s: PartnerStats): number | null {
  return s.offered < MIN_OFFERS ? null : Math.min(1, s.accepted / s.offered);
}

/** delivered / (delivered + failed), 0 to 1, or null with too little history. */
export function completionRateOf(s: PartnerStats): number | null {
  const done = s.delivered + s.failed;
  return done < MIN_FINISHED ? null : Math.min(1, s.delivered / done);
}

