// Stops guessing coupon codes: after too many wrong codes, codes are not checked at all for a while, not even right ones.
// Counted per account and per network, in the shared limiter's own collection (hashed keys, no personal data).
import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { RATE_LIMIT_COLLECTION, firestoreCheck, hashKey } from "./rateLimit";

const WINDOW_MS = 10 * 60_000;
export const WRONG_CODES_PER_ACCOUNT = 6;
export const WRONG_CODES_PER_NETWORK = 30;
export const TOO_MANY_CODES = "Too many wrong codes. Wait 10 minutes and try again.";

const keysOf = (uid: string | null, ip: string): { key: string; max: number }[] => [
  ...(uid ? [{ key: `coupon-wrong:user:${uid}`, max: WRONG_CODES_PER_ACCOUNT }] : []),
  { key: `coupon-wrong:ip:${ip}`, max: WRONG_CODES_PER_NETWORK },
];

/** True while this account or network has used up its wrong codes. A failed read does not block anyone. */
export async function couponGuessingBlocked(store: Firestore, uid: string | null, ip: string, now = Date.now()): Promise<boolean> {
  const keys = keysOf(uid, ip);
  try {
    const snaps = await store.getAll(...keys.map((k) => store.collection(RATE_LIMIT_COLLECTION).doc(hashKey(k.key))));
    return snaps.some((s, i) => {
      const d = s.data() as { count?: number; windowStart?: number } | undefined;
      return Number(d?.count) >= keys[i].max && now - Number(d?.windowStart) < WINDOW_MS;
    });
  } catch {
    return false;
  }
}

export async function noteWrongCoupon(store: Firestore, uid: string | null, ip: string, now = Date.now()): Promise<void> {
  await Promise.all(keysOf(uid, ip).map((k) => firestoreCheck(store, { ...k, windowMs: WINDOW_MS }, now).catch(() => null)));
}
