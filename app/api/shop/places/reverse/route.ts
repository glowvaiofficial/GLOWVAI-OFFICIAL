import { NextRequest } from "next/server";
import { customerFrom, json, limitByIpShared, limitByUserShared } from "@/lib/shop/server";
import { reverseGeocode } from "@/lib/shop/places/google";
import { inIndia } from "@/lib/shop/places/rules";

export const dynamic = "force-dynamic";

// The address at a map pin (Google Geocoding), for filling the address form: street, area, nearby landmark, city, pincode.
// GET ?lat=&lng=. Needs a customer session (a guest session is enough). Limits protect the paid Google key.
export async function GET(req: NextRequest) {
  const ipLimited = await limitByIpShared(req, "places-reverse", 40, 60_000);
  if (ipLimited) return ipLimited;
  const customer = await customerFrom(req);
  if (!customer) return json({ ok: false, error: "Sign in again to continue." }, 401);
  const userLimited = await limitByUserShared(customer.uid, "places-lookup", 120, 60 * 60 * 1000);
  if (userLimited) return userLimited;
  const lat = Number(req.nextUrl.searchParams.get("lat"));
  const lng = Number(req.nextUrl.searchParams.get("lng"));
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || !inIndia(lat, lng)) return json({ ok: false, error: "Put the pin inside India." }, 400);
  const place = await reverseGeocode(lat, lng);
  if (place === undefined) return json({ ok: false, error: "We could not look up this spot just now. Fill in the address yourself." }, 503);
  if (place === null) return json({ ok: true, place: null });
  return json({ ok: true, place });
}
