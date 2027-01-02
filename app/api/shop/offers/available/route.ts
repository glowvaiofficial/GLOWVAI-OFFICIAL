import { NextRequest } from "next/server";
import { customerFrom, db, json, limitByIp, limitByUser } from "@/lib/shop/server";
import { availableCoupons } from "@/lib/shop/offerResolve";
import { billShownBy } from "@/lib/shop/bill";
import { readBillRules } from "@/lib/shop/billStore";
import { priceBag } from "@/lib/shop/pricedBag";
import { deviceIdOf } from "@/lib/shop/privacy/rules";
import { parseCartLines } from "@/lib/shop/variants";

export const dynamic = "force-dynamic";

// The coupons this customer can use on this bag, with what each saves, or what is missing for the minimum order. Codes kept
// for other customers, and codes the admin keeps off the list, are left out. Nothing about costs or limits is sent.
export async function POST(req: NextRequest) {
  const limited = limitByIp(req, "offers-available", 40);
  if (limited) return limited;
  const customer = await customerFrom(req);
  if (!customer) return json({ ok: false, error: "Sign in again to continue." }, 401);
  const userLimited = limitByUser(customer.uid, "offers-available", 20);
  if (userLimited) return userLimited;
  const body = (await req.json().catch(() => null)) as { lines?: unknown } | null;
  const parsed = parseCartLines(Array.isArray(body?.lines) ? body.lines : [], 20);
  if (!parsed.ok) return json({ ok: false, error: parsed.error }, 400);
  const store = db();
  const now = Date.now();
  const bill = billShownBy(req.headers) ? await readBillRules(store, now) : null;
  const bag = await priceBag(store, parsed.lines, customer.uid, now, bill);
  if (!bag.ok) return json({ ok: false, error: bag.error }, bag.status);
  if (bag.ok && !bag.discountsAllowed) return json({ ok: true, coupons: [] });
  return json({ ok: true, coupons: await availableCoupons(store, { lines: bag.lines, uid: customer.uid, phone: customer.phone, deviceId: deviceIdOf(req.headers), now, ...(bill ? { firstOrderDiscount: bill.firstOrderDiscount } : {}) }) });
}
