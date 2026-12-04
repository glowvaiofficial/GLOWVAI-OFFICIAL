# Vendor portal, 3 Dec 2026

Branch `build-vp-shop` (shop repo) with `build-vp-admin` (admin repo, PR "Vendor portal admin side"). This is an extension of the portal and API that already existed (`app/vendor/*`, `app/api/vendor/*`, `lib/vendor*`, see [VENDOR-PORTAL.md](VENDOR-PORTAL.md) and [VENDOR_API.md](VENDOR_API.md)). Nothing was rebuilt; every existing route keeps its contract, so the Expo vendor app (`GLOW VAI VENDOR/glowvai-vendor-app`) keeps working. All new fields and routes are additive.

## What already existed (kept)

Email and password accounts with token and revocation checks, `vendorRoute` (origin, IP and user rate limits, 32 KB body cap), application with store, owner, address, pincodes, hours, categories, PAN last 4 and masked bank, admin approval overlay, offers with pincode matching, atomic accept, packed, ready, decline with reason, inventory per option with MRP cap, product requests, analytics, returns (read-only), payout ledger (computed), support tickets, push token, the glow-ring portal styling and 20 pages.

## What was added

| Area | Shop (this repo) | Admin repo |
|---|---|---|
| KYC documents | `POST/GET /api/vendor/documents`; PAN card, GST certificate, Shop licence, Bank proof; JPG, PNG, WebP or PDF up to 300 KB, checked by type, magic bytes and size; the data URL is stored in `vendorApplications/VAPP-{uid}/documents/{key}`, only `documentsSummary` (name, size, time) sits on the application; photos are shrunk in the browser; `DocumentsCard` on the status page | Vendor documents read from `documentsSummary`; `getVendorDocument` (vendor.review, audited) and a View dialog; KYC PENDING when PAN and bank are stored |
| Request and re-upload | Status page lists what the team asked for; uploading every requested document (newer than the request) puts the application back in review | Existing `requestDocuments` |
| Offer countdown | Offers carry `offerExpiresAt` (placed + 10 min); portal shows a live countdown, then "overdue". An overdue offer stays acceptable until another store takes it | none |
| Pickup code | Marking ready issues a 6-digit code. The order keeps only `pickup.codeHash`; the store's own copy is `vendors/{uid}/pickupCodes/{orderId}`. `GET /orders/{id}/pickup` shows it, `POST /orders/{id}/pickup {code}` confirms a handover (8 wrong tries lock it), sets `pickup.verifiedAt`, adds a timeline event. Status stays `READY_FOR_PICKUP`; the rider flow owns the later statuses. Helper `checkPickupCode` in `lib/vendor/pickup.ts` is for the rider side | Admin `markReadyForPickup` / `verifyPickupToken` stay a staff checkpoint on the overlay; the overlay follows the shop status (already so on main) |
| Give an order back | `POST /orders/{id}/cancel {reason, note?}`: only while accepted or packed; returns the store's reserved stock, clears the assignment, back to `PLACED`, store excluded from re-offer, reason in `dispatch.declines`. The customer's order is NOT cancelled | none |
| Order search | Search box on Orders (number, first name, product) across all tabs, so history is searchable | none |
| Inventory | Search, low-stock filter, bulk paste (`id, stock[, price]`, fills the rows for review, then Save), batch and expiry per line (`batchNo`, `expiryDate` on PUT /inventory, kept when a save does not send them) | none |
| Store controls | Going offline can carry a reason (`POST /status {isOnline:false, reason}`, 3 to 120 chars, contact details scrubbed) saved as `pauseReason`/`pausedAt`; cleared when going online. Offline stores get no offers (existing matching) | Vendors screen shows "Closed by store: reason" |
| Earnings | `GET /payouts` now also returns `daily` (14 days) and `weekly` (8 weeks) earnings in IST; Earnings page shows net earnings and balance; Payouts page shows the buckets | Commission rate card (Finance); `getFinanceSettings`, `setCommissionRate` (0 to 50, finance and super admin, step-up, audit) |
| Payouts | Vendor sees settlements PENDING, ON_HOLD and RELEASED, paid, balance due | `generateVendorSettlements({from,to})` creates `admin_settlements` from DELIVERED orders (never twice); existing create, approve, send, confirm batch; confirm marks RELEASED |
| PWA | `public/vendor/manifest.webmanifest` (scope `/vendor/`, start `/vendor/home`, existing 192 and 512 icons), `public/vendor/sw.js` (navigation fallback to `offline.html` only; never caches API calls, orders or pages), offline banner | none |

## Profile self-service (pincodes and hours)

PATCH /api/vendor/profile { servicePincodes?: string[], operatingHours?: { openTime, closeTime, isOpenToday } }. Approved, not suspended stores only. Extra pincodes are 6-digit, no duplicates; the store pincode is always kept first, 20 in all. Unknown fields, non-arrays and bodies over 4 KB are refused. Writes only those fields plus updatedAt to endorApplications/VAPP-{uid} and refreshes the 30 s cache. Limits 20/min per IP and 10/min per user (profile-patch). When the admin overlay already sets the service area or hours, the overlay wins on read, so the route refuses that edit (400, with the field) and the Profile shows the field as "Set by the GlowVai team" with no Edit button (	eamSet on the application view). No admin history entry is written: vendor routes have no safe helper for the admin overlay history. The Profile page edits Delivers to (chips, add and remove) and Opening hours, then refreshes the session.

## Flow: onboarding to payout

1. Vendor creates an account, verifies email, submits the application (business, address, hours, service pincodes, PAN last 4, masked bank).
2. Vendor uploads the four documents from the status page. Admin Vendors shows each as PRESENT, KYC PENDING; staff open a document (audited), set KYC and approve.
3. If staff request documents, the status page lists them; the vendor re-uploads and the application returns to the review queue.
4. Approved store goes online (optionally closing later with a reason), receives offers with a countdown, accepts (stock reserved), packs (every item ticked), marks ready (pickup code), shows the code, the partner enters it, the rider flow takes it to delivery.
5. The order reaches DELIVERED. Finance sets the commission rate once, generates settlements for a period (net = item total minus commission), creates a batch, approves, sends, confirms. The vendor's Earnings and Payouts pages show net earnings per day and week, the settlement and its status, paid and balance due.

## Security and limits

Every new route runs through `vendorRoute` (origin, IP and user rate limit, verified Firebase token). Limits: documents GET 60/min IP, 30/min user; documents POST 20/min IP, 20/hour user; pickup GET 60 and 30/min, pickup POST 20 and 10/min; cancel 20 and 10/min. Suspended stores are read-only for documents, pickup, give-back and stock. Full PAN, account number and IFSC are never accepted or stored; documents are returned to staff only.

Limits worth knowing:
- Documents are data URLs in Firestore (Storage is not on the Spark plan): 300 KB each, four per store. A PDF cannot be shrunk in the browser, so it must already be under 300 KB.
- Offer countdown is advisory: nothing expires an offer on the server.
- The pickup code confirms a handover but does not move the order status; the delivery partner's own start flow does. The rider side can call `checkPickupCode` to verify the same code (not wired here: delivery code is another agent's area).
- The vendor ledger is cached 2 minutes per server instance and vendor state 30 seconds, so a payout confirmation can take that long to show.
- Settlements are generated by staff on demand (no schedule). Money logic needs owner sign-off before real use. No real bank transfer is made by the console.
- The ledger reads at most 500 delivered orders.

## Existing vendor app (Expo): screens and calls to change

Not edited in this work. To use the new capabilities:
- `app/(onboarding)/pending.tsx`, `compliance.tsx`: add the documents upload (`GET/POST /api/vendor/documents`, image picker, compress below 300 KB).
- `order-detail.tsx`: show `offerExpiresAt` countdown; add "Cannot fulfil" calling `POST /orders/{id}/cancel`.
- `ready-pickup.tsx`: after `/ready`, call `GET /orders/{id}/pickup` and show the code; optional `POST` to confirm.
- `earnings.tsx`, `payout-detail.tsx`: call `GET /api/vendor/payouts` (now with `daily` and `weekly`).
- `expiry.tsx`, `catalog.tsx`: send `batchNo` and `expiryDate` with `PUT /inventory`.
- `home.tsx`: send `reason` when going offline.

## Tests

`npm run test:vendor-portal` (documents, pickup, ledger buckets, inventory fields, bulk paste), `test:vendor`, `test:vendor-web`, `test:vendor-remaining`. e2e: `scripts/e2e-b/modules/m12-vendor-portal.mjs` (44 checks, `node scripts/e2e-b/run.mjs --only m12`).

## Gap close: phone polish and the Expo app

* Order screens (home, orders): a "Reconnecting" or "You are offline" banner with Retry now (`PortalBanners.tsx`, rules in
  `lib/vendor-web/ops/alerts.ts`); failed refreshes already had a Retry button. A new offer (not present at first load) plays a short
  chime and vibration and shows a banner with View, Sound on/off and Dismiss, only while the portal is open.
* Double accept: the button is disabled while a request runs and the server accept is atomic (second caller gets a refusal); no
  separate idempotency key was added. Vendor notification list: none exists (the Notifications page only registers web push), so the
  new order notification types were not added; the in-app notification centre is customer-side only.
* Expo vendor app: PR in `Sathveek123/GLOWVAI-VENDOR-APPLICATION` (#6) covers documents, pickup code, offer countdown and give-back,
  daily/weekly earnings, batch and expiry, offline reason. Not run on a device; no image compression (files over 300 KB are rejected).
* Tests: `__tests__/vendor-portal/alerts.test.ts`.

---

# Partner portal design tokens (December 2026)

One token layer, `components/portal-app/portal.css`, scoped to `.vendor-web` (vendor portal). The native rider app can reuse the same values. The vendor portal imports it through `components/vendor-web/vendor.css`.

Same family as the shop (`glowvai-app/features/shop/styles/v8-foundation.css`) and the native vendor app theme: flat cool page, white cards with a hairline, one brand blue, Inter, short uppercase labels, the Glow Ring as the identity mark.

| Token | Value | Use |
| --- | --- | --- |
| `--gp-blue` / press / tint / line | #0057FB / #0046CC / #EEF3FF / #C7D8FF | actions, active tab, links |
| `--gp-ink` / text / muted / faint | #0F1A33 / #25314D / #5D6882 / #8A93A8 | text |
| `--gp-page` / card / line | #F6F8FC / #FFFFFF / #E4E9F2 | page, cards, hairlines |
| `--gp-green-on` / green / tint | #16A34A / #16794D / #E8F6EF | open, success |
| `--gp-red` / tint | #C33A48 / #FDEEEF | errors, cancel |
| Radius | 8 / 12 / 16 | controls 10, cards 16 |
| Shadow | 0 1px 2px rgba(15,26,51,.05) | cards |
| Type | Inter 400 to 700, tabular numbers | labels 12px uppercase +0.06em, metric 26px bold |

Primitives: `.gp-card`, `.gp-label`, `.gp-metric`, `.gp-cap`, `.gp-ring` (avatar halo), `.gp-hero` (solid blue with ring arcs) and `.gp-hero-strip`, `.gp-state` with `.gp-switch`, `.gp-dot`, `.gp-bar`, `.gp-fab`, `.gp-seg`, `.gp-tab`.

Rules: no warm colours in the vendor portal (tested), real data only, terse operational captions, one primary action per screen.
