# E2E verification B: Super Admin connected to shop, vendor backend, rider and customer app (2 Dec 2026)

Scope: the half of the Super Admin sections named in the brief (Vendors, Orders to vendors, Delivery partners, Catalogue,
Inventory, Service Areas, Skin Analysis, Homepage Designer, Team and Permissions, Audit log, Overview / Analytics /
Integrations / App downloads / backup). Another agent covers the other half.

This replaces "the code path exists" (the earlier `docs/CONNECTION-AUDIT-2026-12.md`) with **executed tests**: every check
below is a real HTTP call against a running shop (Next.js 16, port 3241) and a running admin console (Next.js 15, port
3242), both on **local Firebase emulators only** (project `demo-glowvai-e2e-b`; the live project `glowvai-38bde` was never
touched). The harness is `scripts/e2e-b/` (one command: `node scripts/e2e-b/run.mjs`, see its README). It signs in 11 real
staff accounts (one per role) over `/api/auth/login`, calls the real `POST /api/admin/rpc`, registers vendors with Firebase
email + password, signs customers in with emulator phone verification, and drives `/api/shop/*`, `/api/vendor/*` and
`/api/rider/*`.

Run on 2 Dec 2026 from clean emulators: **287 checks, 238 PASS, 29 FAIL, 19 INFO, 1 SKIP.** A FAIL is a real defect or a gap
the earlier audit named and this run confirmed (marked "known gap" in the tables). INFO records an observation with no pass
or fail. SKIP says why a check could not run.

Branches: shop `e2e-b-shop` (this repo), admin `e2e-b-admin` (`GLOWVAI-ADMIN-CONSOLE`, same document copied there).

## 1. Result per module

| # | Module | Checks | PASS | FAIL | SKIP/INFO | Verdict |
|---|---|---|---|---|---|---|
| 1 | Vendors | 50 | 45 | 1 | 4 INFO | CONNECTED for application, review, approve, reject, documents, suspend, pause, reactivate. One gap: the admin profile edit (hours, service area) does not reach the vendor. One bug found and fixed (suspended vendor could still change stock and file product requests). |
| 2 | Orders to vendors | 38 | 28 | 9 | 1 INFO | PARTIAL. Customer order, pincode matching, atomic accept, pack, ready, admin status mirror and admin cancel all work. Admin ready-for-pickup, pickup token, out-for-delivery, re-offer and retry do not reach the shop or the vendor (quantified in 2.1). |
| 3 | Delivery partners | 28 | 26 | 2 | 0 | CONNECTED for create, PIN sign-in, assignment, rider list, start, code, delivery, deactivation. Two gaps: admin out-for-delivery does not move the shop order; the customer can never see the delivery code (nothing sets `riderArrivedAt`). |
| 4 | Catalogue | 25 | 24 | 0 | 1 SKIP | CONNECTED for product add, edit, hide, price and name at order time, stock refusal, vendor inventory, website product page. SKU mapping and price anomalies work but only on admin-only data. |
| 5 | Inventory | 10 | 7 | 3 | 0 | NOT CONNECTED (confirmed). Admin adjustments change only the admin record. |
| 6 | Service Areas | 12 | 8 | 3 | 1 INFO | NOT CONNECTED (confirmed). The shop took orders for a paused area and for an uncovered pincode. |
| 7 | Skin Analysis | 9 | 7 | 1 | 1 INFO | CONNECTED (read only). Seeded scans show; no image field is read; controls are not connected (known). |
| 8 | Homepage Designer | 36 | 33 | 3 | 0 | CONNECTED. Draft, publish, preview token, presets, history rollback, maintenance display all verified against `/api/shop/home`, `/layout`, `/theme`. Gaps: no step-up on banner/theme publish, maintenance does not stop orders. |
| 9 | Team and Permissions | 41 | 26 | 4 | 11 INFO | Server matches its own tables on all 2,321 method x role calls (0 mismatches). Read exposure through Overview confirmed (16 methods, plus 2 open to any staff). |
| 10 | Audit log | 17 | 16 | 1 | 0 | CONNECTED. Right actor on every mutation, spoofed actor names ignored, refusals kept. One exposure (Support reads the trail through Overview). |
| 11 | Overview, Analytics, Integrations, App downloads, backup | 21 | 18 | 2 | 1 INFO | Figures match the seed. GMV counts cancelled orders; feature flags have none to set; health, downloads and backup behave and are guarded. |

(Counts are from `scripts/e2e-b/results/results.json`; the tables in section 6 list every check.)

## 2. What the run proves, and quantifies

### 2.1 Admin pickup, ready and out-for-delivery versus the shop status (the previous audit said they do not propagate: confirmed)

One order was taken through the real flow (customer order, V accepts, V packs). The three admin actions were then run in
order on the packed order: `markReadyForPickup` (issues a pickup token), `verifyPickupToken`, `markOutForDelivery`.

| Observed after the three admin actions | Value |
|---|---|
| Shop `orders.status` | still `PACKED` (0 of 3 actions changed it) |
| Events added to the shop order | 0 |
| Customer `/api/shop/orders` status | `PACKED` |
| Vendor app order status | `PACKED` |
| Admin Orders screen | shows `READY_FOR_PICKUP`, then `PICKED_UP` (from the admin overlay) |
| `markOutForDelivery` | refused ("Give the order to a delivery partner before it goes out.") |

Then the vendor pressed "ready" (the route that owns the status): the shop moved to `READY_FOR_PICKUP`, but **the admin kept
showing `PICKED_UP`** because the overlay `fulfilment` wins over the shop status. So the admin can show a status the order
does not have. Where the shop does own the transition it works: the rider "start" moved the shop to `OUT_FOR_DELIVERY` and
the admin, customer and vendor timeline all followed. The admin's own pickup token is never used by the rider (the rider
uses the customer's 4-digit delivery code).

### 2.2 Re-offer and retry matching (dead for real orders)

`reofferOrder` accepts only orders in the admin state OFFERING, and the shop never writes that state (a placed order is
`CREATED`), so it is refused ("Re-offers are allowed only before preparation starts"). `retryMatching` fails with "Orders
are paused in ." because shop orders carry no service area. Neither writes anything the vendor offer pool reads. The vendor
side works without the admin: decline removes the order for that vendor only, others still see it.

### 2.3 Vendor lifecycle (works), with its delay

Approval and suspension reach the vendor API after at most the 30 s per-instance cache (measured: approval visible after
28 s; an immediate read still showed `SUBMITTED`). Admin approval has three gates that worked as designed: KYC must be
verified, KYC cannot be verified while a document (Bank proof) is missing, reject needs a reason. The admin KYC field starts
`NOT_STARTED` for every vendor because the vendor app never records KYC (adapter hard-codes it).

What a suspended vendor can do (measured, after the fix in section 4): cannot go online,
cannot change stock (403), cannot file product requests (403); can still **read** its orders, payouts and returns (kept: it
needs to see what it is owed). A paused vendor can still edit stock (by design).

### 2.4 Catalogue, stock and hidden products

Edit 800 to 650 and the name: the next order was priced at 650 with the new name; the website `/product/{id}` page showed the
new name. Hidden (and seeded-HIDDEN) products are refused at order time (409) and a vendor cannot stock them
(`PRODUCT_NOT_PUBLISHED`). Stock: ordering more than the platform stock is refused (`OUT_OF_STOCK`); the order decrements
`products.stock`; an admin edit leaves stock and status alone. There is **no `/api/shop/products` route** (404): the apps
read Firestore products directly, so that check was skipped (not testable over HTTP).

### 2.5 Inventory and Service Areas (confirmed not connected)

Admin `adjustStock +10` changed only `admin_inventory` (50 to 60). Platform stock stayed 20 and the vendor's stock line
stayed 7. The admin list holds only the admin records; it shows neither real stock. A paused admin area (and an uncovered
pincode 999999) did not stop the shop taking an order (both returned 200), and vendor offers ignore areas (pincode list
only). `previewServiceability` correctly says "paused" but nothing consults it.

### 2.6 Delivery partners (works), one real defect

Partner created in admin gets a shop `deliveryPartners/{id}` with only hashes (no plain phone or PIN); the weak PIN `123456`
is refused; the rider signs in with phone + PIN (`RIDER_SESSION_SECRET` set to a test value), sees the assignment in
`/api/rider/deliveries` without customer name, phone or address, starts it (shop `OUT_FOR_DELIVERY`), and a deactivated
partner loses access on the next call. **Defect:** the customer's delivery code is shown only at tracking stage 8, which
needs `orders.riderArrivedAt`, and no code in the shop writes that field (grep). The check "customer can see the code after
the rider shares a location" fails. To finish the delivery in the test, the field was set directly in the emulator (a
simulated step, marked in `m03-delivery.mjs`); after that the wrong code was refused, the right code delivered the order,
and admin and customer saw DELIVERED.

### 2.7 Team and permissions: the matrix

`dump-authz.mts` reads the permission tables from the admin source; `m09` then called **every one of the 211 browser-callable
methods (214 minus `authenticate`, `confirmPassword`, `acceptOffer`) as each of the 11 roles** = 2,321 calls over HTTP, with
empty arguments, and classified each response as refused-for-permission or past the gate. Result: **0 mismatches** with
`src/data/authz.ts` + `src/config/roles.ts`, none throttled. Super Admin is refused nothing. Methods past the gate per role:

| Role | Past the gate (of 211) | Role | Past the gate (of 211) |
|---|---|---|---|
| Super Admin | 211 | Delivery Manager | 37 |
| Operations Manager | 65 | Skin / AI Operations | 28 |
| Vendor Manager | 36 | Analyst | 28 |
| Finance Manager | 48 | Read-only Auditor | 35 |
| Support Executive | 66 | Developer / Support Engineer | 31 |
| Inventory Manager | 46 | | |

PRD intent checks (PRD section 1 role summaries and 17.4): Analyst and Auditor change nothing except logging exports (PASS);
every step-up method answers `STEP_UP_REQUIRED` to every role first (187 calls), even to a role without the permission, so
the permission message appears only after the password check (harmless, noted).

**Confirmed audit finding R2:** 16 read methods are reachable by any role that has the Overview module, which is every role:
`customerOpsSummary, getDailyMetrics, listAudit, listCustomers, listIntegrations, listInventory, listOpsIncidents,
listOrders, listProducts, listRiders, listServiceAreas, listSettlements, listSkinJobs, listStaff, listTickets, listVendors`.
Two more are open to any active staff member by design (`*`): `listAlerts`, `globalSearch` (search is limited to the role's
modules by the route). Consequence (R3): the Developer / Support Engineer, described as "no customer or financial data",
passes the gate for `listStaff, listOrders, listCustomers, listTickets, listSettlements, listSkinJobs, listAudit,
customerOpsSummary`; the Support Executive reads the audit trail; Finance reads skin scans. Writes are tight: the Engineer's
only writes are the Integrations and incident methods.

**Step-up rules** (executed): refunds, payout approve/send/confirm, layout publish, maintenance, coins, wallet re-check,
privacy completion, team, role, session and approval-rule changes all demand a password confirmation within 5 minutes
(PASS). **Not required** for `createOffer, updateOffer, setOfferEnabled, createFlashSale, updateFlashSale,
setFlashSaleEnabled, adjustLedger, publishHomeDraft, publishThemeDraft, savePreset, loadHistoryIntoDraft` (known gap R5,
owner decision A5). Sign-in, deactivation (next call is 401), revoke sessions (old session 401), own-role change refused,
last Super Admin protected, duplicate names refused, invited accounts inactive with hashed password: all PASS.

### 2.8 Designer, audit, overview

All three publishable documents behave: a draft is invisible to customers; the preview token (signed, 403 when bad) shows the
draft; publish changes `/api/shop/theme` and `/layout`; a scheduled (future) banner is not served; history rollback and a
live seasonal preset (and switching it off) change the served theme at once. The preview URL points at `https://glowvai.in`
(the production host), so a preview of a draft from a local console opens the live host, which is expected in production only.
Maintenance on shows in `/home` and `/layout` but the shop still accepted an order (display only). Audit: every mutation
recorded the signed-in staff name and role even when the call carried a different actor ("Mallory Spoof"), refused attempts
are kept with outcome REJECTED, sign-ins and failed sign-ins are recorded without the email, entries live in `admin_audit`
and no rpc edits or deletes them. Overview figures: seeded 6 orders today (100..600) gave 6 orders, GMV 2100 and the status
counts 4 / 2 / 1; **GMV includes the cancelled order's 600** (owner decision whether GMV should exclude cancelled).

## 3. Larger failures, ranked (not fixed here)

Sizes: S under a day, M 1 to 3 days, L over 3 days.

| Rank | Failure | Evidence | Size |
|---|---|---|---|
| 1 | Admin pickup / ready / out-for-delivery is a second workflow that never reaches the shop, and its overlay `fulfilment` masks the real shop status (admin showed PICKED_UP while the order was READY_FOR_PICKUP) | 2.20 to 2.27, 3.16 | M (make the admin read the shop status and drop or route these actions through the shop transitions) |
| 2 | Customer delivery code unreachable (`riderArrivedAt` never written): the real delivery flow cannot finish as designed | 3.20b | S to M (an "arrived" rider action or derive arrival from the location post) |
| 3 | Service Areas have no effect on orders or vendor matching | 6.07 to 6.10 | M to L |
| 4 | Admin re-offer / retry cannot work on real orders, and write nothing the vendor reads | 2.31 to 2.33 | M |
| 5 | Inventory module is admin-only; shows neither platform nor vendor stock | 5.02 to 5.05 | L |
| 6 | Read exposure through Overview (16 methods) and the Engineer rule | 9.60 to 9.62, 10.16, 7.07 | S to M (give Overview its own summary method) |
| 7 | No password confirmation for offers, flash sales, ledger adjustment, banner / theme publish, presets, history load | 8.04, 8.19, 9.21 | S (owner decision A5) |
| 8 | Maintenance mode is display only | 8.33 | S (refuse `placeOrderCore` while on, if wanted) |
| 9 | Admin vendor profile edit (hours, service area) not read by the vendor; KYC never written by the vendor | 1.49, 1.08 | S to M |
| 10 | Feature flags have none to set and no consumer | 11.10 | M |
| 11 | GMV includes cancelled orders | 11.04 | S (owner decision) |

Also noted, not ranked: the vendor state cache makes an admin approval or suspension take up to 30 s to bite (measured 28 s;
whether a suspended vendor can accept inside that window was not tested); the admin read cache can show another app's change
up to 60 s late until an admin write; there is no `/api/shop/products` route.

## 4. Fixes made (small and clear, each with a unit test)

1. **Shop: a suspended vendor could still change stock and file product requests.** `inventory` (GET and PUT) and
   `product-requests` (POST) checked only `approved`, which a suspended vendor keeps; the route's own comment said suspended
   stores cannot. New `mayManageStore` (approved and not suspended) in `lib/vendor/state.ts`, used by those two routes;
   `operatingVendor` now carries `suspended`. Paused stores still manage stock (they finish accepted orders and restock), and
   suspended stores still read their own orders, payouts and returns. Test: `__tests__/e2e-b/suspended-vendor.test.ts`
   (`npm run test:e2e-b`, 4 tests). Before the fix the harness showed PUT /inventory 200 and POST /product-requests 200 for a
   suspended vendor; after it, both 403 (checks 1.41, 1.42).

No admin code was changed: the admin findings are design gaps (section 3), not small clear bugs, and the PRs for the admin
repo carry this document only.

## 5. What could not be verified (and why)

* **Real screens.** No browser was driven; the checks use the HTTP API the screens call. Overview tiles are checked through the
  data methods they read (`getDailyMetrics`, `listOrders`, `listCustomers`, `customerOpsSummary`), not the rendered React.
* **The vendor and customer mobile apps** were not run (only their backend routes). Customer-app caching (1 hour for
  products, 5 minutes for layout) was not exercised.
* **Online payment / Razorpay / refunds / wallet top-up:** no keys; every order is cash on delivery. Refund and payout
  methods were permission- and step-up-tested only (matrix), not run end to end (they call the shop's signed internal route
  and Razorpay).
* **Push notifications, SMS, email:** not sent (no FCM or provider).
* **Delivery code step:** the shop never reaches stage 8 (defect 2), so one field was set by hand in the emulator.
* **The matrix sends empty arguments.** It proves the permission gate, not that every allowed method works with real input.
* **Firestore security rules** were not exercised (the Admin SDK bypasses them) and the emulators do not model quotas, indexes
  or the 1 MiB document limit beyond what the code itself checks.
* **Concurrency beyond one race** (two vendors accepting at once) and load were not tested; rate limits are per instance.
* **Skin reprocess** is not connected to any scan service (INFO), so nothing could be run.

## 6. Every check

`PASS` = as expected. `FAIL` = defect, or a gap the earlier audit named (marked "known gap"). `SKIP` = could not run (reason
in evidence). `INFO` = observation. Evidence is truncated to 230 characters; the full text is in
`scripts/e2e-b/results/results.json`.

### M1 Vendors (45 pass, 1 fail, 0 skipped, 4 info)

| # | Check | Result | Evidence |
|---|---|---|---|
| 1.01 | Unverified vendor can call GET /me (state NO_APPLICATION) | PASS | status 200 state NO_APPLICATION |
| 1.02 | Unverified vendor refused on other routes (EMAIL_NOT_VERIFIED) | PASS | status 403 code EMAIL_NOT_VERIFIED |
| 1.03 | POST /api/vendor/application creates the application | PASS | statuses 200,200,200,200,200 |
| 1.04 | vendorApplications/VAPP-{uid} written with PENDING_APPROVAL | PASS | doc status PENDING_APPROVAL |
| 1.05 | Application keeps masked bank (IFSC masked, last 4 only), no full account | PASS | {"holderName":"Owner 1","bankName":"HDFC Bank","ifsc":"HDFC0••••34","accLast4":"1234"} |
| 1.06 | Admin Vendors queue lists the application (SUBMITTED) | PASS | status 200, row SUBMITTED |
| 1.07 | Admin row carries GST, registration, masked PAN and bank, service pincodes | PASS | {"gst":"29ABCDE1234F1Z5","pan":"••••••234F","pins":["560001","560034"]} |
| 1.08 | Admin KYC field starts NOT_STARTED (adapter hard-codes it; the vendor app never writes KYC) | PASS | kyc NOT_STARTED |
| 1.09 | Document checklist derived: GST present, licence present, Bank proof MISSING | PASS | {"GST certificate":"PRESENT","Shop licence":"PRESENT","Bank proof":"MISSING"} |
| 1.10 | Vendor /me shows SUBMITTED before any decision | PASS | SUBMITTED |
| 1.11 | Unapproved vendor refused on /inventory (NOT_APPROVED) | PASS | 403 NOT_APPROVED |
| 1.12 | Unapproved vendor cannot go online | PASS | 403 NOT_APPROVED |
| 1.13 | Approve refused while KYC not verified | PASS | KYC must be verified before approval. |
| 1.14 | KYC cannot be verified while Bank proof is missing | PASS | Cannot verify KYC while documents are missing: Bank proof. |
| 1.15 | startReview -> UNDER_REVIEW | PASS | UNDER_REVIEW |
| 1.16 | Document review: Bank proof marked PRESENT | PASS |  |
| 1.17 | setKyc VERIFIED works once documents are present | PASS |  |
| 1.18 | admin_vendors overlay stores kycStatus and documents | PASS | {"kyc":"VERIFIED","applicationStatus":"UNDER_REVIEW"} |
| 1.19 | decideApplication APPROVE -> APPROVED + ACTIVE | PASS | APPROVED/ACTIVE |
| 1.20 | Overlay admin_vendors/VAPP-{uid}: applicationStatus APPROVED, operationalStatus ACTIVE, overlayUpdatedAt set | PASS | {"a":"APPROVED","o":"ACTIVE","at":"2026-12-02T12:30:02.355Z"} |
| 1.21 | Reject needs a reason and sets REJECTED | PASS |  |
| 1.22 | Reject without a reason is refused | PASS | A reason is required for this action. |
| 1.23 | requestDocuments -> DOCUMENTS_REQUESTED | PASS |  |
| 1.24 | Vendors C and D approved through the same gates | PASS |   |
| 1.25 | Vendor /me right after approval (cache up to 30 s): record of staleness | INFO | state SUBMITTED (cache hit means stale) |
| 1.26 | Admin approval reaches the vendor API (/me APPROVED_ACTIVE, canOperate) | PASS | visible after 28s |
| 1.27 | Rejected vendor sees REJECTED with the staff reason | PASS | REJECTED / GST number does not match |
| 1.28 | Docs-requested vendor sees DOCUMENTS_REQUESTED + the missing list | PASS | {"s":"DOCUMENTS_REQUESTED","d":["Bank proof","PAN card"]} |
| 1.29 | Approved vendor: /inventory, /status online and /orders now allowed | PASS | inv 200 online 200 orders 200 |
| 1.30 | Approved vendor can set stock on a published product | PASS | 200  |
| 1.31 | Rejected vendor refused on /orders | PASS | 403 NOT_APPROVED |
| 1.32 | Rejected vendor may resubmit (back to SUBMITTED) | PASS | 200 SUBMITTED |
| 1.33 | Approved vendor application is locked (APPLICATION_LOCKED) | PASS | 409 APPLICATION_LOCKED |
| 1.34 | Admin suspend and pause accepted (reason required) | PASS |   |
| 1.35 | Suspend without a reason refused | PASS | A reason is required for this action. |
| 1.36 | Overlay shows operationalStatus SUSPENDED | PASS | SUSPENDED |
| 1.37 | Suspension reaches the vendor API (/me SUSPENDED, canOperate false) | PASS | after 31s |
| 1.38 | Pause reaches the vendor API (APPROVED_PAUSED) | PASS | APPROVED_PAUSED |
| 1.39 | Suspended vendor cannot go online | PASS | 403 NOT_APPROVED |
| 1.40 | Suspended vendor can still READ /orders (approved flag stays true): documents what it sees | INFO | status 200 |
| 1.41 | Suspended vendor must NOT be able to change stock (PUT /inventory) | PASS (known gap) | GET 403, PUT 403 NOT_APPROVED |
| 1.42 | Suspended vendor must NOT be able to file product requests | PASS (known gap) | 403 NOT_APPROVED |
| 1.43 | Suspended vendor can still READ its own payouts (read-only, kept by design: money owed stays visible) | INFO | 200 |
| 1.44 | Suspended vendor can still READ its returns list (read-only) | INFO | 200 |
| 1.45 | Paused vendor cannot go online | PASS | 403 |
| 1.46 | Paused vendor may still edit stock (by design: approved) | PASS | 200 |
| 1.47 | Reactivate suspended vendor accepted | PASS |  |
| 1.48 | Reactivation reaches the vendor API | PASS | after 31s |
| 1.49 | Admin profile edit (service area / hours) reaches vendor-side fields (servicePincodes/operatingHours) | FAIL (known gap) | admin overlay serviceArea=999999; vendor servicePincodes=["560001","560034"] |
| 1.50 | Audit trail holds vendor.status_change for the suspension with the actor name | PASS | entries 30 |

### M2 Orders (28 pass, 9 fail, 0 skipped, 1 info)

| # | Check | Result | Evidence |
|---|---|---|---|
| 2.01 | Customer (phone-verified) places a COD order | PASS | status 200 GV-261202-9098B8 |
| 2.02 | Order doc: PLACED, no vendor yet, priced from the catalogue (500x2 + 300 = 1300 items) | PASS | {"s":"PLACED","v":null,"itemTotal":1300,"fee":0} |
| 2.03 | Platform stock reserved at order time (p-serum 20 -> 18) | PASS | stock 18 |
| 2.04 | Offered to the pincode-matched online vendors V1 and V2 | PASS | V1 true V2 true (status 200/200) |
| 2.05 | NOT offered to the vendor serving another pincode (V3) | PASS | V3 sees offer: false |
| 2.06 | NOT offered to an offline vendor (V4) | PASS | V4 sees offer: false |
| 2.07 | Offer shows no customer phone, address or userId (privacy) | PASS | {"substitutionPreference":null,"timeline":[],"orderId":"GV-261202-9098B8","reference":"GV-261202-9098B8","status":"PLACED","vendorStatus":"PENDING","isOffer":tr |
| 2.08 | Admin Orders list shows the order, fulfilment CREATED, total 1300+fee | PASS | {"f":"CREATED","total":1300,"items":2} |
| 2.09 | Atomic accept: two vendors race, exactly one wins, the other gets ORDER_ALREADY_ASSIGNED | PASS | V1 200 ; V2 409 ORDER_ALREADY_ASSIGNED |
| 2.10 | Order doc: VENDOR_ACCEPTED with vendorUid and stockReservation | PASS | {"s":"VENDOR_ACCEPTED","vu":"iYbQwN13ANK8R5MwzDmLwORUYCnG","res":true} |
| 2.11 | Winner's vendor stock decremented (10 -> 8) | PASS | stock 8 |
| 2.12 | Loser's stock untouched (10) | PASS | stock 10 |
| 2.13 | Order disappears from the losing vendor's offers | PASS |  |
| 2.14 | Admin sees ASSIGNED after vendor accepts (offeredTo carries the vendor) | PASS | fulfilment ASSIGNED, offeredTo ["VAPP-iYbQwN13ANK8R5MwzDmLwORUYCnG"] |
| 2.15 | Pack refused until every item is ticked (ITEMS_NOT_CHECKED) | PASS | 400 ITEMS_NOT_CHECKED |
| 2.16 | Vendor packs the order | PASS | 200  |
| 2.17 | Admin sees PREPARING (shop PACKED) | PASS | fulfilment PREPARING |
| 2.18 | Customer /api/shop/orders shows the shop status PACKED | PASS | PACKED |
| 2.19 | Admin markReadyForPickup accepted (issues a pickup token) | PASS | token issued |
| 2.20 | Admin markReadyForPickup updates the SHOP order status (READY_FOR_PICKUP) | FAIL (known gap) | shop orders.status stays PACKED; admin overlay fulfilment=READY_FOR_PICKUP |
| 2.21 | Customer sees READY_FOR_PICKUP after the admin action | FAIL (known gap) | customer still sees PACKED |
| 2.22 | Vendor app sees the admin ready-for-pickup | FAIL (known gap) | vendor sees status PACKED/PACKED |
| 2.23 | Admin verifyPickupToken works against the admin token | PASS |  |
| 2.24 | verifyPickupToken moves the SHOP order (out for delivery) | FAIL (known gap) | shop status PACKED |
| 2.25 | Admin markOutForDelivery changes shop order status | FAIL (known gap) | ok=false Give the order to a delivery partner before it goes out.; shop status PACKED; event added=false |
| 2.26 | Vendor marks ready for pickup (the route that owns the status) | PASS | 200 ; shop status READY_FOR_PICKUP |
| 2.27 | Admin sees READY_FOR_PICKUP | FAIL | PICKED_UP |
| 2.28 | Admin read cache: a change by another app can lag up to 60 s without an admin write | INFO | admin still shows PICKED_UP |
| 2.29 | Vendor can decline an offer (it then leaves their list, stays for others) | PASS | 200  |
| 2.30 | After decline: not in V1 offers, still offered to V2 | PASS |  |
| 2.31 | Admin reofferOrder to a pincode-matched vendor | FAIL | Order GV-261202-19C21E is created. Re-offers are allowed only before preparation starts. |
| 2.32 | Admin retryMatching finds a vendor | FAIL | Orders are paused in . |
| 2.33 | Admin re-offer/retry has any effect on the shop order or the vendor offer pool | FAIL (known gap) | shop order vendorId=null, dispatch={"declines":[{"vendorUid":"iYbQwN13ANK8R5MwzDmLwORUYCnG","reason":"OUT_OF_STOCK","at":1796214759106}],"declinedBy":["iYbQwN13ANK8R5MwzDmLwORUYCnG"]}; admin overlay={"notes":[{"at":"2026-12-02T12: |
| 2.34 | Admin cancelOrder accepted | PASS |  |
| 2.35 | Cancel writes status CANCELLED on the shop order | PASS | CANCELLED |
| 2.36 | Cancel returns platform stock (+2) | PASS | stock 6 -> 8 |
| 2.37 | Customer sees CANCELLED | PASS |  |
| 2.38 | Vendor cannot accept a staff-cancelled order (ORDER_CANCELLED / not offered) | PASS | 409 ORDER_CANCELLED |

### M3 Delivery (26 pass, 2 fail, 0 skipped, 0 info)

| # | Check | Result | Evidence |
|---|---|---|---|
| 3.01 | Admin createPartner (name, phone, vehicle, 6-digit PIN) | PASS | MP-001 |
| 3.02 | Shop deliveryPartners/{id} holds phoneHash and pinHash (no plain phone or PIN) | PASS | name,vehicle,active,phoneHash,pinHash,pinSetAt,createdAt,createdBy |
| 3.03 | Weak PIN refused | PASS | That PIN is too easy to guess. Choose another. |
| 3.04 | Admin partner list masks the phone | PASS | {"id":"MP-001","name":"Ravi Kumar","phoneMasked":"+91 •••••• 0001","vehicle":"BIKE","active":true,"createdAt":"2026-12-02T12:32:40.798Z","createdBy":"E2E super  |
| 3.05 | Wrong PIN refused (401/400, generic message) | PASS | 401 The phone number or PIN is not right. |
| 3.06 | Rider signs in with the admin-created phone + PIN (gv_rider cookie) | PASS | 200  |
| 3.07 | GET /api/rider/me returns the partner first name | PASS | {"ok":true,"partner":{"firstName":"Ravi"}} |
| 3.08 | Order accepted, packed and made ready by the vendor | PASS | 200/200/200 |
| 3.09 | Rider sees no delivery before an assignment | PASS | {"ok":true,"deliveries":[]} |
| 3.10 | Admin assignPartner to a READY_FOR_PICKUP order | PASS |  |
| 3.11 | Shop order carries deliveryPartnerId and name | PASS | {"id":"MP-001","n":"Ravi Kumar"} |
| 3.12 | Rider /api/rider/deliveries lists the assignment | PASS | {"ok":true,"deliveries":[{"orderId":"GV-261202-8BF85D","status":"READY_FOR_PICKUP","itemsCount":1,"area":"Indiranagar","pincode":"560001","payment":{"method":"COD","amountToCollect":329,"paid":false}, |
| 3.13 | Rider-safe row: no customer name, phone or full address | PASS | {"orderId":"GV-261202-8BF85D","status":"READY_FOR_PICKUP","itemsCount":1,"area":"Indiranagar","pincode":"560001","payment":{"method":"COD","amountToCollect":329 |
| 3.14 | Admin Orders row shows the partner | PASS | {"id":"MP-001","name":"Ravi Kumar","riderId":"partner:Ravi Kumar"} |
| 3.15 | Unknown partner refused | PASS | That delivery partner has no rider app record yet. Save them with a PIN first. |
| 3.16 | Admin markOutForDelivery (needs PICKED_UP first) moves the shop status | FAIL (known gap) | ok=false The order is ready for pickup. It can go out only after the pickup is verified.; shop status READY_FOR_PICKUP |
| 3.17 | Rider start: READY_FOR_PICKUP -> OUT_FOR_DELIVERY on the shop order | PASS | 200 ; shop OUT_FOR_DELIVERY |
| 3.18 | Admin sees OUT_FOR_DELIVERY after the rider starts | PASS | OUT_FOR_DELIVERY |
| 3.19 | Customer sees OUT_FOR_DELIVERY | PASS |  |
| 3.20 | Vendor timeline shows HANDED_TO_RIDER | PASS | [{"at":1796214763634,"label":"Accepted"},{"at":1796214763743,"label":"Packed"},{"at":1796214763835,"label":"Ready for pickup"},{"at":1796214767657,"label":"Handed to delivery partner"}] |
| 3.20b | After the rider shares a location at the drop point the customer can see the delivery code (stage 8) | FAIL (known gap) | code response {"available":false}; nothing in the shop writes orders.riderArrivedAt (grep), so stage 8 is unreachable |
| 3.21 | Wrong delivery code refused | PASS | 400 WRONG_CODE |
| 3.22 | Customer code completes the delivery (DELIVERED + deliveredAt) | PASS | 200 shop DELIVERED |
| 3.23 | Admin sees DELIVERED | PASS | DELIVERED |
| 3.24 | Admin deactivates the partner | PASS |  |
| 3.25 | Deactivated partner loses rider access immediately | PASS | 401 |
| 3.26 | Deactivated partner cannot sign in again | PASS | 401 |
| 3.27 | Assigning an inactive partner is refused | PASS | This delivery partner is not active. |

### M4 Catalogue (24 pass, 0 fail, 1 skipped, 0 info)

| # | Check | Result | Evidence |
|---|---|---|---|
| 4.01 | Admin adds a product (POST /api/admin/products) | PASS | 200 Jk3ocJNhnOxtg7Rbqgbe |
| 4.02 | Shop products/{id} written PUBLISHED with brandPrice 800 | PASS | {"s":"PUBLISHED","p":800} |
| 4.03 | A product with no stock field is orderable (untracked) and priced at 800 from the catalogue | PASS | 200 {"subtotal":800,"itemTotal":800,"deliveryFee":0,"discountAmount":0,"tip":0,"coinsRedeemed":0,"beautyProtectionTotal":0,"grandTotal":800} |
| 4.04 | Admin edits name and price (PATCH) | PASS | 200 {"ok":true,"id":"Jk3ocJNhnOxtg7Rbqgbe","productName":"Catalogue Serum Pro","brandName":"E2E Brand"} |
| 4.05 | Edit keeps status and stock; sets updatedBy | PASS | {"s":"PUBLISHED","st":5,"by":"E2E super admin Tester"} |
| 4.06 | New order is priced at the edited price (650 x2 = 1300) with the new name | PASS | {"t":1300,"n":"Catalogue Serum Pro"} |
| 4.07 | Order decrements platform stock (5 -> 3) | PASS | stock 3 |
| 4.08 | Ordering more than the stock is refused (OUT_OF_STOCK) | PASS | 409 OUT_OF_STOCK |
| 4.09 | Stock 0 product is refused | PASS | 409 OUT_OF_STOCK |
| 4.10 | Price below 1 is refused by the admin | PASS | 400 Price must be between 1 and 100000. |
| 4.11 | Hidden product is not orderable (409 UNAVAILABLE) | PASS | hide 200; order 409 UNAVAILABLE |
| 4.12 | A product seeded HIDDEN is not orderable either | PASS | 409 |
| 4.13 | Vendor cannot stock a hidden product (PRODUCT_NOT_PUBLISHED) | PASS | 409 PRODUCT_NOT_PUBLISHED |
| 4.14 | Republished product is orderable again | PASS | show 200; order 200 |
| 4.15 | Website product page /product/{id} reflects the admin edit (name) | PASS | status 200; has new name: true |
| 4.16 | A /api/shop/products listing endpoint exists | SKIP (known gap) | status 404: the shop has no products list route; the app reads Firestore products directly (not testable over HTTP here) |
| 4.17 | Support role cannot edit or hide products (403) | PASS | 403 |
| 4.18 | Inventory Manager may add products (catalogue.create, by role design) | PASS | 200 |
| 4.18b | Analyst cannot add products (403) | PASS | 403 |
| 4.19 | Admin createProduct (admin catalogue) accepts valid, refuses duplicate barcode | PASS |   / Barcode is already in use. |
| 4.20 | Duplicate detection groups GV-AN-1 and GV-AN-2 | PASS | [["GV-AN-1","GV-AN-2"]] |
| 4.21 | mapVendorSku creates a listing (inactive, at MRP) | PASS | {"id":"VAPP-demo/GV-AN-1","vendorId":"VAPP-demo","sku":"GV-AN-1","vendorSku":"VSKU-1","price":1000,"active":false} |
| 4.22 | Price anomaly: listing at 300 vs MRP 1000 is flagged | PASS | [{"vendorId":"VAPP-demo","sku":"GV-AN-1","price":300,"mrp":1000}] |
| 4.23 | Listing price above MRP refused | PASS | Price must be above zero and no higher than the MRP ₹1000. |
| 4.24 | Admin-catalogue products/listings do NOT reach the shop (admin-only collections; no shop reader) | PASS (known gap) | shop products/GV-AN-1 exists: false; admin_catalogue has it: true |

### M5 Inventory (7 pass, 3 fail, 0 skipped, 0 info)

| # | Check | Result | Evidence |
|---|---|---|---|
| 5.01 | Admin listInventory shows the seeded admin record | PASS | rows 1 |
| 5.02 | Admin listInventory shows the vendor's REAL stock (vendorInventory p-serum = 7) or the platform stock (20) | FAIL (known gap) | admin rows: [{"v":"VAPP-inv-vendor-uid","sku":"p-serum","onHand":50}] - real vendor stock 7 and platform stock 20 are not read |
| 5.03 | Admin adjustStock +10 changes the admin record (50 -> 60) | PASS | 60 |
| 5.04 | Admin adjustment changes platform stock products.stock (20 -> 30) | FAIL (known gap) | products.stock stays 20 |
| 5.05 | Admin adjustment changes the vendor stock line (7 -> 17) | FAIL (known gap) | vendorInventory.stock stays 7 |
| 5.06 | Movement history records the adjustment with the actor | PASS | {"id":"MOV-0001","at":"2026-12-02T12:33:11.836Z","vendorId":"VAPP-inv-vendor-uid","sku":"p-serum","bucket":"onHand","delta":10,"before":50,"after":60,"reason":"Cycle count","actor":"E2E super admin Te |
| 5.07 | Adjustment below the protected floor is refused | PASS | On-hand stock cannot fall below 0 (reserved, blocked, damaged and expired units). |
| 5.08 | Adjustment without a reason is refused | PASS | A reason is required for this action. |
| 5.09 | Support role cannot adjust stock (403) | PASS | 403 Not permitted: Support Executive cannot perform stock.adjust. |
| 5.10 | Inventory Manager can adjust stock | PASS |  |

### M6 Service areas (8 pass, 3 fail, 0 skipped, 1 info)

| # | Check | Result | Evidence |
|---|---|---|---|
| 6.01 | Admin createServiceArea (starts closed) | PASS |  |
| 6.02 | Saved in admin_serviceAreas | PASS | {"area":"Indiranagar E2E","configured":true,"reason":"New area","hours":"09:00 to 21:00","updatedBy":"E2E super admin Te |
| 6.03 | Open the area | PASS |  |
| 6.04 | Invalid pincode refused | PASS | Enter the area name. |
| 6.05 | Pause the area (acceptingOrders false) | PASS |  |
| 6.06 | Admin previewServiceability reports the paused area as not serviceable | PASS | {"available":false,"reasons":["Product is not sold","Area is paused, on holiday, or outside its hours","No eligible vendor is online and within hours"]} |
| 6.07 | Shop refuses an order to a PAUSED admin area (560077) | FAIL (known gap) | order status 200 GV-261202-FF28ED: the shop accepted it |
| 6.08 | Shop refuses an order to a pincode no admin area covers (999999) | FAIL (known gap) | order status 200: the shop accepted it |
| 6.09 | Vendor matching ignores admin areas: vendor routing is by servicePincodes only | INFO | V1 service pincodes are its own list; a paused admin area has no input (see vendor orders.ts offerBlock: pincode check only). Offers visible: 3 |
| 6.10 | A serviceability / area route exists on the shop (config, slots, delivery) that reads admin_serviceAreas | FAIL (known gap) | no route reads admin_serviceAreas (grep); /api/shop/slots 401, /api/shop/config 200 |
| 6.11 | Operations role may toggle accepting orders (service.configure) | PASS |  |
| 6.12 | Support role may not (403) | PASS | 403 |

### M7 Skin analysis (7 pass, 1 fail, 0 skipped, 1 info)

| # | Check | Result | Evidence |
|---|---|---|---|
| 7.01 | Admin listSkinJobs returns the seeded scans | PASS | rows 2 |
| 7.02 | Successful scan: COMPLETED, on-device origin, findings 3 confirmed / 1 possible, photo byte count only | PASS | {"s":"COMPLETED","o":"on_device","c":3,"p":1,"b":4096} |
| 7.03 | Failed scan: FAILED with the outcome as reason; no report | PASS | {"s":"FAILED","r":"no face detected"} |
| 7.04 | No image data anywhere in the response (image_b64 never read) | PASS | response 1106 bytes |
| 7.05 | Session-only scan shows an anonymised customer id | PASS | session:sess-abcdefg |
| 7.06 | Skin / AI Operations role can read the list | PASS |  |
| 7.07 | Finance role cannot read skin scans | FAIL (known gap) | 200 (finance opens no skin module, but reads it through its overview/analytics module) |
| 7.08 | Reprocess is not connected to any scan service (needs an AI integration) | INFO | ok=false Not connected: the skin analysis service is not connected to the panel yet, so this cannot be done from here.: no app reads the admin reprocess request |
| 7.09 | The admin never writes the scans collection (source doc unchanged) | PASS | created_at,uid,outcome,source,model_version,app_version,consent_version,confirmed_findings,possible_findings,concerns,image_bytes,image_b64 |

### M8 Designer (33 pass, 3 fail, 0 skipped, 0 info)

| # | Check | Result | Evidence |
|---|---|---|---|
| 8.01 | Shop /api/shop/theme serves the default theme before any publish | PASS | 200 {"ok":true,"theme":{"brand":"#0057fb","ink":"#071b4d","muted":"#53617d","line":"#dce6ff","headingFont":"manrope","bodyFont":"manrope"},"cssV |
| 8.02 | saveThemeDraft accepted | PASS |  |
| 8.03 | A saved draft does NOT change the live theme | PASS | {"ok":true,"theme":{"brand":"#0057fb","ink":"#071b4d","muted":"#53617d","line":"#dce6ff","headingFont":"manrope","bodyFo |
| 8.04 | publishThemeDraft requires a recent password confirmation (audit R5: it does not) | FAIL (known gap) | published without step-up |
| 8.05 | Live theme now has the published brand colour #112233 | PASS | {"ok":true,"theme":{"brand":"#112233","ink":"#071b4d","muted":"#53617d","line":"#dce6ff","headingFont":"manrope","bodyFont":"manrope"},"cssVariables":{"--ds-bra |
| 8.06 | Invalid colour refused | PASS | Brand colour must be a colour like #0057fb. |
| 8.07 | saveLayoutDraft (hide one block on mobile) accepted | PASS | hiding skin-today |
| 8.08 | Draft layout is not live yet | PASS | live blocks ["skin-today","hero","concern-lenses","ingredients","festival-strip","mini-banners","offers","bank-offers","cashback","categories","promos", |
| 8.09 | publishLayoutDraft needs a password confirmation (STEP_UP_REQUIRED) | PASS | 403 STEP_UP_REQUIRED |
| 8.10 | getHomePreviewUrl returns a signed preview token | PASS | https://glowvai.in/shop?preview=eyJleHAiOjE3OTYyMTUzOTkwMDIsInNjb3BlIjoiaG9tZS1w |
| 8.11 | Preview token shows the DRAFT (block hidden) while the live page still has it | PASS | status 200, preview=true, has block false |
| 8.12 | A bad preview token is refused (403), not served the live page | PASS | 403 |
| 8.13 | publishLayoutDraft works after step-up | PASS |  |
| 8.14 | Live layout no longer lists the hidden block | PASS | live blocks ["hero","concern-lenses","ingredients","festival-strip","mini-banners","offers","bank-offers","cashback","categories","promos","deals","spon |
| 8.15 | Desktop falls back to the mobile layout until a desktop layout is published (fallback true) | PASS | fallback true |
| 8.16 | Unknown device refused (400) | PASS | 400 |
| 8.17 | saveHomeDraft accepted | PASS |  |
| 8.18 | Draft banners are not served to customers | PASS | [] |
| 8.19 | publishHomeDraft requires a recent password confirmation (audit R5: it does not) | FAIL (known gap) | published without step-up |
| 8.20 | Published banners: the live one is served, the scheduled (future) one is not | PASS | ["Live banner"] |
| 8.21 | Public home response holds no staff names | PASS |  |
| 8.22 | Invalid banner (short id) refused | PASS | Banner 1: the id must be 8 to 40 characters: lower-case letters, numbers and dashes. |
| 8.23 | Version history lists the theme publish with the staff name | PASS | {"id":"4dloMDTfx4dh9IwBarA2","kind":"theme","publishedAt":1796214797737,"publishedBy":"E2E super admin Tester","summary":"brand #112233, manrope headings"} |
| 8.24 | loadHistoryIntoDraft copies the older version into the draft (not live) | PASS |  |
| 8.25 | Loading history does not change the live theme until published | PASS | {"ok":true,"theme":{"brand":"#445566","ink":"#071b4d","muted":"#53617d","line":"#dce6ff","headingFon |
| 8.26 | After publishing the loaded draft the live theme is rolled back (#112233) | PASS | {"ok":true,"theme":{"brand":"#112233","ink":"#071b4d","muted":"#53617d","line":"#dce6ff","headingFon |
| 8.27 | savePreset (live season with its own colours) | PASS |  |
| 8.28 | A live preset overrides the shop theme (brand #AA0000) | PASS | {"ok":true,"theme":{"brand":"#AA0000","ink":"#071b4d","muted":"#53617d","line":"#dce6ff","headingFont":"manrope","bodyFont":"manrope"},"cssV |
| 8.29 | Switching the preset off restores the published theme | PASS | {"ok":true,"theme":{"brand":"#112233","ink":"#071b4d","muted":"#53617d","line":"#dce6ff","headingFon |
| 8.30 | Operations role cannot switch maintenance (needs content.publish) | PASS | 403 Confirm your password first. Money, publishing, maintenance and access changes need it. |
| 8.31 | saveMaintenance on (Super Admin, step-up active) | PASS |  |
| 8.32 | Shop home and layout report maintenance.enabled with the message | PASS | {"enabled":true,"message":"We are updating the shop","until":null} |
| 8.33 | Orders are refused during maintenance (server-side switch-off) | FAIL (known gap) | order status 200: maintenance is display-only, the shop still takes orders |
| 8.34 | Maintenance off again | PASS | {"enabled":false,"message":"We are updating GlowVai. Please check back in a few minutes.","until":null} |
| 8.35 | Support role cannot publish the theme | PASS | 403 |
| 8.36 | Support role cannot edit a theme draft either (content.edit) | PASS | 403 Not permitted: Support Executive cannot perform content.edit. |

### M9 Team and permissions (26 pass, 4 fail, 0 skipped, 11 info)

| # | Check | Result | Evidence |
|---|---|---|---|
| 9.01 | Wrong password is refused (401) with a generic message | PASS | 401 |
| 9.02 | Real sign-in sets an HttpOnly, SameSite=Strict session cookie | PASS | 200 gv_staff=<token>; Path=/; Expires=Wed, 02 Dec 2026 20:33:33 GMT; Max-Age=28800; HttpOnly; SameSite=strict |
| 9.03 | rpc without a session is refused (401) | PASS | 401 |
| 9.04 | rpc with a forged session cookie is refused (401) | PASS | 401 |
| 9.05 | Unknown method is refused (404) | PASS | 404 |
| 9.06 | acceptOffer / authenticate / confirmPassword cannot be called from the browser (404) | PASS | 404 |
| 9.07 | A deactivated account loses access on its very next call (401) | PASS | deactivate true; next call 401 |
| 9.08 | Revoke sessions ends an existing session at once (401) | PASS | revoke true ; old session 401 |
| 9.09 | A new sign-in after the revoke works | PASS | 200 |
| 9.10 | Nobody can change their own role (refused) | PASS | You cannot change your own role. |
| 9.11 | The last active Super Admin cannot be deactivated | PASS | At least one active Super Admin must remain. |
| 9.12 | Operations Manager cannot assign roles (team.manage) | PASS | 403 STEP_UP_REQUIRED |
| 9.13 | A role change takes effect on the next call (auditor promoted to operations passes the order.note gate) | PASS | promote true; call 400 Record not found: GV-NOPE |
| 9.14 | Demoted back to auditor: the same call is refused again | PASS | 403 Not permitted: Read-only Auditor cannot perform order.note. |
| 9.15 | Invite refuses a duplicate name (names bind actions) | PASS | Another staff account already has that name. Use a different name, for example with a surname or initial. |
| 9.16 | Invite needs a first password of 10+ characters | PASS | Set a first password of at least 10 characters for the new account. |
| 9.17 | Invited account is created inactive with a hashed password (no plain text) | PASS | ok=true active=false hash=scrypt$ |
| 9.18 | adjustCoins (money) needs a recent password confirmation | PASS | 403 STEP_UP_REQUIRED |
| 9.19 | Step-up with a wrong password is refused (401) | PASS | 401 |
| 9.20 | Every money / access / publish method listed for step-up demands it | PASS | no step-up demanded for: none (setDeletionRequestStatus only for COMPLETED) |
| 9.21 | Money/publish methods WITHOUT a step-up (offers, flash sales, ledger adjust, banner/theme publish, presets) | FAIL (known gap) | callable without password confirmation: createOffer, updateOffer, setOfferEnabled, createFlashSale, updateFlashSale, setFlashSaleEnabled, adjustLedger, publishHomeDraft, publishThemeDraft, savePreset, loadHistoryIntoDraft |
| 9.30 | Matrix executed: 211 callable methods x 11 roles = 2321 calls | PASS | 2321 calls, 0 inconclusive (throttled or step-up) |
| 9.31 | Server outcome equals the tables (authz.ts + roles.ts) for every method and role | PASS | no mismatch |
| 9.32 | Every step-up method returns STEP_UP_REQUIRED to every role before running (even to roles without the permission) | PASS | 187 calls |
| 9.33 | Super Admin is denied nothing | PASS |  |
| 9.4-super_admin | Super Admin: 211 of 211 methods pass the permission gate | INFO | 0 refused |
| 9.4-operations | Operations Manager: 65 of 211 methods pass the permission gate | INFO | 146 refused |
| 9.4-vendor_manager | Vendor Manager: 36 of 211 methods pass the permission gate | INFO | 175 refused |
| 9.4-finance | Finance Manager: 48 of 211 methods pass the permission gate | INFO | 163 refused |
| 9.4-support | Support Executive: 66 of 211 methods pass the permission gate | INFO | 145 refused |
| 9.4-inventory | Inventory Manager: 46 of 211 methods pass the permission gate | INFO | 165 refused |
| 9.4-delivery_manager | Delivery Manager: 37 of 211 methods pass the permission gate | INFO | 174 refused |
| 9.4-skin_ops | Skin / AI Operations: 28 of 211 methods pass the permission gate | INFO | 183 refused |
| 9.4-analyst | Analyst: 28 of 211 methods pass the permission gate | INFO | 183 refused |
| 9.4-auditor | Read-only Auditor: 35 of 211 methods pass the permission gate | INFO | 176 refused |
| 9.4-engineer | Developer / Support Engineer: 31 of 211 methods pass the permission gate | INFO | 180 refused |
| 9.5-analyst | Analyst (read-only by PRD) can change nothing except log exports | PASS | only export methods |
| 9.5-auditor | Read-only Auditor (read-only by PRD) can change nothing except log exports | PASS | only export methods |
| 9.60 | Developer / Support Engineer is not meant to see customer or financial data: sensitive reads refused | FAIL (known gap) | listStaff, listOrders, listCustomers, listTickets, listSettlements, listSkinJobs, listAudit, customerOpsSummary |
| 9.61 | Read methods that a role reaches ONLY through the Overview module (no module of its own): 16 | FAIL (known gap) | customerOpsSummary, getDailyMetrics, listAudit, listCustomers, listIntegrations, listInventory, listOpsIncidents, listOrders, listProducts, listRiders, listServiceAreas, listSettlements, listSkinJobs, listStaff, listTickets, listV |
| 9.62 | Read methods open to ANY active staff member (module "*") | FAIL (known gap) | listAlerts, globalSearch |

### M10 Audit log (16 pass, 1 fail, 0 skipped, 0 info)

| # | Check | Result | Evidence |
|---|---|---|---|
| 10.01 | The mutations ran (note, review start, cancel, export, product add) | PASS | note true review true cancel true export true product 200; support stock 403 |
| 10.02 | The mutations added 7 new audit entries (the screen shows the newest 500) | PASS | 7 new entries |
| 10.03 | Order note: actor is the signed-in staff name (not the spoofed "Mallory Spoof"), role operations, SUCCESS | PASS | {"a":"E2E operations Tester","r":"operations","o":"SUCCESS"} |
| 10.04 | Refused attempt (support adjusting stock) is kept: REJECTED, actor = support staff name | PASS | {"a":"E2E support Tester","o":"REJECTED","d":"Refused: Support Executive does not hold stock.adjust"} |
| 10.05 | Vendor review start: audited with the vendor manager as actor | PASS | {"a":"E2E vendor manager Tester","act":"vendor.application"} |
| 10.06 | Order cancel: audited with before/after and the Super Admin as actor | PASS | {"a":"E2E super admin Tester","d":"CREATED → CANCELLED: Audit cancel"} |
| 10.07 | The auditor's export is itself logged | PASS | {"a":"E2E auditor Tester","act":"audit.export"} |
| 10.08 | Product add through /api/admin/products is audited with the staff name | PASS | {"a":"E2E super admin Tester","act":"product.create"} |
| 10.09 | Sign-ins and failed sign-ins are in the trail (failed ones carry no email) | PASS | 12 sign-in entries |
| 10.10 | Entries carry id, ISO time, correlation id, outcome, reason | PASS | ["reason","role","before","approval","actor","at","action","correlationId","after","detail","id","entity","outcome"] |
| 10.11 | Entries are stored in Firestore admin_audit (durable, not in memory) | PASS | 18 documents |
| 10.12 | No rpc method edits or deletes audit entries | PASS | method list has no audit write/delete (214 methods) |
| 10.13 | searchAudit finds entries by actor | PASS | 2 rows |
| 10.14 | Team: staffAccessHistory lists that person's actions | PASS | 2 rows |
| 10.15 | The audit trail is not readable without a session | PASS | 401 |
| 10.16 | Support Executive cannot read the audit trail (audit module) | FAIL (known gap) | 200: reaches it via the Overview module |
| 10.17 | Cancel also wrote the shop order (and the audit entry names the actor) | PASS | CANCELLED |

### M11 Overview and ops (18 pass, 2 fail, 0 skipped, 1 info)

| # | Check | Result | Evidence |
|---|---|---|---|
| 11.01 | getDailyMetrics: 14 days returned | PASS | 14 |
| 11.02 | Today: 6 orders, GMV 2100 (all statuses counted, cancelled included) | PASS | {"date":"2026-12-02","orders":6,"gmv":2100} |
| 11.03 | Yesterday: 1 order, GMV 700 | PASS | {"date":"2026-12-01","orders":1,"gmv":700} |
| 11.04 | GMV excludes cancelled orders (a cancelled order is not sales): expected today GMV 1500 | FAIL (known gap) | figure shown 2100: cancelled order value 600 is counted in GMV |
| 11.05 | Overview tile basis (listOrders): 4 CREATED, 2 DELIVERED, 1 CANCELLED | PASS | {"created":4,"delivered":2,"cancelled":1,"total":7} |
| 11.06 | Customers list: the 3 seeded customers are listed with masked phones (other customers from earlier modules may also be listed) | PASS | 3 of 3 listed; phones ["+91 •••••• 0010","+91 •••••• 0020","+91 •••••• 0030"] |
| 11.07 | customerOpsSummary counts (no reviews/returns seeded) are zero | PASS | {"pendingReviews":0,"pendingQuestions":0,"openReturns":0,"activeSubscriptions":0,"asOf":"2026-12-02T12:43:03.348Z"} |
| 11.08 | Riders and settlements tiles are zero by construction (admin-only collections that nothing writes) | INFO | riders 0, settlements 0 |
| 11.09 | listIntegrations works (empty: nothing seeds admin_integrations) | PASS | 0 integrations |
| 11.10 | setFeatureFlag has a flag to set (audit: throws "Unknown flag") | FAIL (known gap) | Unknown flag: maintenance |
| 11.11 | GET /api/admin/health for a role with Integrations (engineer): quota, rate limits, backup card | PASS | 200 {"kind":"rpc","used":14,"limit":1000} |
| 11.12 | Support role is refused system health (403) | PASS | 403 |
| 11.13 | System health needs a session (401) | PASS | 401 |
| 11.14 | App downloads: Super Admin gets the build list with link, size, sha256 | PASS | 200 {"ok":true,"builds":[{"id":"customer-android-release-20261128","name":"GlowVai customer app","versio |
| 11.15 | App download links are not served without a session (401) | PASS | 401 |
| 11.16 | Analyst role (no App downloads module) is refused (403) | PASS | 403 |
| 11.17 | Backup refused for a non-owner role (403) | PASS | 403 |
| 11.18 | Backup needs a password confirmation first (STEP_UP_REQUIRED) | PASS | 403 STEP_UP_REQUIRED |
| 11.19 | Super Admin backup streams one JSON file with the business data | PASS | 200, 4351 bytes |
| 11.20 | Backup holds no password hashes, tokens or secrets | PASS | contains passwordHash: false |
| 11.21 | Backup file is valid JSON with a manifest of counts | PASS | schemaVersion,createdAt,collections,manifest |

