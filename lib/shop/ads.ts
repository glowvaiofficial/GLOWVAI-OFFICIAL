// Sponsored slots. Pure rules, no database access. A campaign is only ever shown in a clearly labelled "Sponsored"
// slot; it never feeds recommendation or search ranking. Only aggregate daily counters are kept, never a person.
export const AD_PLACEMENTS = ["home", "category", "search"] as const;
export type AdPlacement = (typeof AD_PLACEMENTS)[number];
export const AD_TARGET_KINDS = ["product", "brand", "category"] as const;
export type AdTargetKind = (typeof AD_TARGET_KINDS)[number];
export const AD_STATUSES = ["ACTIVE", "PAUSED", "ENDED"] as const;
export type AdStatus = (typeof AD_STATUSES)[number];

// Who pays for a campaign. Bookkeeping for admin reads only: it never affects serving, ranking or payouts, and it is
// never part of PublicAd. Missing or unknown stored values read as SPONSORED.
export const AD_FUNDINGS = ["SPONSORED", "GLOWVAI_FUNDED", "BRAND_FUNDED"] as const;
export type AdFunding = (typeof AD_FUNDINGS)[number];
export const DEFAULT_AD_FUNDING: AdFunding = "SPONSORED";

/** Strict check for writers (admin tools): undefined means "use the default"; anything else must be an exact value. */
export function parseFunding(v: unknown): AdFunding | null | undefined {
  if (v === undefined) return undefined;
  return AD_FUNDINGS.find((f) => f === v) ?? null;
}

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
  // Optional, all neutral when missing: 0 = unlimited, [] = shown everywhere.
  dailyImpressionBudget: number;
  dailyClickBudget: number;
  cities: string[]; // lower-case, trimmed
  conversionCount: number; // running total, only ever increased by the event route
  funding: AdFunding; // admin-facing only; never in PublicAd, never used for ranking or payouts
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
export const MAX_AD_CITIES = 50;
const BUDGET_MAX = 100_000_000;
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
  const budget = (v: unknown) => {
    const n = Math.floor(Number(v));
    return Number.isFinite(n) && n > 0 ? Math.min(n, BUDGET_MAX) : 0;
  };
  const conv = Math.floor(Number(r.conversionCount));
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
    dailyImpressionBudget: budget(r.dailyImpressionBudget),
    dailyClickBudget: budget(r.dailyClickBudget),
    cities: cleanCities(r.cities),
    conversionCount: Number.isFinite(conv) && conv > 0 ? conv : 0,
    funding: AD_FUNDINGS.find((f) => f === r.funding) ?? DEFAULT_AD_FUNDING,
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

export function cleanCities(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  const out = new Set<string>();
  for (const c of v) {
    const t = typeof c === "string" ? normCity(c) : "";
    if (t && t.length <= 60) out.add(t);
    if (out.size >= MAX_AD_CITIES) break;
  }
  return [...out];
}

export function normCity(v: unknown): string {
  return typeof v === "string" ? v.trim().toLowerCase().replace(/\s+/g, " ") : "";
}

/** City targeting: filters only when the campaign lists cities AND the request sent a city. A missing city is still shown. */
export function matchesCity(c: AdCampaign, city: string | null | undefined): boolean {
  if (c.cities.length === 0) return true;
  const want = normCity(city);
  if (!want) return true;
  return c.cities.includes(want);
}

export interface AdToday {
  impressions: number;
  clicks: number;
}

/** True once today's impression budget is used (0 = unlimited). Independent of the older dailyImpressionCap. */
export function impressionBudgetUsed(c: AdCampaign, impressionsToday: number): boolean {
  return c.dailyImpressionBudget > 0 && impressionsToday >= c.dailyImpressionBudget;
}

export function clickBudgetUsed(c: AdCampaign, clicksToday: number): boolean {
  return c.dailyClickBudget > 0 && clicksToday >= c.dailyClickBudget;
}

/** Whether a campaign still needs today's counter document read (any daily limit set). */
export const hasDailyLimit = (c: AdCampaign): boolean => c.dailyImpressionCap > 0 || c.dailyImpressionBudget > 0 || c.dailyClickBudget > 0;

/** Serving rule: old cap, new impression budget and click budget all must have room. */
export function canServe(c: AdCampaign, today: AdToday): boolean {
  return !capReached(c, today.impressions) && !impressionBudgetUsed(c, today.impressions) && !clickBudgetUsed(c, today.clicks);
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

export type AdEventKind = "impression" | "click" | "conversion";

export function parseEvent(raw: unknown): { campaignId: string; kind: AdEventKind } | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (!isValidCampaignId(r.campaignId)) return null;
  if (r.kind !== "impression" && r.kind !== "click" && r.kind !== "conversion") return null;
  return { campaignId: r.campaignId, kind: r.kind };
}
