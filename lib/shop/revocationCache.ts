// Sign-in tokens are checked against Firebase Auth for revocation. That is a network call, and the apps poll every few
// seconds, so a token that passed the full check a moment ago is only signature-checked again for a short while.
// A revoked account is therefore refused within RECHECK_MS instead of instantly. Per server instance, in memory.
import { createHash } from "node:crypto";

export const RECHECK_MS = 60_000;
const MAX_ENTRIES = 2000;
const seen = new Map<string, number>();

const keyOf = (token: string) => createHash("sha256").update(token).digest("base64url");

/** True when this token has not passed the full revocation check in the last RECHECK_MS. */
export function needsRevocationCheck(token: string, now = Date.now()): boolean {
  const at = seen.get(keyOf(token));
  return at === undefined || now - at >= RECHECK_MS;
}

export function markRevocationChecked(token: string, now = Date.now()): void {
  if (seen.size >= MAX_ENTRIES) {
    for (const [k, at] of seen) if (now - at >= RECHECK_MS) seen.delete(k);
    if (seen.size >= MAX_ENTRIES) seen.clear();
  }
  seen.set(keyOf(token), now);
}

export function resetRevocationCacheForTests(): void {
  seen.clear();
}
