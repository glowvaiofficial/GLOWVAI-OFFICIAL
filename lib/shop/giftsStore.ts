// Reads the customer's orders for the free gift. Inside the order transaction, so two orders at once cannot both take it.
import "server-only";
import type { Firestore, Transaction } from "firebase-admin/firestore";
import { giftDue, isLiveOrder, type Gift } from "./gifts";

type Doc = Record<string, unknown>;

export async function readGiftDue(store: Firestore, uid: string, rules: { secondOrderGift: boolean; giftsStack: boolean }, tx?: Transaction): Promise<Gift | null> {
  // ponytail: the first 100 orders of a customer; order them by date once somebody has more.
  const query = store.collection("orders").where("userId", "==", uid).limit(100);
  const docs = (await (tx ? tx.get(query) : query.get())).docs.map((d) => ({ id: d.id, data: d.data() as Doc })).filter((d) => isLiveOrder(d.data));
  // The admin's cancel lives beside the order; only orders that can change the answer are looked up.
  const check = docs.filter((d) => d.data.gift || d.data.farApology === true || String(d.data.status) !== "DELIVERED");
  const refs = check.map((d) => store.collection("admin_orders").doc(d.id));
  const overlays = refs.length ? await (tx ? tx.getAll(...refs) : store.getAll(...refs)) : [];
  const cancelled = new Set(check.filter((d, i) => !isLiveOrder(d.data, overlays[i]?.data() as Doc | undefined)).map((d) => d.id));
  return giftDue(docs.filter((d) => !cancelled.has(d.id)).map((d) => d.data), rules);
}
