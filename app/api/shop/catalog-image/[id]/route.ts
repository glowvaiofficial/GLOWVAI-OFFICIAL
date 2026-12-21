import { NextRequest, NextResponse } from "next/server";
import { db, json, limitByIp } from "@/lib/shop/server";
import { IMAGE_ID_RE } from "@/lib/catalog/imageUpload";

export const dynamic = "force-dynamic";

// A product picture a vendor uploaded through the Add Product wizard (see lib/catalog/imageUpload.ts). The id is random and the
// stored bytes never change, so the answer is cached for a year. Read only: 1 + up to 3 reads on a cache miss. Limit: 240 a minute per IP.
export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const limited = limitByIp(req, "shop-catalog-image", 240);
  if (limited) return limited;
  const { id } = await ctx.params;
  if (!IMAGE_ID_RE.test(id)) return json({ ok: false, error: "Unknown picture." }, 404);
  try {
    const ref = db().collection("catalogImages").doc(id);
    const [meta, parts] = await Promise.all([ref.get(), ref.collection("parts").get()]);
    const mime = meta.exists ? String(meta.get("mime")) : "";
    if (!["image/jpeg", "image/png", "image/webp"].includes(mime)) return json({ ok: false, error: "Unknown picture." }, 404);
    const chunks = parts.docs.sort((a, b) => Number(a.get("n")) - Number(b.get("n"))).map((d) => Buffer.from(d.get("bytes") as Uint8Array));
    const bytes = Buffer.concat(chunks);
    if (bytes.length !== Number(meta.get("size"))) return json({ ok: false, error: "Unknown picture." }, 404);
    return new NextResponse(new Uint8Array(bytes), {
      status: 200,
      headers: {
        "Content-Type": mime,
        "Content-Length": String(bytes.length),
        "Cache-Control": "public, max-age=31536000, s-maxage=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox",
      },
    });
  } catch {
    return json({ ok: false, error: "Could not load the picture." }, 500);
  }
}
