// Order creation, shared by the checkout route (app/api/shop/orders) and the subscription cron. The route keeps the
// HTTP parts (auth, rate limits, body); everything that decides the price, the stock, the coins and the order lives here.
// Prices, variants, fees, coupons, coins and slots are worked out from the published catalogue and the shop's rules,
// never taken from the request. Callers pass the customer's uid after their own authentication.
import "server-only";
import { randomBytes } from "node:crypto";
import type { Firestore } from "firebase-admin/firestore";
import { deliveryFeeFor, OLD_FREE_DELIVERY_ABOVE } from "@/glowvai-app/shared/pricing-rules.mjs";
import { stockProblemMessage, type ProductStock } from "./platformStock";
import { readProductStock, writeStockChanges } from "./platformStockTx";
import { writeVariantStockChanges } from "./variantStockTx";
import { currentUnitPrice, orderItemFor, orderReservationFor, planOrderStock, UNAVAILABLE_PRODUCT_MESSAGE, type CartLine, type ProductDoc } from "./variants";
import { ADDRESS_ID_PATTERN, parseDeliveryAddress, type DeliveryAddress, type ParsedOrderRequest } from "./orderRequest";
import { savedAddressForOrder } from "./addressRepo";
import { findOfferedSlot, isShopOpen, offerTimesAt } from "./slots";
import { notifyOrderEvent } from "./orderEvents";
import { notifyOfferPool } from "@/lib/vendor/notify";
import { belowMinimumMessage, feesFor, shortOfMinimum } from "./orderRules";
import { readOrderRules } from "./orderRulesStore";
import { BILL_CHANGED_MESSAGE, billDeliveryFee, billSignature, discountsAllowed } from "./bill";
import { readBillRules } from "./billStore";
import { listTotalOf, withoutFlash } from "./pricedBag";
import { readVendorRouting } from "../vendor/offerWindowStore";
import { logOrderEvent } from "./orderEventLogStore";
import { runOrderSideEffects, type DeferFn } from "./orderSideEffects";
import { applyCoins, maxRedeemable } from "./growth/coins";
import { balanceOf, checkoutMove, moneyEnabled, moneyPath, paiseOf, planMoney } from "./money";
import { wrapTx, firestoreRepo } from "./growth/firestoreRepo";
import { razorpayKeyId } from "./razorpay";
import type { OfferLine } from "./offers";
import { resolveBag } from "./offerResolve";
import { claimOfferTx } from "./offerLookup";
import { discountRules, discountRulesTx, profitSettings } from "./pricingStore";
import { ORDER_PROFIT_COLLECTION, orderProfitRecord } from "@/lib/pricing/orderProfit";
import { applyFlashSales } from "./flashPricing";
import { effectiveProfile } from "./profileOverlay";
import { IDEMPOTENCY_COLLECTION, bagFingerprint, idempotentOrderId } from "./pendingPayment";
import { existingOrderReply, idempotencyRecord, idempotentReplay, settlePendingBeforeOrder, withOwnHolds } from "./pendingOrders";
import { serviceVerdict } from "./serviceAreas";
import { UNAVAILABLE_NEARBY_MESSAGE, nearbyShortfall, type AvailabilityReader } from "@/lib/catalog/availability";
import { firestoreAvailabilityReader } from "@/lib/catalog/availabilityReader";
import { FAR_APOLOGY, isLater, promisedOfferTimes, type DeliveryPromise } from "@/lib/promise/rules";
import { livePromise } from "@/lib/promise/store";
import { readDeliveryRules } from "@/lib/delivery/rulesStore";
import { giftsInUse } from "@/lib/delivery/rules";
import { readGiftDue } from "./giftsStore";
import { giftView, type Gift } from "./gifts";
import { planJoinTx, programSettings } from "@/lib/refundProgram/store";
import { RESTRICTED_COLLECTION, RESTRICTED_MESSAGE, isCustomerRestricted } from "./restriction";

// Thrown inside the order transaction to stop it with a customer message and an HTTP status.
export class OrderBlocked extends Error {
  status: number;
  code: OrderFailure;
  constructor(status: number, message: string, code: OrderFailure = "UNAVAILABLE") {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const PRICE_CHANGED_MESSAGE = "Price updated. Check your cart, then place the order again.";
const MONEY_SHORT = "Your GlowVai Money balance has changed. Check the amount and try again.";

class OrderDuplicate extends Error {}

// Thrown inside the order transaction when the request's Idempotency-Key already created an order.
class OrderReplay extends Error {
  orderId: string;
  constructor(orderId: string) {
    super("replay");
    this.orderId = orderId;
  }
}

export type OrderFailure =
  | "VALIDATION"
  | "TOTAL_TOO_LOW"
  | "ACCOUNT_RESTRICTED"
  | "UNAVAILABLE"
  | "UNAVAILABLE_NEARBY"
  | "NO_PRICE"
  | "OUT_OF_STOCK"
  | "PRICE_CHANGED"
  | "COUPON_INVALID"
  | "TIP_INVALID"
  | "BELOW_MINIMUM"
  | "ADDRESS_NOT_SAVED"
  | "NOT_SERVICEABLE"
  | "SLOT_NOT_OFFERED"
  | "COINS_OVER_CAP"
  | "COINS_NOT_ENOUGH"
  | "PAYMENT_START_FAILED"
  | "MONEY_CHANGED"
  | "REFUND_PROGRAM"
  | "PROMISE_CHANGED"
  | "DUPLICATE";

export interface PlaceOrderInput extends ParsedOrderRequest {
  uid: string;
  // The verified phone number of the account and this phone's id, for coupons kept for some customers or first orders.
  phone?: string | null;
  deviceId?: string | null;
  // Subscription orders: the subscription they belong to, and a fixed order id so a repeat run cannot create two.
  subscriptionId?: string | null;
  orderId?: string;
  // Affiliate code earned by the visit (set by the orders route from the signed cookie; null for the cron).
  affiliateCode?: string | null;
  // Starts the online payment for the amount (rupees). Only used when paymentMethod is ONLINE.
  startPayment?: (amountRupees: number, orderId: string) => Promise<{ id: string; amount: number; currency: string }>;
  // The customer's Idempotency-Key record id (see pendingPayment.idempotencyDocId), when the request sent a usable key.
  idempotencyDocId?: string | null;
  // The client that placed the order (X-Glowvai-Client); the website and the subscription run leave it out.
  source?: "web_shop" | "customer_app";
  // True when the client shows packaging and handling fee lines (header x-glowvai-fees: 1). Only then are those fees charged.
  showsFees?: boolean;
  // True when the client shows the live delivery time (header x-glowvai-promise: 1). Only then is the order refused when that
  // time got later, and only then may it wait for a store that is off.
  showsPromise?: boolean;
  // The free delivery limit the client shows (freeAboveShownBy). Left out: the old limit, which is never more than was shown.
  freeDeliveryAbove?: number;
  // The bill rules the client shows (billShownBy). Left out: an older app, charged by the older rules.
  billShown?: string | null;
  // Runs the order's pushes after the answer is sent (the route passes after()); left out, they are awaited (cron).
  defer?: DeferFn;
  // Reads the nearby stores and their shelves; left out, the live Firestore reader (tests pass a stub).
  availability?: AvailabilityReader;
  // Reads the live delivery time; left out, the real one (tests pass a stub).
  readPromise?: typeof livePromise;
  now?: number;
}

export type PlaceOrderResult =
  | { ok: true; body: Record<string, unknown> }
  | { ok: false; status: number; code: OrderFailure; error: string; unavailableProductIds?: string[]; promise?: DeliveryPromise };

const UNAVAILABLE = UNAVAILABLE_PRODUCT_MESSAGE;

// Prices the bag, checks stock (platform and variant), applies coins and writes the order in one transaction.
// The order's customerLocation: the saved address pin (6 decimals) wins; the client point is only a fallback.
export function customerPinOf(saved: { lat: number; lng: number } | null, client?: { lat: number; lng: number }): { lat: number; lng: number } | null {
  const p = saved ?? client ?? null;
  return p ? { lat: Math.round(p.lat * 1e6) / 1e6, lng: Math.round(p.lng * 1e6) / 1e6 } : null;
}

// Nothing is written if any check fails.
export async function placeOrderCore(store: Firestore, input: PlaceOrderInput): Promise<PlaceOrderResult> {
  const fail = (status: number, code: OrderFailure, error: string): PlaceOrderResult => ({ ok: false, status, code, error });
  const now = input.now ?? Date.now();
  const repo = firestoreRepo(store);
  const lines: CartLine[] = input.lines;

  // Staff can restrict a customer in the admin console (admin_customers overlay, or users.restricted). A restricted
  // account cannot place orders, from the app, the website or the subscription run.
  // The reads below do not depend on each other (restriction, saved address, products), so they run together. Their results
  // are checked in the original order, so every refusal and message stays the same; nothing is written by a read.
  const productIds = [...new Set(lines.map((l) => l.productId))];
  const productsRead = store.getAll(...productIds.map((id) => store.collection("products").doc(id)));
  productsRead.catch(() => undefined); // an early refusal below must not leave an unhandled rejection
  const savedRead = input.addressId && ADDRESS_ID_PATTERN.test(input.addressId) ? savedAddressForOrder(input.uid, input.addressId) : null;
  savedRead?.catch(() => undefined);
  const [userSnap, restrictionSnap] = await store.getAll(store.collection("users").doc(input.uid), store.collection(RESTRICTED_COLLECTION).doc(input.uid));
  if (isCustomerRestricted(userSnap.data(), restrictionSnap.data())) return fail(403, "ACCOUNT_RESTRICTED", RESTRICTED_MESSAGE);

  // The address: a saved one is read again from the customer's own addresses and checked with the same rules as a typed one.
  let address: DeliveryAddress;
  let addressLabel = "Home";
  // The drop pin comes from the stored address only (server side). A client-sent customerLocation is used only when the address has no pin.
  let savedPin: { lat: number; lng: number } | null = null;
  if (input.addressId) {
    const saved = savedRead ? await savedRead : { ok: false as const };
    if (!saved.ok) return fail(409, "ADDRESS_NOT_SAVED", "That address is no longer saved. Choose a delivery address again.");
    const checked = parseDeliveryAddress({ name: saved.name, phone: saved.phone, fullAddress: saved.fullAddress, city: saved.city, pincode: saved.pincode, landmark: saved.landmark, area: saved.area });
    if (!checked.ok) return fail(checked.status, "VALIDATION", checked.error);
    address = checked.value;
    addressLabel = saved.label;
    savedPin = saved.coordinates ? { lat: saved.coordinates.latitude, lng: saved.coordinates.longitude } : null;
  } else if (input.address) {
    address = input.address;
  } else {
    return fail(400, "VALIDATION", "Enter the full delivery address.");
  }

  // The pincode must be served: the admin Service Areas decide (none configured means no limit). Covers the website,
  // the app and the subscription run, because they all place orders here.
  const served = await serviceVerdict(store, address.pincode, now);
  if (!served.serviceable) return fail(409, "NOT_SERVICEABLE", served.message);

  // The delivery time, when one is sent, must be a slot offered right now.
  let deliverySlot: ReturnType<typeof findOfferedSlot> = null;
  if (input.deliverySlotId) {
    deliverySlot = findOfferedSlot(input.deliverySlotId, now);
    if (!deliverySlot) return fail(409, "SLOT_NOT_OFFERED", "That delivery time is no longer available. Choose another time.");
  }

  const [productSnaps, rulesNow, costs] = await Promise.all([productsRead, discountRules(store, now, true), profitSettings(store, now)]);
  const bill = input.billShown ? await readBillRules(store, now, true) : null;
  if (bill && billSignature(bill) !== input.billShown) return fail(409, "PRICE_CHANGED", BILL_CHANGED_MESSAGE);
  const withDiscounts = !bill || discountsAllowed(bill, listTotalOf(lines, new Map(productSnaps.map((s) => [s.id, s.data() as ProductDoc | undefined]))));
  const items: Record<string, unknown>[] = [];
  for (const line of lines) {
    const snap = productSnaps.find((s) => s.id === line.productId);
    const built = orderItemFor(snap?.data() as ProductDoc | undefined, line, { rules: withDiscounts ? rulesNow : [], now });
    if (!built.ok) return fail(built.status, built.status === 409 && built.error.includes("has no price") ? "NO_PRICE" : "UNAVAILABLE", built.error);
    items.push(built.item);
  }

  // Quick check on the snapshot read above. The transaction below checks again on fresh reads before anything is written.
  const snapshotStock = new Map<string, ProductStock | undefined>(productSnaps.map((s) => [s.id, s.exists ? (s.data() as ProductStock) : undefined]));
  let pre = planOrderStock(lines, snapshotStock);
  // The units may be held by this customer's own unpaid order, which is paid again or closed below.
  if (!pre.ok && !input.subscriptionId) pre = planOrderStock(lines, await withOwnHolds(store, input.uid, snapshotStock));
  if (!pre.ok) return fail(409, "OUT_OF_STOCK", pre.message);

  // Can one open store near this pincode fill the whole order? Read beside the pricing below, checked before any payment
  // or write. It never throws, and a failed read lets the order through.
  const nearbyRead = nearbyShortfall(input.availability ?? firestoreAvailabilityReader, { items }, address.pincode, now, input.showsPromise === true);
  // The delivery time, read fresh. When it cannot be read the order goes through without one, as it did before.
  const promiseRead = input.showsPromise ? (input.readPromise ?? livePromise)(address.pincode, now, { items }, input.availability, customerPinOf(savedPin, input.customerLocation)).catch(() => null) : Promise.resolve(null);

  // Flash sales: units inside a live sale (and the sale limit) get the sale price; the rest keep their price.
  const plain = items.map((it) => ({ productId: String(it.productId), quantity: Number(it.quantity), unitPrice: Number(it.unitPrice), totalPrice: Number(it.totalPrice), ...(it.listPrice ? { listPrice: Number(it.listPrice) } : {}) }));
  const flashed = withDiscounts ? await applyFlashSales(store, plain, input.uid, now) : plain.map(withoutFlash);
  flashed.forEach((f, i) => {
    items[i].totalPrice = f.totalPrice;
    items[i].flashSaleId = f.flashSaleId;
    items[i].flashUnits = f.flashUnits;
    items[i].flashUnitPrice = f.flashUnitPrice;
  });
  const flashSaleIds = [...new Set(flashed.map((f) => f.flashSaleId).filter((x): x is string => x !== null))];
  const subtotal = items.reduce((s, it) => s + Number(it.totalPrice), 0);
  if (input.expectedItemTotal !== undefined && input.expectedItemTotal !== subtotal) return fail(409, "PRICE_CHANGED", PRICE_CHANGED_MESSAGE);
  // Coupons and automatic offers: one rule set (lib/shop/offerResolve.ts), the largest discount wins.
  const categoryById = new Map(productSnaps.map((s) => [s.id, String((s.data() as { category?: unknown } | undefined)?.category ?? "")]));
  const offerLines: OfferLine[] = items.map((it) => ({ productId: String(it.productId), category: categoryById.get(String(it.productId)) ?? "", total: Number(it.totalPrice), discounted: Boolean(it.discountId || it.flashSaleId) }));
  const who = { phone: input.phone ?? (userSnap.data()?.phone as string | undefined) ?? null, deviceId: input.deviceId ?? null };
  if (!withDiscounts && input.couponCode) return fail(400, "COUPON_INVALID", `Orders under ₹${bill!.noDiscountBelow} don't get discounts. Remove the code to place this order.`);
  const bag = withDiscounts
    ? await resolveBag(store, { rawCode: input.couponCode ?? null, lines: offerLines, uid: input.uid, ...who, now, ...(bill ? { firstOrderDiscount: bill.firstOrderDiscount } : {}) })
    : ({ ok: true, chosen: null, offer: null, onceCode: null } as const);
  if (!bag.ok) return fail(400, "COUPON_INVALID", bag.error);
  const discountAmount = bag.chosen?.discount ?? 0;
  const storedCoupon = bag.chosen?.code ?? null;
  const storedOfferId = bag.chosen?.offerId ?? null;
  const freeDeliveryAbove = bill ? bill.freeDeliveryFrom - 1 : input.freeDeliveryAbove ?? OLD_FREE_DELIVERY_ABOVE;
  const deliveryFee = bill ? billDeliveryFee(bill, subtotal - discountAmount) : deliveryFeeFor({ itemTotal: subtotal, area: address.area || address.city, freeAbove: freeDeliveryAbove });
  // Owner-set rules (admin console): a minimum order value (never applied to a subscription run) and the packaging and
  // handling fees (charged only to a client that shows them, so the amount shown is the amount charged).
  const rules = await readOrderRules(store, now);
  if (!bill && !input.subscriptionId && shortOfMinimum(rules, subtotal) > 0) return fail(409, "BELOW_MINIMUM", belowMinimumMessage(rules, subtotal));
  const fees = bill || input.subscriptionId ? { packaging: 0, handling: 0 } : feesFor(rules, input.showsFees === true);
  // Optional tip for the delivery partner: a whole-rupee amount from 0 to 500, added to the bill.
  const tipRaw = input.tipRaw === undefined || input.tipRaw === null || input.tipRaw === "" ? 0 : Number(input.tipRaw);
  if (!Number.isFinite(tipRaw) || tipRaw < 0 || tipRaw > 500) return fail(400, "TIP_INVALID", "The tip must be between ₹0 and ₹500.");
  const tip = Math.round(tipRaw);

  const coinsRequested = input.coinsRequested;
  const coinsRedeemed = coinsRequested;
  // Glowvai Bharosa is charged only when the customer added it, at the fee in the rules they agreed to.
  const bharosa = input.refundProgram ? await programSettings(store, now) : null;
  if (bharosa && bharosa.rulesVersion !== input.refundProgram!.rulesVersion) return fail(409, "REFUND_PROGRAM", `The ${bharosa.label} rules have changed. Read them again, then place the order.`);
  const bharosaFee = bharosa?.fee ?? 0;
  const billTotal = subtotal - discountAmount + deliveryFee + bharosaFee + tip - coinsRedeemed + fees.packaging + fees.handling;
  // A coupon plus coins can never take the bill to zero or below: the order is refused, the customer removes some coins.
  if (billTotal < 1) return fail(400, "TOTAL_TOO_LOW", "This order total is too low after the coupon and coins. Use fewer coins or remove the coupon.");
  // GlowVai Money pays first and the rest is paid as chosen (lib/shop/money.ts). It may pay the whole bill; a rest under ₹1 is
  // refused, because Razorpay cannot take it.
  const moneyUsed = input.moneyToUse ?? 0;
  if (moneyUsed > 0 && !moneyEnabled()) return fail(409, "MONEY_CHANGED", "GlowVai Money cannot be used right now. Choose another way to pay.");
  const grandTotal = Math.round((billTotal - moneyUsed) * 100) / 100;
  if (grandTotal < 0 || (grandTotal > 0 && grandTotal < 1)) return fail(409, "MONEY_CHANGED", "The bill has changed. Refresh your bag and try again.");
  // Nothing left to pay: placed at once as a paid order, so nobody collects cash at the door.
  const paidByMoney = moneyUsed > 0 && grandTotal === 0;
  const online = input.paymentMethod === "ONLINE" && !paidByMoney;
  const idempotencyDocId = input.idempotencyDocId ?? null;

  // Before the unpaid orders are touched below: a refusal closes nothing, and an unpaid order no store can fill any more is
  // not handed back to be paid. A request whose order was already created (a repeated subscription run, or the same
  // Idempotency-Key at the same moment) gets that answer, not a refusal.
  const unavailableProductIds = await nearbyRead;
  if (unavailableProductIds.length > 0) {
    if (input.orderId && (await store.collection("orders").doc(input.orderId).get()).exists) return fail(409, "DUPLICATE", "This order was already created.");
    const earlier = idempotencyDocId ? await idempotentReplay(store, input.uid, idempotencyDocId, now) : null;
    if (earlier) return { ok: true, body: earlier };
    return { ok: false, status: 409, code: "UNAVAILABLE_NEARBY", error: UNAVAILABLE_NEARBY_MESSAGE, unavailableProductIds };
  }

  // The delivery time got later since the customer agreed to it (or none was shown and it is not at once): they decide again.
  const promise = await promiseRead;
  if (promise && (input.promise ? isLater(input.promise, promise) : promise.notice !== null)) {
    const earlier = idempotencyDocId ? await idempotentReplay(store, input.uid, idempotencyDocId, now) : null;
    if (earlier) return { ok: true, body: earlier };
    return { ok: false, status: 409, code: "PROMISE_CHANGED", error: promise.notice?.body ?? promise.headline, promise };
  }

  // The customer's other unpaid online orders (checkout only, not the subscription run): an expired one is closed, one
  // for a different bag is closed (its stock and coins come back before this order takes them), and one for this same
  // bag and total is reused, so a retry never creates a second order or takes the coins twice.
  const bagKey = bagFingerprint({
    paymentMethod: input.paymentMethod,
    moneyToUse: moneyUsed,
    refundProgram: input.refundProgram?.productId ?? null,
    lines,
    addressId: input.addressId,
    address: input.addressId ? null : (input.address as unknown as Record<string, unknown> | null),
    deliverySlotId: input.deliverySlotId,
    couponCode: input.couponCode,
    tip,
    coinsRequested,
  });
  if (!input.subscriptionId && !input.orderId) {
    const settled = await settlePendingBeforeOrder(store, { uid: input.uid, bagKey, grandTotal, online, now, idempotencyDocId });
    if (settled.kind === "reused") return { ok: true, body: settled.body };
    if (settled.kind === "replay") return replayOf(store, settled.orderId);
  }

  // Coins: a quick check on the balance read now (the transaction checks again on a fresh read). The amount is fixed
  // here because the payment amount is set from it.
  if (coinsRequested > 0) {
    const wallet = await repo.get(repo.ref(`wallets/${input.uid}`));
    const balance = Number(wallet.data()?.balance ?? 0);
    const cap = maxRedeemable({ itemTotal: subtotal, balance: Number.isFinite(balance) ? balance : 0 });
    if (coinsRequested > cap) return fail(409, "COINS_OVER_CAP", `You can use at most ${cap} coins on this order.`);
  }

  // The same quick check for GlowVai Money, before a payment is started for the rest.
  if (moneyUsed > 0) {
    const wallet = await repo.get(repo.ref(moneyPath(input.uid)));
    if (balanceOf(wallet.data()) < paiseOf(moneyUsed)) return fail(409, "MONEY_CHANGED", MONEY_SHORT);
  }

  const day = new Date(now + 5.5 * 3600000).toISOString().slice(2, 10).replace(/-/g, "");
  const orderId = input.orderId ?? `GV-${day}-${randomBytes(3).toString("hex").toUpperCase()}`;
  // Identifiers the customer and GlowVai use to follow the order: transaction (payment) reference and tracking number.
  const transactionId = online ? null : `${paidByMoney ? "MONEY" : "COD"}-${randomBytes(4).toString("hex").toUpperCase()}`;
  const trackingId = `TRK-${randomBytes(4).toString("hex").toUpperCase()}`;
  // Online orders are created first and become PLACED only when Razorpay confirms the payment (see payments/razorpay).
  let razorpay: { id: string; amount: number; currency: string } | null = null;
  if (online && input.startPayment) {
    try {
      razorpay = await input.startPayment(grandTotal, orderId);
    } catch {
      return fail(502, "PAYMENT_START_FAILED", "The payment could not be started. Please try again.");
    }
  }
  const order = {
    orderId,
    transactionId,
    razorpayOrderId: razorpay?.id ?? null,
    trackingId,
    userId: input.uid,
    customerName: address.name,
    customerPhone: address.phone,
    // The account holder's name as the customer's profile shows it (staff corrections included). The delivery name above is
    // the recipient as typed or saved with the address.
    accountName: effectiveProfile(userSnap.data(), restrictionSnap.data()).name || null,
    deliveryType: "STANDARD",
    vendorId: null,
    vendorName: null,
    vendorStatus: "PENDING",
    // How long stores have to accept this order (the admin setting at the moment it was placed).
    offerWindowMs: (await readVendorRouting(store, now)).responseSeconds * 1000,
    // Placed while the stores are closed: they are offered it at opening time. An online order gets its times when it is paid.
    ...(online ? {} : promise ? promisedOfferTimes(promise, now) : isShopOpen(now) ? {} : offerTimesAt(now)),
    ...(promise ? { promise: { mode: promise.mode, etaAt: promise.etaAt, firstMode: promise.mode, firstEtaAt: promise.etaAt, at: now, moves: 0, ...(promise.travel ? { travel: promise.travel } : {}) } } : {}),
    // The apology was shown, so the next order gets a gift (lib/shop/gifts.ts).
    ...(promise?.reason === "FAR" ? { farApology: true } : {}),
    zoneId: null,
    items,
    flashSaleIds,
    deliveryInstructions: input.deliveryInstructions ?? "",
    deliverySlot: deliverySlot
      ? { id: deliverySlot.id, kind: deliverySlot.kind, day: deliverySlot.day, label: deliverySlot.label, estimate: deliverySlot.estimate, startsAt: deliverySlot.startsAt, endsAt: deliverySlot.endsAt }
      : null,
    ...(customerPinOf(savedPin, input.customerLocation) ? { customerLocation: { ...customerPinOf(savedPin, input.customerLocation)!, sharedAt: now } } : {}),
    shippingAddress: {
      label: addressLabel,
      addressId: input.addressId ?? null,
      recipientName: address.name,
      phoneNumber: address.phone,
      streetAddress: address.fullAddress,
      fullAddress: address.fullAddress,
      city: address.city,
      pincode: address.pincode,
      landmark: address.landmark,
      area: address.area,
      isDefault: true,
    },
    pricing: { subtotal, itemTotal: subtotal, deliveryFee, freeDeliveryAbove, ...(bill ? { bill } : {}), discountAmount, tip, coinsRedeemed, ...(moneyUsed > 0 ? { moneyUsed } : {}), ...(bharosaFee > 0 ? { bharosaFee } : {}), beautyProtectionTotal: 0, packagingFee: fees.packaging, handlingFee: fees.handling, grandTotal },
    payment: { method: online || paidByMoney ? "ONLINE" : "COD", status: paidByMoney ? "PAID" : "PENDING", transactionId, paymentId: null },
    status: online ? "PAYMENT_PENDING" : "PLACED",
    couponCode: discountAmount > 0 ? storedCoupon : null,
    offerId: discountAmount > 0 ? storedOfferId : null,
    referralCodeUsed: null,
    referralProcessed: false,
    affiliateCode: input.affiliateCode ?? null,
    source: input.source ?? "web_shop",
    ...(input.subscriptionId ? { subscriptionId: input.subscriptionId } : {}),
    events: [{ at: now, actor: "Customer", event: online ? "Payment started (online)" : paidByMoney ? "Order placed (paid with GlowVai Money)" : "Order placed (cash on delivery)" }],
    // Unpaid-order bookkeeping (lib/shop/pendingPayment.ts): the bag fingerprint for a retry, when the payment window
    // started, and whether the coins on this order are currently back in the wallet.
    bagKey,
    ...(online ? { paymentAttemptAt: now } : {}),
    coinsReleasedAt: null,
    coinsReleaseCount: 0,
    ...(moneyUsed > 0 ? { moneyReleasedAt: null, moneyReleaseCount: 0 } : {}),
    createdAt: now,
    updatedAt: now,
  };

  const delivery = await readDeliveryRules(store, now);
  let gift: Gift | null = null;
  // One transaction: the products are read fresh, every line is checked (all or nothing), platform and variant stock are
  // decremented, coins are debited and the order is created with its stockReservation. All reads come before all writes.
  try {
    await store.runTransaction(async (tx) => {
      const ref = store.collection("orders").doc(orderId);
      if ((await tx.get(ref)).exists) {
        if (input.orderId) throw new OrderDuplicate("duplicate");
        throw new Error("Order id clash, please retry.");
      }
      // The same Idempotency-Key from this customer within 24 hours returns the order it already created.
      const idemRef = idempotencyDocId ? store.collection(IDEMPOTENCY_COLLECTION).doc(idempotencyDocId) : null;
      if (idemRef) {
        const earlier = idempotentOrderId((await tx.get(idemRef)).data(), input.uid, now);
        if (earlier) throw new OrderReplay(earlier);
      }
      const fresh = await readProductStock(tx, store, productIds);
      const rules = withDiscounts ? await discountRulesTx(tx, store) : [];
      for (const it of items) {
        const price = currentUnitPrice(fresh.get(String(it.productId)) as ProductDoc | undefined, (it.variantId as string | null) ?? null, String(it.productId), { rules, now });
        if (price === null) throw new OrderBlocked(409, UNAVAILABLE, "UNAVAILABLE");
        if (price !== Number(it.unitPrice)) throw new OrderBlocked(409, PRICE_CHANGED_MESSAGE, "PRICE_CHANGED");
      }
      const plan = planOrderStock(lines, fresh);
      if (!plan.ok) throw new OrderBlocked(409, plan.message, "OUT_OF_STOCK");
      const coins = await applyCoins(wrapTx(tx, store), (path) => repo.ref(path), { uid: input.uid, requested: coinsRedeemed, itemTotal: subtotal, orderId, now });
      if (!coins.ok) throw new OrderBlocked(coins.status, coins.message, coins.code);
      const money = moneyUsed > 0 ? await planMoney(wrapTx(tx, store), (path) => repo.ref(path), input.uid, checkoutMove(orderId, paiseOf(moneyUsed), now)) : null;
      if (money && !money.ok) throw new OrderBlocked(409, MONEY_SHORT, "MONEY_CHANGED");
      const join = await planJoinTx(tx, store, input.refundProgram, { orderId, uid: input.uid, who: { phone: input.phone ?? null, deviceId: input.deviceId ?? null }, items, subtotal, discount: discountAmount, now });
      if (!join.ok) throw new OrderBlocked(409, join.error, "REFUND_PROGRAM");
      gift = giftsInUse(delivery) ? await readGiftDue(store, input.uid, delivery, tx) : null;
      // The offer's limits are counted again here (the last read), so simultaneous checkouts cannot pass a limit together.
      const claim = await claimOfferTx(tx, store, { uid: input.uid, orderId, now, offer: bag.offer, onceCode: bag.onceCode, who });
      if (!claim.ok) throw new OrderBlocked(400, claim.error, "COUPON_INVALID");
      claim.commit();
      join.commit();
      writeStockChanges(tx, store, plan.decrements, now);
      writeVariantStockChanges(tx, store, plan.variantWrites, now);
      coins.commit();
      if (money?.ok) money.commit();
      tx.create(ref, { ...order, ...join.mark, ...(gift ? { gift } : {}), stockReservation: orderReservationFor(plan) });
      // The profit breakdown at the costs of this moment, in its own admin-only document: never in the order.
      tx.set(store.collection(ORDER_PROFIT_COLLECTION).doc(orderId), orderProfitRecord({
        orderId, createdAt: now, now, items, categoryOf: (id) => categoryById.get(id) ?? "", pricing: order.pricing,
        couponCode: order.couponCode, offerId: order.offerId, online: order.payment.method === "ONLINE", settings: costs,
      }));
      if (idemRef) tx.set(idemRef, idempotencyRecord(input.uid, orderId, now));
      // Only an account that exists is touched: an order must not leave a bare users document (no phone, no name) behind for
      // a visitor who never signed up, which the admin would list as a blank customer.
      if (userSnap.exists) tx.set(store.collection("users").doc(input.uid), { lastActiveAt: now, lastOrderAt: now }, { merge: true });
    });
  } catch (err) {
    if (err instanceof OrderBlocked) return fail(err.status, err.code, err.message);
    if (err instanceof OrderDuplicate) return fail(409, "DUPLICATE", "This order was already created.");
    if (err instanceof OrderReplay) return replayOf(store, err.orderId);
    throw err;
  }

  // The order log: stock was reserved with the order, and an online order now waits for its payment.
  await logOrderEvent(orderId, "inventory_reserved", "System");
  if (online) await logOrderEvent(orderId, "payment_pending", "Customer");

  // Cash on delivery is placed now (online orders are notified when the payment is confirmed). The pushes are not part of
  // the order: with `defer` the answer goes out first and they run after it (they used to add several seconds).
  await runOrderSideEffects(
    online,
    {
      notifyCustomer: () => notifyOrderEvent(input.uid, "placed", orderId),
      offerToStores: () => notifyOfferPool(store, orderId, address.pincode),
    },
    input.defer,
  );

  if (online && razorpay) {
    return {
      ok: true,
      body: {
        ok: true,
        orderId,
        trackingId,
        pricing: order.pricing,
        status: order.status,
        ...(promise ? { promise: { mode: promise.mode, etaAt: promise.etaAt } } : {}), ...orderExtras(promise, gift),
        payment: { provider: "razorpay", keyId: razorpayKeyId(), razorpayOrderId: razorpay.id, amount: razorpay.amount, currency: razorpay.currency },
      },
    };
  }
  return { ok: true, body: { ok: true, orderId, trackingId, transactionId, pricing: order.pricing, status: order.status, ...(promise ? { promise: { mode: promise.mode, etaAt: promise.etaAt } } : {}), ...orderExtras(promise, gift) } };
}

// The apology and the free gift of the order just written, when it has them.
const orderExtras = (promise: DeliveryPromise | null, gift: Gift | null) => ({
  ...(promise?.reason === "FAR" ? { apology: FAR_APOLOGY } : {}),
  ...(gift ? { gift: giftView(gift.reasons) } : {}),
});

// The reply for an order an Idempotency-Key already created.
async function replayOf(store: Firestore, orderId: string): Promise<PlaceOrderResult> {
  const snap = await store.collection("orders").doc(orderId).get();
  if (!snap.exists) return { ok: false, status: 409, code: "DUPLICATE", error: "This order was already created." };
  return { ok: true, body: existingOrderReply(orderId, snap.data() ?? {}, { replayed: true }) };
}

// The redeem preview at checkout: the bag is priced here from the catalogue (variants included), the balance is read from
// the wallet, and the maximum coins follow the cap in growth-config. Nothing is written.
export async function previewCoins(
  store: Firestore,
  uid: string,
  lines: CartLine[],
): Promise<{ ok: true; itemTotal: number; balance: number; maxRedeemable: number } | { ok: false; status: number; error: string }> {
  const now = Date.now();
  const [rules, snaps] = await Promise.all([discountRules(store, now), store.getAll(...[...new Set(lines.map((l) => l.productId))].map((id) => store.collection("products").doc(id)))]);
  const priced: { productId: string; quantity: number; unitPrice: number; totalPrice: number; listPrice?: number }[] = [];
  for (const line of lines) {
    const snap = snaps.find((s) => s.id === line.productId);
    const built = orderItemFor(snap?.data() as ProductDoc | undefined, line, { rules, now });
    if (!built.ok) return { ok: false, status: built.status, error: built.error };
    const it = built.item;
    priced.push({ productId: String(it.productId), quantity: Number(it.quantity), unitPrice: Number(it.unitPrice), totalPrice: Number(it.totalPrice), ...(it.listPrice ? { listPrice: Number(it.listPrice) } : {}) });
  }
  // Flash sale prices count, as they do when the order is placed: coins are capped on what the items really cost.
  const itemTotal = (await applyFlashSales(store, priced, uid, now)).reduce((sum, l) => sum + l.totalPrice, 0);
  const repo = firestoreRepo(store);
  const wallet = await repo.get(repo.ref(`wallets/${uid}`));
  const raw = Number(wallet.data()?.balance ?? 0);
  const balance = Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 0;
  return { ok: true, itemTotal, balance, maxRedeemable: maxRedeemable({ itemTotal, balance }) };
}
