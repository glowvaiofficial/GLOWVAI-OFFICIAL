# GlowVai shop design v8 (agent guide)

Goal: the shop at /shop looks like a real quick-commerce app (Zepto, Blinkit, Flipkart, Nykaa) in GlowVai blue. LOOKS ONLY.

## Hard rules
- Do not change logic: no hooks, state, handlers, props, routes, data fetching, or text content. Only JSX markup/classes and CSS.
- Do not delete or rename existing class names that tests or other screens use. Add classes; override in CSS.
- All new CSS goes in `glowvai-app/features/shop/styles/v8-<group>.css`, imported in `App.tsx` AFTER v8-foundation.css. Scope every rule under `.glowvai-root`.
- One brand blue (#0057FB). No purple/pink/green washes, no gradients on page backgrounds, no emoji.
- Page background #F6F8FC, cards white with a 1px hairline and the soft shadow, radius 12 to 16.
- One primary button per screen. Min tap target 44px. Text min 12px, body 14 to 16.
- Every screen needs a loading skeleton, an empty state and an error state that look designed.
- Phone (390 wide) first, then desktop (1360). No horizontal scroll at 360.

## Tokens and primitives
Defined in `features/shop/styles/v8-foundation.css`: `--v8-*` colours, radii, spacing, shadows; classes `gv8-card`, `gv8-btn` (is-primary/secondary/ghost/danger/block/sm), `gv8-chip` (is-on), `gv8-badge`, `gv8-header`, `gv8-iconbtn`, `gv8-section`, `gv8-rail`, `gv8-row`, `gv8-price`, `gv8-qty`, `gv8-field`, `gv8-skeleton`, `gv8-empty`, `gv8-stickybar`.

## Verify before finishing
1. `npx tsc --noEmit` and `npm test` pass.
2. Dev server with `.env.local` Firebase public values; open `/shop?screen=<name>` (dev only) and screenshot at 390x844 and 1360x900.
3. Check every screen in your group, including empty and error states.
