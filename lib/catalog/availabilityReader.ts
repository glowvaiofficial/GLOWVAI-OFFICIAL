// Firestore reader for the availability check. Bounded: one query for the stores of a pincode, one getAll for the option
// ids of the asked products, one getAll per store for the asked stock lines only.
import { db } from "@/lib/shop/server";
import { loadVendor, inventoryCol, operatorOf } from "@/lib/vendor/store";
import { MAX_STORES_PER_PINCODE, type AvailabilityReader, type StockEntry } from "./availability";

type Doc = Record<string, unknown>;

export const firestoreAvailabilityReader: AvailabilityReader = {
  async storesServing(pincode, opts) {
    const snap = await db().collection("vendorApplications").where("servicePincodes", "array-contains", pincode).limit(MAX_STORES_PER_PINCODE).get();
    const uids = snap.docs.filter((d) => d.id.startsWith("VAPP-")).map((d) => d.id.slice(5));
    return Promise.all(uids.map(async (uid) => operatorOf(await loadVendor(uid, opts))));
  },
  async optionIds(productIds) {
    const out = new Map<string, string[]>();
    const snaps = await db().getAll(...productIds.map((id) => db().collection("products").doc(id)));
    for (const s of snaps) {
      const v = (s.data() as Doc | undefined)?.variants;
      if (Array.isArray(v)) {
        const ids = v.map((x) => (x as Doc)?.id).filter((x): x is string => typeof x === "string" && x !== "");
        if (ids.length) out.set(s.id, ids);
      }
    }
    return out;
  },
  async stockLines(uid, keys) {
    const out = new Map<string, StockEntry>();
    if (keys.length === 0) return out;
    const snaps = await db().getAll(...keys.map((k) => inventoryCol(uid).doc(k)));
    for (const s of snaps) {
      const d = (s.data() ?? {}) as Doc;
      out.set(s.id, { exists: s.exists, stock: Number(d.stock) || 0, isAvailable: d.isAvailable === true });
    }
    return out;
  },
};
