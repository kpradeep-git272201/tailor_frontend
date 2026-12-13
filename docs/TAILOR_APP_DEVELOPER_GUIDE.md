# Tailor App — Developer Guide

This guide explains how the Tailor App frontend is built, how to run it, and where each feature lives. Everything here was checked against the source in this repository. File paths are relative to the project root.

**Status labels used in this guide**

| Label | Meaning |
|---|---|
| **Implemented** | Works end to end in the app (against the mock backend). |
| **Partial** | Some of it exists (a model, a status, an endpoint), but the flow is not complete. |
| **Planned** | Not in the code. It is mentioned only so you know it is missing. |

---

## Contents

1. [Project Overview](#1-project-overview)
2. [Technology Stack](#2-technology-stack)
3. [Installation and Setup](#3-installation-and-setup)
4. [How to Run the Application](#4-how-to-run-the-application)
5. [Application Startup Flow](#5-application-startup-flow)
6. [Project Folder Architecture](#6-project-folder-architecture)
7. [Routing and Navigation](#7-routing-and-navigation)
8. [Authentication and Role Management](#8-authentication-and-role-management)
9. [Customer-Side Workflow](#9-customer-side-workflow)
10. [Tailor-Side Workflow](#10-tailor-side-workflow)
11. [Measurement Management Architecture](#11-measurement-management-architecture)
12. [Order Management and Business Logic](#12-order-management-and-business-logic)
13. [Data Flow and State Management](#13-data-flow-and-state-management)
14. [JSON, Models and API Architecture](#14-json-models-and-api-architecture)
15. [UI Component Architecture](#15-ui-component-architecture)
16. [End-to-End Workflow Diagrams](#16-end-to-end-workflow-diagrams)
17. [How to Modify and Extend the Project](#17-how-to-modify-and-extend-the-project)
18. [Build, Testing and Deployment](#18-build-testing-and-deployment)
19. [Technical Audit and Known Issues](#19-technical-audit-and-known-issues)

---

## 1. Project Overview

### What the app does

The Tailor App is a mobile-first web app (Ionic + Angular) for ordering tailor-made clothes.

- A **customer** picks a fabric and an article (shirt, pant, kurta, …), adds it to the shopping bag, chooses a tailor, and places an order. They then follow the order: tailor acceptance, measurements, stitching, trial and delivery.
- A **tailor** receives order requests, accepts or declines them, arranges the measurements, and moves the order through stitching, trial and delivery. Tailors also manage their availability, prices, earnings and notifications.
- A **measurement staff** member (sent by a tailor) sees only their own visits, takes the measurements with a form generated from a template, and submits them for the customer's approval.

### Main modules

All feature code is in `src/app/features/`:

| Module | Purpose |
|---|---|
| `auth` | Login (mobile number + OTP) and role selection |
| `home` | Customer home page (banners, services, top fabrics and tailors) |
| `products` | Fabric list, articles, and article/fabric details |
| `shopping-bag` | Bag, bag pricing, and "Add to Bag" kept across login |
| `booking` | Tailor directory, tailor assignment, delivery-date scheduling |
| `checkout` | Order review and order confirmation |
| `orders` | Placed orders, My Orders, order details |
| `measurements` | Order measurement workflow: customer approval, staff visits, dynamic form |
| `customer` | Account pages: profile, addresses, saved measurements, notifications, settings, help, legal |
| `payments` | Payment methods and payment hand-off (no gateway integrated) |
| `tailor` | Tailor portal: dashboard, orders, work, availability, pricing, earnings, notifications |

### User roles

Roles are defined in `src/app/core/auth/auth.models.ts` (`UserRole = 'customer' | 'tailor' | 'staff'`). One account can hold several roles, and the user picks the active one after login.

| Role | Home route | Area |
|---|---|---|
| Customer | `/home` | Shop, bag, checkout, orders, account. Guests (not signed in) can browse; **Add to Bag** asks them to log in first. |
| Tailor | `/tailor/dashboard` | `/tailor/*` |
| Measurement Staff | `/staff/visits` | `/staff/*` |

### Frontend and backend

There is **no backend in this repository**. The app talks to "data sources" that are either:

- **Mock** (the default): JSON files in `src/assets/` plus writes kept in the browser's `localStorage`. The mock data sources enforce the same rules a server would: role checks, 404 for other users' data, 409 for wrong status, and 422 for validation errors.
- **HTTP**: real REST calls to `environment.api.baseUrl` (default `/api/v1`), built from `src/app/core/api/api-endpoints.ts`.

The switch is `environment.api.dataSource` (`'mock' | 'http'`) in `src/environments/environment.ts` and `environment.prod.ts`. Both are set to `'mock'`.

Only three areas have an HTTP implementation: **auth**, the **tailor portal**, and the **measurement workflow**. The customer catalog, bag, orders, addresses and notifications are mock/`localStorage` only (see [§14](#14-json-models-and-api-architecture) and [§19](#19-technical-audit-and-known-issues)).

### Important external dependencies

| Dependency | Used for |
|---|---|
| `@ionic/angular` | `IonApp`, `IonRouterOutlet`, `IonContent`, `NavController`, page transitions |
| `ionicons` | Icon font/SVGs (wrapped by `shared/components/app-icon`) |
| `rxjs` | Observables in services and data sources |
| OpenStreetMap Nominatim | Reverse geocoding of the current location. The endpoint is configured in `src/assets/mock-data/settings/location-settings.json` and called from `features/customer/services/reverse-geocoding.service.ts`. |
| Capacitor (`@capacitor/core`, `app`, `haptics`, `keyboard`, `status-bar`) | Installed, but no native platform has been added (see [§4](#4-how-to-run-the-application)). |

---

## 2. Technology Stack

Versions come from `package.json` and `package-lock.json`, which pins the installed versions.

| Area | Package | Version |
|---|---|---|
| Framework | `@angular/core`, `common`, `router`, `forms`, `platform-browser`, `compiler` | 22.1.7 |
| Build / CLI | `@angular/build`, `@angular/cli` | 22.1.8 |
| UI | `@ionic/angular` (`@ionic/core`) | ^9.0.0 (installed 9.0.8) |
| Icons | `ionicons` | ^8.1.0 (installed 8.1.0) |
| Native runtime | `@capacitor/core`, `@capacitor/cli` | 8.5.3 |
| Capacitor plugins | `@capacitor/app` 8.1.2, `haptics` 8.0.2, `keyboard` 8.0.6, `status-bar` 8.0.4 | — |
| Language | `typescript` | ~6.0.0 (installed 6.0.3) |
| Reactive | `rxjs` | ~7.8.0 |
| Unit tests | `vitest` (via `@angular/build:unit-test`) + `jsdom` | ~4.0.18 / ^30.1.1 |
| Lint | `eslint`, `angular-eslint`, `typescript-eslint` | ^10.10.0 / 22.5.0 / ^8.61.0 |
| Ionic tooling | `@ionic/angular-toolkit` (schematics) | ^13.0.0 |

### Architecture style

- **Standalone components** only: no `NgModule`s. `ionic.config.json` has `"type": "angular-standalone"`.
- **Signals** hold component state (`signal`, `computed`, `input()`, `output()`), with `ChangeDetectionStrategy.OnPush` on newer components.
- **Services** are `providedIn: 'root'` singletons. Data comes in as RxJS `Observable`s, and pages turn them into signals with `toSignal`.
- **Lazy-loaded pages**: every route uses `loadComponent`.
- Strict TypeScript (`strict`, `noImplicitReturns`, `noPropertyAccessFromIndexSignature`) and strict Angular templates (`strictTemplates`); see `tsconfig.json`.
- Supported browsers (`.browserslistrc`): Chrome ≥107, Firefox ≥106, Edge ≥107, Safari/iOS ≥16.1.

---

## 3. Installation and Setup

### Required software

| Software | Requirement | Source |
|---|---|---|
| Node.js | `^22.22.3 || ^24.15.0 || >=26.0.0` | `engines` of `@angular/core` / `@angular/cli` 22 |
| npm | ≥ 8 (npm 11 is used in development) | `engines` of `@angular/cli` |
| Browser | Chrome / Edge / Firefox / Safari (see `.browserslistrc`) | — |
| Ionic CLI | Optional. It is not a project dependency. | — |

### Install

```bash
git clone <repository-url>
cd tailor_forntend
npm ci          # exact versions from package-lock.json (use npm install to update the lock file)
```

### Environment configuration

There is no `.env` file. Configuration is in TypeScript:

| File | Used by | Contents |
|---|---|---|
| `src/environments/environment.ts` | `ng serve`, `ng test`, development builds | `production: false`, `api` block |
| `src/environments/environment.prod.ts` | `ng build` (production replaces `environment.ts`, see `angular.json` → `fileReplacements`) | `production: true`, `api` block |

The `api` block (type `ApiConfig` in `src/app/core/api/api.config.ts`):

| Key | Default | Meaning |
|---|---|---|
| `dataSource` | `'mock'` | `'mock'` reads `src/assets/mock-api` and `src/assets/mock-data`; `'http'` calls the backend |
| `baseUrl` | `/api/v1` | Backend base URL (only used with `'http'`) |
| `mockBaseUrl` | `assets/mock-api` | Folder of the mock API response fixtures |
| `mockLatencyMs` | `350` | Simulated network delay of the mock data sources |
| `timeoutMs` | `20000` | HTTP request timeout |

**Mock failure scenarios.** To try the error states without a backend, set `localStorage['tailor_app_mock_api_scenario']` to `empty`, `server_error`, `offline` or `slow` and reload. This is defined in `src/app/core/mock/mock-api.service.ts`.

### Test accounts (mock mode)

Login uses a mobile number and an OTP. In mock mode, the accepted numbers, their roles and the test OTP are configured in `src/assets/mock-data/auth/login.json`:

| Account | Roles |
|---|---|
| Account 1 | customer + tailor (tailor account `tailor_rajesh`, see `src/assets/mock-api/tailor/me.json`) |
| Account 2 | customer |
| Account 3 | staff (staff member `staff_ravi` of `tailor_rajesh`, see `src/assets/mock-api/measurements/staff.json`) |

The login page has a "use test number" shortcut, and the mock OTP response includes a `devHintOtp`. Real numbers and OTPs are deliberately not repeated here.

### Common setup problems

| Symptom | Cause | Fix |
|---|---|---|
| `ng`/`npm` refuses to run, or "Unsupported engine" | Node version outside the supported range | Install Node 22.22+ or 24.15+ |
| On Windows, Vitest says "failed to find the runner" | The terminal's current folder uses a lowercase drive letter (`d:\…`) | Run tests from a path with an uppercase drive letter (`D:\Project\tailor_forntend`) |
| Pages show empty or error states in mock mode | A mock scenario is set in `localStorage` | Remove `tailor_app_mock_api_scenario` from `localStorage` |
| Old data appears after changing seed JSON | Mock writes in `localStorage` (`tailor_app_mock_db`, `tailor_app_orders`, …) are laid over the seed files | Open `/dev/reset-data` (development only) to clear the test data and keep master data; see `docs/FRESH_TESTING_DATA_CLEANUP_REPORT.md` |
| A registered tailor's photos are broken in another browser | Mock uploads are kept in the browser's IndexedDB (`tailor_app_media`), not on a server | Expected with mock data; register again in that browser. See `docs/TAILOR_REGISTRATION_AND_PROFILE_WORKFLOW.md` |
| `ionic` command not found | The Ionic CLI is not a project dependency | Use the `npm` scripts, or install the Ionic CLI globally |

---

## 4. How to Run the Application

All commands come from `package.json` → `scripts`.

| Task | Command | Notes |
|---|---|---|
| Dev server | `npm start` (= `ng serve`) | Development configuration; serves on `http://localhost:4200` (Angular default) |
| Dev server via Ionic CLI | `ionic serve` | Only works if the Ionic CLI is installed globally (`ionic.config.json` is present) |
| Production build | `npm run build` (= `ng build`) | `defaultConfiguration` is `production`; output goes to `www/` |
| Development build, watch | `npm run watch` | `ng build --watch --configuration development` |
| Unit tests | `npm test` (= `ng test`) | Watch mode; add `-- --watch=false` for a single run |
| Lint | `npm run lint` (= `ng lint`) | `src/**/*.ts`, `src/**/*.html` |
| Validate mock JSON | `npm run validate:mock-data` | `scripts/validate-mock-data.mjs`; exits 1 on any problem |

### Browser execution

1. Run `npm start`.
2. Open `http://localhost:4200`. The empty route redirects to `/login`.
3. Use mobile device emulation in DevTools; the layouts are designed for phone widths and are checked down to 320 px.

### Android / iOS

**Not set up.**

- `capacitor.config.ts` exists (`webDir: 'www'`, but still the starter values `appId: 'io.ionic.starter'` and `appName: 'tailor_forntend'`).
- There are no `android/` or `ios/` folders, and `@capacitor/android` / `@capacitor/ios` are not installed.

To add a platform you would have to:

1. Set a real `appId`.
2. Install the platform package.
3. Run `npx cap add android` / `ios`.
4. Run `npm run build` and then `npx cap sync`.

None of this has been done or verified in this project.

---

## 5. Application Startup Flow

```
src/index.html → src/main.ts → bootstrapApplication(AppComponent, providers)
  → AppComponent (<ion-app><ion-router-outlet>)
  → Router: '' → /login
  → LoginPage → OtpPage → AuthService session
  → RoleSelectPage (or straight to a role home)
  → /home | /tailor/dashboard | /staff/visits  (guarded)
```

| Step | File | Responsibility |
|---|---|---|
| Entry HTML | `src/index.html` | Hosts `<app-root>` |
| Bootstrap | `src/main.ts` | `bootstrapApplication(AppComponent, …)` with the providers listed below |
| Root component | `src/app/app.component.ts` / `.html` | `<ion-app><ion-router-outlet>`, with no logic |
| Routes | `src/app/app.routes.ts` | All routes, lazy `loadComponent`, guards |
| Guards | `src/app/core/guards/auth.guard.ts`, `role.guard.ts` | Session and role checks |
| Auth | `src/app/core/auth/auth.service.ts` | Session signal, OTP login, active role |
| Global styles | `src/global.scss`, `src/theme/variables.scss` | Ionic core CSS and the app's design tokens |

Providers registered in `src/main.ts`:

- `IonicRouteStrategy`, which keeps Ionic page stacks.
- `provideIonicAngular()`.
- `provideHttpClient(withInterceptors([apiAuthInterceptor]))`, which adds `Authorization: Bearer` and `X-Active-Role`, but only to requests for `baseUrl`.
- `provideRouter(routes, withPreloading(PreloadAllModules), withComponentInputBinding())`.

### How Angular and routing initialise

- There are no modules. `bootstrapApplication` creates the root injector from the providers above, and all services are `providedIn: 'root'` (created on first `inject`).
- **Lazy loading:** every page is a separate chunk (`loadComponent: () => import(...)`). `PreloadAllModules` downloads the other chunks in the background after the first page renders.
- **`withComponentInputBinding()`** lets route parameters bind to component inputs. Most pages still read `ActivatedRoute` directly.
- **Navigation** mostly uses Ionic's `NavController` (`navigateForward`, `navigateBack`, `navigateRoot`) for the right page animations; some older pages use `Router.navigate`.

### Authentication on startup

`AuthService` reads `localStorage['tailor_app_session']` when it is first created.

- `isAuthenticated()` also checks `expiresAt`. An expired session is removed (`logout()`).
- Sessions saved before roles existed are treated as `customer` with `activeRole: 'customer'`.

### Role identification and navigation

- `ROLE_HOME` (in `role.guard.ts`) maps each role to its start page.
- `roleHome(auth)` returns that page for the active role, or `/select-role` when no role has been chosen.

### Protected routes

| Guard | Rule |
|---|---|
| `customerAreaGuard` | Guests and customers pass. A session acting as tailor or staff is redirected to its role home; a session without a role goes to `/select-role`. |
| `authGuard` | A signed-in session is required, otherwise `/login`. Used together with `customerAreaGuard` on profile, saved measurements and complaint. |
| `tailorGuard` / `staffGuard` | Signed in **and** the active role must be tailor / staff. Otherwise: guests go to `/login`, other roles go to their own home. |
| `roleSelectGuard` | Signed in. |

### After logout

`AccountService.logout()` calls `AuthService.logout()`, which removes `tailor_app_session` and sets the session signal to `null`. The page then calls `navigateRoot('/login', { replaceUrl: true })`. This happens in the account menu, tailor menu and staff visits pages.

The bag, orders, addresses and saved measurements stay in `localStorage`. They are per user or device, and are only deleted by **Delete account** (`AccountService.deleteAccount()`).

---

## 6. Project Folder Architecture

```
tailor_forntend/
├── angular.json            build / serve / test / lint targets
├── capacitor.config.ts     Capacitor (no native platforms added)
├── ionic.config.json       Ionic CLI project type: angular-standalone
├── eslint.config.js        lint rules
├── tsconfig*.json          TypeScript (app / spec)
├── scripts/
│   └── validate-mock-data.mjs   checks the mock JSON (ids, references, money, dates, images)
├── docs/project-analysis/       earlier analysis reports and API_CONTRACTS.md (REST contract)
├── src/
│   ├── main.ts, index.html, global.scss, test-setup.ts
│   ├── environments/            environment.ts, environment.prod.ts (api config)
│   ├── theme/variables.scss     design tokens (colours, fonts, shadows)
│   ├── assets/
│   │   ├── icon/, images/       static images
│   │   ├── mock-data/           customer-side "tables" (catalog, tailors, settings, templates…)
│   │   └── mock-api/            API response envelopes (tailor portal, measurements, errors)
│   └── app/
│       ├── app.component.*, app.routes.ts
│       ├── core/                cross-cutting infrastructure
│       │   ├── api/             ApiClient, endpoints, envelope models, interceptor, mappers
│       │   ├── auth/            AuthService, auth models, data/ (AuthApi: mock + http)
│       │   ├── guards/          authGuard, role guards
│       │   └── mock/            MockApi, MockDb, MockDataService (the mock backend)
│       ├── models/              common + location models shared by features
│       ├── shared/              reusable UI and helpers
│       │   ├── components/      app-icon, confirm-dialog
│       │   ├── pipes/           money pipe
│       │   ├── styles/          _page, _account, _status, _tailor partials
│       │   └── utils/           date, geo, id, money, load-state, local-store helpers
│       ├── testing/             test fixtures (mock catalog, checkout, tailors, schedule, API)
│       └── features/<feature>/
│           ├── pages/           routed screens (one folder per page: .ts/.html/.scss/.spec.ts)
│           ├── components/      feature-specific reusable components
│           ├── services/        state + business logic (providedIn: 'root')
│           ├── data/            data sources: <x>.api.ts (abstract) + mock-<x>.api.ts + http-<x>.api.ts
│           ├── models/          interfaces / DTOs / union types
│           └── utils/           pure functions (validation, pricing, status rules), unit-tested
```

There are no `modules/`, `interfaces/` or `guards/` folders inside features. Interfaces are kept in each feature's `models/`, and the guards are in `core/guards/`. The only HTTP interceptor is `core/api/api-auth.interceptor.ts`.

### Files worth knowing first

| File | Why it matters |
|---|---|
| `src/app/app.routes.ts` | Every screen and its guard |
| `src/app/core/auth/auth.service.ts` | Session, roles, login |
| `src/app/core/mock/mock-api.service.ts`, `mock-db.service.ts`, `mock-data.service.ts` | How mock data is read and written |
| `src/app/core/api/api-endpoints.ts` | Every backend endpoint path |
| `src/app/features/orders/services/order.service.ts` | Checkout and placed orders |
| `src/app/features/tailor/data/mock-tailor.api.ts` | Simulated tailor server, and the bridge from customer orders to tailor requests |
| `src/app/features/measurements/utils/measurement-workflow.utils.ts` | Measurement statuses, validation, versioning |
| `src/app/features/tailor/utils/tailor-order.utils.ts` | Tailor status transitions and the customer status mapping |
| `docs/project-analysis/API_CONTRACTS.md` | Intended REST contract for the backend |

---

## 7. Routing and Navigation

All routes are defined in `src/app/app.routes.ts`. Unknown paths (`**`) redirect to `/login`.

### Route table

| Route | Component / Page | Role (guard) | Purpose |
|---|---|---|---|
| `''` | → redirect `/login` | — | Initial route |
| `/login` | `auth/pages/login/LoginPage` | public | Enter mobile number, or skip as a guest |
| `/otp` | `auth/pages/otp/OtpPage` | public | Enter the 6-digit OTP |
| `/select-role` | `auth/pages/role-select/RoleSelectPage` | signed in (`roleSelectGuard`) | Choose customer / tailor / staff |
| `/home` | `home/pages/home/HomePage` | guest / customer | Customer dashboard |
| `/fabrics` | `products/pages/fabric-list/FabricListPage` | guest / customer | Premium fabric list |
| `/articles` | `products/pages/articles/ArticlesPage` | guest / customer | Articles and their fabrics |
| `/articles/:id` | `ArticlesPage` | guest / customer | Fabrics of one article (filters in the query string) |
| `/articles/:id/fabrics/:fabricId` | `products/pages/article-details/ArticleDetailsPage` | guest / customer | Fabric details, colour, Add to Bag |
| `/bag` | `shopping-bag/pages/shopping-bag/ShoppingBagPage` | guest / customer | Bag, article choice, tailor assignment, bill |
| `/tailors` | `booking/pages/tailor-list/TailorListPage` | guest / customer | Tailor directory; `?assign=manual` picks a tailor for the selected bag items |
| `/addresses` | `customer/pages/address-book/AddressBookPage` | guest / customer | Address book / delivery address form |
| `/checkout/review` | `checkout/pages/order-review/OrderReviewPage` | guest / customer | Review, payment method, place order |
| `/orders/:id/confirmation` | `checkout/pages/order-confirmation/OrderConfirmationPage` | guest / customer | Order placed |
| `/orders` | `orders/pages/my-orders/MyOrdersPage` | guest / customer | My Orders with filters |
| `/orders/:id` | `orders/pages/order-details/OrderDetailsPage` | guest / customer | Order tracking, measurements panel, cancel |
| `/orders/:id/measurements/:tailorOrderId/:itemId` | `measurements/pages/item-measurements/ItemMeasurementsPage` | guest / customer | One item's measurements: method choice, approve, correction, history |
| `/account` | `customer/pages/account-menu/AccountMenuPage` | guest / customer | Account menu, role switch, logout |
| `/account/profile` | `customer/pages/profile/ProfilePage` | customer + signed in | Profile |
| `/account/measurements` | `customer/pages/measurements/MeasurementsPage` | customer + signed in | Saved measurement sets |
| `/account/measurements/new`, `/account/measurements/:id` | `customer/pages/measurement-form/MeasurementFormPage` | customer + signed in | Add or edit a saved set |
| `/account/payments` | `payments/pages/payments/PaymentsPage` | guest / customer | Payments of orders |
| `/account/notifications` | `customer/pages/notifications/NotificationsPage` | guest / customer | In-app notifications |
| `/account/help` | `customer/pages/help-support/HelpSupportPage` | guest / customer | Help centre and tickets |
| `/account/help/complaint` | `customer/pages/complaint/ComplaintPage` | customer + signed in | Raise a complaint |
| `/account/settings` | `customer/pages/settings/SettingsPage` | guest / customer | Language, notification categories |
| `/account/privacy` | `customer/pages/privacy-legal/PrivacyLegalPage` | guest / customer | Privacy, terms, delete account |
| `/account/legal/:id` | `customer/pages/legal-document/LegalDocumentPage` | public | A legal document |
| `/tailor` | → redirect `/tailor/dashboard` | — | — |
| `/tailor/dashboard` | `tailor/pages/tailor-dashboard/TailorDashboardPage` | tailor | Today's summary, new requests, online toggle |
| `/tailor/orders` | `tailor/pages/tailor-orders/TailorOrdersPage` | tailor | Tabs: New Requests / Measurements / Active / Completed / Closed (`?tab=`) |
| `/tailor/orders/:id` | `tailor/pages/tailor-order-detail/TailorOrderDetailPage` | tailor | Accept/decline, measurement management, progress, trial |
| `/tailor/work` | `tailor/pages/tailor-work/TailorWorkPage` | tailor | Stitching work grouped by due date |
| `/tailor/earnings` | `tailor/pages/tailor-earnings/TailorEarningsPage` | tailor | Earnings summary and transactions |
| `/tailor/menu` | `tailor/pages/tailor-menu/TailorMenuPage` | tailor | Menu, switch to customer, logout |
| `/tailor/availability` | `tailor/pages/tailor-availability/TailorAvailabilityPage` | tailor | Working days, daily hours, accepting orders |
| `/tailor/pricing` | `tailor/pages/tailor-pricing/TailorPricingPage` | tailor | Stitching price per article |
| `/tailor/notifications` | `tailor/pages/tailor-notifications/TailorNotificationsPage` | tailor | Tailor notifications |
| `/staff/visits` | `measurements/pages/staff-visits/StaffVisitsPage` | staff | Tabs: Upcoming / Assigned / Submitted (`?tab=`) |
| `/staff/visits/:id` | `measurements/pages/staff-visit-detail/StaffVisitDetailPage` | staff | One assignment: customer contact, visit, items |
| `/staff/visits/:id/items/:itemId/measure` | `measurements/pages/staff-measure/StaffMeasurePage` | staff | Dynamic measurement form |

There are no separate "stitching" or "delivery" routes. Stitching, trial and delivery are actions on `/tailor/orders/:id` and `/tailor/work`. The customer follows them on `/orders/:id`.

### Main navigation paths

- **Customer bottom tabs** (Home / Fabrics / Tailors / Account): this tab bar is written into each tab page's template (`home`, `fabric-list`, `articles`, `tailor-list`), with an `onSelectTab()` handler in each.
- **Tailor bottom tabs**: `features/tailor/components/tailor-tab-bar` (`navigateRoot` without animation).
- **Shopping journey**: Home → `/articles/:id` → `/articles/:id/fabrics/:fabricId` → Add to Bag → `/bag` → `/tailors?assign=manual` (back to `/bag`) → `/checkout/review` → `/orders/:id/confirmation` → `/orders/:id`.
- **After login**: `OtpPage` → `/select-role`, or straight to a pending "Add to Bag" target. `RoleSelectPage` → `ROLE_HOME[role]`.
- **Notifications** open the order they belong to (`/orders/:id`, `/tailor/orders/:id`).

---

## 8. Authentication and Role Management

### Files

| File | Role |
|---|---|
| `core/auth/auth.service.ts` | `AuthService`: `requestOtp`, `verifyOtp`, `resendOtp`, `selectRole`, `hasRole`, `isAuthenticated`, `logout`, `updateCurrentUser`; signals `currentUser`, `roles`, `activeRole` |
| `core/auth/auth.models.ts` | `UserRole`, `UserProfile`, `AuthSession`, request/response DTOs |
| `core/auth/data/auth.api.ts` | Abstract `AuthApi`; its factory picks `MockAuthApi` or `HttpAuthApi` |
| `core/auth/data/mock-auth.api.ts` | Test accounts and the test OTP from `assets/mock-data/auth/login.json` |
| `core/auth/data/http-auth.api.ts` | `POST /auth/otp`, `POST /auth/otp/verify`, `PUT /auth/session/role` |
| `core/api/api-auth.interceptor.ts` | Adds the bearer token and `X-Active-Role` to API calls |
| `core/guards/*.ts` | Route protection |
| `features/customer/services/account.service.ts` | `logout()`, `deleteAccount()` |

### Login

1. **`LoginPage`** (`onGetOtp`):
   - Calls `AuthService.requestOtp`, which checks for a 10-digit number and then calls `POST /auth/otp`.
   - On success, navigates to `/otp?mobile=…`.
   - **Skip** (`onSkip`) continues as a guest to `/home`.
2. **`OtpPage`** (`onVerify`):
   - Calls `AuthService.verifyOtp` → `POST /auth/otp/verify`, which returns `AuthTokensDto`.
   - Saves an `AuthSession` (`token`, `refreshToken`, `user` with `roles`, `expiresAt`, `activeRole: null`).
3. **Where the user goes next:**
   - If the user had a pending **Add to Bag** (`PendingBagActionService`, saved by a guest on the fabric details page), the item is added and the user goes to `/bag` (the saved `redirectTo`).
   - Otherwise they go to `/select-role`.
4. **`RoleSelectPage`** (`onSelect`):
   - Calls `AuthService.selectRole(role)`. Without the role this fails with 403; otherwise it calls `PUT /auth/session/role` and stores the returned token and `activeRole`.
   - Then navigates to `ROLE_HOME[role]`.

**Registration** is **Planned**: there is no sign-up flow. Only accounts listed in `login.json` (mock) or known to the backend can log in.

### Session and token storage

| Data | Where |
|---|---|
| Session (token, refresh token, user, expiry, active role) | `localStorage['tailor_app_session']` |
| Token sent to the API | The interceptor reads it from `localStorage` (to avoid a DI cycle) |

The refresh token is stored but **never used**; there is no refresh flow (see [§19](#19-technical-audit-and-known-issues)).

### Switching roles

- Account menu (customer): `AccountMenuPage` switches to another role the account holds.
- Tailor menu: `TailorMenuPage.onSwitchToCustomer()`.
- Dashboard / staff page: `onSwitchRole()` goes to `/select-role`.

### What each role can do

| Area | Guest | Customer | Tailor | Staff |
|---|---|---|---|---|
| Browse | ✔ | ✔ | redirected | redirected |
| Add to Bag | → `/login` (action kept) | ✔ | redirected | redirected |
| Bag, checkout, orders pages | ✔ (route open, bag empty) | ✔ | redirected | redirected |
| Profile, saved measurements, complaint | → `/login` | ✔ | redirected | redirected |
| `/tailor/*` | → `/login` | → `/home` | ✔ | → `/staff/visits` |
| `/staff/*` | → `/login` | → `/home` | → `/tailor/dashboard` | ✔ |

The mock data sources check the role again on every call:

- `MockTailorApi` returns 401/403 to anyone who is not acting as tailor.
- `MockMeasurementApi` allows only customers to use the customer endpoints and staff to use the staff endpoints.
- Staff get 404 for any assignment that is not theirs.

---

## 9. Customer-Side Workflow

Implemented flow: Login → Home → Articles/Fabrics → Fabric details → Add to Bag → Bag (article, quantity, tailor) → Order Review → Confirmation → My Orders → Order Details (tracking and measurements) → Item measurements → Delivery.

### 9.1 Login and role

Covered in [§8](#8-authentication-and-role-management). A guest can browse. **Add to Bag** requires login (`ArticleDetailsPage.onAddToBag` checks `isAuthenticated()`), so in practice orders are placed by signed-in customers. The bag and checkout routes themselves are not login-guarded, only role-guarded (`customerAreaGuard`).

### 9.2 Home: `/home`

| Item | Detail |
|---|---|
| Component | `features/home/pages/home/home.page.ts` |
| UI | Delivery-address header (`app-delivery-address-picker`), search, auto-playing banners, services, articles, top fabrics and tailors, bottom tabs |
| Data | `assets/mock-data/home/home-data.json`, `articles/articles.json` |
| Services | `HomeService.getHomeData()`, `ArticleService.getArticles()`, `ShoppingBagService.itemCount`, `AuthService` |
| Handlers | `onSelectArticle` → `/articles/:id`; `onViewMoreFabrics` → `/fabrics`; `onViewMoreTailors` → `/tailors`; banner and service `actionRoute` / `route`; bag icon → `/bag` |

### 9.3 Fabrics and articles: `/fabrics`, `/articles`, `/articles/:id`

| Item | Detail |
|---|---|
| Components | `products/pages/fabric-list/fabric-list.page.ts`, `products/pages/articles/articles.page.ts` |
| UI | Category filter (stored in the query string), search, fabric cards |
| Data | `fabric/premium-fabrics.json`, `fabric/fabrics.json`, `fabric/fabric-categories.json`, `fabric/fabric-variants.json`, `fabric/fabric-images.json` |
| Services | `FabricService` (`getFabricsByArticleId`, `getPremiumFabrics`, `getVariantsByFabric`), `FabricCategoryService`, `ArticleService` |
| Utils | `products/utils/fabric-filter.utils.ts` (`filterFabricsByCategories`, `searchFabrics`, `parseIdList`, `serializeIdList`) |
| Next | `onSelectFabric` → `/articles/:articleId/fabrics/:fabricId` |

### 9.4 Fabric details (article customisation): `/articles/:id/fabrics/:fabricId`

| Item | Detail |
|---|---|
| Component | `products/pages/article-details/article-details.page.ts` |
| UI | Image gallery, colour variants (`onSelectVariant`), wishlist toggle (local UI state only), share, **Add to Bag** |
| Services | `ArticleService.getFabricDetail(articleId, fabricId)`, `ShoppingBagService.addItem(fabricId, variantId, articleId)`, `PendingBagActionService`, `AuthService` |
| Models | `products/models/*.models.ts` (`FabricDetail`, `FabricVariantView`) |
| Add to Bag | A guest's action is saved (`PendingBagActionService.save`, with `redirectTo: '/bag'`) and the user is sent to `/login`. After login it is replayed once (`resume()`). A signed-in user's item is added (same choice again = quantity + 1) and the page navigates to `/bag`. |

"Customisation" in this app means choosing the fabric colour (variant) and, in the bag, the article and quantity. Style options such as collar or cuff type are **Planned**; a `fit` choice exists only as a field of the measurement template.

### 9.5 Shopping Bag: `/bag`

| Item | Detail |
|---|---|
| Component | `shopping-bag/pages/shopping-bag/shopping-bag.page.ts` |
| UI | Lines (fabric + colour + article + quantity), select lines, choose a tailor or auto-assign, delivery address card, bill, Place Order |
| Services | `ShoppingBagService` (`getBagView`, `selectArticle`, `increment`, `decrement`, `changeVariant`, `addMoreItem`, `removeItem`, `restoreItem`), `ShoppingBagPricingService.getBillBreakdown()`, `TailorAssignmentService` (`toggleSelection`, `autoAssign`, `getAssignedTailors`), `OrderService.getCheckoutDraft()` |
| Storage | `tailor_app_bag` (`BagEntry[]`), `tailor_app_bag_tailors` (tailor per line) |
| Handlers | `onBookTailor` → `/tailors?assign=manual`; `onAutoAssignTailor` (rules in `tailors/auto-assign-rules.json`); `onPlaceOrder` → `/checkout/review` (only when the draft has no blocking issues) |

### 9.6 Tailor selection: `/tailors`

| Item | Detail |
|---|---|
| Component | `booking/pages/tailor-list/tailor-list.page.ts` |
| UI | Tailors sorted by distance from the delivery address, search, filters, delivery-date quotes |
| Services | `TailorService.getTailors(deliveryPoint)` (distance from `AddressService`), `TailorAssignmentService.getTailorQuotes()` / `assignTailor(tailorId)` |
| Data | `tailors/tailors.json`, `tailor-pricing.json`, `tailor-capacity.json`, `tailor-workload.json`, `settings/working-calendar.json`, `settings/workflow-settings.json`, `articles/article-stitching-master.json` |
| Next | `onPickTailor` → assign → `navigateBack('/bag')` |

### 9.7 Order Review and Confirmation: `/checkout/review`, `/orders/:id/confirmation`

| Item | Detail |
|---|---|
| Components | `checkout/pages/order-review/order-review.page.ts`, `checkout/pages/order-confirmation/order-confirmation.page.ts` |
| Services | `OrderService.getCheckoutDraft()`, `OrderService.placeOrder(draft, method)`, `PaymentService.getSettings()` / `initiatePayment()` |
| Data | `settings/payment-methods.json` (`online`, `cod`; `gateway.provider: null`) |
| Models | `CheckoutDraft`, `CheckoutItem`, `CheckoutTailor`, `CheckoutBilling`, `CheckoutIssue`, `Order` (`orders/models/order.models.ts`) |
| Handlers | `onConfirm` → `placeOrder` → `navigateRoot(['/orders', id, 'confirmation'])`; `onChangeTailor` / `onBack` → `/bag`. On the confirmation page, `onViewOrder` → `/orders/:id` and `onContinueShopping` → `/home`. |

### 9.8 My Orders: `/orders`

| Item | Detail |
|---|---|
| Component | `orders/pages/my-orders/my-orders.page.ts` |
| UI | Filter chips (all / active / history / cancelled), order cards with a status pill and a one-line measurement status |
| Services | `OrderService.getMyOrders()`, `OrderService.getStatusSettings()`, `MeasurementWorkflowService.workflowsOrEmpty()` |
| Data | `orders/orders.json` (server orders, empty seed) merged with `tailor_app_orders`; `settings/order-statuses.json` (labels, tones, categories) |
| Utils | `orders/utils/order-tracking.utils.ts` (`filterOrders`, `countByCategory`, `orderCardSummary`) |
| Next | `onViewDetails` → `/orders/:id` |

### 9.9 Order Details and tracking: `/orders/:id`

| Item | Detail |
|---|---|
| Component | `orders/pages/order-details/order-details.page.ts` with `app-order-measurements-panel` |
| UI | Status timeline (`orderTimeline`), items per tailor, delivery info, bill, payment, **Cancel order** (while `customerCancellable`), and a measurements panel per tailor |
| Services | `OrderService.getOrder`, `cancelOrder`; the panel uses `MeasurementWorkflowService.workflowsOfOrder(orderId)` |
| Next | The panel's item rows → `/orders/:id/measurements/:tailorOrderId/:itemId` |

### 9.10 Item measurements: `/orders/:id/measurements/:tailorOrderId/:itemId`

| Item | Detail |
|---|---|
| Component | `measurements/pages/item-measurements/item-measurements.page.ts` |
| UI | Method choice (reuse a saved set, or a staff visit), current version table, Approve, Request correction (reason + optional suggested values), version history with changes |
| Services | `MeasurementWorkflowService` (`getOrderWorkflow`, `chooseMethod`, `approve`, `requestCorrection`, `templates`), customer `MeasurementService.getMeasurements()` |
| Handlers | `onConfirmUseSaved`, `onConfirmVisit`, `onConfirmApprove`, `onStartCorrection`, `onSendCorrection`, `onManageSaved` → `/account/measurements` |

### 9.11 Delivery

The customer does not take any action for delivery. When the tailor reports `ready` → `out_for_delivery` → `delivered`, the customer's order status follows (see [§12](#12-order-management-and-business-logic)) and shows in Order Details, My Orders and notifications.

### How data passes between screens

Screens do not hand objects to each other. Each one re-reads the shared state from a root service, and URLs only carry ids:

- Bag lines: `ShoppingBagService`, persisted in `localStorage`.
- Tailor per line: `TailorAssignmentService`.
- Delivery address: `AddressService.selectedAddress$`.
- Checkout snapshot: `OrderService.getCheckoutDraft()`, a live combination of all of the above.
- Placed order: `OrderService.orders` signal plus the URL id.

---

## 10. Tailor-Side Workflow

The tailor portal is served by `TailorApi` (`features/tailor/data/tailor.api.ts`), which is either `MockTailorApi` or `HttpTailorApi`. Pages call it through these services:

| Service | Methods |
|---|---|
| `TailorOrderService` | `listGroup`, `getOrderDetail`, `accept`, `reject`, `reportProgress`, `listStaff`, `assignStaff`, `scheduleVisit`, `scheduleTrial`, `getOpenOrders`, `getWorkOrders` |
| `TailorAccountService` | `getProfile`, `getAvailability`, `updateAvailability`, `setOnline`, `getPriceList`, `updatePrice`, `getLookups` |
| `TailorDashboardService` | `getDashboard` |
| `TailorEarningsService` | `getSummary`, `getTransactions` |
| `TailorNotificationService` | `list`, `getUnreadCount`, `markRead`, `markAllRead` |

### Functionality matrix

| Functionality | Component | Service → API method | Data (mock) | Status |
|---|---|---|---|---|
| Login | `LoginPage` / `OtpPage` / `RoleSelectPage` | `AuthService` | `auth/login.json` | Implemented |
| Dashboard | `tailor-dashboard.page.ts` | `TailorDashboardService.getDashboard` (uses `buildTailorDashboard`) | `mock-api/tailor/orders.json` + device orders | Implemented |
| Online / offline toggle | dashboard `onToggleOnline` | `TailorAccountService.setOnline` → `updateAvailability` | MockDb over `tailors/tailor-capacity.json` | Implemented |
| Availability management | `tailor-availability.page.ts` | `updateAvailability` (validated by `availabilityErrors`) | same | Implemented |
| Pricing | `tailor-pricing.page.ts` | `updatePrice` → `updatePricing` (`priceErrors`: ₹100–₹50,000) | MockDb over `tailors/tailor-pricing.json` | Implemented |
| New order requests | `tailor-orders.page.ts` (tab `new`), dashboard | `listGroup('new')` | seed + orders placed on the device | Implemented |
| Accept order | order detail / list / dashboard `onAccept` | `accept` → `acceptOrder` | — | Implemented |
| Decline order | `app-reject-sheet` → `onConfirmDecline` | `reject` → `rejectOrder` (`rejectErrors`, reasons in `tailor/lookups.json`) | — | Implemented |
| Auto-expiry of unanswered requests | — | `respondBy` is set; nothing moves an order to `expired` | — | **Partial** |
| My Orders tabs | `tailor-orders.page.ts` | `TAILOR_ORDER_GROUPS`: new / measurements / active / completed / closed | — | Implemented |
| Measurement management | order detail (Measurement Management card) | `getMeasurementWorkflow` | `mock-api/measurements/*` | Implemented |
| Staff assignment | `app-visit-sheet` (mode `assign`) → `onAssign` | `assignStaff` → `assignMeasurementStaff` | `measurements/staff.json` | Implemented |
| Visit scheduling | `app-visit-sheet` (mode `visit`) → `onScheduleVisit` | `scheduleVisit` → `scheduleMeasurementVisit` (`visitErrors`) | `measurements/assignments.json` | Implemented |
| Measurement review | order detail (read-only versions) | workflow DTO | `measurements/records.json` | Implemented (the customer approves; the tailor only views) |
| Managing staff (add, deactivate) | — | `GET /tailor/staff` only | seed only | **Planned** |
| Start stitching | order detail / work `onAskProgress('in_progress')` | `reportProgress` → `updateOrderStatus` | — | Implemented; blocked (409) until every item is approved |
| Trial | `app-trial-sheet` → `onScheduleTrial` | `scheduleTrial` (`trialErrors`) | — | Implemented: schedule / reschedule |
| Trial outcome and alterations | — | — | — | **Planned**: there is no "trial done" or "alteration" status |
| Ready for delivery | `onAskProgress('ready')` | `updateOrderStatus` | — | Implemented |
| Out for delivery, Delivered | `onAskProgress(...)` | `updateOrderStatus`; delivering records an earning | `tailor/earnings/transactions.json` | Implemented |
| Work queue | `tailor-work.page.ts` | `getWorkOrders` (`groupWork`, `WORK_STEPS`) | — | Implemented |
| Earnings | `tailor-earnings.page.ts` | `getEarningsSummary`, `listTransactions` | `tailor/earnings/transactions.json` | Implemented (payouts are seed data only) |
| Notifications | `tailor-notifications.page.ts` | `listNotifications`, `markNotificationsRead` | `tailor/notifications.json` | Implemented (seed data) |

### Status update logic

These rules are in `features/tailor/utils/tailor-order.utils.ts` and `MockTailorApi`:

- **Accept**
  - Only from `requested`; otherwise 409.
  - `acceptanceIssue()` checks that the tailor is accepting orders. It also re-runs the delivery scheduler (`estimateDeliveries`) with the tailor's current capacity and workload. If the order no longer fits within `maxSchedulingDays`, the result is 409.
  - Accepting sets `accepted` and `acceptedAt`. It does **not** start stitching.
- **Decline**
  - Only from `requested`. Needs a valid reason code; the note is limited to 300 characters.
  - Declining sets `rejected` with `rejection`.
  - When every tailor of the customer's order has declined, `OrderService.recordTailorDecline()` cancels the customer order with the reason.
- **Progress**
  - Only the steps in `PROGRESS_TRANSITIONS` are allowed:
    - `accepted` → `in_progress`
    - `in_progress` and `trial_scheduled` → `ready`
    - `ready` → `out_for_delivery`
    - `out_for_delivery` → `delivered`
  - Moving to `in_progress` also needs `measurement.canStartStitching`.
- **Trial**
  - Only from `in_progress` or `trial_scheduled`. Sets `trial_scheduled` and `trial`.
- **Sync to the customer**
  - `MockTailorApi.save()` writes the tailor order. It then works out the customer order status with `customerStatusFromParts()`: the least advanced of all that order's tailors, mapped through `CUSTOMER_STATUS_FOR`.
  - It calls `OrderService.recordFulfilmentStatus()`, which only moves the order forward.

### Navigation

```
Dashboard ─┬─> /tailor/orders?tab=new ──> /tailor/orders/:id (accept / decline)
           ├─> /tailor/orders?tab=measurements ──> /tailor/orders/:id (assign staff, schedule visit)
           ├─> /tailor/work ──> /tailor/orders/:id (start stitching, trial, ready, deliver)
           └─> /tailor/menu ──> availability / pricing / notifications / switch to customer / logout
```

---

## 11. Measurement Management Architecture

The code is in `src/app/features/measurements/`:

| Folder | Contents |
|---|---|
| `models/measurement-workflow.models.ts` | Statuses, staff, assignment, visit, record, method choice, workflow and request DTOs |
| `utils/measurement-workflow.utils.ts` | Pure rules: templates, status derivation, validation, diffs, visits (unit-tested) |
| `data/measurement.api.ts` | Abstract `MeasurementApi`; its factory picks mock or HTTP |
| `data/mock-measurement.api.ts`, `data/http-measurement.api.ts` | The two implementations |
| `data/mock-measurement.store.ts` | Mock tables shared by the tailor, customer and staff mock APIs |
| `services/measurement-workflow.service.ts` | Facade used by the pages |
| `components/` | `measurement-form`, `measurement-record`, `measurement-history`, `order-measurements-panel`, `visit-sheet`, `workflow-steps` |
| `pages/` | `item-measurements` (customer), `staff-visits`, `staff-visit-detail`, `staff-measure` (staff) |

### A. Measurement templates

**Where:** `src/assets/mock-data/measurements/measurement-templates.json`. The model is `MeasurementTemplate` / `MeasurementField` in `features/customer/models/account.models.ts`.

```ts
interface MeasurementTemplate {
  templateId?: string;          // e.g. "shirt-v2"
  version?: number;             // default 1
  status?: 'active' | 'retired';
  articleId: string;            // → articles/articles.json id
  articleName: string;
  fields: MeasurementField[];
}
interface MeasurementField {
  id: string; label: string; hint: string;
  required: boolean;
  minIn: number; maxIn: number; // range in inches (converted for cm)
  type?: 'number' | 'choice';   // default number
  options?: string[];           // for choice
  group?: string;               // form section, e.g. "Upper body"
  // plus an example placeholder value
}
```

**Templates in the seed data.** `*` marks a required field.

| Template | Status | Fields |
|---|---|---|
| `shirt-v2` | active | neck\*, chest\*, waist\*, shoulder\*, sleeve\*, length\*, bicep, wrist, cuff, fit (choice) |
| `pant-v2` | active | waist\*, hip\*, thigh\*, knee\*, inseam\*, length\*, bottom |
| `kurta-v2` | active | neck, chest\*, waist\*, hip\*, shoulder\*, sleeve\*, length\* |
| `blouse-v1` | active | bust\*, underbust\*, waist\*, shoulder\*, sleeve\*, armhole\*, length\*, frontNeck, backNeck |
| `suit-v1` | active | chest\*, waist\*, hip\*, shoulder\*, sleeve\*, jacketLength\*, trouserWaist\*, trouserLength\* |
| `sherwani-v1` | active | neck\*, chest\*, waist\*, hip\*, shoulder\*, sleeve\*, length\* |
| `shirt-v1`, `pant-v1`, `kurta-v1` | retired | Kept so that old records can still be displayed |

Pant templates have no "outseam" field; the trouser length field is `length`.

**Article to template.**

- `currentTemplate(templates, articleId)` picks the **highest active version** for the article; new measurements always use it.
- `templateForRecord()` finds the exact template version an old record was taken with.
- Each record stores `templateId` and `templateVersion`.

**Dynamic form.** `components/measurement-form/measurement-form.component.ts` (`<app-measurement-form [template]>`):

- Builds sections with `groupFields()`.
- Shows an inch/cm switch, converting ranges and values.
- Uses number inputs with ranges, and option chips for `choice` fields.
- Shows required marks, notes, and the customer's suggested values during a correction.
- Outputs `draftSaved` and `submitted` (`SaveMeasurementsRequest`).

**Validation.** `recordInputErrors(template, input)` checks required fields, ranges (in the chosen unit) and valid choices. It runs in the form **and** again in `MockMeasurementApi` (422 with field errors).

**Units.** `MeasurementUnit = 'in' | 'cm'`. Ranges are stored in inches.

**Adding a template:** see [§17](#17-how-to-modify-and-extend-the-project). It is a JSON change only.

The customer's own saved-measurement page (`customer/pages/measurement-form`) uses the same templates (`MeasurementService.getCurrentTemplates()`), but with its own simpler form.

### B. Measurement staff workflow

| Step | Who | API (mock: `MockTailorApi` / `MockMeasurementApi`) | Rules |
|---|---|---|---|
| Assign staff (optionally with the first visit) | Tailor | `POST /tailor/orders/{id}/measurement-assignment` → `assignMeasurementStaff` | Order must be `accepted` with items still to measure; staff must be the tailor's and active |
| Schedule / reschedule visit | Tailor or staff | `POST /tailor/orders/{id}/measurement-visits` / `POST /staff/assignments/{id}/visits` | `visitErrors`: in the future, 8 AM–8 PM, within 30 days, not after the due date; note ≤ 300 characters. Rescheduling cancels the open visit (`withVisit`). |
| Confirm visit | Staff | `POST /staff/assignments/{id}/visit/confirm` | — |
| Start visit | Staff | `POST /staff/assignments/{id}/visit/start` | — |
| Save draft | Staff | `PUT /staff/assignments/{id}/items/{itemId}/measurements` | Draft is never shown to the customer |
| Submit | Staff | `POST …/measurements/submit` | Full validation; creates a **new version** with `approval_pending`; the assignment is completed when all items are submitted |

The staff screens are:

- `staff-visits` (tabs: Upcoming / Assigned / Submitted)
- `staff-visit-detail` (call, map link, visit actions, items)
- `staff-measure` (the form)

**Access restrictions**

- `staffGuard` protects the routes.
- The mock API returns 403 unless the user is acting as staff, and 404 for an assignment of another staff member.
- `StaffAssignmentDto` contains only the customer's name and phone, the address and the items. It has no prices.

### C. Customer approval and correction

| Item | Behaviour |
|---|---|
| Submitted | The record has `status: 'approval_pending'` and `customerApproval.status: 'pending'`. The customer sees **Approve** / **Request correction**. |
| Approve | `POST /measurements/records/{id}/approve`. Only the latest version can be approved; an older one returns 409. |
| Correction | `POST /measurements/records/{id}/correction` with `reason` (required, 300 characters max, validated by `correctionErrors`) and optional `requestedValues` (range-checked). The record becomes `correction_requested`. The next visit is marked `purpose: 'correction'`. |
| Versioning | Every submission is a new `OrderMeasurementRecordDto` (`version` 1, 2, …). Old versions are never edited. |
| History | `components/measurement-history` lists all versions; `measurement-record` highlights changes with `versionDiff()` ("was 25 in"). |
| Re-approval | The new version goes back to `approval_pending`, and the customer approves again. |
| Stitching check | `allApproved(items)` → `canStartStitching`. `MockTailorApi.updateOrderStatus` refuses `in_progress` with 409 until it is true, and the UI disables the button. |

**Item status:** `itemStatus()` derives it from the latest version, the draft and the assignment's visits.

```
pending → staff_assigned → visit_scheduled → in_progress → approval_pending → approved
                                                        ↘ correction_requested → (new visit) → approval_pending
```

**Order status:** `orderMeasurementStatus()` gives the order the status of its **least advanced** item.

### D. Saved measurements (reuse)

**Implemented.**

- **Saved sets.** Customers manage them at `/account/measurements`:
  - Service: `features/customer/services/measurement.service.ts`.
  - Storage: `localStorage['tailor_app_measurements']`.
- **Reuse.** On the item measurements page the customer can choose `method: 'saved'` with a `savedProfileId`. This is allowed only while the order is `requested` or `accepted` (`METHOD_ORDER_STATUSES`).
- **Compatibility.** `compatibleProfiles()` offers only saved sets that fill **every required field of the current template**; an incompatible set returns 422.
- **Result.** The set is copied into an **approved** record with `source: 'saved_profile'`. The saved set itself is not changed. After this, choosing "visit" for that item returns 409.

Gap: the mock measurement API reads the customer's saved sets directly from `localStorage`. A real backend needs a saved-measurements API (**Planned**).

---

## 12. Order Management and Business Logic

### Three statuses per tailor order

A customer order (`Order`) can be split across several tailors. Each tailor's part is a **tailor order** (`TailorOrderDto`), which has three independent statuses:

| Status | Type | Source | Meaning |
|---|---|---|---|
| Order status | `TailorOrderStatus` (`status`) | stored | Acceptance and fulfilment: `requested`, `accepted`, `rejected`, `expired`, `in_progress`, `trial_scheduled`, `ready`, `out_for_delivery`, `delivered`, `cancelled` |
| Measurement status | `MeasurementStatus` (`measurement.status`) | derived (`MockMeasurementStore.decorate`) | `pending` … `approved` (see §11) |
| Stitching status | `StitchingStatus` | derived (`stitchingStatusOf`) | `not_started`, `in_progress`, `trial`, `ready`, `out_for_delivery`, `delivered`, `cancelled` |

The customer's `Order.status` (`OrderStatus`) is a separate, customer-facing status. It is driven by the tailor statuses. Its labels are in `settings/order-statuses.json`.

### Lifecycle

| Status (label) | Trigger | Responsible | Next status |
|---|---|---|---|
| Order placed: `payment_pending` (online) | `placeOrder` with method `online` | `OrderService.placeOrder` / `buildOrder` | Stays here (no payment gateway; see §19) |
| Order placed: `confirmed`, label "Awaiting Acceptance" (COD) | `placeOrder` with method `cod` | `OrderService` | `processing` or `cancelled` |
| Awaiting tailor acceptance (tailor: `requested`) | Order becomes visible to the tailor (`deviceOrders` skips `payment_pending`) | `MockTailorApi.fromCustomerOrder` | `accepted` / `rejected` / `cancelled` |
| Accepted (tailor: `accepted` → customer: `processing`, label "Accepted") | Tailor accepts | `MockTailorApi.acceptOrder` + `acceptanceIssue` | stays `accepted` while measuring; then `in_progress` |
| Declined (tailor: `rejected`) | Tailor declines with a reason | `MockTailorApi.rejectOrder` | Customer order `cancelled` once **all** its tailors declined (`recordTailorDecline`) |
| Expired (tailor: `expired`) | — | Nothing sets it (`respondBy` is only informational) | **Partial / Planned** |
| Measurement Pending / Staff Assigned / Visit Scheduled / Measurement In Progress | Assignment and visits | `assignMeasurementStaff`, `scheduleMeasurementVisit`, staff `startVisit` | Measurement status only |
| Measurement Submitted / Customer Approval Pending (`approval_pending`) | Staff submits | `MockMeasurementApi.submitMeasurements` | `approved` / `correction_requested` |
| Correction requested | Customer requests a correction | `requestCorrection` | New visit → new version → `approval_pending` |
| Measurement Approved | Customer approves (or reuses a saved set) | `approveRecord`, `chooseMethod('saved')` | Allows stitching when all items are approved |
| Stitching In Progress (tailor: `in_progress` → customer: `stitching`) | Tailor "Start stitching" | `updateOrderStatus` (requires `canStartStitching`) | `trial_scheduled` / `ready` |
| Trial (tailor: `trial_scheduled` → customer: `trial`) | Tailor schedules the trial | `scheduleTrial` | `ready` |
| Trial correction / alterations | — | — | **Planned** |
| Ready for Delivery (`ready`) | Tailor | `updateOrderStatus` | `out_for_delivery` |
| Out for Delivery (`out_for_delivery`) | Tailor | `updateOrderStatus` | `delivered` |
| Delivered (`delivered`) | Tailor | `updateOrderStatus` (+ earning, `deliveredAt`) | — |
| Completed (`completed`) | — | Defined in `OrderStatus` and JSON; nothing sets it | **Planned** |
| Cancelled (`cancelled`) | Customer while `customerCancellable` (`payment_pending`, `confirmed`, `processing`); or all tailors decline | `OrderService.cancelOrder` / `recordTailorDecline`; the tailor side reflects it (`withCustomerCancellation`) for `requested` / `accepted` | — |

### Business rules

- **Order creation.** `OrderService.placeOrder(draft, method)`:
  1. Re-validates with `confirmationIssues()` (address, tailors, availability, prices, payment method enabled).
  2. Builds a frozen snapshot with `buildOrder()`.
  3. Saves it to `tailor_app_orders`.
  4. Removes the ordered lines from the bag.
  5. Uses an idempotency key (`checkoutKey()`), so the same checkout submitted twice returns the same order.
- **IDs.**

  | ID | Format | Created by |
  |---|---|---|
  | Order id | `ord_<uuid>` (`newUuid()`) | `placeOrder` |
  | Order number | `TA-XXXXXXXX` (`orderNumberFrom`) | `placeOrder` |
  | Tailor order id (mock, device orders) | `tord_dev_<uuid>_<tailorId>` (`deviceOrderId`) | `MockTailorApi` |
  | Order item id | `cartItemId` = the bag line id | Bag |
  | Assignment id | `masg_<…>` | Mock measurement store |

- **Customer and tailor link.**
  - `Order.items[].tailorId` and `Order.tailors[]` (one entry per tailor, each with its `deliveryDate`).
  - `TailorOrderDto.orderId` points back to the customer order.
- **Price calculation.**
  - Implemented in `features/shopping-bag/utils/bag-pricing.utils.ts`, behind `ShoppingBagPricingService`:
    - Fabric total = fabric unit price × quantity.
    - Stitching total = the tailor's active price for the article (`tailor-pricing.json`), or else the article's standard price (`article-stitching-master.json`). An inactive tailor price means the tailor does not stitch that article, so there is no charge.
    - Grand total = item totals + delivery + handling (`bag/bag-charges.json`).
  - JSON money values are integer paise (`…Minor`) and are converted with `shared/utils/money.utils.ts`.
- **Availability and capacity.**
  - At checkout and in tailor quotes, `DeliveryScheduleService.estimate()` / `estimateDeliveries()` use tailor capacity (working days, daily hours, accepting orders), workload (pending hours), the working calendar (holidays, leaves), stitching hours per article and `workflow-settings.json`.
  - At acceptance, `acceptanceIssue()` re-runs the same check.
- **Delivery date.**
  - Each tailor part gets a `deliveryDate` at checkout. It includes trial days, a buffer and `measurementLeadWorkingDays`.
  - The tailor order's `dueDate` comes from it.
  - `expectedDeliveryFor()` re-estimates the date in the workflow view while measurements are pending.
- **Stitching eligibility.** `canStartStitching` (all items approved) is enforced in the UI and the API.
- **Persistence.**

  | Data | Where |
  |---|---|
  | Customer orders | `tailor_app_orders` |
  | Tailor-side changes, measurement records, assignments | `tailor_app_mock_db` (MockDb tables keyed by JSON file path) |

  The backend will replace all of this.

---

## 13. Data Flow and State Management

### Approach

- **No global store library** (no NgRx). State lives in root services.
- **Signals** hold component state and some service state:
  - `AuthService.session` and `currentUser`.
  - `OrderService.orders` and `ShoppingBagService.entries` (both via `toSignal`).
  - `ShoppingBagService.itemCount`.
- **RxJS** carries everything that is loaded:
  - `BehaviorSubject` holds mutable lists (`orders$`, bag entries, assignments, `MockDb.state$`).
  - `combineLatest` derives views (checkout draft, bill, workflows).
  - `shareReplay` caches JSON loads.
- **Persistence**: `localStorage` only (no `sessionStorage`). `shared/utils/local-store.utils.ts` (`readStore`, `writeStore`) reads and writes safely.

| `localStorage` key | Owner |
|---|---|
| `tailor_app_session` | `AuthService` |
| `tailor_app_bag` | `ShoppingBagService` |
| `tailor_app_bag_tailors` | `TailorAssignmentService` |
| `tailor_app_pending_bag_action` | `PendingBagActionService` |
| `tailor_app_orders` | `OrderService` |
| `tailor_app_addresses` | `AddressService` |
| `tailor_app_measurements` | customer `MeasurementService` (also read by `MockMeasurementApi`) |
| `tailor_app_preferences` | `PreferencesService` |
| `tailor_app_notifications_read` | `NotificationService` |
| `tailor_app_support_tickets` | `SupportService` |
| `tailor_app_mock_db` | `MockDb` (mock backend writes) |
| `tailor_app_mock_api_scenario` | `MockApi` (optional failure scenario) |

### The mock backend

| Piece | What it does |
|---|---|
| `MockDataService.load(path, empty)` | Reads `assets/mock-data/<path>`, caches it, and lays MockDb writes over it. On error it returns `empty` so the page shows its empty state. Used by the customer catalog, tailors and settings. |
| `MockApi` | Reads `assets/mock-api` response envelopes (`fixture`, `table`), builds `ok` / `page` / `error` / `invalid` envelopes, and adds latency and failure scenarios. `sendData` unwraps the envelope with the same `readEnvelope()` the HTTP client uses. |
| `MockDb` | Whole-record writes by table and id, stored in `tailor_app_mock_db`. Shared, so a tailor's change (going offline, a new price) is seen by the customer pages. |

### Example 1: Customer places an order

```
OrderReviewPage.onConfirm()
 → OrderService.placeOrder(draft, method)
    → PaymentService.getSettings() → confirmationIssues()     (validation)
    → buildOrder() → Order { id: ord_…, status: confirmed|payment_pending }
    → localStorage tailor_app_orders  (orders$ BehaviorSubject → orders signal)
    → ShoppingBagService.removeItem() for each ordered line
 → PaymentService.initiatePayment()  (COD: not_required; online: gateway_not_configured)
 → /orders/:id/confirmation
Later, on the tailor side:
 TailorOrderService.listGroup('new') → MockTailorApi.listOrders()
    → allOrders() = mock-api/tailor/orders.json (+MockDb) + deviceOrders()
         deviceOrders(): OrderService.orders() → one TailorOrderDto per tailor (skips payment_pending)
    → decorate() adds the measurement summary
 → "New Requests" tab
```

### Example 2: Staff submits measurements

```
StaffMeasurePage → <app-measurement-form> (submitted output)
 → onConfirmSubmit() → MeasurementWorkflowService.submit(assignmentId, itemId, request)
 → MeasurementApi (MockMeasurementApi.submitMeasurements)
    → role/ownership check → recordInputErrors() (422 on failure)
    → new OrderMeasurementRecordDto { version: n+1, status: approval_pending }
    → MockMeasurementStore.saveRecord() → MockDb (measurements/records.json table)
    → assignment completed when every item is submitted
Customer:
 OrderDetailsPage → <app-order-measurements-panel> → workflowsOfOrder()
 → ItemMeasurementsPage → approve() / requestCorrection()
 → Notifications: NotificationService builds "measurement" notifications from the workflows
Tailor:
 getMeasurementWorkflow() → canStartStitching → Start stitching enabled
```

### Customer ↔ tailor data link (mock)

There is no server, so the link runs through shared code on the same device:

- **Customer → tailor:** `MockTailorApi` reads `OrderService.orders()`.
- **Tailor → customer:** `MockTailorApi` writes back through `OrderService.recordFulfilmentStatus()` and `recordTailorDecline()`.
- **Shared measurements:** both sides read the same `MockMeasurementStore`.

A customer and a tailor therefore only see each other's orders when they use the **same browser profile**.

---

## 14. JSON, Models and API Architecture

### Mock data reference

`assets/mock-data/` holds plain JSON tables read with `MockDataService`. `assets/mock-api/` holds response envelopes read with `MockApi`.

| File / Entity | Purpose | Used by | Related service |
|---|---|---|---|
| `mock-data/articles/articles.json` | Articles (`art_shirt`, `art_pant`, `art_kurta`, `art_blouse`, `art_suit`, `art_sherwani`) | Home, articles | `ArticleService` |
| `mock-data/articles/article-stitching-master.json` | Standard stitching price and hours per article | Pricing, scheduling | `StitchingMasterService` |
| `mock-data/fabric/fabrics.json` | Fabrics (`articleId`, `categoryId`, `priceMinor`) | Articles, details, bag | `FabricService` |
| `mock-data/fabric/fabric-variants.json`, `fabric-images.json` | Colours per fabric, images per colour | Details, bag | `FabricService`, `ArticleService` |
| `mock-data/fabric/fabric-categories.json` | Filter categories | Articles, fabric list | `FabricCategoryService` |
| `mock-data/fabric/premium-fabrics.json` | Fabric list page items | `/fabrics` | `FabricService` |
| `mock-data/home/home-data.json` | Banners, services, top fabric/tailor ids | Home | `HomeService` |
| `mock-data/tailors/tailors.json` | Tailor directory (coordinates, service radius) | Tailor list, checkout | `TailorService` |
| `mock-data/tailors/tailor-pricing.json` | Price per tailor and article | Bag bill, tailor pricing | `TailorService`, `MockTailorApi` |
| `mock-data/tailors/tailor-capacity.json`, `tailor-workload.json` | Capacity, working days, pending hours | Scheduling, availability | `DeliveryScheduleService`, `MockTailorApi` |
| `mock-data/tailors/auto-assign-rules.json` | Default tailor per article | Auto-assign | `TailorAssignmentService` |
| `mock-data/settings/working-calendar.json`, `workflow-settings.json` | Holidays, leaves, scheduling constants | Delivery dates | `DeliveryScheduleService` |
| `mock-data/settings/order-statuses.json` | Status labels, tones, categories, cancellable flags, payment statuses | My Orders, details | `OrderService.getStatusSettings` |
| `mock-data/settings/payment-methods.json` | Payment methods, gateway (`provider: null`) | Review | `PaymentService` |
| `mock-data/settings/app-preferences.json` | Languages, notification categories | Settings | `PreferencesService` |
| `mock-data/settings/location-settings.json` | Geolocation and reverse-geocoding settings | Addresses | `AddressService` |
| `mock-data/bag/bag-charges.json` | Delivery and handling charges | Bill | `ShoppingBagService` |
| `mock-data/orders/orders.json` | Server orders (empty seed) | My Orders | `OrderService` |
| `mock-data/user/addresses.json` | Seed address | Address book | `AddressService` |
| `mock-data/measurements/measurement-templates.json` | Measurement templates | Forms | `MeasurementService`, `MeasurementWorkflowService` |
| `mock-data/auth/login.json` | Mock login configuration | Login | `MockAuthApi` |
| `mock-data/legal/legal-documents.json`, `support/help-center.json` | Static content | Account pages | `SupportService` |
| `mock-api/tailor/me.json`, `lookups.json`, `orders.json`, `notifications.json`, `earnings/transactions.json` | Tailor portal server data | Tailor pages | `MockTailorApi` |
| `mock-api/measurements/staff.json`, `assignments.json`, `records.json`, `method-choices.json` | Measurement workflow tables | Measurement pages | `MockMeasurementStore` |
| `mock-api/errors/*.json` | Error envelope templates (400–500) | Mock errors | `MockApi` |

### Main models

| Model | File |
|---|---|
| `Order`, `OrderStatus`, `CheckoutDraft`, `CheckoutItem`, `CheckoutTailor`, `PaymentStatus` | `features/orders/models/order.models.ts` |
| `TailorOrderDto`, `TailorOrderStatus`, `TailorOrderItemDto`, request DTOs, earnings, notifications | `features/tailor/models/tailor-portal.models.ts` |
| `MeasurementStatus`, `StitchingStatus`, `MeasurementStaffDto`, `MeasurementAssignmentDto`, `MeasurementVisitDto`, `OrderMeasurementRecordDto`, `OrderWorkflowDto`, `StaffAssignmentDto` | `features/measurements/models/measurement-workflow.models.ts` |
| `MeasurementTemplate`, `MeasurementField`, `MeasurementProfile`, `NotificationCategory` | `features/customer/models/account.models.ts` |
| `BagEntry`, `BagLine`, `BagCharges` | `features/shopping-bag/models/bag.models.ts` |
| Scheduling (`TailorCapacity`, `WorkflowSettings`, `SchedulingContext`) | `features/booking/models/stitching-schedule.models.ts` |
| API envelope, `ApiError`, `Page`, `Pagination` | `core/api/api.models.ts` |
| Catalog DTOs and mapping | `core/api/api.dto.ts`, `core/api/api-mappers.ts` |

### Entity relationships

```mermaid
erDiagram
  ARTICLE ||--o{ FABRIC : "fabric.articleId"
  FABRIC ||--o{ FABRIC_VARIANT : "variant.fabricId"
  FABRIC_VARIANT ||--o{ FABRIC_IMAGE : "image.variantId"
  ARTICLE ||--o{ MEASUREMENT_TEMPLATE : "template.articleId (versions)"
  TAILOR ||--o{ TAILOR_PRICING : "tailorId + articleId"
  ORDER ||--|{ ORDER_ITEM : "items[] (cartItemId, articleId, tailorId)"
  ORDER ||--|{ TAILOR_ORDER : "tailorOrder.orderId (one per tailor)"
  TAILOR_ORDER ||--o| MEASUREMENT_ASSIGNMENT : "tailorOrderId"
  MEASUREMENT_STAFF ||--o{ MEASUREMENT_ASSIGNMENT : "staffId"
  MEASUREMENT_ASSIGNMENT ||--o{ VISIT : "visits[]"
  ORDER_ITEM ||--o{ MEASUREMENT_RECORD : "orderItemId (versions)"
  MEASUREMENT_TEMPLATE ||--o{ MEASUREMENT_RECORD : "templateId + templateVersion"
```

### API

**Response envelope** (`core/api/api.models.ts`):

- Success: `{ success: true, status, message, data, pagination?, meta }`.
- Failure: `{ success: false, status, message, error: { code, details? }, meta }`.

**Errors.** `ApiClient` (`core/api/api-client.service.ts`) unwraps the envelope and turns every failure (envelope, HTTP error, timeout, offline) into an `ApiError(status, code, message, fieldErrors)`.

**Data conventions** (documented in `docs/project-analysis/API_CONTRACTS.md`):

- Opaque string ids.
- Money in integer minor units (`…Minor` + `currency`).
- ISO 8601 UTC timestamps and `yyyy-MM-dd` dates.

**Endpoints** defined in `core/api/api-endpoints.ts`:

| Group | Endpoints |
|---|---|
| `auth` | `POST /auth/otp`, `POST /auth/otp/verify`, `PUT /auth/session/role` |
| `tailor` | `/tailor/me`, `/tailor/me/availability`, `/tailor/me/pricing[/{articleId}]`, `/tailor/lookups`, `/tailor/orders[/{id}]`, `…/accept`, `…/reject`, `…/status`, `…/trial`, `/tailor/staff`, `…/measurement-workflow`, `…/measurement-assignment`, `…/measurement-visits`, `/tailor/earnings/summary`, `/tailor/earnings/transactions`, `/tailor/notifications`, `/tailor/notifications/read` |
| `measurements` (customer) | `/measurements/orders[/{tailorOrderId}]`, `…/items/{itemId}/method`, `/measurements/records/{id}/approve`, `/measurements/records/{id}/correction` |
| `staff` | `/staff/assignments[/{id}]`, `…/visits`, `…/visit/confirm`, `…/visit/start`, `…/items/{itemId}/measurements[/submit]` |

Request and response shapes are the DTOs in the model files above, and are described in `API_CONTRACTS.md`.

### Mock or backend?

| Area | `dataSource: 'http'` | Otherwise |
|---|---|---|
| Auth | `HttpAuthApi` | `MockAuthApi` |
| Tailor portal | `HttpTailorApi` | `MockTailorApi` |
| Measurement workflow | `HttpMeasurementApi` | `MockMeasurementApi` |
| Catalog, tailors, settings, home, templates | — (**always** `MockDataService`) | JSON |
| Bag, orders, addresses, saved measurements, preferences, notifications, support tickets | — (**always** `localStorage` + JSON) | — |

The services mention future endpoints in comments (for example `POST /api/v1/orders`, `GET /api/v1/me/orders`), but these are **not** in `api-endpoints.ts` and are not implemented.

---

## 15. UI Component Architecture

### Shared building blocks

| Component / asset | Where | Use |
|---|---|---|
| `app-icon` | `shared/components/app-icon` | All icons (wraps ionicons by name) |
| `app-confirm-dialog` | `shared/components/confirm-dialog` | Confirmation for irreversible actions (logout, deletes, approve / submit measurements, tailor progress steps). Render it with `@if`. Order cancel on Order Details uses its own inline confirmation. |
| `money` pipe | `shared/pipes/money.pipe.ts` | Rupee formatting |
| `_page.scss` | `shared/styles` | Top bar, cards, buttons (checkout-style pages) |
| `_account.scss` | `shared/styles` | List rows, form fields, chips, switches, empty/error states |
| `_status.scss` | `shared/styles` | Status pills; tones come from `order-statuses.json` (`info`, `progress`, `warning`, `success`, `danger`) |
| `_tailor.scss` | `shared/styles` | Tailor portal sections, tiles, order cards, bottom sheets (`.t-sheet`) |
| Design tokens | `src/theme/variables.scss` | `--app-color-*`, `--font-body`, `--app-shadow-card` |
| Load state | `shared/utils/load-state.utils.ts` | Loading / error / data handling for pages |

### Feature components

| Component | Feature | Use |
|---|---|---|
| `app-delivery-address-picker` | customer | Home header address dropdown |
| `app-delivery-address-card` | customer | Address card in the bag and the review |
| `app-tailor-order-card` | tailor | Order card with status and measurement label (lists, dashboard) |
| `app-tailor-tab-bar` | tailor | Tailor bottom navigation |
| `app-reject-sheet` | tailor | Decline bottom sheet (reason + note) |
| `app-trial-sheet` | tailor | Trial scheduling sheet |
| `app-visit-sheet` | measurements | Assign staff / schedule visit sheet (tailor and staff) |
| `app-measurement-form` | measurements | Template-driven measurement form |
| `app-measurement-record` | measurements | One version as a table, with changes |
| `app-measurement-history` | measurements | All versions |
| `app-order-measurements-panel` | measurements | Customer order details: per-tailor progress |
| `app-workflow-steps` | measurements | Step tracker (accepted → measured → approved → stitching …) |

### Patterns

- **Pages** are standalone components with an `IonContent` and their own top bar (there is no shared header component).
- **Modals and dialogs** are not `ion-modal`. They are in-page bottom sheets (`.t-sheet` + backdrop, closed with Escape) and `app-confirm-dialog`, shown with `@if`.
- **Responsive layout:** single-column, mobile-first. Layouts must work at 320 px width.

### Reusing components on a new screen

1. Import the standalone component into the page's `imports` array.
2. Use `@use` for the shared style partials you need in the page `.scss`.
3. Show loading and error states with the same classes as nearby pages.
4. Use `app-confirm-dialog` for destructive actions.

---

## 16. End-to-End Workflow Diagrams

### Application startup

```mermaid
flowchart LR
  A[src/index.html] --> B[src/main.ts<br/>bootstrapApplication]
  B --> C[AppComponent<br/>ion-app + ion-router-outlet]
  C --> D{Router<br/>app.routes.ts}
  D -->|''| E[/login/]
  E --> F[/otp/ → AuthService.verifyOtp<br/>session in localStorage/]
  F -->|pending Add to Bag| G[Item added → /bag]
  F --> H[/select-role/ → selectRole]
  H -->|customer| I[/home/ customerAreaGuard]
  H -->|tailor| J[/tailor/dashboard/ tailorGuard]
  H -->|staff| K[/staff/visits/ staffGuard]
  E -->|Skip| I
```

### Customer order flow

```mermaid
flowchart LR
  L[Login or guest] --> H[Home]
  H --> A[Articles / Fabrics]
  A --> D[Fabric details<br/>colour + Add to Bag]
  D --> B[Shopping Bag<br/>article, quantity]
  B --> T[Tailor selection<br/>or auto-assign]
  T --> B
  B --> R[Order Review<br/>address + payment]
  R --> C[Order Confirmation]
  C --> O[My Orders / Order Details]
  O --> M[Item measurements<br/>approve / correct]
```

### Tailor order flow

```mermaid
flowchart LR
  N[New request<br/>requested] -->|accept + capacity check| A[accepted]
  N -->|decline + reason| X[rejected]
  N -.->|not implemented| E[expired]
  A --> M[Measurement management<br/>assign staff, schedule visit]
  M --> AP{All items approved?}
  AP -->|no| M
  AP -->|yes| S[Start stitching<br/>in_progress]
  S --> TR[Trial<br/>trial_scheduled]
  S --> RD[ready]
  TR --> RD
  RD --> OD[out_for_delivery]
  OD --> DL[delivered]
  TR -.->|planned| ALT[Trial alterations]
```

### Measurement flow

```mermaid
flowchart TD
  ACC[Tailor accepted] --> CH{Customer method}
  CH -->|compatible saved set| APS[Approved copy<br/>source: saved_profile]
  CH -->|visit| AS[Tailor assigns staff]
  AS --> VS[Visit scheduled]
  VS --> ST[Staff confirms / starts visit]
  ST --> FM[Dynamic form<br/>template, validation, draft]
  FM --> SUB[Submit → version n<br/>approval_pending]
  SUB --> CA{Customer}
  CA -->|approve| OK[approved]
  CA -->|request correction| COR[correction_requested]
  COR --> VS
  OK --> ALL{All items approved?}
  APS --> ALL
  ALL -->|yes| STITCH[Stitching allowed]
```

---

## 17. How to Modify and Extend the Project

| Task | Where |
|---|---|
| Add a screen | Create `src/app/features/<feature>/pages/<name>/<name>.page.ts` (+ `.html`, `.scss`, `.spec.ts`) as a standalone component, following a nearby page. The schematics are set up for standalone pages with scss (`angular.json` → `schematics`). |
| Add a route | `src/app/app.routes.ts`: add `{ path, canActivate: [<guard>], loadComponent: () => import(...) }`. Choose the guard by role (`customerAreaGuard`, `authGuard`, `tailorGuard`, `staffGuard`). Put specific paths before broader ones (for example `articles/:id/fabrics/:fabricId` before `articles/:id`). |
| Add an article | `assets/mock-data/articles/articles.json` + `articles/article-stitching-master.json` (standard price and hours) + `tailors/tailor-pricing.json` (per tailor, optional) + `tailors/auto-assign-rules.json` + a measurement template. Then run `npm run validate:mock-data`. |
| Add a fabric | `fabric/fabrics.json` (`articleId`, `categoryId`, `priceMinor`) + `fabric/fabric-variants.json` (one `isDefault`) + `fabric/fabric-images.json` + image files in `src/assets/images/`. Optionally add it to `premium-fabrics.json` / `home-data.json`. |
| Add or change a measurement template | `assets/mock-data/measurements/measurement-templates.json`. To change an existing article, add a **new version** (`templateId: "<article>-v<n+1>"`, `version: n+1`, `status: "active"`) and set the old one to `retired`; old records keep their version. No code change is needed. |
| Change order status labels, categories or cancellability | `assets/mock-data/settings/order-statuses.json` |
| Add a status | Customer: `OrderStatus` in `orders/models/order.models.ts` + `order-statuses.json` + `order-tracking.utils.ts`. Tailor: `TailorOrderStatus` / `TAILOR_ORDER_STATUSES` in `tailor-portal.models.ts`, `TAILOR_STATUS_INFO`, `TAILOR_ORDER_GROUPS`, `PROGRESS_TRANSITIONS`, `CUSTOMER_STATUS_FOR` / `CUSTOMER_STAGE_RANK` in `tailor-order.utils.ts`, and `stitchingStatusOf` in `measurement-workflow.utils.ts`. |
| Change price calculation | `features/shopping-bag/utils/bag-pricing.utils.ts` (formulas), `ShoppingBagPricingService` (sources), `bag/bag-charges.json` (charges). Keep all formulas in the utils; components only display them. |
| Change delivery-date rules | `features/booking/utils/delivery-schedule.utils.ts` + `settings/workflow-settings.json` / `working-calendar.json` |
| Add a service | `features/<feature>/services/<name>.service.ts` with `@Injectable({ providedIn: 'root' })`. For backend data, add a data source triple in `data/`: an abstract class with a `useFactory` that switches on `API_CONFIG.dataSource`, plus a `Mock…` and an `Http…` implementation (see `tailor.api.ts`). |
| Update mock JSON | Edit the files under `src/assets/mock-data` or `mock-api`, run `npm run validate:mock-data`, and clear `tailor_app_mock_db` in the browser if old writes hide your change. |
| Integrate the backend | 1) Implement the endpoints in `API_CONTRACTS.md`. 2) Set `dataSource: 'http'` and `baseUrl` in `environment.prod.ts` (and `environment.ts` for local work). 3) Add HTTP data sources for the areas that are still mock-only (catalog, orders, addresses, saved measurements, notifications), and add their paths to `api-endpoints.ts`. 4) Remove the `MOCK BACKEND ONLY` bridges (`OrderService.recordFulfilmentStatus` / `recordTailorDecline`). |
| Change the customer UI | `features/{home,products,shopping-bag,booking,checkout,orders,customer}/pages`, plus `measurements/pages/item-measurements` and `measurements/components/order-measurements-panel` |
| Change the tailor UI | `features/tailor/pages` and `features/tailor/components`, styles in `shared/styles/_tailor.scss` |
| Change the staff UI | `features/measurements/pages/staff-*`, styles in `measurements/pages/_staff.scss` |
| Add validation | Write a pure function in the feature's `utils/` returning `ApiFieldError[]` (see `visitErrors`, `rejectErrors`, `recordInputErrors`). Call it in the form **and** in the mock API so both reject the same input, and add a spec. |
| Update shared components | `src/app/shared/components/*`, `shared/styles/*`. Check every page that uses them (search for the selector or the `@use`). |

---

## 18. Build, Testing and Deployment

### Commands

| Purpose | Command | Notes |
|---|---|---|
| Development server | `npm start` | `ng serve`, development configuration |
| Production build | `npm run build` | Output in `www/` (`angular.json` → `outputPath.base`) with hashed file names. Budgets: initial bundle warning 2 MB / error 5 MB; component style warning 20 kB / error 35 kB. |
| CI build | `npx ng build --configuration production,ci` | The `ci` configuration only turns off progress output |
| Lint | `npm run lint` | angular-eslint + typescript-eslint (`eslint.config.js`) |
| Unit tests | `npm test -- --watch=false` | Vitest through `@angular/build:unit-test`, jsdom, setup in `src/test-setup.ts` |
| Mock data check | `npm run validate:mock-data` | ids, references, money, booleans, dates, images |
| E2E tests | — | **No e2e framework** is configured in the project |
| Android / iOS | — | **Not configured** (see [§4](#4-how-to-run-the-application)) |
| Deployment | — | No deployment configuration in the repo. `www/` is a static site; the server must fall back to `index.html` for deep links such as `/orders/123`. |

### Test structure

- There are 60 `*.spec.ts` files next to the code they test. They cover the core (auth, guards, API mappers, mock data) and all features; most are in customer, products, shopping-bag, orders and booking.
- Shared fixtures are in `src/app/testing/`:
  - `mock-api-fixtures.ts`: an HTTP stub over the real JSON, plus `setTestSession`.
  - `mock-catalog.ts`, `mock-checkout.ts`, `mock-tailors.ts`, `mock-schedule.ts`.
- Rule-heavy code is tested as pure functions (`*.utils.spec.ts`). The mock APIs are tested as fake servers, for example `measurements/data/mock-measurement.api.spec.ts`.
- Some tests deliberately simulate failed JSON loads, so the test output shows "Failed to load mock data" lines. These are expected and are not failures.

### Environment-specific configuration

- Production builds replace `environment.ts` with `environment.prod.ts`.
- Both files currently set `dataSource: 'mock'`.

### Pre-deployment checks

1. `npm run lint`
2. `npm test -- --watch=false`
3. `npm run validate:mock-data`
4. `npm run build` (no budget errors)
5. Set `environment.prod.ts` → `api.dataSource`/`baseUrl` for the target backend, and review the gaps in [§19](#19-technical-audit-and-known-issues) first. With `'http'`, only auth, the tailor portal and measurements switch to the backend.

---

## 19. Technical Audit and Known Issues

These are findings only; nothing has been changed.

### Critical: blocks production use

| # | Finding | Evidence |
|---|---|---|
| C1 | **Customer orders never reach a backend.** Orders, the bag, addresses and saved measurements live only in `localStorage`. There is no Orders API data source and no order endpoints in `api-endpoints.ts`. With `dataSource: 'http'`, the tailor portal would read orders from the server, but the app never creates them there. | `orders/services/order.service.ts` (header comment "Orders are kept in localStorage until the Orders API exists"); `core/api/api-endpoints.ts` |
| C2 | **Online-payment orders never reach a tailor.** No gateway is configured, so online orders stay `payment_pending`, and the mock tailor API skips `payment_pending` orders. Only Cash on Delivery orders are fulfilled. | `assets/mock-data/settings/payment-methods.json` (`"provider": null`); `payments/services/payment.service.ts` `initiatePayment`; `tailor/data/mock-tailor.api.ts` `deviceOrders()` |
| C3 | **Customer ↔ tailor sync only works on one device.** The tailor side builds requests from `OrderService.orders()` and writes progress back through `OrderService.recordFulfilmentStatus()` and `recordTailorDecline()`, both marked "MOCK BACKEND ONLY". Measurement reuse reads the customer's `tailor_app_measurements` directly. | `tailor/data/mock-tailor.api.ts` (`allOrders`, `deviceOrders`, `save`); `measurements/data/mock-measurement.api.ts` |
| C4 | **No session refresh or global 401 handling.** `refreshToken` is stored but never used. The interceptor does not react to 401, so an expired token on an API call shows an error message instead of returning the user to login. Expiry is only checked by the guards (`isAuthenticated()`). | `core/auth/auth.service.ts`; `core/api/api-auth.interceptor.ts` |

### Incomplete workflows

| # | Finding | Evidence |
|---|---|---|
| W1 | Unanswered requests never expire. `respondBy` is set and `expired` is handled in the UI, but no code sets `expired`. | `mock-tailor.api.ts` (`respondBy`); search for `'expired'` |
| W2 | `completed` customer status is defined but never set. | `orders/models/order.models.ts`, `order-statuses.json` |
| W3 | Trial outcome and alterations are not modelled. A trial can only be scheduled, then the order goes to `ready`. | `tailor-order.utils.ts` `PROGRESS_TRANSITIONS` |
| W4 | When a tailor declines, the order is not reassigned to another tailor. The customer is only notified, and the order is cancelled when all tailors decline. | `mock-tailor.api.ts` `notifyCustomerOfDecline` |
| W5 | Tailors cannot manage staff (only a list endpoint and seed data). | `api-endpoints.ts` (`tailor.staff`), `mock-api/measurements/staff.json` |
| W6 | No registration. Login works only for accounts known to the mock config or the backend. | `core/auth/data/mock-auth.api.ts` |
| W7 | The wishlist toggle on fabric details is local UI state only. | `products/pages/article-details/article-details.page.ts` `toggleWishlist` |
| W8 | Notifications are in-app only, built from the order and workflow data. There are no push or SMS notifications. | `customer/services/notification.service.ts` (header) |
| W9 | Native apps are not set up: no platforms, starter `appId`, and the Capacitor plugins are installed but not imported. | `capacitor.config.ts`, `package.json`; only `geolocation.service.ts` mentions Capacitor (in a comment) |

### Hard-coded values

| Value | Location |
|---|---|
| Visit window 8 AM–8 PM, 30 days ahead; note and reason limit of 300 characters | `measurements/utils/measurement-workflow.utils.ts` (`visitErrors`, `VISIT_MAX_DAYS_AHEAD`, `NOTE_MAX`). These are client constants, not per-tailor settings. |
| Price limits ₹100–₹50,000, note length 300 | `tailor/utils/tailor-order.utils.ts` (`PRICE_MIN_MINOR`, `PRICE_MAX_MINOR`, `NOTE_MAX_LENGTH`) |
| Default due date 7 days after the order when no delivery date exists | `mock-tailor.api.ts` `fromCustomerOrder` |
| Default tailor working hours `10:00–19:00` | `mock-tailor.api.ts` `DEFAULT_HOURS` |
| A test mobile number used as a default and a hint | `core/auth/auth.service.ts` (`_pendingMobile`), `auth/pages/login/login.page.ts` (`testMobileHint`) |
| Reverse geocoding calls the public Nominatim service directly from the browser (usage-policy and rate limits apply) | `settings/location-settings.json` |

### Duplication and consistency (optional improvements)

| # | Finding | Evidence |
|---|---|---|
| D1 | `StatusTone` type is declared twice. | `orders/models/order.models.ts:84`, `tailor/utils/tailor-order.utils.ts:23` |
| D2 | The `'tailor_app_session'` key is repeated as a literal in five source files. | `auth.service.ts`, `api-auth.interceptor.ts`, `mock-auth.api.ts`, `mock-tailor.api.ts`, `mock-measurement.api.ts` |
| D3 | Two components share the selector `app-measurement-form`: the customer's saved-measurement **page** and the template-driven **component**. There is no conflict today (the page is only routed), but importing both into one template would fail to compile. | `customer/pages/measurement-form/measurement-form.page.ts:22`, `measurements/components/measurement-form/measurement-form.component.ts:13` |
| D4 | Two measurement forms exist: the saved-set form page and the workflow form component. They share templates but not the form code. | same files |
| D5 | The customer bottom tab bar is repeated in four page templates, each with its own `onSelectTab()`. The tailor portal uses a shared `app-tailor-tab-bar`. | `home`, `fabric-list`, `articles`, `tailor-list` pages |
| D6 | Navigation is mixed: `Router.navigate` in some pages and `NavController` in others, so page animations differ. | `home.page.ts`, `fabric-list.page.ts`, `articles.page.ts`, `tailor-list.page.ts` |
| D7 | `package.json` still has starter metadata (`author: "Ionic Framework"`, `description: "An Ionic project"`). | `package.json` |

### Routing notes

- Unknown URLs redirect to `/login` even for signed-in users. The login page does not send a signed-in user on to their role's home.
- `/account/legal/:id` has no guard (public), which is intended for legal pages.

### Data consistency

- **MockDb writes override the seed JSON** for changed records. After editing seed files, clear `tailor_app_mock_db` or the old writes win.
- **My Orders shows a merged list.** It combines server orders (`orders/orders.json`, empty) with local orders; the copy changed last wins (`mergeOrders`).
- **Guest orders are possible in principle.** The bag and checkout routes are not login-guarded, and `placeOrder` stores `userId: null` without a session. In practice the bag can only be filled after login. If such an order existed, My Orders would show it only while signed out (`getMyOrders` filters by `userId`).
