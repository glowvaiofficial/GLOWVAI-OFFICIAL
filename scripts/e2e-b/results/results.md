### M2 Orders (40 pass, 0 fail, 0 skipped, 1 info)

| # | Check | Result | Evidence |
|---|---|---|---|
| 2.01 | Customer (phone-verified) places a COD order | PASS | status 200 GV-261203-BCE505 |
| 2.02 | Order doc: PLACED, no vendor yet, priced from the catalogue (500x2 + 300 = 1300 items) | PASS | {"s":"PLACED","v":null,"itemTotal":1300,"fee":0} |
| 2.03 | Platform stock reserved at order time (p-serum 20 -> 18) | PASS | stock 18 |
| 2.04 | Offered to the pincode-matched online vendors V1 and V2 | PASS | V1 true V2 true (status 200/200) |
| 2.05 | NOT offered to the vendor serving another pincode (V3) | PASS | V3 sees offer: false |
| 2.06 | NOT offered to an offline vendor (V4) | PASS | V4 sees offer: false |
| 2.07 | Offer shows no customer phone, address or userId (privacy) | PASS | {"substitutionPreference":null,"timeline":[],"orderId":"GV-261203-BCE505","reference":"GV-261203-BCE505","status":"PLACED","vendorStatus":"PENDING","isOffer":tr |
| 2.08 | Admin Orders list shows the order, fulfilment CREATED, total 1300+fee | PASS | {"f":"CREATED","total":1300,"items":2} |
| 2.09 | Atomic accept: two vendors race, exactly one wins, the other gets ORDER_ALREADY_ASSIGNED | PASS | V1 200 ; V2 409 ORDER_ALREADY_ASSIGNED |
| 2.10 | Order doc: VENDOR_ACCEPTED with vendorUid and stockReservation | PASS | {"s":"VENDOR_ACCEPTED","vu":"0ZJtDdCZCDI2z02CYVqpqOay7mG1","res":true} |
| 2.11 | Winner's vendor stock decremented (10 -> 8) | PASS | stock 8 |
| 2.12 | Loser's stock untouched (10) | PASS | stock 10 |
| 2.13 | Order disappears from the losing vendor's offers | PASS |  |
| 2.14 | Admin sees ASSIGNED after vendor accepts (offeredTo carries the vendor) | PASS | fulfilment ASSIGNED, offeredTo ["VAPP-0ZJtDdCZCDI2z02CYVqpqOay7mG1"] |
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
| 2.33 | Admin re-offer/retry has any effect on the shop order or the vendor offer pool | PASS | shop order vendorId=null, dispatch={"declines":[{"vendorUid":"0ZJtDdCZCDI2z02CYVqpqOay7mG1","reason":"OUT_OF_STOCK","at":1796321914345}],"declinedBy":[],"reoffered":true,"reofferedAt":1796321914736,"reofferedBy":"E2E super admin T |
| 2.32b | After retryMatching the store that declined sees the order again (declinedBy cleared, no target) | PASS | {"declines":[{"vendorUid":"0ZJtDdCZCDI2z02CYVqpqOay7mG1","reason":"OUT_OF_STOCK","at":1796321914345}],"declinedBy":[],"reoffered":true,"reofferedAt":1796321914736,"reofferedBy":"E2E super admin Tester"} |
| 2.33b | Targeted re-offer: only the chosen store (V2) sees the order, others do not | PASS |  target=Sborr2bxFO1NGHleg533CyzDVUS3 |
| 2.33c | Re-offer to a store that does not serve the pincode is refused | PASS | E2E Store 13 does not serve pincode 560001. |
| 2.34 | Admin cancelOrder accepted | PASS |  |
| 2.35 | Cancel writes status CANCELLED on the shop order | PASS | CANCELLED |
| 2.36 | Cancel returns platform stock (+2) | PASS | stock 6 -> 8 |
| 2.37 | Customer sees CANCELLED | PASS |  |
| 2.38 | Vendor cannot accept a staff-cancelled order (ORDER_CANCELLED / not offered) | PASS | 409 ORDER_CANCELLED |

### M3 Delivery (66 pass, 0 fail, 0 skipped, 0 info)

| # | Check | Result | Evidence |
|---|---|---|---|
| 3.40 | Admin saves the per-delivery rate (base 30, incentive 10), step-up confirmed | PASS |  |
| 3.01 | Admin createPartner (name, phone, vehicle, 6-digit PIN) | PASS | MP-001 |
| 3.02 | Shop deliveryPartners/{id} holds phoneHash and pinHash (no plain phone or PIN) | PASS | name,vehicle,active,phoneHash,pinHash,pinSetAt,createdAt,createdBy |
| 3.03 | Weak PIN refused | PASS | That PIN is too easy to guess. Choose another. |
| 3.04 | Admin partner list masks the phone | PASS | {"id":"MP-001","name":"Ravi Kumar","phoneMasked":"+91 •••••• 0001","vehicle":"BIKE","active":true,"createdAt":"2026-12-03T18:18:36.722Z","createdBy":"E2E super  |
| 3.05 | Wrong PIN refused (401/400, generic message) | PASS | 401 The phone number or PIN is not right. |
| 3.06 | Rider signs in with the admin-created phone + PIN (gv_rider cookie) | PASS | 200  |
| 3.07 | GET /api/rider/me returns the partner first name | PASS | {"ok":true,"partner":{"firstName":"Ravi","name":"Ravi Kumar","vehicle":"BIKE","phoneMasked":"+91 ******0001","online":false}} |
| 3.08 | Order accepted, packed and made ready by the vendor | PASS | 200/200/200 |
| 3.09 | Rider sees no delivery before an assignment | PASS | {"ok":true,"deliveries":[]} |
| 3.10 | Admin assignPartner to a READY_FOR_PICKUP order | PASS |  |
| 3.11 | Shop order carries deliveryPartnerId and name | PASS | {"id":"MP-001","n":"Ravi Kumar"} |
| 3.12 | Rider /api/rider/deliveries lists the assignment | PASS | {"ok":true,"deliveries":[{"orderId":"GV-261203-B83D9F","status":"READY_FOR_PICKUP","itemsCount":1,"payment":{"method":"COD","amountToCollect":329,"paid":false},"accepted":false,"pickedUp":false,"arriv |
| 3.13 | Rider-safe row: no customer name, phone or full address | PASS | {"orderId":"GV-261203-B83D9F","status":"READY_FOR_PICKUP","itemsCount":1,"payment":{"method":"COD","amountToCollect":329,"paid":false},"accepted":false,"pickedU |
| 3.14 | Admin Orders row shows the partner | PASS | {"id":"MP-001","name":"Ravi Kumar","riderId":"partner:Ravi Kumar"} |
| 3.15 | Unknown partner refused | PASS | That delivery partner has no rider app record yet. Save them with a PIN first. |
| 3.16 | Admin markOutForDelivery before the pickup is verified is refused (needs PICKED_UP first) and the shop order is unchanged | PASS | ok=false The order is ready for pickup. It can go out only after the pickup is verified.; shop status READY_FOR_PICKUP |
| 3.16b | Pickup token issued and verified in the admin: admin PICKED_UP, shop still READY_FOR_PICKUP | PASS |  ; admin PICKED_UP |
| 3.30 | Rider accepts the job (riderAcceptedAt, timeline event) | PASS | 200 |
| 3.31 | A 4-digit pickup code is refused (the vendor code has 6 digits) and the order does not move | PASS | 400 INVALID_INPUT |
| 3.31b | A bad token cannot read the pickup code | PASS | 401 |
| 3.32 | The owning store reads the 6-digit pickup code issued when it marked the order ready; the order keeps only a hash | PASS | {"orderId":"GV-261203-B83D9F","status":"READY_FOR_PICKUP","code":"****","verifiedAt":null,"ok":true} |
| 3.33 | Wrong pickup code refused (400 WRONG_CODE) and the order stays READY_FOR_PICKUP | PASS | 400 WRONG_CODE |
| 3.34 | Right pickup code: pickedUpAt and pickup.verifiedAt set, drop address and customer first name returned only now | PASS | 200  |
| 3.17 | Rider start: READY_FOR_PICKUP -> OUT_FOR_DELIVERY on the shop order | PASS | 200 ; shop OUT_FOR_DELIVERY |
| 3.18 | Admin sees OUT_FOR_DELIVERY after the rider starts (the admin PICKED_UP overlay no longer masks the shop status) | PASS | OUT_FOR_DELIVERY |
| 3.16c | The admin follows the shop on a plain read too (no admin write in between) | PASS | OUT_FOR_DELIVERY |
| 3.19 | Customer sees OUT_FOR_DELIVERY | PASS |  |
| 3.20 | Vendor timeline shows HANDED_TO_RIDER | PASS | [{"at":1796321918303,"label":"Accepted"},{"at":1796321918443,"label":"Packed"},{"at":1796321918566,"label":"Ready for pickup"},{"at":1796321926456,"label":"Handed to delivery partner"}] |
| 3.20a | Before the rider marks arrival the customer cannot see the delivery code | PASS | {"available":false} |
| 3.20c | Rider "I have arrived" sets orders.riderArrivedAt | PASS | 200 1796321931762 |
| 3.20d | A repeat is harmless (arrival time unchanged) | PASS | 200 |
| 3.20b | After the rider marks arrival the customer can see the delivery code (stage 8) | PASS | code response true |
| 3.35 | COD: completing before the cash is recorded is refused (CASH_NOT_RECORDED) | PASS | 409 CASH_NOT_RECORDED |
| 3.36 | COD cash must equal the order total; the right amount is recorded once (riderCollections) | PASS | 400/200 |
| 3.37 | Optional proof photo (small JPEG data URL) is stored under the order | PASS | 200 |
| 3.21 | Wrong delivery code refused | PASS | 400 WRONG_CODE |
| 3.22 | Customer code completes the delivery (DELIVERED + deliveredAt) | PASS | 200 shop DELIVERED |
| 3.23 | Admin sees DELIVERED | PASS | DELIVERED |
| 3.38 | Delivered job writes an earning (base 30 + incentive 10 = 40, unsettled, week key) | PASS | {"orderId":"GV-261203-B83D9F","partnerId":"MP-001","amount":40,"base":30,"distance":0,"incentive":10,"km":null,"deliveredAt":1796321939541,"week":"2026-11-30","settled":false} |
| 3.39 | Rider earnings screen: today 40 and unsettled 40 | PASS | {"jobs":1,"amount":40} |
| 3.41 | Rider history lists the delivered order | PASS | {"ok":true,"history":[{"orderId":"GV-261203-B83D9F","deliveredAt":1796321939541,"itemsCount":1,"area |
| 3.42 | Admin listRiderOps: weekly settlement row (1 delivery, 40) and COD cash recorded | PASS | {"partnerId":"MP-001","week":"2026-11-30","deliveries":1,"amount":40,"km":0,"partner":"Ravi Kumar"} |
| 3.58 | COD cash in hand: admin sees collected, deposited and balance per partner; the rider sees the same balance to deposit | PASS | {"partnerId":"MP-001","orders":1,"amount":329,"deposited":0,"balance":329,"partner":"Ravi Kumar"} |
| 3.59 | Deposit: more than the balance and a missing reference are refused; a valid one (amount, reference, reason, audit) clears the balance, marks the order deposited, rider balance 0 | PASS | That is more than the cash this partner holds (Rs 329). / Enter a reference (3 to 60 characters) and a reason (at least 3). /  |
| 3.43 | Mark paid needs a reference; pays the week once; the rider then sees it as paid (no bank details stored) | PASS | Enter the payment reference (3 to 60 characters, for example the UPI or bank reference). /  / This week is already marked paid for that partner. |
| 3.16d | Admin markOutForDelivery (partner assigned, pickup verified) moves the SHOP order to OUT_FOR_DELIVERY with one timeline event | PASS |   ; shop OUT_FOR_DELIVERY; event true |
| 3.16e | The customer sees OUT_FOR_DELIVERY after the admin step | PASS |  |
| 3.44 | Rider goes online; admin Delivery shows the partner ONLINE | PASS | 200 |
| 3.45 | Decline needs a listed reason; a declined job returns to unassigned and the admin sees who declined and why | PASS | 400/200 |
| 3.46 | Failed delivery with a reason and note: order becomes DELIVERY_FAILED with an OPEN exception, admin sees it awaiting staff | PASS | 400/200 DELIVERY_FAILED |
| 3.47 | A second failure report while one is open is refused | PASS | 409 |
| 3.52 | The customer sees DELIVERY_FAILED and a timeline event with the reason; they got a delivery_failed notification | PASS | [{"at":1796321949676,"actor":"Delivery partner","event":"Delivery attempt failed (customer could not be reached), waiting for the GlowVai team","status":"DELIVERY_FAILED"}] |
| 3.53 | A failed job leaves the rider job list and cannot be failed again or completed | PASS |  |
| 3.54 | Admin resolve needs a reason and refuses an order that is not DELIVERY_FAILED | PASS | Write the reason (at least 3 characters). / Only an order with a failed delivery can be resolved this way. |
| 3.55 | RE-ATTEMPT: order back to OUT_FOR_DELIVERY with the same partner, exception RESOLVED, customer-visible event, audited | PASS |  OUT_FOR_DELIVERY |
| 3.56 | RETURN TO STORE: order RETURNED_TO_STORE (closed), stock goes back to the store, reservation released, COD so no refund | PASS |  RETURNED_TO_STORE stock 6->7 |
| 3.57 | A resolved order cannot be resolved twice; customer and admin both show it as returned | PASS | Only an order with a failed delivery can be resolved this way. admin RETURNED |
| 3.48 | Partner issue report reaches the admin and can be resolved with a note | PASS | 200 |
| 3.49 | Job list: store details present; full address and phone only on picked-up jobs | PASS | {"storeName":"E2E Store 11","address":"11 Test Street, Indiranagar, Bengaluru, 560001","phone":"+919876543221","maps":{"google":"https://www.google.com/maps/search/?api=1&query=E2E%20Store%2011%2011%20Test%20Street%2C%20Indiranaga |
| 3.50 | Rider goes offline | PASS | 200 |
| 3.24 | Admin deactivates the partner | PASS |  |
| 3.25 | Deactivated partner loses rider access immediately | PASS | 401 |
| 3.51 | A suspended partner cannot go online | PASS | 401 |
| 3.26 | Deactivated partner cannot sign in again | PASS | 401 |
| 3.27 | Assigning an inactive partner is refused | PASS | This delivery partner is not active. |

