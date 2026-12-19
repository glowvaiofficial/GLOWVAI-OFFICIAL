import { NextRequest } from "next/server";
import { db, json, jsonPublic, limitByIp } from "@/lib/shop/server";
import { canServe, cleanCampaign, counterId, hasDailyLimit, isLive, matchesCity, MAX_ADS_PER_SLOT, parsePlacement, toPublicAd } from "@/lib/shop/ads";

export const dynamic = "force-dynamic";

// Sponsored slots, public and read only: GET /api/shop/ads?placement=home|category|search. Returns at most 3 campaigns
// that are live now and whose daily impression cap, impression budget and click budget are not used up (0 = unlimited),
// and, when the campaign lists cities AND the request sends ?city=, that match the city (no city sent = still shown), with only the fields a customer may see. It is
// separate from recommendations and search: sponsorship never changes their order. Limit: 120 requests a minute per IP.
export async function GET(req: NextRequest) {
  const limited = limitByIp(req, "shop-ads-get", 120);
  if (limited) return limited;
  const placement = parsePlacement(req.nextUrl.searchParams.get("placement"));
  if (!placement) return json({ ok: false, error: "Unknown placement." }, 400);
  try {
    const store = db();
    const now = Date.now();
    const snap = await store.collection("adCampaigns").where("placement", "==", placement).where("status", "==", "ACTIVE").limit(30).get();
    const live = snap.docs.map((d) => cleanCampaign(d.id, d.data())).filter((c): c is NonNullable<typeof c> => !!c && isLive(c, now));
    const city = req.nextUrl.searchParams.get("city");
    const capped = live.filter((c) => hasDailyLimit(c));
    const counters = capped.length ? await store.getAll(...capped.map((c) => store.collection("adImpressions").doc(counterId(c.id, now)))) : [];
    const today = new Map<string, { impressions: number; clicks: number }>();
    const n = (v: unknown) => Math.max(0, Math.floor(Number(v) || 0));
    capped.forEach((c, i) => today.set(c.id, { impressions: n(counters[i]?.data()?.impressions), clicks: n(counters[i]?.data()?.clicks) }));
    const ads = live
      .filter((c) => matchesCity(c, city))
      .filter((c) => canServe(c, today.get(c.id) ?? { impressions: 0, clicks: 0 }))
      .sort((a, b) => b.startsAt - a.startsAt)
      .slice(0, MAX_ADS_PER_SLOT)
      .map(toPublicAd);
    return jsonPublic({ ok: true, ads }, 30, 60);
  } catch {
    return json({ ok: true, ads: [] });
  }
}
