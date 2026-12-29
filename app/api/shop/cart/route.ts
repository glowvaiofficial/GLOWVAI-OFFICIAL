import { NextRequest, after } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { customerFrom, db, json, limitByIp, limitByUser, requirePhoneAccount } from "@/lib/shop/server";
import { discountRules } from "@/lib/shop/pricingStore";
import { catalogViewOf, splitReorder, withDiscounts, type CatalogView, type ReorderLine } from "@/lib/shop/reorder";
import { lineKeyOf, readProductVariants, resolveVariant } from "@/lib/shop/variants";
import { recordAppOpen } from "@/lib/shop/appOpensStore";
import { CART_SYNC_MAX_QTY, decideCartPut, readStoredLines } from "@/lib/shop/cartSync";

export const dynamic = "force-dynamic";

// The bag saved to the signed-in customer's account (users/{uid}/cartState/current). GET returns the saved bag priced
// from today's catalogue; PUT replaces it when the caller's base version is still current. Phone accounts only.
const docOf = (uid: string) => db().collection("users").doc(uid).collection("cartState").doc("current");

async function catalogFor(lines: ReorderLine[]): Promise<Map<string, CatalogView | null>> {
  const store = db();
  const ids = [...new Set(lines.map((l) => l.productId))];
  const snaps = ids.length ? await store.getAll(...ids.map((id) => store.collection("products").doc(id))) : [];
  const catalog = new Map<string, CatalogView | null>();
  for (const snap of snaps) {
    const data = snap.exists ? (snap.data() as Record<string, unknown>) : undefined;
    const base = catalogViewOf(snap.id, data);
    const stored = readProductVariants(data?.variants);
    for (const line of lines.filter((l) => l.productId === snap.id)) {
      const key = lineKeyOf(line.productId, line.variantId ?? null);
      if (!base || !stored.ok) catalog.set(key, null);
      else if (!stored.variants) catalog.set(key, line.variantId ? null : base);
      else {
        const pick = resolveVariant(stored.variants, line.variantId ?? null);
        if (!pick.ok || !pick.variant) catalog.set(key, null);
        else {
          const v = pick.variant;
          catalog.set(key, { ...base, published: base.published && v.isAvailable, unitPrice: v.price, originalPrice: v.mrp, stock: v.stock, variantId: v.id, variantLabel: v.label });
        }
      }
    }
  }
  const now = Date.now();
  return withDiscounts(catalog, new Map(snaps.map((s) => [s.id, s.data() as Record<string, unknown> | undefined])), await discountRules(store, now), now);
}

async function view(uid: string) {
  const snap = await docOf(uid).get();
  const data = snap.data() as { updatedAt?: unknown } | undefined;
  const updatedAt = Number(data?.updatedAt) || 0;
  const lines = readStoredLines(data);
  const { available, unavailable } = splitReorder(lines, await catalogFor(lines), new Map(), CART_SYNC_MAX_QTY);
  return { updatedAt, lines, available, unavailable };
}

export async function GET(req: NextRequest) {
  const ipLimited = limitByIp(req, "cart-get", 60);
  if (ipLimited) return ipLimited;
  const customer = await customerFrom(req);
  if (!customer) return json({ ok: false, error: "Sign in again to continue." }, 401);
  const gate = requirePhoneAccount(customer);
  if (gate) return gate;
  const userLimited = limitByUser(customer.uid, "cart-get", 60);
  if (userLimited) return userLimited;
  // Closed-test activity note (one small record per day); runs after the answer is sent and never fails the request.
  after(() => recordAppOpen(customer.uid));
  return json({ ok: true, ...(await view(customer.uid)) });
}

export async function PUT(req: NextRequest) {
  const ipLimited = limitByIp(req, "cart-put", 60);
  if (ipLimited) return ipLimited;
  const customer = await customerFrom(req);
  if (!customer) return json({ ok: false, error: "Sign in again to continue." }, 401);
  const gate = requirePhoneAccount(customer);
  if (gate) return gate;
  const userLimited = limitByUser(customer.uid, "cart-put", 40);
  if (userLimited) return userLimited;

  const raw = await req.text();
  if (raw.length > 20_000) return json({ ok: false, error: "That bag is too big." }, 413);
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return json({ ok: false, error: "Send the bag as JSON." }, 400);
  }

  const ref = docOf(customer.uid);
  const outcome = await db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const stored = Number((snap.data() as { updatedAt?: unknown } | undefined)?.updatedAt) || 0;
    const decision = decideCartPut(body, stored);
    if (decision.kind !== "write") return decision;
    // Strictly increasing, so two phones never share a version.
    const updatedAt = Math.max(Date.now(), stored + 1);
    tx.set(ref, { lines: decision.lines, updatedAt, savedAt: FieldValue.serverTimestamp() });
    return { kind: "saved" as const, updatedAt };
  });

  if (outcome.kind === "invalid") return json({ ok: false, error: outcome.error }, 400);
  if (outcome.kind === "conflict") return json({ ok: false, code: "CART_CHANGED", error: "Your bag changed on another device.", ...(await view(customer.uid)) }, 409);
  return json({ ok: true, updatedAt: outcome.updatedAt });
}
