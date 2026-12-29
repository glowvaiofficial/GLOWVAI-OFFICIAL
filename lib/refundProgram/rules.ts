// The GlowVai Refund Program: pure rules (settings, who may join, the daily count, what may be claimed, what happens next).
// No server imports, so the tests run them directly. Firestore lives in store.ts, private files in media.ts.
//
// The promise: a chosen product that causes a skin reaction is paid back to a customer who followed the rules. Every number
// comes from the settings the owner saves in the admin panel (admin_config/refundProgram). The program is off until then.
// Each enrolment keeps its own copy of the terms, so a later change never alters what a customer already agreed to.
import { createHash } from "node:crypto";

export const DAY_MS = 86_400_000;
const IST_MS = 5.5 * 3_600_000;
type Doc = Record<string, unknown>;

export const PROGRAM_NAME = "Glowvai Refund Program";

// ---- Settings ------------------------------------------------------------------------------------------------------

export interface EligibleItem { id: string; dermApproved: boolean }

export interface ProgramTerms {
  days: number;
  earlyDays: number;
  penaltyAfterMissed: number;
  penaltyPercent: number;
  cancelAfterMissed: number;
  startWithinDays: number;
  claimWithinDays: number;
  autoDeleteDays: number;
  rulesVersion: string;
}

export interface ProgramSettings extends ProgramTerms {
  enabled: boolean;
  products: EligibleItem[];
  categories: EligibleItem[];
  dermApprovedOnly: boolean;
  excludedSkin: string[];
  cartTarget: number;
  maxRefund: number;
  refundsPerPhone: number;
  pilotLimit: number;
  monthlyBudget: number;
  rulesText: string;
}

export const DEFAULT_RULES = [
  "One product in an order can be added, and only products marked for the program.",
  "Take a before scan when the product arrives. The program starts after that scan.",
  "Record a short video in the app every day while you use the product.",
  "Do not start any other new skin product during these days.",
  "If your skin reacts, stop using the product at once and tap Report a reaction.",
  "Our team reviews every request. A skin doctor may look at it too.",
  "Delivery and packing fees are not refundable.",
  "Each phone number can use one refund.",
].join("\n");

const DEFAULTS = {
  days: 21, earlyDays: 2, penaltyAfterMissed: 1, penaltyPercent: 50, cancelAfterMissed: 3, startWithinDays: 3, claimWithinDays: 7, autoDeleteDays: 7,
  cartTarget: 1000, maxRefund: 1000, refundsPerPhone: 1, pilotLimit: 50, monthlyBudget: 0,
};

const whole = (v: unknown, fallback: number, min: number, max: number): number =>
  typeof v === "number" && Number.isFinite(v) && v >= min && v <= max ? Math.floor(v) : fallback;
const ID = /^[A-Za-z0-9 &_-]{1,80}$/;

function itemsOf(raw: unknown): EligibleItem[] {
  const out = new Map<string, EligibleItem>();
  for (const x of Array.isArray(raw) ? raw.slice(0, 500) : []) {
    const id = String((x as Doc | null)?.id ?? "");
    if (ID.test(id)) out.set(id, { id, dermApproved: (x as Doc).dermApproved === true });
  }
  return [...out.values()];
}

/** The saved settings. Anything missing or out of range falls back to the default; a missing document means the program is off. */
export function readSettings(raw: unknown): ProgramSettings {
  const d = (raw && typeof raw === "object" ? raw : {}) as Doc;
  const n = (k: keyof typeof DEFAULTS, min: number, max: number) => whole(d[k], DEFAULTS[k], min, max);
  const rulesText = typeof d.rulesText === "string" && d.rulesText.trim() ? d.rulesText.trim().slice(0, 4000) : DEFAULT_RULES;
  const cancelAfterMissed = n("cancelAfterMissed", 1, 60);
  const settings = {
    enabled: d.enabled === true,
    products: itemsOf(d.products),
    categories: itemsOf(d.categories),
    dermApprovedOnly: d.dermApprovedOnly !== false,
    excludedSkin: Array.isArray(d.excludedSkin) ? d.excludedSkin.filter((x): x is string => typeof x === "string").map((x) => x.toLowerCase()).slice(0, 10) : ["sensitive"],
    cartTarget: n("cartTarget", 0, 100_000),
    maxRefund: n("maxRefund", 1, 100_000),
    refundsPerPhone: n("refundsPerPhone", 1, 20),
    pilotLimit: n("pilotLimit", 0, 1_000_000),
    monthlyBudget: n("monthlyBudget", 0, 10_000_000),
    days: n("days", 1, 60),
    earlyDays: n("earlyDays", 0, 30),
    penaltyAfterMissed: n("penaltyAfterMissed", 1, 60),
    penaltyPercent: n("penaltyPercent", 0, 100),
    cancelAfterMissed,
    startWithinDays: n("startWithinDays", 1, 30),
    claimWithinDays: n("claimWithinDays", 1, 60),
    autoDeleteDays: n("autoDeleteDays", 1, 90),
    rulesText,
  };
  // The version covers the words and every number the customer agrees to.
  const agreed = [rulesText, settings.days, settings.earlyDays, settings.penaltyAfterMissed, settings.penaltyPercent, cancelAfterMissed, settings.startWithinDays, settings.claimWithinDays, settings.autoDeleteDays, settings.maxRefund];
  return { ...settings, rulesVersion: createHash("sha256").update(JSON.stringify(agreed)).digest("hex").slice(0, 12) };
}

export const termsOf = (s: ProgramSettings): ProgramTerms => ({
  days: s.days, earlyDays: s.earlyDays, penaltyAfterMissed: s.penaltyAfterMissed, penaltyPercent: s.penaltyPercent, cancelAfterMissed: s.cancelAfterMissed,
  startWithinDays: s.startWithinDays, claimWithinDays: s.claimWithinDays, autoDeleteDays: s.autoDeleteDays, rulesVersion: s.rulesVersion,
});

/** Marked by the owner, itself or through its category (and checked by the dermatologist when the owner asks for that). */
export function productEligible(s: ProgramSettings, product: { id: string; category: string }): boolean {
  const ok = (i: EligibleItem | undefined) => !!i && (i.dermApproved || !s.dermApprovedOnly);
  return ok(s.products.find((p) => p.id === product.id)) || ok(s.categories.find((c) => c.id.toLowerCase() === product.category.toLowerCase()));
}

// ---- Skin ----------------------------------------------------------------------------------------------------------

/** What the latest scan and the customer's own answers say. The scan has no "sensitive" type, so a high redness reading counts as it. */
export interface SkinFacts {
  skinType: string;
  concerns: { key: string; score: number }[];
  scannedAt: number;
  /** Skin types and concerns the customer chose themselves (skin survey, profile). */
  declared: string[];
}

export const REDNESS_HIGH = 0.8;
export const SCAN_MAX_AGE_DAYS = 90;

export function skinTags(f: SkinFacts): string[] {
  const tags = new Set([f.skinType.toLowerCase()]);
  if (f.concerns.some((c) => (c.key === "signal_redness" || c.key === "redness") && c.score >= REDNESS_HIGH)) tags.add("sensitive");
  for (const d of f.declared) {
    const t = d.toLowerCase();
    tags.add(/sensitiv/.test(t) ? "sensitive" : t);
  }
  return [...tags];
}

// ---- Who may join --------------------------------------------------------------------------------------------------

export type Blocked = "OFF" | "PILOT_FULL" | "BUDGET_USED" | "PHONE_NEEDED" | "PHONE_USED" | "SCAN_NEEDED" | "SKIN_EXCLUDED" | "PRODUCT_NOT_ELIGIBLE" | "BELOW_TARGET";

export interface JoinFacts {
  settings: ProgramSettings;
  /** Orders enrolled so far (a cancelled order gives its place back). */
  enrolled: number;
  /** Rupees approved this calendar month. */
  approvedThisMonth: number;
  hasPhone: boolean;
  /** Refunds used, plus programs still running, on this phone number or this phone. */
  usesOnPhone: number;
  skin: SkinFacts | null;
  /** The product to add; null asks only whether the option may be shown at all. */
  product: { id: string; category: string } | null;
  /** The items after discounts, without delivery, packing or tip; null leaves the target out of the check. */
  cartValue: number | null;
  now: number;
}

export function whyNot(f: JoinFacts): Blocked | null {
  const s = f.settings;
  if (!s.enabled) return "OFF";
  if (f.enrolled >= s.pilotLimit) return "PILOT_FULL";
  if (f.approvedThisMonth >= s.monthlyBudget) return "BUDGET_USED";
  if (!f.hasPhone) return "PHONE_NEEDED";
  if (f.usesOnPhone >= s.refundsPerPhone) return "PHONE_USED";
  if (!f.skin || f.now - f.skin.scannedAt > SCAN_MAX_AGE_DAYS * DAY_MS) return "SCAN_NEEDED";
  if (skinTags(f.skin).some((t) => s.excludedSkin.includes(t))) return "SKIN_EXCLUDED";
  if (f.product && !productEligible(s, f.product)) return "PRODUCT_NOT_ELIGIBLE";
  if (f.cartValue !== null && f.cartValue < s.cartTarget) return "BELOW_TARGET";
  return null;
}

export const BLOCKED_TEXT: Record<Blocked, string> = {
  OFF: "The Glowvai Refund Program is not available right now.",
  PILOT_FULL: "The Glowvai Refund Program is not available right now.",
  BUDGET_USED: "The Glowvai Refund Program is not available right now.",
  PHONE_NEEDED: "Sign in with your mobile number to use the Glowvai Refund Program.",
  PHONE_USED: "This mobile number has already used the Glowvai Refund Program.",
  SCAN_NEEDED: "Take a skin scan first to use the Glowvai Refund Program.",
  SKIN_EXCLUDED: "The Glowvai Refund Program is not available for this order.",
  PRODUCT_NOT_ELIGIBLE: "This product is not part of the Glowvai Refund Program.",
  BELOW_TARGET: "Your bag is below the amount needed for the Glowvai Refund Program.",
};

/** What the customer paid for ONE piece of the product: its share of the coupon is taken off. Never more than the cap. */
export function refundableFor(line: { totalPrice: number; quantity: number }, itemTotal: number, discount: number, maxRefund: number): number {
  if (!(line.quantity > 0) || !(line.totalPrice > 0) || !(itemTotal > 0)) return 0;
  const share = line.totalPrice * (1 - Math.min(1, Math.max(0, discount) / itemTotal));
  return Math.max(0, Math.min(maxRefund, Math.floor(share / line.quantity)));
}

// ---- The enrolment -------------------------------------------------------------------------------------------------

export const ENROLMENT_STATUSES = ["WAITING_DELIVERY", "BEFORE_SCAN", "ACTIVE", "CLAIMED", "COMPLETED", "CANCELLED", "EXPIRED", "ORDER_CANCELLED"] as const;
export type EnrolmentStatus = (typeof ENROLMENT_STATUSES)[number];
export const OPEN_STATUSES: readonly EnrolmentStatus[] = ["WAITING_DELIVERY", "BEFORE_SCAN", "ACTIVE", "CLAIMED"];

export interface Enrolment {
  id: string;
  uid: string;
  orderId: string;
  productId: string;
  productName: string;
  brand: string;
  imageUrl: string;
  refundable: number;
  terms: ProgramTerms;
  status: EnrolmentStatus;
  reminderMinute: number;
  createdAt: number;
  deliveredAt: number | null;
  /** When the before scan was accepted: day 0. */
  startAt: number | null;
  beforeScan: Doc | null;
  afterScan: Doc | null;
  daysUploaded: number[];
  daysMissed: number;
  currentRefundPercent: number;
  reactionAt: number | null;
  refundUsed: boolean;
  closedAt: number | null;
  mediaDeleteAt: number | null;
  mediaDeletedAt: number | null;
}

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const str = (v: unknown, n = 200): string => (typeof v === "string" ? v.slice(0, n) : "");

export function readEnrolment(id: string, d: Doc): Enrolment {
  const t = (d.terms ?? {}) as Doc;
  const base = readSettings(t);
  return {
    id, uid: str(d.uid, 128), orderId: str(d.orderId, 60), productId: str(d.productId, 80), productName: str(d.productName), brand: str(d.brand, 80), imageUrl: str(d.imageUrl, 800),
    refundable: num(d.refundable) ?? 0,
    terms: { ...termsOf(base), rulesVersion: str(t.rulesVersion, 40) },
    status: (ENROLMENT_STATUSES as readonly string[]).includes(String(d.status)) ? (d.status as EnrolmentStatus) : "WAITING_DELIVERY",
    reminderMinute: reminderMinuteOf(d.reminderMinute),
    createdAt: num(d.createdAt) ?? 0, deliveredAt: num(d.deliveredAt), startAt: num(d.startAt),
    beforeScan: d.beforeScan && typeof d.beforeScan === "object" ? (d.beforeScan as Doc) : null,
    afterScan: d.afterScan && typeof d.afterScan === "object" ? (d.afterScan as Doc) : null,
    daysUploaded: Array.isArray(d.daysUploaded) ? [...new Set(d.daysUploaded.filter((x): x is number => Number.isInteger(x) && x >= 1 && x <= 60))].sort((a, b) => a - b) : [],
    daysMissed: num(d.daysMissed) ?? 0, currentRefundPercent: num(d.currentRefundPercent) ?? 100,
    reactionAt: num(d.reactionAt), refundUsed: d.refundUsed === true,
    closedAt: num(d.closedAt), mediaDeleteAt: num(d.mediaDeleteAt), mediaDeletedAt: num(d.mediaDeletedAt),
  };
}

// Reminder times: half hours from 08:00 to 21:30 (minutes after midnight, India time). 20:00 unless the customer picks another.
export const DEFAULT_REMINDER = 20 * 60;
/** The last call, two hours before midnight. */
export const LAST_CALL = 22 * 60;
export const isReminderMinute = (v: unknown): v is number => Number.isInteger(v) && (v as number) % 30 === 0 && (v as number) >= 8 * 60 && (v as number) <= 21 * 60 + 30;
const reminderMinuteOf = (v: unknown): number => (isReminderMinute(v) ? v : DEFAULT_REMINDER);

/** Calendar day number in India, so "today" changes at midnight there. */
export const dayNumber = (ms: number): number => Math.floor((ms + IST_MS) / DAY_MS);
const atMinute = (day: number, minute: number): number => day * DAY_MS - IST_MS + minute * 60_000;

export interface Progress {
  /** 0 on the day of the before scan, then 1, 2, 3… May pass the last day. */
  today: number;
  missed: number[];
  percent: number;
  cancelled: boolean;
  uploadedToday: boolean;
}

/** The count at a moment. It stops at the moment a reaction was reported: nobody has to keep using the product. */
export function progressAt(e: Pick<Enrolment, "startAt" | "daysUploaded" | "terms" | "reactionAt">, now: number): Progress {
  if (e.startAt === null) return { today: 0, missed: [], percent: 100, cancelled: false, uploadedToday: false };
  const at = e.reactionAt !== null ? Math.min(now, e.reactionAt) : now;
  const today = Math.max(0, dayNumber(at) - dayNumber(e.startAt));
  const missed: number[] = [];
  for (let d = 1; d <= Math.min(today - 1, e.terms.days); d++) if (!e.daysUploaded.includes(d)) missed.push(d);
  const cancelled = missed.length >= e.terms.cancelAfterMissed;
  const percent = cancelled ? 0 : missed.length >= e.terms.penaltyAfterMissed ? 100 - e.terms.penaltyPercent : 100;
  return { today, missed, percent, cancelled, uploadedToday: e.daysUploaded.includes(today) };
}

// ---- What a customer may do now --------------------------------------------------------------------------------------

export type ClaimType = "reaction" | "no_result";
export type No = { ok: false; code: string; error: string };
const no = (code: string, error: string): No => ({ ok: false, code, error });

export function mayRecord(e: Enrolment, now: number): { ok: true; day: number } | No {
  const p = progressAt(e, now);
  if (e.status !== "ACTIVE" || p.cancelled) return no("NOT_ACTIVE", "This program is not running, so there is nothing to record.");
  if (e.reactionAt !== null) return no("REACTION", "You reported a reaction. Do not use the product; no more videos are needed.");
  if (p.today < 1) return no("TOO_EARLY", "Your first daily video is tomorrow.");
  if (p.today > e.terms.days) return no("DAYS_DONE", "All the days are over. Take your after scan next.");
  if (p.uploadedToday) return no("DONE_TODAY", "Today's video is already saved.");
  return { ok: true, day: p.today };
}

export function mayScan(e: Enrolment, which: "before" | "after", now: number): { ok: true } | No {
  if (which === "before") {
    if (e.status !== "BEFORE_SCAN") return no("NOT_NOW", e.status === "WAITING_DELIVERY" ? "The before scan opens when your order is delivered." : "The before scan is already done.");
    return { ok: true };
  }
  const p = progressAt(e, now);
  if (e.status !== "ACTIVE" || p.cancelled || e.reactionAt !== null) return no("NOT_NOW", "The after scan is not needed now.");
  if (e.afterScan) return no("DONE", "Your after scan is already saved.");
  if (p.today < e.terms.days) return no("TOO_EARLY", `The after scan opens on day ${e.terms.days}.`);
  return { ok: true };
}

/** A reaction can be reported and claimed from the first day, also in the early days; "no result" only after the last day. */
export function mayClaim(e: Enrolment, type: ClaimType, now: number): { ok: true; percent: number; early: boolean } | No {
  if (e.status === "CLAIMED") return no("ALREADY", "You have already sent a claim for this program.");
  if (e.status !== "ACTIVE") return no("NOT_ACTIVE", e.status === "BEFORE_SCAN" ? "Take your before scan first." : "This program is closed.");
  const p = progressAt(e, now);
  if (p.cancelled) return no("NOT_ACTIVE", `${e.terms.cancelAfterMissed} days were missed, so this program is closed.`);
  if (type === "reaction") {
    if (e.reactionAt === null) return no("REPORT_FIRST", "Tap Report a reaction first.");
    return { ok: true, percent: p.percent, early: p.today <= e.terms.earlyDays };
  }
  if (e.reactionAt !== null) return no("REACTION", "You reported a reaction. Send that claim.");
  if (p.today < e.terms.days || (p.today === e.terms.days && !p.uploadedToday)) return no("TOO_EARLY", `You can send this claim on day ${e.terms.days}, after that day's video.`);
  if (!e.afterScan) return no("AFTER_SCAN", "Take your after scan first.");
  return { ok: true, percent: p.percent, early: false };
}

// ---- Time passing (the scheduled job) --------------------------------------------------------------------------------

export type ProgramNotice =
  | "refund_program_joined" | "refund_program_before_scan" | "refund_program_daily" | "refund_program_last_call" | "refund_program_missed"
  | "refund_program_cancelled" | "refund_program_reaction" | "refund_program_finish" | "refund_program_claim" | "refund_program_media_deleted";

export interface Step {
  patch: Partial<Enrolment>;
  /** `step` makes each one go out once, however often the job runs. */
  notices: { type: ProgramNotice; step: string }[];
  deleteMedia: boolean;
}

export const closePatch = (e: Pick<Enrolment, "terms">, status: EnrolmentStatus, now: number): Partial<Enrolment> => ({ status, closedAt: now, mediaDeleteAt: now + e.terms.autoDeleteDays * DAY_MS });

/** What is due for one enrolment at this moment. Running it twice changes nothing more. */
export function advance(e: Enrolment, now: number): Step {
  const step: Step = { patch: {}, notices: [], deleteMedia: false };
  if (e.closedAt !== null) {
    step.deleteMedia = e.mediaDeleteAt !== null && now >= e.mediaDeleteAt && e.mediaDeletedAt === null;
    return step;
  }
  const minute = Math.floor((now + IST_MS - dayNumber(now) * DAY_MS) / 60_000);
  if (e.status === "BEFORE_SCAN" && e.deliveredAt !== null) {
    const since = dayNumber(now) - dayNumber(e.deliveredAt);
    if (now >= e.deliveredAt + e.terms.startWithinDays * DAY_MS) step.patch = closePatch(e, "EXPIRED", now);
    else if (since > 0 && minute >= e.reminderMinute) step.notices.push({ type: "refund_program_before_scan", step: `before-${since}` });
    return step;
  }
  if (e.status !== "ACTIVE") return step;
  if (e.reactionAt !== null) {
    if (now >= e.reactionAt + e.terms.claimWithinDays * DAY_MS) step.patch = closePatch(e, "EXPIRED", now);
    return step;
  }
  const p = progressAt(e, now);
  if (p.missed.length > e.daysMissed) {
    step.patch = { daysMissed: p.missed.length, currentRefundPercent: p.percent };
    if (!p.cancelled) step.notices.push({ type: "refund_program_missed", step: `missed-${p.missed.length}` });
  }
  if (p.cancelled) {
    step.patch = { ...step.patch, ...closePatch(e, "CANCELLED", now) };
    step.notices.push({ type: "refund_program_cancelled", step: "cancelled" });
    return step;
  }
  if (p.today >= 1 && p.today <= e.terms.days && !p.uploadedToday) {
    if (minute >= LAST_CALL) step.notices.push({ type: "refund_program_last_call", step: `last-${p.today}` });
    else if (minute >= e.reminderMinute) step.notices.push({ type: "refund_program_daily", step: `daily-${p.today}` });
  }
  if (p.today > e.terms.days || (p.today === e.terms.days && p.uploadedToday)) step.notices.push({ type: "refund_program_finish", step: "finish" });
  if (p.today > e.terms.days + e.terms.claimWithinDays) step.patch = { ...step.patch, ...closePatch(e, "COMPLETED", now) };
  return step;
}

/** When the job must look at this enrolment again; null when nothing will ever be due. */
export function nextLookAt(e: Enrolment, now: number): number | null {
  if (e.closedAt !== null) return e.mediaDeletedAt === null ? e.mediaDeleteAt : null;
  if (e.status === "WAITING_DELIVERY") return now + 3 * 3_600_000;
  if (e.status === "CLAIMED") return null;
  const today = dayNumber(now);
  const times = [atMinute(today, e.reminderMinute), atMinute(today, LAST_CALL), atMinute(today + 1, 5)].filter((t) => t > now);
  if (e.status === "BEFORE_SCAN" && e.deliveredAt !== null) times.push(e.deliveredAt + e.terms.startWithinDays * DAY_MS);
  if (e.reactionAt !== null) times.push(e.reactionAt + e.terms.claimWithinDays * DAY_MS);
  return Math.max(now + 60_000, Math.min(...times));
}

// ---- Requests ------------------------------------------------------------------------------------------------------

export interface JoinRequest { productId: string; rulesVersion: string; reminderMinute: number; skin: SkinFacts }

const PRODUCT = /^[A-Za-z0-9_-]{1,80}$/;

export function parseSkin(raw: unknown, now: number): SkinFacts | null {
  if (!raw || typeof raw !== "object") return null;
  const d = raw as Doc;
  const skinType = str(d.skinType, 20).toLowerCase();
  const scannedAt = num(d.scannedAt);
  if (!/^[a-z]{3,20}$/.test(skinType) || scannedAt === null || scannedAt > now + 60_000 || !Array.isArray(d.concerns) || d.concerns.length > 20) return null;
  const concerns: SkinFacts["concerns"] = [];
  for (const c of d.concerns) {
    const key = str((c as Doc | null)?.key, 40);
    const score = num((c as Doc | null)?.score);
    if (!/^[a-z_]{2,40}$/.test(key) || score === null || score < 0 || score > 1) return null;
    concerns.push({ key, score });
  }
  const declared = Array.isArray(d.declared) ? d.declared.filter((x): x is string => typeof x === "string").map((x) => x.slice(0, 40)).slice(0, 12) : [];
  return { skinType, concerns, scannedAt: Math.round(scannedAt), declared };
}

/** The refundProgram part of an order. Left out: null. Present but wrong: an error, so nobody thinks they joined when they did not. */
export function parseJoin(raw: unknown, now: number): { ok: true; value: JoinRequest | null } | { ok: false; error: string } {
  if (raw === undefined || raw === null) return { ok: true, value: null };
  const d = (typeof raw === "object" ? raw : {}) as Doc;
  const productId = str(d.productId, 100);
  if (!PRODUCT.test(productId)) return { ok: false, error: "Choose the product for the Glowvai Refund Program." };
  if (d.agreed !== true || !/^[a-f0-9]{12}$/.test(str(d.rulesVersion, 40))) return { ok: false, error: "Read and agree to the Refund Program rules first." };
  const skin = parseSkin(d.skin, now);
  if (!skin) return { ok: false, error: BLOCKED_TEXT.SCAN_NEEDED };
  return { ok: true, value: { productId, rulesVersion: str(d.rulesVersion, 40), reminderMinute: reminderMinuteOf(d.reminderMinute), skin } };
}

export const PAYOUTS = ["ORIGINAL", "UPI", "BANK", "WALLET"] as const;
export type PayoutMethod = (typeof PAYOUTS)[number];
export interface Payout { method: PayoutMethod; upiId?: string; accountName?: string; accountNumber?: string; ifsc?: string }

export const REACTION_PHOTOS = 3;

export interface ClaimRequest { type: ClaimType; description: string; payout: Payout }

export function parsePayout(raw: unknown, paidOnline: boolean): { ok: true; value: Payout } | { ok: false; error: string } {
  const d = (raw && typeof raw === "object" ? raw : {}) as Doc;
  const method = d.method as PayoutMethod;
  if (!PAYOUTS.includes(method)) return { ok: false, error: "Choose how you want the refund." };
  if (method === "ORIGINAL") return paidOnline ? { ok: true, value: { method } } : { ok: false, error: "This order was paid in cash. Choose UPI, bank account or GlowVai Money." };
  if (method === "WALLET") return { ok: true, value: { method } };
  if (method === "UPI") {
    const upiId = str(d.upiId, 80).trim();
    return /^[A-Za-z0-9._-]{2,50}@[A-Za-z][A-Za-z0-9]{1,30}$/.test(upiId) ? { ok: true, value: { method, upiId } } : { ok: false, error: "Enter a valid UPI ID." };
  }
  const accountName = str(d.accountName, 80).replace(/\s+/g, " ").trim();
  const accountNumber = str(d.accountNumber, 30).replace(/\s/g, "");
  const ifsc = str(d.ifsc, 20).trim().toUpperCase();
  if (accountName.length < 2) return { ok: false, error: "Enter the account holder's name." };
  if (!/^\d{9,18}$/.test(accountNumber)) return { ok: false, error: "Enter a valid account number." };
  if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc)) return { ok: false, error: "Enter a valid IFSC code." };
  return { ok: true, value: { method, accountName, accountNumber, ifsc } };
}

export function parseClaim(raw: unknown, paidOnline: boolean): { ok: true; value: ClaimRequest } | { ok: false; error: string } {
  const d = (raw && typeof raw === "object" ? raw : {}) as Doc;
  if (d.type !== "reaction" && d.type !== "no_result") return { ok: false, error: "Choose what happened." };
  // eslint-disable-next-line no-control-regex
  const description = str(d.description, 1200).replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim();
  if (description.length < 10) return { ok: false, error: "Tell us a little more (at least 10 characters)." };
  if (description.length > 1000) return { ok: false, error: "Keep it to 1000 characters." };
  const payout = parsePayout(d.payout, paidOnline);
  if (!payout.ok) return payout;
  return { ok: true, value: { type: d.type, description, payout: payout.value } };
}

// ---- Private files --------------------------------------------------------------------------------------------------

export const MIN_VIDEO_MS = 3_000;
export const MAX_VIDEO_MS = 11_000;
export const VIDEO_TYPE = "video/mp4";
export const PHOTO_TYPE = "image/jpeg";
export const MAX_VIDEO_BYTES = 25 * 1024 * 1024;
export const MAX_PHOTO_BYTES = 6 * 1024 * 1024;

/** The place a file takes: "video" (today's), "before", "after", or a reaction photo "r1" to "r3". */
export type Slot = "video" | "before" | "after" | "r1" | "r2" | "r3";
export const isSlot = (v: unknown): v is Slot => typeof v === "string" && ["video", "before", "after", "r1", "r2", "r3"].includes(v);

/** Things a reviewer should look at. Nothing here refuses an upload. */
export function videoFlags(v: { durationMs: number; md5: string }, others: readonly { md5: string }[]): string[] {
  const flags: string[] = [];
  if (v.durationMs < MIN_VIDEO_MS) flags.push("TOO_SHORT");
  if (v.md5 && others.some((o) => o.md5 === v.md5)) flags.push("REPEATED");
  return flags;
}

// ---- What the customer sees ------------------------------------------------------------------------------------------

export const CLAIM_STATUSES = ["SUBMITTED", "UNDER_REVIEW", "APPROVED", "STORE_CREDIT", "REPLACED", "REJECTED", "PAID"] as const;

export function claimView(d: Doc | undefined) {
  if (!d) return null;
  const status = (CLAIM_STATUSES as readonly string[]).includes(String(d.status)) ? String(d.status) : "SUBMITTED";
  const decided = status !== "SUBMITTED" && status !== "UNDER_REVIEW";
  return {
    status, type: d.type === "no_result" ? "no_result" : "reaction", createdAt: num(d.createdAt) ?? 0,
    amount: decided && status !== "REJECTED" ? num(d.amount) : null,
    percent: decided && status !== "REJECTED" ? num(d.decidedPercent) : null,
    reason: status === "REJECTED" ? str(d.customerReason, 500) || null : null,
    paidAt: num(d.paidAt), transactionId: status === "PAID" ? str(d.transactionId, 80) || null : null,
    replacement: status === "REPLACED" ? str(d.replacementName) || null : null,
  };
}

export function enrolmentView(e: Enrolment, now: number, claim: Doc | undefined, files: { slot: string; at: number }[] = []) {
  const p = progressAt(e, now);
  const record = mayRecord(e, now);
  return {
    id: e.id, orderId: e.orderId, productId: e.productId, productName: e.productName, brand: e.brand, imageUrl: e.imageUrl,
    status: e.status === "ACTIVE" && p.cancelled ? "CANCELLED" : e.status,
    refundable: e.refundable, percent: e.status === "CANCELLED" ? 0 : p.percent, refundNow: e.status === "CANCELLED" ? 0 : Math.floor((e.refundable * p.percent) / 100),
    days: e.terms.days, today: p.today, daysUploaded: e.daysUploaded, daysMissed: p.missed, cancelAfterMissed: e.terms.cancelAfterMissed, earlyDays: e.terms.earlyDays,
    reminderMinute: e.reminderMinute, deliveredAt: e.deliveredAt, startAt: e.startAt, startBy: e.status === "BEFORE_SCAN" && e.deliveredAt !== null ? e.deliveredAt + e.terms.startWithinDays * DAY_MS : null,
    reactionAt: e.reactionAt, canRecord: record.ok, canBeforeScan: mayScan(e, "before", now).ok, canAfterScan: mayScan(e, "after", now).ok,
    canReport: e.status === "ACTIVE" && !p.cancelled && e.reactionAt === null,
    canClaimReaction: mayClaim(e, "reaction", now).ok, canClaimNoResult: mayClaim(e, "no_result", now).ok,
    early: p.today <= e.terms.earlyDays, claim: claimView(claim), files, autoDeleteDays: e.terms.autoDeleteDays, deleteOn: e.mediaDeleteAt, deletedOn: e.mediaDeletedAt, createdAt: e.createdAt,
  };
}

/** One-way key for a phone number or a device: the same phone is recognised without keeping the number here. */
export const useKey = (kind: "phone" | "device", value: string): string => createHash("sha256").update(`refund-program\n${kind}\n${value}`).digest("hex").slice(0, 40);

export const monthKey = (ms: number): string => new Date(ms + IST_MS).toISOString().slice(0, 7);
