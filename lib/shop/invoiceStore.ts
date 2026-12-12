import "server-only";
import { db } from "./server";
import { ORDER_ID_PATTERN, type Doc } from "./orderState";
import { buildInvoice, sellerFromEnv, type InvoiceModel } from "./invoice";

/** The invoice of a delivered order. `ownerUid` set: the order must belong to that customer. Null when there is none to give. */
export async function loadInvoice(orderId: string, ownerUid: string | null): Promise<{ invoice: InvoiceModel | null; found: boolean }> {
  if (!ORDER_ID_PATTERN.test(orderId)) return { invoice: null, found: false };
  const store = db();
  const [orderSnap, overlaySnap] = await store.getAll(store.collection("orders").doc(orderId), store.collection("admin_orders").doc(orderId));
  const order = orderSnap.data() as Doc | undefined;
  if (!orderSnap.exists || !order || (ownerUid !== null && order.userId !== ownerUid)) return { invoice: null, found: false };
  return { invoice: buildInvoice(order, overlaySnap.exists ? (overlaySnap.data() as Doc) : null, sellerFromEnv(process.env)), found: true };
}
