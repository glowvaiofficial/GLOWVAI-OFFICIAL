# Vendor website QA pass, 4 Dec 2026

Scope: the 26 vendor website screens (`app/vendor`), plus the shared shell, the "Not available yet" cards and the 404 and error pages. The vendor app is audited separately.

Screenshots (before and after, 390x844 and 1360x900, normal state; 390 for empty, loading, error and offline): `d:\Client Projects\GlowVai\design-reference\vendor-site-qa\` (`before\` and `after\`).
Click-through captures are named `click-*` in `after\`.

## How it was checked

- Production build (`next build --webpack`), `next start -p 3412`, headless Edge, with a harness that seeds a fake Firebase session and answers `/api/vendor/*` with canned JSON in five modes: normal, empty, loading (delayed), error (HTTP 500), offline (network failure). Store states for /vendor/status and /vendor/onboarding: submitted, under review, documents requested, rejected, approved, suspended, no application. `/vendor/verify-email` was captured with an unverified account.
- Every screenshot was looked at. The harness also measured: horizontal scroll, touch targets under 44 px, inputs without a label, `<title>`, console errors, dead `<a>`.
- Buttons: a source scan (below) plus real clicks in the harness with the requests they sent.

## Buttons and links

`__tests__/vendor-web/buttons.test.ts` (runs in `npm run test:vendor-web`) fails the build when:
- a static `href`, `router.push` or `router.replace` target (in `app/vendor`, `components/vendor-web`, `lib/vendor-web`) is not a page on disk (route table vs files);
- a link is `#` or empty;
- a handler is empty, `undefined`, a `noop`, a `console.*` call, or the file has TODO/FIXME;
- a `<button>` or `<Button>` has no `onClick`, is not a submit button and passes no props through;
- a `<form>` has no submit handler;
- `onClick={name}` names something that is not declared in the file.

Clicked in the harness, with the request seen: Accept order (POST accept), Out of stock + Decline order (POST decline with reason), four item ticks + Mark packed (POST packed with all four product ids), Add to my store (PUT inventory), Save changes (PUT inventory; a bad expiry is refused and shown under the Expiry field), Edit/Count toggle, order tabs (Returns tab loads GET returns, Packed tab loads the pickup code), earnings Daily/Weekly, Settlements link, analytics 7/30 days (GET with `days`), notifications bell, the store open/close switch (opens the closing-reason panel), store location and editors, sign out (goes to sign-in), the Later card back link.
Not clicked to completion in the harness: Confirm handover (needs a code typed into the ready-for-pickup panel, which the order page reaches only from a packed order), product request submit (the harness category was not a valid option, so the form correctly refused it and showed the field error), real OTP / password / email actions (need real Firebase).

## Per screen

| # | Screen | States checked | Buttons checked | Fixes made | Remaining |
|---|---|---|---|---|---|
| 1 | /vendor/sign-in | normal 390/1360 | source scan | Tab title | Real OTP needs live Firebase |
| 2 | /vendor/create-account | normal | source scan | Tab title | none seen |
| 3 | /vendor/verify-email | normal (unverified account) | source scan | Tab title | none seen |
| 4 | /vendor/forgot-password | normal | source scan | Tab title | none seen |
| 5 | /vendor/onboarding | normal (no application) | source scan | Header line says "Setting up" instead of "Offline"; tab title | Store tabs stay visible before approval (left as in the app) |
| 6 | /vendor/status | submitted, review, docs requested, rejected, approved, suspended | Refresh, Upload/Replace (scan) | Header line shows the application state; upload dates as "28 Nov 2026"; upload toast | none seen |
| 7 | /vendor/home | normal, empty, loading, error, offline | open/close switch, Adjust stock, links | Date "4 Dec 2026"; open/close toast; offline chip | The floating "Adjust stock" button can sit over the last line of a card at 390 px (by design) |
| 8 | /vendor/orders | all tabs, empty, loading (row skeleton), error (full-page), offline | tabs, search, rows | Tab row 44 px, arrow-key and Home/End keyboard navigation, tabIndex roving, shorter search placeholder, 16 px cards, memoised rows, Returns panel loaded on demand | Six tabs scroll sideways on a phone (Completed is the last one fully visible) |
| 9 | /vendor/orders/[orderId] | offer, accepted, loading, error | Accept, Decline (reason + button) | Shared back link (was 22 px high), accepted/declined toasts, money without ".00" | none seen |
| 10 | /vendor/orders/[orderId]/pack | normal | ticks, Mark packed | Shared back link, times as "5:39 pm", packed toast | none seen |
| 11 | /vendor/orders/ready | normal, empty | Mark ready (opens pack page); Copy by source scan | Copy toast; failure toast when the clipboard is blocked | Handover confirm not clicked end to end (see above) |
| 12 | /vendor/notifications | normal, empty | rows | Dates "4 Dec 2026, 5:49 pm" | none seen |
| 13 | /vendor/inventory | normal, empty, loading, error, offline | Edit/Count, Add, Request, Save | Batch and expiry folded into one row (cards were four fields long); expiry error now shows under Expiry (it was shown under Stock); Edit/Count as a segmented control; last list shown at once and kept on a failed refresh; dates; save toast | none seen |
| 14 | /vendor/inventory/add | normal, empty | Add to my store | Toast, dates | none seen |
| 15 | /vendor/product-requests | normal, empty, loading, error, offline | form, Send request | Page header and back link, MRP "₹1,299", dates, last list kept offline, full-page error only when empty | none seen |
| 16 | /vendor/earnings | normal, empty, loading, error, offline | Daily/Weekly, links | SWR cache, hero skeleton, Analytics link added, one error instead of two, "4 Dec 2026" ledger dates, 44 px segmented control | none seen |
| 17 | /vendor/payouts | normal, empty, loading, error, offline | links | Stat tiles, tabular numerals, Indian digit grouping, header, table scopes, last figures kept | none seen |
| 18 | /vendor/earnings/tax-documents | normal | Contact support | Tab title; consistent heading | Honest "will appear here" card, no data exists to show |
| 19 | /vendor/analytics | normal, empty, loading, error, offline | 7/30 days | Header, back link, tabular numerals, dates, SWR | none seen |
| 20 | /vendor/profile | normal | Edit, Cancel, Use my location, links | Editor rows now share the 16 px row padding; location button as a secondary button | The location button needs a real device to test |
| 21 | /vendor/profile/bank | normal | source scan | Heading size, tab title | none seen |
| 22 | /vendor/profile/compliance | normal | Upload/Replace | Date format, toast | The 4 hidden file inputs are 1x1 by design |
| 23 | /vendor/security | normal | sign out | Heading "Sign-in and security" matches the row | Password and link-phone need real Firebase |
| 24 | /vendor/support | normal, empty, loading, error | tickets, Send ticket | Heading "Help and support" matches the row | none seen |
| 25 | /vendor/later/[slug] (Reviews, Recommended, Procurement, Promotions, Multi-store, Team) | all slugs | back link, action link | One layout: back link, header, "Not available yet" chip, card, 10 px outlined action | none seen |
| 26 | Shell, 404, error | 404 (`/vendor/anything`), error boundary | tabs, bell, sign out | Connection chip under the top bar, toast stack, per-screen tab titles, vendor 404 and error pages, `/vendor/[...rest]` sends unknown addresses to the vendor 404 | none seen |

## Network resilience (one client)

`lib/vendor-web/api.ts` (`vendorFetch`) stays the single client. New:
- 12 s timeout; GETs and calls marked `idempotent` (the heartbeat) are tried 3 times in all with exponential backoff and jitter (about 0.5 s, 1 s, 2 s); writes are never re-sent (except the existing expired-token replay).
- 429 waits for Retry-After (capped at 15 s); other GETs wait it out too.
- Last good list answers are kept in memory (`peekCached`) and used as the first paint by `useSwr` (earnings, settlements, analytics, product requests) and by inventory. Orders are held by the orders provider across screens.
- `lib/vendor-web/connection.ts`: "Slow connection..." after 4 s, "Offline - reconnecting..." after failed retries or the browser's offline event, "Busy - retrying shortly..." on 429; shown as a small chip under the top bar. The red/grey full-width connection banner is gone.
- Full-page error (`ErrorState`: plain message, Try again, Contact support) only when there is nothing cached; otherwise a small Notice above the kept data.
- Polling already paused while the tab is hidden; the poll no longer re-renders screens when nothing changed (same book object, memoised rows, minute-rounded clock).
- Toasts: one stack (`lib/vendor-web/toast.ts` + `ToastHost`), aria-live, 5 s, at most 3. Every order action, inventory save, product request, document upload, store open/close and copy shows a success or failure toast; the older local `<Toast>` calls go through the same stack.

## Formatting

`lib/vendor-web/ops/time.ts`: `formatMoney` (₹ with Indian grouping, no ".00" on whole rupees), `formatDate` ("4 Dec 2026"), `formatClock` ("2:49 pm"), `formatDateTime`, `relativeTime` ("5 min ago"), `countLabel`. The rupee sign is used, as the existing screens did.

## Tests

`npm run test:vendor-web` 148 tests pass (new: buttons, network, format). `npm run test:vendor` 71 pass. `npm test` 192 pass. `npx tsc --noEmit` clean. `next build --webpack` passes.

## Performance (gzip, entry plus client chunks per vendor page, from the build output)

| | before | after |
|---|---|---|
| Heaviest page (/vendor/profile/compliance) | 149 KB | 156 KB |
| /vendor/inventory | 140 KB | 146 KB |
| /vendor/home, /vendor/orders | 137 KB | 143 KB |
| Average of vendor pages | 138 KB | 142 KB |

The pages grew by about 5 to 6 KB gzip: the new shared pieces (toast host, connection chip, resilience code, error state) are in every page. The returns panel is split out on demand. No dynamic import was applied to the profile editors or document card (small, and always used on their pages). CPU-side: the orders poll no longer re-renders anything when nothing changed.

## Not done, and why

- CSS validation with lightningcss: the package is not installed in node_modules, so it was skipped. The only CSS change is `.gp-seg button { min-height: 44px }` in `components/portal-app/portal.css`.
- Real-network behaviour (own wifi dropping) is covered by unit tests of the retry rules and by the harness's failed-request mode, not by a live flaky connection.
- Screens that need real Firebase (OTP sign-in, password change, link phone, email resend) were checked for layout and wiring only.
- Data is real-shaped canned JSON from the API types; no live data was read and nothing was written to Firestore.
