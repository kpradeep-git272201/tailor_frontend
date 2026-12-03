# Cleanup Report – Tailor App

> Date: 2026-12-03. Base: commit `2f77c49` with a **clean working tree**. The earlier uncommitted work and the earlier `docs/` folder had already been discarded before this pass.
> `docs/project-analysis/PROJECT_CONTEXT.md` no longer exists, so this pass was based on reading the source directly.
> Scope: safe removals only, with no intended behaviour change. No new features, no redesign, no route or JSON changes, and no package upgrades.

## Summary

| Group | Items |
|---|---|
| **Safe Cleanup Completed** | Removed the unreachable OTP step from LoginPage (TS, HTML, SCSS). Removed unused `CommonModule`/`FormsModule` from all 6 pages. Removed the unused `tabs`/`NavTabItem` from HomePage and the unused `articlesCategories` getter from ArticlesPage. Removed the unused `ArticleService.getMaterials()` alias. Removed defensive checks in ArticlesPage that could never fail. Tied ArticlesPage's route subscriptions to the page's lifetime. Removed 1 unused SCSS rule, 2 empty constructors and 1 stale comment, and fixed 1 wrong comment. **Deleted 11 unreferenced asset files (16.4 MB).** |
| **Needs Manual Review** | OtpPage methods used only by specs. ArticlesPage `onSelectMaterial`/`onSelectFabric`, used only by specs. The unused `article-fabric-mapping.json` and its model. Duplicate and oversized images. The Capacitor plugins. Unused theme tokens. |
| **Not Changed Due to Functionality Risk** | Mock-auth shortcuts. Broken service-card routes. Duplicated tab bars. Duplicate JSON fields. Hardcoded Home cards. Route consolidation. Home carousel timer lifecycle. |

---

## 1. Files Modified

| File | Change |
|---|---|
| `src/app/features/auth/pages/login/login.page.ts` | Removed the unreachable OTP step: `LoginStep`, `step`, `otpForm`, `successMessage`, `resendCountdown`, `testOtpHint`, `countdownIntervalId`, `ngOnInit`, `onOtpInput`, `useTestOtp`, `onVerifyOtp`, `onResendOtp`, `onEditMobile`, `startResendTimer`, `clearResendTimer`. Removed `CommonModule` and the unused `response` parameter. |
| `src/app/features/auth/pages/login/login.page.html` | Removed the `@if (step() === 'otp')` block. Unwrapped the `@if (step() === 'mobile')` block, which was always true; the rendered DOM is the same. |
| `src/app/features/auth/pages/login/login.page.scss` | Removed `.otp-meta-info`, `.otp-pill-centered`, `.otp-digit-input` and `.resend-row`, which only the removed block used. |
| `src/app/features/auth/pages/login/login.page.spec.ts` | Dropped the `step()` assertion, since the property no longer exists. The form assertion is kept. |
| `src/app/features/auth/pages/otp/otp.page.ts` | Removed `CommonModule`/`FormsModule`. Fixed the comment "4-digit" to "6-digit". |
| `src/app/home/home.page.ts` | Removed the unused `tabs` array and `NavTabItem`, since the template hardcodes its tab buttons. Removed `CommonModule`/`FormsModule`. |
| `src/app/home/home.page.scss` | Removed `.badge-highlight`, which no template uses. Banner titles are rendered by interpolation, never `innerHTML`. |
| `src/app/features/article/pages/articles/articles.page.ts` | Removed `CommonModule`/`FormsModule`. Removed the `articlesCategories` getter, which neither the template nor the specs use. Removed the always-true guards `this.route?.paramMap`, `this.route?.queryParamMap`, `this.router && this.route` and `typeof this.articleService.getFabricsByArticleId === 'function'`: injected dependencies are never undefined, and the "else" fallback could never run. Added `takeUntilDestroyed` to the two route subscriptions. |
| `src/app/features/fabrics/pages/fabric-list/fabric-list.page.ts` | Removed `CommonModule`/`FormsModule`. |
| `src/app/features/tailors/pages/tailor-list/tailor-list.page.ts` | Removed `CommonModule`/`FormsModule`. |
| `src/app/core/services/article.service.ts` | Removed `getMaterials()`, an alias of `getFabricCategories()` that nothing calls, specs included. |
| `src/app/app.component.ts`, `src/app/core/services/auth.service.ts` | Removed empty constructors. |
| `src/environments/environment.ts` | Removed the stale `zone.js` comment. `zone.js` is not a dependency. |

**Why each removal is safe:**
- **LoginPage OTP step:** `step` was only ever set to `'mobile'`, both in its initializer and in `onEditMobile`, which only the OTP block could call. So the OTP block could never render and none of its methods were reachable. The real OTP flow is `OtpPage` at `/otp` and is unchanged.
- **`CommonModule`/`FormsModule`:** no template uses a pipe, `ngModel`, `ngClass`/`ngStyle`, `*ngIf`/`*ngFor`, or a `<form>` element. If one did, `FormsModule` would attach `NgForm` to it. All templates use built-in `@if`/`@for`. `ReactiveFormsModule` stays in LoginPage for `[formGroup]`.

## 2. Files Deleted

Each file was verified as **unreferenced**:
- not mentioned in any `.ts`, `.html`, `.scss` or `.json` file under `src/` (specs included), or in `angular.json` or `capacitor.config.ts`;
- not used by any dynamically built path (no image path is built from variables anywhere).

All of them are tracked by git and can be restored with `git checkout HEAD -- <path>`.

| Deleted file | Size | Note |
|---|---|---|
| `src/assets/images/articles/fabric_cotton.png` | 437 KB | |
| `src/assets/images/articles/fabric_denim.png` | 8.0 MB | byte-identical to the referenced `material_denim.png` / `fabric_blue_cloth.png` |
| `src/assets/images/articles/fabric_linen.png` | 9 KB | |
| `src/assets/images/articles/fabric_polycotton.png` | 9 KB | polycotton was removed in `2f77c49` |
| `src/assets/images/articles/fabric_silk.png` | 9 KB | |
| `src/assets/images/articles/material_polycotton.png` | 3 KB | |
| `src/assets/images/articles/material_silk.png` | 3 KB | |
| `src/assets/images/articles/silk-fabric.png` | 6.7 MB | byte-identical to the referenced (misspelled) `slik-fabric.png` |
| `src/assets/images/articles/summer_winter_banner_hires.jpg` | 681 KB | the app uses `summer_winter_banner_ref.png` |
| `src/assets/images/tailor_hero_art.jpg` | 471 KB | the app uses `tailor_hero_art.png` |
| `src/assets/shapes.svg` | 1 KB | Ionic starter file |

**Kept:** `shirt_front.png` and `shirt_back.png` are referenced by the Shirt fabrics in `articles.json` at this commit. `material_linen.png` is referenced only by a spec, so I kept it to be safe.

## 3. Unused Code Removed

- **LoginPage:** 15 members, 1 type, the OTP template block (about 95 lines) and 4 style rules.
- **HomePage:** the `tabs` array and the `NavTabItem` interface.
- **ArticlesPage:** the `articlesCategories` getter, 4 always-true guards, and 1 unreachable `else` branch.
- **ArticleService:** `getMaterials()`.
- **All 6 pages:** 11 unused Angular module imports.
- **Other:** 2 empty constructors and 1 stale comment block.

## 4. Duplicate Code Cleaned

- **OTP logic:** LoginPage's duplicate OTP and resend-timer logic is gone, so `OtpPage` is now the only OTP implementation.
- **Alias removed:** `ArticleService.getMaterials()` duplicated `getFabricCategories()`.
- **Interface:** the `NavTabItem` interface was duplicated in `home.page.ts` and `articles.page.ts`. The Home copy is removed. The Articles copy stays because its `tabs` array drives that template.
- **Images:** two byte-identical image copies were deleted (`fabric_denim.png`, `silk-fabric.png`).

## 5. CSS/SCSS Cleanup

- I checked every class in all page SCSS files, `global.scss` and `theme/variables.scss` against the templates and TS. After the cleanup, no unused classes remain.
- Removed: `.badge-highlight` on Home, plus the 4 LoginPage OTP rules whose markup was removed.
- No colours, spacing, typography or breakpoints changed. `.app-alert-banner.success` in `global.scss` is kept because `OtpPage` uses it.

## 6. Dependencies Removed

**None.** See §10 (M5) for the Capacitor plugins.

## 7. Performance and Maintainability Gains

| Metric | Before | After |
|---|---|---|
| Built JS, total | 710,794 B | **702,442 B** (−8.4 kB) |
| Initial bundle | 550.09 kB / 139.50 kB transferred | 550.04 kB / 139.47 kB |
| Assets copied into every build (`www/assets`) | 74.6 MB | **58.2 MB** (−16.4 MB) |
| `login.page.ts` | 279 lines | 119 lines |

The `login-page` lazy chunk grew from 14.6 kB to 43.5 kB, while total JS went down. Angular's forms code used to sit in a chunk shared with other pages. LoginPage is now the only page that imports forms, so the bundler moved that code into the login chunk instead of sharing it.

Other gains:
- One OTP implementation instead of two.
- ArticlesPage's route subscriptions now follow the project's `takeUntilDestroyed` pattern, already used by the auth pages.
- The ArticlesPage code now reflects real dependency injection instead of guarding against impossible `undefined` values.

## 8. Build, Lint and Test Results

| Check | Baseline (before) | After cleanup |
|---|---|---|
| `ng lint` | pass | **pass** |
| `tsc -p tsconfig.app.json --noEmit` | pass | **pass** |
| `tsc -p tsconfig.spec.json --noEmit` | pass | **pass** |
| `ng test --watch=false` | 12 files / 101 tests pass | **12 files / 101 tests pass** |
| `ng build` (production, output to a temp dir; `www/` untouched) | pass | **pass**; all 6 lazy page chunks emitted |
| Referenced-asset check (script: every `assets/...` path in code and data exists) | – | **pass**, nothing missing |

**Test note:** run unit tests from an uppercase `D:\` path, e.g. `Set-Location 'D:\Project\tailor_forntend'; npx ng test --watch=false`. From a lowercase `d:\` working directory (VS Code's default here), Vitest loads twice and every file fails with "Vitest failed to find the runner". That's an environment issue, not a code issue.

**Not done:** I ran no manual or in-browser checks in this pass. "Behaviour preserved" rests on:
- the removed code being unreachable or unreferenced;
- the existing 101 tests passing;
- type-checking and the build;
- a whitespace-insensitive diff of 20 lines added and 426 removed across 25 files, including the 11 deleted assets. Apart from the deletions, the additions are only import lines, the reformatted ArticlesPage subscriptions and the comments.

## 9. Issues That Remain (pre-existing, not changed)

- **Mock-auth shortcuts:** `AuthService.verifyOtp` always accepts `'123456'`. Error messages print the test number and OTP. Double-clicking the login hero image fills in `9999999999`.
- **Broken service cards:** `/book-tailor` and `/custom-stitching` (Home service cards) are undefined routes, so the `**` route sends users to `/login`.
- **No route guards:** `AuthService.isAuthenticated()` is never used.
- **Expired session:** `currentUser` is restored from `localStorage` without checking `expiresAt`, so an expired session still looks logged in.
- **Home carousel timer:** the `setInterval` keeps running while Home is cached in the Ionic page stack.
- **Loading state:** the `isLoading` signals are never rendered. List pages show "no results" briefly while loading.
- **Show All:** on the Articles page, when a material filter leaves no fabrics, "Show All" only clears the search text.
- **Browserslist warning:** fixing it needs a config change or package upgrade, which is out of scope.

## 10. Items Requiring Manual Review

| # | Item | Why it wasn't done automatically |
|---|---|---|
| M1 | `OtpPage.onInput`, `onKeyDown`, `onFocus` and `@ViewChildren('otpBox')` | The template has no `#otpBox` elements, so the UI never reaches these; it uses the hidden input. But specs call `onInput`/`onKeyDown`, so removing them means deleting tests. |
| M2 | `ArticlesPage.onSelectMaterial` / `onSelectFabric` | Thin wrappers that the template doesn't use, but specs call them. |
| M3 | `assets/mock-data/articles/article-fabric-mapping.json` and the `ArticleFabricMapping` model | Unused at runtime, but they describe an article→fabric relationship that the Spring Boot design may need. It has no Sherwani entry. |
| M4 | Duplicate and oversized images: `material_denim.png` = `fabric_blue_cloth.png` (8 MB each, both referenced); misspelled `slik-fabric.png`; several 6–9 MB PNGs shown as small thumbnails | Fixing this means changing JSON or service references, or re-encoding images, which needs a visual quality check. |
| M5 | `@capacitor/app`, `/haptics`, `/keyboard`, `/status-bar` aren't imported in code | These are Ionic starter defaults that native builds use through `cap sync`. Keep them if Android/iOS is planned. |
| M6 | About 20 theme tokens in `variables.scss` are defined but unused, e.g. `--app-color-success`, `--app-radius-md`/`-lg`, `--app-color-teal-tint`. `--ion-*` tokens are read by Ionic itself. | This is the design-token palette and costs almost nothing. |
| M7 | `environment.ts`/`.prod.ts` are imported nowhere | Keep them; they are where the Spring Boot `apiUrl` will go. |
| M8 | `refreshHomeData`/`refreshFabrics`/`refreshTailors`/`refreshArticles` and `AuthService.isAuthenticated` are unused by the UI | Specs cover them, and guards and pull-to-refresh will need them. |
| M9 | `NavTabItem.icon` values in ArticlesPage are unused; the template picks icons by `tab.id` | It's part of the tab data shape. Harmless. |

### Not Changed Due to Functionality Risk

- **Bottom tab bar:** duplicated in 4 pages and behaves differently on each. Extracting a shared component is a refactor and could change behaviour.
- **Duplicate JSON fields** (`imagePath`/`imageUrl`, `id`/`articleId`/`fabricId`, `price`/`pricePerMeter`): ArticlesPage reads them through fallback chains. Removing either side could break images or prices.
- **Hardcoded Home cards** (services, top fabrics, top tailors): making them data-driven would change what is displayed.
- **The `articles` and `articles/:id` routes:** merging them would change route definitions.
- **The §9 behaviour bugs:** fixing them changes behaviour, so they belong in a bug-fix pass rather than cleanup.
