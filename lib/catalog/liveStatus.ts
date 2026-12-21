// A product is "live" for order, vendor and catalogue paths when it is PUBLISHED (all clients) or PUBLISHED_V2 (imported
// catalogue products, visible only to the GlowVai 2.1 customer app and the vendor app). Old-client surfaces
// (recommendations, flash sales, share pages) deliberately keep the strict `=== "PUBLISHED"` check.
export const LIVE_STATUSES = ["PUBLISHED", "PUBLISHED_V2"] as const;

export const isLiveStatus = (s: unknown): boolean => s === "PUBLISHED" || s === "PUBLISHED_V2";
