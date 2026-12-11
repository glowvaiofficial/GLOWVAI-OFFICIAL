import { NextRequest } from "next/server";
import { customerFrom, json, limitByIpShared, limitByUserShared } from "@/lib/shop/server";
import { searchPlaces } from "@/lib/shop/places/google";

export const dynamic = "force-dynamic";

// Looks a typed place up (Google Geocoding), up to six places in India with their pin, city and pincode. GET ?q=
export async function GET(req: NextRequest) {
  const ipLimited = await limitByIpShared(req, "places-search", 40, 60_000);
  if (ipLimited) return ipLimited;
  const customer = await customerFrom(req);
  if (!customer) return json({ ok: false, error: "Sign in again to continue." }, 401);
  const userLimited = await limitByUserShared(customer.uid, "places-lookup", 120, 60 * 60 * 1000);
  if (userLimited) return userLimited;
  const q = (req.nextUrl.searchParams.get("q") ?? "").replace(/\s+/g, " ").trim().slice(0, 120);
  if (q.length < 3) return json({ ok: true, places: [] });
  const places = await searchPlaces(q);
  if (places === null) return json({ ok: false, error: "Search is not available just now. Fill in the address yourself." }, 503);
  return json({ ok: true, places });
}
