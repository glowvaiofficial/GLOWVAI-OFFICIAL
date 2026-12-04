# Vendor app and vendor site: one connected product (4 Dec 2026)

Goal: one vendor account that works on the GlowVai Vendor app and on the vendor site (`/vendor`), both talking to this shop's `/api/vendor/*` on Firebase project `glowvai-38bde`, and both reviewed by the GlowVai admin.

## Identity model

- The **Firebase uid is the vendor id** (`applicationIdFor(uid)` = `VAPP-{uid}`, the id the admin panel shows). This was already how `/api/vendor/*` worked.
- Two ways to sign in, both resolving to the same uid when the same Firebase user is used:
  - **Phone + SMS code** (primary on the app and the site). The shop's own SMS route sends and checks the code (`/api/auth/otp/request`, `/api/auth/otp/verify`, httpSMS, rate-limited per IP, per phone and per day) and returns a Firebase custom token for the phone's user (`getUserByPhoneNumber` or `createUser({phoneNumber})`). The app and the site then call `signInWithCustomToken`. The site can also use Firebase's own phone auth with reCAPTCHA when `NEXT_PUBLIC_OTP_PROVIDER` is not `httpsms` (same switch as the customer shop).
  - **Email + password** (kept, so the already-approved test vendor `netquorax` still signs in).
- `lib/vendor/identityRules.ts` (pure, tested in `__tests__/vendor/identity.test.ts`) decides what counts as a vendor account from the decoded ID token:
  - `password` provider with an email: allowed; needs a verified email (as before), or a linked phone.
  - `phone` provider, or `custom` provider from our SMS route (claim `otpVia=httpsms`, plus `phone_number` or `otpPhone`): allowed, verified by the SMS code, **no email needed**.
  - anonymous, Google and other providers: `NOT_A_VENDOR_ACCOUNT`.
- `vendorIdentity` now returns `{ uid, email (may be ""), phone (may be ""), emailVerified, verified, applicationId }`. `GET /api/vendor/me` returns `account: { uid, email, phone, emailVerified, verified }`. `verified` (email verified or phone confirmed) is what routing uses; the site and the app only send a vendor to "verify your email" when `verified` is false.
- Email is optional everywhere it was assumed: the application record stores `email: ""` for a phone-only vendor and also `accountPhone` and `source`; support tickets fall back to the phone for the display name; the site's onboarding and profile show the sign-in phone instead of the email. The contact mobile is still typed on the application, as before.

## One account on both clients

Profile -> Security (site) and Profile -> Sign-in and security (app):

- **Link your phone number**: send an SMS code, then `POST /api/vendor/link-phone { phone, code }`. The server checks and burns the code with the same attempt limits, then `updateUser(uid, { phoneNumber })`. If another Firebase user already has that number the answer is `PHONE_IN_USE` (409): nothing is merged silently; the vendor signs in with that number or asks support to merge. On the site with Firebase phone auth (reCAPTCHA mode) the same screen uses `linkWithPhoneNumber`.
- **Add an email sign-in** (a phone-only vendor): `linkWithCredential(EmailAuthProvider)` on the current user, then a verification email. Same uid, so the same store.
- After linking, the client refreshes its ID token (`getIdToken(true)`) so `/me` shows the new number.
- Known limit: if the same person already signed in by phone on one client and registered by email on the other as two different Firebase users, the two are separate vendors until support merges them. New users avoid this by linking from the first account.

## Client label

The app sends `X-Glowvai-Client: vendor-app` on every call (`CLIENT_HEADERS` in `mobile/src/config/env.ts`). `lib/vendor/clientSource.ts` maps it to `vendor_app` (anything else is `vendor_web`). It is a label, not a credential. It is stored as `source` on the vendor application when it is first submitted, and logged per call when `VENDOR_LOG_CLIENT=1`. CORS allows the header.

## Endpoints the app uses (the shop is the source of truth)

Base URL `EXPO_PUBLIC_VENDOR_API_URL` (`https://glowvai.in`), Firebase ID token as `Authorization: Bearer`, refreshed once on a 401.

| Area | Calls |
|---|---|
| Sign-in | `POST /api/auth/otp/request`, `POST /api/auth/otp/verify` (then `signInWithCustomToken`), or Firebase email + password |
| Account and review state | `GET /api/vendor/me` (NO_APPLICATION, SUBMITTED, UNDER_REVIEW, DOCUMENTS_REQUESTED, REJECTED, APPROVED_ACTIVE, APPROVED_PAUSED, SUSPENDED), `POST /api/vendor/application`, `GET/POST /api/vendor/documents`, `GET/POST /api/vendor/profile`, `POST /api/vendor/link-phone` |
| Orders | `GET /api/vendor/orders` (polled every 5 s while the app is open and the store is online, 15 s while offline), `/api/vendor/orders/{id}/...` actions |
| Catalogue and stock | `/api/vendor/inventory`, `/api/vendor/product-requests` |
| Money | `/api/vendor/payouts`, `/api/vendor/analytics`, `/api/vendor/returns` |
| Support and push | `/api/vendor/support`, `POST /api/vendor/push-token` (`EXPO` or `FCM`) |

The app has no demo data, no Earnings test toolbar and no "glowvai customer app" pill in this code (those were in the old installed build); the unavailable-yet screens (stores, team, promotions, procurement, reviews, returns hub, recommended SKUs) show an honest "not available yet" card.

## Push

`lib/vendor/notify.ts` already sends vendor offers to `vendors/{uid}/pushTokens` for both `EXPO` and `FCM` tokens, so no server change was needed. The app registers an Expo token when the build has an EAS project id, otherwise the phone's own FCM token (`FCM`). Native FCM only works in a build that has `google-services.json` for `com.glowvai.vendor` (see owner steps). The 5 s poll is the guaranteed path.

## Owner-only steps

1. **SMS on the server**: the vendor phone sign-in uses the same SMS route as customers. It needs `OTP_HMAC_SECRET`, the httpSMS settings and (for the site) `NEXT_PUBLIC_OTP_PROVIDER=httpsms` on the shop host. Without them the route answers `OTP_NOT_CONFIGURED` and the app/site show "Phone sign-in is not switched on yet"; email sign-in keeps working. (If you would rather use Firebase's own SMS, the site works with reCAPTCHA once Phone sign-in is enabled and billing allows it; the app cannot, because it has no native Firebase module.)
2. **Firebase Authentication**: Authentication -> Sign-in method: nothing new for the custom-token SMS flow. Phone provider only for the site's Firebase-SMS mode.
3. **Push on the phone (optional, needs a rebuild)**: Firebase console -> Project settings -> Your apps -> Add app -> Android, package `com.glowvai.vendor`, add the release SHA fingerprints, download `google-services.json` into `mobile/android/app/` and rebuild. Today only `com.glowvai.app` (the customer app) is registered in the project.
   - Release key `glowvai-release.jks`, alias `glowvai`:
     - SHA-1 `93:B9:06:8B:46:AC:DA:E5:DB:58:5D:34:90:5F:2E:FC:96:CC:CE:D2`
     - SHA-256 `8D:94:31:D1:EF:63:65:04:64:EB:00:6F:C5:23:F0:04:70:68:BA:E1:65:AE:F2:50:35:BC:C4:7A:47:3D:48:CE`
   - These fingerprints are not needed for sign-in (no native Firebase Auth here); they are for Android Firebase services such as FCM.
4. **Existing vendors** who registered by email on the site: sign in once, then Security -> Link your phone number, so the app opens the same store.
5. Admin approval emails (admin panel) read `application.email`; a phone-only vendor has none, so the admin sends nothing by email and should call the contact mobile.

## Not verified here

Real SMS delivery, a device test of the app (no APK was built), Firebase phone auth with reCAPTCHA on the site, and the live token claims of a custom-token user (`phone_number` is expected on the ID token because the user record has a phone; the `otpPhone` claim is the fallback and is covered by tests).
