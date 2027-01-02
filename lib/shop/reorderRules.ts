// When a product a customer got is about to run out. The days a product lasts are set by the admin (products.lastsDays). Pure.
export const MAX_LASTS_DAYS = 365;
/** The same product more than once in a bag lasts that much longer, up to this many. */
export const MAX_QUANTITY = 3;
/** Told this many days before it runs out. */
const DAYS_BEFORE = 4;

export const lastsDaysOf = (v: unknown): number | null => (typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= MAX_LASTS_DAYS ? v : null);

/** Days after the delivery when the customer is reminded: 4 days before the end, never on the day itself. */
export const remindOnDay = (lastsDays: number, quantity: number): number => Math.max(1, lastsDays * Math.min(MAX_QUANTITY, Math.max(1, Math.floor(quantity) || 1)) - DAYS_BEFORE);

/** Every distinct number of days to look back today, for the products that have the setting. */
export const daysToLookBack = (lasts: Iterable<number>): number[] => [...new Set([...lasts].flatMap((d) => Array.from({ length: MAX_QUANTITY }, (_, i) => remindOnDay(d, i + 1))))].sort((a, b) => a - b);

export interface Line { productId: string; quantity: number }
/** The first product of an order that is due `day` days after its delivery. One message an order, however many products are due. */
export function dueLine(items: readonly Line[], lasts: ReadonlyMap<string, number>, day: number): Line | null {
  return items.find((i) => lasts.has(i.productId) && remindOnDay(lasts.get(i.productId)!, i.quantity) === day) ?? null;
}
