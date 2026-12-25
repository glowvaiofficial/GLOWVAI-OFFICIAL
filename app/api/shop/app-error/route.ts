import { NextRequest } from "next/server";
import { APPS, appErrorText, parseAppError } from "@/lib/shop/appErrors";
import { db, json, limitByIp, overLimit } from "@/lib/shop/server";
import { raise } from "@/lib/shop/watch";

export const dynamic = "force-dynamic";

// A crash or a failed screen, sent by the customer, vendor or rider app: { app, build, screen, message, fatal }. No sign-in, as
// an app can fail before it. Nothing about the person is accepted: the text is cleaned (lib/shop/appErrors.ts) and grouped, and
// becomes one alert for the team. Limits: 6 a minute per address, 120 an hour for everyone together. The answer never says more than ok.
export async function POST(req: NextRequest) {
  const limited = limitByIp(req, "app-error", 6);
  if (limited) return limited;
  const raw = await req.text().catch(() => "");
  if (raw.length > 4096) return json({ ok: false, error: "Too large." }, 413);
  let body: unknown = null;
  try {
    body = JSON.parse(raw);
  } catch {
    // Not JSON: refused below.
  }
  const e = parseAppError(body);
  if (!e) return json({ ok: false, error: "Nothing to report." }, 400);
  if (await overLimit("app-errors-hour", 120, 3_600_000, true)) return json({ ok: true });
  await raise(db(), { kind: "APP_ERROR", side: "APP", orderId: "", partyId: e.app, partyName: APPS[e.app], id: e.id, detail: appErrorText(e) });
  return json({ ok: true });
}
