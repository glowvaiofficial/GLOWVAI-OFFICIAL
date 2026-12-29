// The Refund Program: who may join, the daily count, claims, and deleting files. The Firestore parts run against a small
// in-memory store with the same rules (reads before writes, nothing saved when a transaction fails).
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { FieldValue } from "firebase-admin/firestore";
import {
  DAY_MS, advance, dayNumber, mayClaim, mayRecord, mayScan, nextLookAt, parseClaim, parseJoin, progressAt, readEnrolment, readSettings, refundableFor, useKey, videoFlags, whyNot,
  type Enrolment, type JoinFacts, type SkinFacts,
} from "../../lib/refundProgram/rules";
import { canJoin, deleteMedia, onOrderEvent, planJoinTx, resetSettingsCache, sweepProgram } from "../../lib/refundProgram/store";
import { fileClaim, finishUpload, reportReaction, startUpload } from "../../lib/refundProgram/actions";
import { creditClaim } from "../../lib/refundProgram/credit";
import { pushDecision, DEFAULT_PREFS } from "../../lib/shop/notifications/policy";
import { TEMPLATES } from "../../lib/shop/notifications/templates";
import { bagFingerprint } from "../../lib/shop/pendingPayment";

type Doc = Record<string, unknown>;
const NOW = Date.UTC(2026, 11, 30, 6, 30); // 12:00 in India
const HOUR = 3_600_000;
const SETTINGS = { enabled: true, products: [{ id: "p1", dermApproved: true }, { id: "p2", dermApproved: false }], categories: [{ id: "serum", dermApproved: true }], monthlyBudget: 5000 };
const skin = (over: Partial<SkinFacts> = {}): SkinFacts => ({ skinType: "oily", concerns: [{ key: "signal_redness", score: 0.4 }], scannedAt: NOW - DAY_MS, declared: [], ...over });

// ---- In-memory Firestore ----
function memory(docs: Map<string, Doc>) {
  const put = (path: string, data: Doc, merge: boolean) => {
    const out: Doc = merge ? { ...(docs.get(path) ?? {}) } : {};
    for (const [k, v] of Object.entries(data)) out[k] = v instanceof FieldValue ? (Number(out[k]) || 0) + Number((v as unknown as { operand: number }).operand) : v;
    docs.set(path, out);
  };
  const snap = (path: string) => ({ id: path.split("/").pop()!, ref: ref(path), exists: docs.has(path), data: () => docs.get(path) });
  const update = (path: string, data: Doc) => { if (!docs.has(path)) throw new Error("NOT_FOUND " + path); put(path, data, true); };
  const create = (path: string, data: Doc) => { if (docs.has(path)) throw Object.assign(new Error("exists"), { code: 6 }); put(path, data, false); };
  let n = 0;
  function ref(path: string): Doc & { path: string } {
    return { path, id: path.split("/").pop()!, get: async () => snap(path), set: async (d: Doc, o?: { merge?: boolean }) => put(path, d, o?.merge === true), update: async (d: Doc) => update(path, d), create: async (d: Doc) => create(path, d), delete: async () => void docs.delete(path), collection: (c: string) => col(`${path}/${c}`) };
  }
  function col(path: string, filters: [string, string, unknown][] = [], max = 1e9): Doc {
    const all = () => [...docs.keys()].filter((k) => k.startsWith(path + "/") && !k.slice(path.length + 1).includes("/")).filter((k) => filters.every(([f, op, v]) => { const x = docs.get(k)![f]; return op === "==" ? x === v : typeof x === "number" && x <= Number(v); })).slice(0, max);
    return { doc: (id?: string) => ref(`${path}/${id ?? `auto${++n}`}`), add: async (d: Doc) => create(`${path}/auto${++n}`, d), where: (f: string, op: string, v: unknown) => col(path, [...filters, [f, op, v]], max), orderBy: () => col(path, filters, max), limit: (m: number) => col(path, filters, m), get: async () => { const d = all().map(snap); return { docs: d, size: d.length, empty: d.length === 0 }; } };
  }
  const batchOf = () => {
    const ops: (() => void)[] = [];
    let wrote = false;
    const w = (fn: () => void) => { wrote = true; ops.push(fn); };
    return {
      get: async (r: { get(): Promise<unknown> }) => { assert.equal(wrote, false, "a transaction read after a write"); return r.get(); },
      set: (r: { path: string }, d: Doc, o?: { merge?: boolean }) => w(() => put(r.path, d, o?.merge === true)), update: (r: { path: string }, d: Doc) => w(() => update(r.path, d)), create: (r: { path: string }, d: Doc) => w(() => create(r.path, d)), delete: (r: { path: string }) => w(() => void docs.delete(r.path)),
      commit: async () => ops.forEach((f) => f()),
    };
  };
  return { docs, collection: (c: string) => col(c), doc: ref, getAll: async (...refs: { path: string }[]) => refs.map((r) => snap(r.path)), batch: batchOf, runTransaction: async (fn: (tx: unknown) => Promise<unknown>) => { const tx = batchOf(); const r = await fn(tx); await tx.commit(); return r; } };
}
type Mem = ReturnType<typeof memory>;
const world = (settings: Doc = SETTINGS, extra: Record<string, Doc> = {}): Mem => { resetSettingsCache(); return memory(new Map(Object.entries({ "admin_config/refundProgram": settings, ...extra }))); };
const as = (m: Mem) => m as never;
const VERSION = readSettings(SETTINGS).rulesVersion;
const join = (over: Doc = {}) => ({ productId: "p1", rulesVersion: VERSION, reminderMinute: 1200, skin: skin(), ...over });
async function place(m: Mem, orderId: string, over: { join?: Doc; subtotal?: number; discount?: number; phone?: string | null; device?: string | null; uid?: string } = {}) {
  const subtotal = over.subtotal ?? 1200;
  return m.runTransaction(async (tx) => {
    const r = await planJoinTx(tx as never, as(m), (over.join ?? join()) as never, { orderId, uid: over.uid ?? "user-1", who: { phone: over.phone === undefined ? "+919000000001" : over.phone, deviceId: over.device ?? null }, items: [{ productId: "p1", productName: "Serum", quantity: 1, totalPrice: 600 }, { productId: "p9", quantity: 1, totalPrice: subtotal - 600 }], categoryOf: (id) => (id === "p1" ? "serum" : "tools"), subtotal, discount: over.discount ?? 0, now: NOW });
    if (r.ok) { r.commit(); (tx as { set: (r: unknown, d: Doc) => void }).set(m.doc(`orders/${orderId}`), { userId: over.uid ?? "user-1", status: "PLACED", payment: { method: "COD", status: "PENDING" }, ...r.mark }); }
    return r;
  }) as Promise<{ ok: true } | { ok: false; error: string }>;
}
const enrolment = (m: Mem, id: string) => readEnrolment(id, m.docs.get(`refund_enrolments/${id}`)!);

const facts = (over: Partial<JoinFacts> = {}): JoinFacts => ({ settings: readSettings(SETTINGS), enrolled: 0, approvedThisMonth: 0, hasPhone: true, usesOnPhone: 0, skin: skin(), product: { id: "p1", category: "serum" }, cartValue: 1000, now: NOW, ...over });

describe("settings", () => {
  test("off until the owner turns it on, with the agreed defaults", () => {
    const s = readSettings(undefined);
    assert.equal(s.enabled, false);
    assert.deepEqual([s.cartTarget, s.maxRefund, s.refundsPerPhone, s.days, s.earlyDays, s.penaltyPercent, s.cancelAfterMissed, s.pilotLimit, s.autoDeleteDays], [1000, 1000, 1, 21, 2, 50, 3, 50, 7]);
    assert.deepEqual(s.excludedSkin, ["sensitive"]);
  });
  test("a change to the rules or the numbers is a new version; a budget change is not", () => {
    assert.notEqual(readSettings({ ...SETTINGS, days: 14 }).rulesVersion, VERSION);
    assert.notEqual(readSettings({ ...SETTINGS, rulesText: "Other" }).rulesVersion, VERSION);
    assert.equal(readSettings({ ...SETTINGS, monthlyBudget: 9 }).rulesVersion, VERSION);
  });
});

describe("who may join", () => {
  test("everything in order", () => assert.equal(whyNot(facts()), null));
  test("sensitive skin never sees it: by its own answer, by the profile, or by a high redness reading", () => {
    for (const f of [skin({ declared: ["Sensitive"] }), skin({ declared: ["SENSITIVITY"] }), skin({ skinType: "sensitive" }), skin({ concerns: [{ key: "signal_redness", score: 0.85 }] })]) assert.equal(whyNot(facts({ skin: f })), "SKIN_EXCLUDED");
  });
  test("each other rule", () => {
    assert.equal(whyNot(facts({ settings: readSettings({ ...SETTINGS, enabled: false }) })), "OFF");
    assert.equal(whyNot(facts({ enrolled: 50 })), "PILOT_FULL");
    assert.equal(whyNot(facts({ approvedThisMonth: 5000 })), "BUDGET_USED");
    assert.equal(whyNot(facts({ usesOnPhone: 1 })), "PHONE_USED");
    assert.equal(whyNot(facts({ hasPhone: false })), "PHONE_NEEDED");
    assert.equal(whyNot(facts({ skin: null })), "SCAN_NEEDED");
    assert.equal(whyNot(facts({ skin: skin({ scannedAt: NOW - 91 * DAY_MS }) })), "SCAN_NEEDED");
    assert.equal(whyNot(facts({ cartValue: 999 })), "BELOW_TARGET");
    assert.equal(whyNot(facts({ product: { id: "p9", category: "tools" } })), "PRODUCT_NOT_ELIGIBLE");
  });
  test("a product waits for the dermatologist unless the owner says otherwise", () => {
    const p2 = { id: "p2", category: "tools" };
    assert.equal(whyNot(facts({ product: p2 })), "PRODUCT_NOT_ELIGIBLE");
    assert.equal(whyNot(facts({ product: p2, settings: readSettings({ ...SETTINGS, dermApprovedOnly: false }) })), null);
  });
  test("the refund is what one piece cost after the coupon, never above the cap", () => {
    assert.equal(refundableFor({ totalPrice: 600, quantity: 1 }, 1200, 0, 1000), 600);
    assert.equal(refundableFor({ totalPrice: 600, quantity: 2 }, 1200, 120, 1000), 270);
    assert.equal(refundableFor({ totalPrice: 3000, quantity: 1 }, 3000, 0, 1000), 1000);
  });
  test("an order says yes only with the rules accepted and a scan", () => {
    const raw = { productId: "p1", agreed: true, rulesVersion: VERSION, skin: skin() };
    assert.deepEqual(parseJoin(undefined, NOW), { ok: true, value: null });
    assert.ok(parseJoin(raw, NOW).ok);
    assert.equal(parseJoin({ ...raw, agreed: false }, NOW).ok, false);
    assert.equal(parseJoin({ ...raw, skin: null }, NOW).ok, false);
    assert.equal(parseJoin("yes", NOW).ok, false);
  });
  test("an unpaid order for the same bag is not reused when the program was added or removed", () => {
    const bag = { paymentMethod: "ONLINE", lines: [{ productId: "p1", quantity: 1 }], addressId: "a", address: null, deliverySlotId: null, couponCode: "", tip: 0, coinsRequested: 0 };
    assert.equal(bagFingerprint(bag), bagFingerprint({ ...bag, refundProgram: null }));
    assert.notEqual(bagFingerprint(bag), bagFingerprint({ ...bag, refundProgram: "p1" }));
  });
});

describe("joining with an order", () => {
  test("saves the enrolment with its own copy of the terms, and no phone number", async () => {
    const m = world();
    assert.ok((await place(m, "GV-000001")).ok);
    const raw = m.docs.get("refund_enrolments/GV-000001")!;
    assert.equal(raw.refundable, 600);
    assert.equal(raw.phoneKey, useKey("phone", "9000000001"));
    assert.ok(!JSON.stringify(raw).includes("9000000001"));
    assert.equal(m.docs.get("refund_counters/main")!.enrolled, 1);
    m.docs.set("admin_config/refundProgram", { ...SETTINGS, days: 5 });
    assert.equal(enrolment(m, "GV-000001").terms.days, 21);
  });
  test("refuses the order below the target, counted after the discount", async () => {
    const m = world();
    assert.ok(!(await place(m, "GV-000001", { subtotal: 1100, discount: 200 })).ok);
    assert.equal(m.docs.has("refund_enrolments/GV-000001"), false);
    assert.equal(m.docs.has("orders/GV-000001"), false);
  });
  test("refuses a second one on the same phone number, or the same phone with another number", async () => {
    const m = world();
    assert.ok((await place(m, "GV-000001", { device: "device-aaaaaaaaaaaa" })).ok);
    assert.ok(!(await place(m, "GV-000002")).ok);
    assert.ok(!(await place(m, "GV-000003", { phone: "9000000002", device: "device-aaaaaaaaaaaa", uid: "user-2" })).ok);
    assert.ok((await place(m, "GV-000004", { phone: "9000000002", device: "device-bbbbbbbbbbbb", uid: "user-2" })).ok);
  });
  test("an order cancelled or left unpaid does not use up the phone, and gives its place back", async () => {
    const m = world();
    await place(m, "GV-000001");
    m.docs.get("orders/GV-000001")!.status = "CANCELLED";
    assert.ok((await place(m, "GV-000002")).ok);
    await onOrderEvent(as(m), "GV-000001", "cancelled");
    assert.equal(enrolment(m, "GV-000001").status, "ORDER_CANCELLED");
    assert.equal(m.docs.get("refund_counters/main")!.enrolled, 1);
  });
  test("a used budget or a full pilot hides it for new orders, and running programs go on", async () => {
    const m = world();
    await place(m, "GV-000001");
    m.docs.set("refund_counters/main", { enrolled: 1, approved: { "2026-12": 5000 } });
    const seen = await canJoin(as(m), { phone: "9000000005", deviceId: null }, skin(), NOW);
    assert.equal(seen.blocked, "BUDGET_USED");
    assert.ok(!(await place(m, "GV-000002", { phone: "9000000005" })).ok);
    assert.equal(enrolment(m, "GV-000001").status, "WAITING_DELIVERY");
  });
  test("refuses rules the customer did not read", async () => assert.ok(!(await place(world(), "GV-000001", { join: join({ rulesVersion: "000000000000" }) })).ok));
});

const active = (over: Partial<Enrolment> = {}): Enrolment => ({
  ...readEnrolment("GV-000001", { uid: "user-1", orderId: "GV-000001", refundable: 600, terms: {}, status: "ACTIVE", createdAt: NOW, deliveredAt: NOW, startAt: NOW }), ...over,
});
const upTo = (n: number, skip: number[] = []) => Array.from({ length: n }, (_, i) => i + 1).filter((d) => !skip.includes(d));

describe("the daily count", () => {
  const at = (days: number, uploaded: number[]) => progressAt(active({ daysUploaded: uploaded }), NOW + days * DAY_MS);
  test("nothing missed is the full refund; today is not missed until midnight", () => {
    assert.equal(at(5, upTo(4)).percent, 100);
    assert.deepEqual(at(5, upTo(4)).missed, []);
  });
  test("1 and 2 missed days are 50%, 3 close the program", () => {
    assert.equal(at(6, upTo(5, [3])).percent, 50);
    assert.equal(at(6, upTo(5, [2, 3])).percent, 50);
    assert.deepEqual([at(6, upTo(5, [2, 3, 4])).percent, at(6, upTo(5, [2, 3, 4])).cancelled], [0, true]);
  });
  test("a day changes at midnight in India", () => {
    const midnight = Date.UTC(2026, 11, 30, 18, 30);
    assert.equal(dayNumber(midnight) - dayNumber(midnight - 1), 1);
  });
  test("one video a day, none on day 0, none after the last day", () => {
    assert.deepEqual(mayRecord(active(), NOW), { ok: false, code: "TOO_EARLY", error: "Your first daily video is tomorrow." });
    assert.deepEqual(mayRecord(active(), NOW + DAY_MS), { ok: true, day: 1 });
    assert.ok(!mayRecord(active({ daysUploaded: [1] }), NOW + DAY_MS).ok);
    assert.ok(!mayRecord(active({ daysUploaded: upTo(21) }), NOW + 22 * DAY_MS).ok);
  });
});

describe("claims", () => {
  test("a reaction in the first two days can be claimed at once, for the full refund", () => {
    for (const day of [0, 1, 2]) assert.deepEqual(mayClaim(active({ reactionAt: NOW + day * DAY_MS, daysUploaded: upTo(day) }), "reaction", NOW + day * DAY_MS), { ok: true, percent: 100, early: true });
  });
  test("later too, and no day is missed after the report", () => {
    assert.deepEqual(mayClaim(active({ reactionAt: NOW + 6 * DAY_MS, daysUploaded: upTo(5) }), "reaction", NOW + 12 * DAY_MS), { ok: true, percent: 100, early: false });
  });
  test("no result waits for the last day, its video and the after scan", () => {
    const done = active({ daysUploaded: upTo(21), afterScan: {} });
    assert.ok(!mayClaim(active({ daysUploaded: upTo(9), afterScan: {} }), "no_result", NOW + 10 * DAY_MS).ok);
    assert.ok(!mayClaim({ ...done, afterScan: null }, "no_result", NOW + 21 * DAY_MS).ok);
    assert.deepEqual(mayClaim(done, "no_result", NOW + 21 * DAY_MS), { ok: true, percent: 100, early: false });
    assert.equal(mayScan(active({ daysUploaded: upTo(20) }), "after", NOW + 21 * DAY_MS).ok, true);
  });
  test("a closed program cannot be claimed", () => assert.ok(!mayClaim(active({ reactionAt: NOW + 6 * DAY_MS, daysUploaded: [1] }), "reaction", NOW + 6 * DAY_MS).ok));
  test("where the money goes is checked", () => {
    const c = (payout: Doc, online = false) => parseClaim({ type: "reaction", description: "Red bumps on both cheeks", payout }, online).ok;
    assert.ok(c({ method: "WALLET" }) && c({ method: "UPI", upiId: "asha@okbank" }) && c({ method: "BANK", accountName: "Asha R", accountNumber: "123456789012", ifsc: "hdfc0001234" }) && c({ method: "ORIGINAL" }, true));
    assert.ok(!c({ method: "ORIGINAL" }) && !c({ method: "UPI", upiId: "asha" }) && !c({ method: "BANK", accountName: "Asha R", accountNumber: "12", ifsc: "HDFC0001234" }) && !c({}));
  });
  test("short and repeated videos are flagged for the reviewer", () => assert.deepEqual(videoFlags({ durationMs: 1000, md5: "a" }, [{ md5: "a" }]), ["TOO_SHORT", "REPEATED"]));
});

describe("time passing", () => {
  const night = Date.UTC(2026, 11, 30, 16, 45); // 22:15 in India
  test("a reminder at the chosen time, a last call two hours before midnight, none once the video is in", () => {
    const e = active({ startAt: NOW - DAY_MS });
    assert.deepEqual(advance(e, NOW).notices, []);
    assert.deepEqual(advance(e, NOW + 8.5 * HOUR).notices, [{ type: "refund_program_daily", step: "daily-1" }]);
    assert.deepEqual(advance(e, night).notices, [{ type: "refund_program_last_call", step: "last-1" }]);
    assert.deepEqual(advance({ ...e, daysUploaded: [1] }, night).notices, []);
    assert.ok(nextLookAt(e, NOW)! <= NOW + 8 * HOUR);
  });
  test("the last call is sent at night, other messages are not", () => {
    const base = { category: "orders" as const, prefs: DEFAULT_PREFS, marketingConsent: false, nowMs: night };
    assert.ok(pushDecision({ ...base, type: "refund_program_last_call" }).send);
    assert.ok(!pushDecision({ ...base, type: "refund_program_claim" }).send);
  });
  test("a missed day is told once; the third closes the program and starts the delete clock", () => {
    const later = NOW + 4 * DAY_MS;
    assert.deepEqual(advance(active({ daysUploaded: [1, 2] }), later).patch, { daysMissed: 1, currentRefundPercent: 50 });
    assert.deepEqual(advance(active({ daysUploaded: [1, 2], daysMissed: 1 }), later).notices, []);
    const closed = advance(active(), later).patch;
    assert.deepEqual([closed.status, closed.mediaDeleteAt], ["CANCELLED", later + 7 * DAY_MS]);
  });
});

describe("the whole journey", () => {
  const photo = { size: 50_000, md5: "x", contentType: "image/jpeg" };
  const files = (over: Partial<typeof photo> = {}) => ({ uploadTicket: async (id: string, slot: string, day: number | null, now: number) => ({ path: `programs/${id}/${slot}-${day}`, url: "https://example.test/put", headers: {}, expiresAt: now + 600_000 }), storedFile: async () => ({ ...photo, ...over }) }) as never;
  const video = (md5: string) => files({ contentType: "video/mp4", md5 });
  const id = "GV-000001";
  const scan = (now: number) => ({ ...skin(), scannedAt: now - 60_000 });
  async function started(): Promise<Mem> {
    const m = world();
    await place(m, id);
    Object.assign(m.docs.get(`orders/${id}`)!, { status: "DELIVERED", deliveredAt: NOW });
    await onOrderEvent(as(m), id, "delivered");
    assert.equal(enrolment(m, id).status, "BEFORE_SCAN");
    assert.ok((await startUpload(as(m), files(), "user-1", id, { slot: "before" }, NOW + HOUR)).ok);
    const r = await finishUpload(as(m), files(), "user-1", id, { slot: "before", scan: scan(NOW + HOUR), skinScore: 71 }, NOW + HOUR);
    assert.deepEqual(r, { ok: true });
    return m;
  }
  const send = async (m: Mem, day: number, md5 = `v${day}`) => {
    const now = NOW + day * DAY_MS;
    const s = await startUpload(as(m), video(md5), "user-1", id, { slot: "video" }, now);
    assert.ok(s.ok, JSON.stringify(s));
    return finishUpload(as(m), video(md5), "user-1", id, { slot: "video", day, durationMs: 9000 }, now + 60_000);
  };

  test("starts only after the before scan, and a scan from before the delivery is refused", async () => {
    const m = world();
    await place(m, id);
    assert.ok(!(await startUpload(as(m), files(), "user-1", id, { slot: "before" }, NOW)).ok);
    Object.assign(m.docs.get(`orders/${id}`)!, { status: "DELIVERED", deliveredAt: NOW });
    await onOrderEvent(as(m), id, "delivered");
    assert.ok(!(await startUpload(as(m), files(), "user-1", id, { slot: "video" }, NOW + DAY_MS)).ok);
    await startUpload(as(m), files(), "user-1", id, { slot: "before" }, NOW + HOUR);
    const old = await finishUpload(as(m), files(), "user-1", id, { slot: "before", scan: skin() }, NOW + HOUR);
    assert.ok(!old.ok && old.code === "OLD_SCAN");
    assert.equal(enrolment(m, id).startAt, null);
  });
  test("another customer sees nothing", async () => {
    const m = await started();
    const r = await startUpload(as(m), video("a"), "user-2", id, { slot: "video" }, NOW + DAY_MS);
    assert.ok(!r.ok && r.status === 404);
    assert.ok(!(await reportReaction(as(m), "user-2", id, NOW)).ok);
  });
  test("a day counts once its file has arrived; a repeated video is flagged", async () => {
    const m = await started();
    assert.deepEqual(await send(m, 1), { ok: true });
    assert.deepEqual(await send(m, 2, "v1"), { ok: true });
    assert.deepEqual(enrolment(m, id).daysUploaded, [1, 2]);
    assert.deepEqual(m.docs.get(`refund_media/${id}_d2`)!.flags, ["REPEATED"]);
    const wrong = await finishUpload(as(m), video("z"), "user-1", id, { slot: "video", day: 9, durationMs: 9000 }, NOW + 3 * DAY_MS);
    assert.ok(!wrong.ok);
  });
  async function claimed(): Promise<Mem> {
    const m = await started();
    await send(m, 1);
    const now = NOW + DAY_MS + HOUR;
    const body = { type: "reaction", description: "Red bumps on both cheeks", payout: { method: "UPI", upiId: "asha@okbank" } };
    assert.ok(!(await fileClaim(as(m), "user-1", id, body, now)).ok);
    assert.deepEqual(await reportReaction(as(m), "user-1", id, now), { ok: true });
    const early = await fileClaim(as(m), "user-1", id, body, now);
    assert.ok(!early.ok && early.code === "PHOTOS");
    for (const slot of ["r1", "r2", "r3"]) { await startUpload(as(m), files(), "user-1", id, { slot }, now); await finishUpload(as(m), files(), "user-1", id, { slot }, now); }
    assert.deepEqual(await fileClaim(as(m), "user-1", id, body, now), { ok: true });
    return m;
  }
  test("a reaction on day 1 is claimed that day, once, and the payout details stay in their own place", async () => {
    const m = await claimed();
    const claim = m.docs.get(`refund_claims/${id}`)!;
    assert.deepEqual([claim.status, claim.early, claim.percentAtClaim, claim.refundable], ["SUBMITTED", true, 100, 600]);
    assert.ok(!JSON.stringify(claim).includes("okbank"));
    assert.equal(m.docs.get(`refund_claims/${id}/private/payout`)!.upiId, "asha@okbank");
    assert.ok(!(await fileClaim(as(m), "user-1", id, { type: "reaction", description: "Again the same thing", payout: { method: "WALLET" } }, NOW + 2 * DAY_MS)).ok);
  });
  test("GlowVai Money is added only after approval, only once, and never above the product price", async () => {
    const m = await claimed();
    assert.ok(!(await creditClaim(as(m), id, "Owner", NOW)).ok);
    Object.assign(m.docs.get(`refund_claims/${id}`)!, { status: "APPROVED", amount: 601 });
    assert.ok(!(await creditClaim(as(m), id, "Owner", NOW)).ok);
    Object.assign(m.docs.get(`refund_claims/${id}`)!, { amount: 600 });
    assert.deepEqual(await creditClaim(as(m), id, "Owner", NOW), { ok: true, duplicate: false, amount: 600 });
    assert.deepEqual(await creditClaim(as(m), id, "Owner", NOW), { ok: true, duplicate: true, amount: 600 });
    assert.equal(m.docs.get("moneyWallets/user-1")!.balancePaise, 60_000);
    assert.equal(enrolment(m, id).refundUsed, true);
    assert.ok(!(await place(m, "GV-000009")).ok); // the phone has used its refund
  });
  test("the job deletes the files after the set days, not before, and only says so when it is true", async () => {
    const m = await started();
    await send(m, 1);
    const deleted: string[] = [];
    let works = false;
    const del = { deleteFolder: async (x: string) => { if (!works) throw new Error("storage down"); deleted.push(x); return 2; } };
    const closedAt = NOW + 5 * DAY_MS; // days 2, 3 and 4 missed
    m.docs.get(`refund_enrolments/${id}`)!.nextLookAt = closedAt;
    await sweepProgram(as(m), del, closedAt);
    assert.equal(enrolment(m, id).status, "CANCELLED");
    await sweepProgram(as(m), del, closedAt + 6 * DAY_MS);
    assert.equal(enrolment(m, id).mediaDeletedAt, null);
    assert.equal((await sweepProgram(as(m), del, closedAt + 7 * DAY_MS)).failed, 1);
    assert.equal(enrolment(m, id).mediaDeletedAt, null);
    assert.ok(m.docs.has(`refund_media/${id}_d1`));
    works = true;
    assert.equal((await sweepProgram(as(m), del, closedAt + 7 * DAY_MS + 2 * HOUR)).filesDeleted, 2);
    assert.deepEqual(deleted, [id]);
    assert.ok(![...m.docs.keys()].some((k) => k.startsWith("refund_media/")));
    assert.ok([...m.docs.values()].some((d) => d.action === "media_deleted" && d.detail === "2 files"));
    assert.deepEqual(await sweepProgram(as(m), del, closedAt + 30 * DAY_MS), { looked: 0, closed: 0, filesDeleted: 0, failed: 0 });
  });
  test("an open claim keeps its files for the reviewer", async () => {
    const m = await claimed();
    const r = await sweepProgram(as(m), { deleteFolder: async () => assert.fail("deleted") }, NOW + 60 * DAY_MS);
    assert.equal(r.filesDeleted, 0);
    await deleteMedia(as(m), enrolment(m, id), { deleteFolder: async () => 5 }, NOW);
    assert.equal(m.docs.has(`refund_claims/${id}/private/payout`), false);
  });
});

test("the words: no promise the program does not make", () => {
  const words = JSON.stringify([TEMPLATES, readSettings(null).rulesText]).toLowerCase();
  for (const w of ["insurance", "guarantee"]) assert.ok(!words.includes(w), w);
});
