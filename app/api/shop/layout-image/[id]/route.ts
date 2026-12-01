import { NextRequest, NextResponse } from "next/server";
import { db, json, limitByIp } from "@/lib/shop/server";
import { findLayoutImage, isLayoutImageId } from "@/lib/shop/layoutImages";

export const dynamic = "force-dynamic";

// A homepage picture the admin stored as a data address, served as the real image (see lib/shop/layoutImages.ts). The id
// is a hash of the picture itself, so the answer never changes for an id: cached for a year. Read only. Limit: 240 a minute per IP.
export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const limited = limitByIp(req, "shop-layout-image", 240);
  if (limited) return limited;
  const { id } = await ctx.params;
  if (!isLayoutImageId(id)) return json({ ok: false, error: "Unknown picture." }, 404);
  try {
    const snap = await db().collection("siteContent").doc("homeLayout").get();
    const hit = snap.exists ? findLayoutImage(snap.data(), id) : null;
    if (!hit) return json({ ok: false, error: "Unknown picture." }, 404);
    return new NextResponse(new Uint8Array(hit.bytes), {
      status: 200,
      headers: {
        "Content-Type": hit.type,
        "Content-Length": String(hit.bytes.length),
        "Cache-Control": "public, max-age=31536000, s-maxage=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox",
      },
    });
  } catch {
    return json({ ok: false, error: "Could not load the picture." }, 500);
  }
}
