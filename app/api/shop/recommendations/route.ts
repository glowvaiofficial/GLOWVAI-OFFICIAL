import { NextRequest } from "next/server";
import { customerFrom, db, json, limitByIp, limitByUser, requirePhoneAccount } from "@/lib/shop/server";
import { catalogViewOf } from "@/lib/shop/reorder";
import { cleanTags, recommend, type RecoProduct, type RecoScan } from "@/lib/shop/recommend/rules";

export const dynamic = "force-dynamic";

// "For you" list. The skin profile and scan counts live on the customer's device, so the app sends the ones it has as
// query parameters: skinType, concerns (comma list), budgetMax, acne and blackhead (the two detected counts). They are
// validated, clamped and used only to rank; nothing is stored. Without a profile the answer is the popular list.
const CATALOGUE_READ_LIMIT = 500;
const FEEDBACK_READ_LIMIT = 500;
const DELIVERED_ORDER_READ_LIMIT = 100;

const count = (v: string | null): number | null => {
  if (v === null || !/^\d{1,3}$/.test(v)) return null;
  return Number(v);
};

export async function GET(req: NextRequest) {
  const ipLimited = limitByIp(req, "reco-get", 60);
  if (ipLimited) return ipLimited;
  const customer = await customerFrom(req);
  if (!customer) return json({ ok: false, error: "Sign in again to continue." }, 401);
  const gate = requirePhoneAccount(customer);
  if (gate) return gate;
  const userLimited = limitByUser(customer.uid, "reco-get", 30);
  if (userLimited) return userLimited;

  const q = req.nextUrl.searchParams;
  const skinType = cleanTags((q.get("skinType") ?? "").slice(0, 60))[0];
  const concerns = cleanTags((q.get("concerns") ?? "").slice(0, 400)).slice(0, 5);
  const budget = Number(q.get("budgetMax"));
  const budgetMax = Number.isFinite(budget) && budget > 0 && budget <= 100000 ? Math.round(budget) : undefined;
  const acne = count(q.get("acne"));
  const blackhead = count(q.get("blackhead"));
  const scan: RecoScan | undefined = acne !== null && blackhead !== null ? { acne, blackhead } : undefined;

  const store = db();
  const [productSnap, feedbackSnap, deliveredSnap] = await Promise.all([
    store.collection("products").where("status", "==", "PUBLISHED").limit(CATALOGUE_READ_LIMIT).get(),
    store.collection("recommendationFeedback").where("uid", "==", customer.uid).limit(FEEDBACK_READ_LIMIT).get(),
    // "Bought before": products in this customer's own DELIVERED orders (100 orders at most). Display only.
    store.collection("orders").where("userId", "==", customer.uid).where("status", "==", "DELIVERED").limit(DELIVERED_ORDER_READ_LIMIT).get(),
  ]);

  const purchased = new Set<string>();
  for (const d of deliveredSnap.docs) {
    const items = (d.data() as { items?: unknown }).items;
    if (!Array.isArray(items)) continue;
    for (const it of items) {
      const pid = (it as { productId?: unknown } | null)?.productId;
      if (typeof pid === "string" && pid) purchased.add(pid);
    }
  }

  const liked = new Set<string>();
  const disliked = new Set<string>();
  for (const d of feedbackSnap.docs) {
    const f = d.data() as { productId?: unknown; signal?: unknown };
    if (typeof f.productId !== "string") continue;
    if (f.signal === "like") liked.add(f.productId);
    else if (f.signal === "dislike") disliked.add(f.productId);
  }

  const products: RecoProduct[] = [];
  for (const snap of productSnap.docs) {
    const data = snap.data() as Record<string, unknown>;
    const view = catalogViewOf(snap.id, data);
    if (!view) continue;
    products.push({
      id: view.productId,
      name: view.name,
      brand: view.brand,
      imageUrl: view.imageUrl,
      unitPrice: view.unitPrice,
      originalPrice: view.originalPrice,
      published: view.published,
      stock: view.stock,
      category: typeof data.category === "string" ? data.category : undefined,
      attributes: data.attributes,
      skinType: typeof data.skinType === "string" ? data.skinType : undefined,
      concerns: typeof data.concerns === "string" ? data.concerns : undefined,
      keyActives: typeof data.keyActives === "string" ? data.keyActives : undefined,
      popularity: Number(data.soldCount) || Number(data.ratingCount) || 0,
    });
  }

  const result = recommend({ profile: { skinType, concerns, budgetMax }, scan, feedback: { liked, disliked, purchased }, products });
  return json({ ok: true, items: result.items, basis: result.basis });
}
