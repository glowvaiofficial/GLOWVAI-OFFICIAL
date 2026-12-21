import { randomBytes } from "node:crypto";
import { db } from "@/lib/shop/server";
import { VendorError, invalid } from "@/lib/vendor/errors";
import { perMinute, preflight, readJson, vendorRoute } from "@/lib/vendor/http";
import {
  byNewestRequest,
  dailyRequestAllowed,
  istDayKey,
  parseProductRequest,
  usesCatalogFields,
  toRequestView,
  type ProductRequestView,
} from "@/lib/vendor/productRequests";
import { firestoreCatalogReader } from "@/lib/catalog/firestoreReader";
import { toPublicProduct } from "@/lib/catalog/findMatches";
import { brandGate, brandSlug, buildPendingBrandDoc, BRAND_COLLECTION, isKnownBrand } from "@/lib/catalog/brandMaster";
import { cachedBrands } from "@/lib/catalog/brands";
import { loadPublishedBrandValues } from "@/lib/catalog/brandLoader";
import { findCatalogMatch } from "@/lib/catalog/service";
import { loadVendor, operatorOf } from "@/lib/vendor/store";
import { mayManageStore } from "@/lib/vendor/state";

export const dynamic = "force-dynamic";

type Doc = Record<string, unknown>;

const LIST_LIMIT = 50;

// My product requests, newest first, with the status the GlowVai team has set.
export const GET = vendorRoute({ route: "product-requests-get", ip: perMinute(600), user: perMinute(30) }, async ({ me }) => {
  const snap = await db().collection("productRequests").where("vendorUid", "==", me.uid).limit(LIST_LIMIT).get();
  const requests: ProductRequestView[] = snap.docs.map((d) => toRequestView(d.id, d.data() as Doc)).sort(byNewestRequest);
  return { requests };
});

// Sends a request for a product that is not in the catalogue. At most DAILY_REQUEST_CAP per vendor per IST day; the cap
// is counted in a per-day document inside the same transaction as the write, so two quick taps cannot both pass.
export const POST = vendorRoute({ route: "product-requests-post", ip: perMinute(10), user: perMinute(10), shared: true }, async ({ req, me }) => {
  const parsed = parseProductRequest(await readJson(req));
  if (!parsed.ok) throw invalid(parsed.error, { field: parsed.field });
  const input = parsed.value;

  const store = db();
  const now = Date.now();
  const dayKey = istDayKey(now);
  const dayRef = store.collection("vendors").doc(me.uid).collection("productRequestDays").doc(dayKey);
  const id = `PR-${now.toString(36).toUpperCase()}${randomBytes(3).toString("hex").toUpperCase()}`;
  const ref = store.collection("productRequests").doc(id);

  // Only an approved store that is not suspended may ask for products (the same rule as stock).
  const vendor = operatorOf(await loadVendor(me.uid));
  if (!mayManageStore(vendor)) throw new VendorError("NOT_APPROVED", 403);

  // Stage 2 (only when the request carries the new fields, so older callers behave exactly as before): look the product up first.
  // An exact match is refused so the app can offer "add to my inventory"; a possible match needs confirmNew.
  if (usesCatalogFields(input)) {
    const match = await findCatalogMatch(firestoreCatalogReader(), { brand: input.brand, name: input.name, variant: input.variant, size: input.size, barcode: input.barcode });
    if (match.kind === "exact" && match.product) {
      throw new VendorError("ALREADY_IN_CATALOGUE", 409, undefined, { product: toPublicProduct(match.product), variantId: match.variantId ?? null });
    }
    if (match.kind === "possible" && !input.confirmNew) {
      throw new VendorError("POSSIBLE_MATCH", 409, undefined, { candidates: match.candidates.slice(0, 5).map((c) => ({ product: toPublicProduct(c.product), variantId: c.variantId })) });
    }
  }

  // Brand master: a brand no published product carries (and no approved brand doc, checked in the transaction) becomes a PENDING
  // catalogBrands doc created with the request. Known brands skip all of this.
  const slug = brandSlug(input.brand);
  const publishedKnown = slug ? isKnownBrand(input.brand, [], await cachedBrands(() => loadPublishedBrandValues(store))) : true;
  const brandRef = slug && !publishedKnown ? store.collection(BRAND_COLLECTION).doc(slug) : null;

  const doc: Doc = {
    id,
    vendorUid: me.uid,
    vendorApplicationId: me.applicationId,
    name: input.name,
    brand: input.brand,
    category: input.category,
    mrp: input.mrp,
    barcode: input.barcode,
    pictureUrls: input.pictureUrls,
    reason: input.reason,
    status: "PENDING",
    staffNote: null,
    dayKey,
    createdAt: now,
    updatedAt: now,
    ...(input.size ? { size: input.size } : {}),
    ...(input.variant ? { variant: input.variant } : {}),
    ...(input.tagline ? { tagline: input.tagline } : {}),
    ...(input.subcategory ? { subcategory: input.subcategory } : {}),
    ...(input.description ? { description: input.description } : {}),
    ...(input.ingredientList ? { ingredientList: input.ingredientList } : {}),
    ...(input.manufacturer ? { manufacturer: input.manufacturer } : {}),
    ...(input.attributes ? { attributes: input.attributes } : {}),
    ...(input.shades ? { shades: input.shades } : {}),
    // Opening shelf for the vendor's own inventory line; admin approval creates the line from these.
    ...(input.openingStock !== undefined ? { openingStock: input.openingStock } : {}),
    ...(input.openingAvailable !== undefined ? { openingAvailable: input.openingAvailable } : {}),
  };

  await store.runTransaction(async (tx) => {
    const day = await tx.get(dayRef);
    const brandSnap = brandRef ? await tx.get(brandRef) : null;
    const gate = brandRef ? brandGate(input.brand, brandSnap?.exists ? brandSnap.get("status") : null, false) : null;
    if (gate?.action === "REJECTED") throw new VendorError("BRAND_REJECTED", 409);
    const sent = Number(day.get("count")) || 0;
    if (!dailyRequestAllowed(sent)) throw new VendorError("DAILY_LIMIT", 429);
    if (gate && gate.action !== "KNOWN") {
      if (gate.action === "CREATE_PENDING") tx.create(brandRef!, buildPendingBrandDoc({ name: input.brand, vendorId: me.uid, requestId: id, now }) as unknown as Doc);
      // PENDING_EXISTS: the doc is left exactly as it is.
      tx.create(ref, { ...doc, newBrand: true, brandSlug: gate.slug });
    } else {
      tx.create(ref, doc);
    }
    tx.set(dayRef, { count: sent + 1, updatedAt: now }, { merge: true });
  });

  return { request: toRequestView(id, doc) };
});

export const OPTIONS = preflight;
