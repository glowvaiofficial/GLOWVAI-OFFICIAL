// Server side of flash sales: loads the live sales, counts the units already sold and bought by this customer, and prices
// each bag line. Used by the cart quote and by the order, so both give the same price.
import "server-only";
import type { Firestore } from "firebase-admin/firestore";
import { bestSaleFor, liveSalesFor, priceFlashLine, readFlashSale, saleUnitPrice, type FlashSale, type FlashLinePricing } from "./flashSales";

const CANCELLED = new Set(["CANCELLED", "VENDOR_REJECTED"]);

export interface PricedLine {
  productId: string;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
  // The price without a product discount. The sale is worked out from it, so the two never add up: the lower price wins.
  listPrice?: number;
}

export interface FlashPricedLine extends PricedLine, FlashLinePricing {
  flashSaleId: string | null;
}

export async function loadFlashSales(store: Firestore): Promise<FlashSale[]> {
  const snap = await store.collection("flashSales").where("enabled", "==", true).limit(50).get();
  const out: FlashSale[] = [];
  for (const doc of snap.docs) {
    const sale = readFlashSale(doc.id, doc.data());
    if (sale) out.push(sale);
  }
  return out;
}

// Units already sold in a sale, and units this customer already bought, from orders that were not cancelled
// (the customer's own unpaid order does not count against them).
export async function flashUnitsUsed(store: Firestore, saleId: string, uid: string | null): Promise<{ sold: number; forCustomer: number }> {
  const snap = await store.collection("orders").where("flashSaleIds", "array-contains", saleId).limit(2000).get();
  let sold = 0;
  let forCustomer = 0;
  for (const doc of snap.docs) {
    const d = doc.data() as { status?: unknown; userId?: unknown; items?: unknown };
    if (CANCELLED.has(String(d.status ?? ""))) continue;
    // This customer's own order still waiting for payment is paid again or replaced by the one being priced now.
    if (uid && d.userId === uid && d.status === "PAYMENT_PENDING") continue;
    const items = Array.isArray(d.items) ? (d.items as { flashSaleId?: unknown; flashUnits?: unknown }[]) : [];
    let units = 0;
    for (const it of items) if (it.flashSaleId === saleId) units += Number(it.flashUnits) || 0;
    sold += units;
    if (uid && d.userId === uid) forCustomer += units;
  }
  return { sold, forCustomer };
}

// Prices every line with the live flash sale for its product, if there is one. Lines without a sale keep their price.
export async function applyFlashSales(store: Firestore, lines: PricedLine[], uid: string | null, now: number): Promise<FlashPricedLine[]> {
  const sales = await loadFlashSales(store);
  const used = new Map<string, { sold: number; forCustomer: number }>();
  const out: FlashPricedLine[] = [];
  for (const line of lines) {
    // Load the units used for every sale that is on for this product, then take the best one that still has units
    // (lowest price; tie by earliest end). A sold-out or exhausted sale never shadows another one.
    for (const candidate of liveSalesFor(sales, line.productId, now)) {
      if (!used.has(candidate.id)) used.set(candidate.id, await flashUnitsUsed(store, candidate.id, uid));
    }
    const base = line.listPrice ?? line.unitPrice;
    const sale = bestSaleFor(sales, line.productId, now, base, (id) => used.get(id));
    if (!sale || saleUnitPrice(base, sale.discountPercent) >= line.unitPrice) {
      out.push({ ...line, flashUnits: 0, flashUnitPrice: null, flashSaleId: null });
      continue;
    }
    const u = used.get(sale.id)!;
    const priced = priceFlashLine({ unitPrice: line.unitPrice, basePrice: base, quantity: line.quantity, sale, soldSoFar: u.sold, customerSoFar: u.forCustomer });
    // Units taken from this line count against the sale for the next line in the same bag.
    u.sold += priced.flashUnits;
    u.forCustomer += priced.flashUnits;
    out.push({ ...line, ...priced, flashSaleId: priced.flashUnits > 0 ? sale.id : null });
  }
  return out;
}
