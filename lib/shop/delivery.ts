// The one delivery promise the shop makes when no delivery area gives its own time. The app's Home reads it from
// GET /api/shop/config. Set to 30 minutes by the owner on 27 Dec 2026. Times that come from the delivery-area data stay
// as they are.
export const DELIVERY_ETA_MINUTES = 30;
