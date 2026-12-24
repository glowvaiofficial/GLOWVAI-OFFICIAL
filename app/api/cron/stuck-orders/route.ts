import { NextRequest } from "next/server";
import { db, json, limitByIp } from "@/lib/shop/server";
import { bearerToken, sameSecret } from "@/lib/shop/growth/secrets";
import { alertStuck } from "@/lib/shop/opsAlerts";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Every 15 minutes (vercel.json schedules): tells the owner's phone about orders and returns that are stuck. Only the Vercel
// scheduler, with the CRON_SECRET bearer token, may run it. Repeating it tells nobody twice. The response carries counts only.
export async function GET(req: NextRequest) {
  const ipLimited = limitByIp(req, "cron-stuck-orders", 30);
  if (ipLimited) return ipLimited;
  const secret = process.env.CRON_SECRET ?? "";
  if (secret.length < 16) return json({ ok: false, error: "The check is not configured." }, 503);
  if (!sameSecret(bearerToken(req.headers.get("authorization")), secret)) return json({ ok: false, error: "Not authorised." }, 401);
  return json({ ok: true, ...(await alertStuck(db())) });
}
