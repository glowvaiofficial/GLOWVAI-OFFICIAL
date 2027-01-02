// The request logic of GET /api/shop/catalog/feed, kept free of server-only imports so it can be tested.
import { createHash } from "node:crypto";
import { toldAt } from "@/lib/shop/live";
import { decodeCursor, MAX_LIMIT, pageOf, toMillis, type FeedCache } from "./feed";

export interface FeedRequest {
  query: URLSearchParams;
  header: (name: string) => string | null;
  includeV2Env: boolean; // CATALOG_FEED_INCLUDE_V2 flag
  now: number;
}

export interface FeedResult {
  status: 200 | 304 | 400 | 503;
  body: unknown;
  headers: Record<string, string>;
}

const PUBLIC = "public, max-age=0, s-maxage=300, stale-while-revalidate=3600";

function bad(error: string): FeedResult {
  return { status: 400, body: { ok: false, error }, headers: { "Cache-Control": "no-store" } };
}

/** `since` as ms from epoch: digits (ms) or an ISO date. Null when absent. Undefined when unreadable. */
export function parseSince(v: string | null): number | null | undefined {
  if (v == null || v === "") return null;
  if (/^\d{1,15}$/.test(v)) return Number(v);
  if (v.length > 40) return undefined;
  return toMillis(v) ?? undefined;
}

export async function handleFeed(cache: FeedCache, req: FeedRequest): Promise<FeedResult> {
  const q = req.query;
  const cursor = q.get("cursor");
  if (cursor && decodeCursor(cursor) === null) return bad("Bad cursor.");
  const limitRaw = q.get("limit");
  let limit = MAX_LIMIT;
  if (limitRaw != null && limitRaw !== "") {
    if (!/^\d{1,4}$/.test(limitRaw) || Number(limitRaw) < 1) return bad("Bad limit.");
    limit = Math.min(MAX_LIMIT, Number(limitRaw));
  }
  const since = parseSince(q.get("since"));
  if (since === undefined) return bad("Bad since.");

  // PUBLISHED_V2 products go only to clients that ask for them (app=v2) or when the flag is on for everyone.
  const viaParam = q.get("app") === "v2";
  const viaHeader = (req.header("x-glowvai-app") ?? "").toLowerCase() === "v2";
  const includeV2 = req.includeV2Env || viaParam || viaHeader;

  // `at`: the time in live/shop. A snapshot from before it is built again; only changed products are read.
  const at = toldAt(q.get("at"), req.now);
  const snapshot = await cache.get(at);
  if (!snapshot) {
    return { status: 503, body: { ok: false, error: "The catalogue is warming up. Try again shortly." }, headers: { "Cache-Control": "no-store", "Retry-After": "30" } };
  }
  const page = pageOf(snapshot, { cursor, limit, since, includeV2 }, req.now);
  const body = { ok: true, ...page };
  const json = JSON.stringify(body);
  const etag = `"${createHash("sha1").update(`${snapshot.version}|${cursor ?? ""}|${limit}|${since ?? ""}|${includeV2 ? 2 : 1}`).digest("hex").slice(0, 20)}"`;
  // A response that depends on a request header must not be shared by the CDN (its cache key is the URL). The v2 flag in
  // the URL (or on the server) keeps the response public; only the header-only case is made private.
  const publicSafe = !viaHeader || viaParam || req.includeV2Env;
  const headers: Record<string, string> = {
    ETag: etag,
    // Still the old snapshot (the rebuild failed): not kept, so the next ask gets the change.
    "Cache-Control": at >= snapshot.builtAt ? "no-store" : publicSafe ? PUBLIC : "private, max-age=60",
    Vary: "X-GlowVai-App",
  };
  if (req.header("if-none-match") === etag) return { status: 304, body: null, headers };
  return { status: 200, body, headers: { ...headers, "Content-Length": String(Buffer.byteLength(json)) } };
}
