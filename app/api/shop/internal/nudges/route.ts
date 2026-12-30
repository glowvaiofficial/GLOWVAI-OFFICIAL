import { NextRequest, after } from "next/server";
import { db, json, limitByIp } from "@/lib/shop/server";
import { internalSecret, SIGNATURE_HEADER, TIMESTAMP_HEADER, verifyInternalRequest } from "@/lib/shop/refunds";
import { sanitiseLink } from "@/lib/shop/notifications/inbox";
import { isQuietHour } from "@/lib/shop/notifications/policy";
import { RUN_MS, overview, pushBroadcast, sendTest } from "@/lib/shop/nudges/run";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const MAX_BODY = 4096;
const text = (v: unknown, max: number): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");

// Server-to-server only: the admin panel, signed with INTERNAL_API_SECRET (lib/shop/refunds.ts).
//   { action: "OVERVIEW", days }                        the switches, the next days' messages and the last rounds (counts only)
//   { action: "BROADCAST", id }                         pushes a broadcast that the admin has just saved
//   { action: "TEST", title, body, imageUrl?, link? }   one push to the staff phones in admin_config/opsAlerts, nobody else
export async function POST(req: NextRequest) {
  const ipLimited = limitByIp(req, "internal-nudges", 60);
  if (ipLimited) return ipLimited;
  const secret = internalSecret();
  if (!secret) return json({ ok: false, code: "NOT_CONFIGURED", error: "INTERNAL_API_SECRET is not set on the shop server." }, 503);
  const raw = await req.text();
  if (raw.length > MAX_BODY) return json({ ok: false, code: "TOO_LARGE", error: "Request body is too large." }, 413);
  const verified = verifyInternalRequest({ secret, timestamp: req.headers.get(TIMESTAMP_HEADER), signature: req.headers.get(SIGNATURE_HEADER), rawBody: raw, now: Date.now() });
  if (!verified.ok) return json({ ok: false, code: "UNAUTHORISED", error: "Request signature is not valid." }, 401);
  let body: Record<string, unknown>;
  try {
    body = (JSON.parse(raw) ?? {}) as Record<string, unknown>;
  } catch {
    return json({ ok: false, code: "BAD_REQUEST", error: "Body must be JSON." }, 400);
  }

  const store = db();
  try {
    if (body.action === "OVERVIEW") return json({ ok: true, ...(await overview(store, Math.min(14, Math.max(1, Math.floor(Number(body.days)) || 3)))) });

    if (body.action === "BROADCAST") {
      const id = String(body.id ?? "");
      if (!/^[A-Za-z0-9-]{1,80}$/.test(id)) return json({ ok: false, code: "BAD_REQUEST", error: "No such broadcast." }, 400);
      const ref = store.collection("broadcasts").doc(id);
      if (!(await ref.get()).exists) return json({ ok: false, code: "NOT_FOUND", error: "No such broadcast." }, 404);
      // Marked first: whatever happens next, the 15-minute run finishes it.
      await ref.update({ push: { state: "waiting" } });
      if (isQuietHour(Date.now())) return json({ ok: true, state: "waiting" });
      after(() => pushBroadcast(store, id, Date.now() + RUN_MS).catch((err: unknown) => console.error("[nudges] broadcast failed", (err as { code?: unknown } | null)?.code ?? "UNKNOWN")));
      return json({ ok: true, state: "sending" });
    }

    if (body.action === "TEST") {
      const title = text(body.title, 60);
      const words = text(body.body, 140);
      if (!title || !words) return json({ ok: false, code: "BAD_REQUEST", error: "A test needs a title and a text." }, 400);
      const imageUrl = typeof body.imageUrl === "string" && body.imageUrl.startsWith("https://") ? body.imageUrl : null;
      const link = sanitiseLink(body.link);
      const phones = await sendTest(store, { title, body: words, imageUrl, link: (link ?? { kind: "path", value: "/notifications" }) as never });
      return json({ ok: true, phones });
    }
    return json({ ok: false, code: "BAD_REQUEST", error: "Unknown action." }, 400);
  } catch (err) {
    console.error("[nudges] request failed", (err as { code?: unknown } | null)?.code ?? "UNKNOWN");
    return json({ ok: false, code: "INTERNAL_ERROR", error: "That did not work. Please try again." }, 500);
  }
}
