// Delivery-partner score (Phase 5). Pure: no Firestore, no server imports. Given the riders who may be offered an order it
// orders them best first. It is OFF by default (deliverySettings/dispatch.rankingEnabled): while off it is only computed and
// written to dispatchShadow/{orderId} so the owner can compare it with what happened. Nothing here changes who may be offered.
import { distanceToStore, type RiderRec } from "./logic";

export interface PartnerCandidate {
  partnerId: string;
  /** Km from the rider's last fresh position to the store, or null when either is unknown. */
  distanceKm: number | null;
  /** Undeposited COD cash divided by the cash limit: 0 empty, 1 at the limit, above 1 over it. */
  cashHeldRatio: number;
  /** Share of recent offers this rider accepted, 0 to 1, or null when unknown (a new rider is not punished). */
  recentAcceptRate: number | null;
  /** Share of recent deliveries that were completed (not failed), 0 to 1, or null when unknown. */
  recentCompletionRate: number | null;
  /** Seconds since the rider app was last seen (smaller is better). */
  freshnessSec: number;
}

export interface RankedPartner {
  partnerId: string;
  score: number;
}

/** Weights, total 100: nearness 40, cash room 25, accepting offers 15, completing deliveries 15, being present 5. */
export const SCORE_WEIGHTS = { near: 40, cash: 25, accept: 15, completion: 15, present: 5 } as const;
/** Neutral values for what is not known yet: a new rider is neither rewarded nor punished. */
export const NEUTRAL = { near: 0.4, accept: 0.7, completion: 0.7, present: 0.5 } as const;
/** Nearness counts up to this many km; farther is worth 0. Presence counts up to this many seconds. */
export const NEAR_KM_MAX = 10;
export const PRESENT_SEC_MAX = 1800;
/** A rider at or over the cash limit scores this, below every possible normal score (0 to 100). */
export const OVER_LIMIT_SCORE = -1;

const finite = (v: number) => (Number.isFinite(v) ? v : null);
const unit = (v: number | null) => {
  const n = v === null ? null : finite(v);
  return n === null ? null : Math.min(1, Math.max(0, n));
};

/** Higher is better. All inputs are clamped; a missing or non-numeric input takes its neutral value. */
export function scoreOf(c: PartnerCandidate): number {
  const ratio = finite(c.cashHeldRatio) ?? 0;
  if (ratio >= 1) return OVER_LIMIT_SCORE;
  const km = c.distanceKm === null ? null : finite(c.distanceKm);
  const near = km === null ? NEUTRAL.near : 1 - Math.min(Math.max(0, km), NEAR_KM_MAX) / NEAR_KM_MAX;
  const cash = 1 - Math.min(1, Math.max(0, ratio));
  const accept = unit(c.recentAcceptRate) ?? NEUTRAL.accept;
  const completion = unit(c.recentCompletionRate) ?? NEUTRAL.completion;
  const sec = finite(c.freshnessSec);
  const present = sec === null ? NEUTRAL.present : 1 - Math.min(Math.max(0, sec), PRESENT_SEC_MAX) / PRESENT_SEC_MAX;
  const w = SCORE_WEIGHTS;
  return Math.round((near * w.near + cash * w.cash + accept * w.accept + completion * w.completion + present * w.present) * 100) / 100;
}

/** Best first; equal scores keep a stable order by partner id so the result never flips between runs. */
export function rankPartners(candidates: readonly PartnerCandidate[]): RankedPartner[] {
  return candidates.map((c) => ({ partnerId: c.partnerId, score: scoreOf(c) })).sort((a, b) => b.score - a.score || a.partnerId.localeCompare(b.partnerId));
}

export interface PartnerRates {
  acceptRate: number | null;
  completionRate: number | null;
}

/** A rider as a candidate: the dispatcher's record plus their stored rates (null when none yet). */
export function candidateOf(r: RiderRec, store: { lat: number; lng: number } | null, now: number, cashLimit: number, rates: PartnerRates | null): PartnerCandidate {
  return {
    partnerId: r.id,
    distanceKm: distanceToStore(r, store, now),
    cashHeldRatio: r.cashBalance === null || !(cashLimit > 0) ? 0 : r.cashBalance / cashLimit,
    recentAcceptRate: rates?.acceptRate ?? null,
    recentCompletionRate: rates?.completionRate ?? null,
    freshnessSec: r.lastSeenAt === null ? PRESENT_SEC_MAX : Math.max(0, (now - r.lastSeenAt) / 1000),
  };
}

/**
 * The order the offer waves use. `ranked` is the existing order (nearest first, then longest idle). With the flag OFF this is
 * that order, untouched. With it ON it is the score order, but only when it names exactly the same riders; anything else
 * falls back to the existing order.
 */
export function waveOrder(ranked: readonly string[], scored: readonly RankedPartner[], enabled: boolean): string[] {
  if (!enabled) return [...ranked];
  const byScore = scored.map((s) => s.partnerId);
  const same = byScore.length === ranked.length && new Set(byScore).size === ranked.length && ranked.every((id) => byScore.includes(id));
  return same ? byScore : [...ranked];
}
