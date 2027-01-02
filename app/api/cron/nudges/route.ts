import { NextRequest } from "next/server";
import { db, json, limitByIp } from "@/lib/shop/server";
import { bearerToken, sameSecret } from "@/lib/shop/growth/secrets";
import { sendReorderReminders } from "@/lib/shop/reorderReminders";
import { RUN_MS, pushWaiting, runNudges, runPartners } from "@/lib/shop/nudges/run";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

// Every 15 minutes of the day (vercel.json schedules): the morning, afternoon and evening message (lib/shop/nudges/rules.ts),
// the one message a day for stores and online riders (partners.ts), and the broadcasts that waited for the morning. Only the Vercel scheduler, with the CRON_SECRET bearer token, may run it.
// Repeating it sends nothing twice. The response carries counts only.
export async function GET(req: NextRequest) {
  const ipLimited = limitByIp(req, "cron-nudges", 30);
  if (ipLimited) return ipLimited;
  const secret = process.env.CRON_SECRET ?? "";
  if (secret.length < 16) return json({ ok: false, error: "The messages are not configured." }, 503);
  if (!sameSecret(bearerToken(req.headers.get("authorization")), secret)) return json({ ok: false, error: "Not authorised." }, 401);
  const until = Date.now() + RUN_MS;
  const store = db();
  // Each has its own try, so none can stop the others.
  const broadcasts = await pushWaiting(store, until).catch((err: unknown) => failed("broadcasts", err));
  const automatic = await runNudges(store, until).catch((err: unknown) => failed("automatic", err));
  const partners = await runPartners(store, until).catch((err: unknown) => failed("partners", err));
  const reorder = await sendReorderReminders(store).catch((err: unknown) => failed("reorder", err));
  const ok = reorder !== null && broadcasts !== null && automatic !== null && partners !== null;
  return json({ ok, reorder, broadcasts, partners, slot: automatic?.slot ?? null, people: automatic?.result?.people ?? 0, phones: automatic?.result?.sent ?? 0 }, ok ? 200 : 500);
}

function failed(what: string, err: unknown): null {
  console.error(`[nudges] ${what} failed`, (err as { code?: unknown } | null)?.code ?? "UNKNOWN");
  return null;
}
