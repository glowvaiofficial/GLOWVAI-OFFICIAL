// The team alerts (admin spec A22), the reorder reminder (app spec U12) and the app's own counts (U13).
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { closedStore, bigRefund, manyUninstalls, seatsFull, waitingTicket } from "../../lib/shop/teamAlertRules";
import { sweepTeamAlerts } from "../../lib/shop/teamAlerts";
import { raise } from "../../lib/shop/watch";
import { staffToTell } from "../../lib/shop/opsStaff";
import { daysToLookBack, dueLine, lastsDaysOf, remindOnDay } from "../../lib/shop/reorderRules";
import { sendReorderReminders } from "../../lib/shop/reorderReminders";
import { parseAppEvents, personKey } from "../../lib/shop/appEvents";

type Doc = Record<string, unknown>;
const NOON = Date.UTC(2027, 0, 2, 6, 30); // 12:00 in India
const MIN = 60_000;
const DAY = 86_400_000;
const at = (o: Doc | undefined, field: string) => field.split(".").reduce<unknown>((v, k) => (v as Doc | undefined)?.[k], o);

function memory(docs: Record<string, Doc>) {
  const merge = (path: string, v: Doc) => { docs[path] = { ...docs[path], ...v }; };
  const snap = (path: string): Doc => ({ id: path.split("/").pop(), ref: ref(path), exists: docs[path] !== undefined, data: () => docs[path], get: (k: string) => at(docs[path], k) });
  const ref = (path: string): Doc => ({
    path, get: async () => snap(path), set: async (v: Doc, o?: Doc) => { if (o?.merge) merge(path, v); else docs[path] = v; }, update: async (v: Doc) => merge(path, v),
    create: async (v: Doc) => { if (docs[path]) throw new Error("exists"); docs[path] = v; },
  });
  const query = (col: string, tests: ((o: Doc) => boolean)[]): Doc => {
    const rows = () => Object.keys(docs).filter((p) => p.startsWith(`${col}/`) && p.split("/").length === 2 && tests.every((t) => t(docs[p])));
    const q: Doc = {
      where: (f: string, op: string, v: never) => query(col, [...tests, (o) => { const x = at(o, f) as never; return op === "in" ? (v as unknown[]).includes(x) : op === ">" ? x > v : op === ">=" ? x >= v : op === "<" ? x < v : x === v; }]),
      get: async () => { const d = rows().map(snap); return { docs: d, empty: d.length === 0, size: d.length }; },
      count: () => ({ get: async () => ({ data: () => ({ count: rows().length }) }) }),
      doc: (id: string) => ref(`${col}/${id}`),
    };
    for (const m of ["limit", "orderBy", "select"]) q[m] = () => q;
    return q;
  };
  const getAll = async (...refs: { path: string }[]) => refs.map((r) => snap(r.path));
  return {
    collection: (c: string) => query(c, []), getAll,
    runTransaction: async (fn: (tx: unknown) => Promise<unknown>) => fn({ getAll, get: (r: { get: () => unknown }) => r.get(), set: (r: { path: string }, v: Doc, o?: Doc) => { if (o?.merge) merge(r.path, v); else docs[r.path] = v; }, update: (r: { path: string }, v: Doc) => merge(r.path, v) }),
  } as never;
}

describe("what the team is told", () => {
  test("a ticket after one hour without an answer", () => {
    const t = { status: "OPEN", createdAt: new Date(NOON - 61 * MIN).toISOString(), messages: [] };
    assert.equal(waitingTicket("T1", t, NOON)?.kind, "TICKET_WAITING");
    assert.equal(waitingTicket("T1", { ...t, createdAt: new Date(NOON - 59 * MIN).toISOString() }, NOON), null);
    assert.equal(waitingTicket("T1", { ...t, messages: [{}] }, NOON), null);
    assert.equal(waitingTicket("T1", { ...t, status: "RESOLVED" }, NOON), null);
  });
  test("a store that is off while the shop is open, not one on a break, off for a day, or at night", () => {
    const v = { uid: "a", name: "A", operating: true };
    const off = { isOnline: false, offline: { kind: "CLOSED_TODAY", backAt: null, at: NOON - 20 * MIN } };
    assert.equal(closedStore(off, v, true, NOON)?.kind, "VENDOR_CLOSED");
    assert.equal(closedStore(off, v, false, NOON), null);
    assert.equal(closedStore(off, { ...v, operating: false }, true, NOON), null);
    assert.equal(closedStore({ ...off, offline: { ...off.offline, at: NOON - 5 * MIN } }, v, true, NOON), null);
    assert.equal(closedStore({ ...off, offline: { ...off.offline, at: NOON - 2 * DAY } }, v, true, NOON), null);
    const pause = (backAt: number) => closedStore({ isOnline: false, offline: { kind: "BREAK", backAt, at: NOON - 60 * MIN } }, v, true, NOON);
    assert.equal(pause(NOON + MIN), null);
    assert.equal(pause(NOON - 16 * MIN)?.kind, "VENDOR_CLOSED");
  });
  test("refunds from ₹2,000, full seats, and uninstalls above the usual", () => {
    assert.equal(bigRefund("x", "GV-1", 1999), null);
    assert.equal(bigRefund("x", "GV-1", 2000)?.kind, "BIG_REFUND");
    assert.equal(seatsFull(49, 50, NOON), null);
    assert.equal(seatsFull(50, 50, NOON)?.kind, "BHAROSA_FULL");
    const days = (last: number, n = 8) => Array.from({ length: n }, (_, i) => ({ day: `2027-01-0${i + 1}`, uninstalls: i === n - 1 ? last : 3 }));
    assert.equal(manyUninstalls(days(6))?.kind, "UNINSTALLS_HIGH");
    assert.equal(manyUninstalls(days(5)), null);
    assert.equal(manyUninstalls(days(50, 4)), null);
  });
  test("each one once; over means closed; closed by staff means not again", async () => {
    const docs: Record<string, Doc> = {
      "admin_tickets/T1": { status: "OPEN", createdAt: new Date(NOON - 90 * MIN).toISOString(), messages: [] },
      "vendorApplications/VAPP-a": { isOnline: false, status: "APPROVED", offline: { kind: "CLOSED_TODAY", backAt: null, at: NOON - 30 * MIN } },
      "opsIncidents/other": { kind: "NO_RIDER", status: "OPEN", orderId: "GV-5" },
    };
    const store = memory(docs);
    const stuck = [{ key: "GV-1__late", id: "GV-1", reason: "", since: 1 }, { key: "GV-2__refund", id: "GV-2", reason: "", since: 1, amount: 2500 }, { key: "GV-3__refund", id: "GV-3", reason: "", since: 1, amount: 300 }];
    await sweepTeamAlerts(store, stuck, NOON);
    const kinds = () => Object.entries(docs).filter(([p, d]) => p.startsWith("opsIncidents/") && d.status === "OPEN").map(([, d]) => d.kind).sort();
    for (const k of ["LATE_ORDER", "TICKET_WAITING", "BIG_REFUND"]) assert.equal(kinds().filter((x) => x === k).length, 1, k);
    await sweepTeamAlerts(store, stuck, NOON + 15 * MIN);
    assert.equal(kinds().filter((x) => x === "LATE_ORDER").length, 1);
    docs["opsIncidents/ticket__T1"] = { ...docs["opsIncidents/ticket__T1"], status: "CLOSED", closedAt: NOON, closedBy: "staff" };
    await sweepTeamAlerts(store, [], NOON + 60 * MIN);
    assert.deepEqual(kinds().filter((k) => k === "LATE_ORDER" || k === "BIG_REFUND" || k === "TICKET_WAITING"), []);
    assert.ok(kinds().includes("NO_RIDER"));
  });
  test("one kind can go to some of the staff only, and the words name no customer", async () => {
    const store = memory({ "admin_config/opsAlerts": { uids: ["staff-one", "staff-two"], byAlert: { BIG_REFUND: ["staff-two", "stranger-x"], LATE_ORDER: [] } } });
    assert.deepEqual(await staffToTell(store, "BIG_REFUND"), ["staff-two"]);
    assert.deepEqual(await staffToTell(store, "LATE_ORDER"), []);
    assert.deepEqual(await staffToTell(store, "NO_RIDER"), ["staff-one", "staff-two"]);
    const said: string[] = [];
    await raise(store, bigRefund("GV-2", "GV-2", 2500)!, NOON, async (uid, t) => { said.push(`${uid} ${t.title} ${t.body}`); return 1; });
    assert.deepEqual(said, ["staff-two Big refund GV-2: ₹2,500 waits to be refunded."]);
  });
});

describe("the reorder reminder", () => {
  test("4 days before it runs out, later for more of the same", () => {
    assert.deepEqual([remindOnDay(5, 1), remindOnDay(30, 1), remindOnDay(30, 2), remindOnDay(3, 1)], [1, 26, 56, 1]);
    assert.deepEqual(daysToLookBack([5]), [1, 6, 11]);
    assert.deepEqual([lastsDaysOf(0), lastsDaysOf("30"), lastsDaysOf(30)], [null, null, 30]);
    assert.equal(dueLine([{ productId: "p", quantity: 1 }], new Map([["p", 5]]), 2), null);
  });
  test("goes once to who got it and has not bought it again", async () => {
    const delivered = NOON - DAY;
    const order = (uid: string, over: Doc = {}) => ({ status: "DELIVERED", userId: uid, createdAt: delivered - MIN, deliveredAt: delivered, items: [{ productId: "p1", quantity: 1 }], ...over });
    const docs: Record<string, Doc> = {
      "products/p1": { lastsDays: 5 }, "products/p2": {},
      "orders/GV-1": order("u1"), "orders/GV-2": order("u2"), "orders/GV-3": order("u3", { items: [{ productId: "p2", quantity: 1 }] }),
      "orders/GV-4": { status: "PLACED", userId: "u2", createdAt: NOON, items: [{ productId: "p1", quantity: 1 }] },
    };
    const told: string[] = [];
    const tell = async (uid: string, e: { type: string }) => { told.push(`${uid} ${e.type}`); return { inApp: true, push: "sent" as const }; };
    assert.deepEqual(await sendReorderReminders(memory(docs), NOON - 3 * 60 * MIN, tell), { told: 0 }); // 9 am
    assert.deepEqual(await sendReorderReminders(memory(docs), NOON, tell), { told: 1 });
    assert.deepEqual(await sendReorderReminders(memory(docs), NOON + 15 * MIN, tell), { told: 0 });
    delete docs["nudgeRuns/reorder"]; // a run that stopped half way
    assert.deepEqual(await sendReorderReminders(memory(docs), NOON + 30 * MIN, tell), { told: 0 });
    assert.deepEqual(told, ["u1 reorder_reminder"]);
  });
});

describe("the app's counts", () => {
  test("only known names and whole numbers, and a key that names nobody", () => {
    assert.deepEqual(parseAppEvents({ counts: { app_open: 2, scan_done: 999, name: 1, scan_start: -1, add_to_cart: 1.5 }, device: "device-12345" }), { counts: { app_open: 2, scan_done: 50 }, device: "device-12345" });
    for (const bad of [null, {}, { counts: {} }, { counts: { x: 1 } }]) assert.equal(parseAppEvents(bad), null);
    assert.match(personKey("user-1", null)!, /^[0-9a-f]{32}$/);
    assert.notEqual(personKey("same", null), personKey(null, "same"));
    assert.equal(personKey(null, null), null);
  });
});
