import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createBreaker } from "@/lib/shop/breaker";
import { requestLine } from "@/lib/shop/requestLog";

test("the breaker rests after repeated misses, tests once, and recovers", () => {
  const b = createBreaker({ failures: 3, restMs: 1000 });
  b.fail(0);
  b.fail(0);
  assert.equal(b.allows(0), true);
  b.fail(0);
  assert.equal(b.allows(500), false);
  assert.equal(b.allows(1000), true, "one test call after the rest");
  assert.equal(b.allows(1001), false, "others keep skipping while it is tested");
  b.ok();
  assert.equal(b.allows(1002), true);
});

test("a success between misses keeps the breaker closed", () => {
  const b = createBreaker({ failures: 2, restMs: 1000 });
  b.fail(0);
  b.ok();
  b.fail(0);
  assert.equal(b.allows(0), true);
});

test("only failed or slow requests are logged, as one JSON line", () => {
  const base = { api: "vendor" as const, route: "accept", requestId: "bom1::abc" };
  assert.equal(requestLine({ ...base, status: 200, ms: 100 }), null);
  assert.equal(JSON.parse(requestLine({ ...base, status: 200, ms: 2000 })!).event, "request_slow");
  const failed = JSON.parse(requestLine({ ...base, status: 500, ms: 10, error: "TypeError" })!);
  assert.deepEqual(failed, { event: "request_failed", ...base, status: 500, ms: 10, error: "TypeError" });
});

test("the server runs beside the database (Mumbai)", () => {
  assert.deepEqual(JSON.parse(readFileSync("vercel.json", "utf8")).regions, ["bom1"]);
});

test("every server call to Razorpay has a timeout", () => {
  for (const file of ["lib/shop/razorpay.ts", "lib/shop/refunds.ts", "lib/shop/paymentMethods/razorpayCustomers.ts"]) {
    const src = readFileSync(file, "utf8");
    const calls = src.match(/await (fetch|fetchImpl)\(/g)?.length ?? 0;
    const timeouts = src.match(/AbortSignal\.timeout\(/g)?.length ?? 0;
    assert.ok(calls > 0 && timeouts === calls, `${file}: ${calls} calls, ${timeouts} timeouts`);
  }
});
