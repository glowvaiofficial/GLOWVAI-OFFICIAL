// Firestore wiring of CatalogReader. Equality-only queries (no composite index) with small limits; approval and
// PUBLISHED are filtered in memory by findCatalogMatch because older products have no approvalStatus field.
import { db } from "@/lib/shop/server";
import { BARCODE_LIMIT, BRAND_LIMIT, KEY_LIMIT, type CatalogReader, type Row } from "./service";

const rows = (snap: FirebaseFirestore.QuerySnapshot): Row[] => snap.docs.map((d) => ({ id: d.id, data: d.data() as Record<string, unknown> }));

export function firestoreCatalogReader(): CatalogReader {
  const col = () => db().collection("products");
  return {
    byBarcode: async (barcode) => rows(await col().where("barcode", "==", barcode).limit(BARCODE_LIMIT).get()),
    byMatchKey: async (key) => rows(await col().where("matchKey", "==", key).limit(KEY_LIMIT).get()),
    byBrand: async (brandKey, rawBrand) => {
      const [a, b] = await Promise.all([
        col().where("brandKey", "==", brandKey).limit(BRAND_LIMIT).get(),
        col().where("brand", "==", rawBrand).limit(BRAND_LIMIT).get(),
      ]);
      const seen = new Map<string, Row>();
      for (const r of [...rows(a), ...rows(b)]) seen.set(r.id, r);
      return [...seen.values()];
    },
  };
}
