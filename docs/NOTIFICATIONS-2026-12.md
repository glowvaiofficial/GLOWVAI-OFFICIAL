# In-app notifications (December 2026)

A notification centre inside the app and the website shop. No OS push permission is involved. Both clients read the same
server list, so wording, types and links are identical.

## Order events (automatic)

One helper, `lib/shop/orderEvents.ts` (`notifyOrderEvent`, `notifyOrderEventById`, `syncOrderNotifications`), with the event
to type table in `lib/shop/orderEventRules.ts`. Each (customer, type, order) is written once (a claim in
`users/{uid}/notifyClaims`). Wording is a fixed table in `lib/shop/notifications/templates.ts`; no amounts or times are invented.

| Event | Type | Title | Hooked at |
|---|---|---|---|
| Order placed | `order_placed` | Order placed | COD in `orderCore`; online in `payments/razorpay/verify` |
| Store accepted | `store_accepted` | Order accepted | `api/vendor/orders/[id]/accept` |
| Packed / ready | `order_packed` | Order packed | vendor `packed` and `ready` |
| Out for delivery | `out_for_delivery` | Out for delivery | `lib/rider/deliveries.ts` `startDelivery` (after the pickup code) |
| Arrived | `tracking_arrived` | Your delivery partner has arrived | rider `markArrived`; stage 8 of live tracking uses the same claim |
| Delivered | `order_delivered` | Order delivered | rider `completeWithCode` |
| Rejected | `order_rejected` | Order not accepted | catch-up (admin or system sets VENDOR_REJECTED) |
| Cancelled | `order_cancelled` | Order cancelled | customer cancel route; catch-up for admin/system cancels |
| Refund started | `refund_initiated` | Refund started | `internal/refund` route, Razorpay `refund.created` webhook, catch-up |
| Refund completed | `refund_completed` | Refund completed | refund `PROCESSED`, Razorpay `refund.processed` webhook, catch-up |

Changes made in the admin console cannot call the shop directly, so the customer's order screens
(`GET /api/shop/orders/[id]` and `/refund`) run `syncOrderNotifications`: it derives the events the order's current state
calls for (only if it changed in the last 48 hours) and sends the missing ones once. The admin can also use the signed
`POST /api/shop/internal/notify` with any type above. Live tracking stages 2 and 5 no longer send their own copy (they
duplicated accepted and out for delivery); stages 6 to 8 are unchanged.

## Broadcasts (from the admin)

Admin: Notifications Centre, Broadcast tab (`broadcast.send`, super admin; password confirmation; 5 an hour per person;
audited). Types: New items, Promotion, New brand, Sponsor, New offer, New coupon. Title up to 60, text up to 140, optional
https image, deep link (product, category, brand, offer, coupon code, in-app path), audience all customers, sent now. The
Offers and Flash sales forms have an "Announce in the app" checkbox. There is no admin form for creating brands or products,
so announce those from the Broadcast tab.

Storage: ONE document per broadcast, `broadcasts/{id}` (`type`, `title`, `body`, `imageUrl`, `link`, `audience`, `createdAt`,
`status` active or withdrawn). Nothing is written per customer.

## Per-customer view

`GET /api/shop/notifications?category=&cursor=` returns personal notifications plus visible broadcasts, newest first.
A broadcast is visible if it is active, newer than the account (`users/{uid}.createdAt`, else 7 days), not dismissed, and
the customer has not switched Offers off. Broadcasts join the first page only (at most 30). Read and dismissed marks live in
one document, `users/{uid}/notifState/broadcasts` (`readAllAt`, `read`, `dismissed`, each capped at 300). The broadcast list is
cached in server memory for 60 seconds, so reads cost one query a minute per server plus two small reads per customer call.
Item ids: personal ids as stored, broadcast ids `bc_<id>`.

Item: `id, type, category (orders|offers|new|account), title, body, imageUrl, link {kind,value}, createdAt, readAt`.

Routes (phone-verified customer, rate limited, own data only): `GET /api/shop/notifications`,
`GET /api/shop/notifications/unread-count`, `POST .../read {ids|all}`, `POST .../dismiss {ids}`.

## Deep links

`link.kind`: `order` (the client opens success, cancelled, rejected or refund from the type, else the order), `tracking`,
`product`, `category`, `brand`, `offer`, `coupon`, `path` (one leading `/`, no scheme, `//` or `..`, and only screens the client
has). Web mapping: `glowvai-app/core/notifications/inboxRules.ts`; app mapping: `linkToRoute` in the app repo.

## Clients

Chips (All, Orders, Offers and coupons, New and brands, Account), unread dot and bell count, mark read on open, mark all
read, dismiss, day groups, relative times, empty and error states. Refetch on open, on foreground, and a light unread-count
check every 60 seconds while the centre is open (the global badge refresh now uses the light endpoint too).

## Tests

`npm run test:notifications` (merge, read state, links, order events, idempotency, web rules). Admin: `src/data/broadcast.test.ts`.
