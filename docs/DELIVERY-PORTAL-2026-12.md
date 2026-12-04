# Delivery partner portal (December 2026)

The rider page at `/rider` is now a mobile-first portal: sign-in, availability, jobs with accept/decline, vendor pickup code,
arrival, COD cash, customer delivery code, failed delivery, proof photo, earnings, history, profile and issue reports. It adds to
the existing rider code (`app/rider`, `lib/rider`, `app/api/rider`); nothing was rebuilt from scratch. The admin side lives in the
Super Admin console (PR in `Sathveek123/GLOWVAI-ADMIN-CONSOLE`, Delivery screen, "Partner portal" panels).

## Flow, assignment to settlement

1. **Changed 4 Dec 2026:** riders sign up themselves and are approved by staff (see "Rider self sign-up" at the end). The PIN flow below is the legacy path and stays only for partners created before then. Legacy: staff creates the partner in the admin (name, phone, vehicle, 6-digit PIN). Only a phone hash and a scrypt PIN hash are stored in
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
* DONE (gap close): failed delivery now moves the order to `DELIVERY_FAILED` and staff resolve it (see below). A code exception
  (`recordException`, customer cannot give the code) still stays OUT_FOR_DELIVERY with an open exception.
* Distance and per-km earnings need store and drop coordinates; orders without them earn base plus incentive only.
* COD cash reconciliation is in the admin Delivery module (Partner portal), not in Finance. Done, see below.
* The portal is at `/rider` (no separate `/delivery-partner` path).

## Verification

e2e (local emulators, ports 8092 / 9592 / 3293 / 3294): `node scripts/e2e-b/run.mjs --only m02,m03` (m03 has new checks 3.30 to
3.51: accept, pickup code gate, vendor code, wrong code, cash gate and amount, proof photo, earning, rider earnings, history, admin
settlement list, mark paid once, availability, decline to unassigned, failed delivery, second failure refused, issue report and
resolve, suspended partner cannot go online). Unit tests `__tests__/rider/portal.test.ts`. Admin: `npm test`.

## Gap close: failed delivery and COD cash (December 2026)

**Failed delivery flow.** Rider records failure (reason, note) -> order `DELIVERY_FAILED` (`deliveryFailedAt`, `deliveryAttempts`, OPEN
exception, timeline event with the reason, customer notification `delivery_failed`, order leaves the rider job list). In admin
Delivery > "Failed deliveries and exceptions" staff pick, with a required reason (audited, `resolveFailedDelivery`, signed call to
the shop route `POST /api/shop/internal/delivery-resolve`):
* RE-ATTEMPT: back to `OUT_FOR_DELIVERY`, same or another active partner (another partner refused if the first already collected cash).
* RETURN TO STORE: `RETURNED_TO_STORE` (closed): reserved vendor and platform stock and coins go back; COD has nothing to collect; a
  paid online order gets `refundRequested`, which the admin shows as refund REQUESTED so the normal approve then send-to-Razorpay
  flow in Finance runs (no refund is sent automatically).
* CANCEL: `CANCELLED`, same stock and refund rules.
Each writes a timeline event (customer and vendor), a `riderAudit` row and an admin audit row. Customer labels: "Delivery attempt
failed" and "Returned to the store" (web `glowvai-app/features/orders/orderUtils.tsx`, tracking text in `lib/shop/tracking.ts`);
the native app should use the same wording. The notification copy is fixed (no placeholders), so the reason is on the order timeline,
not in the push text. The notification is sent once per order (a second failure after a re-attempt does not notify again).
Admin maps DELIVERY_FAILED to its FAILED fulfilment and RETURNED_TO_STORE to RETURNED.

**COD cash.** `riderCollections/{orderId}` gains `deposited`/`depositedAt`; `riderCashDeposits` holds deposits (amount, reference, reason,
staff, time; no bank data). Admin Delivery: per partner collected, deposited, balance; "Record deposit" (whole rupees, reference,
reason, not above balance, covers oldest orders first, password re-entry, audit); per-order status (Collected, Part deposited,
Deposited); the admin order detail shows the cash status. The rider Earnings tab shows cash to deposit.
Limits: not in Finance; if cash was collected before a failure and the order is then returned or cancelled, the partner still holds
it and it stays in their balance (the response flags `codCashHeld`; the customer refund by hand is a staff task).
e2e: m03 checks 3.46, 3.52 to 3.59 (ports used: 8094 / 9594 / 3299 / 3300). Unit: `__tests__/rider/failed.test.ts`; admin `src/server/failedDelivery.test.ts`.

## Rider self sign-up (4 Dec 2026): the Admin contract

The admin no longer creates riders. A rider creates a Firebase email + password account at `/rider`, fills the onboarding, uploads
documents and sends the application. Customers need no review; only vendors and riders do. Everything below is vendor-shaped
(compare `vendorApplications/VAPP-{uid}` and `admin_vendors/VAPP-{uid}`). The shop never writes the overlay, the admin never
writes the application.

### Collections

| Collection | Written by | Notes |
| --- | --- | --- |
| `riderApplications/RAPP-{uid}` | shop API | The application. `uid` is the Firebase uid. A record with `draft: true` holds only uploaded documents (the rider uploads before sending the form) and is NOT an application yet: treat it as "not submitted". |
| `riderApplications/RAPP-{uid}/documents/{key}` | shop API | `{ key, name, mime, size, uploadedAt, dataUrl }`. `dataUrl` is a data URL of at most 300 KB (JPG, PNG, WebP or PDF). Private: staff open it through an audited admin call, never public. |
| `admin_riders/RAPP-{uid}` | admin | The review overlay (below). The doc id is the application id. Note: `admin_riders` is also where the admin's old in-memory `riders` rows persist; skip ids starting `RAPP-` when loading those. |
| `deliveryPartners/{uid}` | admin on approval | What the existing dispatch, assignment and duty code reads (below). |

### Application fields (`riderApplications/RAPP-{uid}`)

`applicationId` ("RAPP-{uid}"), `applicantUid`, `email` (lower case, from the Firebase token), `status` ("PENDING_APPROVAL"),
`submittedAt`, `updatedAt`, `resubmittedAt` (ms, set on a resubmit and when requested documents arrive), `documentsSummary`
(`[{ key, name, mime, size, uploadedAt }]`, no file content).

1. Account: `contactNumber` ("+91" + 10 digits), `city`, `pincode` (home), `servicePincodes` (up to 20, home pincode included), `referralCode` (optional, 4 to 12 A-Z0-9).
2. Personal: `fullName`, `dateOfBirth` ("YYYY-MM-DD", 18+), `gender` (optional: FEMALE, MALE, OTHER, PREFER_NOT_TO_SAY), `streetAddress`, `state`, `emergencyContact { name, contactNumber }`.
3. Vehicle: `vehicleType` (MOTORBIKE "Bike", SCOOTER, BICYCLE, EV), `vehicleMake`, `vehicleModel`, `fuelType` (PETROL, CNG, ELECTRIC, NONE), `vehicleNumber` (upper case, no spaces; empty for a bicycle or a no-licence EV), `evNeedsLicence`, `licenceRequired` (false for BICYCLE and for an EV that needs no licence: then licence, RC and insurance are not collected).
4. Documents data: `aadhaarLast4`, `panLast4`, `licenceNumber`, `licenceExpiry` ("YYYY-MM-DD"), `insuranceExpiry` ("YYYY-MM-DD"), `backgroundCheckConsent` (true). The licence and insurance fields exist only when `licenceRequired`. Warn staff when an expiry is within 30 days.
5. Payout: `payout { bank?: { holderName, bankName, ifsc, accLast4 }, upiVpa? }`, at least one of bank or UPI.
6. Agreements: `agreements { terms, earnings, dataProcessing: true, version: "2026-12", acceptedAt (ms) }`.

**Masked or partial by design (show as is, never ask for the full value):** Aadhaar = last 4 digits only; PAN = last 4 characters only;
bank account = last 4 digits only; `payout.bank.ifsc` is already stored masked (first 5 and last 2 characters, for example `HDFC0••••34`).
The full numbers are never received by the shop. UPI id, licence number and vehicle number are stored whole (staff need them to check
the documents); show the UPI masked in lists (`na•••@okhdfc`) like the vendor UPI.

### Document keys (`documents/{key}`, `documentsSummary[].key`, overlay `documents[].key`)

`aadhaar_front` "Aadhaar (front)", `aadhaar_back` "Aadhaar (back)", `pan` "PAN card", `licence_front` "Driving licence (front)",
`licence_back` "Driving licence (back)", `rc_front` "Vehicle RC (front)", `rc_back` "Vehicle RC (back)", `insurance` "Vehicle insurance",
`selfie` "Profile selfie", `vehicle_photo` "Vehicle photo", `id_selfie` "Selfie holding your ID" (optional).
Required: `aadhaar_front, aadhaar_back, pan, selfie, vehicle_photo`; plus `licence_front, licence_back, rc_front, rc_back, insurance` when `licenceRequired`.
The shop refuses the application until the required documents are uploaded. Approval should be refused while a required document is missing or REJECTED.

### Overlay (`admin_riders/RAPP-{uid}`), same fields as `admin_vendors`

`id` ("RAPP-{uid}"), `uid`, `applicationStatus` (APPROVED | REJECTED | UNDER_REVIEW | DOCUMENTS_REQUESTED; absent or SUBMITTED = waiting),
`operationalStatus` (ACTIVE | SUSPENDED), `kycStatus` (for the admin: PENDING | VERIFIED | FAILED), `overlayUpdatedAt` (ISO string, set on EVERY staff
change: the shop compares it with `resubmittedAt`), `history[]` (`{ at (ISO), actor, action, reason? }`, append only; the newest entry with a `reason`
is the message shown to the rider), `documents[]` (`{ key, name, status, reason? }` with status PRESENT | APPROVED | REJECTED | MISSING).

How the shop reads it (`lib/rider/state.ts`, mirrors `lib/vendor/state.ts`):

* `operationalStatus` SUSPENDED: state SUSPENDED (reason from history).
* `applicationStatus` APPROVED: APPROVED (rider may go on duty).
* REJECTED or DOCUMENTS_REQUESTED: shown as is, unless `app.resubmittedAt` is newer than `overlayUpdatedAt`, which puts it back to SUBMITTED (the queue).
* DOCUMENTS_REQUESTED lists, as the documents the rider must send, every `documents[]` entry whose status is MISSING or REJECTED (by `name`). When every one of them is re-uploaded after `overlayUpdatedAt`, the application returns to the queue.
* Per-document verdicts on the rider's screen: `documents[]` entries with status APPROVED, REJECTED (+ `reason`) or MISSING.
* UNDER_REVIEW: locked for the rider. Otherwise SUBMITTED.

### What approval must write to `deliveryPartners/{uid}` (the doc id is the Firebase uid)

Use one transaction together with the overlay write, so the two never disagree:

```
name: application.fullName
vehicle: label of vehicleType ("Bike", "Scooter", "Bicycle", "Electric vehicle (EV)")
vehicleType, vehicleNumber
phoneLast4: last 4 digits of application.contactNumber   // the duty screen shows the masked number only
active: true            // suspension sets false and also online: false
online: false           // "on duty" is chosen by the rider in the portal
status: "ACTIVE"        // "SUSPENDED" on suspend
source: "rider-signup"  // REQUIRED: the shop only trusts Firebase-token riders whose doc has this and active === true
applicationId: "RAPP-{uid}", uid, approvedAt (ms), approvedBy (staff name), createdAt (first approval only)
```

Do NOT write `phoneHash` or `pinHash` (no PIN sign-in for these riders). Suspend: overlay `operationalStatus: "SUSPENDED"` and partner `active: false, online: false, status: "SUSPENDED"`.
Reactivate: `operationalStatus: "ACTIVE"` and `active: true`. Reject, request documents and review never write `deliveryPartners`.
Assignment: the shop `assignPartner` also refuses a `source: "rider-signup"` partner that is not `online` (error code `PARTNER_OFF_DUTY`); mirror that in the admin assign method so the list offers only approved, active, on-duty riders.
The admin `createPartner` must be disabled; legacy partners (PIN, `MP-...` ids) keep working until migrated.

### Endpoints (shop, `Cache-Control: no-store`, same origin, Bearer Firebase ID token)

`GET /api/rider/account` (account, state, masked application, documents), `POST /api/rider/application` (create or resubmit; 16 KB cap; 10 a minute per IP, 10 an hour per user),
`GET|POST /api/rider/documents` (list; upload one document, 420 KB cap, 20 a minute per IP, 20 an hour per user). The duty routes (`/api/rider/me`, `deliveries`, ...)
now accept the Firebase token as well as the legacy PIN cookie.

### Screens and states

Routes: `/rider/sign-in`, `/rider/create-account`, `/rider/verify-email`, `/rider/onboarding` (7 steps with a progress bar: Account, Personal, Vehicle, Documents, Payout, Agreements, Review), `/rider/status`, then `/rider` (the duty screens). `/rider` sends a signed-out visitor to sign-in and a signed-in rider who is not approved to the status page. The look and UI kit are the vendor portal's (`components/vendor-web/ui`, `vendor.css`).
States (`lib/rider/state.ts`): NO_APPLICATION, SUBMITTED, UNDER_REVIEW, DOCUMENTS_REQUESTED, REJECTED (reason, edit and resubmit), APPROVED, SUSPENDED. Only APPROVED riders get duty access and deliveries.

### Decisions and limits

* Legacy PIN sign-in is kept (`/rider?pin=1`, cookie session, `RIDER_SESSION_SECRET`) so existing partners keep working until the owner migrates or retires them. Rider-account routes do not need that secret.
* Email must be verified before an application or document can be sent (same as vendors). Phone OTP is not required; the mobile number is stored normalised, unverified.
* Licence and vehicle numbers are stored whole so staff can check them against the documents; Aadhaar, PAN and the bank account are stored as last digits only.
* Documents live as data URLs (Spark plan, no Storage) and are never returned to the rider after upload.

## Auto dispatch (4 Dec 2026): offers, waves and push

When a vendor marks an order READY_FOR_PICKUP and it has no rider, the shop offers it to eligible riders instead of waiting for staff. Staff keep full manual control (assign now, offer to one rider, re-run). Code: `lib/rider/dispatch/` (`logic.ts` pure rules, `service.ts` Firestore, `push.ts` and `notify.ts` push).

### Who is eligible
Rider document `deliveryPartners/{id}` with `active`, `online`, seen within 3 minutes (`lastSeenAt`, refreshed by availability and heartbeat), approved and not suspended (portal riders: `admin_riders/RAPP-{id}`), service pincodes covering the drop pincode or the store pincode (a portal rider with no list is never offered; an older rider with no list is not limited), not in `declinedBy`, fewer than the maximum open deliveries, and for COD orders an undeposited cash balance (`riderCollections` collected minus deposited) below the cash limit. If the balance cannot be read the cash rule is skipped.

### Ranking and waves
Nearest to the store first when the rider sent a position within 10 minutes (heartbeat) and the store has coordinates; riders with no position follow, longest idle first (last assignment, else when they went online). Wave 1 = top 3, wave 2 = the next 5, wave 3 = everyone eligible left, each for 45 seconds. Offers add up: wave 1 riders keep seeing the offer while later waves run. A wave with nobody new is skipped; when all offered riders decline, the next wave starts at once. After the last wave: `dispatch.rider.exhausted = true` with `exhaustedAt`, a note on `admin_orders/{id}.dispatchNote`, and a `riderAudit` entry `DISPATCH_EXHAUSTED`. An exhausted order is looked at again every 60 seconds and offered to any rider who has since become eligible. No cron: waves advance lazily on every `GET /api/rider/offers`, every `GET /api/rider/deliveries`, every decline, and when the vendor marks ready.

State on the order: `dispatch.rider = { wave, waveStartedAt, waveEndsAt, offeredTo[], declinedBy[], exhausted, exhaustedAt?, targetPartnerId?, targetUntil?, acceptedBy?, acceptedAt? }` (nested under `dispatch.rider` because `dispatch.declinedBy` already holds store ids for the vendor offer pool).

### Settings
`deliverySettings/dispatch` (edited in the admin Delivery screen, audited), read with a 30 second cache and safe defaults: `wave1Size` 3 (1 to 20), `wave2Size` 5 (1 to 50), `waveSeconds` 45 (15 to 300), `maxOpenDeliveries` 2 (1 to 10), `cashLimit` 5000 rupees (100 to 1,000,000).

### Rider app contract
All routes are under `/api/rider`, need `Authorization: Bearer <Firebase ID token>` of an approved rider, answer JSON with `Cache-Control: no-store`, and every POST/DELETE needs `Content-Type: application/json` and an `Origin` header equal to the site origin (same rule as the other rider routes). Errors: `{ ok:false, error, code }`.

* `POST /heartbeat` body `{ lat?, lng? }` (send about every 60 s while online) returns `{ ok, online, everySeconds: 60 }`. Limit 12 a minute.
* `GET /offers` returns `{ ok, serverTime, offers: [{ orderId, pickup:{storeName, area, pincode}, drop:{area, pincode}, distanceKm|null, tripKm|null, etaMin|null, payment:{method:"COD"|"ONLINE", amountToCollect|null}, itemsCount, earning, secondsLeft, expiresAt, targeted }] }`. Only offers addressed to this rider. No customer name, phone or street address (those appear after accept, on `/deliveries`). Poll every 5 to 10 s while online. Limit 60 a minute.
* `POST /offers/{orderId}/accept` (no body) returns `{ ok, orderId, accepted:true }`. First accept wins. Errors: 409 `OFFER_TAKEN` ("already taken"), 409 `OFFER_EXPIRED`, 409 `INVALID_STATE` (cancelled or no longer ready), 409 `TOO_MANY_OPEN`, 409 `CASH_LIMIT`, 409 `PARTNER_OFF_DUTY`, 404 `NOT_FOUND` (not offered to you). Limit 20 a minute. Then continue with `/deliveries/{orderId}/start` etc.
* `POST /offers/{orderId}/decline` body `{ reason?: "TOO_FAR"|"VEHICLE_PROBLEM"|"OFF_DUTY"|"OTHER" }` returns `{ ok, orderId, declined:true }`.
* `POST /push-token` body `{ token, platform:"ios"|"android"|"web", tokenType:"FCM_APP"|"EXPO"|"FCM" }` returns `{ ok, registered:true, devices }`; at most 3 devices (the oldest is replaced). `DELETE /push-token` body `{ token }` removes the device (call on sign-out).

### Push payload
FCM (notification plus data, Android high priority, channel `delivery-offers`, collapse key and tag = order id) or Expo. Title `New delivery`, body `New delivery nearby · Rs 450 COD · 1.2 km` (or `Prepaid`; the distance is omitted when unknown). Data: `{ type:"rider_offer", orderId, channelId:"delivery-offers", expiresAt:"<ms>" }`. No customer or address details. Create the Android channel `delivery-offers` (high importance) in the app. On tap, open the offer for `orderId` via `GET /offers`.

### Admin
Signed internal route `POST /api/shop/internal/dispatch` `{ orderId, action:"RERUN"|"TARGET", partnerId?, seconds?, actor }` (INTERNAL_API_SECRET, same signing as delivery-resolve). RERUN forgets earlier declines and waves and starts again; TARGET offers to one rider for `seconds` (10 to 600) and hides it from others, then the waves start. Manual assign is unchanged and wins at any time.

### Limits
The existing `/api/rider/location` still only accepts positions while a delivery is out; idle positions come from `/heartbeat`. The rider web portal does not call `/heartbeat` or `/offers` yet (the app and a later portal change do). Open-delivery count and cash balance are read at offer time and re-checked inside the accept transaction (open count) or just before it (cash).

## Guided delivery flow (4 Dec 2026): what the rider app reads and calls

The rider app (Expo) walks a job through 6 steps. The step is DERIVED from the server flags returned by `GET /api/rider/deliveries`
(`accepted`, `pickedUp`, `departed`, `arrived`, `cashCollected`, `status`), so a killed app resumes in the same place.

New or changed:
* `POST /api/rider/deliveries/{id}/depart` (new): "Rider is on the way". Same rules as `arrived` (assigned rider, OUT_FOR_DELIVERY, not cancelled).
  Sets `riderDepartedAt` once (idempotent), adds the order event "Rider is on the way", audit `DEPARTED`, and notifies the customer once
  (push and inbox, type `rider_on_the_way`, "Your rider is on the way"). Limits: 60/min per IP, 30/min per partner.
* `POST .../arrived`: customer notification copy is now "Your rider has arrived" / "Please come outside. Open your order to see the delivery code." (once per order, as before).
* `GET /deliveries` rows add `pickup.point {lat,lng}` (store, from `vendorApplications.coordinates {latitude,longitude}` or `storeLocation {lat,lng}`; null until the
  vendor saves it), `drop.point` (customer pin, only after pickup, rounded to 5 decimals), `items [{name, quantity}]`, `departed`.
* `POST .../start` response `delivery` adds `items`, `customerPoint`, `departed`, `arrived`. The full phone is still returned only after a successful pickup.
* `POST .../code` response adds `earning` (rupees for this trip) and `cashAmount` (COD cash recorded, else null).
* `POST /api/rider/location` limit raised from 4 to 8 a minute per partner so a 10 s ping does not hit it. It still accepts positions only while a
  delivery is OUT_FOR_DELIVERY; before pickup the app sends its position to `POST /api/rider/heartbeat` instead.

Customer pin: the customer app saves `customerLocation {lat, lng}` on the order at checkout (when the customer shared a pin); the rider sees it
only for an assigned, picked-up delivery. Store point: vendors must save `coordinates` on their application (a separate task adds the UI); without it
the rider app falls back to the manual "I have reached the store" button and the Google Maps deep link by address.

## Rider payout (4 Dec 2026): what a delivery pays

The owner sets one payout rule in the admin (Delivery > Dispatch settings > "Rider payout"). It is stored with the dispatch settings,
`deliverySettings/dispatch` field `payout: { enabled, base, perKm, min, max }` (rupees; `min` and `max` optional, null = none). Only the
admin RPC writes it. Nothing is invented: with no rule the earning is 0 and `earningConfigured` is false (the rider app should show "Not set
yet" rather than "Rs 0"). The older "Per-delivery rate" (`deliverySettings/rates`) still applies when no payout rule is configured; the new rule wins when
it is on and pays something.

Earning = base + perKm x store-to-customer km (the same straight-line `tripKm` the offer shows; unknown distance pays the base; km capped at 100), then
min / max, rounded to **whole rupees**. It is fixed once when the rider accepts: `dispatch.rider.riderEarning` (integer) and
`dispatch.rider.earningConfigured` on the order (also written by the legacy accept of a staff-assigned order). A later rate change never alters
an accepted order; delivery copies that amount into `riderEarnings/{orderId}` (`amount`, `configured`). An order accepted before this existed is priced at delivery time.

Rider API, all additive (existing fields unchanged):
* `GET /offers` offer: `earning` (integer rupees) and `earningConfigured`.
* `GET /deliveries` rows: `earning` and `earningConfigured` (the stored amount once accepted).
* `POST /deliveries/{id}/code` (delivered summary): `earning` and `earningConfigured` next to `cashAmount`.
* `GET /earnings`: `earnings.earningConfigured`; `earnings.recent[]` rows add `earning` and `earningConfigured`; `today`, `week`, `days`, `unsettled`, `settled` as before.
* `GET /history`: each row adds `earning` and `earningConfigured`.
COD cash handling is unchanged. No new rider route was added, so the limits above still apply (offers 60/min, earnings and history 30/min per rider).
