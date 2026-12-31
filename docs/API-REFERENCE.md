# GlowVai shop API reference

Generated from the route table in `docs/BACKEND-RULES.md` (the source of truth: change a route there first, then regenerate this file).
It lists 170 routes grouped by area, with method, who may call, and the rate limit. Validation and known gaps stay in BACKEND-RULES.md.

Limit notes: `(mem)` is an in-memory per-instance limit, `(S)` is a shared Firestore-backed limit. Routes under `/api/shop`, `/api/vendor`, `/api/rider`, `/api/auth` and `/api/admin` are served by the shop deployment. The skin-scan server (Render) is documented in BACKEND-RULES.md only.

## Versioning policy

- **Additive changes only** on an existing path: new optional request fields, new response fields and new optional query parameters. Clients must ignore response fields they do not know.
- **Breaking changes get a new path prefix** (for example `/api/v2/shop/...`). The old path keeps working until the apps that call it are retired.
- A change is breaking if it removes or renames a field, changes a type or meaning, makes an optional input required, tightens validation that live apps could trip, or changes the auth rule.
- Today the mobile apps send **no version header**, so the path is the only version signal. Do not rely on a header until the apps send one.
- Every new or changed route needs its row in BACKEND-RULES.md and a rate limiter (`npm run test:rules` enforces this).

### `/api/v1` alias

`/api/v1/<anything>` is an alias of `/api/<anything>`: `next.config.js` rewrites it to the same handler (a rewrite, not a redirect, so method, headers and body are unchanged). Existing `/api/...` URLs are untouched and stay the canonical ones; rate-limit keys are fixed per route and do not depend on the URL. The alias does not cover `/api/webhooks/*`, `/api/cron/*`, `/api/internal/*`, `/api/shop/internal/*` or `/api/shop/payments/razorpay/webhook`: those keep their one current URL.

v1 is therefore the current API under another name. Anything listed above as breaking (removing or renaming a field, changing a type or meaning, requiring a new input, stricter validation, a different auth rule) needs a new handler under `/api/v2/...` (a real path prefix with its own route files); v1 and the plain `/api` keep the old behaviour.

## Public site and forms

| Route | Methods | Auth | Rate limit |
|---|---|---|---|
| `/api/contact` | POST | none | Retired: answers 410 first. Old in-memory IP 5/min sits behind it |
| `/api/data-request` | POST | none | Retired (410). Old in-memory IP 5/min |
| `/api/feedback` | POST | none | Retired (410). Old in-memory IP 10/min |
| `/api/lead` | POST, PATCH | POST none; PATCH admin cookie | Retired (410). Old in-memory IP limits |
| `/api/lead/image` | POST | admin cookie (verifySession) | Retired (410). Old IP 5/min |
| `/api/newsletter` | GET, POST | GET signed confirm token; POST none | GET IP 20/min (mem). POST retired (410) |
| `/api/order-intent` | POST | none | Retired (410). Old IP 10/min |
| `/api/waitlist` | POST | none | Retired (410). Old IP 10/min |
| `/api/review` | POST | review token in the body (checked by the Apps Script) | IP 5/min (mem) |
| `/api/unsubscribe` | GET, POST | signed unsubscribe token | GET IP 30/min, POST IP 10/min (mem) |

## Webhooks and server-to-server

| Route | Methods | Auth | Rate limit |
|---|---|---|---|
| `/api/shop/payments/razorpay/webhook` | POST | Razorpay signature (x-razorpay-signature on the raw body) | IP 120/min (mem) |
| `/api/webhooks/resend` | POST | Svix signature (svix-id, svix-timestamp, svix-signature) | IP 300/min (mem), added 19 Nov |
| `/api/internal/order-status` | POST | HMAC-SHA256 with INTERNAL_WEBHOOK_SECRET plus a 5-minute timestamp | IP 60/min (mem), before the HMAC |
| `/api/shop/internal/growth/coins` | POST | HMAC with INTERNAL_API_SECRET plus 5-minute timestamp | IP 60/min (mem) |
| `/api/shop/internal/growth/referral-rewards` | POST | HMAC (INTERNAL_API_SECRET) | IP 60/min (mem) |
| `/api/shop/internal/notify` | POST | HMAC (INTERNAL_API_SECRET) | IP 60/min (mem) |
| `/api/shop/internal/refund` | POST | HMAC (INTERNAL_API_SECRET) | IP 30/min (mem) |
| `/api/shop/internal/privacy/erase` | POST | HMAC (INTERNAL_API_SECRET) | IP 30/min (mem) |
| `/api/shop/internal/wallet/recheck` | POST | HMAC (INTERNAL_API_SECRET) | IP 30/min (mem) |
| `/api/shop/internal/wallet/topups` | POST | HMAC (INTERNAL_API_SECRET) | IP 60/min (mem) |

## Cron

| Route | Methods | Auth | Rate limit |
|---|---|---|---|
| `/api/cron/rate-limits` | GET | CRON_SECRET bearer (16+ characters, constant-time compare) | none (secret only). Daily 03:00 UTC in vercel.json |
| `/api/cron/subscriptions` | GET | CRON_SECRET bearer | none (secret only). Daily 02:30 UTC in vercel.json |
| `/api/cron/weekly-digest` | GET, POST | CRON_SECRET bearer (constant-time) | none (secret only) |

## Auth and OTP

| Route | Methods | Auth | Rate limit |
|---|---|---|---|
| `/api/auth/otp/request` | POST | none (sends an SMS) | IP 10/hour and 30/day (S). Phone: 30 s cooldown, 5/hour, 10/day (S). Global OTP_DAILY_CAP, default 300/day (S) |
| `/api/auth/otp/verify` | POST | none (returns a Firebase custom token) | IP 30/hour (S). 5 wrong codes per challenge, then locked |
| `/api/shop/account/create` | POST | Firebase ID token from a phone provider (verifyIdToken) | IP 10/hour (S). uid 5/hour (S) |

## Customer shop

| Route | Methods | Auth | Rate limit |
|---|---|---|---|
| `/api/shop/home` | GET | none | IP 120/min (mem). CDN cache 60 s |
| `/api/shop/layout` | GET | none (staff preview token optional) | IP 120/min (mem). CDN cache 60 s |
| `/api/shop/theme` | GET | none (preview token optional) | IP 120/min (mem). CDN cache 60 s |
| `/api/shop/config` | GET | none | IP 120/min (mem) |
| `/api/shop/flash-sales` | GET | none | IP 120/min (mem). CDN cache 30 s |
| `/api/shop/ratings` | GET | none | IP 60/min (mem) |
| `/api/shop/products/[id]/reviews` | GET | none | IP 60/min (mem) |
| `/api/shop/products/[id]/questions` | GET, POST | GET none; POST customer (guest ok) | GET IP 60/min (mem). POST IP 20/min (S), user 60/min (mem), 3 questions/hour (S) |
| `/api/shop/offers/quote` | POST | none (customer token optional, adds per-customer caps) | IP 60/min (mem) |
| `/api/shop/serviceability` | GET | none (public) | IP 60/min (mem) |
| `/api/shop/slots` | GET | customer (guest ok) | IP 60/min, user 60/min (mem) |
| `/api/shop/affiliate/click` | POST | none (visitor id) | IP 60/min (mem) |
| `/api/shop/shared-tracking` | GET | signed share token (k) in the query | IP 30/min, token 60/min (mem) |
| `/api/shop/orders` | GET, POST | customer (guest ok) | GET IP 30/min, user 60/min (mem). POST IP 60/hour (S), replay 30/min (mem), burst 3 per 10 min (S), 10/day (S) |
| `/api/shop/orders/[id]` | GET | customer, owner only | IP 60/min, user 120/min (mem) |
| `/api/shop/orders/[id]/cancel` | POST | customer, owner only | IP 30/min, user 60/min (mem) |
| `/api/shop/orders/[id]/delivery-code` | GET | customer, owner only | IP 60/min, user 60/min (mem) |
| `/api/shop/orders/[id]/invoice` | GET | customer, owner only | IP 30/min, user 20/hour (mem) |
| `/api/shop/orders/[id]/preferences` | PATCH | customer, owner only | IP 60/min, user 30/hour (mem) |
| `/api/shop/orders/[id]/reorder` | GET | customer, owner only | IP 30/min, user 60/min (mem) |
| `/api/shop/orders/[id]/share` | POST, DELETE | customer, owner only | IP 20/min, user 10 (POST) or 20 (DELETE) per min, order 10/hour (mem) |
| `/api/shop/orders/[id]/tracking` | GET | customer, owner only | IP 120/min, user 60/min (mem) |
| `/api/shop/reorder-items` | GET | customer | IP 60/min (mem) |
| `/api/shop/payments/razorpay/verify` | POST | customer, owner only | IP 30/min, user 60/min (S, memory fallback) |
| `/api/shop/returns` | GET, POST | customer (guest ok) | GET IP 30/min, user 60/min (mem). POST IP 20/min (mem), user 5/day (S, changed 19 Nov) |
| `/api/shop/returns/[id]` | GET | customer, owner only | IP 60/min, user 120/min (mem) |
| `/api/shop/support` | GET, POST | customer (guest ok) | GET IP 30/min, user 60/min (mem). POST IP 30/min (S), user 5/hour (S) |
| `/api/shop/support/reply` | POST | customer, owner only | IP 30/min, user 60/min (mem) |
| `/api/shop/reviews` | GET, POST, PATCH | customer (guest ok) | GET IP 60/min, user 60/min (mem). POST and PATCH IP 30/min (S), 5 reviews/hour (S) |
| `/api/shop/profile` | GET, POST | customer | GET IP 60/min, user 60/min (mem). POST IP 20/min, user 20/hour (mem) |
| `/api/shop/profile/language` | POST | customer | IP 20/min, user 30/min and 30/hour (mem) |
| `/api/shop/profile/birthday` | POST | customer (phone account) | IP 20/min, user 10/min and 10/hour (mem). Set once |
| `/api/shop/addresses` | GET, POST, PATCH, DELETE | customer | GET IP 60/min, user 60/min. Writes IP 30/min, user 60/min and 60/hour (mem) |
| `/api/shop/places/reverse` | GET | customer (a guest session is enough) | IP 40/min, user 120/hour (shared with search) |
| `/api/shop/places/search` | GET | customer (a guest session is enough) | IP 40/min, user 120/hour (shared with reverse) |
| `/api/shop/wishlist` | GET, PUT, DELETE | customer | IP 60/min, user 60/min (GET, PUT) or 120/min (DELETE), writes 300/hour (mem) |
| `/api/shop/notifications` | GET | customer | IP 60/min, user 60/min (mem) |
| `/api/shop/notifications/read` | POST | customer | IP 60/min, user 60/min (mem) |
| `/api/shop/notifications/prefs` | GET, POST | customer | GET IP 60/min. POST IP 20/min, user 60/min and 20/hour (mem) |
| `/api/shop/notifications/token` | POST, DELETE | customer | IP 30/min, user 10/hour (mem) |
| `/api/shop/activity` | GET | customer | IP 60/min, user 60/min (mem) |
| `/api/shop/coins` | GET | customer | IP 60/min, user 60/min (mem) |
| `/api/shop/coins/redeem-preview` | POST | customer | IP 60/min, user 20/hour (mem) |
| `/api/shop/referral` | GET | customer | IP 60/min, user 60/min (mem) |
| `/api/shop/referral/apply` | POST | customer (guest ok) | IP 10/day (S, changed 19 Nov). User 10/day (S) |
| `/api/shop/affiliate` | GET, POST | customer (applying needs a verified email or a 7-day-old account) | GET IP 120/min, user 60/min (mem). POST IP 10/day (mem), user 3/day (S, changed 19 Nov) |
| `/api/shop/subscriptions` | GET, POST | customer | GET IP 60/min, user 60/min. POST IP 30/min, user 20/hour (mem) |
| `/api/shop/subscriptions/[id]` | POST | customer, owner only | IP 60/min, user 20/hour (mem) |
| `/api/shop/wallet` | GET | customer | IP 120/min, user 60/min (mem) |
| `/api/shop/wallet/history` | GET | customer | IP 120/min, user 60/min (mem) |
| `/api/shop/wallet/topup` | GET, POST | customer | POST IP 20/hour, user 5/hour (S). GET IP 120/min, user 60/min (mem) |
| `/api/shop/wallet/topup/verify` | POST | customer, owner only | IP 60/hour, user 30/hour (S, memory fallback) |
| `/api/shop/wallet/topup/fail` | POST | customer, owner only | IP 60/hour, user 30/hour (mem) |
| `/api/shop/gift-cards` | GET | customer (gate) | IP and user 60/min (mem) |
| `/api/shop/gift-cards/purchase` | POST | customer (gate) | IP and user 10/min (mem); 10 purchases a day per account (Firestore counter) |
| `/api/shop/gift-cards/purchase/verify` | POST | customer (gate) | IP and user 30/min (mem) |
| `/api/shop/gift-cards/redeem` | POST | customer | IP 30/min (mem). User 5 per 15 min (S) |
| `/api/shop/payment-methods` | GET, POST | customer (gate). Off unless PAYMENT_METHODS_SAVE_ENABLED=true | GET 30/min, POST 10/min, IP and user (mem) |
| `/api/shop/payment-methods/confirm` | POST | customer (gate) | IP and user 20/min (mem) |
| `/api/shop/payment-methods/preferred` | POST | customer (gate) | IP and user 20/min (mem) |
| `/api/shop/payment-methods/[tokenId]` | DELETE | customer (gate) | IP and user 20/min (mem) |
| `/api/shop/privacy/consent` | GET, POST | customer (gate) | GET 60/min, POST 20/min, IP and user (mem) |
| `/api/shop/privacy/deletion` | GET, POST | customer (gate) | GET 30/min, POST 10/min, IP and user (mem) |
| `/api/shop/privacy/export` | GET | customer (gate) | IP and user 5/min (mem). 2 exports a day per account (Firestore counter) |
| `/api/shop/privacy/summary` | GET | customer (gate) | IP and user 30/min (mem) |
| `/api/shop/devices` | GET | customer (gate) | IP and user 60/min (mem) |
| `/api/shop/devices/[hash]` | DELETE | customer (gate) | IP and user 20/min (mem) |
| `/api/shop/devices/sign-out-others` | POST | customer (gate) | IP and user 10/min, 5/hour (mem) |

## Vendor API

| Route | Methods | Auth | Rate limit |
|---|---|---|---|
| `/api/vendor/me` | GET | vendor (email may be unverified) | IP 60/min, user 60/min (mem) |
| `/api/vendor/application` | POST | vendor (verified email) | IP 10/min, user 10/hour (mem) |
| `/api/vendor/analytics` | GET | vendor | IP 30/min, user 20/min (mem) |
| `/api/vendor/recommendations` | GET | vendor (approved) | IP 300/min, user 30/min (mem) |
| `/api/vendor/restock` | GET | vendor (approved) | IP 300/min, user 30/min (mem) |
| `/api/vendor/offers` | GET | vendor (approved) | IP 300/min, user 30/min (mem) |
| `/api/vendor/inventory` | GET, PUT | vendor | GET IP 60/min, user 30/min. PUT IP 30/min, user 20/min (mem) |
| `/api/vendor/orders` | GET | vendor | IP 120/min, user 60/min (mem) |
| `/api/vendor/orders/[orderId]/accept` | POST | vendor, must own the order | IP 30/min, user 20/min (mem) |
| `/api/vendor/orders/[orderId]/decline` | POST | vendor, must own the order | IP 30/min, user 20/min (mem) |
| `/api/vendor/orders/[orderId]/rider-eta` | GET | vendor, must own the order | IP 300/min, user 30/min (mem) |
| `/api/vendor/orders/[orderId]/route-line` | GET | vendor, must own the order | IP 300/min, user 30/min (mem) |
| `/api/vendor/orders/[orderId]/packed` | POST | vendor, must own the order | IP 30/min, user 20/min (mem) |
| `/api/vendor/orders/[orderId]/ready` | POST | vendor, must own the order | IP 30/min, user 20/min (mem) |
| `/api/vendor/payouts` | GET | vendor | IP 30/min, user 15/min (mem) |
| `/api/vendor/product-requests` | GET, POST | vendor | GET IP 60/min, user 30/min (mem). POST IP 10/min, user 10/min (S) |
| `/api/vendor/push-token` | DELETE, POST | vendor | IP 10/min, user 5/min (mem) |
| `/api/vendor/returns` | GET | vendor | IP 60/min, user 30/min (mem) |
| `/api/vendor/status` | POST | vendor | IP 30/min, user 20/min (mem) |
| `/api/vendor/support` | GET, POST | vendor | GET IP and user 30/min. POST IP 10/min, user 5/hour (mem) |

## Rider API

| Route | Methods | Auth | Rate limit |
|---|---|---|---|
| `/api/rider/signin` | POST | none (phone and PIN) | IP 5 per 15 min (S). Lockout per phone: 5 tries per 15 min, then a 15-minute lock (Firestore) |
| `/api/rider/logout` | POST | none (clears the cookie) | IP 20/min (mem) |
| `/api/rider/me` | GET | rider session | IP 60/min, partner 60/min (mem) |
| `/api/rider/deliveries` | GET | rider session | IP 120/min, partner 60/min (mem) |
| `/api/rider/deliveries/[orderId]/start` | POST | rider session, assigned order | IP 60/min, partner 30/min (mem) |
| `/api/rider/deliveries/[orderId]/arrived` | POST | rider session, assigned order out for delivery | IP 60/min, partner 30/min (mem) |
| `/api/rider/deliveries/[orderId]/code` | POST | rider session, assigned order | IP 40/min, partner 20/min (mem). 5 wrong codes lock for 30 minutes |
| `/api/rider/deliveries/[orderId]/cash` | POST | rider session, assigned order | IP 40/min, partner 20/min (mem) |
| `/api/rider/deliveries/[orderId]/exception` | POST | rider session, assigned order | IP 40/min, partner 20/min (mem) |
| `/api/rider/location` | POST | rider session | IP 60/min, partner 4/min (mem) |
| `/api/rider/location/stop` | POST | rider session | IP 40/min, partner 20/min (mem) |

## Shop-hosted admin gate

| Route | Methods | Auth | Rate limit |
|---|---|---|---|
| `/api/admin/session` | GET, POST, DELETE | POST: the /admin2006 passcode. GET and DELETE: the gv_admin cookie | GET IP 60/min, POST IP 5 per 15 min, DELETE IP 20/min (mem) |
| `/api/admin/email` | GET, POST | gv_admin cookie | GET IP 60/min. POST IP 30/hour (mem) |

## Added in the 12 Dec 2026 sweep (limits are in the route files)

| Route | Methods | Auth | Rate limit |
|---|---|---|---|
| `/api/partner-link/link` | POST | public | see the route file |
| `/api/partner-link/session` | POST | public | see the route file |
| `/api/rider/account` | GET | approved rider | see the route file |
| `/api/rider/application` | POST | approved rider | see the route file |
| `/api/rider/availability` | POST | approved rider | see the route file |
| `/api/rider/deliveries/[orderId]/accept` | POST | approved rider | see the route file |
| `/api/rider/deliveries/[orderId]/chat` | GET, POST | approved rider | see the route file |
| `/api/rider/deliveries/[orderId]/decline` | POST | approved rider | see the route file |
| `/api/rider/deliveries/[orderId]/depart` | POST | approved rider | see the route file |
| `/api/rider/deliveries/[orderId]/fail` | POST | approved rider | see the route file |
| `/api/rider/deliveries/[orderId]/proof` | POST | approved rider | see the route file |
| `/api/rider/documents` | GET, POST | approved rider | see the route file |
| `/api/rider/earnings` | GET | approved rider | see the route file |
| `/api/rider/settlements` | GET | approved rider | IP 300/min, partner 30/min |
| `/api/rider/heartbeat` | POST | approved rider | see the route file |
| `/api/rider/history` | GET | approved rider | see the route file |
| `/api/rider/issues` | POST | approved rider | see the route file |
| `/api/rider/offers` | GET | approved rider | see the route file |
| `/api/rider/offers/[orderId]/accept` | POST | approved rider | see the route file |
| `/api/rider/offers/[orderId]/decline` | POST | approved rider | see the route file |
| `/api/rider/payout-account` | PUT | approved rider | see the route file |
| `/api/rider/push-token` | DELETE, POST | approved rider | see the route file |
| `/api/rider/route` | GET | approved rider | see the route file |
| `/api/shop/beauty-protection/claims` | GET, POST | signed-in customer | see the route file |
| `/api/shop/cart` | GET, PUT | signed-in customer | see the route file |
| `/api/shop/content-reports` | POST | customer | IP 40/min, user 10/min |
| `/api/shop/internal/delivery-resolve` | POST | server-to-server signature | see the route file |
| `/api/shop/internal/dispatch` | POST | server-to-server signature | see the route file |
| `/api/shop/layout-image/[id]` | GET | public | see the route file |
| `/api/shop/notifications/dismiss` | POST | signed-in customer | see the route file |
| `/api/shop/notifications/unread-count` | GET | signed-in customer | see the route file |
| `/api/shop/orders/[id]/add-items` | POST | signed-in customer | see the route file |
| `/api/shop/orders/[id]/chat` | GET, POST | signed-in customer | see the route file |
| `/api/shop/orders/[id]/refund` | GET | signed-in customer | see the route file |
| `/api/shop/orders/[id]/route-line` | GET | signed-in customer | see the route file |
| `/api/shop/recommendations` | GET | signed-in customer | see the route file |
| `/api/shop/recommendations/feedback` | POST | signed-in customer | see the route file |
| `/api/vendor/documents` | GET, POST | vendor | see the route file |
| `/api/vendor/link-phone` | POST | vendor | see the route file |
| `/api/vendor/orders/[orderId]/cancel` | POST | vendor | see the route file |
| `/api/vendor/orders/[orderId]/pickup` | GET, POST | vendor | see the route file |
| `/api/vendor/payout-account` | PUT | vendor | see the route file |
| `/api/vendor/profile` | PATCH | vendor | see the route file |
| `/api/vendor/reviews` | GET | vendor | see the route file |
| `/api/health` | GET | public | IP 600/min (mem) |
| `/api/shop/ads` | GET | public | IP 120/min |
| `/api/shop/ads/event` | POST | public | IP 120/min, body 1000 chars |
| `/api/shop/orders/[id]/invoice-link` | POST | signed-in customer, must own the order | IP 30/min, user 20/hour (mem) |
| `/api/shop/invoice/[id]` | GET | signed link (`exp` + `sig`), no sign-in | IP 60/min (mem) |
