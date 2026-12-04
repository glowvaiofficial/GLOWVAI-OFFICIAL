# Rate-limit policy (December 2026)

Mobile carriers (CGNAT) and family Wi-Fi put many customers behind one public IP, so a low per-IP cap on a signed-in route
throttles innocent users. The policy:

1. **Unauthenticated and high-risk routes keep strict IP limits** (and Firestore-shared limiters where they already exist):
   sign-in, OTP, register, password, payment create, order create, support forms, data requests, public share links, internal routes.
2. **Authenticated read and poll routes** of the customer (`/api/shop/*`), vendor (`/api/vendor/*`) and rider (`/api/rider/*`)
   APIs: the **per-user (per-partner) limit is the real limit**, sized to at least 3x what the real client sends. The **per-IP
   limit is a high coarse cap of 600 per minute**, so one NAT cannot lock everyone out while one abusive address is still capped.
3. **Every 429 carries `Retry-After`** (seconds): `json()` and the limiters in `lib/shop/server.ts`, `respond()` in
   `lib/vendor/http.ts`, `riderRoute` in `lib/rider/http.ts`.
4. The admin console keeps its own limits. Firestore-shared limiters (`limitByIpShared`, `checkShared`) were not changed.

`__tests__/ratelimit/policy.test.ts` reads the route files and fails if a poll route below has an IP cap under 300/min or a
user cap under 3x its client rate. Add a row there when you add a poll route.

| Route | IP cap / min | User cap / min | Client rate / min | Headroom |
|---|---|---|---|---|
| GET shop `/orders/[id]/tracking` (6 s) | 600 | 60 | 10 | 6x |
| GET shop `/orders/[id]` (8 s) | 600 | 120 | 8 | 15x |
| GET shop `/orders` (12 s) | 600 | 90 | 5 | 18x |
| GET vendor `/orders` (5 s) | 600 | 60 | 12 | 5x |
| GET vendor `/me` | 600 | 60 | 2 | 30x |
| GET rider `/offers` (5 s) | 600 | 60 | 12 | 5x |
| GET rider `/deliveries` (10 s, two screens) | 600 | 60 | 12 | 5x |
| GET rider `/earnings` (60 s) | 600 | 30 | 1 | 30x |
| GET rider `/me` | 600 | 60 | 1 | 60x |
| GET rider `/history` | 600 | 30 | 1 | 30x |
| POST rider `/heartbeat` (60 s) | 600 | 12 | 1 | 12x |
| POST rider `/location` (10 s) | 600 | 30 | 6 | 5x (was 8, below the client rate) |

Other signed-in reads moved to the 600/min IP cap with their per-user caps unchanged: shop activity, addresses, coins,
notifications (list, count, prefs), delivery code, returns, profile, referral, own reviews, slots, subscriptions, support,
wallet (balance, history, top-up status), wishlist; vendor documents, inventory, analytics, payouts, product requests,
returns, support, pickup code.

Unchanged and strict: shop order create and replay, cancel, invoice, address/profile writes, support POST and replies, gift
cards, share links, shared tracking (30/min per IP plus per token), rider sign-in (5 per 15 min per IP and per phone),
application, documents, issues, vendor writes (accept, decline, packed, ready, pickup confirm, profile, push token).
