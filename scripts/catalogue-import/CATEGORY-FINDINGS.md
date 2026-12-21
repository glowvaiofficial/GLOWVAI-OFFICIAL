# Category findings: fitting the imported catalogue to the shop's category tree (22 Dec 2026)

Read-only study. Nothing was written to Firestore, nothing merged or deployed. Code read: shop `wt-deploy-shop` (e50b0e0), admin `wt-import-admin` + `GLOW VAI ADMIN PANEL`, customer app `GLOW VAI USER` branch `main` (a672ec1, app.json 2.0.0). **Not verified:** that `main` is the same code as Play build 306, and nothing was run on a phone or the live site.

## 1. How the three fields are used

| Field | Who reads it | What it drives |
|---|---|---|
| `category` | website, customer app, offers, admin discount rules, vendor insights | the exact string is compared with `===` |
| `subcategory` | admin (publish check, edit row), vendor product request | **nothing customer-facing today**: `toShopProduct` in both the website and the app drops it |
| `storeCategory` | nothing found | no code in the shop, website or app reads it from a product. The old ids (skincare, makeup, wellness) only exist on vendor product *requests* and vendor store applications (`STORE_CATEGORY_OF`, `STORE_CATEGORY_IDS`) |

### (a) Website (glowvai.in)
- `/shop` is a single-page app. Products come straight from Firestore in the browser: `products where status == PUBLISHED`, all of them, no limit, cached in localStorage for an hour (`core/services/productFeed.ts`). `category` is copied as it is.
- The category list is **hard-coded** to the five ids: `HOME_CATEGORY_TILES` (homeModel.ts), `CATEGORY_ITEMS` (ShopBrowseScreen), `CATEGORY_LABELS` (ShopCategoryScreen), `REAL_CATEGORIES` (ShopSearchFiltersScreen). `/api/shop/config` returns the tree (`categories`), but no website code reads it.
- A product in category `Makeup`: it IS in the catalogue (search, brand filter, "all products", home rails that do not filter by category, product page). It is in NO category tile, NO category page, and not in the category filter. `/shop` category route with `Makeup` shows "Pick a category". The product page shows the raw id "Makeup" as its category label. No crash: lookups use `?? product.category` and `HOW_TO_USE[...] ?? []`.
- Home rows of source "category" compare `p.category === row.value`.

### (b) Customer app (native)
- Same query (`getDocsFromServer ... PUBLISHED`), `category: str(d.category)`, no subcategory, products with no name or price <= 0 are dropped.
- Categories screen and category page use `CATEGORY_DEFS` = the same five. Admin "categories" layout tiles can add tiles (`/api/shop/layout`), but a tile can only open a category the app knows (`categoryIdFor` aliases); an unknown one opens "Pick a category".
- Home: tiles/rails use the five unless the admin set rows; "new"/"bestsellers"/"price" rows are category-blind, so Makeup products would appear there.
- Routine/report (`routineModel.ts`) only picks Cleansers/Serums/Moisturizers/Suncare by keyword, so remapped skincare imports become routine candidates; Makeup never does.

### Old builds (Play 306) and a new tree id such as `Makeup`
- **They do not crash** (every lookup has a fallback, in both code bases as read).
- **They hide the product from every category surface** (tiles, category page, category filter, tile counts).
- **They show it** in search, brand filter, product page, and the category-blind home rails and "all products" lists.
- So a customer on an old build can find Makeup only by search/brand/home rails. Skincare products remapped onto the five existing ids show everywhere, in old and new builds.
- Fix for browsing: a release that builds category UI from `/api/shop/config` (tree) instead of the five constants. Not done here (outside this task).

### (c) Vendor wizard
- Categories come from the static lists in `lib/catalog/options.ts` (ids skincare, cosmetics, haircare, body-care, fragrances, personal-care). `mergeAdminTree` only ADDS subcategories to a static category when a tree node's id or label slug matches it.
- With the proposed tree: `Haircare`, `Body Care`, `Fragrances`, `Personal Care` match, so their "Other ..." subcategory appears in the wizard under those four. `Makeup` does NOT match `cosmetics` (slug `makeup` vs `cosmetics`), so it is ignored and the wizard keeps its own cosmetics subcategories. Harmless, but a known mismatch.
- A vendor product request carries the old `StoreCategory` id plus a free subcategory name. How an approved request becomes a product with a tree `category` was **not checked**.

### (d) Availability and matching
- `lib/catalog/availability.ts` and vendor dispatch (`offerBlock`) never look at category. Matching is by product id, pincode and stock. Duplicate detection (`matchKey`) is brand + name + size, no category.
- Category IS used by: offers (`orderCore` offer lines compare `category` exactly), the admin category discount rules (PR #149), and vendor offer insights. A discount rule for `Moisturizers` will now also hit remapped skincare imports; Makeup etc. need their own rules.

## 2. Things that will bite (found while reading)
1. **Publishing is blocked for products without a subcategory.** Admin `planPublish` returns NO_SUBCATEGORY. After remapping, 156 serums have none (no matching active in the name), 30 skincare docs are unmapped, and Haircare/Body Care/Fragrances/Personal Care/plain makeup only have one because each new node gets an `other` subcategory (added for exactly this reason). Existing nodes were kept untouched as asked, so Serums has no catch-all: owner decision (append an "Other serums" sub, or pick per product in the admin edit row).
2. **Catalogue size.** Both clients download every PUBLISHED product on each cold load. Publishing ~6,000 products means ~6,000 Firestore reads per device per hour of cache and an ~8 MB payload (size of the staging file; pictures are URLs). The web cache (localStorage, ~5 MB) will probably refuse to store it, so it would re-read on each visit. Paging or a server feed is needed before a bulk publish. Estimate only, not measured.
3. The tree doc is absent today, so the shop already uses `DEFAULT_CATEGORIES`. Seeding creates the document with the five nodes verbatim, then appends. The admin screen's later saves keep the new nodes.
4. Admin "Imported catalogue" copies `categoryName`/`subcategoryName` from the tree when it edits a row, so remap does the same.

## 3. What this PR adds (nothing applied)
- `mapping/category-tree-additions.json`: Makeup (14 official cosmetics subs, all with >= 5 staged products, + `other`), Hair Care, Body Care, Fragrances, Personal Care (each `other`). 10 nodes in total, limits 30/30 respected.
- `mapping/category-remap.json`: explicit official -> tree table, plus name refinements (serum actives, sunscreen type, gel/night moisturizer) used only when exactly one pattern matches.
- `seed-category-tree.mjs`: dry run default; `--apply --project` backs up to `admin_config_backups/categories-<timestamp>` then writes in a transaction; `--rollback <id>`. Refuses if anything existing would be removed/renamed or cleanCategories would drop anything.
- `remap-categories.mjs`: dry run default (`--file` offline or `--batch --project` read-only); `--apply --project --batch` writes only STAGED docs of the batch, re-checked inside the transaction, and refuses until the live tree has the target nodes. Originals kept in `importMeta.officialCategory/officialSubcategory`; idempotent.
- Run order when approved: seed, remap, then publish from the admin screen. Rollback: remap has no rollback needed (the originals are in importMeta); seed rolls back from its backup.

## 4. Dry run on out/catalogue-staging.jsonl (5,996 products)
Per node: Makeup 2843, Haircare 722, Moisturizers 462, BodyCare 423, Cleansers 379, Treatments 348, Suncare 326, Serums 280, PersonalCare 106, Fragrances 77. Unmapped (left unchanged, all skincare with no subcategory): 30, listed in `out/remap-unmapped.csv` (git-ignored). Chosen from the product name: 247. Still no subcategory: 156 (all Serums).
