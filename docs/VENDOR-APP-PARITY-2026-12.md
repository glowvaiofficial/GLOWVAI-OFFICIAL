# Vendor web portal and vendor app: parity, 4 Dec 2026

Goal: the web portal (`app/vendor/*`) follows the Expo vendor app (`GLOW VAI VENDOR/glowvai-vendor-app/mobile/app/(vendor)/*`) in structure, content blocks, wording and features, adapted to the web. The portal keeps its shell and brand (blue header with wordmark, ring motif, desktop sidebar, Roboto, #0057FB). No API contract, auth, validation or business logic changed; every call uses an existing `/api/vendor/*` route. The one new data source is the public GlowVai catalogue read (Firestore REST `products` where `status == PUBLISHED`, the same source the app uses; allowed by the existing CSP).

Navigation now matches the app: five tabs (Home, Orders, Inventory, Earnings, Profile) in the bottom bar on phones and the sidebar on desktop. Every other page is reached from a tab and keeps its tab highlighted (grouping in `VENDOR_NAV_ITEMS.also`). The old "Requests / More" bar and More sheet are gone.

Legend: Matched = same blocks and wording; Added = page or block did not exist on the web; Different = deliberate difference.

| App screen | Web page | Status | Notes |
|---|---|---|---|
| Home (`home`) | `/vendor` , `/vendor/home` | Matched, blocks added | Store name header with bell to Notifications; duty switch with reason on going offline; offer banner with live countdown (added); Offers, Preparing, Packed tiles (Packed opens Ready for pickup); Today tiles Orders and Items value (split into two tiles); Next up list (added); low-stock card (blue tint, not amber, see below) |
| Orders queue (`orders`) | `/vendor/orders` | Matched | Status tabs Offers, Preparing, Packed, Completed, Cancelled with counts, search, order cards with progress steps; web also has Returns tab (works already). Packed tab links to Ready for pickup (added). Different: no Today / 7 days / All range chips for history |
| Order detail picking (`order-detail`) | `/vendor/orders/[id]` | Matched | Offer detail with accept, decline reasons, countdown, give-back |
| Pack order (`pack-order`) | `/vendor/orders/[id]/pack` | Matched | Picking checklist, substitution note, mark packed, mark ready; pickup code shown after ready. Different: no pickup bay choice (the app has none in code either) |
| Ready for pickup (`ready-pickup`) | `/vendor/orders/ready` | Added | Delivery-partner info card, packed orders waiting, Mark ready, pickup code and handover confirm (the app screen is view-only; web keeps its existing confirm) |
| Catalogue matrix (`catalog`) | `/vendor/inventory` | Matched, blocks added | Names, brands, pictures and category chips from the catalogue (added); search by product, brand or id; live stock stepper [-] qty [+] (added); low-stock highlight and chip; bulk paste, batch and expiry, count mode kept. Different: saves with the existing Save button, not an instant per-tap sync |
| Add SKU (`add-sku`) | `/vendor/inventory/add` | Added | Catalogue products not yet stocked, search and chips, stock stepper, Add to my store (uses `PUT /inventory`), link to request a product |
| Product request (`product-request`) | `/vendor/product-requests` | Matched | Existing form and list; reached from Inventory |
| Earnings (`earnings`) | `/vendor/earnings` | Matched, expanded | Net earnings hero, Daily / Weekly ledger (added), order value (labelled not earnings), links to Settlements and Tax documents. The app shows only order value because it predates the payout ledger; the web shows the real ledger and says "Not set up yet" when no commission rate exists |
| Payout detail (`payout-detail`) | `/vendor/payouts` (titled Settlements) | Matched | Summary tiles, settlements, recent delivered orders; back to Earnings |
| Tax documents (`tax-documents`) | `/vendor/earnings/tax-documents` | Added | Same honest "Statements will appear here" state, support link |
| Profile (`profile`) | `/vendor/profile` | Matched | Avatar identity card with status, Store, Location and delivery area, Business and tax (PAN last 4, GSTIN), Request a change, Payouts rows, Account rows, Coming later rows |
| Bank edit (`bank-edit`) | `/vendor/profile/bank` | Added | Masked account and IFSC, no-full-number note, change by support request |
| Compliance (`compliance`) | `/vendor/profile/compliance` | Added | Store status and team note, DocumentsCard (upload works on the web, the app says documents are collected by the team), details on file |
| Security (`security`) | `/vendor/security` | Matched | Existing page, reached from Profile > Account |
| Support (`support`) | `/vendor/support` | Matched | Existing tickets page, reached from Profile > Account |
| Notifications (`notifications`) | `/vendor/notifications` | Matched | Recent order updates built from the real order list (offer, accepted, packed, ready, delivered, cancelled) plus the browser alert switch |
| Analytics (`analytics`) | `/vendor/analytics` | Matched | Existing page, reached from Profile > Account |
| Expiry (`expiry`) | Inventory rows (batch and expiry fields) | Different | The app marks it coming later; the web already stores batch and expiry, so it stays |
| Returns (`returns`) | Orders > Returns tab | Different | App: coming later. Web: read-only list already working, kept |
| Reviews, Recommended SKUs, Procurement, Promotions, Multi-store, Team | `/vendor/later/[slug]` | Added | Same honest "not available yet" cards, listed under Profile > Coming later |
| Auth, onboarding A to D, pending (1 to 8) | `/vendor/sign-in`, `create-account`, `verify-email`, `forgot-password`, `onboarding`, `status` | Different | Not changed (auth and application flow are out of scope). The app signs in with phone OTP; the web uses email and password, as before |

Deliberate differences:
- Low stock uses the portal's blue "warn" tone and a Low stock chip, not the app's amber, because the portal has a test (`portal-style.test.ts`) that forbids warm colours.
- No monospace font is loaded on the site, so codes, order references and masked numbers use tabular numerals.
- The app's multi-pickup bay, speed leaderboard, staff, procurement and similar screens from the 75-screen master index are roadmap items in the app too and are not on the web.

Tests: `__tests__/vendor-web/parity.test.ts` (order alerts, catalogue parsing and search). Existing suites unchanged.
