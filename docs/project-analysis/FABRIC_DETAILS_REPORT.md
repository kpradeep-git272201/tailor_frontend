# Fabric Selection, Article Details & Independent Mock JSON – Report

> Date: 2026-12-03 · Base commit: `ffaa480` · Changes are uncommitted in the working tree.
> This builds on [REFACTOR_REPORT.md](REFACTOR_REPORT.md). Its section C (JSON layout) is replaced by section 2 below.

## 1. Files

### Created

| File | Purpose |
|---|---|
| `src/assets/mock-data/fabric/fabrics.json` | Fabrics/products, one record each: `id, articleId, categoryId, name, price, rating, tag?, isTrending?, isFeatured?` |
| `src/assets/mock-data/fabric/fabric-variants.json` | Colour options per fabric: `id, fabricId, colorName?, isDefault` |
| `src/assets/mock-data/fabric/fabric-images.json` | Photos per variant: `id, variantId, url, alt, sortOrder` |
| `src/app/core/models/fabric.models.ts` | Entity interfaces (`FabricCategory`, `Fabric`, `FabricVariant`, `FabricImage`) and joined views (`FabricListItem`, `FabricVariantView`, `FabricDetail`) |
| `src/app/core/services/fabric-category.service.ts` | Categories: all visible, by ids (in order), by id |
| `src/app/shared/animations/fabric-hero.animation.ts` | Shared-element page transition between the card and the details photo |
| `scripts/validate-mock-data.mjs` (+ `npm run validate:mock-data`) | Checks unique ids, that every reference resolves, and that every referenced image exists |
| `src/app/core/testing/mock-catalog.ts` | Shared test fixtures (test-only) |
| Specs | `fabric-category.service.spec.ts`, `fabric-hero.animation.spec.ts` |

### Modified

| File | Change |
|---|---|
| `articles.json` | `fabricCategoryIds` renamed to `categoryIds`, to match the `categoryId` naming used everywhere else. Nothing else changed. |
| `core/models/article.models.ts` | `Article.categoryIds`. `ArticleCatalog` now returns `categories` + `FabricListItem[]`. The fabric types moved to `fabric.models.ts`. |
| `core/services/fabric.service.ts` | Fabrics by article (optional multi-category OR filter), synchronous `filterByCategories`, fabric by id, variants with sorted images, and the Premium Fabrics catalog (`getPremiumFabrics`, previously `getFabrics`). |
| `core/services/article.service.ts` | Articles, plus the two combined views: `getArticleCatalog` (listing) and `getFabricDetail` (details; rejects a fabric that belongs to another article). |
| `core/utils/fabric-filter.utils.ts` | Generic over `categoryId`. |
| `features/article/pages/article-details/*` | **Full Article Details screen**, replacing the placeholder (see section 4). |
| `features/article/pages/articles/*` | Card click uses `NavController.navigateForward` with the hero transition. Cards carry `data-hero-id` and use the cover image from the variant data. Filtering goes through `FabricService.filterByCategories`. Added a card entrance animation on load and on filter change, plus hover lift on devices with a mouse. |
| `features/fabrics/pages/fabric-list/fabric-list.page.ts` | Calls `getPremiumFabrics()` (renamed method, same data). |
| `package.json` | Added the `validate:mock-data` script. No dependencies added. |
| Specs | Article, fabric and Home service specs, plus the Articles, Article Details, Home and Fabrics page specs. |

### Removed or renamed

| File | Reason |
|---|---|
| `articles/article-fabrics.json` | Split into `fabric/fabrics.json`, `fabric-variants.json` and `fabric-images.json`. |
| `fabric/fabrics.json` (old) → `fabric/premium-fabrics.json` | The Premium Fabrics page catalog, renamed so that `fabrics.json` means article fabrics. Content unchanged. |

## 2. Mock JSON architecture

```
assets/mock-data/
├── articles/articles.json          Article[]         id, name, image, category, startingPrice, categoryIds[], banner
├── fabric/fabric-categories.json   FabricCategory[]  id, name, image, description, pricePerMeter, isVisible
├── fabric/fabrics.json             Fabric[]          id, articleId, categoryId, name, price, rating, tag?, isTrending?, isFeatured?
├── fabric/fabric-variants.json     FabricVariant[]   id, fabricId, colorName?, isDefault
├── fabric/fabric-images.json       FabricImage[]     id, variantId, url, alt, sortOrder
└── fabric/premium-fabrics.json     (Fabrics page catalog, unchanged)
```

Relationships:

```
Article ──categoryIds[]──► FabricCategory
Fabric ──articleId──► Article          Fabric ──categoryId──► FabricCategory
FabricVariant ──fabricId──► Fabric     FabricImage ──variantId──► FabricVariant
```

**Rules:**
- Every record has a stable string id.
- No object is copied into another file, and nothing is nested apart from the article's small `banner`.
- Each file can be edited on its own.
- `npm run validate:mock-data` checks the links between files. Current result: `6 articles, 6 categories, 12 fabrics, 12 variants, 14 images`, no problems.

**Data notes:**
- **Colours:** colour names are taken from the existing product names (Mint, Royal Blue, Oxford Blue, Ivory, Heather Grey, Navy). The non-shirt fabrics have no colour in the existing data, so their `colorName` is left out rather than guessed.
- **One colour per fabric:** each fabric currently has exactly one colour variant, because no other colourway photos exist. The Color section supports any number of colours; the unit tests cover switching between two.
- **Extra photos:** only the Mint Mandarin Shirt has a second real photo (front and back), so it is the only fabric with a 2-photo gallery and dots.

## 3. Service layer

| Service | Methods | Future API |
|---|---|---|
| `MockDataService` | `load(path, empty)` (cached; logs errors and returns the empty value), `invalidate(path)` | Removed once nothing uses it |
| `FabricCategoryService` | `getCategories()`, `getCategoriesByIds(ids)`, `getCategoryById(id)` | `GET /fabric-categories` |
| `FabricService` | `getFabricsByArticleId(articleId, categoryIds?)`, `filterByCategories(fabrics, ids)` (sync, OR), `getFabricById(id)`, `getFabricVariants(fabricId)`, `getPremiumFabrics()` | `GET /articles/{id}/fabrics?categoryIds=…`, `GET /fabrics/{id}`, `GET /fabrics/{id}/variants` |
| `ArticleService` | `getArticles()`, `getArticleById(id)`, `getArticleCatalog(id)`, `getFabricDetail(articleId, fabricId)` | `GET /articles`, `GET /articles/{id}`; the two combined views only call other service methods, so they don't change |

- Components never import JSON or use `HttpClient`.
- Switching to the backend means replacing `mockData.load(...)` with `http.get(...)` inside these services.

## 4. Navigation and transition

**Route:** the existing route `/articles/:id/fabrics/:fabricId` is reused.
- `articleId` comes from `:id` and `fabricId` from `:fabricId`.
- The listing's `?fabric=cotton,linen` filter is kept in the URL (`queryParamsHandling: 'preserve'`), so going back restores it.

**Opening details (`ArticlesPage.onSelectFabric`):**

```ts
this.navCtrl.navigateForward(['/articles', fabric.articleId, 'fabrics', fabric.id], {
  queryParamsHandling: 'preserve',
  animation: fabricHeroAnimation,
});
```

**How the transition works (`fabricHeroAnimation`, built with Ionic's own `createAnimation`, no new dependency):**
1. **Pages:** both pages cross-fade (460 ms, `cubic-bezier(0.32, 0.72, 0, 1)`), and the details page rises 18px.
2. **Matching the photo:** the card photo (`[data-hero-id=fabricId]`) and the details photo frame (`[data-hero-target=fabricId]`) are found by fabric id.
3. **The flight:** a copy of the card photo flies from the card's position and size to the frame's, and its corners morph from the card's radius to the frame's. Both real elements are hidden during the flight.
4. **Landing:** the copy fades out once the real image underneath has loaded, so there is no blank flash.
5. **Going back:** Ionic automatically reuses the same animation, so the photo currently in view flies back into its card.
6. **Fallbacks:**
   - If either element is missing or off screen (for example on a direct link to the details page), only the cross-fade runs.
   - With `prefers-reduced-motion`, the transition is instant.

**Article Details screen** (following the reference layout in the app's own colours, fonts, cards and radii):
- **Header:** back button and the fabric name.
- **Gallery:** swipeable photos with a pill indicator for the dots. Tapping a dot scrolls to that photo, and swiping updates the active dot.
- **Name and price:** "MRP ₹price", chips for rating, category and tag, and a share button. Share uses the native share sheet where available, otherwise it copies the link.
- **Color:** a swatch per variant, with a check badge on the selected one. Selecting a colour switches the gallery.
- **Wishlist / Add to Bag.**
- **Delivery & Services:** the current address from `home-data.json` (Agra, Uttar Pradesh).
- **Product Details:** article, fabric, material description, colour and fabric price per meter, all from the related JSON.
- **States:** a loading skeleton, and a "not found" state with a way back to the listing.

**Listing polish:**
- Cards ease in on first load and on each filter change.
- On devices with a mouse, cards lift on hover and the image zooms slightly.
- All existing layout, colours and the chip selected style are unchanged.

## 5. Build and test results

| Check | Result |
|---|---|
| `ng build` (production) | ✅ No errors or warnings. `article-details-page` lazy chunk 22.78 kB; initial bundle 552.49 kB (140.31 kB transferred) |
| `ng lint` | ✅ All files pass |
| `tsc` app + spec | ✅ |
| `ng test --watch=false` (run from `D:\`) | ✅ **17 files, 139 tests** pass. The stderr output comes from the tests that simulate failed requests on purpose. |
| `npm run validate:mock-data` | ✅ All references resolve and all images exist |
| Headless Chrome, production build, 390×844 | ✅ **26/26 checks**, no console errors |

The browser walkthrough checked:
- **Login and Home:** Login → OTP → Home and Skip → Home work. Home articles and cards are unchanged.
- **Listing:** Home → Shirt shows the chips above the grid. The four multi-select scenarios (Cotton; Cotton + Linen; deselect Cotton; deselect all) all give the right results.
- **Opening details:** the card → details transition runs; the copied photo starts at the card's exact position and size and is removed afterwards. The details page received the correct `articleId`/`fabricId` and rendered the right data: front/back gallery with dots, Color · Mint, Agra address, and the Cotton description.
- **Details interactions:** tapping a dot and swiping both update the gallery. Wishlist and Add to Bag respond.
- **Back:** the photo flies back into its card and the Cotton filter is kept.
- **Switching articles:** Home → Pant shows no leaked filter. An empty selection shows "Show All".
- **Direct links and reloads:** a URL with filters, a direct details URL, and a fabric under the wrong article ("not found") all behave correctly. `/articles` still opens Shirt.
- **Fabrics page:** the promo banner still opens it and it loads.

**Not verified:** a real device or native build, tablet/desktop widths of the new details page, and the iOS swipe-back gesture with the custom transition.

## 6. Remaining issues

- **Wishlist / Add to Bag are local UI state only.** There is no cart or wishlist feature or data in the app, and the state resets when you leave the page. They need a real service before release.
- **No "Change" link** next to the delivery address, because there is no address feature to open.
- **Photo data is thin:**
  - Most fabrics have a single photo and a single colour.
  - `shirt_front.png` and `shirt_back.png` are small (21–26 KB), so they look soft at full width, and `shirt_front.png` has a "Popular" label baked into the photo.
  - "Ivory Silk Shirt" uses a green silk photo (`slik-fabric.png`, file name misspelled).
  - Several other photos are 6–9 MB.
- **Pant, Kurta, Blouse, Suit and Sherwani** each have only one fabric, so most of their chips lead to the empty state.
- **Unchanged from before:**
  - `TailorService` still has hardcoded fallback data.
  - The tab bar is duplicated across pages.
  - The `/book-tailor` and `/custom-stitching` routes don't exist.
  - Mock auth accepts OTP `123456`.
