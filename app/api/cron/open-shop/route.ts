import { NextRequest } from "next/server";
import { db, json, limitByIp } from "@/lib/shop/server";
import { bearerToken, sameSecret } from "@/lib/shop/growth/secrets";
import { openShop } from "@/lib/shop/waitingOrders";

export const dynamic = "force-dynamic";
// The stores keep being rung after the answer (lib/vendor/notify.ts keepRinging).
export const maxDuration = 300;

// Daily run at opening time (vercel.json schedules: 03:30 UTC, which is 09:00 IST, up to 15 minutes late on this plan).
// Rings the stores for the orders placed overnight. Only the Vercel scheduler, with the CRON_SECRET bearer token, may run it.
// Repeating it rings nobody twice. The response carries a count only.
export async function GET(req: NextRequest) {
  const ipLimited = limitByIp(req, "cron-open-shop", 30);
  if (ipLimited) return ipLimited;
  const secret = process.env.CRON_SECRET ?? "";
  if (secret.length < 16) return json({ ok: false, error: "The opening run is not configured." }, 503);
  if (!sameSecret(bearerToken(req.headers.get("authorization")), secret)) return json({ ok: false, error: "Not authorised." }, 401);
  return json({ ok: true, released: await openShop(db()) });
}
