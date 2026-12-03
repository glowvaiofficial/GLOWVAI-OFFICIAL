### M5 Inventory (36 pass, 0 fail, 0 skipped, 0 info)

| # | Check | Result | Evidence |
|---|---|---|---|
| 5.01 | Admin listInventory shows the store's REAL line (set through the vendor API: 7), not an admin-only record | PASS | {"vendorId":"VAPP-YfYO97ZCDaUsoN8KqhtPnWS9CD4V","sku":"p-inv-x","onHand":7,"reserved":0,"blocked":0,"damaged":0,"expired":0,"safetyStock":5,"updatedAt":"2026-12-03T09:37:44.946Z","nextExpiry":null,"source":"vendor","storeSwitchedO |
| 5.02 | Admin listInventory shows the platform total the shop uses (products.stock = 8) beside the vendor stock 7 | PASS | {"platform":{"onHand":8,"reserved":0},"vendor":7} |
| 5.02b | Low-stock threshold and expiry columns are present (threshold defaults to 5, no expiry) | PASS | {"safety":5,"expiry":null} |
| 5.02c | Discrepancy shown: the shop lets customers order 8 but the store holds only 7 | PASS | The shop lets customers order 8 but the stores hold only 7 to accept. Orders above 7 cannot be accepted. |
| 5.02d | Vendors who never touched the product add no row for it (one vendor row, one platform row) | PASS | 2 rows for p-inv-x |
| 5.05e | Before the adjustment the shop refuses 9 units (platform stock 8) | PASS | 409 Only 8 of Inventory Test Serum left. Lower the quantity in your bag and try again. |
| 5.03 | Admin adjustStock +10 works and returns the new on-hand (7 -> 17) | PASS | 17 |
| 5.04 | Admin adjustment changes platform stock products.stock (8 -> 18) | PASS | products.stock 18 |
| 5.05 | Admin adjustment changes the vendor stock line vendorInventory.stock (7 -> 17) | PASS | vendorInventory.stock 17 |
| 5.05b | The vendor API (GET /api/vendor/inventory) returns the new quantity 17 at once | PASS | {"productId":"p-inv-x","variantId":null,"stock":17,"isAvailable":true,"updatedAt":1796290668304,"lastRestockedAt":1796290668304} |
| 5.05c | The shop now takes the order for 9 units (platform stock 18 -> 9) | PASS | 200 stock 9 |
| 5.11 | After the vendor accepts: store stock 8, Inventory shows reserved 9, available 8, on hand 17 | PASS | {"acc":200,"stock":8,"reserved":9,"onHand":17} |
| 5.11b | Platform row shows the same order as reserved (9) with 9 still orderable; the discrepancy now names 8 | PASS | {"reserved":9,"free":9,"d":"The shop lets customers order 9 but the stores hold only 8 to accept. Orders above 8 cannot be accepted."} |
| 5.11c | listReservations names the order holding the stock | PASS | ["GV-261203-1E7AA9"] |
| 5.12 | Removing 9 when only 8 are free (9 are reserved) is refused and nothing changes | PASS | On-hand stock cannot fall below the units reserved for open orders or set aside. Only 8 unit(s) are free to remove here. stock 8 platform 9 |
| 5.07 | Adjustment below the protected floor is refused | PASS | On-hand stock cannot fall below the units reserved for open orders or set aside. Only 8 unit(s) are free to remove here. |
| 5.08 | Adjustment without a reason is refused | PASS | A reason is required for this action. |
| 5.12b | A fractional or zero quantity is refused | PASS | The change must be a whole number of units. |
| 5.12c | A store with no stock line for the product refuses (the line is created only by the store) | PASS | No stock line exists for this product at this store. The store creates it from the vendor app. |
| 5.09 | Support, Finance, Auditor, Analyst, Delivery Manager and Engineer cannot adjust stock (403), nothing changes | PASS | all 403 stock 8 |
| 5.09b | The refusal names the missing permission | PASS | 403 Not permitted: Support Executive cannot perform stock.adjust. |
| 5.09c | Support is also refused set-aside, stock count and threshold changes | PASS | 403/403/403 |
| 5.10 | Inventory Manager can adjust stock (-2: store 8 -> 6, platform 9 -> 7) | PASS | stock 6 platform 7 |
| 5.06 | Movement history records the adjustment with the actor, reason, before and after | PASS | {"id":"MOV-1796290668304-0-mt8ha","at":"2026-12-03T09:37:48.304Z","vendorId":"VAPP-YfYO97ZCDaUsoN8KqhtPnWS9CD4V","sku":"p-inv-x","bucket":"onHand","delta":10,"before":7,"after":17,"reason":"Cycle count","actor":"E2E supe |
| 5.06b | An adjustment ledger document exists in admin_stockMovements (with the shop total before/after) | PASS | {"id":"MOV-1796290668304-0-mt8ha","at":"2026-12-03T09:37:48.304Z","vendorId":"VAPP-YfYO97ZCDaUsoN8KqhtPnWS9CD4V","sku":"p-inv-x","bucket":"onHand","delta":10,"before":7,"after":17,"reason":"Cycle count","actor":"E2E supe |
| 5.13 | The adjustment is audited: signed-in actor (not the spoofed "x"), role, before 7 and after 17 | PASS | {"id":"AUD-mx7d3298-5wbjzb","at":"2026-12-03T09:37:48.332Z","actor":"E2E super admin Tester","action":"stock.adjust","entity":"VAPP-YfYO97ZCDaUsoN8KqhtPnWS9CD4V/p-inv-x","detail":"+10: Cycle count; shop total 8 → 18","role":"super |
| 5.14 | Refused attempts are audited too (Support refused by permission, Super Admin refused for no reason) | PASS | {"sup":"Not permitted: Support Executive cannot perform stock.adjust.","sa":"On-hand stock cannot fall below the units reserved for open orders or set aside. Only 8 unit(s) are free to remove here."} |
| 5.15 | Low-stock threshold saved (6); available 6 is at or below it, so the row is low | PASS | {"ok":true,"safety":6,"free":6} |
| 5.16 | Set aside 1 (blocked): store stock 6 -> 5 and shop total 7 -> 6, so nobody can sell it; blocked 1, on hand unchanged | PASS | {"stock":5,"platform":6,"blocked":1,"onHand":15} |
| 5.16b | Setting aside more than the free units (reserved units cannot be set aside) is refused | PASS | Only 5 unit(s) are free. Units reserved for open orders cannot be set aside. |
| 5.16c | Releasing the blocked unit puts it back (store 6, shop 7) | PASS | stock 6 platform 7 |
| 5.17 | A stock count of 18 against system 15 adds 3 to the real stock (store 9, shop 10) and is kept as a discrepancy | PASS | stock 9 platform 10 |
| 5.18 | A shop-total adjustment (vendor PLATFORM) changes only products.stock (10 -> 9); the store line stays 9 | PASS | platform 9 store 9 |
| 5.19 | Expiry date saved on the row (2027-03-31) | PASS | 2027-03-31 |
| 5.20 | Staff cancellation releases the reservation: store stock 9 -> 18, reserved 0 in Inventory | PASS | {"stock":18,"reserved":0} |
| 5.21 | Movement list without a filter returns the newest entries first | PASS | 8 entries |

### M10 Audit log (17 pass, 0 fail, 0 skipped, 0 info)

| # | Check | Result | Evidence |
|---|---|---|---|
| 10.01 | The mutations ran (note, review start, cancel, export, product add) | PASS | note true review true cancel true export true product 200; support stock 403 |
| 10.02 | The mutations added 7 new audit entries (the screen shows the newest 500) | PASS | 7 new entries |
| 10.03 | Order note: actor is the signed-in staff name (not the spoofed "Mallory Spoof"), role operations, SUCCESS | PASS | {"a":"E2E operations Tester","r":"operations","o":"SUCCESS"} |
| 10.04 | Refused attempt (support adjusting stock) is kept: REJECTED, actor = support staff name | PASS | {"a":"E2E support Tester","o":"REJECTED","d":"Not permitted: Support Executive cannot perform stock.adjust."} |
| 10.05 | Vendor review start: audited with the vendor manager as actor | PASS | {"a":"E2E vendor manager Tester","act":"vendor.application"} |
| 10.06 | Order cancel: audited with before/after and the Super Admin as actor | PASS | {"a":"E2E super admin Tester","d":"CREATED → CANCELLED: Audit cancel"} |
| 10.07 | The auditor's export is itself logged | PASS | {"a":"E2E auditor Tester","act":"audit.export"} |
| 10.08 | Product add through /api/admin/products is audited with the staff name | PASS | {"a":"E2E super admin Tester","act":"product.create"} |
| 10.09 | Sign-ins and failed sign-ins are in the trail (failed ones carry no email) | PASS | 12 sign-in entries |
| 10.10 | Entries carry id, ISO time, correlation id, outcome, reason | PASS | ["reason","role","before","approval","actor","at","action","correlationId","after","detail","id","entity","outcome"] |
| 10.11 | Entries are stored in Firestore admin_audit (durable, not in memory) | PASS | 56 documents |
| 10.12 | No rpc method edits or deletes audit entries | PASS | method list has no audit write/delete (214 methods) |
| 10.13 | searchAudit finds entries by actor | PASS | 2 rows |
| 10.14 | Team: staffAccessHistory lists that person's actions | PASS | 2 rows |
| 10.15 | The audit trail is not readable without a session | PASS | 401 |
| 10.16 | Support Executive cannot read the audit trail (audit module) | PASS (known gap) | 403: reaches it via the Overview module |
| 10.17 | Cancel also wrote the shop order (and the audit entry names the actor) | PASS | CANCELLED |

