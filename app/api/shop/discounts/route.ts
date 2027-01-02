import { NextRequest } from "next/server";
import { db, jsonPublic, limitByIp } from "@/lib/shop/server";
import { discountRules } from "@/lib/shop/pricingStore";
import { readBillRules } from "@/lib/shop/billStore";
import { publicBharosa } from "@/lib/refundProgram/store";
import { loadMaintenance } from "@/lib/shop/maintenance";

export const dynamic = "force-dynamic";

const SOON_MS = 10 * 60_000;

// The product discounts running now (and those starting in the next 10 minutes), so open apps show the new price without an
// update. Public and read only: the percentage, what it covers and its times, the bill rules, and the Glowvai Bharosa products with its fee and rules. The price charged is always worked out again on
// the server. Cached 5 seconds.
export async function GET(req: NextRequest) {
  const limited = limitByIp(req, "discounts-get", 120);
  if (limited) return limited;
  const now = Date.now();
  const rules = (await discountRules(db(), now)).filter((r) => r.enabled && r.startsAt <= now + SOON_MS && (r.endsAt === null || r.endsAt > now));
  // Open apps ask this route once a minute, so maintenance mode reaches them here too. Unknown (null) changes nothing.
  const maintenance = await loadMaintenance(db(), now).catch(() => null);
  const [bill, bharosa] = await Promise.all([readBillRules(db(), now), publicBharosa(db(), now)]);
  return jsonPublic({ ok: true, now, maintenance, bill, ...(bharosa === undefined ? {} : { bharosa }), rules: rules.map((r) => ({ id: r.id, scope: r.scope, target: r.target, percent: r.percent, startsAt: r.startsAt, endsAt: r.endsAt, enabled: true })) }, 5, 5);
}
