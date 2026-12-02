# E2E gap fixes (December 2026)

Closes the six open failures of `docs/E2E-VERIFICATION-A-2026-12.md`. Two pull requests: the shop (this repo, branch
`fix-e2e-gaps-shop`) and the Super Admin console (`fix-e2e-gaps-admin2`). Everything was run against LOCAL emulators only
(Firestore 8083, Auth 9299, shop 3251, admin 3252); the live project `glowvai-38bde` was never touched. The harness ports can now
be moved with `E2E_FS_PORT`, `E2E_AUTH_PORT`, `E2E_SHOP_PORT`, `E2E_ADMIN_PORT` (defaults unchanged).

Last full run: see the table at the end. The three NOT RUN checks (5.14, 8.13, 11.7) need Razorpay or FCM and are unchanged.

## Gap 1: referral reward on delivery (check 8.11 now PASS)

What changed. The reward was only reachable through the signed route, which nothing called. It is now granted from every
delivery path, always through the existing `grantReferralRewards` (one reward per referred friend, coins written through the
ledger, same rate limits):

- Rider code delivery (`lib/rider/deliveries.ts`, `completeWithCode`) calls `grantOnDelivered` after the order is DELIVERED. It never fails the delivery.
- Admin delivered step (admin repo, `adminStore.applyShopOrderMarks`) posts to the signed route `/api/shop/internal/growth/referral-rewards`.
- Catch-up: `reconcileReferralRewards` runs when a customer opens `GET /api/shop/coins` or `GET /api/shop/referral`. It rewards
  the customer's own pending code and up to 5 waiting friends whose order is delivered. This covers apps that write the order directly.

Files: `lib/shop/growth/referrals.ts`, `app/api/shop/coins/route.ts`, `app/api/shop/referral/route.ts`, `lib/rider/deliveries.ts`.
Tests: `__tests__/growth/referrals.test.ts` (4 new). Visible in the shop wallet (coins history) and in admin Referrals and Coins (same ledger).
Limitation: the vendor app has no delivery step; the reward is granted when the friend or referrer next opens the coins or referral page if no delivery path called it first.

## Gap 2: privacy deletion erases data (checks 2.12 PASS; new 2.13, 2.14, 2.15 PASS)

What changed. Completing a deletion request in the admin now first calls the new signed shop route
`POST /api/shop/internal/privacy/erase` (same signing as the refund route). Only when it succeeds is the request marked COMPLETED,
with the tombstone id and counts stored on the request and in the admin audit entry. If the shop refuses or cannot be reached,
the request stays PROCESSING and nothing is marked done.

Erased by the shop (`lib/shop/privacy/erasure.ts`, rules in `erasureRules.ts`):
- `users/{uid}` and all its subcollections (addresses, wishlist, activity, devices, notifications, push tokens, payment-method refs), wallet and ledger, referral link, referral codes owned, subscriptions, the admin overlay `admin_customers/{uid}`, scans owned by the uid (documents, including photo fields), and the Firebase Auth user.
- Anonymised, kept: orders (name, phone, email, street address, landmark, area, location, delivery code removed; owner id replaced by an unlinkable tag; items, amounts, payment, status, dates, city and pincode kept), returns (owner tag, note cleared), support tickets (contact fields removed, owner tag), reviews and questions (author shown as "Former customer"; the review document is re-keyed because its id contained the uid).
- Refused with a clear reason (HTTP 409 `ORDER_IN_PROGRESS`) while any order is not DELIVERED, CANCELLED or VENDOR_REJECTED (staff overlay counts).
- Idempotent: a tombstone `privacyErasures/{uidTag}` (one-way tag, date, actor, counts, list of kept records; no uid) is written last. A repeat call returns `alreadyErased`.

Files (shop): `lib/shop/privacy/erasure.ts`, `lib/shop/privacy/erasureRules.ts`, `app/api/shop/internal/privacy/erase/route.ts`, `docs/BACKEND-RULES.md`.
Files (admin): `src/server/privacyIo.ts`, `src/server/shopMethods.ts`.
Tests: `__tests__/admin-connect/erasure-rules.test.ts`, admin `src/server/privacyErase.test.ts`; emulator checks 2.11 to 2.15.
Limitations: Razorpay customer records, coin top-up records, and gift-card purchase records are kept or not touched (payment records); a customer's open return requests do not block erasure (only orders do); order `events` text and admin order notes are not scrubbed; images stored outside the scan documents (for example a storage bucket) are not deleted because none are referenced from these documents. The Auth delete is the last step; if it fails the request can be retried.

## Gap 3: role permissions on reads (check 13.6 PASS; new 13.6b PASS)

What changed (admin). `overview` is removed from the 16 read methods that every role could reach through it: `listStaff`,
`getDailyMetrics`, `listOrders`, `listRiders`, `listVendors`, `listProducts`, `listInventory`, `listCustomers`, `listTickets`,
`listSettlements`, `listSkinJobs`, `listServiceAreas`, `listOpsIncidents`, `listIntegrations`, `listAudit`, `customerOpsSummary`.
Each now needs one of its own modules (`READ_MODULES` in `src/data/authz.ts`; `canReadMethod` is the single rule used by the rpc route and the Overview).
`listSettlements` also lost `vendors`. `customerOpsSummary` needs reviews, returns or subscriptions. The Overview screen asks only for the reads its role may make, hides the figures, setup items and panels it cannot read, so it still works for every role.
Files: `src/data/authz.ts`, `src/app/api/admin/rpc/route.ts`, `src/screens/Overview.tsx`. Tests: `src/data/readPermissions.test.ts` (matrix of all roles by all 16 methods), `permissions.test.ts` updated.
Limitation: roles that hold the Analytics module (Analyst, Auditor, Skin/AI Ops, Finance) still read tickets, settlements and customers because the Analytics reports use them; the Engineer and Support Executive no longer read settlements, the audit trail (Support) or orders, customers, tickets (Engineer).

## Gap 4: pickup and out-for-delivery reach the shop (check 4.15 PASS)

What changed (admin). A staff move to READY_FOR_PICKUP, OUT_FOR_DELIVERY or DELIVERED now sets the shop order `status` (plus
`outForDeliveryAt` / `deliveredAt` and one timeline event), forward only along PACKED, READY_FOR_PICKUP, OUT_FOR_DELIVERY, DELIVERED
(rules in `src/server/shopOrderMirror.ts`, the same table as `lib/vendor/fulfilment.ts` and `lib/rider/rules.ts`). An order the vendor has not packed (before PACKED) is not moved to READY (the vendor marks packed and ready themselves); a repeat, a step back or a cancelled order writes nothing.
Files: `src/server/shopOrderMirror.ts`, `src/server/adminStore.ts`. Tests: `src/server/shopOrderMirror.test.ts`.
Limitation: the mirror is a direct write by the admin server (same as the cancel mirror), not a call to a shop route.

## Gap 5: overlapping flash sales (check 7.16 PASS, rewritten)

What changed. `bestSaleFor` picks the best sale a customer can use now: live, units left in the sale, units left for the customer;
lowest sale price wins, ties go to the earlier end, then the lower id. Used for order pricing and the cart quote (`applyFlashSales`) and for the public listing (`/api/shop/flash-sales`), which now lists a product under one sale only. The old 7.16 expected the first document id to win; it now checks the new rule (700 first, then 800 once the single unit is gone, and the listing follows).
Files: `lib/shop/flashSales.ts`, `lib/shop/flashPricing.ts`, `app/api/shop/flash-sales/route.ts`. Tests: `__tests__/shop/flashSales.test.ts` (2 new).
Limitation: the listing does not know the per-customer limit (public route), so it shows the best sale by stock only.

## Gap 6: admin profile corrections reach the customer (check 2.7 PASS)

What changed. `GET /api/shop/profile` returns the corrected name, email, city and address (overlay `admin_customers/{uid}` first, then `users/{uid}`), so the website and the customer app (same API) agree with the admin. Rule for a later edit by the customer: saving the profile writes the customer's values and removes the overlay fields they replace (name and email always; address and city when an address is sent). New orders carry `accountName` (the corrected profile name).
Files: `lib/shop/profileOverlay.ts`, `app/api/shop/profile/route.ts`, `lib/shop/orderCore.ts`. Tests: `__tests__/admin-connect/profile-overlay.test.ts`.
Limitation: the order's delivery name (`customerName`, recipient) stays as typed or saved with the address; only `accountName` follows the profile. The shop does not write the correction into `users/{uid}`.

## Test commands and results

- Shop: `npx tsc --noEmit` clean. `npm test` 192 passed, 0 failed (UNSUBSCRIBE_SECRET set). The wider `__tests__/**` run has 10 failures that also fail on the untouched base (designer and home style tests, `docs/BACKEND-RULES.md lists every route`, and others); none is caused by these changes.
- Admin: `npm test` 716 passed, 0 failed; `npx tsc --noEmit` clean.
- E2E: `node scripts/e2e/run.mjs` (ports above, `E2E_ADMIN_DIR` set).
- Final full e2e run: 143 PASS, 0 FAIL, 3 NOT RUN (5.14, 8.13, 11.7: Razorpay and FCM). Checks flipped or added: 2.7, 2.11 to 2.15, 4.15, 7.16 (rewritten), 8.11, 13.6, 13.6b.
