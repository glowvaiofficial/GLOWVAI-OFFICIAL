import { NextRequest } from "next/server";
import { customerFrom, db, json, limitByIp, limitByUser, requirePhoneAccount } from "@/lib/shop/server";
import { deviceIdOf } from "@/lib/shop/privacy/rules";
import { canJoin, isWaiting, joinWaitlist, listMine } from "@/lib/refundProgram/store";
import { parseSkin } from "@/lib/refundProgram/rules";

export const dynamic = "force-dynamic";

// Glowvai Bharosa for the signed-in customer. GET lists their own (one read per membership and its claim). POST asks whether
// this customer may add it: { v: 2, skin } with the latest scan summary the phone holds (numbers only, nothing is kept).
// The answer is "add", "full" (with the waiting list) or "hide", and never says why it is hidden. { action: "notify" }
// joins the waiting list. The fee, the products and the rules come with GET /api/shop/discounts. Apps from before the fee
// existed do not send v: 2 and are never offered it, so nobody is charged a fee their app does not show.
async function who(req: NextRequest, route: string, ipMax: number, userMax: number) {
  const ipLimited = limitByIp(req, route, ipMax);
  if (ipLimited) return { res: ipLimited };
  const customer = await customerFrom(req);
  if (!customer) return { res: json({ ok: false, error: "Sign in again to continue." }, 401) };
  const gate = requirePhoneAccount(customer);
  if (gate) return { res: gate };
  const userLimited = limitByUser(customer.uid, route, userMax);
  if (userLimited) return { res: userLimited };
  return { customer };
}

export async function GET(req: NextRequest) {
  const a = await who(req, "refund-program-list", 120, 30);
  if (!a.customer) return a.res;
  try {
    return json({ ok: true, programs: await listMine(db(), a.customer.uid, Date.now()) });
  } catch {
    return json({ ok: false, error: "We could not load this. Please try again." }, 500);
  }
}

export async function POST(req: NextRequest) {
  const a = await who(req, "refund-program-check", 240, 60);
  if (!a.customer) return a.res;
  const raw = await req.text();
  if (raw.length > 12_000) return json({ ok: false, error: "That request is too large." }, 413);
  let body: Record<string, unknown>;
  try {
    body = (JSON.parse(raw) ?? {}) as Record<string, unknown>;
  } catch {
    return json({ ok: false, error: "Send the request as JSON." }, 400);
  }
  const now = Date.now();
  if (body.v !== 2) return json({ ok: true, show: false, needsScan: false });
  const store = db();
  try {
    const { blocked } = await canJoin(store, { phone: a.customer.phone, deviceId: deviceIdOf(req.headers) }, parseSkin(body.skin, now), now);
    const full = blocked === "FULL" || blocked === "CLOSED";
    if (body.action === "notify") {
      if (!full) return json({ ok: false, error: "A seat is open now. Go back to your order to add it." }, 409);
      await joinWaitlist(store, a.customer.uid, now);
      return json({ ok: true, may: "full", waiting: true });
    }
    if (!full) return json({ ok: true, may: blocked === null ? "add" : "hide" });
    return json({ ok: true, may: "full", waiting: await isWaiting(store, a.customer.uid) });
  } catch {
    if (body.action === "notify") return json({ ok: false, error: "That did not go through. Please try again." }, 500);
    // Not shown when it cannot be checked: the order works on without it.
    return json({ ok: true, may: "hide" });
  }
}
