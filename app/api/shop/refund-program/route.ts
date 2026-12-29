import { NextRequest } from "next/server";
import { customerFrom, db, json, limitByIp, limitByUser, requirePhoneAccount } from "@/lib/shop/server";
import { deviceIdOf } from "@/lib/shop/privacy/rules";
import { canJoin, listMine } from "@/lib/refundProgram/store";
import { REACTION_PHOTOS, SCAN_MAX_AGE_DAYS, parseSkin, productEligible } from "@/lib/refundProgram/rules";

export const dynamic = "force-dynamic";

// The Refund Program for the signed-in customer. GET lists their own programs (one read per program and its claim).
// POST asks whether the option may be shown, with the latest scan summary the phone holds (numbers only, nothing is kept):
// { skin, products: [{ id, category }] }. The answer never says why it is hidden, and carries no budget, limit or cost.
// While the program is off, POST costs at most one cached read. The order route checks everything again.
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
    return json({ ok: false, error: "We could not load your programs. Please try again." }, 500);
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
  const skin = parseSkin(body.skin, now);
  const products = (Array.isArray(body.products) ? body.products : []).slice(0, 60).flatMap((p) => {
    const d = (p ?? {}) as Record<string, unknown>;
    return typeof d.id === "string" && /^[A-Za-z0-9_-]{1,80}$/.test(d.id) ? [{ id: d.id, category: typeof d.category === "string" ? d.category.slice(0, 80) : "" }] : [];
  });
  try {
    const { settings, blocked } = await canJoin(db(), { phone: a.customer.phone, deviceId: deviceIdOf(req.headers) }, skin, now);
    if (blocked) return json({ ok: true, show: false, needsScan: blocked === "SCAN_NEEDED" && products.some((p) => productEligible(settings, p)) });
    return json({
      ok: true, show: true, needsScan: false,
      productIds: products.filter((p) => productEligible(settings, p)).map((p) => p.id),
      cartTarget: settings.cartTarget, maxRefund: settings.maxRefund, days: settings.days, earlyDays: settings.earlyDays,
      penaltyPercent: settings.penaltyPercent, penaltyAfterMissed: settings.penaltyAfterMissed, cancelAfterMissed: settings.cancelAfterMissed,
      startWithinDays: settings.startWithinDays, claimWithinDays: settings.claimWithinDays, autoDeleteDays: settings.autoDeleteDays,
      rulesText: settings.rulesText, rulesVersion: settings.rulesVersion, reactionPhotos: REACTION_PHOTOS, scanMaxAgeDays: SCAN_MAX_AGE_DAYS,
    });
  } catch {
    // Not shown when it cannot be checked: the shop works on without it.
    return json({ ok: true, show: false, needsScan: false });
  }
}
