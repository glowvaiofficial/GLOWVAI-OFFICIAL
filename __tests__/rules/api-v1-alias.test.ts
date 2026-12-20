// /api/v1/* is a rewrite alias of /api/*; signed callbacks and cron are not aliased.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const nextConfig = createRequire(import.meta.url)("../../next.config.js") as { rewrites: () => Promise<{ source: string; destination: string }[]> };

async function rule() {
  const r = (await nextConfig.rewrites()).find((x) => x.source.startsWith("/api/v1/"));
  assert.ok(r, "v1 rewrite exists");
  return r!;
}
// Same matching idea as Next: the :path(...) regex must match the whole rest of the path.
const matches = (source: string, url: string) => new RegExp("^" + source.replace("/api/v1/:path(", "/api/v1/(").replace(/\)$/, ")") + "$").test(url);

test("v1 is a rewrite to /api/:path*", async () => {
  assert.equal((await rule()).destination, "/api/:path*");
});
test("v1 matches normal routes", async () => {
  const { source } = await rule();
  for (const u of ["/api/v1/shop/products", "/api/v1/auth/otp", "/api/v1/vendor/orders", "/api/v1/shop/payments/razorpay/create"]) assert.ok(matches(source, u), u);
});
test("webhook, cron and internal routes are not aliased", async () => {
  const { source } = await rule();
  for (const u of ["/api/v1/shop/payments/razorpay/webhook", "/api/v1/webhooks/resend", "/api/v1/cron/subscriptions", "/api/v1/internal/order-status", "/api/v1/shop/internal/refund"]) assert.ok(!matches(source, u), u);
});
test("the rewrite lists no /api (unversioned) source, so existing URLs are untouched", async () => {
  for (const r of await nextConfig.rewrites()) assert.ok(!/^\/api\/(?!v1\/)/.test(r.source), r.source);
});
test("the admin console rewrite still comes with ADMIN_CONSOLE_ORIGIN", async () => {
  process.env.ADMIN_CONSOLE_ORIGIN = "https://admin.example";
  try { assert.ok((await nextConfig.rewrites()).some((r) => r.source === "/admin2006/console/:path*")); } finally { delete process.env.ADMIN_CONSOLE_ORIGIN; }
});
