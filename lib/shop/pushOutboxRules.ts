// The push retry queue (Phase 3 "outbox"), pure rules. A store or rider push that reached a device token but failed at the
// provider is kept for a few retries, because a missed new-order alert costs an order. Pushes that had no token to send to
// are not queued (nothing to retry). Customer pushes are not queued: the app polls and the in-app notice is always written.
export const OUTBOX_MAX_ATTEMPTS = 3;
/** Retry after 20 s, then 60 s, then 3 minutes. */
export const OUTBOX_BACKOFF_MS = [20_000, 60_000, 180_000] as const;
/** A queued alert older than this is no longer useful (the offer window is 3-5 minutes) and is dropped. */
export const OUTBOX_MAX_AGE_MS = 10 * 60_000;
export const OUTBOX_BATCH = 30;

export type OutboxKind = "vendor_offer" | "vendor_message" | "rider_offer" | "rider_message";

export interface OutboxItem {
  kind: OutboxKind;
  targetId: string;
  orderId: string;
  /** The fixed message for *_message kinds; null for offers (rebuilt from `view`). */
  message: { title: string; body: string; data: Record<string, string> } | null;
  /** Rider offers only: what the offer message is built from. */
  view: { payment: { method: "COD" | "ONLINE"; amountToCollect: number | null }; distanceKm: number | null; orderId: string; expiresAt: number } | null;
  createdAt: number;
  attempts: number;
  nextAt: number;
  done: boolean;
  failed: boolean;
}

/** A failed send is worth queueing only when a token was tried (failed > 0) and nothing got through. */
export const shouldQueue = (r: { sent: number; failed: number }): boolean => r.sent === 0 && r.failed > 0;

export const firstDelay = (): number => OUTBOX_BACKOFF_MS[0];

export function isDue(item: Pick<OutboxItem, "done" | "nextAt" | "createdAt">, now: number): boolean {
  return !item.done && item.nextAt <= now && now - item.createdAt <= OUTBOX_MAX_AGE_MS;
}

export function isExpired(item: Pick<OutboxItem, "done" | "createdAt">, now: number): boolean {
  return !item.done && now - item.createdAt > OUTBOX_MAX_AGE_MS;
}

/** The state after one more try: delivered, or the next time to try, or given up. */
export function afterAttempt(item: Pick<OutboxItem, "attempts">, delivered: boolean, now: number): { attempts: number; nextAt: number; done: boolean; failed: boolean } {
  const attempts = item.attempts + 1;
  if (delivered) return { attempts, nextAt: now, done: true, failed: false };
  if (attempts >= OUTBOX_MAX_ATTEMPTS) return { attempts, nextAt: now, done: true, failed: true };
  return { attempts, nextAt: now + OUTBOX_BACKOFF_MS[Math.min(attempts, OUTBOX_BACKOFF_MS.length - 1)], done: false, failed: false };
}

/** Reads a stored document defensively; anything malformed is dropped (null). */
export function readItem(raw: unknown): OutboxItem | null {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const kinds: OutboxKind[] = ["vendor_offer", "vendor_message", "rider_offer", "rider_message"];
  if (!kinds.includes(o.kind as OutboxKind) || typeof o.targetId !== "string" || typeof o.orderId !== "string") return null;
  const createdAt = Number(o.createdAt);
  if (!Number.isFinite(createdAt)) return null;
  return {
    kind: o.kind as OutboxKind,
    targetId: o.targetId,
    orderId: o.orderId,
    message: (o.message ?? null) as OutboxItem["message"],
    view: (o.view ?? null) as OutboxItem["view"],
    createdAt,
    attempts: Math.max(0, Math.floor(Number(o.attempts) || 0)),
    nextAt: Number(o.nextAt) || createdAt,
    done: o.done === true,
    failed: o.failed === true,
  };
}
