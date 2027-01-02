import { NextRequest } from "next/server";
import { db, json, limitByIp } from "@/lib/shop/server";
import { deferAfterResponse } from "@/lib/shop/afterResponse";
import { sweepWaitingOrders } from "@/lib/shop/waitingOrders";
import { MAX_AVAILABILITY_BODY_BYTES, availabilityFor, parseAvailabilityRequest } from "@/lib/catalog/availability";
import { clientShowsPromise } from "@/lib/promise/rules";
import { toldAt } from "@/lib/shop/live";
import { firestoreAvailabilityReader } from "@/lib/catalog/availabilityReader";

export const dynamic = "force-dynamic";

// Can customers at this pincode get these products from a nearby store right now? Public, nothing personal; the answer is
// available yes/no per product and never names a store or a stock count. Fails open (available, degraded) on any error.
// Limit: 30 requests a minute per IP address, 4 KB body, at most 40 products. Cost: at most 1 query + 1 getAll for options
// + one getAll per store (20 max); cached 30 s per pincode and product set (`at`, the
// stock time of live/shop: an answer from before it is worked out again).
// After the answer it also asks the stores again for orders none has taken yet (at most once per 30 s per server instance).
export async function POST(req: NextRequest) {
  const limited = limitByIp(req, "catalog-availability", 30);
  if (limited) return limited;
  let body: unknown;
  try {
    const text = await req.text();
    if (text.length > MAX_AVAILABILITY_BODY_BYTES) return json({ ok: false, error: "Request too large." }, 413);
    body = JSON.parse(text);
  } catch {
    return json({ ok: false, error: "Send the pincode and products." }, 400);
  }
  const parsed = parseAvailabilityRequest(body);
  if (!parsed.ok) return json({ ok: false, error: parsed.error }, 400);
  const result = await availabilityFor(firestoreAvailabilityReader, parsed.value, Date.now(), clientShowsPromise(req.headers), toldAt((body as { at?: unknown }).at, Date.now()));
  deferAfterResponse(async () => sweepWaitingOrders(db()));
  return json(result);
}
