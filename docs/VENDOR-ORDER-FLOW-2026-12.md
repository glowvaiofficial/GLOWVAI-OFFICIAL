# Vendor order flow (Dec 2026): data contract and state/colour system

Shared by the vendor website and the vendor app. Additive: every older field of the vendor order view is kept, so the
current app keeps working. Source: `lib/vendor/orderFlow.ts` (pure derivations), wired in `lib/vendor/orders.ts`
(`toVendorOrder`) and `lib/vendor/orderContext.ts` (server reads: store pin, commission, rider vehicle).

## Where it appears

Every `VendorOrder` the vendor API returns: `GET /api/vendor/orders` (`offers[]` and `orders[]`, full and incremental
`?since=`), and the `order` in the answers of `POST /orders/{id}/accept`, `/packed`, `/ready`. There is no separate
detail route; the app opens an order from the list.

## New fields

| Field | Type | Notes |
|---|---|---|
| `paymentMethod` | `"COD" \| "ONLINE"` | From `order.payment.method`; anything not ONLINE is COD. |
| `customer` | `{ firstName: string \| null, area: string, pincode: string }` | `area` = shippingAddress.area, else city. `firstName` is null on offers and shown only after this store accepted (same rule as `customerFirstName`). Never phone, full address, landmark, email. |
| `distanceKm` | `number \| null` | Straight line, store pin to the customer's checkout pin, 1 decimal. Null unless both points exist. |
| `stageTimes` | `{ placedAt, acceptedAt, packedAt, readyAt, riderAssignedAt, pickedUpAt, deliveredAt, cancelledAt }` each `number (ms) \| null` | **Named `stageTimes`, not `timeline`**, because `timeline` is already the older array `[{at,label}]` that the current app reads. `cancelledAt` only when cancelled (order.cancelledAt, else the last cancel event time, else updatedAt). |
| `rider` | `{ firstName: string, vehicle: string \| null } \| null` | Null until a rider accepted. First name and vehicle label only. |
| `dispatch` | `{ state }` | `NOT_STARTED, FINDING_RIDER, RIDER_ASSIGNED, RIDER_AT_STORE, PICKED_UP, EXHAUSTED` (see below). |
| `sla` | `{ packBy: number \| null, packMinutes: 10 }` | `packBy` = acceptedAt + 10 min; null before accept. The 10 lives in `PACK_MINUTES`. |
| `earnings` | `{ orderValue, commissionPct: number \| null, net: number \| null }` | Commission from `admin_config/financeSettings.commissionPercent` (what the admin controls); null when not set. `net = orderValue * (1 - pct/100)`. |

`items[]` is unchanged (`imageUrl, brand, variantLabel, quantity, unitPrice` ...). Stock check marks are client-side.
Offer timing is unchanged: `offerExpiresAt = placedAt + 10 min`.

## dispatch.state

- cancelled: `NOT_STARTED`
- status `OUT_FOR_DELIVERY` or `DELIVERED`: `PICKED_UP`
- status `READY_FOR_PICKUP` or `PACKED` with a rider (`deliveryPartnerId` or `dispatch.rider.acceptedBy`): `RIDER_AT_STORE` when `riderAtStoreAt` is set, else `RIDER_ASSIGNED`
- `READY_FOR_PICKUP`, no rider: `EXHAUSTED` when `dispatch.rider.exhausted`, else `FINDING_RIDER`
- everything else (offer, accepted, packed without rider): `NOT_STARTED`

## State and colour system (website `lib/vendor-web/ops/orderState.ts`)

All cool colours (portal rule: no warm hues). App: use the same hexes.

| State | When | Label | Chip bg / text | Header tint |
|---|---|---|---|---|
| OFFER | isOffer | New offer | `#EEF4FF` / `#0B3B8F` | `#EEF4FF` |
| PREPARING | VENDOR_ACCEPTED | Preparing | `#E8ECFF` / `#3730A3` (indigo) | `#EEF0FF` |
| PACKED | PACKED | Packed | `#E0F5F4` / `#0F5F5C` (teal) | `#E8F7F6` |
| READY | READY_FOR_PICKUP, rider not yet picked | Ready for pickup | `#E0F5F4` / `#0F5F5C` | `#E8F7F6` |
| RIDER_ASSIGNED | READY/PACKED + rider | Rider assigned | `#DCEBFF` / `#0B3B8F` | `#EAF2FF` |
| OUT | OUT_FOR_DELIVERY | Out for delivery | `#0057FB` / white (solid) | `#DCEBFF` |
| DELIVERED | DELIVERED | Delivered | `#E7F7EE` / `#136C3A` | `#EAF8F0` |
| CANCELLED | cancelled | Cancelled | `#FDE8E6` / `#9B2418` | `#FEF0EE` |
| DECLINED | you declined (client-side confirmation) | Declined by you | `#EEF1F6` / `#475569` | `#F1F5F9` |
| EXPIRED | offer taken by another store / gone | Expired | `#EEF1F6` / `#475569` | `#F1F5F9` |

Pack-by timer: green (`#136C3A`) over 5 min left, blue (`#0B3B8F`) 2 to 5 min, red (`#B42318`) overdue. Offer countdown:
blue, red in the last 30 s and when overdue. Five-step progress: Accepted, Packed, Ready, Picked up, Delivered.

## Layout rules

16 px screen margin, 12 px gap between blocks, left-aligned text, tabular numbers right-aligned in rows, shared header
(back link, title, state chip), sticky bottom action bar with a 52 px primary button, 56 px tick targets.
