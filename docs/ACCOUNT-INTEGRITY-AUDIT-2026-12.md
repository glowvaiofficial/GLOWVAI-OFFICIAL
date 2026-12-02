# Account integrity audit, December 2026

Scope: how a GlowVai customer account is created, changed and read, across the web shop, the native app and the admin Customers screen. All three use Firebase project `glowvai-38bde`. Branch `audit-account-integrity`.

Method: read the code in the three repos, ran the admin adapter on fixtures of both writers' shapes, and read live `users` documents (read-only, field names and types only; no phone number was printed).

## Short answer

- There is **one writer** of the customer document. The native app does not write Firestore directly. It calls the same `/api/shop/*` routes as the web (`GLOW VAI USER/src/features/onboarding/accountService.ts:42`, `src/services/shopApi.ts:274-279,1014`). So the web and the app cannot produce different document shapes. The mismatches are between routes inside the shop, and between those routes and readers.
- Phone sign-in gives one uid per phone (Firebase enforces it; the httpSMS route also reuses it: `app/api/auth/otp/verify/route.ts:51-54`). Two uids for one phone cannot arise from sign-in itself.
- Before this audit, the server did not enforce the account gate at all. Any anonymous session could place orders by calling the API directly. Fixed (see below).
- The create route would not complete a document that existed half-made. Fixed.

## A. Shapes written to `users/{uid}`

Live data now: 2 documents, both from the web create route, both E.164, both `source: web_shop`, `createdAt` as number (ms), no phone on more than one uid.

| Writer | File | Fields it writes | Notes |
|---|---|---|---|
| Create (web and app) | `app/api/shop/account/create/route.ts:40-47`, `lib/shop/account/rules.ts` `accountRecord` | `uid, phone (+91…), phoneVerified:true, source:"web_shop", createdAt, lastActiveAt (ms), role, onboardingCompleted:false, consents{marketing,analytics}, consentTimestamp` | Transaction, create-or-keep. The app also gets `source:"web_shop"`: the route has no way to tell the caller. |
| Profile save | `app/api/shop/profile/route.ts` (set, merge) | `uid, name, phone, email, address, consents{marketing,analytics,marketingAt,analyticsAt}, consentTimestamp, onboardingCompleted:true, source:"web_shop", role, lastActiveAt, updatedAt` (+ `createdAt, language` if new) | Transaction. Sets `onboardingCompleted:true` on any save. |
| Language | `app/api/shop/profile/language/route.ts:23` | `uid, language, updatedAt` (set, merge) | Creates a document if none exists. |
| Privacy consent | `app/api/shop/privacy/consent/route.ts` | `consents{marketing,analytics,marketingUpdatedAt,analyticsUpdatedAt}, notificationPrefs, updatedAt` | Different date names from the profile route. |
| Notification prefs, order, address | `lib/shop/notifyStore.ts:111`, `lib/shop/orderCore.ts:285`, `lib/shop/addressRepo.ts:57` | `notificationPrefs`, `lastActiveAt, lastOrderAt`, `address` | Merge writes. The first two create a bare document if none exists. |
| Subcollections | `wishlistRepo.ts`, `addressRepo.ts`, `activity.ts`, `notifyStore.ts` | under `users/{uid}/…`, keyed by uid | Depend only on the uid. |

Field names: the shop writes `name`, `phone`. The admin adapter also accepts `displayName`, `phoneNumber` (older app builds). No current writer uses those two.

Time types: every writer uses epoch milliseconds (number). The admin `toIso` accepts number, Timestamp, Date and ISO text, so reads are safe.

### Mismatches found

| # | Mismatch | Evidence | Status |
|---|---|---|---|
| A1 | Profile GET returned the stored `+91XXXXXXXXXX`, while the web edit form and the app show and send 10 digits. The web showed `+91 +91…` and the app's check `nationalMobile` rejects the stored form. | `profile/route.ts` GET, `EditProfileScreen.tsx:130`, app `profileRules.ts:31` | Fixed: GET returns the 10-digit number. |
| A2 | Profile save of an unverified number stored 10 digits; sign-in stores E.164. Two forms in one field. | `profile/route.ts` `phoneToStore` | Fixed: stored as E.164 when valid. |
| A3 | Consent dates under two names: profile `marketingAt`, privacy centre `marketingUpdatedAt`. Each side read only its own, so a change on one screen showed no date on the other. | `profile/route.ts`, `privacy/rules.ts:76` | Fixed: both read the newer of the two, both written. |
| A4 | Privacy consent changes did not move `consentTimestamp`, which the admin shows as "consent updated". | `privacy/consent/route.ts`, admin `adaptShopUser` | Fixed. |
| A5 | Create route returned "existing" for any document, even one made by the language or order route, so phone, `phoneVerified`, `source`, `createdAt` were never filled in. Admin shows such a customer with no phone, not verified, no source. | `rules.ts` old `planAccountWrite`; admin fixture `ghostLanguageOnly` | Fixed: backfill of missing fields, an unverified number is replaced by the verified token number, a verified bare 10-digit number is rewritten to E.164. |
| A6 | `onboardingCompleted:true` is set by any profile save (a name and address at checkout). The admin reads it as "has skin profile". | `profile/route.ts`, admin `sourceAdapters.ts:425` | Open (admin repo, small). The web skin quiz and profile answers stay on the device (`SkinSurveyScreen.tsx:33`, `ProfileSetupScreen.tsx:34`), so the server cannot know about a skin profile. |
| A7 | Source is `web_shop` for app-created accounts too, so the admin "Source: App" label is only reachable for old documents. | `rules.ts` | Open (small): the app would send `X-GlowVai-Client: app` or a body field; the route would accept only the two known values. |

## B. Duplicate and corruption risks, ranked

1. **Guests could order by calling the API.** No server route checked `sign_in_provider`. `customerFrom` accepted anonymous tokens (`lib/shop/server.ts:52-62`) and only `devices/route.ts:30` read the flag. Fixed for orders, address writes, profile save and wallet top-up (`requirePhoneAccount`). Other routes (reviews, returns, support, subscriptions, wishlist, referral) still accept an anonymous session. See recommendations.
2. **Half-made documents** (A5). Fixed.
3. **Orphaned data when an anonymous session becomes a phone account.** Both clients call `signInWithPhoneNumber`, which signs in as the phone's uid and drops the anonymous one. There is no `linkWithCredential` anywhere (grep over shop and app). What happens to data under the old uid:
   - Cart: device storage, unaffected.
   - Wishlist: device list is merged into the account (`wishlistSync.ts`), nothing lost.
   - Orders, addresses, profile saved while anonymous: stay under the old uid and are not visible after sign-in. With the gate ON a guest cannot reach these, and now cannot create them by API either. Orders made by anonymous sessions before the gate was switched on remain orphaned. No merge or migration path exists. Size: medium (server route that takes the anonymous token and the phone token, moves `orders.userId`, addresses and wishlist in batches, with a one-time marker).
   - Ghost documents under the old anonymous uid (language, order, notification writes) appear in the admin as nameless customers (see E).
4. **Same phone on two uids.** Not possible through sign-in. Possible only for old documents where the typed phone (unverified) was saved on an anonymous uid, then the person signed in with the same number. Live data today: 0 such pairs. A check by phone across uids is recommended before the customer count is trusted once real sign-ups arrive.
5. **Change-phone.** There is no service: `ChangePhoneNumberScreen.tsx` sends people to support. A verified number cannot be changed by profile save (`phoneChangeAllowed`). Safe.
6. **Race on first create.** Create runs in a transaction (`create/route.ts:44-52`), so two concurrent calls make one document. Idempotent: a second call only moves `lastActiveAt`. Rate limited 10 per IP and 5 per uid per hour.
7. **OTP succeeds, create fails.** Web `OtpScreen.tsx:34-46` and the app keep the uid and retry only the create step. `AppContext.tsx:185` also calls `ensureAccountRecord` on every sign-in until the per-device marker is set, so a reload recovers. The profile route then no longer depends on the create having run.

## C. Gate integrity

Client rules (`glowvai-app/features/auth/accountGate.ts`, tests in `__tests__/account-setup/account-gate.test.ts`): a guest may browse, open the cart, add to cart, set a delivery area, preview coupons, open the scan intro, toggle the wishlist. A guest is asked to sign in for: saving a named address, starting a scan, uploading a scan photo, checkout, placing an order, payment, orders, account. Unknown actions and unknown screens are refused (default deny).

Server side after this PR (`lib/shop/server.ts requirePhoneAccount`, same switch `NEXT_PUBLIC_REQUIRE_PHONE_SIGN_IN`, on unless `false`): 403 `PHONE_REQUIRED` for an anonymous token on `POST /api/shop/orders`, `POST/PATCH/DELETE /api/shop/addresses`, `POST /api/shop/profile`, `POST /api/shop/wallet/topup`. A phone token and an httpSMS token (claim `otpVia`) pass.

Not yet gated (recommend, small each): `payments/razorpay/verify` (deliberately left so a started payment can finish), `referral/apply`, `gift-cards/redeem`, `returns`, `subscriptions`, `reviews`, `support`, `coins/redeem-preview`. Their data is per uid, so a guest cannot touch another customer's data; the risk is guest records and abuse of rewards.

Compatibility note: an older app build that still lets an anonymous session place orders will now get 403 on those routes. The current app has its own account gate (`src/features/onboarding/accountGate.ts`). Set `NEXT_PUBLIC_REQUIRE_PHONE_SIGN_IN=false` to switch the server check off with the screens.

## D. Onboarding after OTP

Web: sign-in (phone) then the OTP screen, which creates the record and goes to where the visitor was heading or the shop (`OtpScreen.tsx:34-46`). The profile setup and skin quiz screens exist but are optional and not forced; their answers stay on the device. A returning user is not forced through them. Progress is not kept across a reload on the OTP screen (the number is held in memory by design; the code screen asks for the number again). The app: after OTP a returning customer who finished setup skips the profile steps (`OtpScreen.tsx` `goNext`, `readSetupFinished`); a new one continues through profile, survey, permissions, success, with the step guard. The only server-held completion flag is `onboardingCompleted`, set by a profile save, so "finished setup" is per device for both clients (recommendation: store it with the profile).

## E. Admin Customers screen

Adapter run on fixtures (`adaptShopUser`, `customerSourceLabel`):

| Fixture | Name | Phone | Source | Verified | Joined | Skin flag |
|---|---|---|---|---|---|---|
| Web create | "" ("No name yet") | +91… (masked by the screen) | Web | yes | correct | no |
| Web after profile save | Asha | +91… | Web | yes | correct | yes (see A6) |
| Old app, `displayName`/`phoneNumber`, Timestamp | Ravi | 9876543210 (bare) | App | no | correct | no |
| Document made only by the language route | "" | "" | "" | no | "" | no |
| Document made only by an order/activity merge | "" | "" | "" | no | from `lastActiveAt` | no |

Both writers' shapes display correctly. The two ghost rows show as a blank customer. After this PR a phone sign-in completes a ghost that has the same uid. Ghosts under an abandoned anonymous uid still show; recommendation: the admin list hides documents with no phone, name or order (small, admin repo). The bare 10-digit phone is shown correctly because the mask uses the last four digits.

## Fixes made (tests in `__tests__/account-setup/account-create.test.ts`)

1. `planAccountWrite` completes a half-made document, normalises phone to E.164, never replaces a verified different number.
2. `requirePhoneAccount` on orders, addresses writes, profile save, wallet top-up; `customerFrom` now returns `phoneAccount`.
3. Profile GET returns the 10-digit phone; profile save stores E.164.
4. Consent dates read and written under both names; privacy consent moves `consentTimestamp`.

## Open items and sizes

| Item | Size |
|---|---|
| Merge anonymous-uid data into the phone account at sign-in (or link the phone to the anonymous user so the uid stays) | medium |
| Gate the remaining routes listed in C | small |
| Admin: skin-profile flag should not come from `onboardingCompleted` | small |
| Source `customer_app` for app-created accounts | small |
| Language and order routes should not create a bare document for an anonymous uid; admin hides bare documents | small |
| Store profile-setup and survey answers on the account, so a new device does not repeat them | medium |
| Check for one phone on two uids (query by phone) before launch counts | small |

## Not verified

- No end-to-end run against a live Firebase phone sign-in: real SMS is not available here.
- The behaviour of `signInWithPhoneNumber` replacing an anonymous user is taken from the Firebase SDK's documented behaviour and the absence of any link call in the code, not from a live run.
- The httpSMS client state (`providerData` of a custom-token user) was not confirmed; it is off by default (`NEXT_PUBLIC_OTP_PROVIDER=firebase`).
- Live data is 2 documents, so shape statistics are not representative; the admin and app repos were read only, nothing was committed there.
- Pre-existing failures in `npm run test:all` (home layout, gutter token, BACKEND-RULES route list) are identical with and without this change.
