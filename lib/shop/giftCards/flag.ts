// Buying gift cards with money is switched off unless GIFT_CARD_PURCHASE_ENABLED is exactly "true".
// Redeeming an existing code and verifying a payment already made are not affected.
export function giftPurchaseEnabled(): boolean {
  return process.env.GIFT_CARD_PURCHASE_ENABLED === "true";
}
