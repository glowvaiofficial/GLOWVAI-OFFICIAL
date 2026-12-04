import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DISPATCH_LIMITS } from "../../lib/rider/dispatch/logic";

// Rate-limit policy (docs/RATE-LIMITS-2026-12.md): an authenticated poll route has a high coarse per-IP cap (a carrier or
// a family Wi-Fi puts many users behind one address) and a per-user cap of at least 3x what the real client sends.
const MIN_IP = 300;
const HEADROOM = 3;

interface Poll { kind: "shop" | "vendor" | "rider"; file: string; name: string; userName?: string; perMin: number; dispatch?: keyof typeof DISPATCH_LIMITS }

export const POLL_ROUTES: Poll[] = [
  { kind: "shop", file: "app/api/shop/orders/[id]/tracking/route.ts", name: "order-tracking-live", perMin: 10 }, // 6 s
  { kind: "shop", file: "app/api/shop/orders/[id]/route.ts", name: "order-track", perMin: 8 }, // 8 s
  { kind: "shop", file: "app/api/shop/orders/route.ts", name: "orders-get", userName: "orders", perMin: 5 }, // 12 s
  { kind: "vendor", file: "app/api/vendor/orders/route.ts", name: "orders", perMin: 12 }, // 5 s
  { kind: "vendor", file: "app/api/vendor/me/route.ts", name: "me", perMin: 2 },
  { kind: "rider", file: "app/api/rider/offers/route.ts", name: "offers", perMin: 12, dispatch: "offers" }, // 5 s
  { kind: "rider", file: "app/api/rider/deliveries/route.ts", name: "deliveries", perMin: 12 }, // home 10 s + delivery screen 10 s
  { kind: "rider", file: "app/api/rider/earnings/route.ts", name: "earnings", perMin: 1 },
  { kind: "rider", file: "app/api/rider/me/route.ts", name: "me", perMin: 1 },
  { kind: "rider", file: "app/api/rider/history/route.ts", name: "history", perMin: 1 },
  { kind: "rider", file: "app/api/rider/heartbeat/route.ts", name: "heartbeat", perMin: 1, dispatch: "heartbeat" },
  { kind: "rider", file: "app/api/rider/location/route.ts", name: "location", perMin: 6 }, // 10 s
];

function caps(p: Poll): { ip: number; user: number } {
  const src = readFileSync(p.file, "utf8");
  if (p.kind === "shop") {
    const ip = src.match(new RegExp(String.raw`limitByIp\(req, "${p.name}", (\d+)\)`));
    const user = src.match(new RegExp(String.raw`limitByUser\([\w.]+, "${p.userName ?? p.name}", (\d+)\)`));
    assert.ok(ip && user, `${p.file}: limits not found`);
    return { ip: Number(ip[1]), user: Number(user[1]) };
  }
  if (p.kind === "vendor") {
    const m = src.match(new RegExp(String.raw`route: "${p.name}", ip: perMinute\((\d+)\), user: perMinute\((\d+)\)`));
    assert.ok(m, `${p.file}: limits not found`);
    return { ip: Number(m[1]), user: Number(m[2]) };
  }
  if (p.dispatch) return { ip: DISPATCH_LIMITS[p.dispatch].ip, user: DISPATCH_LIMITS[p.dispatch].partner };
  const m = src.match(new RegExp(String.raw`route: "${p.name}",.*?ip: \{ max: (\d+),.*?partner: \{ max: (\d+),`));
  assert.ok(m, `${p.file}: limits not found`);
  return { ip: Number(m[1]), user: Number(m[2]) };
}

describe("rate-limit policy for authenticated poll routes", () => {
  for (const p of POLL_ROUTES) {
    test(`${p.kind} ${p.name}: IP cap >= ${MIN_IP}, user cap >= ${HEADROOM}x the client rate`, () => {
      const c = caps(p);
      assert.ok(c.ip >= MIN_IP, `${p.file}: IP cap ${c.ip} is below ${MIN_IP}/min`);
      assert.ok(c.user >= HEADROOM * p.perMin, `${p.file}: user cap ${c.user} is below ${HEADROOM}x ${p.perMin}/min`);
    });
  }
  test("every 429 helper sends Retry-After", () => {
    assert.match(readFileSync("lib/shop/server.ts", "utf8"), /"Retry-After"/);
    assert.match(readFileSync("lib/vendor/http.ts", "utf8"), /"Retry-After"/);
    assert.match(readFileSync("lib/rider/http.ts", "utf8"), /"Retry-After"/);
  });
  test("sensitive routes keep strict IP limits", () => {
    assert.match(readFileSync("app/api/shop/orders/route.ts", "utf8"), /orders-post/);
    assert.match(readFileSync("app/api/rider/signin/route.ts", "utf8"), /ip: \{ max: 5,/);
  });
});
