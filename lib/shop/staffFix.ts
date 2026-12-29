// What staff may change on a live order from the admin console: take it back from a store that does not answer, and correct
// where it is delivered. Pure rules; the signed routes under app/api/shop/internal do the reads and writes.
type Doc = Record<string, unknown>;

/** Before the rider has the parcel. After that the delivery has to end first. */
export const TAKE_BACK_FROM = ["VENDOR_ACCEPTED", "PACKED", "READY_FOR_PICKUP"];
export const ADDRESS_OPEN = ["PLACED", "VENDOR_ACCEPTED", "PACKED", "READY_FOR_PICKUP", "OUT_FOR_DELIVERY", "DELIVERY_FAILED"];

export function takeBackRefusal(order: Doc | null, staffCancelled: boolean): string | null {
  if (!order) return "That order could not be found.";
  if (staffCancelled || order.status === "CANCELLED") return "This order is cancelled.";
  if (order.status === "PLACED") return "No store has this order yet. Use Retry matching or Re-offer.";
  if (!TAKE_BACK_FROM.includes(String(order.status)) || typeof order.vendorUid !== "string" || !order.vendorUid) {
    return "The rider already has this parcel, or the order has ended. It cannot be taken back from the store.";
  }
  return null;
}

export interface AddressFix {
  streetAddress?: string;
  landmark?: string;
  recipientName?: string;
  phoneNumber?: string;
  clearPin: boolean;
}

const clean = (v: unknown): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");

export function parseAddressFix(body: Doc): { ok: true; value: AddressFix } | { ok: false; error: string } {
  const value: AddressFix = { clearPin: body.clearPin === true };
  const street = clean(body.streetAddress);
  const landmark = clean(body.landmark);
  const name = clean(body.recipientName);
  const phone = clean(body.phoneNumber).replace(/[\s-]/g, "").replace(/^\+91/, "");
  if ([street, landmark, name].some((t) => /[<>]/.test(t))) return { ok: false, error: "Do not use < or >." };
  if (street) {
    if (street.length < 8 || street.length > 300) return { ok: false, error: "Write the full address (8 to 300 characters)." };
    value.streetAddress = street;
  }
  if (landmark) {
    if (landmark.length > 120) return { ok: false, error: "The landmark is too long (120 characters at most)." };
    value.landmark = landmark;
  }
  if (name) {
    if (name.length < 2 || name.length > 80) return { ok: false, error: "Write the name (2 to 80 characters)." };
    value.recipientName = name;
  }
  if (phone) {
    if (!/^[6-9]\d{9}$/.test(phone)) return { ok: false, error: "Write a 10-digit Indian mobile number." };
    value.phoneNumber = phone;
  }
  if (!street && !landmark && !name && !phone && !value.clearPin) return { ok: false, error: "Nothing to change. Fill in at least one box." };
  return { ok: true, value };
}

/** The pincode in the new address must be the order's own: another pincode needs another store and another fee. */
export function addressRefusal(order: Doc | null, staffCancelled: boolean, fix: AddressFix): string | null {
  if (!order) return "That order could not be found.";
  if (staffCancelled || !ADDRESS_OPEN.includes(String(order.status))) return "This order has ended, so its address cannot be changed.";
  const pincode = clean(((order.shippingAddress ?? {}) as Doc).pincode);
  const typed = fix.streetAddress?.match(/\b[1-9]\d{5}\b/g) ?? [];
  if (typed.some((p) => p !== pincode)) return "That address has another pincode. Cancel this order and ask the customer to order again to the new address.";
  return null;
}

/** The changed parts by name only: the address and phone themselves are never written to a history or a log. */
export function changedParts(fix: AddressFix): string[] {
  return [fix.streetAddress && "address", fix.landmark && "landmark", fix.recipientName && "name", fix.phoneNumber && "phone", fix.clearPin && "map pin"].filter((v): v is string => typeof v === "string");
}
