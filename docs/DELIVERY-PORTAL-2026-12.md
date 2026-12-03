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
