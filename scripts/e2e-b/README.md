# e2e-b: Super Admin <-> shop / vendor / rider / customer connection harness

One command, real HTTP, local emulators only:

```
npm install                      # in this repo and in the admin repo (wt-e2e-b-admin, branch e2e-b-admin)
node scripts/e2e-b/run.mjs       # or: npm run e2e:b
node scripts/e2e-b/run.mjs --only m02,m03     # a subset (m03, m04 use state from m02)
node scripts/e2e-b/run.mjs --keep             # leave the stack running afterwards
node scripts/e2e-b/infra.mjs down             # stop the processes this harness started (by PID, never "all node")
```

The admin repo is found at `../wt-e2e-b-admin` (override with `E2E_ADMIN_DIR=...`).

## Safety

* Never touches the live Firebase project. The harness sets `FIRESTORE_EMULATOR_HOST=127.0.0.1:8082`,
  `FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9199`, `GCLOUD_PROJECT=demo-glowvai-e2e-b` and removes
  `GOOGLE_APPLICATION_CREDENTIALS` / `FIREBASE_SERVICE_ACCOUNT_JSON` from every child process.
* A throw-away service account (random RSA key generated at start, never written to disk) lets firebase-admin initialise;
  the emulators do not check it. No `.env` or real key is read or copied.
* Ports: Firestore 8082, Auth 9199, shop 3241, admin 3242 (emulator hub 4411, logging 4511). The ports 8081/9099/3231/3232
  belong to another agent and are not used.
* Needs Java (the Firestore emulator) and `firebase-tools` on the PATH (`npx --no-install firebase`).

## What it starts

| Process | Command |
|---|---|
| Firestore + Auth emulators | `firebase emulators:start --only firestore,auth --project demo-glowvai-e2e-b --config scripts/e2e-b/firebase.json` |
| Shop + website + vendor/rider API | `next dev --webpack -p 3241` (this repo) |
| Admin console | `next dev -p 3242` with `ADMIN_CONSOLE_BASE_PATH=` (served at the root) |

Test secrets (`SESSION_SECRET`, `RIDER_SESSION_SECRET`, `PREVIEW_SECRET`) are fixed test values in `env.mjs`.

## How staff sign in

The console signs staff in from the Firestore `staff` collection (`email`, `name`, `role`, `active`, scrypt `passwordHash`),
then sets a signed `gv_staff` cookie (HMAC with `SESSION_SECRET`). The harness seeds one staff member per role (11) with the
console's own hash format and signs in over the real `/api/auth/login`. The console allows 20 sign-ins per 15 minutes per
address, so repeated runs fall back to a cookie signed with the same test secret (`Staff.forge()`); module m09 restarts the
console first and uses the real route. All admin actions go through the real `POST /api/admin/rpc` route, so role checks,
step-up (`/api/auth/confirm`), rate limits, read cache and audit run exactly as in production.

Customers are phone-verified in the Auth emulator (`sendVerificationCode` + `/emulator/v1/.../verificationCodes` +
`signInWithPhoneNumber`); vendors register with Firebase email + password and are marked verified through the Admin SDK.

## Modules (`modules/`)

| File | Covers |
|---|---|
| m01-vendors | Vendor registration, admin queue, KYC / document gates, approve / reject / request documents / pause / suspend / reactivate, effect on `/api/vendor/*` |
| m02-orders | Customer order, pincode-matched offers, atomic accept, pack, ready, admin statuses, re-offer / retry / cancel, admin pickup actions vs shop status |
| m03-delivery | Admin creates a partner, rider sign-in, assignment, rider start / code / delivery, deactivation |
| m04-catalogue | Admin product add / edit / hide against shop pricing, stock, vendor inventory, website page; SKU and price anomaly features |
| m05-inventory | Admin stock adjustments vs `products.stock` and `vendorInventory` |
| m06-areas | Admin service areas vs order placement and vendor matching |
| m07-skin | Seeded `scans` documents in the admin list (no image read) |
| m08-designer | Draft / publish for banners, theme, layout; preview token; presets; history rollback; maintenance |
| m09-team-permissions | Sign-in, session, step-up, team rules; the 211 x 11 permission MATRIX (restarts the console between batches to reset its daily call budget) |
| m10-audit | Audit entries, actors, refused attempts, durability |
| m11-overview | Seeded figures vs Overview data, integrations, system health, app downloads, backup export |

`dump-authz.mts` (run with the admin repo's `tsx`) writes the permission tables and the rpc route's step-up lists to
`results/authz.json` for the matrix.

## Output

`results/results.json` and `results/results.md` (PASS / FAIL / SKIP / INFO per check, with evidence), `results/matrix.json`
(every method x role outcome), `results/ctx.json`, and logs of every process in `logs/`. A check marked "known gap" is one the
previous audit (`docs/CONNECTION-AUDIT-2026-12.md`) named; a FAIL there means the run confirmed it. The write-up is
`docs/E2E-VERIFICATION-B-2026-12.md`.

## Limits of the harness

* The browser UI is not driven (no screens were clicked); everything is the HTTP API the screens call.
* The vendor mobile app, the customer mobile app and Razorpay are not run. Payments are COD only (no Razorpay keys).
* Vendor state is cached 30 s per server instance, and the admin read cache is 60 s, so a few checks wait or re-prime the cache.
