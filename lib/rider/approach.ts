// Where a rider is on the way to a store, for that store. riderLocations is written only while a delivery is out, so before
// the pickup the position comes from the rider app's regular check-in. While the rider is still out with another customer's
// order there is nothing to say: that trip is not this store's business.
import "server-only";
import type { Firestore } from "firebase-admin/firestore";

const FRESH_MS = 3 * 60_000;

export async function riderApproach(store: Firestore, partnerId: string, now = Date.now()): Promise<{ lat: number; lng: number } | null> {
  const [partner, trip] = await store.getAll(store.collection("deliveryPartners").doc(partnerId), store.collection("riderLocations").doc(partnerId));
  if (trip.exists && now - (Number(trip.get("updatedAt")) || 0) <= FRESH_MS) return null;
  const lat = partner.get("lastLat");
  const lng = partner.get("lastLng");
  if (typeof lat !== "number" || typeof lng !== "number" || now - (Number(partner.get("lastLocAt")) || 0) > FRESH_MS) return null;
  return { lat, lng };
}
