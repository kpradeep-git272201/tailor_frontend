# Fresh Testing Data Cleanup Report

Date: 12 Dec 2026 · Scope: local development / mock data only. The app has no real database here (`environment.api.dataSource = 'mock'`); no remote API or production data was touched.

**Result:** the app starts with no orders, measurements, assignments, requests or notifications. Every master-data file and test account is unchanged. A dev-only page, **`/dev/reset-data`**, clears a device again at any time.

## How to start fresh testing

1. Run the development build (`ng serve`).
2. Open **`http://localhost:4200/dev/reset-data`**. It shows what will be cleared and what is kept, with record counts.
3. Tap **Clear test data**, type `RESET`, and confirm. The app clears the data, reloads and shows a summary.
4. Tap **Start fresh testing (log in)**.

The page has no route in production or with the real API, and it never runs by itself.

## 1. Data sources inspected

| Source | Where | Kind |
|---|---|---|
| Master JSON (catalogue, prices, templates, guides, settings, login) | `src/assets/mock-data/**` | Read-only fixtures served to the app |
| Mock API JSON (tailor portal, measurements, errors) | `src/assets/mock-api/**` | Seed tables of the mock backend |
| Mock backend write layer | `localStorage['tailor_app_mock_db']` | Per-table records laid over the seed files |
| Customer device data | `localStorage['tailor_app_*']` (12 keys) | Session, orders, bag, addresses, saved measurements, notifications read state, support tickets, preferences, mock scenario |
| sessionStorage | — | Not used by the app (the reset page uses one key for its summary; it is removed when the summary is read) |
| IndexedDB | — | Not used |
| Capacitor Preferences / Ionic Storage | — | Not installed (only `@capacitor/app`, `core`, `haptics`, `keyboard`, `status-bar`) |
| Unit-test fixtures | `src/app/testing/mock-api-fixtures.ts` | Imported the seed JSON directly |

**Relationships:**
- Customer `Order` (localStorage) ↔ tailor order (`tord_…`, `mock-api/tailor/orders.json` + `api/tailor/orders.json` table).
- The tailor order links to measurement assignments, records, method choices, re-measurement and reschedule requests, partner requests, status history and notifications (all keyed by `tailorOrderId`). Earnings transactions and tailor notifications reference tailor orders.
- Transactional records reference master data (articles, fabrics, tailors, staff, templates). Master data never references transactional records.
- So the transactional data is cleared as a whole, and master data stays.

## 2. Master data identified and preserved (unchanged — no diff under `src/assets/mock-data`)

| Master data | File | Records |
|---|---|---|
| Articles (Shirt, Pant, Kurta, Blouse, Suit, Sherwani) | `articles/articles.json` | 6 |
| Article stitching price master | `articles/article-stitching-master.json` | 6 |
| Fabrics / categories / variants / images / premium | `fabric/*.json` | 11 / 6 / 11 / 12 / 6 |
| Colours | part of `fabric/fabric-variants.json` | (in 11 variants) |
| Tailors, tailor stitching prices, capacity, workload, auto-assign rules | `tailors/*.json` | 4, 24, 4, 4, 6 rules |
| Measurement templates (article-wise field definitions) | `measurements/measurement-templates.json` | 9 |
| Measurement guide (reference SVG figures + marks) | `measurements/measurement-guides.json` | 2 figures, 22 marks |
| Order statuses, workflow settings, working calendar, payment methods, location settings, app preferences | `settings/*.json` | 13 statuses, 3 holidays, 2 payment methods |
| Bag charges, home feed, help centre, legal | `bag/`, `home/`, `support/`, `legal/` | 8 FAQs, 2 legal documents |
| Roles, login accounts, mock OTP | `auth/roles.json`, `auth/login.json` | 5 accounts, OTP `123456` |
| Tailor lookups (decline reasons, trial locations), tailor account | `mock-api/tailor/lookups.json`, `me.json` | — |
| Measurement staff (baseline) and partner companies | `mock-api/measurements/staff.json`, `partner-companies.json` | 6 staff, 2 companies |
| Error envelopes | `mock-api/errors/*.json` | 7 |

Note: "Jeans, T-Shirt, Lehenga" (named in the request) do not exist in the catalogue, so there was nothing to preserve for them.

## 3. Transactional data identified and cleaned

### 3a. Seed files shipped with the app (before → after)

| Category | File (`src/assets/mock-api/`) | Before | After |
|---|---|---|---|
| Tailor orders | `tailor/orders.json` | 14: requested 3, accepted 1, in progress 2, trial scheduled 1, ready 1, out for delivery 1, delivered 3, declined 1, cancelled 1 | 0 |
| ↳ order items / status-history entries / trials | (inside orders) | 14 / 48 / 2 | 0 |
| Measurement records (versions + approvals) | `measurements/records.json` | 8 (all approved) | 0 |
| Staff assignments / visits | `measurements/assignments.json` | 1 / 1 | 0 |
| Tailor notifications | `tailor/notifications.json` | 6 | 0 |
| Earnings / payment transactions | `tailor/earnings/transactions.json` | 4 | 0 |
| Method choices, partner requests, re-measurement + reschedule requests, measurement status history, measurement notifications | `measurements/*.json` | 0 (already empty) | 0 |
| Customer server orders | `mock-data/orders/orders.json` | 0 (already empty) | 0 |

**Total removed from the shipped seeds: 33 top-level records** (14 + 8 + 1 + 6 + 4).

The sample records were **not deleted from the repository**. They were moved with `git mv` to `src/app/testing/fixtures/mock-api/`, because the unit tests rely on them. These copies are test-only: they are imported by `mock-api-fixtures.ts` and not served or bundled. The app copies now hold the same response envelope with `data: []`.

### 3b. Device storage (`localStorage`) — cleared by `/dev/reset-data`

| Key / table | Content | Action |
|---|---|---|
| `tailor_app_session` | Signed-in session | Removed (logs out) |
| `tailor_app_orders` | Customer orders with status history | Removed |
| `tailor_app_bag`, `tailor_app_bag_tailors`, `tailor_app_pending_bag_action` | Bag items, chosen tailors, guest bag action | Removed |
| `tailor_app_addresses` | Addresses added during testing | Removed (the seed address of the test customer stays) |
| `tailor_app_measurements` | Saved measurement profiles | Removed |
| `tailor_app_notifications_read` | Customer notification read state | Removed |
| `tailor_app_support_tickets` | Support tickets | Removed |
| `tailor_app_mock_db` tables `api/tailor/orders.json`, `api/tailor/earnings/transactions.json`, `api/tailor/notifications.json` | Tailor order writes (accept/decline, lifecycle, trial, alteration, delivery), earnings, notifications | Removed |
| `tailor_app_mock_db` tables `api/measurements/assignments.json`, `records.json`, `method-choices.json`, `remeasurement-requests.json`, `partner-requests.json`, `status-history.json`, `notifications.json` | Assignments, visits, measurement versions, approvals, re-measurement/reschedule, partner requests, history, notifications | Removed |
| `tailor_app_mock_db` table `api/measurements/staff.json` | Staff added or edited during testing | Removed (the 6 baseline staff come back from the seed) |
| `tailor_app_mock_db` tables `api/auth/users.json`, `api/tailor/profiles.json`, `api/tailor/shops.json`, `api/tailor/accounts.json`, `api/media/images.json`, `tailors/tailors.json` (added with tailor registration) | Sign-ups and role registrations, registered tailor profiles, shops, accounts, uploaded-image metadata, their public directory rows | Only rows flagged `selfRegistered` are removed; seed rows and edits of the seed tailor are kept |
| `tailor_app_mock_db` tables `tailors/tailor-pricing.json`, `tailors/tailor-capacity.json` | Prices / capacity of tailors registered on the device | Removed for those tailors only |
| IndexedDB `tailor_app_media` | Uploaded image files | The files of the removed uploads are deleted |

Counts depend on each device; the page shows them before and after (example from the verification run: 13 records → 0).

## 4. Test accounts preserved (development only)

| Mobile | Roles | Identity |
|---|---|---|
| 9999999999 | CUSTOMER + TAILOR | `usr_tailor_99999`, tailor `tailor_rajesh` (Master Rajesh) |
| 7777777777 | MEASUREMENT_STAFF | Ravi Kumar, `staff_ravi`, employerType `tailor`, employerId `tailor_rajesh` |
| 6666666666 | MEASUREMENT_STAFF | Suresh Yadav (Rajesh's second staff member, used for reassignment) |
| 8888888888 | CUSTOMER | Priya Sharma (second customer; can register as tailor on the same account) |
| 9444444444 / 9454545454 | Partner admin | MeasureRight / FitPro (measurement companies) |
| 9333333333 / 9222222222 / 9111111111 | MEASUREMENT_STAFF (partner) | Kavita, Imran, Neha |

Any other valid number (10 digits, starting with 6–9) can now sign up in development and register as customer or tailor; those accounts are device data and are removed by the reset. See `TAILOR_REGISTRATION_AND_PROFILE_WORKFLOW.md`.

OTP **`123456`**. Test login works only when `environment.api.testLogin` is `true` (development). The production build sets it to `false` and the mock login returns 403.

## 5. Storage locations cleaned

- `src/assets/mock-api/` transactional seed files (emptied; samples moved to test fixtures).
- Device `localStorage`: the 9 transactional keys and the 11 transactional mock-db tables listed above, via `/dev/reset-data`.
- IndexedDB `tailor_app_media` (mock image uploads, added with tailor registration): the files of the removed uploads.
- Not cleared: sessionStorage and Capacitor Preferences are not used by the app.

## 6. Files modified

| File | Change |
|---|---|
| `src/assets/mock-api/tailor/orders.json`, `tailor/notifications.json`, `tailor/earnings/transactions.json`, `measurements/assignments.json`, `measurements/records.json` | Emptied (`data: []`, pagination 0 items) |
| `src/app/testing/fixtures/mock-api/**` (new, moved) | The previous sample data, for unit tests only |
| `src/app/testing/mock-api-fixtures.ts` | Imports the moved samples |
| `src/app/core/dev/dev-data-reset.service.ts` (new) | Reset rules: transactional keys/tables, preserved keys, preview, reset, dev-only check |
| `src/app/core/dev/dev-data-reset.service.spec.ts` (new) | Tests: preview changes nothing, reset keeps preferences and master edits, unavailable in production |
| `src/app/features/dev/pages/reset-data/*` (new) | `/dev/reset-data` page (preview, type-RESET confirmation, summary) |
| `src/app/app.routes.ts` | `dev/reset-data` route with `canMatch` = mock data **and** test login (no route in production) |
| `scripts/validate-mock-data.mjs`, `package.json` | `--test-fixtures` mode; `npm run validate:mock-data` validates the app data and the test samples |
| `docs/TAILOR_APP_DEVELOPER_GUIDE.md`, `docs/ORDER_MEASUREMENT_WORKFLOW_DOCUMENTATION.md` | Point to the reset page and the empty seeds |

No business logic, UI screens (other than the new dev page) or master files were changed.

## 7. Records deleted by category

See 3a (shipped seeds: tailor orders 14, measurement records 8, assignments 1, tailor notifications 6, earnings transactions 4) and 3b (device data, counted per device by the reset page).

## 8. Master data verification

- `git diff` shows **no change** under `src/assets/mock-data/`.
- `npm run validate:mock-data` passes for the app data (6 articles, 6 categories, 11 fabrics, 11 variants, 12 images, 6 premium fabrics, 4 tailors, 24 tailor prices, 6 stitching standards, 9 measurement templates, 13 order statuses, 5 login accounts, 6 staff; 0 tailor orders / records / assignments / transactions / notifications). It also passes for the unit-test samples.
- Browser check of the served files: articles 6, fabrics 11, categories 6, variants 11, stitching master 6, tailor prices 24, templates 9, guide figures 2 and marks 22, order statuses 13, login accounts 5, staff 6.

## 9. Application functionality verification

- **Unit tests:** 554 / 554 passed (63 files), including the new reset spec. The existing tests run on the moved sample data unchanged.
- **Type checks:** `tsc` for app and specs, no errors. **Lint:** all files pass.
- **Browser (headless Chrome, development build, mobile viewport): 17 / 17 checks passed**, no console errors, no off-site requests.
  - Master files served with the counts above; transactional seeds empty.
  - Stale device data seeded, then `/dev/reset-data` previews 13 records. The Clear button stays disabled until `RESET` is typed. After the reload the summary shows "13 records removed".
  - Transactional keys and tables are gone; preferences and a tailor price edit are kept.
  - Fabric listing (guest), article listing and article details work.
  - 9999999999 + OTP 123456 → Role Selection (Customer, Tailor). Bag empty, My Orders empty.
  - Tailor: dashboard New Requests 0, all order tabs empty, notifications empty.
  - 7777777777 + OTP → Staff Dashboard with 0 / 0 / 0 / 0; employer `tailor` / `tailor_rajesh`.
- The production lock (`testLogin` false → no route, no test login) is covered by unit tests. A production build was not run in the browser because it needs the real backend.

## 10. Data intentionally preserved

- **User preferences** (`tailor_app_preferences`) and the **mock error-scenario switch**: settings, not test data.
- **Master/configuration edits in `tailor_app_mock_db`** (tailor prices, availability/capacity, online status, partner company edits): treated as master data, per "never delete stitching price master records". To return to the shipped prices too, clear site data in the browser's DevTools.
- **The test customer's seed address** (`mock-data/user/addresses.json`, 1 record): a baseline fixture that keeps checkout usable without setup.
- **Baseline staff and partner fixtures** (6 staff, 2 companies): required test identities.
- **Tailor workload seed** (`tailors/tailor-workload.json`, pending hours per tailor): capacity-planning configuration used for delivery estimates.

## 11. Cleanup limitations

- The reset works per browser/device: each browser profile or phone used for testing needs its own `/dev/reset-data` run (localStorage is per device).
- On a native (Capacitor) build, open the same route inside the app's web view in a development build.
- The real backend (`dataSource: 'http'`) is out of scope: the page does not exist there, and server data must be reset on the server with its own confirmed procedure.
- The sample data now lives only in the unit-test fixtures. To demo with sample orders, create them through the app (place an order as the customer, then accept it as the tailor).
