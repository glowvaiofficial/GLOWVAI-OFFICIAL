import { db } from "@/lib/shop/server";
import { VendorError, invalid } from "@/lib/vendor/errors";
import { perHour, perMinute, preflight, readJson, vendorRoute } from "@/lib/vendor/http";
import { parseRequestAnswer, planRequestAnswer, toRequestView } from "@/lib/vendor/productRequests";

export const dynamic = "force-dynamic";

// The store answers a product request that GlowVai sent back with a question ("needs info"). It goes back to the queue.
// Only the store's own request, and only while it waits for an answer. Never touches a product.
export const POST = vendorRoute({ route: "product-requests-answer", ip: perMinute(10), user: perHour(20), shared: true }, async ({ req, me }) => {
  const parsed = parseRequestAnswer(await readJson(req));
  if (!parsed.ok) throw invalid(parsed.error, { field: parsed.field });
  const { requestId, answer, pictureUrls } = parsed.value;
  const ref = db().collection("productRequests").doc(requestId);
  const next = await db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const d = snap.exists ? (snap.data() as Record<string, unknown>) : null;
    if (!d || d.vendorUid !== me.uid) throw new VendorError("NOT_FOUND", 404);
    const patch = planRequestAnswer(d, answer, pictureUrls, Date.now());
    if (!patch) throw invalid("This request is not waiting for an answer.", { field: "answer" });
    tx.update(ref, patch);
    return { ...d, ...patch };
  });
  return { request: toRequestView(requestId, next) };
});

export const OPTIONS = preflight;
