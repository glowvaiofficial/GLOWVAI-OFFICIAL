import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { clientSourceOf } from "../../lib/shop/clientSource";
import { accountRecord, planAccountWrite } from "../../lib/shop/account/rules";

const headers = (v: string | null) => ({ get: (name: string) => (name.toLowerCase() === "x-glowvai-client" ? v : null) });

describe("X-Glowvai-Client", () => {
  test("app and customer_app (any case, padded) mean the native app", () => {
    assert.equal(clientSourceOf(headers("app")), "customer_app");
    assert.equal(clientSourceOf(headers(" APP ")), "customer_app");
    assert.equal(clientSourceOf(headers("customer_app")), "customer_app");
  });
  test("no header, an empty one or anything else is the website", () => {
    assert.equal(clientSourceOf(headers(null)), "web_shop");
    assert.equal(clientSourceOf(headers("")), "web_shop");
    assert.equal(clientSourceOf(headers("browser")), "web_shop");
    assert.equal(clientSourceOf(headers("admin")), "web_shop");
  });
  test("a new account takes the source the client declared; the default stays web_shop", () => {
    assert.equal(accountRecord("u", "+919876543210", 1).source, "web_shop");
    const plan = planAccountWrite(undefined, "u", "+919876543210", 1, "customer_app");
    assert.equal(plan.kind, "create");
    if (plan.kind === "create") assert.equal(plan.record.source, "customer_app");
  });
  test("an existing account keeps its source; a blank source is filled from the declared client", () => {
    const base = { uid: "u", phone: "+919876543210", phoneVerified: true, createdAt: 1, role: "customer", onboardingCompleted: false, consents: { marketing: false, analytics: false } };
    const kept = planAccountWrite({ ...base, source: "web_shop" }, "u", "+919876543210", 2, "customer_app");
    assert.equal(kept.kind === "existing" && "source" in kept.update, false);
    const filled = planAccountWrite({ ...base }, "u", "+919876543210", 2, "customer_app");
    assert.equal(filled.kind === "existing" && filled.update.source, "customer_app");
  });
});
