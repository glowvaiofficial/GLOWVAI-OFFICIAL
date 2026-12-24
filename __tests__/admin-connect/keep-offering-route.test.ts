// The shop's own call to go on offering an order: only on a fresh, signed request.
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { SIGNATURE_HEADER, signInternalRequest, TIMESTAMP_HEADER } from "../../lib/shop/refunds";
import { POST } from "../../app/api/shop/internal/keep-offering/route";

describe("the internal keep-offering route", () => {
  test("refuses a missing, wrong or old signature, and a bad order id", async () => {
    const secret = "test-secret-test-secret-test-secret-1234";
    const before = process.env.INTERNAL_API_SECRET;
    process.env.INTERNAL_API_SECRET = secret;
    try {
      const call = async (body: string, headers: Record<string, string>) => (await POST(new NextRequest("https://shop.test/api/shop/internal/keep-offering", { method: "POST", body, headers }))).status;
      const signed = (body: string, at: number, key = secret) => ({ [TIMESTAMP_HEADER]: String(at), [SIGNATURE_HEADER]: signInternalRequest(key, String(at), body) });
      const body = JSON.stringify({ orderId: "GV-1" });
      assert.equal(await call(body, {}), 401);
      assert.equal(await call(body, signed(body, Date.now(), "x".repeat(40))), 401);
      assert.equal(await call(body, signed(body, Date.now() - 301_000)), 401);
      assert.equal(await call(JSON.stringify({ orderId: "GV-2" }), signed(body, Date.now())), 401);
      const bad = JSON.stringify({ orderId: "a/b" });
      assert.equal(await call(bad, signed(bad, Date.now())), 400);
    } finally {
      if (before === undefined) delete process.env.INTERNAL_API_SECRET;
      else process.env.INTERNAL_API_SECRET = before;
    }
  });
});
