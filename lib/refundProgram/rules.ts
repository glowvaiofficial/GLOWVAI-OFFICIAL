// Glowvai Bharosa: pure rules (settings, who may join, the daily count, what may be claimed, what happens next).
// No server imports, so the tests run them directly. Firestore lives in store.ts, private files in media.ts. The code and the
// collections keep their first name, "refund program".
//
// The promise: a ticked product that does not suit a customer who followed the rules is paid back. Every number comes from
// the settings the owner saves in the admin panel (admin_config/refundProgram), and the rules customers read are built from
// those numbers. Each member keeps their own copy of the terms, so a later change never alters what was agreed to.
import { createHash } from "node:crypto";

export const DAY_MS = 86_400_000;
const IST_MS = 5.5 * 3_600_000;
type Doc = Record<string, unknown>;

export const DEFAULT_LABEL = "Glowvai Bharosa";

// ---- Settings ------------------------------------------------------------------------------------------------------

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
  /** The pilot is open: new customers may join. */
  enabled: boolean;
  /** What customers see it called. */
  label: string;
  /** Rupees, once per order, only when the customer adds it. */
  fee: number;
  /** The ticked products. Nothing ticked: customers see nothing of it at all. */
  productIds: string[];
  excludedSkin: string[];
  /** Seats: members who have joined and are not finished, cancelled or refunded. */
  pilotLimit: number;
  monthlyBudget: number;
  /** How a claim is paid. */
  refundMethod: "CASH" | "CREDIT";
  /** The rules, one per line, built from the numbers. */
  rulesText: string;
}

const DEFAULTS = {
  days: 30, earlyDays: 2, penaltyAfterMissed: 1, penaltyPercent: 50, cancelAfterMissed: 3, startWithinDays: 3, claimWithinDays: 7, autoDeleteDays: 7,
  fee: 20, pilotLimit: 50, monthlyBudget: 0,
};

const count = (n: number, one: string): string => `${n} ${one}${n === 1 ? "" : "s"}`;

/** The rules a customer agrees to, in plain words, from the numbers in force. */
export function rulesFor(s: Omit<ProgramSettings, "rulesText" | "rulesVersion">): string {
  return [
    "One product in an order can have it. You choose which one at checkout.",
    ...(s.fee > 0 ? [`It costs ₹${s.fee} for the order, and only when you add it yourself.`] : []),
    `Take a face scan within ${count(s.startWithinDays, "day")} of delivery. Day 1 is the next day.`,
    `Take one photo in the app every day for ${count(s.days, "day")}.`,
    ...(s.earlyDays > 0 ? [`If your skin reacts in the first ${count(s.earlyDays, "day")}, stop using the product and tap Report a reaction.`] : []),
    `${count(s.penaltyAfterMissed, "missed day")} makes the refund ${100 - s.penaltyPercent}% of the product price. ${count(s.cancelAfterMissed, "missed day")} ${s.cancelAfterMissed === 1 ? "cancels" : "cancel"} it.`,
    `If the product does not suit you, ask for your refund from day ${s.days}, within ${count(s.claimWithinDays, "day")}. After a reaction report you also have ${count(s.claimWithinDays, "day")}.`,
    `You get back what you paid for that product, never more. The delivery fee${s.fee > 0 ? ` and the ₹${s.fee}` : ""} are not refunded, unless the whole order is cancelled before delivery.`,
    "Our team checks every request with your photos. A skin doctor may see the photos, without your name.",
    s.refundMethod === "CASH" ? "An approved refund is paid to your UPI, bank account or the way you paid." : "An approved refund is added to your GlowVai Money.",
    `Your photos are deleted ${count(s.autoDeleteDays, "day")} after it closes.`,
  ].join("\n");
}

const whole = (v: unknown, fallback: number, min: number, max: number): number =>
  typeof v === "number" && Number.isFinite(v) && v >= min && v <= max ? Math.floor(v) : fallback;
const PRODUCT = /^[A-Za-z0-9_-]{1,80}$/;

/** Product ids, from a plain list or the older { id } entries. */
function idsOf(raw: unknown): string[] {
  const ids = (Array.isArray(raw) ? raw.slice(0, 2000) : []).map((x) => (typeof x === "string" ? x : String((x as Doc | null)?.id ?? "")));
  return [...new Set(ids.filter((id) => PRODUCT.test(id)))];
}

function labelOf(raw: unknown): string {
  const label = typeof raw === "string" ? raw.replace(/\s+/g, " ").trim() : "";
  return label.length >= 3 && label.length <= 40 && !/insur/i.test(label) ? label : DEFAULT_LABEL;
}

/** The saved settings. Anything missing or out of range falls back to the default; a missing document means nothing is ticked and the pilot is closed. */
export function readSettings(raw: unknown): ProgramSettings {
  const d = (raw && typeof raw === "object" ? raw : {}) as Doc;
  const n = (k: keyof typeof DEFAULTS, min: number, max: number) => whole(d[k], DEFAULTS[k], min, max);
  const settings = {
    enabled: d.enabled === true,
    label: labelOf(d.label),
    fee: n("fee", 0, 1000),
    productIds: idsOf(d.products),
    excludedSkin: Array.isArray(d.excludedSkin) ? d.excludedSkin.filter((x): x is string => typeof x === "string").map((x) => x.toLowerCase()).slice(0, 10) : ["sensitive"],
    pilotLimit: n("pilotLimit", 0, 1_000_000),
    monthlyBudget: n("monthlyBudget", 0, 10_000_000),
    refundMethod: d.refundMethod === "CREDIT" ? ("CREDIT" as const) : ("CASH" as const),
    days: n("days", 1, 60),
    earlyDays: n("earlyDays", 0, 30),
    penaltyAfterMissed: n("penaltyAfterMissed", 1, 60),
    penaltyPercent: n("penaltyPercent", 0, 100),
    cancelAfterMissed: n("cancelAfterMissed", 1, 60),
    startWithinDays: n("startWithinDays", 1, 30),
    claimWithinDays: n("claimWithinDays", 1, 60),
    autoDeleteDays: n("autoDeleteDays", 1, 90),
  };
  // The version covers every word and number the customer agrees to, the fee included.
  const rulesText = rulesFor(settings);
  return { ...settings, rulesText, rulesVersion: createHash("sha256").update(JSON.stringify([settings.label, rulesText])).digest("hex").slice(0, 12) };
}

export const termsOf = (s: ProgramSettings): ProgramTerms => ({
  days: s.days, earlyDays: s.earlyDays, penaltyAfterMissed: s.penaltyAfterMissed, penaltyPercent: s.penaltyPercent, cancelAfterMissed: s.cancelAfterMissed,
  startWithinDays: s.startWithinDays, claimWithinDays: s.claimWithinDays, autoDeleteDays: s.autoDeleteDays, rulesVersion: s.rulesVersion,
});

/** OPEN: may be joined. FULL or CLOSED: the badge stays, and customers can ask to be told when a seat opens. */
export type PilotState = "OPEN" | "FULL" | "CLOSED";
export const pilotState = (s: ProgramSettings, seatsTaken: number, approvedThisMonth: number): PilotState =>
  !s.enabled || approvedThisMonth >= s.monthlyBudget ? "CLOSED" : seatsTaken >= s.pilotLimit ? "FULL" : "OPEN";

/** What every customer app may know: the ticked products, the fee and the rules. No seats, budget or cost. */
export function publicProgram(s: ProgramSettings, state: PilotState) {
  if (s.productIds.length === 0) return null;
  return {
    label: s.label, fee: s.fee, state, productIds: s.productIds, days: s.days, earlyDays: s.earlyDays, penaltyPercent: s.penaltyPercent, penaltyAfterMissed: s.penaltyAfterMissed, cancelAfterMissed: s.cancelAfterMissed,
    startWithinDays: s.startWithinDays, claimWithinDays: s.claimWithinDays, autoDeleteDays: s.autoDeleteDays, refundMethod: s.refundMethod, rulesText: s.rulesText, rulesVersion: s.rulesVersion, reactionPhotos: REACTION_PHOTOS,
  };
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

export type Blocked = "PRODUCT_NOT_ELIGIBLE" | "PHONE_NEEDED" | "SKIN_EXCLUDED" | "PHONE_USED" | "CLOSED" | "FULL";

export interface JoinFacts {
  settings: ProgramSettings;
  /** Seats taken now. */
  seatsTaken: number;
  /** Rupees approved this calendar month. */
  approvedThisMonth: number;
  hasPhone: boolean;
  /** Memberships still running on this phone number or this phone: one at a time. */
  runningOnPhone: number;
  skin: SkinFacts | null;
  /** The product to add; null asks only whether the option may be shown at all. */
  productId: string | null;
}

/** Why not, the personal reasons first: those hide it completely, while a full or closed pilot offers the waiting list. */
export function whyNot(f: JoinFacts): Blocked | null {
  const s = f.settings;
  if (s.productIds.length === 0 || (f.productId !== null && !s.productIds.includes(f.productId))) return "PRODUCT_NOT_ELIGIBLE";
  if (!f.hasPhone) return "PHONE_NEEDED";
  if (f.skin && skinTags(f.skin).some((t) => s.excludedSkin.includes(t))) return "SKIN_EXCLUDED";
  if (f.runningOnPhone > 0) return "PHONE_USED";
  const state = pilotState(s, f.seatsTaken, f.approvedThisMonth);
  return state === "OPEN" ? null : state;
}

export const blockedText = (b: Blocked, label: string): string =>
  ({
    PRODUCT_NOT_ELIGIBLE: `This product is not part of ${label}.`,
    PHONE_NEEDED: `Sign in with your mobile number to add ${label}.`,
    SKIN_EXCLUDED: `${label} is not available for this order.`,
    PHONE_USED: `You already have ${label} running. You can add it again when that one is finished.`,
    CLOSED: `${label} pilot is full. Place the order without it, or wait for a seat.`,
    FULL: `${label} pilot is full. Place the order without it, or wait for a seat.`,
  })[b];

/** What the customer paid for ONE piece of the product: its share of the coupon is taken off. */
export function refundableFor(line: { totalPrice: number; quantity: number }, itemTotal: number, discount: number): number {
  if (!(line.quantity > 0) || !(line.totalPrice > 0) || !(itemTotal > 0)) return 0;
  const share = line.totalPrice * (1 - Math.min(1, Math.max(0, discount) / itemTotal));
  return Math.max(0, Math.floor(share / line.quantity));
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

// Reminder times: half hours from 08:00 to 21:30 (minutes after midnight, India time). 19:00 unless the customer picks another.
export const DEFAULT_REMINDER = 19 * 60;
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
  if (e.status !== "ACTIVE" || p.cancelled) return no("NOT_ACTIVE", "This is not running, so no photo is needed.");
  if (e.reactionAt !== null) return no("REACTION", "You reported a reaction. Do not use the product; no more photos are needed.");
  if (p.today < 1) return no("TOO_EARLY", "Your first daily photo is tomorrow.");
  if (p.today > e.terms.days) return no("DAYS_DONE", "All the days are over.");
  if (p.uploadedToday) return no("DONE_TODAY", "Today's photo is already saved.");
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

/** A reaction is reported in the early days only; after them the customer is told to stop and to ask our team. */
export function mayReport(e: Enrolment, now: number): { ok: true } | No {
  if (e.status === "BEFORE_SCAN") return no("NOT_ACTIVE", "Stop using the product now. The before scan was not taken, so this has not started. Our team can still help you: open Help.");
  const p = progressAt(e, now);
  if (e.status !== "ACTIVE" || p.cancelled) return no("NOT_ACTIVE", "This is closed. Stop using the product, and open Help if you need us.");
  if (p.today > e.terms.earlyDays) return no("TOO_LATE", `A reaction can be reported in the first ${e.terms.earlyDays} days. Stop using the product now and open Help, so our team can look at it with you.`);
  return { ok: true };
}

/** A reported reaction can be claimed at once; "did not suit me" only from the last day. */
export function mayClaim(e: Enrolment, type: ClaimType, now: number): { ok: true; percent: number; early: boolean } | No {
  if (e.status === "CLAIMED") return no("ALREADY", "You have already asked for this refund.");
  if (e.status !== "ACTIVE") return no("NOT_ACTIVE", e.status === "BEFORE_SCAN" ? "Take your before scan first." : "This is closed.");
  const p = progressAt(e, now);
  if (p.cancelled) return no("NOT_ACTIVE", `${e.terms.cancelAfterMissed} days were missed, so this is closed.`);
  if (type === "reaction") {
    if (e.reactionAt === null) return no("REPORT_FIRST", "Tap Report a reaction first.");
    return { ok: true, percent: p.percent, early: p.today <= e.terms.earlyDays };
  }
  if (e.reactionAt !== null) return no("REACTION", "You reported a reaction. Ask for that refund.");
  if (p.today < e.terms.days || (p.today === e.terms.days && !p.uploadedToday)) return no("TOO_EARLY", `You can ask for a refund on day ${e.terms.days}, after that day's photo.`);
  return { ok: true, percent: p.percent, early: false };
}

// ---- Time passing (the scheduled job) --------------------------------------------------------------------------------

export type ProgramNotice =
  | "refund_program_joined" | "refund_program_before_scan" | "refund_program_daily" | "refund_program_last_call" | "refund_program_missed" | "refund_program_last_chance" | "refund_program_seat_open"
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
    if (!p.cancelled) step.notices.push({ type: p.missed.length === e.terms.cancelAfterMissed - 1 && p.missed.length > 1 ? "refund_program_last_chance" : "refund_program_missed", step: `missed-${p.missed.length}` });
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

export interface JoinRequest { productId: string; rulesVersion: string; reminderMinute: number; skin: SkinFacts | null }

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
  if (!PRODUCT.test(productId)) return { ok: false, error: "Choose the product for Glowvai Bharosa." };
  if (d.agreed !== true || !/^[a-f0-9]{12}$/.test(str(d.rulesVersion, 40))) return { ok: false, error: "Read and agree to the Glowvai Bharosa rules first." };
  return { ok: true, value: { productId, rulesVersion: str(d.rulesVersion, 40), reminderMinute: reminderMinuteOf(d.reminderMinute), skin: parseSkin(d.skin, now) } };
}

export const PAYOUTS = ["ORIGINAL", "UPI", "BANK", "WALLET"] as const;
export type PayoutMethod = (typeof PAYOUTS)[number];
export interface Payout { method: PayoutMethod; upiId?: string; accountName?: string; accountNumber?: string; ifsc?: string }

export const REACTION_PHOTOS = 3;

export interface ClaimRequest { type: ClaimType; description: string; payout: Payout }

export function parsePayout(raw: unknown, paidOnline: boolean, pays: ProgramSettings["refundMethod"]): { ok: true; value: Payout } | { ok: false; error: string } {
  if (pays === "CREDIT") return { ok: true, value: { method: "WALLET" } };
  const d = (raw && typeof raw === "object" ? raw : {}) as Doc;
  const method = d.method as PayoutMethod;
  if (!PAYOUTS.includes(method) || method === "WALLET") return { ok: false, error: "Choose how you want the refund." };
  if (method === "ORIGINAL") return paidOnline ? { ok: true, value: { method } } : { ok: false, error: "This order was paid in cash. Choose UPI or bank account." };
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

export function parseClaim(raw: unknown, paidOnline: boolean, pays: ProgramSettings["refundMethod"]): { ok: true; value: ClaimRequest } | { ok: false; error: string } {
  const d = (raw && typeof raw === "object" ? raw : {}) as Doc;
  if (d.type !== "reaction" && d.type !== "no_result") return { ok: false, error: "Choose what happened." };
  // eslint-disable-next-line no-control-regex
  const description = str(d.description, 1200).replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim();
  if (description.length < 10) return { ok: false, error: "Tell us a little more (at least 10 characters)." };
  if (description.length > 1000) return { ok: false, error: "Keep it to 1000 characters." };
  const payout = parsePayout(d.payout, paidOnline, pays);
  if (!payout.ok) return payout;
  return { ok: true, value: { type: d.type, description, payout: payout.value } };
}

// ---- Private files --------------------------------------------------------------------------------------------------

export const PHOTO_TYPE = "image/jpeg";
export const MAX_PHOTO_BYTES = 6 * 1024 * 1024;

/** The place a file takes: "photo" (today's), "before", "after", or a reaction photo "r1" to "r3". */
export type Slot = "photo" | "before" | "after" | "r1" | "r2" | "r3";
export const isSlot = (v: unknown): v is Slot => typeof v === "string" && ["photo", "before", "after", "r1", "r2", "r3"].includes(v);

/** What a reviewer should look at: the same picture sent twice. Nothing here refuses an upload. */
export const photoFlags = (md5: string, others: readonly { md5: string }[]): string[] => (md5 && others.some((o) => o.md5 === md5) ? ["REPEATED"] : []);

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
    canReport: e.reactionAt === null && mayReport(e, now).ok,
    canClaimReaction: mayClaim(e, "reaction", now).ok, canClaimNoResult: mayClaim(e, "no_result", now).ok,
    early: p.today <= e.terms.earlyDays, claim: claimView(claim), files, autoDeleteDays: e.terms.autoDeleteDays, deleteOn: e.mediaDeleteAt, deletedOn: e.mediaDeletedAt, createdAt: e.createdAt,
  };
}

/** One-way key for a phone number or a device: the same phone is recognised without keeping the number here. */
export const useKey = (kind: "phone" | "device", value: string): string => createHash("sha256").update(`refund-program\n${kind}\n${value}`).digest("hex").slice(0, 40);

export const monthKey = (ms: number): string => new Date(ms + IST_MS).toISOString().slice(0, 7);
