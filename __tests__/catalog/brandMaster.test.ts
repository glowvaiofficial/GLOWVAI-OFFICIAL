import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { approvedBrandNames, brandGate, brandSlug, buildPendingBrandDoc, isKnownBrand } from "../../lib/catalog/brandMaster";
import { distinctBrands } from "../../lib/catalog/brands";

describe("brandSlug", () => {
  test("lowercase alphanumerics and hyphens, same normalisation as the match key", () => {
    assert.equal(brandSlug("L'Oréal Paris"), "loreal-paris");
    assert.equal(brandSlug("  The Ordinary "), "ordinary");
    assert.equal(brandSlug("Mama-Earth & Co."), "mama-earth-and-co");
    assert.equal(brandSlug("LOREAL PARIS"), brandSlug("loreal  paris"));
    assert.match(brandSlug("Dr. Sheth's!!"), /^[a-z0-9]+(-[a-z0-9]+)*$/);
    assert.equal(brandSlug("***"), "");
    assert.equal(brandSlug(undefined), "");
  });
});

describe("isKnownBrand", () => {
  test("known through an approved name or a published product brand, case/punctuation-insensitive", () => {
    assert.equal(isKnownBrand("Lakme", ["LAKMÉ"], []), true);
    assert.equal(isKnownBrand("lakme", [], ["Lakme"]), true);
    assert.equal(isKnownBrand("L'Oreal", [], ["Loreal"]), true);
    assert.equal(isKnownBrand("Brand New Co", ["Lakme"], ["Nivea"]), false);
    assert.equal(isKnownBrand("", ["Lakme"], ["Nivea"]), false);
  });
});

describe("buildPendingBrandDoc", () => {
  test("the exact shape the admin screen reads", () => {
    const d = buildPendingBrandDoc({ name: "  Brand   New ", vendorId: "v1", requestId: "PR-1", now: 123 });
    assert.deepEqual(d, { name: "Brand New", nameKey: "brand-new", status: "PENDING", requestedByVendorId: "v1", requestId: "PR-1", createdAt: 123, decidedAt: null, decidedBy: null, decisionNote: null });
  });
  test("optional vendor and request ids are left out when absent", () => {
    const d = buildPendingBrandDoc({ name: "Acme", now: 1 });
    assert.equal("requestedByVendorId" in d, false);
    assert.equal("requestId" in d, false);
  });
});

describe("brandGate", () => {
  test("known brands change nothing", () => {
    assert.deepEqual(brandGate("Nivea", null, true), { action: "KNOWN" });
    assert.deepEqual(brandGate("Nivea", "APPROVED", false), { action: "KNOWN" });
  });
  test("unknown brand creates a pending doc; an existing pending doc is left alone", () => {
    assert.deepEqual(brandGate("Acme Co", null, false), { action: "CREATE_PENDING", slug: "acme-co" });
    assert.deepEqual(brandGate("Acme Co", "PENDING", false), { action: "PENDING_EXISTS", slug: "acme-co" });
  });
  test("a rejected brand is never reopened", () => {
    assert.deepEqual(brandGate("Acme Co", "REJECTED", false), { action: "REJECTED", slug: "acme-co" });
  });
});

describe("brand list = published brands UNION approved names", () => {
  test("approved docs only, pending/rejected never listed, case-insensitive dedupe, sorted", () => {
    const approved = approvedBrandNames([
      { name: "Zoya", status: "APPROVED" },
      { name: "Pending Co", status: "PENDING" },
      { name: "Rejected Co", status: "REJECTED" },
      { name: "nivea", status: "APPROVED" },
    ]);
    assert.deepEqual(approved, ["Zoya", "nivea"]);
    assert.deepEqual(distinctBrands(["Nivea", "Lakme", ...approved]), ["Lakme", "Nivea", "Zoya"]);
  });
  test("still capped at 500", () => {
    const many = Array.from({ length: 700 }, (_, i) => `Brand ${i}`);
    assert.equal(distinctBrands([...many, ...many]).length, 500);
  });
});
