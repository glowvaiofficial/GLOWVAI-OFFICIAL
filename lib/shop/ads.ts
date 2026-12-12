// Sponsored slots. Pure rules, no database access. A campaign is only ever shown in a clearly labelled "Sponsored"
// slot; it never feeds recommendation or search ranking. Only aggregate daily counters are kept, never a person.
export const AD_PLACEMENTS = ["home", "category", "search"] as const;
export type AdPlacement = (typeof AD_PLACEMENTS)[number];
export const AD_TARGET_KINDS = ["product", "brand", "category"] as const;
export type AdTargetKind = (typeof AD_TARGET_KINDS)[number];
export const AD_STATUSES = ["ACTIVE", "PAUSED", "ENDED"] as const;
export type AdStatus = (typeof AD_STATUSES)[number];

export interface AdCampaign {
  id: string;
  title: string;
  body: string;
  imageUrl: string;
  target: { kind: AdTargetKind; value: string };
  placement: AdPlacement;
  status: AdStatus;
  startsAt: number; // epoch ms
  endsAt: number; // epoch ms
  dailyImpressionCap: number; // 0 = no cap
}

// What a customer is allowed to see: no status, cap or schedule fields.
export interface PublicAd {
  id: string;
  title: string;
  body: string;
  imageUrl: string;
  target: { kind: AdTargetKind; value: string };
  placement: AdPlacement;
  label: "Sponsored";
}

export const MAX_ADS_PER_SLOT = 3;
const ID_RE = /^[A-Za-z0-9_-]{1,100}$/;

export function isValidCampaignId(v: unknown): v is string {
  return typeof v === "string" && ID_RE.test(v);
}

function millis(v: unknown): number {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (v && typeof v === "object") {
    const o = v as { toMillis?: () => number; _seconds?: number; seconds?: number };
    if (typeof o.toMillis === "function") {
      const n = o.toMillis();
      return Number.isFinite(n) ? n : 0;
    }
    const s = o._seconds ?? o.seconds;
    if (typeof s === "number" && Number.isFinite(s)) return s * 1000;
  }
  return 0;
}

export function isHttpsUrl(v: unknown): v is string {
  if (typeof v !== "string" || v.length > 1000) return false;
  try {
    return new URL(v).protocol === "https:";
  } catch {
    return false;
  }
}

// Reads a stored document defensively. Returns null when it cannot be a usable campaign.
export function cleanCampaign(id: string, raw: unknown): AdCampaign | null {
  if (!isValidCampaignId(id) || !raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const title = typeof r.title === "string" ? r.title.trim() : "";
  const body = typeof r.body === "string" ? r.body.trim() : "";
  if (!title || title.length > 60 || body.length > 120) return null;
  if (!isHttpsUrl(r.imageUrl)) return null;
  const t = r.target as { kind?: unknown; value?: unknown } | undefined;
  const kind = AD_TARGET_KINDS.find((k) => k === t?.kind);
  const value = typeof t?.value === "string" ? t.value.trim() : "";
  if (!kind || !value || value.length > 140) return null;
  const placement = AD_PLACEMENTS.find((p) => p === r.placement);
  const status = AD_STATUSES.find((s) => s === r.status);
  if (!placement || !status) return null;
  const cap = Math.floor(Number(r.dailyImpressionCap));
  return {
    id,
    title,
    body,
    imageUrl: r.imageUrl,
    target: { kind, value },
    placement,
    status,
    startsAt: millis(r.startsAt),
    endsAt: millis(r.endsAt),
    dailyImpressionCap: Number.isFinite(cap) && cap > 0 ? Math.min(cap, 100_000_000) : 0,
  };
}

// Live means ACTIVE and inside its window. A window with no end (endsAt 0) runs until it is paused or ended.
export function isLive(c: AdCampaign, now: number): boolean {
  if (c.status !== "ACTIVE") return false;
  if (c.startsAt > now) return false;
  if (c.endsAt > 0 && c.endsAt <= now) return false;
  return true;
}

// yyyymmdd in UTC.
export function adDayKey(now: number): string {
  const d = new Date(now);
  return `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, "0")}${String(d.getUTCDate()).padStart(2, "0")}`;
}

export function counterId(campaignId: string, now: number): string {
  return `${campaignId}__${adDayKey(now)}`;
}

export function capReached(c: AdCampaign, impressionsToday: number): boolean {
  return c.dailyImpressionCap > 0 && impressionsToday >= c.dailyImpressionCap;
}

export function toPublicAd(c: AdCampaign): PublicAd {
  return { id: c.id, title: c.title, body: c.body, imageUrl: c.imageUrl, target: c.target, placement: c.placement, label: "Sponsored" };
}

export function parsePlacement(v: unknown): AdPlacement | null {
  return AD_PLACEMENTS.find((p) => p === v) ?? null;
}

export function parseEvent(raw: unknown): { campaignId: string; kind: "impression" | "click" } | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (!isValidCampaignId(r.campaignId)) return null;
  if (r.kind !== "impression" && r.kind !== "click") return null;
  return { campaignId: r.campaignId, kind: r.kind };
}
