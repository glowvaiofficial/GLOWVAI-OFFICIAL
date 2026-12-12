import { NextRequest } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { db, json, limitByIp } from "@/lib/shop/server";
import { capReached, cleanCampaign, counterId, adDayKey, isLive, parseEvent } from "@/lib/shop/ads";

export const dynamic = "force-dynamic";

// POST /api/shop/ads/event { campaignId, kind: "impression" | "click" }. Adds one to the campaign's aggregate counter
// for today (adImpressions/{campaignId}__{yyyymmdd}). No customer id, device id or IP is stored. Unknown or not-live
// campaigns are ignored. Limit: 120 events a minute per IP address.
export async function POST(req: NextRequest) {
  const limited = limitByIp(req, "shop-ads-event", 120);
  if (limited) return limited;
  const text = await req.text().catch(() => "");
  if (text.length > 1000) return json({ ok: false, error: "Request too large." }, 413);
  let raw: unknown = null;
  try {
    raw = JSON.parse(text);
  } catch {
    return json({ ok: false, error: "Invalid request." }, 400);
  }
  const ev = parseEvent(raw);
  if (!ev) return json({ ok: false, error: "Invalid request." }, 400);
  try {
    const store = db();
    const now = Date.now();
    const snap = await store.collection("adCampaigns").doc(ev.campaignId).get();
    const campaign = snap.exists ? cleanCampaign(snap.id, snap.data()) : null;
    if (!campaign || !isLive(campaign, now)) return json({ ok: true, counted: false });
    const ref = store.collection("adImpressions").doc(counterId(campaign.id, now));
    if (ev.kind === "impression" && campaign.dailyImpressionCap > 0) {
      const cur = Math.floor(Number((await ref.get()).data()?.impressions) || 0);
      if (capReached(campaign, cur)) return json({ ok: true, counted: false });
    }
    await ref.set(
      { campaignId: campaign.id, day: adDayKey(now), [ev.kind === "click" ? "clicks" : "impressions"]: FieldValue.increment(1), updatedAt: FieldValue.serverTimestamp() },
      { merge: true },
    );
    return json({ ok: true, counted: true });
  } catch {
    return json({ ok: true, counted: false });
  }
}
