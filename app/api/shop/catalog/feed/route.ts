import { NextRequest, NextResponse } from "next/server";
import { limitByIp } from "@/lib/shop/server";
import { createFeedCache } from "@/lib/catalog/feed";
import { feedSource } from "@/lib/catalog/feedSource";
import { feedStore } from "@/lib/catalog/feedStore";
import { handleFeed } from "@/lib/catalog/feedRoute";

export const dynamic = "force-dynamic";

// Public, read-only catalogue feed for the customer app: card fields only, in pages of at most 200, answered from one
// in-memory snapshot that is rebuilt at most every 5 minutes (see lib/catalog/feed.ts). Also cached by the CDN
// (s-maxage 300, stale-while-revalidate 3600) and revalidated with an ETag. No user data in the response.
// GET /api/shop/catalog/feed?cursor=&limit=&since=&app=v2
//   since   ms or ISO time: only products changed after it, plus `removed` ids (first page of a delta)
//   app=v2  also lists PUBLISHED_V2 products (old clients never get them)
// Kill switch: CATALOG_FEED_DISABLED=1 answers 503 and the app falls back to its own path.
const cache = createFeedCache({ source: feedSource, store: feedStore });

export async function GET(req: NextRequest) {
  // 120 pages a minute per address: a first load is ~30 pages, a delta is 1.
  const limited = limitByIp(req, "catalog-feed", 120);
  if (limited) return limited;
  if (process.env.CATALOG_FEED_DISABLED === "1") {
    return NextResponse.json({ ok: false, error: "The catalogue feed is switched off." }, { status: 503, headers: { "Cache-Control": "no-store", "Retry-After": "300" } });
  }
  try {
    const r = await handleFeed(cache, {
      query: req.nextUrl.searchParams,
      header: (n) => req.headers.get(n),
      includeV2Env: process.env.CATALOG_FEED_INCLUDE_V2 === "1",
      now: Date.now(),
    });
    if (r.status === 304) return new NextResponse(null, { status: 304, headers: r.headers });
    return NextResponse.json(r.body, { status: r.status, headers: r.headers });
  } catch {
    // Never a 500 to the app: it falls back to its own path on a 503.
    return NextResponse.json({ ok: false, error: "The catalogue is unavailable. Try again shortly." }, { status: 503, headers: { "Cache-Control": "no-store", "Retry-After": "30" } });
  }
}
