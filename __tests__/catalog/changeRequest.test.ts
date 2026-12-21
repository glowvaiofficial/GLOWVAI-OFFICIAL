import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ChangeRefused, ownNewest, parseChangeRequest, submitChangeRequest, toChangeView, type ChangeRequestInput, type ChangeTx } from "../../lib/catalog/changeRequest";

type Doc = Record<string, unknown>;

class Fake {
  products = new Map<string, Doc>([["p1", { status: "PUBLISHED" }], ["draft", { status: "DRAFT" }]]);
  stock = new Set<string>(); // "uid/productId[::variant]"
  requests: Doc[] = [];
  days = new Map<string, number>(); // "uid/day"
  productWrites = 0;
  tx(uid: string): ChangeTx {
    return {
      readProduct: async (id) => this.products.get(id) ?? null,
      stocksProduct: async (pid, vid) => (vid ? this.stock.has(`${uid}/${pid}::${vid}`) : [...this.stock].some((k) => k.startsWith(`${uid}/${pid}`))),
      readDayCount: async (d) => this.days.get(`${uid}/${d}`) ?? 0,
      hasOpen: async (pid, f) => this.requests.some((r) => r.vendorId === uid && r.productId === pid && r.field === f && r.status === "PENDING"),
      writeRequest: (d) => { this.requests.push(d); },
      writeDayCount: (d, n) => { this.days.set(`${uid}/${d}`, n); },
    };
  }
}
const base = { productId: "p1", field: "mrp", proposedValue: "799", reason: "Old price on the pack" };
const ok = (b: unknown): ChangeRequestInput => {
  const r = parseChangeRequest(b);
  assert.ok(r.ok, JSON.stringify(r));
  return (r as { ok: true; value: ChangeRequestInput }).value;
};
const NOW = Date.UTC(2026, 11, 21, 6, 0, 0);
const refused = async (p: Promise<unknown>, code: string) => assert.rejects(p, (e: unknown) => e instanceof ChangeRefused && e.code === code);

describe("parseChangeRequest", () => {
  test("accepts a valid body and trims", () => {
    const v = ok({ ...base, proposedValue: "  799  ", currentValue: " 699 ", variantId: "v-30ml" });
    assert.equal(v.proposedValue, "799");
    assert.equal(v.currentValue, "699");
    assert.equal(v.variantId, "v-30ml");
  });
  test("field must be one of the six", () => {
    for (const f of ["mrp", "name", "size", "barcode", "image", "other"]) assert.ok(parseChangeRequest({ ...base, field: f }).ok);
    for (const f of ["price", "status", "", 5, undefined]) assert.equal(parseChangeRequest({ ...base, field: f }).ok, false);
  });
  test("proposedValue and reason required; length caps; control chars refused", () => {
    assert.equal(parseChangeRequest({ ...base, proposedValue: "   " }).ok, false);
    assert.equal(parseChangeRequest({ ...base, reason: undefined }).ok, false);
    assert.equal(parseChangeRequest({ ...base, proposedValue: "x".repeat(501) }).ok, false);
    assert.ok(parseChangeRequest({ ...base, proposedValue: "x".repeat(500) }).ok);
    assert.equal(parseChangeRequest({ ...base, reason: "y".repeat(501) }).ok, false);
    assert.equal(parseChangeRequest({ ...base, currentValue: "z".repeat(201) }).ok, false);
    assert.equal(parseChangeRequest({ ...base, reason: "bad\u0007char" }).ok, false);
    assert.equal(parseChangeRequest({ ...base, proposedValue: "a\nb" }).ok, false);
    assert.equal(parseChangeRequest({ ...base, proposedValue: 799 }).ok, false);
  });
  test("bad product id, bad variant, unknown keys (vendorId, status) refused", () => {
    assert.equal(parseChangeRequest({ ...base, productId: "../x" }).ok, false);
    assert.equal(parseChangeRequest({ ...base, variantId: "no spaces!" }).ok, false);
    assert.equal(parseChangeRequest({ ...base, vendorId: "other" }).ok, false);
    assert.equal(parseChangeRequest({ ...base, status: "APPROVED" }).ok, false);
    assert.equal(parseChangeRequest(null).ok, false);
    assert.equal(parseChangeRequest([]).ok, false);
  });
});

describe("submitChangeRequest", () => {
  test("writes exactly the specified document, vendor from caller, no product write", async () => {
    const f = new Fake();
    f.stock.add("vA/p1");
    const before = JSON.stringify([...f.products]);
    const doc = await submitChangeRequest(f.tx("vA"), "vA", ok({ ...base, currentValue: "699" }), NOW);
    assert.deepEqual(Object.keys(doc).sort(), ["createdAt", "currentValue", "decidedAt", "decidedBy", "decisionNote", "field", "productId", "proposedValue", "reason", "status", "vendorId"].sort());
    assert.equal(doc.vendorId, "vA");
    assert.equal(doc.status, "PENDING");
    assert.equal(doc.createdAt, NOW);
    assert.equal(doc.decidedAt, null);
    assert.equal(doc.decidedBy, null);
    assert.equal(doc.decisionNote, null);
    assert.equal(f.requests.length, 1);
    assert.equal(JSON.stringify([...f.products]), before);
  });
  test("optional fields omitted when absent", async () => {
    const f = new Fake();
    f.stock.add("vA/p1");
    const doc = await submitChangeRequest(f.tx("vA"), "vA", ok(base), NOW);
    assert.equal("variantId" in doc, false);
    assert.equal("currentValue" in doc, false);
  });
  test("unknown product 404, unpublished refused", async () => {
    const f = new Fake();
    f.stock.add("vA/nope");
    f.stock.add("vA/draft");
    await refused(submitChangeRequest(f.tx("vA"), "vA", ok({ ...base, productId: "nope" }), NOW), "NOT_FOUND");
    await refused(submitChangeRequest(f.tx("vA"), "vA", ok({ ...base, productId: "draft" }), NOW), "PRODUCT_NOT_PUBLISHED");
    assert.equal(f.requests.length, 0);
  });
  test("ownership: a vendor that does not stock the product is refused, even if another does", async () => {
    const f = new Fake();
    f.stock.add("vB/p1");
    await refused(submitChangeRequest(f.tx("vA"), "vA", ok(base), NOW), "NOT_STOCKED");
    f.stock.add("vA/p1::v-30ml");
    await refused(submitChangeRequest(f.tx("vA"), "vA", ok({ ...base, variantId: "v-50ml" }), NOW), "NOT_STOCKED");
    await submitChangeRequest(f.tx("vA"), "vA", ok({ ...base, variantId: "v-30ml" }), NOW);
  });
  test("dedupe: second open request for the same (vendor, product, field) is ALREADY_OPEN; other field or vendor is fine", async () => {
    const f = new Fake();
    f.stock.add("vA/p1");
    f.stock.add("vB/p1");
    await submitChangeRequest(f.tx("vA"), "vA", ok(base), NOW);
    await refused(submitChangeRequest(f.tx("vA"), "vA", ok(base), NOW + 1), "ALREADY_OPEN");
    await submitChangeRequest(f.tx("vA"), "vA", ok({ ...base, field: "name" }), NOW + 2);
    await submitChangeRequest(f.tx("vB"), "vB", ok(base), NOW + 3);
    f.requests[0].status = "APPROVED"; // decided: a new one may be opened
    await submitChangeRequest(f.tx("vA"), "vA", ok(base), NOW + 4);
  });
  test("daily cap of 5 per vendor, resets next IST day, per vendor", async () => {
    const f = new Fake();
    f.stock.add("vA/p1");
    f.stock.add("vB/p1");
    for (const field of ["mrp", "name", "size", "barcode", "image"]) await submitChangeRequest(f.tx("vA"), "vA", ok({ ...base, field }), NOW);
    await refused(submitChangeRequest(f.tx("vA"), "vA", ok({ ...base, field: "other" }), NOW), "DAILY_LIMIT");
    await submitChangeRequest(f.tx("vB"), "vB", ok(base), NOW);
    for (const r of f.requests) r.status = "REJECTED";
    await submitChangeRequest(f.tx("vA"), "vA", ok(base), NOW + 86_400_000);
  });
});

describe("listing and wiring", () => {
  test("ownNewest returns only this vendor's, newest first, max 50, no vendorId/decidedBy", () => {
    const rows = Array.from({ length: 60 }, (_, i) => ({ id: `r${i}`, data: { vendorId: "vA", productId: "p1", field: "mrp", proposedValue: "1", reason: "r", status: "PENDING", createdAt: i, decidedBy: "admin1" } }));
    rows.push({ id: "foreign", data: { vendorId: "vB", productId: "p1", field: "mrp", proposedValue: "1", reason: "r", status: "PENDING", createdAt: 999, decidedBy: "admin1" } });
    const out = ownNewest("vA", rows);
    assert.equal(out.length, 50);
    assert.equal(out[0].id, "r59");
    assert.ok(out.every((r) => r.id !== "foreign"));
    assert.equal(JSON.stringify(out).includes("admin1"), false);
    assert.equal("vendorId" in toChangeView("x", rows[0].data), false);
  });
  test("route: uses token uid, never writes products, shared limiter, body cap via readJson", () => {
    const src = readFileSync("app/api/vendor/catalog/change-request/route.ts", "utf8");
    assert.match(src, /me\.uid/);
    assert.match(src, /shared: true/);
    assert.match(src, /readJson\(req\)/);
    assert.match(src, /mayManageStore/);
    assert.equal(/collection\("products"\)\.doc\([^)]*\)\s*\.(set|update|create|delete)/.test(src), false);
    assert.equal(/tx\.(set|update|create|delete)\([^)]*products/.test(src), false);
    assert.match(src, /where\("vendorId", "==", me\.uid\)/);
  });
});
