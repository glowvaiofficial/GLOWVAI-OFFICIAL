# Admin console connection audit, 2 Dec 2026

Scope: how the Super Admin console (`wt-admin-connect`, branch `admin-connect-audit`) connects to the live shop and website
(`wt-audit-admin`, branch `audit-admin-connect`: `app/api/shop/*`, `lib/shop/*`), the customer mobile app (`GLOW VAI USER`, read
only) and the vendor and rider backends (`app/api/vendor/*`, `lib/vendor/*`, `lib/rider/*`). All of them share one Firebase
project, `glowvai-38bde`. The same file is saved in both repos: `docs/CONNECTION-AUDIT-2026-12.md`.

How it was checked: the PRD text (all 144 pages), the code of both repos, a script that compares every service method with the
permission tables, and read-only Firestore REST reads (counts and field names only; nothing written, no personal data kept).
The vendor app (React Native, `GLOW VAI VENDOR`) itself was not opened: only its backend routes were read.

## 0. What the live database holds today (read 2 Dec 2026)

`products` 42, `scans` 196, `siteContent` 2 (home, homeLayout, theme per docs), `siteHistory` 11, `users` 2, `admin_audit` 250,
`admin_tickets` 1, `staff` 1 (one Super Admin). Empty (0 documents): `orders`, `vendors`, `vendorApplications`, `admin_orders`,
`admin_vendors`, `admin_customers`, `admin_skinJobs`, `admin_catalogue`, `admin_inventory`, `admin_listings`, `admin_settlements`,
`admin_serviceAreas`, `admin_riders`, `admin_integrations`, `admin_config`, `admin_ledger`, `offers`, `flashSales`,
`deliveryPartners`, `wallets`, `reviews`, `returns`, `subscriptions`, `affiliateApplications`, `deletionRequests`,
`productRequests`, `homePresets`.

Consequence: most connections can only be judged from code. The live data cannot show them working; they have not been
exercised end to end with real orders, vendors or customers since the test data was deleted. Statuses below mean "the code path
exists and the field names match", not "seen working live".

## 1. Architecture in one paragraph

The browser calls `POST /api/admin/rpc`, which checks the staff session, the role, the step-up and the rate limits, loads the
admin store from Firestore, runs the service method and saves only what changed (`src/app/api/admin/rpc/route.ts`,
`src/server/adminStore.ts`). Four source collections are read through adapters and never overwritten: `orders`, `vendors` +
`vendorApplications`, `users`, `scans` (`SOURCES`, `adminStore.ts:56`). Staff changes to them are saved as an overlay of the
changed fields in `admin_orders`, `admin_vendors`, `admin_customers`, `admin_skinJobs`. So an admin write only reaches another app
if that app reads the overlay, or if the admin also writes the source document. Admin does that for exactly two order changes:
cancellation (`applyStaffCancellations`, `adminStore.ts:260`) and the out-for-delivery / delivered event (`applyShopOrderMarks`,
`adminStore.ts:227`). Content, offers, flash sales, wallet, returns, reviews, affiliates and partners are written directly to
shared shop collections.

## 2. Module matrix

Status: CONNECTED (admin read and write both match what the other apps read and write), PARTIAL (part works, gap named),
NOT CONNECTED (admin write has no consumer, or admin screen has no live source), SAMPLE-ONLY (the screen runs on an admin-only
collection that nothing else writes; empty live).

| # | Module (sidebar) | Reads (live or admin-only) | Writes | Do the other apps read the effect? | Status |
|---|---|---|---|---|---|
| 1 | Overview Dashboard | Computed from the other stores (orders, vendors, customers, tickets, settlements, riders, scans, audit) in `Overview.tsx`; `getDailyMetrics` from orders (`service.ts:812`) | none | n/a (read-only). Riders and settlements are admin-only collections, so those tiles are zero. | PARTIAL |
| 2 | Orders and Fulfilment | LIVE `orders` via `adaptShopOrder` + `admin_orders` overlay | notes, escalate, exception, refund request in overlay; cancel also writes the shop order (`adminStore.ts:260`); refunds through the shop's signed internal route (`shopRefunds.ts`) | Customer lists, detail, invoice, tracking, vendor list and rider apply the overlay (`app/api/shop/orders/route.ts:56`, `orders/[id]/route.ts:24`, `lib/shop/orderState.ts:25`, `app/api/vendor/orders/route.ts:61`, `lib/rider/deliveries.ts:56`). Cancel restores stock and coins and sets `status` on the order. `markReadyForPickup`, `verifyPickupToken`, `reissuePickupToken` only change the admin record; the vendor "ready" route and the rider flow own `status` and use no admin pickup token (rider uses `deliveryCode`). | PARTIAL (cancel, notes, refund CONNECTED; pickup and ready NOT CONNECTED) |
| 3 | Vendor Management | LIVE `vendors` + `vendorApplications` + `admin_vendors` overlay | approve, reject, request documents, document flags, pause, suspend, reactivate in the overlay; profile (hours, service area, categories) in the overlay | Status reaches the vendor app: `lib/vendor/store.ts:21`, `lib/vendor/state.ts:116`; suspended or paused vendors get no offers (`orders.ts:77`, `notify.ts:95`) and cannot go online. NOT read: admin `hours` and `serviceArea` (vendor uses `operatingHours`, `servicePincodes`), `kycStatus` (adapter hard-codes NOT_STARTED, `sourceAdapters.ts:354`; vendor never reads it). A suspended vendor keeps `approved=true`, so inventory, returns, payouts and product requests stay open (`app/api/vendor/inventory/route.ts:59-62`). | PARTIAL |
| 4 | Product Catalogue | LIVE shop `products` through `/api/admin/products` (list, add, edit, import, hide) | shop `products`, `variants`, `subscribable` | Customer app reads `products` PUBLISHED directly (1 hour device cache), the shop re-prices at order time (`orderCore.ts` `orderItemFor`); vendor inventory reads `products` (`app/api/vendor/inventory/route.ts:78`). The module-store parts (`listProducts`, `listListings`, duplicates, price anomalies, SKU map) read `admin_catalogue` / `admin_listings`, which are empty and which nothing else writes. | PARTIAL (product edits CONNECTED; listings, SKU mapping, anomalies SAMPLE-ONLY) |
| 5 | Inventory Management | `admin_inventory`, `admin_movements` (admin-only, empty) | `adjustStock`, `setSafetyStock`, counts, block, write-off, expiry | No. Platform stock is `products.stock` and vendor stock is `vendors/{uid}/vendorInventory`; admin adjustments touch neither. The only stock the admin writes is the release on staff cancellation (`adminStore.ts:284`). The admin cannot see real vendor stock. | SAMPLE-ONLY |
| 6 | Delivery Operations | `admin_riders`, `admin_incidents` (admin-only, empty); orders live; partners via `DeliveryPartnersPanel` (`deliveryPartners`) | partners: create, update, assign (written to `deliveryPartners` and the order); incidents, rider status, pickup verify, auto-assign are admin-only | Partner create and assign are read by the rider app (`lib/rider/auth.ts:18`, `assignments.ts:25`). `markOutForDelivery` only adds an order event (`adminStore.ts:227`); the order `status` stays, and the rider's own start flow sets it. Rider list, incidents, pickup token are not read by any app. | PARTIAL |
| 7 | Customer Management | LIVE `users` (+ `admin_customers` overlay), orders, scans for insights | restrict, profile correction, escalate, privacy request, reveal contact (logged) | Restriction was NOT read anywhere in the shop or app (no "restricted" in `app/` or `lib/` before this PR). FIXED in the shop PR: `placeOrderCore` now refuses a restricted customer (`lib/shop/restriction.ts`, `orderCore.ts`). Sign-in and browsing are still allowed. Profile corrections go to the overlay; the shop profile route reads `users` only (not read by the shop). | PARTIAL (restrict now CONNECTED for orders; corrections not read) |
| 8 | Customer Support and Trust | `admin_tickets` (shared) | assign, priority, notes, reply, evidence, resolve, reopen, refund request, bulk | Customer app and website create and read tickets in the same collection with the same fields (`app/api/shop/support/route.ts:39,100`, `lib/shop/support.ts`); replies and resolution come back to the customer; vendor tickets (`app/api/vendor/support/route.ts:19,82`) appear with `vendorId`. Live: 1 ticket, field names match the admin `Ticket`. Staff must assign a ticket before replying (`service.ts:407`), and vendor tickets start unassigned. | CONNECTED |
| 9 | Skin Analysis and Recommendations | LIVE `scans` (no image field read) + admin `admin_models`, `admin_rules`, `admin_qualityIncidents` (empty) | reprocess, model status, rules, incidents (admin-only) | Scans are read-only. Rules, models and reprocess are not read by the scan service or the app; reprocess needs a connected AI integration, none is listed. | PARTIAL (jobs list live; controls NOT CONNECTED) |
| 10 | Finance and Payments | `admin_settlements`, `admin_ledger`, `admin_payoutBatches` (admin-only, empty); orders live for refunds | refunds go to the shop internal route and the order; payout batches, ledger, reconcile are admin-only | Refunds CONNECTED (customer sees refund status on the order). Vendor payouts read `admin_settlements` with a matching shape (`app/api/vendor/payouts/route.ts:24`, `lib/vendor/ledger.ts`), but nothing in the admin ever creates a settlement, and `admin_config/financeSettings.commissionPercent` has no writer (`ledger.ts:3`), so vendors see no commission or net. | PARTIAL (refunds CONNECTED; settlements and commission NOT CONNECTED) |
| 11 | Refunds (inside Finance, Returns) | orders + shop `returns` | approve, send, complete, cash refund; `moveReturn` | Shared collections and signed shop route; customer sees return and refund state (`app/api/shop/returns/route.ts:38,69`). | CONNECTED |
| 12 | Growth, Marketing and Content | `admin_content` (empty), `audienceSize` from customers | content calendar draft, approve, publish, delivery record | Calendar entries are admin-only records: publishing one sends nothing and no app reads it. Notifications that do reach customers go through Customer notify (module 18). | SAMPLE-ONLY |
| 13 | Shop Homepage Designer | `siteContent/home`, `homeLayout`, `theme`, `homePresets`, `siteHistory` | draft, publish, discard, copy, preset, maintenance, history | Shop and app read the published parts: `app/api/shop/home/route.ts:23`, `layout/route.ts:32`, `theme/route.ts:21`, `lib/shop/presetLookup.ts:7`; the app fetches layout, home and theme and honours maintenance (`MaintenanceGate`, `HomeScreen`). Delay: app cache 5 minutes. Maintenance is shown by the client only: `/api/shop/orders` does not refuse orders during maintenance. | CONNECTED (maintenance display only) |
| 14 | Offers and Promo Codes | `offers` (shared) | create, update, enable | Checkout honours it: `resolveBag` reads `offers` by code and automatic (`lib/shop/offerLookup.ts:11,21`, `orderCore.ts:143`); the cart quote route too. | CONNECTED |
| 15 | Flash Sales | `flashSales` | create, update, enable | `applyFlashSales` reads enabled sales at order time (`lib/shop/flashPricing.ts:21`, `orderCore.ts:131`); app shows them on home. | CONNECTED |
| 16 | Referrals and Coins | `wallets`, `ledger`, `referrals` | adjust coins (ledger, step-up) | Same ledger and balances the shop wallet reads; app shows wallet and history. | CONNECTED |
| 17 | Subscriptions | `subscriptions` | pause, resume, cancel | Same document status the cron and app use (`lib/shop/growth/subscriptions.ts:18,95`). | CONNECTED |
| 18 | Notifications Centre | Alerts computed from the loaded store (`listAlerts`); customer notify in the Customers area | alert status (admin-only); customer notification via the signed shop route | Customer notify writes `users/{uid}/notifications` and sends a push (`lib/shop/notifyStore.ts`), read by the app. Alert acknowledgements are admin-only. No campaigns, no SMS or email. | PARTIAL |
| 19 | Affiliates | `affiliateApplications`, `affiliateLinks` | approve or reject, switch a link | Same collections the website affiliate page and click route use. | CONNECTED |
| 20 | Privacy Requests | `deletionRequests` | start, complete (status only) | The app files requests into this collection. Completing marks the request only: it does not delete or anonymise the customer's data in `users`, orders, scans or tickets. | PARTIAL |
| 21 | Reviews and Questions | `reviews`, `product_questions` | approve, reject, answer | App lists APPROVED reviews only (`lib/shop/reviews.ts:128`). | CONNECTED |
| 22 | Service Areas and Operations | `admin_serviceAreas` (empty) | open, pause, add areas, hours, preview serviceability | No. The shop checks delivery with its own rules (`glowvai-app/shared/pricing-rules.mjs`, `lib/shop/delivery.ts`); the vendor app routes by `servicePincodes`. Pausing an area has no effect on orders. | NOT CONNECTED |
| 23 | Analytics and Reports | Computed from the other stores; many metrics missing vs PRD 18 | export log | Read-only. | PARTIAL |
| 24 | Integrations and System Health | `admin_integrations`, `admin_webhooks`, `admin_featureFlags`, `admin_opsIncidents` (all empty); a health card | pause or resume integration, flags, incidents | No app reads the flags or integration switches; `setFeatureFlag` throws "Unknown flag" because none exist (`service.ts:2642`). | SAMPLE-ONLY |
| 25 | Team and Permissions | `staff` (1 member) | invite, role, activate, revoke sessions, approval rules | Enforced by the admin itself (session check on every call, `productStore.ts:19`). | CONNECTED |
| 26 | Audit Logs and Governance | `admin_audit` (250) | exports logged | Admin-only by design. | CONNECTED |
| 27 | Settings and Configuration | `admin_config` (policy, approval rules), staff | operating policy, password | Policy (reservation minutes, pickup token hours) is read only by the admin. | PARTIAL |
| 28 | App downloads | static list `appBuilds.ts` | none | Staff-only page, not an app feature. The app has no minimum-version or update check. | n/a |

Also from the customer-app check (all file lines from the report of the read-only review): product edits can take up to 1 hour
to show in the app (device cache), layout and maintenance up to 5 minutes; the server stays the authority at checkout.

## 3. Roles and permissions

The 11 PRD roles (PRD 17.1) all exist in `src/config/roles.ts` (11 definitions, 79 actions); Super Admin holds all.

| PRD role | Role key | Modules | Actions held | Matches the PRD summary? |
|---|---|---|---|---|
| Super Admin | `super_admin` | all 28 | all | Yes |
| Operations Manager | `operations` | 10 | 23 (escalate, note, pickup, partners, vendor.suspend, area config, affiliates...) | Yes. Has no `order.cancel`, `order.reoffer`, `order.reassign`: PRD 6.4 lists cancel and re-offer as manager controls. Decision for the owner. |
| Vendor Manager | `vendor_manager` | 5 | 8 | Yes |
| Finance Manager | `finance` | 5 | 8 | Yes |
| Support Executive | `support` | 9 | 23 | Yes |
| Inventory Manager | `inventory` | 3 | 10 | Yes |
| Delivery Manager | `delivery_manager` | 4 | 10 | Yes |
| Skin / AI Operations | `skin_ops` | 3 | 5 | Yes |
| Analyst | `analyst` | 4 | 1 (export) | Yes |
| Read-only Auditor | `auditor` | 6 | 2 (exports) | Yes |
| Developer / Support Engineer | `engineer` | 5 | 4 | Partly: see gap R3. |

Server-side enforcement (verified by script: all 214 service methods are classified; none is unclassified; every POLICY entry is a
real method):
1. Every call needs a live staff session and an active account; the role is read from Firestore on each call (`productStore.ts:19-32`).
2. Writes: `POLICY` (`src/data/authz.ts`) names the action per method; the service wraps each method (`guardService`,
   `service.ts:2768`) and `authorise` checks the role holds the action; storeless methods are checked from the session role
   (`storeless.ts` `refusalFor`, used at `rpc/route.ts` `runStoreless`). The browser's actor name is replaced by the session name
   (`rpc/route.ts:116`). Refusals are audited.
3. Reads: allowed only if the role opens at least one module in `READ_MODULES` (`rpc/route.ts:106-111`), deny by default.
4. Step-up (password within 5 minutes): team, role, sessions, approval rules, coins, wallet re-check, privacy completion and the
   money, publish and maintenance methods (`rpc/route.ts:39,43`).
5. Self-escalation: `assignRole` refuses your own account, the last Super Admin cannot be demoted or deactivated.

Actions or methods without a (sufficient) server-side permission check:

| # | Gap | Evidence | Severity |
|---|---|---|---|
| R1 | Staff are matched by NAME in `authorise` and invite did not check names: two accounts with one name could act with the first one's role. FIXED in the admin PR (invite refuses duplicate names, `authorise` refuses an ambiguous name). Live data has one staff member, so nothing is locked out. | `service.ts` `authorise`, `inviteStaff` | Medium |
| R2 | The 16 read methods that include `overview` in `READ_MODULES` are open to every role (every role has the Overview). They include `listAudit` (audit trail), `listStaff` (names, emails, roles), `listTickets`, `listCustomers` (masked), `listSettlements`, `listOrders`. A Read-only Auditor, Analyst or Engineer can read tickets and settlements without holding that module. | `authz.ts` `READ_MODULES`; `roles.ts` | Medium |
| R3 | Engineer role is "no customer or financial data" (PRD, `roles.ts` summary) but reaches orders, masked customers, tickets and settlements through R2. | same | Medium |
| R4 | Reads are module-level only: there is no per-action "view", so a role that opens Orders can read all orders (no city or vendor scope, PRD 17.3 "view" vs "export"). `export.reports` is logged only where the screen calls `logReportExport` (the server cannot see the screen export). | `rpc/route.ts:106`; `Analytics.tsx` | Low |
| R5 | Step-up is not required for `adjustLedger`, `createOffer`, `updateOffer`, flash sales, `publishHomeDraft`, `publishThemeDraft` (known, owner decision A5 in `ADMIN-KNOWN-ISSUES-AND-NEXT.md`). | `rpc/route.ts:39,43` | Medium (owner decision) |
| R6 | Rate limits, the daily budget and the call queue are per server instance (known). | `rpc/route.ts` | Low |
| R7 | No multi-factor sign-in (PRD 17.4, 26). | `service.ts` `mfaRequired: false` | Medium |
| R8 | `acceptOffer` (the vendor app method) is listed as not callable from the browser; fine. `OPEN_METHODS` `authenticate` and `confirmPassword` have no `READ_MODULES` entry and are blocked from the rpc route. | `authz.ts` | none |

## 4. Fixes made (with tests)

Admin PR (`admin-connect-audit`):
1. Staff names must be unique (R1). `inviteStaff` refuses a name already used by another account (case and spaces ignored);
   `authorise` refuses a call whose name matches more than one account instead of using the first. Test:
   `src/server/staffNames.test.ts`, added to `scripts/test.mjs` (`npm test`: 699 pass, typecheck clean).

Shop PR (`audit-admin-connect`):
1. A restricted customer cannot place an order (admin Customers, Restrict had no reader). New pure rule
   `lib/shop/restriction.ts` (overlay `admin_customers/{uid}.restricted` wins, else `users/{uid}.restricted`), used at the start of
   `placeOrderCore` (`lib/shop/orderCore.ts`), so app, website and the subscription run are all covered. Refusal: HTTP 403, code
   `ACCOUNT_RESTRICTED`, message "Orders are paused on this account. Please contact GlowVai support for help." Browsing, sign-in
   and support tickets are unchanged. Cost: one batched read of two documents per order attempt. The customer app shows the server
   message for an unknown 403 (`GLOW VAI USER/src/features/checkout/orderAttempt.ts`, final branch). Tests:
   `__tests__/admin-connect/restriction.test.ts` (8 tests), script `npm run test:admin-connect`, chained first in `npm test`.
   Note: the rest of `npm test` already fails on `main` here because `scripts/test-email-analytics.ts` needs
   `UNSUBSCRIBE_SECRET`; that is not caused by this PR.

## 5. Open gaps, ranked, with rough size

Sizes: S under a day, M 1 to 3 days, L over 3 days.

1. Vendor payouts are dead (M). The admin never creates `admin_settlements` and there is no writer for
   `admin_config/financeSettings.commissionPercent`. Needs a commission setting (Finance settings screen) and settlement creation
   from delivered orders, then the vendor app shows real numbers. Money logic: owner sign-off first.
2. Service Areas / accepting orders have no effect (M to L). Make the shop checkout (`placeOrderCore`) and vendor offer routing
   read `admin_serviceAreas` (pincode, accepting flag) next to `pricing-rules.mjs`. Touches delivery fee and serviceability rules.
3. Admin inventory is not the real stock (L). Re-base Inventory and Catalogue listings on `products.stock` and
   `vendors/*/vendorInventory`; today the module is admin-only and empty.
4. Pickup and ready-for-pickup are admin-only (M). Admin `markReadyForPickup`, pickup token and `markOutForDelivery` do not move
   the shop `status`; the vendor and rider flows own it. Either make the admin actions write `status` through the same
   transitions or remove them from the admin; do not run two sources of truth.
5. Vendor profile overlay fields not read (S to M): map admin `hours` and `serviceArea` onto `operatingHours` and
   `servicePincodes` in `lib/vendor/state.ts`, and read `kycStatus` / documents verdicts. Needs the admin to write the same shape.
6. Suspended vendors can still change stock, see payouts and file product requests (S): inventory, returns, payouts and
   product-request routes check only `approved`; use `canOperate` for the write routes (the comment at
   `app/api/vendor/inventory/route.ts:59` already says so).
7. Read exposure through `overview` (R2, R3) (S to M): give the Overview its own small summary method, then drop `overview` from the
   sensitive reads; fixes the Engineer rule too.
8. Maintenance mode is a display only (S): refuse `placeOrderCore` while `siteContent/homeLayout.maintenance.on` is set, if the owner
   wants "shop switched off" to mean no orders.
9. Privacy deletion only changes a status (M to L): completing a deletion should anonymise `users`, tickets and scans in the shop
   collections, with the retained financial records, to meet PRD 11.
10. Product requests from vendors have no admin screen (M): `productRequests` has no reader in the admin (0 documents today).
11. Skin controls (models, rules, reprocess) not connected to the scan service (L, lives in the CNN repo); feature flags and
    integration switches have no consumer (M); Notifications campaigns, SMS, email not built (L).
12. No minimum-app-version or force-update check in the apps (S to M).
13. Step-up for ledger, offers, flash sales, banner and theme publish (S) and multi-factor sign-in (M): owner decisions.
14. Customer profile corrections made in the console are saved as an overlay that the shop profile route does not read (S).
15. Product list cache in the customer app is 1 hour (S): consider a version stamp from `/api/shop/config`.

## 6. Not verified

- Nothing was exercised end to end with live orders, vendors, customers or restricted accounts: those collections are empty.
- The vendor mobile app (`GLOW VAI VENDOR`) was not opened; only its backend routes were read.
- Firestore security rules were not read (could not confirm whether a customer can write `restricted` on their own `users`
  document from the client; the fix lets an admin overlay value win either way).
- The deployed shop and admin builds were not compared with the branches; the customer app was read only, not run.
- Theme coverage beyond the browse and home screens in the app, and the questions screen, were not traced.
