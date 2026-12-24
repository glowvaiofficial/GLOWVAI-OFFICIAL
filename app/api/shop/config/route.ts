import { NextRequest } from "next/server";
import { db, jsonPublic, limitByIp } from "@/lib/shop/server";
import { emiAvailable } from "@/glowvai-app/shared/payment-options.mjs";
import { readOrderRules } from "@/lib/shop/orderRulesStore";
import { SHOP_HOURS } from "@/lib/shop/slots";
import { DELIVERY_ETA_MINUTES } from "@/lib/shop/delivery";
import { readCategories } from "@/lib/shop/categoriesStore";

export const dynamic = "force-dynamic";

// Public switches the shop shows. EMI is offered only when the server flag RAZORPAY_EMI_ENABLED is "true" (set in the
// Vercel project, and enabled for the Razorpay account in the Razorpay dashboard). When the flag is off, nothing says
// EMI is available and the checkout does not ask Razorpay for EMI.
export async function GET(req: NextRequest) {
  const ipLimited = limitByIp(req, "config-get", 120);
  if (ipLimited) return ipLimited;
  // MIN_APP_VERSION (optional, for example "2.1.0"): customer apps older than this ask the person to update. Unset means no minimum.
  const raw = (process.env.MIN_APP_VERSION ?? "").trim();
  const minAppVersion = /^\d+\.\d+(\.\d+)?$/.test(raw) ? raw : "";
  // The owner's order rules (minimum order value, packaging and handling fee), so the app can show them before checkout.
  const orderRules = await readOrderRules(db());
  // The category tree (categories and subcategories), so the app and site show what the admin set up.
  const categories = await readCategories(db());
  return jsonPublic({ ok: true, payments: { emi: { available: emiAvailable(process.env) } }, orderRules, categories, shopHours: { openMinute: SHOP_HOURS.openMinute, closeMinute: SHOP_HOURS.closeMinute }, deliveryMinutes: DELIVERY_ETA_MINUTES, ...(minAppVersion ? { minAppVersion } : {}) });
}
