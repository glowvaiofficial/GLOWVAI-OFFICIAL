// Fixed, reviewed copy for every customer notification. Pure: no server imports, so the tests can load it.
//
// Rules for this table:
// - Copy is written here and nowhere else. Staff and other teams send an event type, never text.
// - No placeholders: titles and bodies are constants, so no name, phone, address, amount or internal code can enter.
// - The related id (an order or review id) travels as a separate field, never inside the text.

export const NOTIFICATION_TYPES = [
  "order_placed",
  "store_accepted",
  "order_packed",
  "out_for_delivery",
  "order_delivered",
  "order_cancelled",
  "payment_failed",
  "refund_processed",
  "return_update",
  "review_approved",
  "question_answered",
  "referral_reward",
  "coins_credited",
  "subscription_processed",
  "tracking_confirmed",
  "tracking_on_the_way",
  "tracking_almost_there",
  "tracking_arriving",
  "tracking_arrived",
  "rider_on_the_way",
  "tracking_delayed",
  "order_rejected",
  "refund_initiated",
  "refund_completed",
  "delivery_failed",
  "chat_message",
  "no_store_available",
  "support_reply",
  "refund_program_joined",
  "refund_program_before_scan",
  "refund_program_daily",
  "refund_program_last_call",
  "refund_program_missed",
  "refund_program_last_chance",
  "refund_program_seat_open",
  "refund_program_cancelled",
  "refund_program_reaction",
  "refund_program_finish",
  "refund_program_claim",
  "refund_program_media_deleted",
  "promise_30",
  "promise_60",
  "promise_later",
  "promise_morning",
  "reorder_reminder",
] as const;

export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

// The preference a push is checked against. "offers" needs explicit marketing consent as well (see policy.ts).
export type NotificationCategory = "orders" | "reviews" | "offers";

// What the related id points at, so the app knows where a tap goes.
export type RelatedType = "order" | "review" | "question" | "account" | "subscription" | "support" | "refund_program" | "scan";

export interface NotificationTemplate {
  category: NotificationCategory;
  relatedType: RelatedType;
  title: string;
  body: string;
}

export const TEMPLATES: Readonly<Record<NotificationType, NotificationTemplate>> = {
  order_placed: { category: "orders", relatedType: "order", title: "Order placed", body: "Thanks for your order. We will let you know as it moves along." },
  store_accepted: { category: "orders", relatedType: "order", title: "Order accepted", body: "Your order has been accepted and is being prepared." },
  order_packed: { category: "orders", relatedType: "order", title: "Order packed", body: "Your order is packed and will be dispatched soon." },
  out_for_delivery: { category: "orders", relatedType: "order", title: "Out for delivery", body: "Your order is on its way." },
  order_delivered: { category: "orders", relatedType: "order", title: "Order delivered", body: "Your order has been delivered. Enjoy your products." },
  order_cancelled: { category: "orders", relatedType: "order", title: "Order cancelled", body: "Your order has been cancelled. Open it to see the details." },
  payment_failed: { category: "orders", relatedType: "order", title: "Payment failed", body: "We could not complete the payment for your order. You can try again from the order." },
  refund_processed: { category: "orders", relatedType: "order", title: "Refund processed", body: "Your refund has been processed. It can take a few days to reach your account." },
  return_update: { category: "orders", relatedType: "order", title: "Return update", body: "There is an update on your return request." },
  review_approved: { category: "reviews", relatedType: "review", title: "Review published", body: "Thanks for your review. It is now live on the product page." },
  question_answered: { category: "reviews", relatedType: "question", title: "Question answered", body: "Your question about a product has been answered." },
  referral_reward: { category: "offers", relatedType: "account", title: "Referral reward", body: "You have earned a referral reward. Check your rewards in your account." },
  coins_credited: { category: "offers", relatedType: "account", title: "Coins added", body: "Coins have been added to your account." },
  subscription_processed: { category: "orders", relatedType: "subscription", title: "Subscription update", body: "Your subscription has been processed." },
  tracking_confirmed: { category: "orders", relatedType: "order", title: "Order confirmed", body: "Your products are reserved at our dark store." },
  tracking_on_the_way: { category: "orders", relatedType: "order", title: "On the way", body: "Your order has been picked up and is heading to you." },
  tracking_almost_there: { category: "orders", relatedType: "order", title: "Almost there", body: "Your delivery partner is nearly on the way to you." },
  tracking_arriving: { category: "orders", relatedType: "order", title: "Arriving in 2 mins", body: "Keep your phone handy, your delivery partner is nearby." },
  tracking_arrived: { category: "orders", relatedType: "order", title: "Your rider has arrived", body: "Please come outside. Open your order to see the delivery code." },
  rider_on_the_way: { category: "orders", relatedType: "order", title: "Your rider is on the way", body: "Your rider is on the way" },
  order_rejected: { category: "orders", relatedType: "order", title: "Order not accepted", body: "We could not take your order. Open it to see what happens next." },
  refund_initiated: { category: "orders", relatedType: "order", title: "Refund started", body: "Your refund has been started. Open your order to follow it." },
  refund_completed: { category: "orders", relatedType: "order", title: "Refund completed", body: "Your refund is complete. Your bank can take a few days to show it." },
  delivery_failed: { category: "orders", relatedType: "order", title: "Delivery attempt failed", body: "We could not deliver your order this time. Open your order to see the reason and what happens next." },
  chat_message: { category: "orders", relatedType: "order", title: "New message", body: "Your delivery partner sent you a message. Open your order to read it." },
  promise_30: { category: "orders", relatedType: "order", title: "New delivery time", body: "Sorry for the wait. Your order should now arrive in about 30 minutes." },
  promise_60: { category: "orders", relatedType: "order", title: "New delivery time", body: "Sorry for the wait. Your order should now arrive in about 1 hour." },
  promise_later: { category: "orders", relatedType: "order", title: "New delivery time", body: "Sorry, your order needs a little longer. Open it to see the new time." },
  promise_morning: { category: "orders", relatedType: "order", title: "Delivery in the morning", body: "Sorry, we could not reach you today. Your order will arrive in the morning after 9 AM." },
  no_store_available: { category: "orders", relatedType: "order", title: "Order not accepted", body: "We could not take your order right now, so it was cancelled. You are not charged: if you already paid, the full amount goes back to the way you paid." },
  // relatedId: the help request, then "_" and the number of its message, so each reply is told once.
  support_reply: { category: "orders", relatedType: "support", title: "GlowVai replied", body: "Our team answered your message. Open Help to read it." },
  // Glowvai Bharosa (relatedId: the order it belongs to). Sent only to customers who joined it.
  refund_program_joined: { category: "orders", relatedType: "refund_program", title: "Glowvai Bharosa added", body: "Your order has Glowvai Bharosa. It starts with a face scan when your order arrives." },
  refund_program_before_scan: { category: "orders", relatedType: "refund_program", title: "Take your before scan", body: "Your product is here. Take a face scan first, then start using it." },
  refund_program_daily: { category: "orders", relatedType: "refund_program", title: "Time for today's photo", body: "Take today's photo in the app, so the day counts." },
  refund_program_last_call: { category: "orders", relatedType: "refund_program", title: "Today's photo is still missing", body: "Take it before midnight so the day counts." },
  refund_program_missed: { category: "orders", relatedType: "refund_program", title: "A day was missed", body: "Your refund is now smaller. Open Glowvai Bharosa to see the amount and the days left." },
  refund_program_last_chance: { category: "orders", relatedType: "refund_program", title: "One more missed day cancels it", body: "Take today's photo to keep your Glowvai Bharosa." },
  refund_program_cancelled: { category: "orders", relatedType: "refund_program", title: "Glowvai Bharosa cancelled", body: "Too many days were missed, so it is closed. Your photos will be deleted soon." },
  refund_program_reaction: { category: "orders", relatedType: "refund_program", title: "Stop using the product now", body: "Wash it off with water and do not use it again. Then ask for your refund. See a doctor if it gets worse." },
  refund_program_finish: { category: "orders", relatedType: "refund_program", title: "Your days are complete", body: "If the product did not suit you, you can ask for your refund now." },
  refund_program_claim: { category: "orders", relatedType: "refund_program", title: "Update on your refund request", body: "There is an update on your Glowvai Bharosa refund. Open it to read more." },
  refund_program_media_deleted: { category: "orders", relatedType: "refund_program", title: "Your photos are deleted", body: "The photos of your Glowvai Bharosa have been deleted." },
  refund_program_seat_open: { category: "orders", relatedType: "refund_program", title: "A Bharosa seat is open", body: "You asked us to tell you. Add Glowvai Bharosa at checkout with your next order." },
  reorder_reminder: { category: "offers", relatedType: "scan", title: "Running low?", body: "Your skincare may be running low. Take a new scan and reorder." },
  tracking_delayed: { category: "orders", relatedType: "order", title: "Running a little late", body: "Your delivery is running a little late. Open your order for the new arrival time." },
};

export interface RenderedNotification {
  type: NotificationType;
  category: NotificationCategory;
  relatedType: RelatedType;
  title: string;
  body: string;
}

export const isNotificationType = (value: unknown): value is NotificationType =>
  typeof value === "string" && Object.prototype.hasOwnProperty.call(TEMPLATES, value);

// Returns the fixed copy for an event type, or null for a type not in the table.
export function renderNotification(type: unknown): RenderedNotification | null {
  if (!isNotificationType(type)) return null;
  const t = TEMPLATES[type];
  return { type, category: t.category, relatedType: t.relatedType, title: t.title, body: t.body };
}

// Related ids are the document ids we create or receive (order ids, review ids). Anything else is refused.
export const RELATED_ID_PATTERN = /^[A-Za-z0-9_-]{1,140}$/;
export const isRelatedId = (value: unknown): value is string => typeof value === "string" && RELATED_ID_PATTERN.test(value);
