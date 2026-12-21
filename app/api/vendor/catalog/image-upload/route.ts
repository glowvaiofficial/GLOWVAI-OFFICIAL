import { db, overLimit } from "@/lib/shop/server";
import { VendorError, invalid } from "@/lib/vendor/errors";
import { perMinute, preflight, readJson, vendorRoute } from "@/lib/vendor/http";
import { loadVendor, operatorOf } from "@/lib/vendor/store";
import { mayManageStore } from "@/lib/vendor/state";
import { DAILY_UPLOAD_CAP, MAX_IMAGE_BODY_BYTES, chunkBytes, imageUrlOf, newImageId, parseImageUpload } from "@/lib/catalog/imageUpload";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

// Stores one product picture (JPEG/PNG/WebP, up to 1.5 MB, checked by its first bytes) for the Add Product wizard. Approved
// stores only. 20 a day per store (shared counter) plus a per-minute limit. Bytes go to Firestore catalogImages/{id} and its
// parts subcollection (Storage is not on the Spark plan; one document holds 1 MiB); served by /api/shop/catalog-image/{id}.
// Writes: 1 + up to 3 documents per upload.
export const POST = vendorRoute({ route: "catalog-image-upload", ip: perMinute(20), user: perMinute(6), shared: true }, async ({ req, me }) => {
  const parsed = parseImageUpload(await readJson(req, MAX_IMAGE_BODY_BYTES));
  if (!parsed.ok) throw invalid(parsed.error, { field: parsed.field });
  const vendor = operatorOf(await loadVendor(me.uid));
  if (!mayManageStore(vendor)) throw new VendorError("NOT_APPROVED", 403);
  if (await overLimit(`user:vendor-catalog-image-day:${me.uid}`, DAILY_UPLOAD_CAP, 86_400_000, true)) throw new VendorError("DAILY_LIMIT", 429);

  const { mime, bytes } = parsed.value;
  const id = newImageId();
  const parts = chunkBytes(bytes);
  const store = db();
  const ref = store.collection("catalogImages").doc(id);
  const batch = store.batch();
  batch.create(ref, { id, vendorUid: me.uid, mime, size: bytes.length, parts: parts.length, createdAt: Date.now() });
  parts.forEach((p, i) => batch.create(ref.collection("parts").doc(String(i)), { n: i, bytes: p }));
  await batch.commit();
  return { url: imageUrlOf(id) };
});

export const OPTIONS = preflight;
