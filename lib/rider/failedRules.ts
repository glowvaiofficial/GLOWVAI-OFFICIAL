// Failed delivery, staff resolution. Pure rules (no server imports) used by lib/rider/resolve.ts inside its transaction and
// by the unit tests. The flow:
//   OUT_FOR_DELIVERY --(rider records the failure)--> DELIVERY_FAILED (open exception, customer and vendor see it)
//   DELIVERY_FAILED --REATTEMPT------> OUT_FOR_DELIVERY (same partner, or another active partner)
//   DELIVERY_FAILED --RETURN_TO_STORE-> RETURNED_TO_STORE (stock goes back; COD: nothing to collect; online: refund requested)
//   DELIVERY_FAILED --CANCEL---------> CANCELLED (same stock and refund rules)
import { cleanNote, DELIVERY_FAILED, OUT, RETURNED_TO_STORE, type Doc } from "./rules";

export const RESOLVE_ACTIONS = ["REATTEMPT", "RETURN_TO_STORE", "CANCEL"] as const;
export type ResolveAction = (typeof RESOLVE_ACTIONS)[number];

export const FAILURE_LABEL: Record<string, string> = {
  CUSTOMER_UNREACHABLE: "customer could not be reached",
  ADDRESS_WRONG: "address could not be found",
  REFUSED: "customer refused the order",
  OTHER: "other reason",
};

export interface ResolveInput {
  action: unknown;
  reason: unknown;
  partner?: { id: string; name: string; active: boolean } | null;
}
export type ResolvePlan =
  | { ok: false; code: string; status: number; message: string }
  | {
      ok: true;
      action: ResolveAction;
      reason: string;
      toStatus: string;
      releaseStock: boolean;
      refundNeeded: boolean;
      newPartner: { id: string; name: string } | null;
      event: string;
    };

const str = (v: unknown) => (typeof v === "string" ? v : "");
const fail = (code: string, status: number, message: string): ResolvePlan => ({ ok: false, code, status, message });

/** Paid through the gateway, so a refund is owed. An order paid wholly with GlowVai Money (nothing charged) is not. */
export const isOnlinePaid = (order: Doc): boolean => {
  const p = (order.payment ?? {}) as Doc;
  if (((order.pricing ?? {}) as Doc).grandTotal === 0) return false;
  return str(p.method).toUpperCase() !== "COD" && ["PAID", "COMPLETED"].includes(str(p.status).toUpperCase());
};

export function planResolve(order: Doc | null, input: ResolveInput): ResolvePlan {
  if (!order) return fail("NOT_FOUND", 404, "That order could not be found.");
  if (!(RESOLVE_ACTIONS as readonly string[]).includes(str(input.action))) return fail("INVALID_INPUT", 400, "Choose re-attempt, return to store or cancel.");
  const action = input.action as ResolveAction;
  const reason = cleanNote(input.reason);
  if (reason.length < 3) return fail("REASON_REQUIRED", 400, "A reason of at least 3 characters is required.");
  if (str(order.status) !== DELIVERY_FAILED) return fail("INVALID_STATE", 409, "Only an order with a failed delivery can be resolved this way.");
  if (action === "REATTEMPT") {
    const current = str(order.deliveryPartnerId);
    const target = input.partner ?? (current ? { id: current, name: str(order.deliveryPartnerName), active: true } : null);
    if (!target) return fail("NO_PARTNER", 409, "Choose a delivery partner for the new attempt.");
    if (!target.active) return fail("PARTNER_INACTIVE", 409, "That delivery partner is not active.");
    const changed = target.id !== current;
    if (changed && (order.cashCollectedAt || order.codSplit)) return fail("CASH_HELD", 409, "The first partner already collected cash for this order. Re-attempt with the same partner.");
    return {
      ok: true, action, reason, toStatus: OUT, releaseStock: false, refundNeeded: false,
      newPartner: changed ? { id: target.id, name: target.name } : null,
      event: `Delivery will be attempted again${changed ? " with another partner" : ""}: ${reason}`,
    };
  }
  const returned = action === "RETURN_TO_STORE";
  return {
    ok: true, action, reason,
    toStatus: returned ? RETURNED_TO_STORE : "CANCELLED",
    releaseStock: true,
    refundNeeded: isOnlinePaid(order),
    newPartner: null,
    event: returned ? `Order returned to the store, it will not be delivered: ${reason}` : `Order cancelled after a failed delivery: ${reason}`,
  };
}

/** Rider side: only an order that is out for delivery can be marked failed (planException rules apply first). */
export const failureEventText = (reason: string) => `Delivery attempt failed (${FAILURE_LABEL[reason] ?? "other reason"}), waiting for the GlowVai team`;
