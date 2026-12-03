# Delivery partner portal (December 2026)

The rider page at `/rider` is now a mobile-first portal: sign-in, availability, jobs with accept/decline, vendor pickup code,
arrival, COD cash, customer delivery code, failed delivery, proof photo, earnings, history, profile and issue reports. It adds to
the existing rider code (`app/rider`, `lib/rider`, `app/api/rider`); nothing was rebuilt from scratch. The admin side lives in the
Super Admin console (PR in `Sathveek123/GLOWVAI-ADMIN-CONSOLE`, Delivery screen, "Partner portal" panels).

## Flow, assignment to settlement

1. Staff creates the partner in the admin (name, phone, vehicle, 6-digit PIN). Only a phone hash and a scrypt PIN hash are stored in
   `deliveryPartners/{id}`; the last 4 digits of the phone are saved at first sign-in for the masked profile.
2. The vendor accepts, packs and marks the order ready. That issues the **6-digit pickup code** (vendor portal, `lib/vendor/pickup.ts`;
   the order keeps `pickup.codeHash` only).
3. Staff assigns a partner (admin `assignPartner`, or the partner is auto-assigned later). The job appears in the partner's list
   (polled every 15 s, doubling after a failure up to 2 min, paused while the page is hidden). A new unaccepted job plays a short
   beep, vibrates and shows a banner while the portal is open.
4. **Accept** (`riderAcceptedAt`) or **Decline** with a reason (too far, vehicle problem, off duty, other). A declined order loses its
   partner, keeps `riderDeclines` (who, why, when) and shows in the admin under "Declined by a partner (unassigned)".
5. **Pickup**: the partner types the 6-digit code the store shows. `POST /api/rider/deliveries/{id}/start {code}` checks it with
   `checkPickupCode` (vendor helper), 8 wrong tries lock it (store or staff reissue). Right code: order `READY_FOR_PICKUP` to
   `OUT_FOR_DELIVERY`, `pickedUpAt`, `pickup.verifiedAt` (verifiedBy rider), timeline event. The admin overlay follows the shop
   status, so admin Orders shows OUT_FOR_DELIVERY (checked by e2e). Before pickup the card shows only the drop area, pincode and a
   masked phone; the full address, first name and phone come back only after pickup.
6. **I have arrived** sets `riderArrivedAt`; the customer's tracking then shows the delivery code (stage 8).
7. **COD**: the partner records the cash (exactly the order total, once; `riderCollections/{orderId}`). Completing a COD order before
   the cash is recorded is refused (`CASH_NOT_RECORDED`).
8. **Delivered**: the customer's 4-digit delivery code (5 wrong tries lock it for 30 minutes). Optional proof photo: a JPEG
   compressed in the browser to under about 100 KB and stored as a data URL at `orders/{id}/riderProof/latest` (no Firebase Storage on
   Spark).
9. **Failed delivery** (customer not reachable, address wrong, refused, other with a note) or "no code from customer": the order
   stays `OUT_FOR_DELIVERY` with an OPEN `deliveryException`, a timeline event, and a row in the admin "Failed deliveries".
10. On delivery the earning is written in the same transaction: `riderEarnings/{orderId}` = base + per-km x distance (straight-line
    pickup to drop when both have coordinates) + incentive, from `deliverySettings/rates` (admin, "Per-delivery rate"). Unset rates
    earn 0.
11. Weekly settlement (admin Delivery, "Weekly settlement"): one row per partner and week (Monday start, IST) with deliveries and
    amount. "Mark paid" needs a 3 to 60 character payment reference and a password re-entry, marks the earnings settled and writes
    `riderSettlements/{partner}_{week}`. The rider sees Paid / Due. Bank details are never stored.

Admin also shows partner availability (online, last seen, suspended), COD cash recorded per partner (use it to reconcile what the
partner hands in; the Finance module was not touched), and partner issue reports (resolve with a note).

## Screens (390 px phone first, works at 1360)

Sign-in, Jobs, Earnings (today, week, 7-day bars, recent), History, Profile (name, vehicle, masked phone, report a problem, sign
out). Large tap targets (52 px buttons, 62 px nav), one step visible per job, Roboto, brand blue `#0057FB`, glow-ring cards.
Maps: Google Maps, the phone's `geo:` app link and OpenStreetMap. Distance and ETA are a straight-line x 1.3 hint at 20 km/h, shown
only when both ends have coordinates.

## Security and limits

* Every route goes through `riderRoute`: same-origin and JSON for writes, IP limit, signed session (HMAC, 8 h, HttpOnly, Secure,
  SameSite=Strict), active partner check on every call (a suspended partner loses access at once and cannot go online), partner
  limit, body size cap (4 KB, 150 KB for the proof photo only), `Cache-Control: no-store`. Each transition runs in one Firestore
  transaction against the allowed-status rules in `lib/rider/rules.ts` and writes `riderAudit`. PINs, codes and phone numbers are
  never logged.
* Sign-in: 5 attempts per 15 minutes per phone and per IP, then a 15-minute lock. Forgot PIN: the admin sets a new PIN in the
  partner form; that also clears the sign-in lock.
* Limits per minute (partner): accept 30, decline 20, start 30, fail 10, proof 10, availability 12, location 4, earnings and history
  30; issues 8 per hour.
* Service worker `/rider-sw.js` (scope `/rider`) caches only `/_next/static` scripts and styles and an offline page. It never touches
  `/api`, the `/rider` HTML or any order or personal data. Manifest: `/rider/manifest.webmanifest` (icons from `icon-192/512.png`).

## Setup

* `RIDER_SESSION_SECRET` (32+ characters) must be set in the shop's environment; without it every rider route answers 503 (the
  portal is off). This is still unset in production.
* Admin: create partners, set the rates, then assign orders. Nothing else to configure.
* Firestore needs no new composite index (single and double equality queries only).

## Not done / limits

* Web push for new jobs: skipped. The existing FCM setup targets customers and vendors; a rider has no device token, so the portal
  uses sound, vibration and polling while it is open. A closed portal gets no alert.
* The admin "Delivery partners" list and Delivery screen still use the admin's in-memory rider model for the older rider-status
  controls (`setRiderStatus`); the portal uses the partner record: `active = false` is the suspension that blocks sign-in, online
  and jobs. Admin rider statuses were not linked to partner records.
* Failed delivery does not move the order to a new status (the shop has no failed status); it stays out for delivery with an open
  exception until staff act. Staff resolution of an exception is not built in this change.
* Distance and per-km earnings need store and drop coordinates; orders without them earn base plus incentive only.
* COD cash reconciliation is shown in the Delivery module, not in Finance (Finance belongs to the vendor work).
* The portal is at `/rider` (no separate `/delivery-partner` path).

## Verification

e2e (local emulators, ports 8092 / 9592 / 3293 / 3294): `node scripts/e2e-b/run.mjs --only m02,m03` (m03 has new checks 3.30 to
3.51: accept, pickup code gate, vendor code, wrong code, cash gate and amount, proof photo, earning, rider earnings, history, admin
settlement list, mark paid once, availability, decline to unassigned, failed delivery, second failure refused, issue report and
resolve, suspended partner cannot go online). Unit tests `__tests__/rider/portal.test.ts`. Admin: `npm test`.
