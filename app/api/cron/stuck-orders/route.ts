import { NextRequest, after } from "next/server";
import { db, json, limitByIp } from "@/lib/shop/server";
import { bearerToken, sameSecret } from "@/lib/shop/growth/secrets";
import { alertStuck, findStuck } from "@/lib/shop/opsAlerts";
import { sweepTeamAlerts } from "@/lib/shop/teamAlerts";
import { askWhileWaiting } from "@/lib/shop/waitingOrders";
import { sweepProgram } from "@/lib/refundProgram/store";
import { deleteFolder } from "@/lib/refundProgram/media";
import { sweepBreaks, sweepClosing } from "@/lib/vendor/closing";
import { sweepRiders } from "@/lib/rider/closing";
import { sweepPromises } from "@/lib/promise/sweep";
import { sweepIncidents } from "@/lib/shop/watch";

export const dynamic = "force-dynamic";
// Stores and riders keep being asked after the answer (lib/shop/waitingOrders.ts askWhileWaiting).
export const maxDuration = 300;

// Every 15 minutes (vercel.json schedules): tells the owner's phone about orders and returns that are stuck,
// and asks the stores and riders again for every order that still waits for one. Only the Vercel
// scheduler, with the CRON_SECRET bearer token, may run it. Repeating it tells nobody twice. The response carries counts only.
export async function GET(req: NextRequest) {
  const ipLimited = limitByIp(req, "cron-stuck-orders", 30);
  if (ipLimited) return ipLimited;
  const secret = process.env.CRON_SECRET ?? "";
  if (secret.length < 16) return json({ ok: false, error: "The check is not configured." }, 503);
  if (!sameSecret(bearerToken(req.headers.get("authorization")), secret)) return json({ ok: false, error: "Not authorised." }, 401);
  after(() => askWhileWaiting(db()));
  // First, so what is over does not stay on the admin screen.
  await sweepIncidents(db());
  // The Refund Program: reminders, missed days, and deleting videos and photos when their time is over. It has its own
  // try, so neither job can stop the other.
  const refundProgram = await sweepProgram(db(), { deleteFolder }).catch(() => ({ error: true }));
  // Stores past their closing time switch off, and are reminded once when it is time to open.
  const stores = await sweepClosing(db()).catch(() => ({ error: true }));
  const breaks = await sweepBreaks(db()).catch(() => ({ error: true }));
  const riders = await sweepRiders(db()).catch(() => ({ error: true }));
  // Last: it goes by who is still on. Orders whose promised time cannot be kept get a new one (never throws).
  const promises = await sweepPromises(db());
  const now = Date.now();
  const stuck = await findStuck(db(), now);
  const team = await sweepTeamAlerts(db(), stuck, now);
  return json({ ok: true, ...(await alertStuck(db(), now, undefined, stuck)), team, refundProgram, stores, breaks, riders, promises });
}
