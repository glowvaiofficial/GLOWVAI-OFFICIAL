import { describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  ACCEPT_GRACE_MS, DEFAULT_DISPATCH_SETTINGS, DISPATCH_LIMITS, EMPTY_STATE, EXHAUSTED_RETRY_MS, DECLINE_REST_MS, FAST_REOFFERS, SLOW_REOFFER_MS, isQuietHour, restDeclines, canDecline, silentRiders, RIDER_FRESHNESS_MS, advance, cleanDispatchSettings, isReadyUnassigned, needsEvaluation,
  offerStatus, offerView, pushText, rankRiders, riderBlock, riderStateOf, stateDoc, type OrderCtx, type RiderRec, type RiderState,
} from "../../lib/rider/dispatch/logic";
import { buildOfferMessage, notifyRiderOfferWith, type RiderPushDeps } from "../../lib/rider/dispatch/push";
import type { Doc } from "../../lib/rider/rules";

const NOW = 1_800_000_000_000;
// The wave tests use a 3 + 5 split; the shipped default asks everyone (up to 20) in the first wave (tested below).
const S = { ...DEFAULT_DISPATCH_SETTINGS, waveSizes: [3, 5] as [number, number] };
const rider = (id: string, over: Partial<RiderRec> = {}): RiderRec => ({
  id, name: id, active: true, source: "rider-signup", approved: true, online: true, lastSeenAt: NOW - 1000, servicePincodes: ["520001"],
  lat: null, lng: null, locAt: null, idleSince: 100, openCount: 0, cashBalance: 0, ...over,
});
const ctx: OrderCtx = { dropPincode: "520001", storePincode: "520002", cod: true };
const block = (r: RiderRec, c = ctx, declined: string[] = []) => riderBlock(r, c, S, declined, NOW);

describe("eligibility", () => {
  test("a good rider passes; each rule blocks", () => {
    assert.equal(block(rider("a")), null);
    assert.equal(block(rider("a", { active: false })), "INACTIVE");
    assert.equal(block(rider("a", { approved: false })), "NOT_APPROVED");
    assert.equal(block(rider("a", { online: false })), "OFFLINE");
    assert.equal(block(rider("a", { lastSeenAt: NOW - RIDER_FRESHNESS_MS - 1 })), "STALE");
    assert.equal(block(rider("a", { lastSeenAt: null })), "STALE");
    assert.equal(block(rider("a", { servicePincodes: ["999999"] })), "PINCODE");
    assert.equal(block(rider("a"), ctx, ["a"]), "DECLINED");
    // One order per ride (owner decision, 2 Jan 2027).
    assert.equal(block(rider("a", { openCount: 1 })), "BUSY");
    assert.equal(block(rider("a", { openCount: 0 })), null);
  });
  test("the store pincode also counts; portal riders must name areas, older riders without a list are not limited", () => {
    assert.equal(block(rider("a", { servicePincodes: ["520002"] })), null);
    assert.equal(block(rider("a", { servicePincodes: [] })), "PINCODE");
    assert.equal(block(rider("a", { servicePincodes: [], source: "" })), null);
  });
  test("cash limit applies to COD only, and is skipped when the balance is unknown", () => {
    assert.equal(block(rider("a", { cashBalance: 5000 })), "CASH_LIMIT");
    assert.equal(block(rider("a", { cashBalance: 4999 })), null);
    assert.equal(block(rider("a", { cashBalance: 9000 }), { ...ctx, cod: false }), null);
    assert.equal(block(rider("a", { cashBalance: null })), null);
  });
  test("accept ignores freshness", () => {
    assert.equal(riderBlock(rider("a", { lastSeenAt: null }), ctx, S, [], NOW, { ignoreFreshness: true }), null);
  });
});

describe("ranking", () => {
  const store = { lat: 16.5, lng: 80.6 };
  test("nearest first when positions are known; others by longest idle", () => {
    const near = rider("near", { lat: 16.501, lng: 80.6, locAt: NOW - 1000, idleSince: 900 });
    const far = rider("far", { lat: 16.55, lng: 80.6, locAt: NOW - 1000, idleSince: 1 });
    const idleOld = rider("old", { idleSince: 10 });
    const idleNew = rider("new", { idleSince: 500 });
    assert.deepEqual(rankRiders([idleNew, far, idleOld, near], store, NOW).map((r) => r.id), ["near", "far", "old", "new"]);
  });
  test("no store coordinates or a stale position: oldest idle first", () => {
    const a = rider("a", { idleSince: 5, lat: 16.5, lng: 80.6, locAt: NOW - 3_600_000 });
    const b = rider("b", { idleSince: 1 });
    assert.deepEqual(rankRiders([a, b], store, NOW).map((r) => r.id), ["b", "a"]);
    assert.deepEqual(rankRiders([a, b], null, NOW).map((r) => r.id), ["b", "a"]);
  });
});

describe("waves", () => {
  const ranked = Array.from({ length: 12 }, (_, i) => `r${i + 1}`);
  test("3, then 5, then everyone, then exhausted", () => {
    const w1 = advance(EMPTY_STATE, ranked, S, NOW);
    assert.equal(w1.state.wave, 1);
    assert.deepEqual(w1.newlyOffered, ["r1", "r2", "r3"]);
    assert.equal(w1.state.waveEndsAt, NOW + 45_000);
    const w2 = advance(w1.state, ranked, S, NOW + 45_000);
    assert.deepEqual(w2.newlyOffered, ["r4", "r5", "r6", "r7", "r8"]);
    assert.equal(w2.state.offeredTo.length, 8);
    const w3 = advance(w2.state, ranked, S, NOW + 90_000);
    assert.deepEqual(w3.newlyOffered, ["r9", "r10", "r11", "r12"]);
    const end = advance(w3.state, ranked, S, NOW + 135_000);
    assert.equal(end.state.exhausted, true);
    assert.equal(end.newlyExhausted, true);
    assert.equal(typeof stateDoc(end.state).exhaustedAt, "number");
  });
  test("a wave with nobody new is skipped; nobody at all is exhausted at once; a rider who declined is not in the next wave", () => {
    const few = advance(EMPTY_STATE, ["r1", "r2"], S, NOW);
    assert.deepEqual(few.newlyOffered, ["r1", "r2"]);
    assert.equal(advance(few.state, ["r1", "r2"], S, NOW + 50_000).newlyExhausted, true);
    assert.equal(advance(EMPTY_STATE, [], S, NOW).newlyExhausted, true);
    const declined: RiderState = { ...EMPTY_STATE, declinedBy: ["r1"] };
    assert.deepEqual(advance(declined, ["r1", "r2"], S, NOW).newlyOffered, ["r2"]);
  });
  test("lazy evaluation: due when the wave ends or everyone offered declined; a target holds it; exhausted retries after a minute", () => {
    const w1 = advance(EMPTY_STATE, ranked, S, NOW).state;
    assert.equal(needsEvaluation(EMPTY_STATE, NOW), true);
    assert.equal(needsEvaluation(w1, NOW + 10_000), false);
    assert.equal(needsEvaluation(w1, NOW + 45_000), true);
    assert.equal(needsEvaluation({ ...w1, declinedBy: ["r1", "r2", "r3"] }, NOW + 1000), true);
    assert.equal(needsEvaluation({ ...EMPTY_STATE, targetPartnerId: "x", targetUntil: NOW + 5000 }, NOW), false);
    const ex = advance(EMPTY_STATE, [], S, NOW).state;
    assert.equal(needsEvaluation(ex, NOW + 1000), false);
    assert.equal(needsEvaluation(ex, NOW + EXHAUSTED_RETRY_MS), true);
    // a retry that finds a new rider offers only that rider
    const retry = advance(ex, ["r9"], S, NOW + EXHAUSTED_RETRY_MS);
    assert.deepEqual(retry.newlyOffered, ["r9"]);
    assert.equal(retry.state.exhausted, false);
  });
  test("an exhausted order is offered again to a rider who missed the window, without end, and not to one who just declined", () => {
    let st = advance(EMPTY_STATE, ["r1"], S, NOW).state;
    const ex = advance(st, ["r1"], S, NOW + 50_000);
    assert.equal(ex.newlyExhausted, true);
    const again = advance(ex.state, ["r1"], S, NOW + 50_000 + EXHAUSTED_RETRY_MS);
    assert.deepEqual(again.newlyOffered, ["r1"]);
    assert.equal(again.state.exhausted, false);
    assert.equal(again.state.reoffers, 1);
    assert.deepEqual(again.state.offeredTo, ["r1"]);
    const declined = { ...ex.state, declinedBy: ["r1"] };
    assert.deepEqual(advance(declined, ["r1"], S, NOW + 200_000).newlyOffered, []);
    const many = { ...ex.state, reoffers: 100 };
    assert.deepEqual(advance(many, ["r1"], S, NOW + 200_000).newlyOffered, ["r1"]);
    assert.equal(stateDoc(again.state).reoffers, 1);
  });
  test("later rounds are slower, and wake nobody from 11 pm to 9 am", () => {
    const at = Date.UTC(2026, 11, 25, 6, 30); // 12:00 IST
    const quick = { ...EMPTY_STATE, wave: 3, exhausted: true, exhaustedAt: at, reoffers: FAST_REOFFERS - 1 };
    const slow = { ...quick, reoffers: FAST_REOFFERS };
    assert.equal(needsEvaluation(quick, at + EXHAUSTED_RETRY_MS), true);
    assert.equal(needsEvaluation(slow, at + EXHAUSTED_RETRY_MS), false);
    assert.equal(needsEvaluation(slow, at + SLOW_REOFFER_MS), true);
    const elevenPm = at + 11 * 3600_000;
    assert.deepEqual([isQuietHour(elevenPm - 1), isQuietHour(elevenPm), isQuietHour(elevenPm + 10 * 3600_000 - 1), isQuietHour(elevenPm + 10 * 3600_000)], [false, true, true, false]);
    assert.equal(needsEvaluation(slow, elevenPm), false);
    assert.equal(needsEvaluation(quick, elevenPm), true, "an order just packed still gets its quick rounds");
  });
  test("when everyone declined, they are asked again after a rest", () => {
    const st: RiderState = { ...EMPTY_STATE, wave: 3, offeredTo: ["r1"], declinedBy: ["r1"], declinedAt: NOW, exhausted: true, exhaustedAt: NOW };
    assert.deepEqual(restDeclines(st, NOW + DECLINE_REST_MS - 1).declinedBy, ["r1"]);
    const rested = restDeclines(st, NOW + DECLINE_REST_MS);
    assert.deepEqual(rested.declinedBy, []);
    assert.deepEqual(advance(rested, ["r1"], S, NOW + DECLINE_REST_MS).newlyOffered, ["r1"]);
    assert.deepEqual(restDeclines({ ...st, exhausted: false }, NOW + DECLINE_REST_MS).declinedBy, ["r1"], "others are still being asked");
    assert.equal(stateDoc(st).declinedAt, NOW);
    assert.equal(DECLINE_REST_MS, 60_000);
  });
  test("a rider can decline an order once: the note of it survives the rest and storage", () => {
    const st: RiderState = { ...EMPTY_STATE, wave: 3, offeredTo: ["r1"], declinedBy: ["r1"], refusedBy: ["r1"], declinedAt: NOW, exhausted: true, exhaustedAt: NOW };
    const back = advance(restDeclines(st, NOW + DECLINE_REST_MS), ["r1", "r2"], S, NOW + DECLINE_REST_MS);
    assert.deepEqual(back.newlyOffered, ["r2"], "a new rider is asked before the one who declined");
    const alone = advance(restDeclines(st, NOW + DECLINE_REST_MS), ["r1"], S, NOW + DECLINE_REST_MS);
    assert.deepEqual(alone.newlyOffered, ["r1"]);
    const stored = riderStateOf({ dispatch: { rider: stateDoc(alone.state) } });
    assert.equal(canDecline(stored, "r1"), false);
    assert.equal(canDecline(stored, "r2"), true);
  });
  test("one rider who never answers keeps being asked", () => {
    let st = EMPTY_STATE;
    let asked = 0;
    for (let t = NOW; t < NOW + 3600_000; t += 15_000) {
      if (!needsEvaluation(st, t)) continue;
      const step = advance(st, ["r1"], S, t);
      st = step.state;
      asked += step.newlyOffered.length;
    }
    assert.ok(asked >= 20, `asked ${asked} times in an hour`);
  });
  test("a small team: the default first wave asks every rider at once", () => {
    const five = ["r1", "r2", "r3", "r4", "r5"];
    const first = advance(EMPTY_STATE, five, DEFAULT_DISPATCH_SETTINGS, NOW);
    assert.deepEqual(first.newlyOffered, five);
  });
  test("an order is looked at for a rider once it is packed, not only when it is ready", () => {
    assert.equal(isReadyUnassigned({ status: "PACKED" }, null), true);
    assert.equal(isReadyUnassigned({ status: "READY_FOR_PICKUP" }, null), true);
    assert.equal(isReadyUnassigned({ status: "VENDOR_ACCEPTED" }, null), false);
    assert.equal(isReadyUnassigned({ status: "PACKED", deliveryPartnerId: "r1" }, null), false);
  });
  test("settings: defaults and bounds", () => {
    assert.deepEqual(cleanDispatchSettings(null), DEFAULT_DISPATCH_SETTINGS);
    assert.equal(cleanDispatchSettings({ waveSeconds: 5 }).waveSeconds, 45);
    assert.deepEqual(cleanDispatchSettings({ wave1Size: 2, wave2Size: 4, waveSeconds: 60, maxOpenDeliveries: 3, cashLimit: 8000 }), { waveSizes: [2, 4], waveSeconds: 60, maxOpenDeliveries: 3, cashLimit: 8000, rankingEnabled: false });
  });
});

describe("accept and decline are first-wins and owner-only", () => {
  const base = (over: Doc = {}): Doc => ({ status: "READY_FOR_PICKUP", dispatch: { rider: { wave: 1, waveStartedAt: NOW, waveEndsAt: NOW + 45_000, offeredTo: ["a", "b"], declinedBy: [] } }, ...over });
  test("only offered riders; others see not offered", () => {
    assert.deepEqual(offerStatus(base(), null, "a", NOW + 1000), { ok: true });
    assert.deepEqual(offerStatus(base(), null, "zzz", NOW + 1000), { ok: false, reason: "NOT_OFFERED" });
    assert.deepEqual(offerStatus(base({ status: "PLACED" }), null, "zzz", NOW), { ok: false, reason: "NOT_OFFERED" });
  });
  test("expired after the wave plus grace; cancelled and declined", () => {
    assert.equal(offerStatus(base(), null, "a", NOW + 45_000 + ACCEPT_GRACE_MS).ok, true);
    assert.deepEqual(offerStatus(base(), null, "a", NOW + 45_000 + ACCEPT_GRACE_MS + 1), { ok: false, reason: "EXPIRED" });
    assert.deepEqual(offerStatus(base(), { fulfilment: "CANCELLED" }, "a", NOW), { ok: false, reason: "UNAVAILABLE" });
    const d = base({ dispatch: { rider: { ...(riderStateOf(base()) as unknown as Doc), declinedBy: ["a"] } } });
    assert.deepEqual(offerStatus(d, null, "a", NOW), { ok: false, reason: "NOT_OFFERED" });
  });
  test("a staff target hides the order from everyone else while it lasts", () => {
    const t = base({ dispatch: { rider: { wave: 1, waveEndsAt: NOW + 45_000, offeredTo: ["a", "b"], declinedBy: [], targetPartnerId: "b", targetUntil: NOW + 60_000 } } });
    assert.equal(offerStatus(t, null, "b", NOW).ok, true);
    assert.equal(offerStatus(t, null, "a", NOW).ok, false);
  });
  test("two riders race for one order in a serialised fake transaction: exactly one wins, the other is told it is taken", () => {
    const doc: Doc = base();
    let chain: Promise<unknown> = Promise.resolve();
    const tx = <T>(fn: () => T) => (chain = chain.then(fn)) as Promise<T>;
    const accept = (id: string) =>
      tx(() => {
        const v = offerStatus(doc, null, id, NOW + 1000);
        if (!v.ok) return v.reason;
        doc.deliveryPartnerId = id;
        return "WON";
      });
    return Promise.all([accept("a"), accept("b")]).then((res) => {
      assert.deepEqual(res.slice().sort(), ["TAKEN", "WON"]);
      assert.equal(doc.deliveryPartnerId, "a");
    });
  });
});

describe("privacy: the offer view and the push carry no customer details", () => {
  const order: Doc = {
    orderId: "GV-1001", status: "READY_FOR_PICKUP", customerName: "Anita Rao", customerPhone: "9876543210", customerEmail: "anita@example.com", userId: "u1",
    payment: { method: "COD" }, pricing: { grandTotal: 450 }, items: [{ quantity: 2 }, { quantity: 1 }],
    shippingAddress: { recipientName: "Anita Rao", phoneNumber: "9876543210", fullAddress: "12 Secret Lane, Flat 4", landmark: "Blue gate", area: "Benz Circle", city: "Vijayawada", pincode: "520001", lat: 16.51, lng: 80.62 },
    dispatch: { rider: { wave: 1, waveEndsAt: NOW + 30_000, offeredTo: ["a"], declinedBy: [] } },
  };
  const store: Doc = { storeName: "Glow Store", city: "Vijayawada", pincode: "520002", streetAddress: "1 Store Road", contactNumber: "9000000001", lat: 16.5, lng: 80.6 };
  test("offer view", () => {
    const v = offerView(order, store, { base: 30, perKm: 5, incentive: 0 }, rider("a"), "GV-1001", NOW);
    const text = JSON.stringify(v);
    for (const secret of ["Anita", "9876543210", "anita@example.com", "Secret Lane", "Blue gate", "16.51", "u1", "1 Store Road", "9000000001"]) assert.equal(text.includes(secret), false, secret);
    assert.equal(v.drop.area, "Benz Circle");
    assert.equal(v.itemsCount, 3);
    assert.equal(v.secondsLeft, 30);
    assert.equal(v.payment.method, "COD");
  });
  test("push text and payload", () => {
    const v = offerView(order, store, { base: 30, perKm: 0, incentive: 0 }, rider("a", { lat: 16.51, lng: 80.6, locAt: NOW }), "GV-1001", NOW);
    const msg = buildOfferMessage(v);
    assert.match(msg.body, /^New delivery nearby · Rs 450 COD · [\d.]+ km$/);
    assert.equal(pushText({ payment: { method: "ONLINE", amountToCollect: null }, distanceKm: null }), "New delivery nearby · Prepaid");
    assert.equal(msg.data.type, "rider_offer");
    assert.equal(msg.data.channelId, "delivery-offers-v2");
    const all = JSON.stringify(msg);
    for (const secret of ["Anita", "9876543210", "Secret", "Benz", "Glow Store"]) assert.equal(all.includes(secret), false, secret);
  });
});

describe("push sender", () => {
  const view = { orderId: "GV-1", expiresAt: NOW, payment: { method: "COD" as const, amountToCollect: 100 }, distanceKm: 1.2 };
  const tokens = [{ id: "t1", token: "x".repeat(30) }, { id: "t2", token: "y".repeat(30), tokenType: "EXPO" as const }, { id: "t3", token: "z".repeat(30), tokenType: "FCM_APP" as const }];
  test("removes invalid tokens and reports counts", async () => {
    const removed: string[] = [];
    const deps: RiderPushDeps = {
      loadTokens: async () => tokens,
      send: async (t, _m, types) => { assert.deepEqual(types, ["FCM", "EXPO", "FCM_APP"]); return { successCount: t.length - 1, failureCount: 1, invalidIndexes: [1] }; },
      removeTokens: async (_p, ids) => void removed.push(...ids),
      log: () => undefined,
    };
    assert.deepEqual(await notifyRiderOfferWith(deps, "p1", view), { sent: 2, failed: 1, removed: 1 });
    assert.deepEqual(removed, ["t2"]);
  });
  test("never throws", async () => {
    const logs: string[] = [];
    const deps: RiderPushDeps = { loadTokens: async () => { throw Object.assign(new Error("boom"), { code: "X" }); }, send: async () => ({ successCount: 0, failureCount: 0, invalidIndexes: [] }), removeTokens: async () => undefined, log: (m, c) => void logs.push(`${m}|${c}`) };
    assert.deepEqual(await notifyRiderOfferWith(deps, "p1", view), { sent: 0, failed: 0, removed: 0 });
    assert.deepEqual(logs, ["rider offer push failed|X"]);
  });
});

test("rate limit constants are present for every new route", () => {
  for (const k of ["offers", "offerAction", "pushToken", "heartbeat"] as const) {
    assert.ok(DISPATCH_LIMITS[k].ip > 0 && DISPATCH_LIMITS[k].partner > 0);
    assert.ok(DISPATCH_LIMITS[k].partner <= DISPATCH_LIMITS[k].ip);
  }
});

test("riders who let all the quick rounds pass are silent, before that they are not", () => {
  const asked = { ...EMPTY_STATE, offeredTo: ["r1"] };
  assert.deepEqual(silentRiders({ ...asked, reoffers: FAST_REOFFERS - 1 }), []);
  assert.deepEqual(silentRiders({ ...asked, reoffers: FAST_REOFFERS }), ["r1"]);
  // They are still asked: silence never blocks an offer.
  assert.equal(block(rider("r1", { silent: true })), null);
});
