# End-to-end harness: Super Admin console <-> shop and customer backend (part A)

Runs real flows against LOCAL emulators only. It never touches the live Firebase project `glowvai-38bde`.

## One command

From the shop repo root (`wt-e2e-a-shop`), with the admin repo checked out next to it as `wt-e2e-a-admin`
(or set `E2E_ADMIN_DIR`), after `npm install` in both:

    node scripts/e2e/run.mjs            # everything
    node scripts/e2e/run.mjs --only m04,m05   # some check files
    node scripts/e2e/run.mjs --keep     # leave servers and emulators running
    node scripts/e2e/run.mjs --no-start # servers and emulators are already up

Needs Java 17+ (Firestore emulator) and `firebase-tools` (`npx firebase`). The run:

1. starts the Firestore (8081) and Auth (9099) emulators for the demo project `demo-glowvai-e2e-a`
   (`scripts/e2e/firebase.json`, no UI), the shop (`next dev --webpack`, port 3231) and the admin (`next dev`, port 3232,
   base path `/admin2006/console`) if they are not already listening;
2. clears the emulator data, seeds five staff accounts (real scrypt hashes) and signs them in through the real
   `/api/auth/login` route (Super Admin, Support, Finance, Auditor, Operations);
3. runs `scripts/e2e/checks/m01..m13`, each module recording PASS, FAIL or NOT RUN with evidence;
4. writes `scripts/e2e/.results/results.json` and `results.md`, then stops only the processes it started (by PID and by
   its own ports 3231/3232, never "all node"). Exit code 1 when any check fails.

## Safety

- Firebase Admin talks to the emulators through `FIRESTORE_EMULATOR_HOST` / `FIREBASE_AUTH_EMULATOR_HOST`. The project id is
  `demo-glowvai-e2e-a`; `lib/env.mjs` refuses to run if the environment mentions the real project and removes
  `GOOGLE_APPLICATION_CREDENTIALS`, `FIREBASE_SERVICE_ACCOUNT_JSON`, Razorpay, Resend and Sheets variables from the children.
- The "service account" given to both servers is generated on the spot (random RSA key, demo project). It authorises nothing.
  No `.env` or real key file is read or copied.
- Phone sign-in is faked with the Auth emulator (`accounts:sendVerificationCode` + the emulator's own code list), giving a real
  phone-provider ID token. Anonymous tokens come from `accounts:signUp`.
- Other agents use 8082/9199: this harness does not.

## What is simulated (and where)

- Vendor and rider apps are not run. Where a check needs "delivered", "packed" or "cash collected", the shop order document is
  written the way those apps write it (`status`, `deliveredAt`, `payment.status`). Each such check says so.
- Razorpay, FCM push and email are not available: checks that need them are NOT RUN with the reason.
- The affiliate programme wants a verified email: it is set in the Auth emulator.
- The admin serves reads from a cache that can be 60 seconds old. After the shop writes something, the harness calls
  `refresh()` (a no-op note on a missing order) so the next read is fresh. This is a harness detail, not a product feature.

## Layout

    run.mjs, stop.mjs, start-servers.mjs   orchestration
    lib/env.mjs       ports, demo project, fake service account, environment for the children
    lib/clients.mjs   shop client, Auth-emulator sign-in, admin session (login, step-up, rpc)
    lib/fsdb.mjs      direct emulator Firestore reads and writes (seed and evidence)
    lib/seed.mjs      staff, customers, products
    lib/harness.mjs   check() recorder
    checks/m01..m13   the modules (see docs/E2E-VERIFICATION-A-2026-12.md)
