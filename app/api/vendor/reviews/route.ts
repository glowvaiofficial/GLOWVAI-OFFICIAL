import { db } from "@/lib/shop/server";
import { VendorError } from "@/lib/vendor/errors";
import { perMinute, preflight, vendorRoute } from "@/lib/vendor/http";
import { chunkIds } from "@/lib/vendor/returns";
import { summariseReviews, titlesFromOrders, vendorReviewView, type VendorReviewView } from "@/lib/vendor/reviews";
import { loadVendor, operatorOf } from "@/lib/vendor/store";

export const dynamic = "force-dynamic";

const MY_ORDERS_LIMIT = 200;
const REVIEWS_SHOWN = 50;

// Approved customer reviews of the products on this store's orders, with the average and the spread of ratings. Read only:
// staff approve every review before it appears, and the store cannot edit or hide one.
export const GET = vendorRoute({ route: "reviews", ip: perMinute(600), user: perMinute(30) }, async ({ me }) => {
  const vendor = operatorOf(await loadVendor(me.uid));
  if (!vendor.approved) throw new VendorError("NOT_APPROVED", 403);

  const store = db();
  const mine = await store.collection("orders").where("vendorUid", "==", me.uid).limit(MY_ORDERS_LIMIT).get();
  const titles = titlesFromOrders(mine.docs.map((d) => d.data() as Record<string, unknown>));
  const rows: VendorReviewView[] = [];
  for (const ids of chunkIds(mine.docs.map((d) => d.id))) {
    const snap = await store.collection("reviews").where("orderId", "in", ids).limit(100).get();
    for (const d of snap.docs) {
      const view = vendorReviewView(d.data() as Record<string, unknown>, d.id, titles);
      if (view) rows.push(view);
    }
  }
  rows.sort((a, b) => b.createdAt - a.createdAt);
  return { summary: summariseReviews(rows), reviews: rows.slice(0, REVIEWS_SHOWN) };
});

export const OPTIONS = preflight;
