// Which orders a vendor may see and accept, and the only order shape the vendor app ever receives. Pure functions.
//
// Privacy (PRD 3.3, 9.1): the projection is built from an allow-list. The customer's phone, address, landmark,
// coordinates, email, userId, payment ids and tracking id are never copied. The customer's first name is added only
// once this vendor has accepted the order.
import { OFFER_WINDOW_DEFAULT_MS, heldUntil, roundEndsAt } from "./offerWindow";
import { codeIssuedForThisStore } from "./pickup";
import { lineKeyOf } from "../shop/variants";
import { parseSubstitutionPreference, type SubstitutionPreference } from "../shop/preferences";
import type { OperatingVendor } from "./state";
import { orderTimeline, type TimelineEntry } from "./vendorView";
import { orderFlow, type FlowContext, type OrderFlowView } from "./orderFlow";

type Doc = Record<string, unknown>;

export interface VendorOrderItem {
  productId: string;
  /** The option the customer chose, for a product with options. */
  variantId: string | null;
  variantLabel: string | null;
  title: string;
  brand: string;
  quantity: number;
  unitPrice: number;
  imageUrl: string;
}

export interface VendorOrder extends OrderFlowView {
  orderId: string;
  reference: string;
  status: string;
  vendorStatus: string;
  isOffer: boolean;
  items: VendorOrderItem[];
  itemCount: number;
  itemsValue: number;
  placedAt: number;
  updatedAt: number;
  acceptedAt?: number;
  packedAt?: number;
  readyAt?: number;
  customerFirstName?: string;
  cancelled: boolean;
  cancellationReason?: string;
  /** The customer's substitution preference. Read-only for the vendor; null on older orders. */
  substitutionPreference: SubstitutionPreference | null;
  /** Stages reached so far (my orders only). */
  timeline: TimelineEntry[];
  /** Offers: when the round running now ends (roundEndsAt). The order stays open to accept after that, until a store takes it. */
  offerExpiresAt?: number;
  /** Placed while the stores were closed: the customer expects it in the morning, from this time. */
  deliverFrom?: number;
  /** A free gift goes in the bag (the customer sees "Free gift ₹0" on the bill). Absent when there is none. */
  freeGift?: true;
  /** Pickup code state for my order (the code itself comes only from GET /orders/{id}/pickup). */
  pickup?: { issued: boolean; verifiedAt: number | null };
}

/** How long a new order is shown as a fresh offer before the countdown reads "overdue". */
export const OFFER_WINDOW_MS = OFFER_WINDOW_DEFAULT_MS;
/** A store that declined is asked again after this long, if nobody has taken the order by then. */
export const DECLINE_REST_MS = 10 * 60_000;
/** "It is not on the shelf": this order never goes back to that store (owner decision, 25 Dec 2026). */
export const isStockReason = (reason: unknown): boolean => reason === "OUT_OF_STOCK" || reason === "ITEM_DAMAGED";

const str = (v: unknown) => (typeof v === "string" ? v : "");
const num = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

export const declinedBy = (order: Doc): string[] => {
  const d = (order.dispatch ?? {}) as Doc;
  return Array.isArray(d.declinedBy) ? d.declinedBy.map(String) : [];
};

const declinesOf = (order: Doc): Doc[] => {
  const all = ((order.dispatch ?? {}) as Doc).declines;
  return (Array.isArray(all) ? (all as Doc[]) : []).filter(Boolean);
};

/** Stores that said they do not have the item. */
export const saidNoStock = (order: Doc): string[] => {
  const no = declinedBy(order);
  return [...new Set(declinesOf(order).filter((d) => isStockReason(d.reason)).map((d) => str(d.vendorUid)))].filter((uid) => uid && no.includes(uid));
};

/** True while the store's own "no" (declined, or given back after accepting) still keeps the order away from it. */
export function declineHolds(order: Doc, uid: string, now: number): boolean {
  if (!declinedBy(order).includes(uid)) return false;
  if (saidNoStock(order).includes(uid)) return true;
  const at = num(declinesOf(order).filter((d) => d.vendorUid === uid).at(-1)?.at);
  return at <= 0 || now - at < DECLINE_REST_MS;
}

export const orderPincode = (order: Doc): string => str(((order.shippingAddress ?? {}) as Doc).pincode).trim();

export const isStaffCancelled = (overlay: Doc | null | undefined) => str(overlay?.fulfilment).toUpperCase() === "CANCELLED";

export const isUnassigned = (order: Doc) => (order.vendorId === null || order.vendorId === undefined || order.vendorId === "") && !order.vendorUid;

export type OfferBlock = "PRIORITY" | "NOT_PLACED" | "ASSIGNED" | "NOT_OPERATING" | "OFFLINE" | "PINCODE" | "AREA" | "TARGETED" | "DECLINED";

/** Stores with the paid priority plan that were asked first have this long before the others see the order. */
export const PRIORITY_MS = 60_000;

/** True while the order is still only with the stores that pay to be asked first. */
export function priorityHolds(order: Doc, uid: string, now: number): boolean {
  const d = (order.dispatch ?? {}) as Doc;
  return num(d.firstUntil) > now && Array.isArray(d.firstFor) && d.firstFor.length > 0 && !d.firstFor.includes(uid);
}

/**
 * Why `order` is not in `vendor`'s offer pool, or null when it is. The store's own switch (isOnline) says whether it is
 * open. When its app was last seen does not matter: a store that is switched on is open even with the app closed, and a
 * new order rings its phone. That holds at night too: an open store may take a night order at once; the closed ones are rung at
 * opening time.
 */
export function offerBlock(order: Doc, vendor: OperatingVendor, now: number): OfferBlock | null {
  if (!isUnassigned(order)) return "ASSIGNED";
  if (str(order.status) !== "PLACED") return "NOT_PLACED";
  const staffTarget = str(((order.dispatch ?? {}) as Doc).targetVendorUid) === vendor.uid && num(((order.dispatch ?? {}) as Doc).targetUntil) > now;
  if (!vendor.canOperate) return "NOT_OPERATING";
  if (!vendor.isOnline) return "OFFLINE";
  const pin = orderPincode(order);
  if (!pin || !vendor.servicePincodes.includes(pin)) return "PINCODE";
  // The admin service areas this store was assigned to: the order's pincode must be in an OPEN one (none assigned: no check).
  if (vendor.areaPincodes && !vendor.areaPincodes.includes(pin)) return "AREA";
  // A staff re-offer to one store keeps the order with that store until it runs out (dispatch.targetUntil).
  const d = (order.dispatch ?? {}) as Doc;
  if (str(d.targetVendorUid) && str(d.targetVendorUid) !== vendor.uid && num(d.targetUntil) > now) return "TARGETED";
  if (declineHolds(order, vendor.uid, now)) return "DECLINED";
  if (!staffTarget && priorityHolds(order, vendor.uid, now)) return "PRIORITY";
  return null;
}

export const isOfferFor = (order: Doc, vendor: OperatingVendor, now: number) => offerBlock(order, vendor, now) === null;

export const isMine = (order: Doc, uid: string) => str(order.vendorUid) === uid && uid !== "";

/** The customer's first name, without anything that looks like contact details. */
export function firstName(order: Doc): string | undefined {
  const full = str(order.customerName) || str(((order.shippingAddress ?? {}) as Doc).recipientName);
  const first = full.trim().split(/\s+/)[0] ?? "";
  if (!first || first.length > 40 || /[\d@]/.test(first)) return undefined;
  return first;
}

// Free-text reasons may contain a phone number or email; hide them before they reach the vendor.
export function scrubContact(s: string): string {
  return s
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, "•••")
    .replace(/\+?\d[\d\s-]{7,}\d/g, "•••")
    .slice(0, 200);
}

export function orderItems(order: Doc): VendorOrderItem[] {
  return (Array.isArray(order.items) ? order.items : []).map((raw) => {
    const it = (raw ?? {}) as Doc;
    return {
      productId: str(it.productId),
      variantId: str(it.variantId) || null,
      variantLabel: str(it.variantLabel) || null,
      title: str(it.productName) || str(it.title),
      brand: str(it.brand),
      quantity: Math.max(0, Math.floor(num(it.quantity))),
      // GlowVai pays for its own product discounts: the store sees, and is paid on, the price without one.
      unitPrice: num(it.listPrice) || num(it.unitPrice),
      imageUrl: str(it.imageUrl),
    };
  });
}

export interface NeededLine {
  productId: string;
  variantId: string | null;
  quantity: number;
  title: string;
}

/**
 * Quantity needed per stock line: one line per product, or per option of a product. The map is keyed by the stock line
 * key (see lineKeyOf), so a product with options and a product without never share a line.
 */
export function neededStock(order: Doc): Map<string, NeededLine> {
  const need = new Map<string, NeededLine>();
  for (const it of orderItems(order)) {
    if (!it.productId || it.quantity <= 0) continue;
    const variantId = it.variantId;
    const key = lineKeyOf(it.productId, variantId);
    const prev = need.get(key);
    need.set(key, { productId: it.productId, variantId, quantity: (prev?.quantity ?? 0) + it.quantity, title: prev?.title || it.title });
  }
  return need;
}

export interface StockLine {
  /** The stock line key: the product id, or "productId::variantId". */
  productId: string;
  exists: boolean;
  stock: number;
  isAvailable: boolean;
}

/** Items the vendor cannot supply: `have` is 0 when the product or option is unavailable or not stocked. */
export function missingStock(order: Doc, inventory: StockLine[]): { productId: string; variantId: string | null; title: string; need: number; have: number }[] {
  const byKey = new Map(inventory.map((l) => [l.productId, l]));
  const missing: { productId: string; variantId: string | null; title: string; need: number; have: number }[] = [];
  for (const [key, { productId, variantId, quantity, title }] of neededStock(order)) {
    const line = byKey.get(key);
    const have = line && line.exists && line.isAvailable ? Math.max(0, Math.floor(line.stock)) : 0;
    if (have < quantity) missing.push({ productId, variantId, title, need: quantity, have });
  }
  return missing;
}

/** Every product in the order is in `checked` (one tick per product id); returns the product ids still unchecked. */
export function uncheckedItems(order: Doc, checked: string[]): string[] {
  const products = new Set([...neededStock(order).values()].map((n) => n.productId));
  return [...products].filter((id) => !checked.includes(id));
}

export function toVendorOrder(order: Doc, opts: { uid: string; isOffer: boolean; overlay?: Doc | null; orderId?: string; context?: FlowContext; now?: number }): VendorOrder {
  const orderId = str(order.orderId) || opts.orderId || "";
  const items = orderItems(order);
  const mine = isMine(order, opts.uid);
  const staffCancelled = isStaffCancelled(opts.overlay);
  const cancelled = staffCancelled || str(order.status) === "CANCELLED";
  const status = cancelled ? "CANCELLED" : str(order.status) || "PLACED";
  const itemsValue = Math.round(items.reduce((s, it) => s + it.unitPrice * it.quantity, 0) * 100) / 100;
  const firstNameShown = mine && num(order.vendorAcceptedAt) ? firstName(order) : undefined;
  const out: VendorOrder = {
    ...orderFlow(order, { status, cancelled, itemsValue, firstName: firstNameShown, context: opts.context }),
    substitutionPreference: parseSubstitutionPreference(order.substitutionPreference),
    timeline: mine ? orderTimeline(order) : [],
    orderId,
    reference: orderId,
    status: cancelled ? "CANCELLED" : str(order.status) || "PLACED",
    vendorStatus: mine ? str(order.vendorStatus) || "PENDING" : "PENDING",
    isOffer: opts.isOffer && !mine,
    items,
    itemCount: items.reduce((s, it) => s + it.quantity, 0),
    itemsValue: Math.round(items.reduce((s, it) => s + it.unitPrice * it.quantity, 0) * 100) / 100,
    placedAt: num(order.createdAt),
    updatedAt: num(order.updatedAt),
    cancelled,
  };
  if (mine) {
    if (num(order.vendorAcceptedAt)) out.acceptedAt = num(order.vendorAcceptedAt);
    if (num(order.vendorPackedAt)) out.packedAt = num(order.vendorPackedAt);
    if (num(order.vendorReadyAt)) out.readyAt = num(order.vendorReadyAt);
    if (out.acceptedAt) {
      const first = firstName(order);
      if (first) out.customerFirstName = first;
    }
  }
  const at = opts.now ?? Date.now();
  // At night there is no countdown: the order waits for the morning.
  if (out.isOffer && heldUntil(order, at) === null) out.offerExpiresAt = roundEndsAt(order, at);
  if (num(order.openingAt) > at) out.deliverFrom = num(order.openingAt);
  if (order.gift) out.freeGift = true;
  if (mine) {
    const p = (order.pickup ?? {}) as Doc;
    out.pickup = { issued: codeIssuedForThisStore(order), verifiedAt: typeof p.verifiedAt === "number" ? p.verifiedAt : null };
  }
  if (cancelled) {
    const reason = str(opts.overlay?.cancellationReason) || str(order.cancellationReason);
    if (reason) out.cancellationReason = scrubContact(reason);
  }
  return out;
}
