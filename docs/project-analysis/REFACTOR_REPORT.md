# Refactor Report – Clean Architecture, Mock JSON & Multi-Select Fabric Filter

> **Update:** the fabric data was later split further (fabrics / variants / images) and the Article Details screen was built. See [FABRIC_DETAILS_REPORT.md](FABRIC_DETAILS_REPORT.md) for the current JSON layout and services.

> Date: 2026-12-03 · Base commit: `52e695f` ("clean") · Changes are uncommitted in the working tree.

## A. Project Analysis

### Architecture before this change
- **Framework:** Ionic 9 + Angular 22. Standalone pages are lazy-loaded from `app.routes.ts`, using signals, `inject()` and `@if`/`@for`.
- **Pages:**
  - Login (`/login`)
  - OTP (`/otp`)
  - Home (`/home`)
  - Articles (`/articles/:id`)
  - Fabrics list (`/fabrics`)
  - Tailors list (`/tailors`)
  - There was no Article Details page.
- **Services:**
  - `core/services/` has one service per feature, each reading a mock JSON file via `HttpClient` with `catchError` + `shareReplay`.
  - Models live in `core/models/`.

### Problems found

| # | Problem | Where |
|---|---|---|
| 1 | Article data stored up to 4 times: `articles.json` embedded a full copy of every fabric category inside each article (`materials`), plus a `fabricIds` list. `fabric/fabric.json` held the categories again. `article-fabric-mapping.json` repeated `fabricIds` and was never read. `home-data.json` had a second article list. | mock JSON |
| 2 | Every record had duplicate fields: `id`/`articleId`, `imagePath`/`imageUrl`/`fabricCategoryImagePath`, `name`/`fabricName`, `price`/`pricePerMeter`, `fabricId`/`fabricCategory`/`material`, `categoryName`. The UI chose between them with fallback chains (`a \|\| b \|\| c`). | JSON, models, templates |
| 3 | Mock data hardcoded a second time in TypeScript as "fallback" data (about 250 lines in `ArticleService`, plus more in `HomeService` and `FabricService`). | services |
| 4 | The same load → log error → cache pattern was copied into every service. | services |
| 5 | The Articles page allowed only **one** category at a time. It built its category list through a 3-way fallback (`fabricCategory` → `materials` → service data), with visibility and de-duplication logic inside the component. Clicking a fabric card went to `/fabrics`, not to a details page. | `articles.page.ts` |
| 6 | Home read articles from two sources (`homeData.articles \|\| articles()`) and loaded them twice. The service cards, top fabrics and top tailors were **hardcoded in the template**, even though the same data was in `home-data.json`. | `home.page.*` |
| 7 | Misleading file names: `fabric/fabric-category.json` held the fabric *catalog*, and `fabric/fabric.json` held the *categories*. | mock JSON |
| 8 | Small UI bugs: "Show All" cleared only the search, not the category filter. "No fabrics match" flashed while data loaded. The title showed "Shirt" while any other article loaded. | Articles page |

## B. Files Changed

### New files

| File | Purpose |
|---|---|
| `src/app/core/services/mock-data.service.ts` | Single reader for mock JSON. Caches each file, logs failures and returns an empty value so pages show their empty state. This is the one place to swap for the real API. |
| `src/app/core/utils/fabric-filter.utils.ts` | Pure functions: multi-select OR filter, text search, set toggle, and `?fabric=` query-param parse/serialize. They never mutate their inputs. |
| `src/app/features/article/pages/article-details/article-details.page.{ts,html,scss}` | **Placeholder** Article Details page (back button, image, name and price only). It loads the item through `ArticleService` and shows "not found" if the item doesn't belong to the article. The full UI comes in the next step. |
| `src/assets/mock-data/articles/article-fabrics.json` | One record per fabric/product, linked by `articleId` + `fabricCategoryId`. |
| `src/assets/mock-data/fabric/fabric-categories.json` | Cotton, Linen, Silk, Wool, Polyester and Denim, one record each. |
| Specs | `mock-data.service.spec.ts`, `fabric-filter.utils.spec.ts`, `article-details.page.spec.ts` |

### Modified files

| File | Change |
|---|---|
| `core/models/article.models.ts` | Replaced the loose, duplicated interfaces with 4 strict ones: `Article`, `FabricCategory`, `ArticleFabric` and `ArticlePromoBanner`, plus `ArticleCatalog` for the listing page. |
| `core/models/home.models.ts` | Removed `ArticleItem` and `HomeData.articles` (articles now come only from `articles.json`). Added an optional `imageAlt` to the card types. |
| `core/services/article.service.ts` | Rewritten on top of `MockDataService` (342 → 102 lines). Methods: `getArticles`, `getArticleById`, `getFabricsByArticleId`, `getArticleFabric` and `getArticleCatalog`. Fallback data removed. |
| `core/services/fabric.service.ts` | Uses `MockDataService`. Added `getFabricCategories` (visible only) and `getFabricCategoriesByIds` (keeps the article's order). Fallback data removed. |
| `core/services/home.service.ts` | Uses `MockDataService`. Emits `null` on failure instead of hardcoded fallback data. |
| `features/article/pages/articles/articles.page.{ts,html}` | Multi-select filter. The category chips render the same, and more than one can now be selected. A fabric card opens Article Details. The selection is synced to `?fabric=cotton,linen`. Per-article state resets when the article changes. "Show All" resets both filters, and the empty state is hidden while loading. |
| `home/home.page.{ts,html}` | Articles come from `ArticleService` only. The service, top-fabric and top-tailor cards are `@for` loops over `home-data.json`, with the same markup, classes and images. |
| `app.routes.ts` | Added the lazy route `articles/:id/fabrics/:fabricId`. Existing routes are unchanged. |
| `assets/mock-data/articles/articles.json` | Slimmed to article records only: `id`, `name`, `image`, `category`, `startingPrice`, `fabricCategoryIds`, `banner`. |
| `assets/mock-data/home/home-data.json` | Removed the duplicate `articles` list. Added `imageAlt` (the alt texts that were hardcoded). Removed `fab_linen` from `topRatedFabrics`, since only 2 fabric cards are shown and a third would have changed the layout. |
| Specs | `article.service`, `fabric.service`, `home.service`, `articles.page` and `home.page` specs updated to the new models and behaviour. |

### Removed or renamed files

| File | Reason |
|---|---|
| `assets/mock-data/fabric/fabric.json` | Replaced by `fabric-categories.json` (same 6 categories, without duplicate fields). |
| `assets/mock-data/articles/article-fabric-mapping.json` | Never read. It was a third copy of the article→category relation, which now lives in `articles.json` → `fabricCategoryIds`. |
| `fabric/fabric-category.json` → `fabric/fabrics.json` | Renamed to match its contents (the Fabrics page catalog). Content unchanged. |

**Size of the article, category and home mock data:** 25.9 KB → 10.4 KB, with the same displayed content. I checked by script that every duplicated field held the same value before the duplicates were dropped.

## C. Mock JSON Structure

```
assets/mock-data/
├── articles/
│   ├── articles.json           Article[]          { id, name, image, category, startingPrice, fabricCategoryIds[], banner{id,title,subtext,image} }
│   └── article-fabrics.json    ArticleFabric[]    { id, articleId, fabricCategoryId, name, image, price, rating, tag?, isTrending?, isFeatured? }
├── fabric/
│   ├── fabric-categories.json  FabricCategory[]   { id, name, image, description, pricePerMeter, isVisible }
│   └── fabrics.json            TopRatedFabric[]   (Fabrics page catalog, unchanged)
├── home/home-data.json         HomeData           (location, banners, services, topRatedFabrics, topRatedTailors)
├── tailors/tailors.json        (unchanged)
└── auth/login.json             (unchanged)
```

**Relationships:**

```
Article.fabricCategoryIds[] ──► FabricCategory.id      (which chips an article shows, in order)
ArticleFabric.articleId      ──► Article.id            (which products belong to an article)
ArticleFabric.fabricCategoryId ──► FabricCategory.id   (what the chip filter matches on)
```

**Service layer:**

```
Component ──► ArticleService / FabricService / HomeService ──► MockDataService.load(path, empty) ──► HttpClient GET assets/mock-data/<path>
```

- Components never import JSON and never call `HttpClient`.
- `ArticleService.getArticleCatalog(id)` returns `{ article, fabricCategories, fabrics }` in one call for the listing page.

**Field names:** the task's example also listed `description` and `status`.
- `description` is kept only where data exists (fabric categories).
- No `status` was added, because the existing data has no such values and nothing reads them. Inventing them would fabricate data.

## D. Functionality Verification

I verified these by running a production build in headless Chrome at 390×844 (mobile). The scripted walkthrough checked the rendered DOM and the URL: **21/21 checks passed, with no console errors or uncaught exceptions.**

| # | Flow | Result |
|---|---|---|
| 1 | Mobile login → OTP screen | ✅ `/otp?mobile=9999999999` |
| 2 | OTP verification → Home | ✅ |
| 3 | Skip → Home (no login) | ✅ |
| 4 | Home articles come from `articles.json` (Shirt, Pant, Kurta, Blouse, Suit, Sherwani); service, fabric and tailor cards show the same text, ratings, images and theme classes as before | ✅ |
| 5 | Shirt opens the Shirt listing; chips (Cotton, Linen, Silk, Wool, Polyester, Denim) sit **above** "Fabric By Article" | ✅ |
| 6.1 | Cotton → only the 2 Cotton fabrics | ✅ |
| 6.2 | Cotton + Linen → 3 fabrics (OR), both chips highlighted | ✅ |
| 6.3 | Deselect Cotton → only the Linen fabric, Linen still selected | ✅ |
| 6.4 | Deselect all → all 7 Shirt fabrics, query param removed | ✅ |
| 7 | Fabric card → `/articles/art_shirt/fabrics/fab_shirt_silk_ivory` with the correct item loaded; back returns to the listing with the filter kept | ✅ |
| 8 | Home → Pant shows Pant's own fabrics with no leaked selection. Selecting Linen (no Pant linen fabrics) shows "No fabrics match your selection." and Show All restores the list. | ✅ |
| 9 | Refresh or deep link: `?fabric=cotton,linen` restores the selection; the details URL loads directly; a fabric under the wrong article shows "not found"; `/articles` still opens Shirt | ✅ |
| 10 | Promo banner → Fabrics page still loads its catalog | ✅ |

**Not covered by these runs:**
- No test on a real phone or emulator, and no native build.
- Tablet/desktop widths, and the pages not involved in this flow (Tailors, the Fabrics list beyond loading), were not checked visually.

## E. Build & Testing

| Check | Result |
|---|---|
| `ng build` (production) | ✅ Pass. New lazy chunk `article-details-page` (3.99 kB). Initial bundle 551.81 kB / 140.04 kB transferred. |
| `ng lint` | ✅ All files pass |
| `tsc` app + spec configs | ✅ No errors |
| `ng test --watch=false` | ✅ **15 files, 124 tests pass** (previously 12 files, 101 tests). The `stderr` output during tests comes from the tests that simulate failed requests on purpose. |
| Runtime (headless Chrome) | ✅ 21/21, see D |

**Run tests from `D:\` (uppercase), for example:**

```
Set-Location 'D:\Project\tailor_forntend'; npx ng test --watch=false
```

From a lowercase `d:\` path, Vitest fails with "failed to find the runner".

### Behaviour changes to be aware of
- **Failed mock loads:** if a mock JSON file fails to load, pages now show their empty state instead of the hardcoded fallback data. Assets are bundled with the app, so this only happens if a file is missing.
- **Multiple categories in the URL:** the `?fabric=` query parameter can now hold several ids (`cotton,linen`). Old single-value links such as `?fabric=cotton` still work.
- **Show All:** it now clears both the search and the category selection.
- **Empty states:** the empty-state text is now "No fabrics match your selection." when filters are active, or "No fabrics available for this article yet." when an article has no fabrics.

### Remaining issues (not changed, outside this task)
- **Tailor data:** `TailorService` still has its own hardcoded fallback data and doesn't use `MockDataService`. It was left alone because the task excludes unrelated modules. It is a one-file follow-up.
- **Bottom tab bar:** still duplicated across 4 pages.
- **Broken service-card routes:** Home's service cards go to `/book-tailor` and `/custom-stitching`, which don't exist, so they redirect to `/login`. This is unchanged and comes from the JSON routes.
- **Few fabrics outside Shirt:** Pant, Kurta, Blouse, Suit and Sherwani each have only one fabric in the data, so most of their chips lead to the empty state. That's a data gap, not a code issue.
- **Login shortcuts:** `AuthService` accepts the OTP `123456`, and there are no route guards.
- **Image sizes:** `material_denim.png` and `fabric_blue_cloth.png` are identical 8 MB files, and several images are very large.

## F. Future API Integration

Only the three feature services change. Pages, templates and models stay the same, because the models already have the response shape.

```ts
// ArticleService – today
getArticles() { return this.mockData.load<Article[]>('articles/articles.json', []); }
// ArticleService – with the backend
getArticles() { return this.http.get<Article[]>(`${environment.apiUrl}/articles`); }
```

| Service method | Suggested endpoint |
|---|---|
| `ArticleService.getArticles()` | `GET /api/v1/articles` |
| `ArticleService.getArticleById(id)` | `GET /api/v1/articles/{id}` |
| `ArticleService.getFabricsByArticleId(id)` | `GET /api/v1/articles/{id}/fabrics` (server-side filtering instead of the client-side filter) |
| `ArticleService.getArticleFabric(id, fabricId)` | `GET /api/v1/articles/{id}/fabrics/{fabricId}` |
| `FabricService.getFabricCategories()` | `GET /api/v1/fabric-categories` |
| `FabricService.getFabrics()` | `GET /api/v1/fabrics` |
| `HomeService.getHomeData()` | `GET /api/v1/home/feed` |

Notes for the switch:
- `getArticleCatalog()` keeps working unchanged because it composes the methods above. The backend can also offer it as one endpoint.
- The multi-select filter is client-side over the article's fabrics (`fabric-filter.utils.ts`). It can stay that way, or `?fabric=cotton,linen` can be passed through as a query parameter to the API.
- Once nothing uses `MockDataService`, it can be deleted. Keep a shared caching layer only if the API responses should be cached.
