# End-to-end verification A, 2 Dec 2026

Scope: do the Super Admin sections really connect to the web shop and customer backend? Thirteen modules were checked by
executing the real flows, not by reading code. Both apps run unchanged on this branch (shop, branch `e2e-a-shop`; admin console,
branch `e2e-a-admin`) against local Firebase emulators. **The live project `glowvai-38bde` was never touched.**

Re-run: `node scripts/e2e/run.mjs` from the shop repo (see `scripts/e2e/README.md`). The last full run: **142 checks, 133 PASS,
6 FAIL, 3 NOT RUN**.

## 1. How it was run

- Firestore (8081) and Auth (9099) emulators, demo project `demo-glowvai-e2e-a`. Shop `next dev --webpack` on 3231 (phone sign-in
  gate ON, the default), admin `next dev` on 3232. Both servers got a generated throw-away service account and the emulator
  variables; `GOOGLE_APPLICATION_CREDENTIALS` and every real key variable were removed from their environment.
- Customers: a fake phone sign-in through the Auth emulator (`sendVerificationCode`, read the code from the emulator's own list,
  `signInWithPhoneNumber`) gives a real phone-provider ID token. Guests use `accounts:signUp` (anonymous).
- Staff: five accounts written with real scrypt password hashes (Super Admin, Support Executive, Finance Manager, Read-only
  Auditor, Operations Manager) and signed in through the real `/api/auth/login` route; step-up through `/api/auth/confirm`.
  Every admin call goes through the real `POST /api/admin/rpc` route, so role checks, step-up and rate limits are exercised.
- Products were created through the admin's real `POST /api/admin/products` route.
- Each check reads the resulting Firestore documents as evidence (shown in the table at the end).

### Simulated, and why

| What | How | Why |
|---|---|---|
| Vendor and rider apps (accept, pack, deliver, cash collected) | the shop order document is written the way those apps write it (`status`, `deliveredAt`, `payment.status`) | the apps are not part of this run; the admin cannot move these states itself (see F4) |
| Email verification for the affiliate programme | set in the Auth emulator | the programme needs a verified email or a 7-day-old account |
| Admin read cache (up to 60 s) | the harness sends a harmless failing note to reload it | product behaviour, noted in F-observations |

## 2. Result by module

| # | Module | PASS | FAIL | NOT RUN |
|---|---|---|---|---|
| 1 | Account creation (phone sign-in, create, profile, admin Customers, guest gate) | 9 | 0 | 0 |
| 2 | Customers (restrict, correction, reveal, privacy request, deletion queue) | 10 | 2 | 0 |
| 3 | Catalogue / product seed (admin route, hide, price edit, roles) | 6 | 0 | 0 |
| 4 | Orders (COD, idempotency, stock, notes, cancel, statuses, limits) | 17 | 1 | 0 |
| 5 | Returns and Refunds | 13 | 0 | 1 |
| 6 | Support | 11 | 0 | 0 |
| 7 | Offers / coupons and Flash sales | 15 | 1 | 0 |
| 8 | Referrals, Coins, Wallet, gift cards | 11 | 1 | 1 |
| 9 | Subscriptions | 7 | 0 | 0 |
| 10 | Reviews and Questions | 9 | 0 | 0 |
| 11 | Notifications Centre | 6 | 0 | 1 |
| 12 | Affiliates | 9 | 0 | 0 |
| 13 | Audit log and Overview / Analytics figures | 10 | 1 | 0 |
| | **Total** | **133** | **6** | **3** |

Short verdict: the money-critical and customer-visible paths are connected and enforce their rules on the server (guest gate,
server-side pricing, coupon and flash limits, stock, idempotency, role checks, step-up, audit actor). The six failures are real
gaps listed below; five more failures were found by the first runs and are **fixed in the two PRs** (section 3).

## 3. Found and fixed in these PRs (each with a unit test)

| # | Found by | Problem | Fix | Test |
|---|---|---|---|---|
| X1 | 10.4 | The public product reviews API returned the review id `productId__uid`, so anyone could read every reviewer's account id (the route's own comment says no uid leaves it). | Shop: the public review carries a one-way hash id (`publicReviewId`), not the stored id. | `__tests__/reviews/reviews.test.ts` (new test) |
| X2 | 5.11 | After staff completed a cash refund, the customer's order still showed payment `PAID` (the refund lived only in the admin overlay). | Shop: `customerPaymentStatus` takes only `REFUNDED` / `PARTIALLY_REFUNDED` from the overlay, used in `GET /api/shop/orders`. | `__tests__/admin-connect/order-payment.test.ts` |
| X3 | 5.12 | A cash-on-delivery return could never be marked REFUNDED, even after the cash refund was completed ("send the refund first"): the guard only knew Razorpay refund entries. | Admin: `refundAllowsRefundedMark` also accepts the overlay refund `COMPLETED`; `moveReturnTx` reads the overlay. | `src/data/customer/returns.test.ts` |
| X4 | 12.7 | The admin Affiliates summaries call failed (`affiliateSummaries -> 400`, "requires an index"): a sum aggregate over a document-name range. | Admin: the last-30-days clicks are read from at most 30 daily rows and added up. Confirmed on the Firestore emulator; production behaviour of the old query was not tested. | `src/data/customer/affiliates.test.ts` |
| X5 | 13.2 | Product audit records (create, update, hide, show) had no `correlationId`, unlike every other audit entry. | Admin: `productAuditRecord` adds it in the same form (`COR-...`). | `src/server/productAudit.test.ts` |

The first full run also showed three test-design mistakes of mine, fixed in the harness (not product bugs): the daily
subscription run is locked per day, a step-up cookie from an earlier check is still valid for 5 minutes, and the admin serves
reads from a 60 s cache.

## 4. Open failures, ranked, with size

Sizes: S under a day, M 1 to 3 days, L over 3 days.

| Rank | Check | Finding | Size and suggestion |
|---|---|---|---|
| 1 | 8.11 | **Referral rewards are never granted automatically.** `grantReferralRewards` is reachable only through the signed internal route `/api/shop/internal/growth/referral-rewards`; nothing in the shop, vendor/rider routes or the admin calls it when a first order is delivered. Called by hand, it works and is idempotent (8.10). | M: call the grant from the delivery transition (rider/vendor code and the admin delivered mark). Money logic: owner sign-off. |
| 2 | 2.12 | **Completing a deletion request deletes nothing.** The request is marked COMPLETED (with the 3-item manual checklist and step-up) but `users/{uid}` keeps the phone and name; the customer sees "Completed". | M to L: anonymise `users`, tickets and scans, keep financial records (PRD 11). Matches audit gap 9. |
| 3 | 13.6 | **A Support Executive can read the whole audit trail.** Every role holds the Overview module, which opens `listAudit` (audit gap R2). Same cause lets Auditor/Analyst/Engineer read tickets and settlements. | S to M: give the Overview its own small summary method, then drop `overview` from the sensitive reads. |
| 4 | 4.15 | **Admin "ready for pickup" changes only the admin record.** The shop status stays `PACKED` and the customer sees `PACKED`. Pickup and out-for-delivery are owned by the vendor and rider flows; the admin action is a second source of truth (audit gap 4). | M: write the shop status through the same transition, or remove the admin action. |
| 5 | 7.16 | **Overlapping flash sales on one product: the shop uses the first sale by document id**, even when it is sold out, so a second live sale is ignored. The admin does not stop overlaps. | S: pick the first sale that still has units, or refuse overlapping sales on one product in the admin. Pricing rule: owner decision. |
| 6 | 2.7 | **Profile correction (name, email, city, address) is saved as an overlay the shop does not read.** Admin Customers shows the corrected name; the customer's own profile keeps the old one (audit gap 14). | S: make the profile route read the overlay, or write the correction to `users`. Needs a rule for a later customer edit. |

Other observations (not counted as failures):

- Admin reads are cached for 60 seconds per server instance, so staff can see shop changes up to a minute late (the harness
  works around it). Changes by staff reload the data.
- Completing a **customer-level** privacy request (`completePrivacyRequest`) needs `privacy.manage` and no step-up, while
  completing a **deletion request** needs `privacy.complete` and step-up. The audit doc describes step-up for "privacy completion";
  it applies to the deletion queue only.
- Operations Manager cannot cancel an order (4.6, audit "owner decision"). Auditor and Finance are correctly refused on
  every write tried (reviews, returns, tickets, subscriptions, notifications, offers, restrict).
- Guests can still create support tickets, reviews, returns, subscriptions and referral applies (gate not applied there; per
  the account audit). Not checked as a failure because the task listed only orders, addresses, profile and wallet top-up.
- Flash and coupon usage counts are read when an order is placed; two simultaneous checkouts could both pass a limit of one
  (noted in the code comment; not load-tested here).

## 5. Not verified

- **Online payments**: Razorpay order creation, payment verify, webhook, online refund and wallet top-up (no keys, no external
  calls). 5.13 proves the signed internal refund route refuses unsigned and stale calls and answers
  `RAZORPAY_NOT_CONFIGURED` to a signed one; the money path itself (5.14, 8.13) is NOT RUN. Gift cards: there is no admin
  screen or method, so no admin side exists to connect.
- **Push notifications (FCM)** and email: not run (11.7). In-app inbox delivery is verified.
- **Vendor and rider apps**, the customer mobile app and the website screens: not run; only the backend routes they call.
- **Firestore security rules** and Firestore indexes: the emulator does not enforce indexes (a production-only index failure
  would not show here).
- **Real SMS sign-in**: faked with the Auth emulator. httpSMS OTP route not exercised.
- Vendor management, Inventory, Delivery operations, Skin analysis, Finance payouts/settlements, Homepage designer, Service areas,
  Integrations, Team and Settings: outside this half (the other half covers them), except where a check touched them.
- Scale, concurrency and the per-instance rate limits across several servers.

## 6. Overview / Analytics figures that moved (13.8 to 13.11)

| Action | Figure | Checked |
|---|---|---|
| Orders placed (4.x, 7.x...) | Overview `getDailyMetrics`: today's orders and GMV equal the orders in the shop database (count and sum of grand totals) | 13.8 |
| New phone sign-up | Customers count equals `users` documents and moves by one | 13.9 |
| New customer question | Customer-ops tile "pending questions" +1 | 13.10 |
| Order cancelled | Notifications Centre shows an ORDER alert; acknowledging needs `alert.manage` | 13.11 |
| Cash refund completed | `listLedger` shows a REFUND entry (one, despite an idempotent retry) | 5.9, 5.10 |

## 7. Every check

Evidence is the response or document snippet recorded by the run (clipped). FAIL rows show the reason first.

### 1 Account creation

| # | Check | Result | Evidence / reason |
|---|---|---|---|
| 1.1 | Fake phone sign-in gives a phone-provider token; account/create writes users/{uid} (verified, source, createdAt) | PASS | {"response":{"ok":true,"account":{"uid":"0vRfgPEnd4Ro3A31JWkeL04dxVGm","phoneVerified":true}},"doc":{"phone":"+919864952693","phoneVerified":true,"source":"web_shop","role":"customer","onboardingCompleted":false}} |
| 1.2 | account/create is idempotent (second call keeps the document, createdAt unchanged) | PASS | {"createdAt":1796213452801} |
| 1.3 | account/create refuses: no token (401), anonymous token (403), mismatching body phone (400) | PASS | {"none":401,"anonymous":403,"mismatch":400} |
| 1.4 | Profile save (name, email, address) updates users/{uid}; GET returns the 10-digit phone | PASS | {"saved":{"name":"Asha Verma","email":"asha@example.com","onboardingCompleted":true,"marketing":true},"getPhone":"9864952693"} |
| 1.5 | Admin Customers lists the customer: masked phone, source, verified, name from the profile | PASS | {"id":"0vRfgPEnd4Ro3A31JWkeL04dxVGm","name":"Asha Verma","phone":"+91 •••••• 2693","source":"web_shop","verified":true,"restricted":false,"orderCount":0} |
| 1.6 | Guest (anonymous token) is refused with 403 PHONE_REQUIRED on orders, addresses, profile and wallet top-up | PASS | {"order":{"status":403,"code":"PHONE_REQUIRED"},"address":{"status":403,"code":"PHONE_REQUIRED"},"profile":{"status":403,"code":"PHONE_REQUIRED"},"topup":{"status":403,"code":"PHONE_REQUIRED"}} |
| 1.7 | Unauthenticated calls (no token) get 401 on orders, addresses, profile, wallet | PASS | {"orders":401,"addresses":401,"profile":401,"wallet":401} |
| 1.8 | Phone customer can save an address (the gate lets a verified phone through) | PASS | {"ok":true,"addresses":[{"id":"adr_49b32932cd9b3827","label":"Home","recipientName":"Asha Verma","phone":"9876543210","fullAddress":"12 Test Street, Anna Nagar","city":"Chennai","pincode":"600040","landmark":"Park","isDefault":tru... |
| 1.9 | account/create is rate limited per IP (10 an hour): the 11th call from one address gets 429 | PASS | [401,401,401,401,401,401,401,401,401,401,429] |

### 2 Customers

| # | Check | Result | Evidence / reason |
|---|---|---|---|
| 2.1 | Support role restricts a customer (reason required); overlay admin_customers/{uid}.restricted is written | PASS | {"overlay":{"restricted":true,"securityEvents":[{"at":"2026-12-02T12:10:54.683Z","type":"ESCALATED","detail":"Restricted: E2E fraud review"}],"id":"DlJHp9uHllFPIuEx71jCBOtrtdws","overlayUpdatedAt":"2026-12-02T12:10:54.683Z"},"resp... |
| 2.2 | Shop refuses an order from the restricted customer: 403 ACCOUNT_RESTRICTED, no order written, stock untouched | PASS | {"ok":false,"code":"ACCOUNT_RESTRICTED","error":"Orders are paused on this account. Please contact GlowVai support for help."} |
| 2.3 | A restricted customer can still browse and read their account (orders list, wallet, profile) and open a ticket | PASS | {"orders":200,"wallet":200,"profile":200,"ticket":{"ok":true,"ticketId":"TKT-APP-MX634443A8BB"}} |
| 2.4 | Role limits: an Auditor cannot restrict (refused and audited as REJECTED) | PASS | {"ok":false,"error":"Not permitted: Read-only Auditor cannot perform customer.restrict."} |
| 2.5 | Unrestrict: the next order from the same customer is accepted | PASS | {"orderId":"GV-261202-4A409A","overlay":{"securityEvents":[{"at":"2026-12-02T12:10:54.683Z","type":"ESCALATED","detail":"Restricted: E2E fraud review"},{"at":"2026-12-02T12:10:55.456Z","type":"ESCALATED","detail":"Restriction lift... |
| 2.6 | Admin Customers shows the restricted flag change (list reflects overlay) and the new order count | PASS | {"restricted":false,"orderCount":1} |
| 2.7 | Profile correction (name) is saved as an overlay and shown by the admin; the shop profile route does not read it (audit gap 14) | FAIL | the shop profile still shows "Before Name": the correction is admin-only (overlay name=Corrected Name) :: {"overlayName":"Corrected Name","shopName":"Before Name"} |
| 2.8 | Reveal contact (phone) returns the full number to staff with the right role and writes an audit entry | PASS | {"revealed":true,"financeDenied":403} |
| 2.9 | Privacy request: create (ACCESS) appears on the customer in admin with status OPEN | PASS | {"requestId":"PRV-1","type":"ACCESS","status":"OPEN"} |
| 2.10 | Privacy request: staff complete it; status becomes COMPLETED (customer-level request needs privacy.manage, no step-up in this flow) | PASS | {"status":"COMPLETED"} |
| 2.11 | Deletion request from the shop -> admin Privacy queue -> PROCESSING -> COMPLETED needs step-up and the full checklist | PASS | {"customerSees":"COMPLETED","usersDocStillExists":true,"note":"completion marks the request only; data is not deleted (audit gap 9)"} |
| 2.12 | After a COMPLETED deletion request the customer's personal data is gone from users/{uid} (PRD 11) | FAIL | users/{uid} still holds phone/name after the deletion request was completed :: {"name":"Before Name","hasPhone":true} |

### 3 Catalogue

| # | Check | Result | Evidence / reason |
|---|---|---|---|
| 3.1 | Admin creates a product (POST /api/admin/products): PUBLISHED, createdBy staff, audit record written | PASS | {"pid":"hA0QrvfRJYVV6VdQNO6J","audit":[{"action":"product.create","actor":"E2E Super Admin"}]} |
| 3.2 | Role limits: Support cannot create a product (403), Auditor cannot edit one | PASS | {"supportCreate":403,"auditorEdit":403} |
| 3.3 | Validation: price 0 and unknown category are refused with a plain sentence | PASS | {"price0":"Price must be between 1 and 100000.","category":"Choose a category."} |
| 3.4 | Admin hides a product: the shop refuses orders for it (409); re-publishing makes it orderable again | PASS | {"hiddenRefusal":"One of the products is no longer available. Remove it from your bag and try again.","afterRepublish":"GV-261202-59774A"} |
| 3.5 | Admin price edit reaches checkout: the shop prices the next order at the new price (never a client price) | PASS | {"subtotal":900,"grandTotal":900} |
| 3.6 | Admin catalogue list (GET /api/admin/products) returns the products the shop reads | PASS | {"count":2} |

### 4 Orders

| # | Check | Result | Evidence / reason |
|---|---|---|---|
| 4.1 | COD order: server prices it (client unitPrice/total ignored), stores userId, status PLACED, platform stock 10 -> 8 | PASS | {"orderId":"GV-261202-C41E69","pricing":{"subtotal":800,"itemTotal":800,"deliveryFee":0,"discountAmount":0,"tip":0,"coinsRedeemed":0,"beautyProtectionTotal":0,"grandTotal":800},"stock":8,"reservation":[{"productId":"2zriCi2RKTephq... |
| 4.2 | Admin Orders list shows the order: customer, total, fulfilment CREATED, payment PENDING, COD, items | PASS | {"id":"GV-261202-C41E69","total":800,"fulfilment":"CREATED","payment":"PENDING","placedAt":"2026-12-02T12:10:59.845Z"} |
| 4.3 | Admin customer profile (detail) lists the order and the customer's order count is 1 | PASS | {"orders":["GV-261202-C41E69"],"orderCount":1} |
| 4.4 | Overview figures move: today's orders +1 and GMV +800 in getDailyMetrics | PASS | {"before":{"date":"2026-12-02","orders":3,"gmv":2200},"after":{"date":"2026-12-02","orders":4,"gmv":3000}} |
| 4.5 | Staff note (Support): saved in the admin_orders overlay with the signed-in staff name; NOT visible to the customer | PASS | {"overlayNote":{"at":"2026-12-02T12:11:00.585Z","actor":"E2E Support Exec","text":"Customer called, wants evening delivery"}} |
| 4.6 | Role limits: Auditor cannot add a note, Operations cannot cancel (PRD lists cancel as a manager control; audit R: owner decision) | PASS | {"auditorNote":403,"opsCancel":403} |
| 4.7 | Idempotency-Key: the same key twice returns the same order and takes stock once | PASS | {"orderId":"GV-261202-4B5924","replayed":true} |
| 4.8 | Stock: asking for more than is left is refused 409 OUT_OF_STOCK and nothing is written | PASS | {"ok":false,"code":"OUT_OF_STOCK","error":"Only 7 of E2E Stock Cleanser left. Lower the quantity in your bag and try again."} |
| 4.9 | Customer GET /api/shop/orders lists the order with server price and PLACED status | PASS | {"status":"PLACED","pricing":{"subtotal":800,"itemTotal":800,"deliveryFee":0,"discountAmount":0,"tip":0,"coinsRedeemed":0,"beautyProtectionTotal":0,"grandTotal":800}} |
| 4.10 | Admin cancel needs a reason (empty refused), then cancels: shop order CANCELLED with reason, stock restored | PASS | {"shopStatus":"CANCELLED","reason":"Customer asked to cancel","stockBefore":7,"stockAfter":9} |
| 4.11 | Customer sees the cancellation: GET orders and GET order tracking show CANCELLED with the reason | PASS | {"listStatus":"CANCELLED","reason":"Customer asked to cancel"} |
| 4.12 | A second admin cancel is refused (already cancelled) and does not restore stock twice | PASS | {"ok":false,"error":"Order GV-261202-C41E69 is cancelled and can no longer be cancelled by staff."} |
| 4.13 | Customer cancels their own order in the shop: admin Orders shows CANCELLED with the customer's reason | PASS | {"fulfilment":"CANCELLED","reason":"Ordered by mistake"} |
| 4.14 | Vendor/rider status change (simulated on the shop order) is visible to the customer and in admin Orders | PASS | {"customer":"PACKED","admin":"PREPARING","note":"the vendor and rider apps own these transitions; they were simulated by writing the shop order"} |
| 4.15 | Admin 'mark ready for pickup' on an order moves the shop status the customer sees (audit: pickup is admin-only) | FAIL | admin shows READY_FOR_PICKUP but the shop order is PACKED and the customer sees PACKED: the action changed only the admin record :: {"shopStatus":"PACKED","customerSees":"PACKED"} |
| 4.16 | Admin 'out for delivery' / delivered by staff on a created order is refused until pickup (state machine) and writes nothing to the shop | PASS | {"ok":false,"error":"GV-261202-8CDC37 is created, not out for delivery."} |
| 4.17 | Order rate limits: a 4th order inside 10 minutes from one customer gets 429 (burst guard 3 per 10 minutes) | PASS | [200,200,200,429] |
| 4.18 | Validation: bad pincode, empty bag and a 21-line bag are refused; no order written | PASS | {"pincode":"Enter a 6-digit pincode.","empty":"Your bag is empty."} |

### 5 Returns and Refunds

| # | Check | Result | Evidence / reason |
|---|---|---|---|
| 5.1 | Customer cannot request a return on an order that is not delivered (409) | PASS | {"ok":false,"error":"This order has not been delivered yet."} |
| 5.2 | Customer requests a return on a delivered order: 201, status REQUESTED, item lock stops a duplicate | PASS | {"returnId":"RT-6DE0EFFF100E3C158BD8","duplicate":"E2E Serum already has a return or replacement request."} |
| 5.3 | Admin Returns lists the request (listReturns) with order, type, reason and REQUESTED | PASS | {"status":"REQUESTED","type":"RETURN","orderId":"GV-261202-33C92D","reason":"DAMAGED"} |
| 5.4 | Admin approves and moves the return forward; the customer sees each state and a timeline; illegal jumps are refused | PASS | {"customer":"RECEIVED","timeline":["REQUESTED","APPROVED","PICKUP_SCHEDULED","RECEIVED"]} |
| 5.5 | Role limits: Finance cannot move a return; Auditor cannot either | PASS | {"finance":"Not permitted: Finance Manager cannot perform return.manage.","auditor":"Not permitted: Read-only Auditor cannot perform return.manage."} |
| 5.6 | Refund: shop ticket (REFUND_ISSUE, order linked) -> Support assigns and requests the refund -> order refund REQUESTED | PASS | {"refund":"REQUESTED","ticketAmount":500} |
| 5.7 | Approve refund needs Finance and a recent password confirmation (step-up): without it STEP_UP_REQUIRED; Support is refused | PASS | {"resolution":"Refund of ₹500 approved by E2E Finance Mgr. Cash on delivery: refund the cash by hand, then mark it done in Finance."} |
| 5.8 | Customer sees the ticket resolution text after the refund approval | PASS | {"status":"RESOLVED","resolution":"Refund of ₹500 approved by E2E Finance Mgr. Cash on delivery: refund the cash by hand, then mark it done in Finance."} |
| 5.9 | Finance marks the cash refund done (step-up, idempotency key): order refund COMPLETED, payment REFUNDED, a REFUND ledger entry is written | PASS | {"amount":-500,"ledgerBefore":0,"ledgerAfter":1} |
| 5.10 | Finance numbers move: listLedger shows the refund; listSettlements and Overview read without error | PASS | {"entries":1} |
| 5.11 | Customer sees the refund on the order (payment status REFUNDED) in GET /api/shop/orders | PASS | {"method":"COD","status":"REFUNDED"} |
| 5.12 | Return can be marked REFUNDED after a completed cash refund (COD return -> refunded) | PASS | {"ok":true,"result":{"returnId":"RT-6DE0EFFF100E3C158BD8","from":"RECEIVED","to":"REFUNDED"}} |
| 5.13 | Online refund path: signed shop route refuses an unsigned or stale request (401) and answers 503 RAZORPAY_NOT_CONFIGURED to a signed one | PASS | {"unsigned":401,"stale":401,"signed":"RAZORPAY_NOT_CONFIGURED"} |
| 5.14 | Online refund to Razorpay end to end (admin approve -> shop -> Razorpay refund -> PROCESSED) | NOT RUN | Not run: needs real Razorpay keys and the Razorpay API; none are available and no external payment service may be called from this harness. |

### 6 Support

| # | Check | Result | Evidence / reason |
|---|---|---|---|
| 6.1 | Customer creates a ticket in the shop: admin_tickets doc with OPEN, NORMAL, unassigned, SLA due time | PASS | {"id":"TKT-APP-MX634G272A3B","status":"OPEN","priority":"NORMAL","dueAt":"2026-12-03T12:11:10.543Z"} |
| 6.2 | Counterfeit complaint is escalated automatically (URGENT) | PASS | {"priority":"URGENT","escalated":true} |
| 6.3 | Admin Support lists the ticket with the customer id and category | PASS | {"id":"TKT-APP-MX634G272A3B","status":"OPEN","assignee":null} |
| 6.4 | A reply to an unassigned ticket is refused/needs an owner; after assigning, the reply is accepted | PASS | {"beforeAssign":400,"beforeAssignMsg":"TKT-APP-MX634G272A3B needs an owner before the customer is contacted.","afterAssign":200} |
| 6.5 | Customer-visible text rules: a staff reply containing a phone number or an email is refused | PASS | {"phone":"Customer messages cannot contain phone numbers or email addresses.","email":"Customer messages cannot contain phone numbers or email addresses."} |
| 6.6 | Customer sees the staff reply in GET /api/shop/support; the internal note is never shown | PASS | {"messages":[{"kind":"STAFF","text":"Hello, we are checking this with the courier."}]} |
| 6.7 | Customer replies via /api/shop/support/reply: admin sees a CUSTOMER message | PASS | {"messages":2} |
| 6.8 | Another customer cannot reply to or read this ticket | PASS | {"reply":404} |
| 6.9 | Resolve needs a reason; customer sees RESOLVED with the resolution text and can no longer reply; reopen brings it back | PASS | {"resolved":"RESOLVED","replyWhenResolved":409,"afterReopen":"OPEN"} |
| 6.10 | Role limits: Finance cannot reply or resolve; Auditor cannot assign | PASS | {"finance":"Not permitted: Finance Manager cannot perform ticket.resolve.","auditor":"Not permitted: Read-only Auditor cannot perform ticket.assign."} |
| 6.11 | Ticket rate limit: a customer can open 5 tickets an hour, the 6th gets 429 | PASS | [200,200,200,200,200,429] |

### 7 Offers and Flash sales

| # | Check | Result | Evidence / reason |
|---|---|---|---|
| 7.1 | Role limit: only Super Admin may create offers (Finance and Support refused); invalid input is refused with a sentence | PASS | {"invalid":"A percentage off must be between 1% and 50%."} |
| 7.2 | Admin creates a 10% code offer: stored in 'offers' with updatedBy = session name; duplicate code refused | PASS | {"id":"8f0e1478-a1ac-42ab-ac31-09bc5a1cd3bb","duplicate":"The code E2E10 is already used by another offer. Choose a different code."} |
| 7.3 | Shop quote applies the code: discount = 10% of the server price (never the client's) | PASS | {"ok":true,"subtotal":2000,"flashSavings":0,"chosen":{"source":"code","code":"E2E10","offerId":"8f0e1478-a1ac-42ab-ac31-09bc5a1cd3bb","discount":200,"label":"10% off."}} |
| 7.4 | Checkout applies the code: order stores couponCode and discountAmount; grand total = subtotal - discount + fees | PASS | {"pricing":{"subtotal":2000,"itemTotal":2000,"deliveryFee":0,"discountAmount":200,"tip":0,"coinsRedeemed":0,"beautyProtectionTotal":0,"grandTotal":1800}} |
| 7.5 | Per-customer limit: the same customer cannot use the code a second time (400) | PASS | {"ok":false,"code":"COUPON_INVALID","error":"You have already used this code."} |
| 7.6 | Total limit 2: a second customer can use it, a third is told it is fully used; a cancelled order frees one use | PASS | {"thirdBefore":"This offer is fully used.","thirdAfterCancel":200} |
| 7.7 | Switch off: setOfferEnabled(false) makes the shop refuse the code at once; on again restores it | PASS | {"off":"That coupon code is not valid.","on":{"source":"code","code":"E2E10","offerId":"8f0e1478-a1ac-42ab-ac31-09bc5a1cd3bb","discount":100,"label":"10% off."}} |
| 7.8 | Expiry and start: an expired code and a not-yet-started code are refused by the shop | PASS | {"expired":"This offer has ended.","future":"This offer has not started yet."} |
| 7.9 | Minimum order value is enforced (code with minimum 5000 refused on a 1000 bag) | PASS | {"ok":false,"error":"Add ₹4000 more of eligible items to use this code."} |
| 7.10 | Automatic offer (no code) is applied by the quote without any code | PASS | {"source":"auto","code":null,"offerId":"a8f8aa46-636b-4902-aefe-b50292700edb","discount":50,"label":"₹50 off."} |
| 7.11 | Admin creates a flash sale; role limit (Finance refused); it appears in the public /api/shop/flash-sales with the sale price | PASS | {"listed":{"id":"2adaabd8-2c2f-4bb6-9087-816943986fb8","remaining":3,"item":{"productId":"pA9O2txAKRhJ2SEuQLIU","name":"E2E Flash Product","price":1000,"salePrice":800}}} |
| 7.12 | Checkout prices flash units: buying 3 with per-customer limit 2 gives 2 units at 800 and 1 at 1000 (total 2600) | PASS | {"subtotal":2600,"flashUnits":2} |
| 7.13 | Sale unit cap (3): after 2 units went, a new customer gets only the 1 remaining unit at the sale price | PASS | {"subtotal":1800} |
| 7.14 | Switch off and expiry: a disabled sale and a sale whose end time passed give no discount | PASS | {"on":800,"off":1000,"expired":1000} |
| 7.15 | A past end time is refused when creating a flash sale | PASS | {"ok":false,"error":"The sale cannot end in the past. Choose a later end time."} |
| 7.16 | Two overlapping sales on one product: when the first is sold out the second still applies (the shop picks the first sale by document id) | FAIL | second sale price; the sold-out first sale shadows it (subtotal 1000): expected 700, got 1000 |

### 8 Coins, Wallet, Referrals

| # | Check | Result | Evidence / reason |
|---|---|---|---|
| 8.1 | New customer: admin getWallet and shop /api/shop/coins both start at 0 | PASS | {"admin":0,"shop":0} |
| 8.2 | Coin credit needs Finance/Super and a recent password confirmation: Support refused, no step-up -> STEP_UP_REQUIRED | PASS | {"support":403,"noStepUp":"STEP_UP_REQUIRED"} |
| 8.3 | Credit 200 coins with step-up: ledger entry ADMIN_ADJUSTMENT written with the staff name; same request key again changes nothing | PASS | {"entry":{"type":"CREDIT","source":"ADMIN_ADJUSTMENT","amount":200,"balanceAfter":200,"actor":"E2E Finance Mgr"}} |
| 8.4 | Shop wallet and coins API show 200; history shows the entry without the staff name | PASS | {"shopBalance":200,"wallet":{"balance":200,"rupeesValue":200,"rate":{"coinsPerRupee":1,"line":"₹1 = 1 GlowVai Coin"},"notice":"GlowVai Coins can be used on your next order. They are not cash and cannot be withdrawn.","limits":{"mi... |
| 8.5 | Debit 50 -> 150; a debit larger than the balance is refused and changes nothing | PASS | {"debit":{"duplicate":false,"balance":150},"overDebit":"This debit is larger than the customer balance, so it would make the balance negative. Nothing was changed."} |
| 8.6 | Checkout redeems coins: 100 coins off a 1000 bag (cap 20% = 200): balance 150 -> 50, pricing.coinsRedeemed 100; over the cap refused | PASS | {"overCap":"You can use at most 150 coins on this order.","pricing":{"subtotal":1000,"itemTotal":1000,"deliveryFee":0,"discountAmount":50,"tip":0,"coinsRedeemed":100,"beautyProtectionTotal":0,"grandTotal":850}} |
| 8.7 | Admin cancels that order: the 100 coins return to the wallet once (ledger ORDER_CANCELLED) | PASS | {"balance":150} |
| 8.8 | Referral: referrer GET /api/shop/referral creates a code; referee applies it once (second code refused); self-referral refused | PASS | {"code":"2VQ6SMCW","selfReferral":"You cannot use your own referral code.","second":"You have already used a referral code on this account."} |
| 8.9 | Admin Referrals lists the referee/referrer link | PASS | {"rows":2,"sample":{"uid":"Dg9ALJnBD17yWh7vy4qimLm6uDpW","appliedCode":"2VQ6SMCW","appliedAt":1796213483200,"referrerUid":"uUo3bMkXH3BxJYZfPKFRzUFYEswb","rewardStatus":"PENDING","id":"Dg9ALJnBD17yWh7vy4qimLm6uDpW"}} |
| 8.10 | Reward not given before the first order is delivered; after delivery the signed internal route grants 50 + 50 coins exactly once | PASS | {"referee":50,"referrer":50,"second":"ALREADY_GRANTED"} |
| 8.11 | Reward is granted automatically when the order becomes DELIVERED (no manual call) | FAIL | referee balance 0: no reward was granted on delivery; nothing calls the reward route: expected 50, got 0 |
| 8.12 | Wallet top-up without Razorpay: clear error, no coins or ledger written | PASS | {"status":502,"error":"We could not start the payment. Please try again in a moment."} |
| 8.13 | Wallet top-up through Razorpay and gift-card purchase end to end | NOT RUN | Not run: needs Razorpay (keys and API). Also, the admin has no gift-card screen or method, so there is no admin side to connect for gift cards. |

### 9 Subscriptions

| # | Check | Result | Evidence / reason |
|---|---|---|---|
| 9.1 | A product is not subscribable until the admin allows it: the shop refuses; after setProductSubscribable(true) it accepts | PASS | {"refusedBefore":"This product cannot be subscribed to. Only products marked for subscriptions can be.","subId":"sub_427a8bae386ddf3968ee"} |
| 9.2 | Admin Subscriptions lists it (ACTIVE, interval 4, next run date) | PASS | {"status":"ACTIVE","intervalWeeks":4,"nextRunAt":1798632688728} |
| 9.3 | Admin pauses: the shop document is PAUSED with no next run; the customer GET shows PAUSED | PASS | {"status":"PAUSED"} |
| 9.4 | A paused subscription is skipped by the cron run (no order created) | PASS | {"cron":200,"summary":{"ok":true,"status":"RAN","runDate":"2026-12-02","processed":1,"created":0,"skipped":{"NOT_ACTIVE":1}}} |
| 9.5 | Resume: ACTIVE with a next run; the cron then creates exactly one COD order for it, priced by the server, and moves nextRunAt forward | PASS | {"orderId":"GV-261202-CAF190","cron2":200} |
| 9.6 | Cancel: CANCELLED, customer sees it, cannot be resumed; Auditor cannot pause | PASS | {"customer":"CANCELLED","resumeAfterCancel":"Only a paused subscription can be resumed."} |
| 9.7 | Cron route refuses a missing or wrong bearer secret (401) | PASS | {"none":401,"wrong":401} |

### 10 Reviews and Questions

| # | Check | Result | Evidence / reason |
|---|---|---|---|
| 10.1 | Only a buyer with a delivered order can review: a customer without one is refused | PASS | {"status":403,"error":"You can review this product after your order containing it is delivered."} |
| 10.2 | Review is stored PENDING and is NOT in the public product API yet | PASS | {"status":"PENDING","publicCount":0} |
| 10.3 | Admin Reviews lists it with the masked name and the product name | PASS | {"status":"PENDING","displayName":"M••••","productName":"uhyu3oVpeYKtD2Lz0G9l"} |
| 10.4 | Approve: the public product API now shows the review and the rating summary moves (1 review, average 4) | PASS | {"rating":{"average":4,"count":1},"review":{"rating":4,"name":"Meera"}} |
| 10.5 | Reject (reason required) hides it again and the totals drop back; customer own view shows REJECTED | PASS | {"public":{"average":null,"count":0},"own":"REJECTED"} |
| 10.6 | Role limits: Finance and Auditor cannot moderate | PASS | {"finance":"Not permitted: Finance Manager cannot perform review.moderate."} |
| 10.7 | Contact details in a review are refused (phone number / link filter) | PASS | {"ok":false,"error":"Email addresses and phone numbers cannot be posted here."} |
| 10.8 | Question: customer asks -> PENDING and not public; admin approves and answers; the public Q&A API then shows question and answer | PASS | {"question":{"id":"q_mx634wzd_adbf7a4b","text":"Is this suitable for oily skin in summer?","askedBy":"Meera","createdAt":"2026-12-02T12:11:32.473Z","answer":{"text":"Yes, it is light and non greasy, fine for oily skin.","answeredA... |
| 10.9 | Take down an approved question: moderateQuestion(REJECTED) removes it from the public API | PASS | {"changed":true,"status":"REJECTED"} |

### 11 Notifications

| # | Check | Result | Evidence / reason |
|---|---|---|---|
| 11.1 | Admin sends a template message about the customer's order: the customer inbox API shows it (title, unread count +1) | PASS | {"result":{"type":"return_update","title":"Return update","duplicate":false,"inApp":true,"pushSent":false,"message":"Push not sent: the customer has no device registered for push."},"item":{"id":"PpeDj5Gn42dHPTFW8R9X","type":"retu... |
| 11.2 | The same message for the same order is not sent twice (duplicate = true, inbox unchanged) | PASS | {"type":"return_update","title":"Return update","duplicate":true,"inApp":true,"pushSent":false,"message":"Already sent for this customer and order. Nothing new was sent."} |
| 11.3 | Free text is not accepted: only templates (an unknown field or type is refused); a reason is required | PASS | {"custom":"The message cannot include \"body\". Choose a template instead.","type":"Choose a message template from the list.","reason":"Give a short reason for the message. It is recorded in the audit trail."} |
| 11.4 | An order that is not this customer's cannot be the subject (refused) | PASS | {"ok":false,"error":"That order does not belong to this customer."} |
| 11.5 | Role limits: Finance and Auditor cannot send customer messages; the shop route refuses unsigned calls | PASS | {"finance":403,"auditor":403,"unsigned":401} |
| 11.6 | Customer marks the notification read; the unread count drops | PASS | {"before":2,"after":0} |
| 11.7 | Push delivery to the device (FCM) and alert acknowledgements | NOT RUN | Push was not run: no FCM credentials or device token exist in the emulator setup (the admin result reports pushSent false). Alert acknowledgement is admin-only by design (audit module 18). |

### 12 Affiliates

| # | Check | Result | Evidence / reason |
|---|---|---|---|
| 12.1 | A brand new account (under 7 days, no verified email) cannot apply (403); an eligible one can | PASS | {"fresh":"ACCOUNT_TOO_NEW","eligible":{"ok":true,"status":"APPLIED"}} |
| 12.2 | Admin Affiliates lists the application as APPLIED; Finance/Auditor cannot review | PASS | {"id":"6FRg8UIjEI8RhNdZ","status":"APPLIED"} |
| 12.3 | Operations approves: status APPROVED and a link code is issued; the customer's affiliate dashboard shows it | PASS | {"linkCode":"PED8HP8Y"} |
| 12.4 | Click on the affiliate link counts once per visitor per day and sets the signed attribution cookie | PASS | {"cookies":["gv_vid","gv_aff"]} |
| 12.5 | An order placed by another customer with that cookie carries affiliateCode on the shop order and in the admin order | PASS | {"orderId":"GV-261202-DBD5AF","affiliateCode":"PED8HP8Y"} |
| 12.6 | The affiliate's own order does not earn attribution (self-purchase) | PASS | {"ok":true} |
| 12.7 | Admin summaries show the click and the attributed order for the link | PASS | {"applicationId":"6FRg8UIjEI8RhNdZ","applicationStatus":"APPROVED","linkCode":"PED8HP8Y","linkActive":true,"clicksLast30Days":1,"clicksAllTime":1,"attributedOrderCount":1,"attributedOrderValueRupees":450} |
| 12.8 | Admin switches the link off: a later order with the same cookie has no affiliateCode | PASS | {"ok":true} |
| 12.9 | Reject path: a second applicant is rejected with a reason and cannot get a link | PASS | {"from":"APPLIED","to":"REJECTED","linkCode":null} |

### 13 Audit log and figures

| # | Check | Result | Evidence / reason |
|---|---|---|---|
| 13.1 | Every admin mutation made by the earlier checks wrote an audit entry with the right actor and role (34 expected) | PASS | {"entries":108,"expected":34} |
| 13.2 | Every entry has actor, role, action, entity, outcome, a timestamp and a correlation id; sign-ins are logged too | PASS | {"checked":108} |
| 13.3 | The actor is the signed-in session name, not what the browser sends: a call that names someone else is logged under the session | PASS | {"status":400,"matchingEntries":0} |
| 13.4 | Money and coin entries carry the amount in the detail (refund.complete, wallet.adjust) | PASS | {"wallet":{"detail":"CREDIT 200 coins: Goodwill for late parcel","after":"balance 200"},"refund":"Cash refund of ₹500 handed back by E2E Finance Mgr: Handed cash back at door"} |
| 13.5 | Super Admin reads the trail through the rpc (listAudit) and finds entries by actor and action (searchAudit) | PASS | {"listed":50,"filtered":4} |
| 13.6 | Read access: a Support Executive (no Audit module) cannot read the audit trail | FAIL | support read the audit trail (HTTP 200): every role holds the Overview module, which opens the audit read (audit gap R2) :: 200 |
| 13.7 | Audit records cannot be changed through the console: no rpc method edits or deletes an entry | PASS | {"ok":true} |
| 13.8 | Overview: getDailyMetrics order count for today equals the orders in the shop database, and GMV equals the sum of their totals | PASS | {"orders":35,"gmv":26132} |
| 13.9 | Customers figure: the admin customer count equals the users documents; a new sign-up moves it by one | PASS | {"before":43,"after":44} |
| 13.10 | Customer-ops tiles follow the shop data: a new customer question raises 'pending questions' by one | PASS | {"before":0,"after":1} |
| 13.11 | Notifications Centre alerts: a cancelled order shows as an ORDER alert; acknowledging needs alert.manage | PASS | {"key":"order-failed-GV-261202-33133A","trigger":"Order cancelled"} |
