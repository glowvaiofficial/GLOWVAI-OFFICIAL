# Super Admin Inventory connected to the real stock (3 Dec 2026)

Plain English: the Inventory screen in the Super Admin console used to show and change a private list that nothing else read.
It now reads the stock the vendor app and the shop really use, and an adjustment changes those same numbers. Checked with the
e2e-b harness on LOCAL emulators only (project `demo-glowvai-e2e-b`; the live project was never touched).

## 1. Where real stock lives

| What | Field | Written by |
|---|---|---|
| A store's stock per product (or option) | `vendors/{uid}/vendorInventory/{productId or productId::variantId}.stock`, `isAvailable` | vendor app (PUT /inventory); accept route subtracts the ordered quantity |
| What customers may order | `products/{id}.stock` (or `variants[].stock`); no number = not tracked | checkout subtracts, cancel gives back; admin product edit |
| Units held by open orders | `orders/{id}.stockReservation` `{platform, variants, vendorUid, items, releasedAt}` | checkout and accept |

Two consequences: a vendor line's `stock` is what the store can still ACCEPT (units on accepted orders are already off it), and
`products.stock` is what the shop still lets customers ORDER. Neither stores "reserved" or "on hand" or a low-stock threshold, and
there is no expiry or batch field anywhere in shop or vendor data.

## 2. How the admin shows it (admin repo `src/data/realStock.ts`, `src/server/stockIo.ts`)

Per store line: available = `stock`; reserved = units on that store's accepted, undelivered orders; on hand = available + reserved +
set aside. A "Shop total" row (vendor PLATFORM) per tracked product or option shows `products.stock` and the units reserved on open
orders. Threshold (default 5) and expiry exist only on the admin's own record (`admin_inventory`). A discrepancy text is shown when the
shop lets customers order more than the stores hold, a line belongs to an unpublished product, or the store switched the line off.

Read budget: one snapshot (collection-group query for lines, products, open orders, admin records; caps 500/300/200/500), shared
60 s, dropped on any write, one unit of a new `inventoryRead` daily budget (100). No per-row reads.

## 3. How an adjustment works

`adjustStock(vendorId, sku, delta, reason)` (permission `stock.adjust`: Inventory Manager, Super Admin; reason required; no step-up,
because the existing step-up list is money, publishing, access and shop-off only, owner decision) runs one Firestore transaction:
store line `stock` + delta, `products.stock` (or option stock) + delta (held at 0, never refused), an `admin_stockMovements` ledger
document, the admin record. The audit entry (before and after on-hand, shop total change) is saved with it. A store line can never
go below 0, which means on hand never goes below reserved plus set aside; the refusal says how many units are free. Set aside
(blocked, damaged, expired) takes units off the sellable stock, release puts them back, write-off removes them from the bucket, a
count applies its difference to the real stock. `vendorId = PLATFORM` changes only the shop total.

Visibility: the vendor API reads Firestore directly, so GET /api/vendor/inventory shows the new quantity at once (the vendor
state cache, 30 s, covers approval and suspension, not stock). The checkout reads `products.stock` in its transaction, so the shop
uses it on the next order. A customer-app device keeps products for 1 hour.

## 4. Checks (module 5, `scripts/e2e-b/modules/m05-inventory.mjs`)

Quantities: shop total 8, store line 7 (set through the vendor API), the shop caps one line at 10 units so the order is 9.

| Check | Result |
|---|---|
| 5.01 list shows the store's real line (7), not an admin-only record | PASS |
| 5.02 list shows the shop total (8) beside the store stock (7) | PASS (was FAIL) |
| 5.02b threshold default 5, expiry empty | PASS (new) |
| 5.02c discrepancy shown (shop 8 vs store 7) | PASS (new) |
| 5.02d only the real vendor row and the platform row for the product | PASS (new) |
| 5.05e before the adjustment the shop refuses 9 units | PASS (new) |
| 5.03 adjust +10 returns on hand 17 | PASS |
| 5.04 `products.stock` 8 to 18 | PASS (was FAIL) |
| 5.05 `vendorInventory.stock` 7 to 17 | PASS (was FAIL) |
| 5.05b vendor API returns 17 at once | PASS (new) |
| 5.05c the shop now takes an order for 9 (stock 18 to 9) | PASS (new) |
| 5.11 after accept: store stock 8, reserved 9, available 8, on hand 17 | PASS (new) |
| 5.11b platform row reserved 9, orderable 9, discrepancy names 8 | PASS (new) |
| 5.11c listReservations names the order | PASS (new) |
| 5.12 removing 9 when 8 are free is refused, nothing changes | PASS (new) |
| 5.07 below the floor refused; 5.08 no reason refused | PASS |
| 5.12b fractional or zero refused; 5.12c store with no line refused | PASS (new) |
| 5.09 six non-stock roles get 403, nothing changes; 5.09b names the permission; 5.09c set-aside, count, threshold also 403 | PASS |
| 5.10 Inventory Manager adjusts (-2: store 8 to 6, shop 9 to 7) | PASS |
| 5.06 movement history (actor, reason, before 7, after 17) | PASS |
| 5.06b ledger document with shop total before and after | PASS (new) |
| 5.13 audit entry: real actor (not the spoofed name), role, before 7, after 17 | PASS (new) |
| 5.14 refused attempts audited (permission and no reason) | PASS (new) |
| 5.15 threshold 6 saved, row is low | PASS (new) |
| 5.16 set aside 1: store 6 to 5, shop 7 to 6, blocked 1, on hand unchanged; 5.16b too many refused; 5.16c release restores | PASS (new) |
| 5.17 count 18 vs system 15 adds 3 to real stock, kept as a discrepancy | PASS (new) |
| 5.18 PLATFORM adjustment changes only `products.stock` | PASS (new) |
| 5.19 expiry saved | PASS (new) |
| 5.20 staff cancellation releases the reservation (store 9 to 18, reserved 0) | PASS (new) |
| 5.21 movements newest first | PASS (new) |

Other modules: m01, m02, m03, m04, m06, m07, m08 (one run): 194 PASS, 5 FAIL, 7 INFO, 1 SKIP. m09 (permission matrix): 29 PASS, 1 FAIL,
11 INFO. m10 (audit): 17 PASS (10.04 matcher widened to the new refusal wording "cannot perform stock.adjust"; still checks REJECTED and
the support actor). m11: all PASS except the known 11.04, 11.10. The only FAILs anywhere are the earlier known ones: 2.24, 2.25, 2.27,
3.16, 7.07, 9.60, 11.04, 11.10. Nothing that passed before fails now.

Harness changes: `STOCK_SNAPSHOT_TTL_MS=300` for the admin; m05 rewritten (its own product and an approved vendor); order placement in m05
retries on 429 because earlier modules use up the per-minute order limit from one address; m10.04 matcher.

## 5. Tests

Shop: `npx tsc --noEmit` clean; `npm test` 21 pass (UNSUBSCRIBE_SECRET set); `test:account-setup` 99; `test:vendor` 59; `test:vendor-web` 114;
`test:vendor-remaining` 76; `test:stock` 19; `test:e2e-b` 17 (3 new in `__tests__/e2e-b/stock-contract.test.ts`, pinning the reservation and
line-key shapes the admin reads). Admin: `npx tsc --noEmit` clean; `npm test` 743 pass (20 new in `realStock.test.ts`, `stockMethods.test.ts`).

## 6. Limits and what was not verified

* Returns inspection and recalls still work on the admin's in-memory records; the low-stock alerts read a mirrored on-hand in
  `admin_inventory`, not the live snapshot.
* Reserved is derived from at most 200 open orders (a warning is logged at the cap); a busy day beyond that undercounts reserved.
* The admin snapshot can show another app's change up to 60 s late (a stock write by the admin shows at once).
* Platform stock follows the same change as a store line (an adjustment is assumed to add or remove real units); if the shop total
  was lower than the stores' sum it is held at 0 and the ledger says so.
* Variant (per-option) lines are covered by unit tests only, not by the harness.
* No browser was driven; the screen change (shop-total label, Check column) is type-checked only. Real Firebase indexes were not
  exercised (the emulator needs none; the queries are a plain collection-group read, an `in` on one field and single-field equality).
* Step-up for stock writes is not required (see section 3).
