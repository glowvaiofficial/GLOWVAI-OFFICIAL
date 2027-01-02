import { NextRequest } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { APP_EVENT_DAYS, eventDay, parseAppEvents, personKey } from "@/lib/shop/appEvents";
import { customerFrom, db, json, limitByIp, limitByUser } from "@/lib/shop/server";

export const dynamic = "force-dynamic";

// The app's own counts (opened, scanned, added to the bag, ordered), sent in small batches: { counts, device }. Only known names and
// whole numbers are kept, per person and day, under a hash. No product, place, phone or name is accepted.
export async function POST(req: NextRequest) {
  const ipLimited = limitByIp(req, "app-events", 60);
  if (ipLimited) return ipLimited;
  const raw = await req.text().catch(() => "");
  if (raw.length > 1000) return json({ ok: false, error: "Too large." }, 413);
  let body: unknown = null;
  try {
    body = JSON.parse(raw);
  } catch {
    // Not JSON: refused below.
  }
  const events = parseAppEvents(body);
  if (!events) return json({ ok: false, error: "Nothing to count." }, 400);
  const customer = await customerFrom(req);
  const key = personKey(customer && !customer.anonymous ? customer.uid : null, events.device ?? customer?.uid ?? null);
  if (!key) return json({ ok: false, error: "Nothing to count." }, 400);
  const limited = limitByUser(key, "app-events", 20);
  if (limited) return limited;
  const now = Date.now();
  const day = eventDay(now);
  const add = Object.fromEntries(Object.entries(events.counts).map(([name, n]) => [name, FieldValue.increment(n)]));
  await db().collection(APP_EVENT_DAYS).doc(day).collection("people").doc(key).set({ ...add, day, updatedAt: now }, { merge: true });
  return json({ ok: true });
}
