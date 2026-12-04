// An open vendor portal or app asks for its orders every few seconds, so that request itself proves the store is present.
// It refreshes the store's "last seen" time (at most once per PRESENCE_REFRESH_MS, to save writes) so offers never depend
// on a separate heartbeat timer that could fail or be paused.
export const PRESENCE_REFRESH_MS = 30_000;

export interface PresenceInput {
  canOperate: boolean;
  isOnline: boolean;
  lastSeenAt: number | null;
}

/** True when this order poll should refresh the store's last-seen time. Only approved, active stores that are online. */
export function needsPresenceRefresh(vendor: PresenceInput, now: number): boolean {
  if (!vendor.canOperate || !vendor.isOnline) return false;
  return vendor.lastSeenAt === null || now - vendor.lastSeenAt >= PRESENCE_REFRESH_MS;
}
