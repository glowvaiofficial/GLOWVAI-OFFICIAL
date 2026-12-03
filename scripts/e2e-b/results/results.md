### M1 Vendors (47 pass, 0 fail, 0 skipped, 4 info)

| # | Check | Result | Evidence |
|---|---|---|---|
| 1.01 | Unverified vendor can call GET /me (state NO_APPLICATION) | PASS | status 200 state NO_APPLICATION |
| 1.02 | Unverified vendor refused on other routes (EMAIL_NOT_VERIFIED) | PASS | status 403 code EMAIL_NOT_VERIFIED |
| 1.03 | POST /api/vendor/application creates the application | PASS | statuses 200,200,200,200,200 |
| 1.04 | vendorApplications/VAPP-{uid} written with PENDING_APPROVAL | PASS | doc status PENDING_APPROVAL |
| 1.05 | Application keeps masked bank (IFSC masked, last 4 only), no full account | PASS | {"holderName":"Owner 1","bankName":"HDFC Bank","ifsc":"HDFC0••••34","accLast4":"1234"} |
| 1.06 | Admin Vendors queue lists the application (SUBMITTED) | PASS | status 200, row SUBMITTED |
| 1.07 | Admin row carries GST, registration, masked PAN and bank, service pincodes | PASS | {"gst":"29ABCDE1234F1Z5","pan":"••••••234F","pins":["560001","560034"]} |
| 1.08 | Admin KYC field is read from the application: PENDING once the PAN and the bank account are submitted (never VERIFIED until staff verify it) | PASS | kyc PENDING |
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
| 1.20 | Overlay admin_vendors/VAPP-{uid}: applicationStatus APPROVED, operationalStatus ACTIVE, overlayUpdatedAt set | PASS | {"a":"APPROVED","o":"ACTIVE","at":"2026-12-03T08:51:27.957Z"} |
| 1.21 | Reject needs a reason and sets REJECTED | PASS |  |
| 1.22 | Reject without a reason is refused | PASS | A reason is required for this action. |
| 1.23 | requestDocuments -> DOCUMENTS_REQUESTED | PASS |  |
| 1.24 | Vendors C and D approved through the same gates | PASS |   |
| 1.25 | Vendor /me right after approval (cache up to 30 s): record of staleness | INFO | state SUBMITTED (cache hit means stale) |
| 1.26 | Admin approval reaches the vendor API (/me APPROVED_ACTIVE, canOperate) | PASS | visible after 29s |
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
| 1.37 | Suspension reaches the vendor API (/me SUSPENDED, canOperate false) | PASS | after 30s |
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
| 1.48 | Reactivation reaches the vendor API | PASS | after 30s |
| 1.49 | Admin profile edit (service area / hours) reaches the vendor API (/me servicePincodes, operatingHours) | PASS | after 0s: overlay serviceArea=999999; vendor /me pincodes=["999999"] hours={"openTime":"10:00","closeTime":"20:00","isOpenToday":true}; own application doc unchanged=["560001","560034"] |
| 1.50 | Audit trail holds vendor.status_change for the suspension with the actor name | PASS | entries 30 |
| 1.51 | A vendor who has just applied shows in the admin Vendors list within the 10 s read window | PASS | visible after 10s |

### M2 Orders (40 pass, 0 fail, 0 skipped, 1 info)

| # | Check | Result | Evidence |
|---|---|---|---|
| 2.01 | Customer (phone-verified) places a COD order | PASS | status 200 GV-261203-60F150 |
| 2.02 | Order doc: PLACED, no vendor yet, priced from the catalogue (500x2 + 300 = 1300 items) | PASS | {"s":"PLACED","v":null,"itemTotal":1300,"fee":0} |
| 2.03 | Platform stock reserved at order time (p-serum 20 -> 18) | PASS | stock 18 |
| 2.04 | Offered to the pincode-matched online vendors V1 and V2 | PASS | V1 true V2 true (status 200/200) |
| 2.05 | NOT offered to the vendor serving another pincode (V3) | PASS | V3 sees offer: false |
| 2.06 | NOT offered to an offline vendor (V4) | PASS | V4 sees offer: false |
| 2.07 | Offer shows no customer phone, address or userId (privacy) | PASS | {"substitutionPreference":null,"timeline":[],"orderId":"GV-261203-60F150","reference":"GV-261203-60F150","status":"PLACED","vendorStatus":"PENDING","isOffer":tr |
| 2.08 | Admin Orders list shows the order, fulfilment CREATED, total 1300+fee | PASS | {"f":"CREATED","total":1300,"items":2} |
| 2.09 | Atomic accept: two vendors race, exactly one wins, the other gets ORDER_ALREADY_ASSIGNED | PASS | V1 409 ORDER_ALREADY_ASSIGNED; V2 200  |
| 2.10 | Order doc: VENDOR_ACCEPTED with vendorUid and stockReservation | PASS | {"s":"VENDOR_ACCEPTED","vu":"0PTuHrDZh0wrrqQ4CWMCsD0MPyfD","res":true} |
| 2.11 | Winner's vendor stock decremented (10 -> 8) | PASS | stock 8 |
| 2.12 | Loser's stock untouched (10) | PASS | stock 10 |
| 2.13 | Order disappears from the losing vendor's offers | PASS |  |
| 2.14 | Admin sees ASSIGNED after vendor accepts (offeredTo carries the vendor) | PASS | fulfilment ASSIGNED, offeredTo ["VAPP-0PTuHrDZh0wrrqQ4CWMCsD0MPyfD"] |
| 2.15 | Pack refused until every item is ticked (ITEMS_NOT_CHECKED) | PASS | 400 ITEMS_NOT_CHECKED |
| 2.16 | Vendor packs the order | PASS | 200  |
| 2.17 | Admin sees PREPARING (shop PACKED) | PASS | fulfilment PREPARING |
| 2.18 | Customer /api/shop/orders shows the shop status PACKED | PASS | PACKED |
| 2.19 | Admin markReadyForPickup accepted (issues a pickup token) | PASS | token issued |
| 2.20 | Admin markReadyForPickup updates the SHOP order status (READY_FOR_PICKUP) | PASS (known gap) | shop orders.status stays READY_FOR_PICKUP; admin overlay fulfilment=READY_FOR_PICKUP |
| 2.21 | Customer sees READY_FOR_PICKUP after the admin action | PASS (known gap) | customer still sees READY_FOR_PICKUP |
| 2.22 | Vendor app sees the admin ready-for-pickup | PASS (known gap) | vendor sees status READY_FOR_PICKUP/PACKED |
| 2.23 | Admin verifyPickupToken works against the admin token | PASS |  |
| 2.24 | verifyPickupToken records the pickup in the admin (PICKED_UP) and leaves the SHOP order READY_FOR_PICKUP (out for delivery needs a partner) | PASS | shop status READY_FOR_PICKUP; admin PICKED_UP |
| 2.25 | Admin markOutForDelivery with NO delivery partner is refused and the shop order is unchanged (by design); with a partner it moves the shop order (m03 3.16d) | PASS | ok=false Give the order to a delivery partner before it goes out.; shop status READY_FOR_PICKUP; event added=false |
| 2.26 | Vendor marks ready for pickup (the route that owns the status) | PASS | 200 ; shop status READY_FOR_PICKUP |
| 2.27 | Admin shows the verified pickup (PICKED_UP) while the shop is READY_FOR_PICKUP; the vendor ready call is a harmless repeat | PASS | admin PICKED_UP; shop READY_FOR_PICKUP |
| 2.28 | Admin read cache: a change by another app can lag up to 60 s without an admin write | INFO | admin still shows PICKED_UP |
| 2.29 | Vendor can decline an offer (it then leaves their list, stays for others) | PASS | 200  |
| 2.30 | After decline: not in V1 offers, still offered to V2 | PASS |  |
| 2.31 | Admin reofferOrder to a pincode-matched vendor | PASS | ok |
| 2.32 | Admin retryMatching finds a vendor | PASS | ok |
| 2.33 | Admin re-offer/retry has any effect on the shop order or the vendor offer pool | PASS | shop order vendorId=null, dispatch={"declines":[{"vendorUid":"lu09U54nTu2rZ3X1lAGryF6Rul0a","reason":"OUT_OF_STOCK","at":1796288041936}],"declinedBy":[],"reoffered":true,"reofferedAt":1796288042360,"reofferedBy":"E2E super admin T |
| 2.32b | After retryMatching the store that declined sees the order again (declinedBy cleared, no target) | PASS | {"declines":[{"vendorUid":"lu09U54nTu2rZ3X1lAGryF6Rul0a","reason":"OUT_OF_STOCK","at":1796288041936}],"declinedBy":[],"reoffered":true,"reofferedAt":1796288042360,"reofferedBy":"E2E super admin Tester"} |
| 2.33b | Targeted re-offer: only the chosen store (V2) sees the order, others do not | PASS |  target=0PTuHrDZh0wrrqQ4CWMCsD0MPyfD |
| 2.33c | Re-offer to a store that does not serve the pincode is refused | PASS | E2E Store 13 does not serve pincode 560001. |
| 2.34 | Admin cancelOrder accepted | PASS |  |
| 2.35 | Cancel writes status CANCELLED on the shop order | PASS | CANCELLED |
| 2.36 | Cancel returns platform stock (+2) | PASS | stock 6 -> 8 |
| 2.37 | Customer sees CANCELLED | PASS |  |
| 2.38 | Vendor cannot accept a staff-cancelled order (ORDER_CANCELLED / not offered) | PASS | 409 ORDER_CANCELLED |

### M3 Delivery (35 pass, 0 fail, 0 skipped, 0 info)

| # | Check | Result | Evidence |
|---|---|---|---|
| 3.01 | Admin createPartner (name, phone, vehicle, 6-digit PIN) | PASS | MP-001 |
| 3.02 | Shop deliveryPartners/{id} holds phoneHash and pinHash (no plain phone or PIN) | PASS | name,vehicle,active,phoneHash,pinHash,pinSetAt,createdAt,createdBy |
| 3.03 | Weak PIN refused | PASS | That PIN is too easy to guess. Choose another. |
| 3.04 | Admin partner list masks the phone | PASS | {"id":"MP-001","name":"Ravi Kumar","phoneMasked":"+91 •••••• 0001","vehicle":"BIKE","active":true,"createdAt":"2026-12-03T08:54:03.751Z","createdBy":"E2E super  |
| 3.05 | Wrong PIN refused (401/400, generic message) | PASS | 401 The phone number or PIN is not right. |
| 3.06 | Rider signs in with the admin-created phone + PIN (gv_rider cookie) | PASS | 200  |
| 3.07 | GET /api/rider/me returns the partner first name | PASS | {"ok":true,"partner":{"firstName":"Ravi"}} |
| 3.08 | Order accepted, packed and made ready by the vendor | PASS | 200/200/200 |
| 3.09 | Rider sees no delivery before an assignment | PASS | {"ok":true,"deliveries":[]} |
| 3.10 | Admin assignPartner to a READY_FOR_PICKUP order | PASS |  |
| 3.11 | Shop order carries deliveryPartnerId and name | PASS | {"id":"MP-001","n":"Ravi Kumar"} |
| 3.12 | Rider /api/rider/deliveries lists the assignment | PASS | {"ok":true,"deliveries":[{"orderId":"GV-261203-7E6E63","status":"READY_FOR_PICKUP","itemsCount":1,"area":"Indiranagar","pincode":"560001","payment":{"method":"COD","amountToCollect":329,"paid":false}, |
| 3.13 | Rider-safe row: no customer name, phone or full address | PASS | {"orderId":"GV-261203-7E6E63","status":"READY_FOR_PICKUP","itemsCount":1,"area":"Indiranagar","pincode":"560001","payment":{"method":"COD","amountToCollect":329 |
| 3.14 | Admin Orders row shows the partner | PASS | {"id":"MP-001","name":"Ravi Kumar","riderId":"partner:Ravi Kumar"} |
| 3.15 | Unknown partner refused | PASS | That delivery partner has no rider app record yet. Save them with a PIN first. |
| 3.16 | Admin markOutForDelivery before the pickup is verified is refused (needs PICKED_UP first) and the shop order is unchanged | PASS | ok=false The order is ready for pickup. It can go out only after the pickup is verified.; shop status READY_FOR_PICKUP |
| 3.16b | Pickup token issued and verified in the admin: admin PICKED_UP, shop still READY_FOR_PICKUP | PASS |  ; admin PICKED_UP |
| 3.17 | Rider start: READY_FOR_PICKUP -> OUT_FOR_DELIVERY on the shop order | PASS | 200 ; shop OUT_FOR_DELIVERY |
| 3.18 | Admin sees OUT_FOR_DELIVERY after the rider starts (the admin PICKED_UP overlay no longer masks the shop status) | PASS | OUT_FOR_DELIVERY |
| 3.16c | The admin follows the shop on a plain read too (no admin write in between) | PASS | OUT_FOR_DELIVERY |
| 3.19 | Customer sees OUT_FOR_DELIVERY | PASS |  |
| 3.20 | Vendor timeline shows HANDED_TO_RIDER | PASS | [{"at":1796288045745,"label":"Accepted"},{"at":1796288045822,"label":"Packed"},{"at":1796288045885,"label":"Ready for pickup"},{"at":1796288049889,"label":"Handed to delivery partner"}] |
| 3.20a | Before the rider marks arrival the customer cannot see the delivery code | PASS | {"available":false} |
| 3.20c | Rider "I have arrived" sets orders.riderArrivedAt | PASS | 200 1796288055353 |
| 3.20d | A repeat is harmless (arrival time unchanged) | PASS | 200 |
| 3.20b | After the rider marks arrival the customer can see the delivery code (stage 8) | PASS | code response true |
| 3.21 | Wrong delivery code refused | PASS | 400 WRONG_CODE |
| 3.22 | Customer code completes the delivery (DELIVERED + deliveredAt) | PASS | 200 shop DELIVERED |
| 3.23 | Admin sees DELIVERED | PASS | DELIVERED |
| 3.16d | Admin markOutForDelivery (partner assigned, pickup verified) moves the SHOP order to OUT_FOR_DELIVERY with one timeline event | PASS |   ; shop OUT_FOR_DELIVERY; event true |
| 3.16e | The customer sees OUT_FOR_DELIVERY after the admin step | PASS |  |
| 3.24 | Admin deactivates the partner | PASS |  |
| 3.25 | Deactivated partner loses rider access immediately | PASS | 401 |
| 3.26 | Deactivated partner cannot sign in again | PASS | 401 |
| 3.27 | Assigning an inactive partner is refused | PASS | This delivery partner is not active. |

### M4 Catalogue (24 pass, 0 fail, 1 skipped, 0 info)

| # | Check | Result | Evidence |
|---|---|---|---|
| 4.01 | Admin adds a product (POST /api/admin/products) | PASS | 200 wFg4VfYZ6uZloutzpvZG |
| 4.02 | Shop products/{id} written PUBLISHED with brandPrice 800 | PASS | {"s":"PUBLISHED","p":800} |
| 4.03 | A product with no stock field is orderable (untracked) and priced at 800 from the catalogue | PASS | 200 {"subtotal":800,"itemTotal":800,"deliveryFee":0,"discountAmount":0,"tip":0,"coinsRedeemed":0,"beautyProtectionTotal":0,"grandTotal":800} |
| 4.04 | Admin edits name and price (PATCH) | PASS | 200 {"ok":true,"id":"wFg4VfYZ6uZloutzpvZG","productName":"Catalogue Serum Pro","brandName":"E2E Brand"} |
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
| 5.06 | Movement history records the adjustment with the actor | PASS | {"id":"MOV-0001","at":"2026-12-03T08:54:30.972Z","vendorId":"VAPP-inv-vendor-uid","sku":"p-serum","bucket":"onHand","delta":10,"before":50,"after":60,"reason":"Cycle count","actor":"E2E super admin Te |
| 5.07 | Adjustment below the protected floor is refused | PASS | On-hand stock cannot fall below 0 (reserved, blocked, damaged and expired units). |
| 5.08 | Adjustment without a reason is refused | PASS | A reason is required for this action. |
| 5.09 | Support role cannot adjust stock (403) | PASS | 403 Not permitted: Support Executive cannot perform stock.adjust. |
| 5.10 | Inventory Manager can adjust stock | PASS |  |

### M6 Service areas (13 pass, 0 fail, 0 skipped, 1 info)

| # | Check | Result | Evidence |
|---|---|---|---|
| 6.01 | Admin createServiceArea (starts closed) | PASS |  |
| 6.02 | Saved in admin_serviceAreas | PASS | {"area":"Indiranagar E2E","configured":true,"reason":"New area","hours":"09:00 to 21:00","updatedBy":"E2E super admin Te |
| 6.03 | Open the area | PASS |  |
| 6.04 | Invalid pincode refused | PASS | Enter the area name. |
| 6.05 | Pause the area (acceptingOrders false) | PASS |  |
| 6.06 | Admin previewServiceability reports the paused area as not serviceable | PASS | {"available":false,"reasons":["Product is not sold","Area is paused, on holiday, or outside its hours","No eligible vendor is online and within hours"]} |
| 6.07 | Shop refuses an order to a PAUSED admin area (560077) | PASS | order status 409 NOT_SERVICEABLE We are not taking orders for this area right now. Please try again later. |
| 6.08 | Shop refuses an order to a pincode no admin area covers (999999) with a clear message | PASS | order status 409 We do not deliver to this pincode yet. Try another address. |
| 6.10 | GET /api/shop/serviceability reads admin_serviceAreas (paused, not covered, bad input) | PASS | {"ok":true,"serviceable":false,"reason":"AREA_PAUSED","message":"We are not taking orders for this area right now. Please try again later."} {"ok":true,"serviceable":false,"reason":"NOT_COVERED","message":"We do not deliver to thi |
| 6.07b | After the admin reopens the area the shop takes the order again | PASS | order status 200; route {"ok":true,"serviceable":true,"area":"Indiranagar E2E"} |
| 6.09 | Vendor offers honour admin areas (unit-tested: __tests__/e2e-b/gaps2.test.ts, offerBlock AREA) | INFO | A store assigned to an admin area sees only orders whose pincode is in an open area (offerBlock AREA); not assigned: pincode rule only. |
| 6.11 | Operations role may toggle accepting orders (service.configure) | PASS |  |
| 6.12 | Support role may not (403) | PASS | 403 |
| 6.13 | With no area configured the shop behaves as before (any pincode accepted) | PASS | order status 200 |

### M7 Skin analysis (9 pass, 0 fail, 0 skipped, 1 info)

| # | Check | Result | Evidence |
|---|---|---|---|
| 7.01 | Admin listSkinJobs returns the seeded scans | PASS | rows 2 |
| 7.02 | Successful scan: COMPLETED, on-device origin, findings 3 confirmed / 1 possible, photo byte count only | PASS | {"s":"COMPLETED","o":"on_device","c":3,"p":1,"b":4096} |
| 7.03 | Failed scan: FAILED with the outcome as reason; no report | PASS | {"s":"FAILED","r":"no face detected"} |
| 7.04 | No image data anywhere in the response (image_b64 never read) | PASS | response 1106 bytes |
| 7.05 | Session-only scan shows an anonymised customer id | PASS | session:sess-abcdefg |
| 7.06 | Skin / AI Operations role can read the list | PASS |  |
| 7.07 | Finance role cannot read skin scans | PASS | 403 (finance reaches Analytics, which used to open the list; the read now has a per-role deny, READ_ROLE_DENY) |
| 7.07b | Analyst (Analytics, no skin module) still reads the scan list | PASS | 200 |
| 7.08 | Reprocess is not connected to any scan service (needs an AI integration) | INFO | ok=false Not connected: the skin analysis service is not connected to the panel yet, so this cannot be done from here.: no app reads the admin reprocess request |
| 7.09 | The admin never writes the scans collection (source doc unchanged) | PASS | created_at,uid,outcome,source,model_version,app_version,consent_version,confirmed_findings,possible_findings,concerns,image_bytes,image_b64 |

### M8 Designer (37 pass, 0 fail, 0 skipped, 0 info)

| # | Check | Result | Evidence |
|---|---|---|---|
| 8.01 | Shop /api/shop/theme serves the default theme before any publish | PASS | 200 {"ok":true,"theme":{"brand":"#0057fb","ink":"#071b4d","muted":"#53617d","line":"#dce6ff","headingFont":"manrope","bodyFont":"manrope"},"cssV |
| 8.02 | saveThemeDraft accepted | PASS |  |
| 8.03 | A saved draft does NOT change the live theme | PASS | {"ok":true,"theme":{"brand":"#0057fb","ink":"#071b4d","muted":"#53617d","line":"#dce6ff","headingFont":"manrope","bodyFo |
| 8.04 | publishThemeDraft requires a recent password confirmation (audit R5: it does not) | PASS (known gap) | STEP_UP_REQUIRED Confirm your password first. Money, publishing, maintenance and access changes need it. |
| 8.05 | Live theme now has the published brand colour #112233 | PASS | {"ok":true,"theme":{"brand":"#112233","ink":"#071b4d","muted":"#53617d","line":"#dce6ff","headingFont":"manrope","bodyFont":"manrope"},"cssVariables":{"--ds-bra |
| 8.06 | Invalid colour refused | PASS | Brand colour must be a colour like #0057fb. |
| 8.07 | saveLayoutDraft (hide one block on mobile) accepted | PASS | hiding skin-today |
| 8.08 | Draft layout is not live yet | PASS | live blocks ["skin-today","hero","concern-lenses","ingredients","festival-strip","mini-banners","offers","bank-offers","cashback","categories","promos", |
| 8.09 | publishLayoutDraft needs a password confirmation (STEP_UP_REQUIRED) | PASS | 403 STEP_UP_REQUIRED |
| 8.10 | getHomePreviewUrl returns a signed preview token | PASS | https://glowvai.in/shop?preview=eyJleHAiOjE3OTYyODg2NzgzMzMsInNjb3BlIjoiaG9tZS1w |
| 8.11 | Preview token shows the DRAFT (block hidden) while the live page still has it | PASS | status 200, preview=true, has block false |
| 8.12 | A bad preview token is refused (403), not served the live page | PASS | 403 |
| 8.13 | publishLayoutDraft works after step-up | PASS |  |
| 8.14 | Live layout no longer lists the hidden block | PASS | live blocks ["hero","concern-lenses","ingredients","festival-strip","mini-banners","offers","bank-offers","cashback","categories","promos","deals","spon |
| 8.15 | Desktop falls back to the mobile layout until a desktop layout is published (fallback true) | PASS | fallback true |
| 8.16 | Unknown device refused (400) | PASS | 400 |
| 8.17 | saveHomeDraft accepted | PASS |  |
| 8.18 | Draft banners are not served to customers | PASS | [] |
| 8.19 | publishHomeDraft requires a recent password confirmation (audit R5: it does not) | PASS (known gap) | STEP_UP_REQUIRED Confirm your password first. Money, publishing, maintenance and access changes need it. |
| 8.20 | Published banners: the live one is served, the scheduled (future) one is not | PASS | ["Live banner"] |
| 8.21 | Public home response holds no staff names | PASS |  |
| 8.22 | Invalid banner (short id) refused | PASS | Banner 1: the id must be 8 to 40 characters: lower-case letters, numbers and dashes. |
| 8.23 | Version history lists the theme publish with the staff name | PASS | {"id":"T23GnjOazfBC7C8zCBUB","kind":"theme","publishedAt":1796288077534,"publishedBy":"E2E super admin Tester","summary":"brand #112233, manrope headings"} |
| 8.24 | loadHistoryIntoDraft copies the older version into the draft (not live) | PASS |  |
| 8.25 | Loading history does not change the live theme until published | PASS | {"ok":true,"theme":{"brand":"#445566","ink":"#071b4d","muted":"#53617d","line":"#dce6ff","headingFon |
| 8.26 | After publishing the loaded draft the live theme is rolled back (#112233) | PASS | {"ok":true,"theme":{"brand":"#112233","ink":"#071b4d","muted":"#53617d","line":"#dce6ff","headingFon |
| 8.27 | savePreset (live season with its own colours) | PASS |  |
| 8.28 | A live preset overrides the shop theme (brand #AA0000) | PASS | {"ok":true,"theme":{"brand":"#AA0000","ink":"#071b4d","muted":"#53617d","line":"#dce6ff","headingFont":"manrope","bodyFont":"manrope"},"cssV |
| 8.29 | Switching the preset off restores the published theme | PASS | {"ok":true,"theme":{"brand":"#112233","ink":"#071b4d","muted":"#53617d","line":"#dce6ff","headingFon |
| 8.30 | Operations role cannot switch maintenance (needs content.publish) | PASS | 403 Confirm your password first. Money, publishing, maintenance and access changes need it. |
| 8.31 | saveMaintenance on (Super Admin, step-up active) | PASS |  |
| 8.32 | Shop home and layout report maintenance.enabled with the message | PASS | {"enabled":true,"message":"We are updating the shop","until":null} |
| 8.33 | Orders are refused during maintenance (server-side switch-off) | PASS | order status 503 MAINTENANCE We are updating the shop |
| 8.33b | Orders are accepted again once maintenance is off | PASS | order status 200 |
| 8.34 | Maintenance off again | PASS | {"enabled":false,"message":"We are updating GlowVai. Please check back in a few minutes.","until":null} |
| 8.35 | Support role cannot publish the theme | PASS | 403 |
| 8.36 | Support role cannot edit a theme draft either (content.edit) | PASS | 403 Not permitted: Support Executive cannot perform content.edit. |

### M9 Team and permissions (30 pass, 0 fail, 0 skipped, 12 info)

| # | Check | Result | Evidence |
|---|---|---|---|
| 9.01 | Wrong password is refused (401) with a generic message | PASS | 401 |
| 9.02 | Real sign-in sets an HttpOnly, SameSite=Strict session cookie | PASS | 200 gv_staff=<token>; Path=/; Expires=Thu, 03 Dec 2026 16:54:51 GMT; Max-Age=28800; HttpOnly; SameSite=strict |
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
| 9.21 | Money/publish methods WITHOUT a step-up (offers, flash sales, ledger adjust, banner/theme publish, presets) | PASS (known gap) | callable without password confirmation:  |
| 9.30 | Matrix executed: 211 callable methods x 11 roles = 2321 calls | PASS | 2321 calls, 0 inconclusive (throttled or step-up) |
| 9.31 | Server outcome equals the tables (authz.ts + roles.ts) for every method and role | PASS | no mismatch |
| 9.32 | Every step-up method returns STEP_UP_REQUIRED to every role before running (even to roles without the permission) | PASS | 308 calls |
| 9.33 | Super Admin is denied nothing | PASS |  |
| 9.4-super_admin | Super Admin: 211 of 211 methods pass the permission gate | INFO | 0 refused |
| 9.4-operations | Operations Manager: 59 of 211 methods pass the permission gate | INFO | 152 refused |
| 9.4-vendor_manager | Vendor Manager: 26 of 211 methods pass the permission gate | INFO | 185 refused |
| 9.4-finance | Finance Manager: 42 of 211 methods pass the permission gate | INFO | 169 refused |
| 9.4-support | Support Executive: 60 of 211 methods pass the permission gate | INFO | 151 refused |
| 9.4-inventory | Inventory Manager: 33 of 211 methods pass the permission gate | INFO | 178 refused |
| 9.4-delivery_manager | Delivery Manager: 26 of 211 methods pass the permission gate | INFO | 185 refused |
| 9.4-skin_ops | Skin / AI Operations: 20 of 211 methods pass the permission gate | INFO | 191 refused |
| 9.4-analyst | Analyst: 22 of 211 methods pass the permission gate | INFO | 189 refused |
| 9.4-auditor | Read-only Auditor: 32 of 211 methods pass the permission gate | INFO | 179 refused |
| 9.4-engineer | Developer / Support Engineer: 19 of 211 methods pass the permission gate | INFO | 192 refused |
| 9.5-analyst | Analyst (read-only by PRD) can change nothing except log exports | PASS | only export methods |
| 9.5-auditor | Read-only Auditor (read-only by PRD) can change nothing except log exports | PASS | only export methods |
| 9.60 | Developer / Support Engineer is not meant to see customer or financial data: sensitive reads refused | PASS |  |
| 9.60b | Engineer reads the audit trail and staff roster through the audit module it was given (design, owner may revisit) | INFO | listStaff, listAudit, searchAudit |
| 9.61 | Read methods that a role reaches ONLY through the Overview module (no module of its own): 0 | PASS (known gap) |  |
| 9.62 | Read methods open to ANY active staff member (module "*") | PASS (known gap) |  |

### M10 Audit log (17 pass, 0 fail, 0 skipped, 0 info)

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
| 10.09 | Sign-ins and failed sign-ins are in the trail (failed ones carry no email) | PASS | 1 sign-in entries |
| 10.10 | Entries carry id, ISO time, correlation id, outcome, reason | PASS | ["reason","role","before","approval","actor","at","action","correlationId","after","detail","id","entity","outcome"] |
| 10.11 | Entries are stored in Firestore admin_audit (durable, not in memory) | PASS | 1528 documents |
| 10.12 | No rpc method edits or deletes audit entries | PASS | method list has no audit write/delete (214 methods) |
| 10.13 | searchAudit finds entries by actor | PASS | 122 rows |
| 10.14 | Team: staffAccessHistory lists that person's actions | PASS | 100 rows |
| 10.15 | The audit trail is not readable without a session | PASS | 401 |
| 10.16 | Support Executive cannot read the audit trail (audit module) | PASS (known gap) | 403: reaches it via the Overview module |
| 10.17 | Cancel also wrote the shop order (and the audit entry names the actor) | PASS | CANCELLED |

### M11 Overview and ops (22 pass, 0 fail, 0 skipped, 2 info)

| # | Check | Result | Evidence |
|---|---|---|---|
| 11.01 | getDailyMetrics: 14 days returned | PASS | 14 |
| 11.02 | Today: 6 orders (all statuses), GMV 1500 (the cancelled 600 is not sales) | PASS | {"date":"2026-12-03","orders":6,"gmv":1500} |
| 11.03 | Yesterday: 1 order, GMV 700 | PASS | {"date":"2026-12-02","orders":1,"gmv":700} |
| 11.04 | GMV excludes cancelled orders (a cancelled order is not sales): expected today GMV 1500 | PASS | figure shown 1500 (2100 would mean the cancelled order value 600 is counted) |
| 11.05 | Overview tile basis (listOrders): 4 CREATED, 2 DELIVERED, 1 CANCELLED | PASS | {"created":4,"delivered":2,"cancelled":1,"total":7} |
| 11.06 | Customers list: the 3 seeded customers are listed with masked phones (other customers from earlier modules may also be listed) | PASS | 3 of 3 listed; phones ["+91 •••••• 0010","+91 •••••• 0020","+91 •••••• 0030"] |
| 11.06b | A bare users document (no phone, no name) is not listed as a customer | PASS | 0 blank rows |
| 11.07 | customerOpsSummary counts (no reviews/returns seeded) are zero | PASS | {"pendingReviews":0,"pendingQuestions":0,"openReturns":0,"activeSubscriptions":0,"asOf":"2026-12-03T09:03:00.892Z"} |
| 11.08 | Riders and settlements tiles are zero by construction (admin-only collections that nothing writes) | INFO | riders 0, settlements 0 |
| 11.09 | listIntegrations works (empty: nothing seeds admin_integrations) | PASS | 0 integrations |
| 11.10 | setFeatureFlag refuses a flag that does not exist (Unknown flag) | PASS | Unknown flag: no_such_flag |
| 11.10b | setFeatureFlag on an existing flag needs a reason, saves enabled=true with the actor and is audited | PASS | A reason is required for this action. / ok; stored enabled=true by E2E super admin Tester |
| 11.10c | No consumer: the shop does not read feature flags, so a flag changes nothing for customers yet (maintenance mode has its own switch in the homepage designer) | INFO | known limit |
| 11.11 | GET /api/admin/health for a role with Integrations (engineer): quota, rate limits, backup card | PASS | 200 {"kind":"rpc","used":17,"limit":1000} |
| 11.12 | Support role is refused system health (403) | PASS | 403 |
| 11.13 | System health needs a session (401) | PASS | 401 |
| 11.14 | App downloads: Super Admin gets the build list with link, size, sha256 | PASS | 200 {"ok":true,"builds":[{"id":"customer-android-release-20261128","name":"GlowVai customer app","versio |
| 11.15 | App download links are not served without a session (401) | PASS | 401 |
| 11.16 | Analyst role (no App downloads module) is refused (403) | PASS | 403 |
| 11.17 | Backup refused for a non-owner role (403) | PASS | 403 |
| 11.18 | Backup needs a password confirmation first (STEP_UP_REQUIRED) | PASS | 403 STEP_UP_REQUIRED |
| 11.19 | Super Admin backup streams one JSON file with the business data | PASS | 200, 11392 bytes |
| 11.20 | Backup holds no password hashes, tokens or secrets | PASS | contains passwordHash: false |
| 11.21 | Backup file is valid JSON with a manifest of counts | PASS | schemaVersion,createdAt,collections,manifest |

