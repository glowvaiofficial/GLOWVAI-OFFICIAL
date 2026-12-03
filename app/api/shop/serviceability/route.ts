import { NextRequest } from "next/server";
import { db, json, limitByIp } from "@/lib/shop/server";
import { serviceVerdict } from "@/lib/shop/serviceAreas";

export const dynamic = "force-dynamic";

// Can GlowVai deliver to this pincode right now? Reads the admin Service Areas (none configured: yes). Public, nothing
// personal; the same rule placeOrderCore applies when the order is placed. Limit: 60 requests a minute per IP address.
export async function GET(req: NextRequest) {
  const limited = limitByIp(req, "serviceability-get", 60);
  if (limited) return limited;
  const pincode = (req.nextUrl.searchParams.get("pincode") ?? "").trim();
  if (!/^\d{6}$/.test(pincode)) return json({ ok: false, error: "Enter a 6-digit pincode." }, 400);
  const v = await serviceVerdict(db(), pincode);
  if (v.serviceable) return json({ ok: true, serviceable: true, area: v.area });
  return json({ ok: true, serviceable: false, reason: v.reason, message: v.message });
}
