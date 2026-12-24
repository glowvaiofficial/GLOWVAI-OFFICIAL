// Where the waiting-orders query starts. Order numbers begin with their day (GV-YYMMDD-…, IST), so reading them in number order
// from a recent day skips old orders that were never closed: without this, enough of them would fill the page and hide new ones.
// Pure: no server imports, so tests can load it. Needs no composite index (two equality filters plus the document name).
const IST_OFFSET_MS = 5.5 * 3600_000;
export const OFFER_POOL_DAYS = 14;

/** The first order number of the day OFFER_POOL_DAYS before `now`. */
export function offerPoolStart(now: number): string {
  const day = new Date(now + IST_OFFSET_MS - OFFER_POOL_DAYS * 86_400_000).toISOString().slice(2, 10).replace(/-/g, "");
  return `GV-${day}`;
}
