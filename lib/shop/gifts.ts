// The free gift. Nothing is counted or stored apart from the orders themselves: what is owed is worked out from the customer's
// orders, so a cancelled order gives its gift back by itself. A gift never has a price or a name, and is not a discount.
type Doc = Record<string, unknown>;

export type GiftReason = "SECOND_ORDER" | "FAR_ORDER";
export interface Gift { reasons: GiftReason[] }

// An unpaid order does not hold a gift: it is closed when the customer orders something else.
const DEAD = ["CANCELLED", "VENDOR_REJECTED", "RETURNED_TO_STORE", "PAYMENT_PENDING"];

export const isLiveOrder = (order: Doc, overlay?: Doc | null): boolean =>
  !DEAD.includes(String(order.status ?? "").toUpperCase()) && String(overlay?.fulfilment ?? "").toUpperCase() !== "CANCELLED";

export const giftReasons = (order: Doc): GiftReason[] => {
  const r = (order.gift as Doc | undefined)?.reasons;
  return Array.isArray(r) ? r.filter((x): x is GiftReason => x === "SECOND_ORDER" || x === "FAR_ORDER") : [];
};

/** The gift the customer's next order gets. `orders` are their live orders (isLiveOrder). Null when none is due. */
export function giftDue(orders: Doc[], rules: { secondOrderGift: boolean; giftsStack: boolean }): Gift | null {
  const given = (reason: GiftReason) => orders.filter((o) => giftReasons(o).includes(reason)).length;
  const delivered = orders.filter((o) => String(o.status ?? "").toUpperCase() === "DELIVERED").length;
  const due: GiftReason[] = [];
  // Second first: the apology's gift stays owed by itself, this one would be lost after the second order.
  if (rules.secondOrderGift && orders.length >= 1 && delivered <= 1 && given("SECOND_ORDER") === 0) due.push("SECOND_ORDER");
  if (orders.filter((o) => o.farApology === true).length > given("FAR_ORDER")) due.push("FAR_ORDER");
  if (due.length === 0) return null;
  return { reasons: rules.giftsStack ? due : due.slice(0, 1) };
}

/** What the cart and the order page are told. */
export const giftView = (reasons: GiftReason[]) => ({ title: "Free gift", price: 0, reasons });
