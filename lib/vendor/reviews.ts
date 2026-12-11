// Customer reviews as a store sees them: approved reviews of products that were part of this store's orders. Read only, built from
// an allow-list (the customer's id, email and phone are never copied; the display name is the public one shown on the product page).
type Doc = Record<string, unknown>;

export interface VendorReviewView {
  reviewId: string;
  productId: string;
  productTitle: string;
  rating: number;
  title: string;
  body: string;
  displayName: string;
  verifiedPurchase: boolean;
  createdAt: number;
}

export interface VendorReviewSummary {
  count: number;
  average: number;
  distribution: { "1": number; "2": number; "3": number; "4": number; "5": number };
}

const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const text = (v: unknown, max: number): string => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** One approved review as the store sees it, or null for anything that is not an approved review with a 1 to 5 rating. */
export function vendorReviewView(doc: Doc, reviewId: string, titles: Map<string, string>): VendorReviewView | null {
  if (doc.status !== "APPROVED") return null;
  const rating = Math.round(num(doc.rating));
  if (rating < 1 || rating > 5) return null;
  const productId = text(doc.productId, 200);
  return {
    reviewId,
    productId,
    productTitle: titles.get(productId) ?? productId.replace(/--/g, " ").replace(/-/g, " "),
    rating,
    title: text(doc.title, 120),
    body: text(doc.body, 1500),
    displayName: text(doc.displayName, 60) || "A GlowVai customer",
    verifiedPurchase: doc.verifiedPurchase === true,
    createdAt: num(doc.createdAtMs),
  };
}

export function summariseReviews(rows: { rating: number }[]): VendorReviewSummary {
  const distribution = { "1": 0, "2": 0, "3": 0, "4": 0, "5": 0 };
  let total = 0;
  for (const r of rows) {
    const k = String(Math.min(5, Math.max(1, Math.round(r.rating)))) as keyof typeof distribution;
    distribution[k] += 1;
    total += r.rating;
  }
  return { count: rows.length, average: rows.length ? Math.round((total / rows.length) * 10) / 10 : 0, distribution };
}

/** Product id -> title, from the order lines of this store's orders. */
export function titlesFromOrders(orders: Doc[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const order of orders) {
    for (const raw of Array.isArray(order.items) ? order.items : []) {
      const it = (raw ?? {}) as Doc;
      const id = text(it.productId, 200);
      const title = text(it.productName, 160) || text(it.title, 160);
      if (id && title && !out.has(id)) out.set(id, title);
    }
  }
  return out;
}
