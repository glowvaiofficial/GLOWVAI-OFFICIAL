// Profit maths for the admin's Profit Calculator. Pure. The shop server uses it to keep each order's breakdown at order
// time (orderProfit/{orderId}); the admin console keeps the same file for its previews. ADMIN DATA ONLY: nothing in here may
// be sent to the customer, store or rider app.
//
// Whole rupees: every line is rounded before it is added, so the lines on the screen always add up to the result.
export interface ProfitSettings {
  /** What the store is paid, as % of MRP. A product's own % wins over the store's, which wins over the default. */
  vendorPercent: number;
  vendorOverrides: Record<string, number>;
  productOverrides: Record<string, number>;
  /** Rupees per order. */
  deliveryCost: number;
  packingCost: number;
  giftCost: number;
  /** The delivery fee the simulator assumes. A real order uses the fee it was really charged. */
  deliveryFee: number;
  /** % of the amount paid online. */
  gatewayPercent: number;
  extras: { name: string; amount: number }[];
}

export const DEFAULT_PROFIT_SETTINGS: ProfitSettings = {
  vendorPercent: 75, vendorOverrides: {}, productOverrides: {}, deliveryCost: 50, packingCost: 10, giftCost: 0, deliveryFee: 0, gatewayPercent: 0, extras: [],
};

const within = (v: unknown, min: number, max: number, fallback: number): number => (typeof v === "number" && Number.isFinite(v) && v >= min && v <= max ? v : fallback);

function percentMap(v: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!v || typeof v !== "object" || Array.isArray(v)) return out;
  for (const [k, p] of Object.entries(v as Record<string, unknown>).slice(0, 2000)) if (typeof p === "number" && p >= 0 && p <= 100) out[k] = p;
  return out;
}

/** The stored settings, with the default in place of anything missing or out of range. */
export function readProfitSettings(raw: unknown): ProfitSettings {
  const d = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const s = DEFAULT_PROFIT_SETTINGS;
  const extras = (Array.isArray(d.extras) ? d.extras : [])
    .map((e) => (e && typeof e === "object" ? (e as { name?: unknown; amount?: unknown }) : {}))
    .filter((e): e is { name: string; amount: number } => typeof e.name === "string" && e.name.trim() !== "" && typeof e.amount === "number" && e.amount >= 0 && e.amount <= 10000)
    .slice(0, 20)
    .map((e) => ({ name: e.name.trim().slice(0, 40), amount: Math.round(e.amount) }));
  return {
    vendorPercent: within(d.vendorPercent, 0, 100, s.vendorPercent),
    vendorOverrides: percentMap(d.vendorOverrides),
    productOverrides: percentMap(d.productOverrides),
    deliveryCost: Math.round(within(d.deliveryCost, 0, 10000, s.deliveryCost)),
    packingCost: Math.round(within(d.packingCost, 0, 10000, s.packingCost)),
    giftCost: Math.round(within(d.giftCost, 0, 10000, s.giftCost)),
    deliveryFee: Math.round(within(d.deliveryFee, 0, 10000, s.deliveryFee)),
    gatewayPercent: within(d.gatewayPercent, 0, 20, s.gatewayPercent),
    extras,
  };
}

export interface ProfitLine {
  productId: string;
  quantity: number;
  /** One unit. */
  mrp: number;
  /** What the customer pays for the whole line, after the product discount and before the coupon. */
  paid: number;
}

export interface ProfitInput {
  lines: ProfitLine[];
  coupon: number;
  /** Coins the customer spent: money GlowVai does not receive. */
  coins?: number;
  /** Delivery, packaging and handling fees the customer pays. */
  fees: number;
  /** False for cash on delivery: no gateway fee. */
  online: boolean;
  vendorId?: string | null;
}

export interface ProfitResult {
  mrp: number;
  productDiscount: number;
  coupon: number;
  coins: number;
  fees: number;
  customerPays: number;
  vendor: number;
  delivery: number;
  packing: number;
  gift: number;
  gateway: number;
  extras: number;
  costs: number;
  profit: number;
  /** Profit as % of what the customer paid, one decimal. Null when nothing was paid. */
  marginPercent: number | null;
}

export function vendorPercentFor(s: ProfitSettings, productId: string, vendorId?: string | null): number {
  if (Object.hasOwn(s.productOverrides, productId)) return s.productOverrides[productId];
  if (vendorId && Object.hasOwn(s.vendorOverrides, vendorId)) return s.vendorOverrides[vendorId];
  return s.vendorPercent;
}

/** One order. Delivery, packing, gift and the extra costs are per order, however many items it has. */
export function computeProfit(input: ProfitInput, s: ProfitSettings): ProfitResult {
  let mrp = 0;
  let paid = 0;
  let vendor = 0;
  for (const l of input.lines) {
    const lineMrp = Math.round(l.mrp * l.quantity);
    mrp += lineMrp;
    paid += Math.round(l.paid);
    vendor += Math.round((lineMrp * vendorPercentFor(s, l.productId, input.vendorId)) / 100);
  }
  const coupon = Math.min(paid, Math.max(0, Math.round(input.coupon)));
  const coins = Math.max(0, Math.round(input.coins ?? 0));
  const fees = Math.round(input.fees);
  const customerPays = paid - coupon - coins + fees;
  const gateway = input.online ? Math.round((customerPays * s.gatewayPercent) / 100) : 0;
  const extras = s.extras.reduce((n, e) => n + e.amount, 0);
  const costs = vendor + s.deliveryCost + s.packingCost + s.giftCost + gateway + extras;
  const profit = customerPays - costs;
  return {
    mrp, productDiscount: mrp - paid, coupon, coins, fees, customerPays, vendor,
    delivery: s.deliveryCost, packing: s.packingCost, gift: s.giftCost, gateway, extras, costs, profit,
    marginPercent: customerPays > 0 ? Math.round((profit / customerPays) * 1000) / 10 : null,
  };
}
