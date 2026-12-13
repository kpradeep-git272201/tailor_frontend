# Tailor Registration, Profile Setup and Shop Management

How a new user becomes a tailor: login with a new number → choose **Tailor** → five-step profile setup → submit → Tailor Dashboard. The same profile feeds the customer-side tailor list. Everything runs on the mock backend today. Each API is a contract the Spring Boot backend implements (section 12).

## 1. Audit of what existed before

| Area | Before | Now |
|---|---|---|
| Login with a new number | Refused: only the test numbers in `auth/login.json` could log in (422) | Any valid Indian mobile (10 digits, 6–9) signs up after OTP. The account starts **without roles**. Development only (`testLogin`) |
| Role selection | Tailor was greyed out unless the account held the role | Customer and Tailor are always offered. Selecting one the account does not hold registers it on the server (`POST /auth/roles`), then: Customer → Home; Tailor → profile setup (or the dashboard when the profile is complete) |
| Tailor profile / shop records | None. The tailor's public data was the static directory row (`tailors/tailors.json`), the account was `tailor/me.json` (one seed tailor) | `tailor/profiles.json`, `tailor/shops.json`, `tailor/accounts.json` (mock tables), with statuses |
| Image upload | Only the customer profile photo (`ProfileService.preparePhoto`): cropped to a data URL in the session. Not reused, because it stores Base64 | New `MediaApi` (multipart upload contract). The mock keeps files in IndexedDB and returns `mock-media://<id>`. Records hold `{ id, url }` only |
| Current location | `AddressService.detectCurrentLocation()` (device position + reverse geocoding) | **Reused** by the address step |
| Tailor dashboard / menu | Name and photo from the directory row | Also the shop name, logo, profile completeness card, **Edit profile**, and a **Shop profile** row in the menu |
| Tailor portal access (`MockTailorApi.guard`) | Only the user in `tailor/me.json` | That user **or** any account in `tailor/accounts.json` (shared helper `mockTailorAccounts`). Staff management and the measurement store use the same lookup |
| Customer tailor list | Photo, name, specialty, rating | Plus the shop name and logo, **New** instead of a 0 rating, and **View shop** (description, hours, photos) |

No package was added. Camera capture uses the HTML `capture` attribute on file inputs (gallery or camera on phones). Capacitor Camera is not installed.

## 2. Flow

```
Login (mobile) → OTP
  ├─ number unknown           → account created, roles [] → Select role
  │     ├─ Customer           → POST /auth/roles {customer} → Home
  │     └─ Tailor             → POST /auth/roles {tailor} → /tailor/register (profile setup)
  ├─ one role                 → that role's home
  │     └─ tailor             → dashboard if COMPLETED, else /tailor/register at the saved step
  └─ several roles            → Select role (Tailor shows "Finish your tailor profile…" while incomplete)

Never: OTP → /tailor/register without an explicit "Continue as Tailor".
/login while signed in → back to the user's home (refresh / restart keep the state).

/tailor/register  (signed in, acting as tailor, profile not COMPLETED)
  1 Personal → 2 Shop → 3 Address & location → 4 Photos → 5 Review
  Next       = validate this step + PUT draft (IN_PROGRESS, currentStep)
  Save draft and finish later = PUT draft → Select role
  Submit     = POST submit → COMPLETED, TAILOR role, tailor account, directory row
             → session updated → active role tailor → /tailor/dashboard
```

Resume: the next login of a tailor with an incomplete profile, or **Continue as Tailor** / **Switch to Tailor**, opens `/tailor/register` with the draft at its saved step.

## 3. Roles and authentication

- **One identity per mobile number.** The mock server finds the account by number (`resolveAccount`). A new number gets the id `usr_<mobile>` once (`auth/users.json`). Later logins resolve to the same row, and the same applies to staff-invited numbers.
- **Roles come from the server.** The client never adds a role itself:
  - **CUSTOMER:** `POST /auth/roles {role: customer}`.
  - **TAILOR:** `POST /auth/roles {tailor}` when the user chooses **Continue as Tailor** (or **Register as Tailor** in the customer menu). This starts onboarding only: the profile stays NOT_STARTED / IN_PROGRESS, and the tailor portal API stays closed ("No tailor account is linked to this user.") until `POST /tailor-profile/me/submit` passes full validation and creates the tailor account. Staff / partner via `POST /auth/roles` → 403. Idempotent: no duplicate user or role.
  - **Staff / company:** from employers, as before.
- **Customer + Tailor:** a customer who submits a tailor profile keeps the same user id and gains `tailor`. Select role then offers both. The customer menu's **Register as Tailor** row becomes **Switch to Tailor**.
- **Own profile only.** The profile endpoints have no id in the path: the server uses the token's user. Uploaded images are owned by the uploader. A profile can only reference images its user uploaded for that purpose, or images already on the record. Any other id → 422.
- **Guards**:

| Guard | Route(s) | Rule |
|---|---|---|
| `tailorRegisterGuard` | `/tailor/register` | Guests → `/login`. Not acting as tailor → the user's home (`/select-role` with no role chosen, `/home` for a customer). A completed profile → `/tailor/dashboard` |
| `guestOnlyGuard` (new) | `/login` | Signed in → the user's home (role selection when no role is active) |
| `tailorGuard` (existing) + `tailorProfileCompleteGuard` (new) | all `/tailor/*` pages incl. staff | Must act as tailor. A profile that is not COMPLETED → `/tailor/register` (never the dashboard). If the profile cannot be loaded, the page opens and shows its own error |
| `tailorGuard` | `/tailor/profile` (edit) | Acting as tailor |

## 4. Form fields

| Step | Field | Required | Rules |
|---|---|---|---|
| Personal | Full name | ✔ | 2–60 characters, letters / spaces / `.'-` |
| | Mobile | — | From login, read-only |
| | Email | optional | Valid format. Private (not shown to customers) |
| | Gender | optional | Female / Male / Other / Prefer not to say. Private |
| Shop | Shop name | ✔ | 2–60 |
| | About your shop | ✔ | 20–500 |
| | Shop phone | optional | 10 digits starting 6–9, stored E.164 |
| | Experience (years) | optional | Whole number 0–60 |
| | Opening hours | optional | Toggle. Opens before closes |
| Address | Use current location | optional | Fills the coordinates. Empty fields are filled from the address lookup (road → address, area → locality, city, PIN, state if in the list) |
| | Shop address, Area / locality, City | ✔ | 5–120 / ≤ 60 / ≤ 60 |
| | State | ✔ | From `settings/india-states.json` (36 states / UTs) |
| | PIN code | ✔ | 6 digits, not starting with 0 |
| Photos | Profile picture | ✔ | Circle preview |
| | Shop logo | optional | Square preview |
| | Shop photos | optional | Up to 8, grid with remove |

Rules live in `tailor-profile.utils.ts` and are shared by the page and the mock server. A **draft** checks only filled fields. **Submit and edit** check every required field.

## 5. Image upload architecture

```
<input type=file accept=jpeg,png,webp [capture=user|environment]>
  → imageFileError (type JPG/PNG/WebP, ≤ 5 MB, not empty)       shared/utils/image.utils.ts
  → resizeImage (canvas JPEG 0.85; profile/logo 512 px square, gallery 1280 px)
  → MediaApi.upload(blob, purpose, fileName)                     core/media/media.api.ts
       HTTP:  POST /media/images (multipart: file, purpose) → MediaImageDto { id, url, … }
       Mock:  same checks → file in IndexedDB `tailor_app_media` → metadata row in media/images.json
              url = mock-media://<id>
  → the form keeps only the id. The profile/shop records store ImageRef { id, url }
  → pages show images with `url | mediaUrl | async` (https/asset URLs as they are; mock-media:// from IndexedDB)
```

- Replace = upload a new image and point the field at it. Remove = clear the reference.
- Errors are shown under the photo: wrong type, too large, unreadable image, upload failure.
- For S3, the backend stores the object and returns a CDN/S3 URL. Nothing changes in the app.
- Images that are no longer referenced stay in storage. Cleaning them up is backend work (section 12).

## 6. Status and completion rules

| Status | When |
|---|---|
| `NOT_STARTED` | No profile (GET returns status only) |
| `IN_PROGRESS` | A draft was saved. No TAILOR role yet |
| `COMPLETED` | Submit passed full validation: profile + shop saved, `tailorId` and tailor account created, TAILOR role granted, directory row published |
| `SUBMITTED`, `REJECTED` | Reserved for a future verification step. Not used, because there is no approval process |

- One profile and one shop per user, with fixed ids (`tprof_<userId>`, `shop_<userId>`). Drafts and edits update the same rows.
- A draft cannot be saved on a COMPLETED profile (409). Changes then go through `PUT /tailor-profile/me`.
- Submit on a COMPLETED profile → 409. `PUT /tailor-profile/me` before completion → 409.
- New tailor account: `tacc_<suffix>`, status `active`. Commission and payout schedule come from `tailor/registration-settings.json` (platform defaults, not hard-coded).
- **Completeness** (dashboard card): required details 60 %. The other 40 % is split evenly across 7 optional details: logo, shop photos, opening hours, experience, map location, shop phone, email. The card lists what is missing and links to **Edit profile**.

## 7. Tailor Dashboard and edit

- The dashboard header shows the profile picture, full name, the shop logo with the shop name, and rating (**New** when there are no reviews) · location.
- The card shows "Shop profile N% complete" (or "complete") and an **Edit profile** button.
- The tailor menu has a **Shop profile** row. The summary shows the shop name.
- `/tailor/profile` opens the same five-step form in edit mode:
  - steps can be tapped in any order;
  - **Save changes now** is available on every step, and **Save changes** on Review;
  - saving updates the same profile, shop and directory row, then returns to the dashboard;
  - the dashboard refreshes through `TailorProfileService.changes$`.
- New tailors have no stitching prices. They set them in the existing **Stitching prices** page. Until then the customer quote shows "Not offered", as it does for any tailor without prices. Pricing logic is unchanged.

## 8. Customer-side public profile

The directory row is written on submit and on every edit by `toDirectoryTailor`:

- **From the profile:**
  - name, profile picture;
  - shop name, description, logo URL and photo URLs;
  - location "Locality, City", coordinates;
  - experience, opening hours;
  - shop phone (E.164, may be empty).
- **Kept from an existing row (marketplace data):** rating, review count, badge, availability, service radius, specialty, createdAt.
- **New tailors start with:** rating 0, 0 reviews, badge **New**, `available_today`.
- **Never published:** email, gender, login mobile number, user id, staff.

The tailor list, home, order review and order details show tailor photos through the `mediaUrl` pipe. Selection and booking are unchanged: the new tailor is a normal directory row.

## 9. JSON structure

| File | Kind | Content |
|---|---|---|
| `mock-api/auth/users.json` | list envelope, empty seed | Users created on sign-up, and role registrations of existing accounts. Rows override seed accounts by id |
| `mock-api/tailor/profiles.json` | list envelope | `TailorProfileDto`. Seed: Master Rajesh (COMPLETED) |
| `mock-api/tailor/shops.json` | list envelope | `TailorShopDto`. Seed: Rajesh Tailors |
| `mock-api/tailor/accounts.json` | list envelope, empty seed | `TailorAccountDto` of registered tailors (the seed tailor stays in `me.json`) |
| `mock-api/tailor/registration-settings.json` | envelope | `{ commissionRateBps, payoutSchedule }` for new tailor accounts |
| `mock-api/media/images.json` | list envelope, empty seed | `MediaImageDto` (metadata only) |
| `mock-data/settings/india-states.json` | master data | 36 states / union territories |
| `mock-data/tailors/tailors.json` | existing | Directory. Registered tailors are added as mock-db rows with optional `shopName`, `shopDescription`, `shopLogoUrl`, `shopImageUrls`, `openingHours` |

```jsonc
// tailor/profiles.json → data[]
{ "id": "tprof_usr_9123456780", "userId": "usr_9123456780", "tailorId": "tailor_9123456780", "shopId": "shop_usr_9123456780",
  "fullName": "Meena Devi", "mobileNumber": "9123456780", "countryCode": "+91", "email": null, "gender": "female",
  "profileImage": { "id": "img_…", "url": "mock-media://img_…" }, "profileStatus": "COMPLETED", "isProfileComplete": true,
  "currentStep": "review", "submittedAt": "…Z", "createdAt": "…Z", "updatedAt": "…Z" }
// tailor/shops.json → data[]
{ "id": "shop_usr_9123456780", "profileId": "tprof_usr_9123456780", "tailorId": "tailor_9123456780",
  "shopName": "Meena Stitch House", "description": "…", "logo": { "id": "img_…", "url": "…" }, "images": [ { "id": "…", "url": "…" } ],
  "addressLine": "14 Station Road", "locality": "Civil Lines", "city": "Agra", "state": "Uttar Pradesh", "pinCode": "282002",
  "coordinates": { "latitude": 27.2046, "longitude": 78.0098 }, "contactNumber": "+919123400000", "experienceYears": 9,
  "openingHours": { "open": "10:00", "close": "19:00" }, "createdAt": "…Z", "updatedAt": "…Z" }
```

`selfRegistered: true` marks rows created on the device (mock only). The dev reset removes those rows. `npm run validate:mock-data` checks:
- one profile per user;
- shop links;
- COMPLETED profiles have a directory tailor and a tailor login;
- states come from the list;
- PIN and E.164 formats;
- image references are `{ id, url }` and never `data:` URLs.

## 10. Services and models

| File | Role |
|---|---|
| `features/tailor/models/tailor-profile.models.ts` | Statuses, steps, `TailorProfileDto`, `TailorShopDto`, `TailorProfileStateDto`, `TailorProfileInput`, request/response types |
| `features/tailor/utils/tailor-profile.utils.ts` | Steps, limits, validation (`tailorProfileErrors`), step mapping, completeness, `inputOf`, `toDirectoryTailor` |
| `features/tailor/data/tailor-profile.api.ts` | Abstract `TailorProfileApi` + `HttpTailorProfileApi` (picked by `environment.api.dataSource`) |
| `features/tailor/data/mock-tailor-profile.api.ts` | Mock server rules (section 6), image ownership, role grant, directory publish |
| `features/tailor/data/mock-tailor-accounts.ts` | Seed + registered tailor accounts, for every mock server that needs the caller's tailor account |
| `features/tailor/services/tailor-profile.service.ts` | Page-level contract: `getMine` (cached per user), `saveDraft`, `submit` (also updates the session and switches to tailor), `update`, `uploadImage` (check + resize + upload), `getStates`, `changes$` |
| `features/tailor/guards/tailor-profile.guard.ts` | `tailorRegisterGuard`, `tailorProfileCompleteGuard` |
| `features/tailor/pages/tailor-profile-setup/*` | The five-step page (register and edit modes) |
| `features/tailor/components/image-field/*` | Photo slot: preview, Gallery / Camera, Replace, Remove, error |
| `core/media/*` | `MediaApi` (+ HTTP), `MockMediaApi`, `MockMediaStore` (IndexedDB), `MediaUrlPipe`, models |
| `shared/utils/image.utils.ts` | `imageFileError`, `resizeImage` |
| `core/auth/*` | `registerRole` (API + service), `applyServerUser`, `isNewAccount`. The mock auth signs up new numbers. `grantRole` / users table in `mock-user-directory.ts` |
| `features/booking/models/tailor.models.ts` | Optional public shop fields on `Tailor` / `TailorDto` |
| `core/dev/dev-data-reset.service.ts` | Also removes registrations made on the device (rows flagged `selfRegistered`, their prices/capacity, image files) |

Pages never read JSON directly. They call `TailorProfileService` and `AuthService`.

## 11. Routes

| Route | Change |
|---|---|
| `/tailor/register` | **New.** Profile setup, `tailorRegisterGuard` |
| `/tailor/profile` | **New.** Edit (route data `mode: 'edit'`), `tailorGuard` |
| `/tailor/dashboard`, `/tailor/orders…`, `/tailor/work`, `/tailor/earnings`, `/tailor/menu`, `/tailor/availability`, `/tailor/pricing`, `/tailor/notifications`, `/tailor/staff…` | Added `tailorProfileCompleteGuard` after `tailorGuard` |
| `/select-role` | Behaviour: Tailor without the role → `/tailor/register`; Customer without the role → register, then Home |
| `/account` (customer menu) | **Register as Tailor** row for signed-in users without the tailor role |

## 12. Pending backend APIs

| Method + path | Body → response | Rules |
|---|---|---|
| `POST /auth/otp`, `POST /auth/otp/verify` | existing | Verify must create the user for an unknown number (no roles) and return it. Keep one user per number |
| `POST /auth/roles` | `{ role }` → `UserProfile` | Self-service `customer` and `tailor` (tailor = onboarding only, no portal access until submit). Other roles → 403. Idempotent |
| `GET /tailor-profile/me` | → `{ status, profile, shop }` | Token user only |
| `PUT /tailor-profile/me/draft` | `{ input, currentStep }` → state | 409 when COMPLETED. 422 field errors for filled fields |
| `POST /tailor-profile/me/submit` | `TailorProfileInput` → state + `user` | One transaction: validate all fields, then save the profile and shop, create the tailor account, add the TAILOR role and publish the public tailor. 409 if already completed |
| `PUT /tailor-profile/me` | `TailorProfileInput` → state | Completed profiles only. Same validation. Updates the public tailor |
| `POST /media/images` | multipart `file`, `purpose` → `MediaImageDto` | Type / size checks, server-side resizing optional. Owner = token user. Store in S3. Return the public (CDN) URL or a signed one |
| `DELETE /media/images/{id}` | — | Owner only (endpoint constant exists, not used yet) |

Backend work also needed:
- verify that referenced image ids belong to the user and match the purpose;
- clean up images that are no longer referenced;
- rate-limit sign-ups and OTP;
- decide whether new tailors need verification (then use `SUBMITTED` / `REJECTED`);
- index `userId` in profiles, unique;
- compute rating and reviews server-side.

## 13. Tests and results (13 Dec 2026)

- **Unit / integration (`ng test`): 585 / 585 passed (67 files).** New or extended:
  - `tailor-registration.spec.ts`, end to end on the mock servers:
    - fresh number → sign-up → submit → tailor app;
    - draft resume without duplicates;
    - the existing tailor is complete; customer + tailor on the same account;
    - edit keeps the same records;
    - validation, foreign / wrong-purpose / invalid images, 401;
    - one account per number; customer role registration;
    - the dev reset;
  - `tailor-profile.utils.spec.ts` (rules, completeness, public record without private data);
  - `tailor-profile.guard.spec.ts`;
  - `tailor-profile-setup.page.spec.ts` (step validation, drafts, resume, upload errors, location refusal, edit mode);
  - `role-select.page.spec.ts`, `account-menu.page.spec.ts`, `auth.service.spec.ts` (sign-up).
- **Lint:** all files pass. **Types:** the app build and `tsc -p tsconfig.spec.json` report no errors. **Mock data validator:** OK for both the app data and the test fixtures.
- **Browser e2e (headless Chrome via CDP, 390 × 844, development build, real PNG files): 57 / 57 checks passed.** No console errors and no off-site requests (the geocoder is answered locally).
  - **S1 fresh number:**
    - no roles → Select role; the dashboard is guarded;
    - setup at step 1 with the read-only number; required, email and description validation;
    - draft on Next; current location fills the address;
    - GIF and > 5 MB refused; circle/square previews; camera inputs;
    - files in IndexedDB, no Base64 in JSON, images resized (11–160 KB);
    - review → submit → COMPLETED, TAILOR role, one tailor account;
    - the dashboard shows the name, shop, photo, logo and Edit;
    - the customer list shows the new tailor with photo, shop, logo, New rating, location and experience, and no private data;
    - View shop shows the description, hours and 2 photos; existing tailors are unchanged.
  - **S1 role selection:** no setup before "Continue as Tailor"; app restart → Select role; exactly Customer / Tailor offered; Continue as Tailor → TAILOR role, profile not completed, dashboard → setup.
  - **S0 new customer:** Continue as Customer → Home, no tailor profile, `/tailor/register` → Home; existing customer → Home directly; shopping pages open.
  - **S2:** back from the setup → Select role ("Finish your tailor profile"); re-login → setup resumed at step 2 directly with the data; refresh keeps the step; `/login` while signed in → setup; 1 profile, 1 user, no tailor account yet.
  - **S3:** Rajesh → dashboard directly; `/tailor/register` redirects to the dashboard.
  - **S4:**
    - Priya: Register as Tailor from the menu → completes setup;
    - she keeps the same user id with roles customer + tailor;
    - Customer → Home; Switch to Tailor → dashboard;
    - customer + incomplete tailor: both roles offered, Switch to Tailor resumes at step 2;
    - an incomplete tailor profile → setup; duplicates 1 profile / 1 tailor account / 1 user.
  - **S5:**
    - a single-role tailor logs straight into the dashboard;
    - Edit profile: shop name changed, profile picture and logo replaced, one photo removed, one added;
    - the same profile, shop, account and directory row are updated (no duplicates); the menu shows the new name.
  - **Existing pages:** pricing and availability open for the new tailor.
  - **Responsive:** `/tailor/register`, `/tailor/profile`, `/tailor/dashboard`, `/select-role` fit a 320 px screen.
- **Manual cases:** `docs/E2E_TEST_CASES.md` TC-02 (updated) and TC-27 – TC-32.

**Limits of the mock:**
- Uploaded files stay on the device (IndexedDB), so a profile created in one browser shows broken images in another.
- Accounts created by sign-up are device data and are cleared by `/dev/reset-data`.
- Sign-up with any number is possible only in development (`testLogin: true`). The production build refuses all test logins.
