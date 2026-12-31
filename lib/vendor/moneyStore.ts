// Bounded Firestore reads for the money routes (vendor-scoped queries only), cached per instance for 2 minutes so polling
// does not spend the shared quota. Reads only.
import { db } from "@/lib/shop/server";
import { MONEY_CACHE_MS, MONEY_ORDER_LIMIT, MONEY_PAYOUT_LIMIT, MONEY_SETTLEMENT_LIMIT, type MoneyInput } from "./money";
import { applicationIdFor } from "./state";

type Doc = Record<string, unknown>;
const cache = new Map<string, { at: number; value: MoneyInput }>();

export async function loadMoney(uid: string): Promise<MoneyInput & { vendorId: string }> {
  const vendorId = applicationIdFor(uid);
  const hit = cache.get(uid);
  if (hit && Date.now() - hit.at < MONEY_CACHE_MS) return { ...hit.value, vendorId };
  const store = db();
  const [orders, settlements, payouts, hand] = await Promise.all([
    store.collection("orders").where("vendorUid", "==", uid).where("status", "==", "DELIVERED").limit(MONEY_ORDER_LIMIT).get(),
    store.collection("admin_settlements").where("vendorId", "==", vendorId).limit(MONEY_SETTLEMENT_LIMIT).get(),
    store.collection("admin_ledger").where("partyId", "==", vendorId).limit(MONEY_PAYOUT_LIMIT).get(),
    store.collection("vendorMoneyEntries").where("vendorId", "==", vendorId).limit(MONEY_PAYOUT_LIMIT).get(),
  ]);
  const value: MoneyInput = {
    uid,
    orders: orders.docs.map((d) => ({ ...(d.data() as Doc), orderId: d.id })),
    settlements: settlements.docs.map((d) => ({ ...(d.data() as Doc), id: (d.data() as Doc).id ?? d.id })),
    payouts: payouts.docs.map((d) => d.data() as Doc),
    hand: hand.docs.map((d) => ({ ...(d.data() as Doc), id: d.id })),
  };
  cache.delete(uid);
  cache.set(uid, { at: Date.now(), value });
  while (cache.size > 500) cache.delete(cache.keys().next().value as string);
  return { ...value, vendorId };
}

/** The orders named by one settlement, read by id. The caller filters to this store's own orders. */
export async function loadOrdersById(ids: string[]): Promise<Doc[]> {
  if (!ids.length) return [];
  const col = db().collection("orders");
  const snaps = await db().getAll(...ids.map((id) => col.doc(id)));
  return snaps.filter((s) => s.exists).map((s) => ({ ...(s.data() as Doc), orderId: s.id }));
}
