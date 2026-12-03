# E2E gap fixes, round 2 (December 2026)

Closes the operations gaps ranked in `docs/E2E-VERIFICATION-B-2026-12.md`. Two pull requests: the shop (this repo, branch
`fix-e2e-gaps2-shop`) and the Super Admin console (`fix-e2e-gaps2-admin`). Everything was run against LOCAL emulators only
(Firestore 8084, Auth 9399, shop 3261, admin 3262, project `demo-glowvai-e2e-b`); the live project `glowvai-38bde` was never touched.
The e2e-b harness ports can now be moved with `E2E_FS_PORT`, `E2E_AUTH_PORT`, `E2E_SHOP_PORT`, `E2E_ADMIN_PORT`, `E2E_HUB_PORT`,
`E2E_LOG_PORT` (defaults unchanged); the harness shop runs with `SERVICE_AREA_CACHE_MS=300` and `MAINTENANCE_CACHE_MS=300`
(production defaults 30 s and 10 s).

Status per gap: 1 done, 2 done, 3 done, 4 done, 5 done, 6 done, 7 done, 8 NOT done (stretch, sized below).

## Gap 1: the delivery code is reachable (checks 3.20a to 3.20d, 3.20b PASS)

Change. New rider route `POST /api/rider/deliveries/[orderId]/arrived` (`markArrived` in `lib/rider/deliveries.ts`). The assigned
partner of an order that is OUT_FOR_DELIVERY (not cancelled) sets `orders.riderArrivedAt` once, with one timeline event and a
`riderAudit` entry; a repeat changes nothing. The rider page has an "I have arrived" button (same button style as the cash button).
The customer's tracking already derived stage 8 from `riderArrivedAt`, and the code route returns the code only at stage 8, so the
customer sees the code only after arrival (before: `{available:false}`). Limit: the arrival is the partner's tap; it is not derived
from the location post (a location near the drop point does not set it).
Files: `lib/rider/deliveries.ts`, `app/api/rider/deliveries/[orderId]/arrived/route.ts`, `app/rider/RiderApp.tsx`, `docs/BACKEND-RULES.md`.
Tests: `__tests__/rider/arrived.test.ts`. E2E: m03 3.20a (no code before), 3.20c (arrival sets the field), 3.20d (repeat harmless), 3.20b (code visible after).

## Gap 2: Service Areas now decide (checks 6.07, 6.07b, 6.08, 6.10, 6.13 PASS)

Change (shop). `lib/shop/serviceAreas.ts` reads `admin_serviceAreas` (30 s cache). Rule: no configured area at all = serviceable as
today. Otherwise a pincode that no area covers is refused (409 `NOT_SERVICEABLE`, "We do not deliver to this pincode yet."), and a
covered pincode is served only while one covering area is open (accepting, not suspended, not on holiday today in IST, inside its
hours; blank or unreadable hours mean no time limit). The check runs inside `placeOrderCore`, so the website, the app and the
subscription run all obey it. New public route `GET /api/shop/serviceability?pincode=` (IP limit 60/min) returns the same verdict.
If the areas cannot be read, the order is allowed (fail open, logged).
Vendor offers: a store assigned to admin areas (the staff-edited "service area" of the vendor, naming configured areas) sees an
offer only when the order pincode is in one of those areas and the area is open (`offerBlock` returns `AREA`); the existing
pincode match stays. A store with no assigned configured area is unchanged.
Files: `lib/shop/serviceAreas.ts`, `lib/shop/orderCore.ts`, `app/api/shop/serviceability/route.ts`, `lib/vendor/state.ts`, `lib/vendor/orders.ts`, `lib/vendor/store.ts`.
Tests: `__tests__/e2e-b/gaps2.test.ts`. Limits: an area staff create starts closed, so creating the first area closes every other
pincode until areas are set up; an order already placed is not cancelled when an area is paused; the vendor area restriction is
covered by unit tests, not by an e2e check (6.09 is INFO).

## Gap 3: admin re-offer and retry work on real shop orders (checks 2.31, 2.32, 2.33 PASS; new 2.32b, 2.33b, 2.33c)

Cause. The admin ran re-offer on its in-memory model: a shop order's admin status is CREATED (not re-offerable), its service area
was empty ("Orders are paused in ."), shop vendors have no capabilities, and it wrote only an overlay the vendor API never reads.
Change (admin). Shop orders now carry `shop` and `pincode`. `reofferOrder` and `retryMatching` on a shop order (`src/server/shopReoffer.ts`)
require the order to be waiting for a store (CREATED), the pincode to be covered by an open admin area (when areas exist), and a
target store that is approved, active, online and serves the pincode. They then write the shop order's `dispatch`
(`adminStore.applyShopReoffers`, one transaction, only while the order is still PLACED with no vendor): `declinedBy` cleared (retry: all;
re-offer: the target), `reoffered`, `reofferedAt`, `reofferedBy`, one timeline event. A re-offer to one store also sets
`dispatch.targetVendorUid` and `targetUntil` (15 minutes); the shop's vendor offer rule (`offerBlock`, new `TARGETED`) shows the order
only to that store until then. Decline history is kept.
Files (admin): `src/server/shopReoffer.ts`, `src/server/service.ts`, `src/server/adminStore.ts`, `src/data/sourceAdapters.ts`, `src/types.ts`. Shop: `lib/vendor/orders.ts`.
Tests: admin `src/server/shopReoffer.test.ts`; shop `__tests__/e2e-b/gaps2.test.ts`. Limits: an order a store has already accepted is not
re-offered (cancel it, or the store declines); there is no push notification on re-offer (the vendor app sees it when it next polls
`/orders`); the in-memory stock reservation model is not used for shop orders (the store checks its own stock on accept).

## Gap 4: step-up on money and publish actions (checks 8.04, 8.19, 9.21 PASS)

Change (admin). `createOffer, updateOffer, setOfferEnabled, createFlashSale, updateFlashSale, setFlashSaleEnabled, adjustLedger,
publishHomeDraft, publishThemeDraft, savePreset, loadHistoryIntoDraft` are in `STEP_UP_METHODS` of the rpc route. The screens for
these had no prompt, so a shared one was added: `remoteCall` asks the Layout's dialog (the existing `StepUpForm`, existing dialog
classes) once when the server answers `STEP_UP_REQUIRED` for one of these methods, then repeats the call (`src/data/stepUpPrompt.ts`,
`src/data/remoteApi.ts`, `src/components/Layout.tsx`). Older methods keep their own screen prompts.
Tests: `src/data/gaps2.test.ts`. Limit: the dialog was not exercised in a browser (no UI run).

## Gap 5: maintenance mode refuses new orders (checks 8.33 PASS; new 8.33b)

Change (shop). `lib/shop/maintenance.ts` reads `siteContent/homeLayout.maintenance` with the layout API's own reader
(`readMaintenance`, 10 s cache). While enabled, `POST /api/shop/orders`, `POST /api/shop/wallet/topup` and
`POST /api/shop/gift-cards/purchase` answer 503 `MAINTENANCE` with the saved message. Not blocked on purpose: replays of an
Idempotency-Key order, Razorpay verify and webhook (money may already be taken), vendor accept and the rider routes, the admin, and
the staff preview. `until` is display only (staff switch maintenance off). Tests: `__tests__/e2e-b/gaps2.test.ts`.

## Gap 6: alerts and search need a module (check 9.62 PASS)

Change (admin). `listAlerts` and `globalSearch` no longer list `*`. Search needs one of the searchable modules and the route already
filters results to the role's modules. Alerts need one of the alert modules and the route passes the caller's modules, so each alert
kind is returned only to roles that open its module (`ALERT_MODULES`: ORDER orders or vendors; DELIVERY delivery or orders; INVENTORY
inventory or products; FINANCE finance; SUPPORT support; SYSTEM integrations, settings or audit). Files: `src/data/authz.ts`,
`src/server/service.ts`, `src/app/api/admin/rpc/route.ts`. Tests: `src/data/gaps2.test.ts`, `src/data/readPermissions.test.ts`.
Limit: the list that `setAlertStatus` returns is not filtered.

## Gap 7: the admin vendor profile reaches the vendor API (check 1.49 PASS)

Change (shop). The vendor API applies the admin overlay for `hours` ("HH:MM to HH:MM" replaces open and close time) and
`serviceArea` (a list of 6-digit pincodes replaces the store's service pincodes; names of configured admin service areas restrict
offers, see gap 2). Used by `/api/vendor/me`, the application view and the offer rules. Files: `lib/vendor/state.ts`, `lib/vendor/store.ts`.
Tests: `__tests__/e2e-b/gaps2.test.ts`. Cache window: the vendor API keeps a vendor record for 30 s per server instance, so an admin
edit shows within 30 s (admin read cache: up to 60 s). The vendor's own application document is not edited; the overlay wins on read.

## Gap 8: inventory (NOT done)

Not started; it is larger than the safe margin of this round. What remains (size L, over 3 days): the admin Inventory module keeps its
own in-memory records (`admin_inventory`, per vendor and SKU, with reserved, blocked, damaged and expired buckets). To connect it:
(1) read `vendors/{uid}/vendorInventory/{productId}` (`stock`, `isAvailable`) and `products.stock` (and variant stock) into the
inventory list through an adapter, like orders and vendors; (2) make `adjustStock` write `vendorInventory.stock` (increment, same
fields the vendor app and the order accept route read) and `products.stock` with `stockUpdatedAt`, in a transaction, with the reason
and actor in the audit and the movement history; (3) decide how admin-only buckets (blocked, damaged, expired) map, since the shop
has only `stock`; (4) keep the cancel release logic consistent. Checks still FAIL: 5.02, 5.04, 5.05.

## Checks flipped to PASS

3.20b (and new 3.20a, 3.20c, 3.20d), 6.07, 6.08, 6.10 (new 6.07b, 6.13), 2.31, 2.32, 2.33 (new 2.32b, 2.33b, 2.33c), 8.04, 8.19, 9.21,
8.33 (new 8.33b), 9.62, 1.49. See the run results below for the full list of what still fails.

## Still failing after this round (not in this brief)

2.24, 2.25, 2.27, 3.16 (admin pickup workflow versus shop status; rank 1 of the earlier list; the admin overlay `PICKED_UP` masks the
real shop status), 5.02 / 5.04 / 5.05 (gap 8), 7.07, 9.60, 9.61, 10.16 (role reads through Overview, partly fixed by the previous
round), 11.04 (GMV counts cancelled orders, owner decision), 11.10 (feature flags). See `results/results.md` of the last run.

## Test commands and results

- Shop: `npx tsc --noEmit` clean. `npm test` 21 passed (UNSUBSCRIBE_SECRET set). `npm run test:account-setup` 99 passed. Vendor scripts: `test:vendor` 59, `test:vendor-web` 114, `test:vendor-remaining` 76, plus `test:rider` 56, `test:tracking` 106, `test:e2e-b` 14 (includes the new gaps2 tests), `test:stock` 19; all passed.
- Admin: `npx tsc --noEmit` clean. `npm test` 723 passed, 0 failed (new: `shopReoffer.test.ts`, `gaps2.test.ts`; `readPermissions.test.ts` updated).
- E2E-b (`node scripts/e2e-b/run.mjs`): 265 PASS, 11 FAIL, 19 INFO, 1 SKIP (before this round: 238 PASS, 29 FAIL). The 11 FAIL: 2.24, 2.25, 2.27, 3.16, 5.02, 5.04, 5.05, 7.07, 9.60, 11.04, 11.10.
- E2E-a (`node scripts/e2e/run.mjs`): 143 PASS, 0 FAIL, 3 NOT RUN (Razorpay and FCM). Module 7 now confirms the password first (`stepUp`) because offers and flash sales need it; that is the only harness change.
- Harness changes (e2e-b): ports from `E2E_*_PORT`, emulator config written per run, short caches, rider origin follows the shop port, the checks listed above were rewritten or added, m06 deletes its areas at the end (the shop refuses uncovered pincodes while any area exists), m08 locks the step-up after publishing the theme.
