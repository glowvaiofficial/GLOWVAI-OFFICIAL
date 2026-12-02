// The payment status the customer sees on an order. The shop order holds the payment's own status (PENDING, PAID...). When
// staff complete a cash refund in the admin console, the refund is recorded only in the admin overlay (admin_orders:
// payment REFUNDED or PARTIALLY_REFUNDED), so the customer would keep seeing PAID. Only these two refund states are taken
// from the overlay; the overlay never changes any other payment state. Pure: no server imports.

const OVERLAY_REFUND_STATES = ["REFUNDED", "PARTIALLY_REFUNDED"] as const;

export function customerPaymentStatus(orderPaymentStatus: unknown, overlay: Record<string, unknown> | null | undefined): string {
  const own = typeof orderPaymentStatus === "string" && orderPaymentStatus ? orderPaymentStatus : "PENDING";
  const fromOverlay = typeof overlay?.payment === "string" ? overlay.payment.toUpperCase() : "";
  return (OVERLAY_REFUND_STATES as readonly string[]).includes(fromOverlay) ? fromOverlay : own;
}
