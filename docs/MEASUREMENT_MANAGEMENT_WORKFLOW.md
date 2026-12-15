# Measurement Management, Staff Management & Role-Based Login

Developer documentation for the measurement workflow of the Tailor App (Ionic + Angular, one app for every role).
Last updated: 2026-12-12.

> Everything below runs against the **mock backend** (`environment.dataSource = 'mock'`). Every API has an abstract class,
> a `Mock…Api` (state in `localStorage`, seeded from JSON fixtures) and an `Http…Api` already wired to
> `API_ENDPOINTS`. Switching to `'http'` needs no change in pages or services. The rules the mocks enforce
> are the rules the real backend must enforce (see §14 and §16).

---

## 1. Overall architecture

```
Pages / components (signals, standalone)
        │
Services (feature facades: TailorOrderService, StaffManagementService, PartnerService,
          MeasurementWorkflowService, MeasurementNotificationService, MeasurementGuideService)
        │
Abstract APIs ── useFactory(dataSource) ──► Mock…Api  (MockApi + MockMeasurementStore + JSON fixtures)
  TailorApi, MeasurementApi,                └► Http…Api (ApiClient + API_ENDPOINTS)
  StaffManagementApi, PartnerApi,
  MeasurementNotificationApi, AuthApi
```

| Layer | Location |
|---|---|
| Models (DTOs, inputs, statuses) | `src/app/features/measurements/models/measurement-workflow.models.ts` |
| Pure rules (status, eligibility, labels) | `src/app/features/measurements/utils/measurement-workflow.utils.ts`, `staff-management.utils.ts` |
| Shared mock state and rules | `src/app/features/measurements/data/mock-measurement.store.ts` (`writeRecord`, `log`, `notify`, `visitScheduled`, `unacceptedRemeasurement`, …) |
| Mock role resolution ("server") | `src/app/core/auth/data/mock-user-directory.ts` |
| Mock employer resolution ("server") | `src/app/features/measurements/data/mock-employer.ts` |
| Fixtures | `src/assets/mock-api/measurements/*.json`, `src/assets/mock-data/auth/*.json`, `src/assets/mock-data/measurements/*.json` |

Key decisions:
- **The order belongs to the tailor.** Partner companies and staff only collect measurements. No page or API gives them prices or order ownership.
- **One measurement job per tailor order** (`MeasurementAssignmentDto`). It covers every item of that tailor's part of the order. Measurements are versioned **per item** (`OrderMeasurementRecordDto`).
- **All workflow rules live in one place.** Pages never decide a status; they show what the API returns. `stitchingEligibility()` is the only stitching gate, used by the API and the UI.

## 2. Supported roles and permissions

Role keys stay lowercase in code (they were already used by guards, the session and fixtures). `ROLE_CODE` (`core/auth/auth.models.ts`) maps them to the spec codes.

| Code | Key | Home | Granted by | Can |
|---|---|---|---|---|
| `CUSTOMER` | `customer` | `/home` | Self sign-up (OTP) | Place orders; choose saved measurements or a visit; view the submitted measurements, photos and guide **read-only** (no approval rights); request a reschedule |
| `TAILOR` | `tailor` | `/tailor/dashboard` | Tailor onboarding | Accept orders; manage own staff; assign own staff / self / a partner; **approve measurements or request a correction (sole approval authority)**; start stitching once every item is approved |
| `MEASUREMENT_STAFF` | `staff` | `/staff/dashboard` | Invitation by an employer | See only own jobs; schedule, confirm and start visits; save drafts; submit measurements (typed, photos of the written sheet, or both) to the tailor |
| `THIRD_PARTY_COMPANY` | `partner` | `/partner/dashboard` | Platform verification (company record) | See requests addressed to the company; accept/decline; manage company staff; assign company staff |

A staff record carries `employerType` (`tailor` \| `partner`) and `employerId` (tailor id or partner company id). Role definitions with these rules: `src/assets/mock-data/auth/roles.json`.

## 3. Login and role-resolution flow

1. The user enters a mobile number → `requestOtp` → enters the OTP → `verifyOtp`.
2. **The server resolves the roles** (`MockUserDirectory.resolveAccount`):
   - roles in `auth/login.json`,
   - plus `staff` **only** if an **active** staff record has this phone number,
   - plus `partner` **only** if the user is `adminUserId` of an **active** partner company.
   A phone that belongs only to a *deactivated* staff record is refused with **403** ("Your staff account is deactivated…").
3. `OtpPage.continueAfterLogin`:
   - **exactly one role** (customer, tailor or partner) → `selectRole(role)` → `ROLE_HOME[role]` (no Role Selection screen);
   - **any account holding `staff`** (also staff-only), **several roles**, or a **new number** (no role yet) → Role Selection. A staff member is never sent straight to the Staff Dashboard. Role Selection offers:
     - Customer and Tailor to everyone (self-service, registered on selection; Tailor opens the profile setup until it is complete);
     - **Continue as Staff** only when the server resolved `staff` at login (an active staff record for the number, with its employer). It is never offered to accounts without one, and never granted by selecting it. `selectRole('staff')` is re-checked on the server (403 if the record was deactivated since);
     - Measurement Company only to accounts holding it;
   - a pending "add to bag" action still forces the customer role (existing behaviour).
4. `setActiveRole` checks the role against the **server-resolved** roles, not the session's copy. A forged `localStorage` role is refused.
5. Guards (`core/guards/role.guard.ts`: `tailorGuard`, `staffGuard`, `partnerGuard`, `customerGuard`) protect every area. A wrong role is sent to its own home.

Staff are created by an employer (§4) and resolved automatically at every OTP login. Staff can later register as customer or tailor on the **same account** (staff profile › *Shop or work as a tailor* / *Switch role*); the staff role always comes from the staff record.

Mock accounts:

| Phone | Roles | Lands on |
|---|---|---|
| 9999999999 | customer + tailor | Role Selection |
| 7777777777 / 6666666666 | staff (Rajesh's staff) | Role Selection (Continue as Staff → `/staff/dashboard`) |
| 9333333333 / 9222222222 | staff (MeasureRight) | Role Selection (Continue as Staff → `/staff/dashboard`) |
| 9111111111 | staff (FitPro) | Role Selection (Continue as Staff → `/staff/dashboard`) |
| 9444444444 | partner (MeasureRight admin) | `/partner/dashboard` |
| 9454545454 | partner (FitPro admin) | `/partner/dashboard` |
| any other (valid) | none yet: new account | Role Selection (Customer / Tailor) |

## 4. Staff registration and management

Shared screens, one set of pages for both employers. The route `data.scope` is `'tailor'` or `'partner'` (`pages/staff-management/staff-scope.ts`).

| Screen | Tailor route | Partner route |
|---|---|---|
| Staff list (active first, open/completed job counts) | `/tailor/staff` | `/partner/staff` |
| Add staff | `/tailor/staff/new` | `/partner/staff/new` |
| Staff details (assigned / completed / history tabs, activate / deactivate, assign job*) | `/tailor/staff/:id` | `/partner/staff/:id` |
| Edit staff | `/tailor/staff/:id/edit` | `/partner/staff/:id/edit` |

\* "Assign job" (pick an accepted order) exists for tailors only. Partners get jobs through tailor requests (§6).

Rules (`MockStaffManagementApi` + `staff-management.utils.ts`):
- The employer is taken **from the session/token**, never from the request (`resolveEmployer`). Another employer's staff returns **404**.
- Name required (≤ `STAFF_NAME_MAX`), 10-digit mobile, optional valid email.
- **One employer per phone number**: a mobile already used by any staff record is rejected (422).
- **The mobile number cannot be changed** after invitation (422). Invite a new member instead.
- **Deactivating staff who have open jobs returns 409.** Reassign the jobs first. Deactivated staff can't be assigned, and can no longer log in as staff.
- A new staff member's `userId` is linked to an existing account with that phone, or reserved for it. Their next OTP login resolves the staff role.

## 5. Tailor Staff workflow

1. The tailor accepts the order → **Assign staff / measure myself** (`app-visit-sheet`, mode `assign`, `allowSelf`).
2. The assigned staff member sees the job on the Staff Dashboard (`/staff/dashboard`) and in My Jobs (`/staff/visits`) (only their own; no prices). They schedule, confirm and start the visit, open `/staff/assignments/:id/items/:itemId/measure`, save drafts and submit.
3. The staff member chooses **how** they submit (§8a): typed values, photos of the written sheet, or both. Each submit creates an immutable version (`approval_pending`) that goes to the **tailor** for approval. The job completes when every item has a submitted version, and reopens when the tailor asks for a correction.
4. The tailor can reassign at any time unless a visit is in progress.

**Tailor self measurement** (`method: 'tailor_self'`): assigning with `staffId: null` makes the tailor the collector. The tailor measures from the order page ("Take measurements") at `/tailor/orders/:id/items/:itemId/measure`. This is the same `StaffMeasurePage` in `collector: 'tailor'` mode, with the same form, guide and validation.

## 6. Third-Party Company workflow

```
Tailor: Request a measurement company ──► PartnerRequest(requested)
                                             │
Partner admin: Accept ─────────────► accepted ──► Assign company staff (+ visit) ──► job (method 'partner')
             └ Decline (reason) ───► declined  (tailor is notified and chooses again)
Tailor: Cancel while requested ────► cancelled
Partner staff submits all items ───► request completed
```

- Partner dashboard `/partner/dashboard`: company summary, counts (incoming, active, completed, active staff), links.
- Jobs `/partner/jobs`: tabs Incoming / Assigned / Completed / History. Accept (confirm dialog), Decline (reason required), Assign / change staff and visit (the shared visit sheet).
- Company profile `/partner/company`: read-only (verified by the platform).
- Staff Management for the company (§4).
- While a request is **waiting**, the tailor can't request again or assign their own staff (409). Assigning partner staff **cancels** the tailor's own open job. The tailor assigning their own staff later **cancels** the partner job.
- **The partner schedules partner visits**, not the tailor (tailor schedule returns 409).
- The record's `collectedBy` stores `{ name, employerType: 'partner', partnerName }`. The customer sees **"Measurement collected by Kavita Singh through MeasureRight Services"** (`collectorText()`).

## 7. Measurement assignment workflow

`MeasurementMethod`: `tailor_self` | `tailor_staff` | `partner` (`METHOD_LABEL` for display).

| Action | API | Blocked (409) when |
|---|---|---|
| Assign own staff / self | `assignMeasurementStaff(id, { staffId \| null, visitAt, note })` | partner request waiting; re-measurement not accepted; order not accepted |
| Schedule visit (own job) | `scheduleMeasurementVisit` | no job; partner job; re-measurement not accepted |
| Request partner | `requestPartnerMeasurement(id, { partnerCompanyId, note, preferredVisitAt })` | already waiting; re-measurement not accepted; visit in progress |
| Cancel partner request | `cancelPartnerRequest(id)` | nothing waiting |

The measurement form is **dynamic**, driven by `measurement-templates.json` (the active template version per article, fields with min/max, required flags and choices). This was already in place and is reused as is.

**Visual guide** (`components/measurement-guide`, `measurement-guides.json`): an optional SVG figure (front/back) that highlights the field being edited (`fieldFocused` output of the form) and marks every point that already has a value (`doneFields`, fed by the form's `filledChanged` output; "X of Y points measured"). Tapping a point focuses its field. Per-article overrides (e.g. `art_pant`). Hidden when no guide exists for the article.

## 8. Staff submission and tailor approval

### 8a. Staff submission (`/staff/assignments/:id/items/:itemId/measure`, also the tailor's self measurement)

The measure page asks **"How are you submitting?"** (`submissionMethod`):

| Method | Label | Values | Photos |
|---|---|---|---|
| `manual` | Typed values | All required fields of the article template | none |
| `paper_photos` | Photos of written sheet | not stored (empty) | 1 – 6 pages, required |
| `manual_with_photos` | Typed values + sheet photos | All required fields | 1 – 6 pages, required |

- **Photos** (`components/measurement-photos`): *Take photo* (camera, `capture="environment"`) or *Upload from gallery* (several files). Each page has a preview (tap to open full screen with previous/next), **Retake**, **Replace** and **Remove**. Uploads run one at a time.
- Quality: a sheet is resized only above **2048 px** on its longest side and saved as JPEG at quality **0.92** (`MEDIA_MAX_SIDE.measurement_sheet`, `MEDIA_JPEG_QUALITY`). Other images keep 0.85. Validation: image types only (JPG/PNG/WebP), not empty, source ≤ 25 MB, the stored file within the media size limit; errors appear under the photos.
- Uploads use `MediaApi.upload(file, 'measurement_sheet')`; the record stores only `{ id, url }` references (never data URLs). The server accepts a photo only if the submitting user uploaded it with purpose `measurement_sheet`, or it is already on a version of the same item (kept on a correction), otherwise **422**.
- Rules (`submissionErrors`): at most 6 pages, no duplicates; on submit, the photo modes need at least one page; `manual` with photos is refused (choose *Both*). Drafts keep the method and the photos.
- **Manual entry** keeps the dynamic article form and the visual guide; the guide marks the measured points while values are entered.
- Submit asks for confirmation (*Submit to the tailor?*). The version becomes `approval_pending`; the tailor gets `approval_pending`, the customer and the partner admin get `measurement_submitted`.

### 8b. Tailor approval (`/tailor/orders/:id/items/:itemId/review`)

Only the tailor approves. The tailor order page has a per-item **Review & approve** button (primary while a version waits), otherwise *View measurements*. The review page shows the latest version: status, method, who collected it and when, notes, the values with the changes from the previous version highlighted, the sheet photos, the visual guide and the history.

- **Approve measurements** (confirm dialog) → `POST /tailor/orders/{id}/measurements/{recordId}/approve` → the version becomes `approved` with `review: { status: 'approved', at, reviewedBy: { userId, tailorId, name } }`. The customer, the collector and the partner admin get `measurement_approved` (customer text: *"… approved by your tailor. Stitching can proceed."*).
- **Request correction** (reason 5 – 500 characters) → `POST …/{recordId}/correction` → the version becomes `correction_requested` with the reason; the **same job reopens** (`assigned`) for the same collector; the collector, the partner admin and the customer get `measurement_correction_requested`.
- Only the latest `approval_pending` version of an accepted order can be decided (**409** otherwise, e.g. an older version or one already decided). Another tailor's order → 404; customers, staff and partners → 403.

### 8c. Customer review (read-only)

- The item page (`/orders/.../items/:itemId/measurements`) shows the latest version, the method, the values, the sheet photos (view only) and the guide, plus the history. **There are no Accept, Approve, Reject or Correction buttons**, and the customer measurement API has no approval endpoint.
- Notices: *Measurement Under Review* (waiting for the tailor), *Measurement Update Pending* (the tailor asked for a correction, with the reason) and *Approved by your tailor on … Stitching can proceed.*
- The customer can still choose saved measurements or a visit before anything is collected, and request a **reschedule** of a visit that did not happen.
- Reused saved measurements are a copy (`source: 'saved_profile'`) that also goes to the tailor as `approval_pending`.

## 9. Correction workflow

1. Tailor: **Request correction** with a reason → the version becomes `correction_requested`; the job reopens for the same collector.
2. Staff: the job shows **Correction Required** with the tailor's reason. The measure page starts from the previous version (method, values, photos) and shows the reason.
3. Staff submits → **a new immutable version** (`version + 1`, `approval_pending`). Version 1 keeps its values, photos and the correction reason.
4. Tailor approves (or asks again). **Never auto-approved.**

Customer re-measurement requests (`RemeasurementRequestDto`) from earlier data are still read and can still be accepted by the tailor, but customers can no longer create them.

## 10. Measurement status lifecycle

Each role sees its own label for the same item status:

| Event | Internal status | Staff (`staffItemStatus`) | Tailor (`MEASUREMENT_STATUS_INFO`) | Customer (`customerMeasurementStatus`) |
|---|---|---|---|---|
| Assigned | `staff_assigned` / `visit_scheduled` / `in_progress` | Measurement Pending / Visit Scheduled / Measuring | Awaiting Measurement / Visit Scheduled / Measuring | Measurement Pending |
| Submitted | `approval_pending` | Submitted | Measurement Approval Pending | Measurement Under Review |
| Accepted | `approved` | Completed | Measurement Approved | Measurement Approved |
| Correction | `correction_requested` | Correction Required | Correction Required | Measurement Update Pending |
| Resubmitted | `approval_pending` | Submitted | Measurement Approval Pending | Measurement Under Review |

Spec codes (`MEASUREMENT_STATUS_CODE`): `PENDING`, `ASSIGNED`, `SCHEDULED`, `IN_PROGRESS`, `TAILOR_APPROVAL_PENDING`, `CORRECTION_REQUIRED`, `REMEASUREMENT_ACCEPTED`, `REMEASUREMENT_SCHEDULED`, `RESCHEDULE_REQUESTED`, `APPROVED`. Version status (`RECORD_STATUS_INFO`): `draft`, `approval_pending`, `correction_requested`, `approved`.

Item status: `itemStatus(latest, draft, assignment, remeasurement)`. Order status: the least advanced item (`orderMeasurementStatus`, `STATUS_RANK`).

## 11. JSON file structures with examples

All tables use the API envelope `{ success, status, message, data: [...], meta }`.

| File | Contents |
|---|---|
| `mock-data/auth/login.json` | Accounts and their base roles (partner admins added) |
| `mock-data/auth/roles.json` | Role definitions (code, key, home, grantedBy, selfSelectable, employerTypes) |
| `mock-api/measurements/staff.json` | Staff of tailors **and** partners |
| `mock-api/measurements/partner-companies.json` | Partner companies |
| `mock-api/measurements/partner-requests.json` | Tailor → partner requests (seed: empty) |
| `mock-api/measurements/assignments.json` | Measurement jobs (one per tailor order) |
| `mock-api/measurements/records.json` | Measurement versions per item |
| `mock-api/measurements/remeasurement-requests.json` | Customer re-measurement requests (seed: empty) |
| `mock-api/measurements/status-history.json` | Status events (seed: empty) |
| `mock-api/measurements/notifications.json` | Measurement notifications (seed: empty) |
| `mock-data/measurements/measurement-templates.json` | Dynamic form templates (existing) |
| `mock-data/measurements/measurement-guides.json` | SVG guide figures and marks |

Staff record:
```json
{
  "id": "staff_kavita", "role": "staff",
  "employerType": "partner", "employerId": "partner_measureright",
  "userId": "usr_staff_33333", "name": "Kavita Singh",
  "phoneNumber": "+919333333333", "email": "kavita@measureright.example",
  "isActive": true, "createdAt": "2026-11-05T08:00:00Z", "updatedAt": "2026-11-05T08:00:00Z"
}
```

Partner company:
```json
{
  "id": "partner_measureright", "name": "MeasureRight Services", "adminUserId": "usr_partner_44444",
  "contactName": "Arjun Mehta", "phoneNumber": "+919444444444", "email": "ops@measureright.example",
  "city": "Agra", "serviceAreas": ["Agra", "Mathura", "Firozabad"], "isActive": true
}
```

Partner request:
```json
{
  "id": "preq_…", "tailorOrderId": "tord_…", "orderNumber": "TA-7F3K9Q2M",
  "tailorId": "tailor_rajesh", "tailorName": "Master Rajesh",
  "partnerCompanyId": "partner_measureright", "partnerName": "MeasureRight Services",
  "purpose": "initial", "status": "requested",
  "note": "Evening visit please", "preferredVisitAt": null, "declineReason": null,
  "assignmentId": null, "area": "Agra", "itemCount": 1, "dueDate": "2026-12-31",
  "requestedAt": "…", "respondedAt": null
}
```
`status`: `requested` → `accepted` \| `declined` \| `cancelled`; `accepted` → `completed`.

Measurement job (assignment), relevant fields:
```json
{
  "id": "masg_…", "tailorOrderId": "tord_…", "tailorId": "tailor_rajesh",
  "method": "partner", "employerType": "partner", "employerId": "partner_measureright",
  "partnerCompanyId": "partner_measureright", "partnerName": "MeasureRight Services", "partnerRequestId": "preq_…",
  "staffId": "staff_kavita", "staffName": "Kavita Singh", "collectorUserId": "usr_staff_33333",
  "instructions": null, "status": "assigned", "visits": []
}
```

Measurement version (record), relevant fields:
```json
{
  "id": "omsr_…_c1_v2", "tailorOrderId": "tord_…", "orderItemId": "c1", "articleId": "art_shirt",
  "templateId": "shirt-v2", "version": 2, "status": "approved", "unit": "in",
  "submissionMethod": "manual_with_photos",
  "values": { "chest": 40, "sleeve": 26 },
  "photos": [{ "id": "img_…", "url": "mock-media://img_…" }],
  "method": "partner",
  "collectedBy": { "staffId": "staff_kavita", "userId": "usr_staff_33333", "name": "Kavita Singh",
                   "role": "staff", "employerType": "partner", "employerId": "partner_measureright",
                   "partnerName": "MeasureRight Services" },
  "submittedAt": "2026-12-13T09:10:00Z",
  "review": { "status": "approved", "at": "2026-12-13T10:02:00Z", "reason": null,
              "reviewedBy": { "userId": "usr_tailor_99999", "tailorId": "tailor_rajesh", "name": "Master Rajesh" } }
}
```
`review.status` is `pending` (draft / waiting), `approved` or `correction_requested` (with `reason`) and always matches the version status. `submissionMethod` is `manual` (no photos), `paper_photos` (photos, empty values) or `manual_with_photos`. Sheet photos are rows of `media/images.json` with `purpose: "measurement_sheet"`. `scripts/validate-mock-data.mjs` checks all of this.

Re-measurement request:
```json
{ "id": "rmr_…", "tailorOrderId": "tord_…", "orderItemId": "c1", "articleName": "Shirt", "customerId": "usr_1",
  "recordId": "omsr_…_c1_v1", "recordVersion": 1, "reason": "Sleeve is too short",
  "status": "requested", "requestedAt": "…", "acceptedAt": null, "completedAt": null }
```
`status`: `requested` → `accepted` → `scheduled` → `completed`.

Status event: `{ id, tailorOrderId, orderItemId, event, actor: { userId, role, name }, note, at }`. `event` is one of `collector_assigned`, `partner_requested`, `partner_accepted`, `partner_declined`, `partner_cancelled`, `visit_scheduled`, `visit_started`, `draft_saved`, `submitted`, `approved` (by the tailor), `correction_requested` (by the tailor), `remeasurement_requested`, `remeasurement_accepted`, `saved_profile_reused`.

Notification: `{ id, recipientUserId, recipientRole, type, tailorOrderId, orderId, orderNumber, subject, createdAt, readAt }`.

## 12. Service responsibilities

| Service | Responsibility |
|---|---|
| `AuthService` (+ `AuthApi`) | OTP login, server-resolved roles, active role, session |
| `TailorOrderService` (+ `TailorApi`) | Accept orders, workflow, assign staff/self, visits, partner request/cancel, **approve measurements / request correction**, accept re-measurement, self-measurement job, start stitching |
| `MeasurementWorkflowService` (+ `MeasurementApi`) | Customer workflow (read-only review), method choice, reschedule; staff jobs, visits, drafts, submit with sheet photos (`uploadSheetPhoto`) |
| `StaffManagementService` (+ `StaffManagementApi`) | List, detail, create, edit, activate/deactivate staff for the signed-in employer |
| `PartnerService` (+ `PartnerApi`) | Partner dashboard, company, jobs, accept/decline, assign company staff |
| `MeasurementNotificationService` (+ `MeasurementNotificationApi`) | The signed-in user's measurement notifications for the active role; text from `MEASUREMENT_NOTIFICATION_TEXT` |
| `MeasurementGuideService` | Loads the SVG guide for an article |
| `MockMeasurementStore` (mock only) | Snapshot of all tables; shared writes (`writeRecord`, `review` for the tailor decision), history (`log`), notifications (`notify`) |

Notification events (all emitted by the mock): `order_accepted`, `job_assigned`, `partner_request_received`, `partner_request_accepted`, `partner_request_declined`, `partner_staff_assigned`, `visit_scheduled`, `measurement_submitted`, `approval_pending`, `measurement_approved`, `measurement_correction_requested`, `remeasurement_requested`, `remeasurement_accepted`, `remeasurement_completed`.
Texts depend on the recipient role (`MEASUREMENT_NOTIFICATION_TEXT[type](subject, role)`). They are shown by `app-measurement-updates` on the tailor, customer and staff notification pages and on the partner dashboard.

## 13. Route and dashboard changes

New routes (`src/app/app.routes.ts`):

| Route | Guard | Page |
|---|---|---|
| `/tailor/orders/:id/items/:itemId/review` | tailor (+ profile complete) | `TailorMeasurementReviewPage` (approve / request correction) |
| `/tailor/orders/:id/items/:itemId/measure` | tailor | `StaffMeasurePage` (tailor self measurement) |
| `/tailor/staff`, `/new`, `/:id`, `/:id/edit` | tailor | Staff list / form / detail (scope `tailor`) |
| `/partner` → `/partner/dashboard` | partner | `PartnerDashboardPage` |
| `/partner/jobs` | partner | `PartnerJobsPage` |
| `/partner/company` | partner | `PartnerCompanyPage` |
| `/partner/staff`, `/new`, `/:id`, `/:id/edit` | partner | Staff pages (scope `partner`) |

Dashboard and page changes:
- Tailor dashboard and menu: **Staff Management** link.
- Tailor order detail: method label and instructions; *Assign staff / measure myself*; *Request a measurement company instead*; partner request block (status, cancel); re-measurement accept card; per-item *Take measurements* (self); the stitching-eligibility reason; `?assign=<staffId>` preselects staff from Staff details.
- Staff visits: employer label (tailor or company); *Switch role* only for multi-role accounts.
- Tailor order detail: per-item *Review & approve* / *View measurements*, the submission method and the correction reason.
- Staff measure page: submission method choice, sheet photos, guide with measured points.
- Customer measurements panel and item page: customer-only statuses, collector text, read-only review with photos; no approval controls.
- Notification pages: the measurement updates feed.

## 14. Security and authorization rules

Enforced by the mock "server" and **required of the real backend**:
1. Roles come from the server (account + active staff record + partner company admin), never from the client. `setActiveRole` checks against them.
2. Every endpoint checks the **active role**. Customers and staff get 403 on tailor endpoints; customers get 403 on staff and partner endpoints; tailors get 403 on partner endpoints, and the reverse.
3. **Employer isolation:** a tailor sees only their own staff and orders; a partner sees only requests addressed to it and its own staff. Anything else returns **404** (no existence leak).
4. **Staff see only jobs where they are the collector** (`collectorUserId`). There are no prices in staff or partner payloads.
5. **Only the tailor of the order approves or requests a correction** (`/tailor/orders/{id}/measurements/{recordId}/approve|correction`, tailor role, own order). The customer API has no approval endpoint; customers, staff and partners get 403. The reviewer's user id and tailor id are stored on the version.
6. Versions are immutable. A re-submission always creates a new version; only the latest `approval_pending` version can be decided.
6a. Sheet photos are accepted only from the submitting user (or already on the item); customer data stays read-only.
7. A deactivated staff member can't log in as staff or be assigned.

The mock session is read from `localStorage` (`readMockSession`). This is a simulation; real enforcement needs a signed token checked server-side.

## 15. Stitching eligibility rules

`stitchingEligibility(orderStatus, items)` (`measurement-workflow.utils.ts`):
- The order must be `accepted` (waiting to start).
- It must have at least one item.
- **Every item's latest version must be `approved`.** Otherwise it returns `eligible: false`, `blockingItems` (the item ids) and the reason *"Measurements not approved by the tailor yet: Pant."*

The tailor API (`updateOrderStatus → in_progress`) returns **409** while not eligible. The tailor order page shows the same reason and disables the button. A correction request (or a pending re-measurement) makes the item not approved, so stitching is blocked again.

## 16. Future backend API requirements

Endpoints are defined in `src/app/core/api/api-endpoints.ts` and called by the `Http…Api` classes:

| Method | Path | Purpose |
|---|---|---|
| GET | `/tailor/partners` | Active partner companies |
| POST | `/tailor/orders/{id}/partner-request` | Request a partner |
| POST | `/tailor/orders/{id}/partner-request/cancel` | Cancel a waiting request |
| POST | `/tailor/orders/{id}/measurements/{recordId}/approve` | Tailor approves a version |
| POST | `/tailor/orders/{id}/measurements/{recordId}/correction` | Tailor requests a correction `{ reason }` |
| POST | `/media/images` (purpose `measurement_sheet`) | Upload a sheet photo |
| POST | `/tailor/orders/{id}/remeasurements/{requestId}/accept` | Accept a (legacy) re-measurement |
| GET | `/tailor/orders/{id}/self-measurement` | Tailor self-measurement job |
| PUT / POST | `/tailor/orders/{id}/self-measurement/items/{itemId}/measurements[/submit]` | Draft / submit (self) |
| GET / POST | `/{tailor\|partner}/staff/members` | List / create staff |
| GET / PATCH | `/{tailor\|partner}/staff/members/{id}` | Detail / edit |
| PUT | `/{tailor\|partner}/staff/members/{id}/status` | Activate / deactivate |
| GET | `/partner/dashboard`, `/partner/company`, `/partner/jobs` | Partner views |
| POST | `/partner/requests/{id}/accept` \| `/decline` \| `/assign` | Answer and assign |
| GET / POST | `/me/notifications/measurements[/read]` | Notifications |

Existing endpoints (`/measurements/...`, `/staff/assignments/...`, `/tailor/orders/{id}/measurement-staff`, `.../measurement-visits`) keep their contracts, with the new fields added (`submissionMethod`, `photoIds` on save/submit; `submissionMethod`, `photos`, `review` on records). The customer `POST /measurements/records/{id}/approve` and `.../correction` endpoints were **removed**.

The backend must also:
- resolve roles at OTP verification (§3) and return them in the session;
- send push/SMS for the notification events;
- invite staff (SMS link) and verify partner companies;
- write the status history;
- validate measurements against the template version stored on the record;
- store sheet photos durably (the mock keeps them in IndexedDB on the device), check ownership and purpose, and enforce tailor-only approval.

## 17. Testing results

### 13 Dec 2026: staff submission methods and tailor-only approval

Unit tests (`ng test --watch=false`, from `D:\Project\tailor_forntend`):

```
Test Files  68 passed (68)
     Tests  598 passed (598)
```

Other checks:
- `ng lint`: all files pass.
- `tsc`, app and spec: no errors.
- Mock-data validator, app data and `--test-fixtures`: OK.
- Development build: success.

New file `measurements/data/measurement-approval.spec.ts` (7 tests) covers the required cases:
1. **Photos only:** two pages, empty values, saved against the order item and article; the tailor sees *Measurement Approval Pending*.
2. **Manual only:** required values enforced, no photos.
3. **Manual + photos**, with 422 for:
   - photo mode without photos;
   - manual mode with photos;
   - duplicate photos;
   - another user's photo;
   - an unknown photo id;
   - missing values.

   Drafts keep the method and the photos.
4. **Tailor approves:** status `approved`, reviewer stored; approving again returns 409.
5. **Before approval:** the customer sees *Measurement Under Review*.
6. **After approval:** the customer sees *Measurement Approved* and gets the `measurement_approved` notification; staff see *Completed*.
7. **No customer approval:** the customer API has no approval methods; the tailor endpoints return 403 for customers and staff.
8. **Correction loop:**
   - a reason is required (422 without one);
   - statuses become *Correction Required* (staff and tailor) and *Measurement Update Pending* (customer);
   - staff resubmit v2, and v1 is kept with its reason;
   - approving v1 returns 409; approving v2 allows stitching.
9. **Two articles:** starting stitching returns 409 until the tailor approves both.

Updated specs:
- `mock-measurement.api.spec.ts`, `measurement-management.spec.ts` and `order-lifecycle.spec.ts` now use tailor approval instead of customer approval.
- `measurement-workflow.utils.spec.ts` now covers `submissionErrors`, the role labels and `correctionErrors`.

Browser end-to-end test (headless Chrome via CDP, 390 × 844 mobile viewport, development build):
- **72 / 72 checks passed**, with no console errors and no off-site requests.
- The run covers the full order lifecycle to delivery. Checks added for this change:
  - Three submission modes are offered.
  - Photos only hides the measurement fields and the guide.
  - An empty photo submission and a GIF are refused.
  - Two pages upload at full size (1600×1200 and 1200×900); one page can be removed and one replaced.
  - *Both* keeps the photo, and the guide shows "9 of 9 points measured".
  - The tailor review page shows the values, the photo, the guide and both decisions.
  - The customer sees *Under Review* read-only, with no approve, accept, reject or correction buttons.
  - A correction needs a reason. The customer then sees *Update Pending*, and staff see *Correction Required*.
  - The staff form starts from v1 (mode, values and photo), and v2 is submitted.
  - The tailor approves v2. The change is highlighted and the history is kept.
  - The customer sees *Measurement Approved… Stitching can proceed*.
- **Not tested:** a real phone camera. The run checked that `capture="environment"` is present but uploaded through file inputs.

### 12 Dec 2026

Unit tests (`ng test --watch=false`, from `D:\Project\tailor_forntend`):

```
Test Files  61 passed (61)
     Tests  543 passed (543)
```
`ng lint`: *All files pass linting.* `tsc -p tsconfig.app.json` and `tsc -p tsconfig.spec.json`: no errors. `ng build --configuration development`: success.

The stderr "Failed to load mock data…" lines come from existing tests that check error paths on purpose.

New and updated tests:
- `core/auth/auth.service.spec.ts` › *role resolution (server-side)* (6 tests): an invited staff member gets only MEASUREMENT_STAFF with their employer; partner staff resolve to their company; the staff role is added to an existing account (one identity, several roles); a stored staff role without an active invitation is never trusted; a deactivated staff-only account is refused (403); a role the client stored but the server no longer grants is refused (403).
- `measurements/data/measurement-management.spec.ts` (new, 12 tests):
  - Staff Management: tailor and partner isolation; create / duplicate mobile / fixed mobile; no deactivation with open jobs; inactive staff can't be assigned; 403 for customers, staff and the wrong scope.
  - Partner flow: request → (other company can't see it) → accept → assign (own active staff only) → partner staff submits (other staff get 404) → `collectedBy.partnerName` → customer approves → request `completed`; decline with reason; tailor cancel.
  - Notifications and history: written per recipient and role; mark-read only touches one's own.
  - Self measurement and stitching gate on a two-item order (Shirt + Pant): blocked until **both** are approved; `blockingItems = ['c2']`.
  - Authorization: staff, customers and partners refused on tailor endpoints; customers refused on staff and partner endpoints; the tailor can't approve as the customer.
- `measurements/data/mock-measurement.api.spec.ts`: re-measurement now requires tailor acceptance (409 before it), then `remeasurement_accepted` → `remeasurement_scheduled` → new version v2 → approval.
- `measurements/utils/measurement-workflow.utils.spec.ts`: fixtures updated for the new fields.

## 18. Implemented, partially implemented, and pending features

**Implemented**
- Four roles with server-side resolution, auto-routing for single-role accounts, and Role Selection only for multi-role accounts.
- Tailor and partner Staff Management (list, add, details with job tabs, edit, activate/deactivate, assign job).
- Partner company: dashboard, jobs (incoming/assigned/completed/history), accept/decline, assign staff, company profile.
- Three collection methods (self, own staff, partner), with the tailor staying the order owner.
- **Staff submission methods**: typed values, photos of the written sheet (camera/gallery, several pages, retake/replace/remove, full-size JPEG 0.92), or both; the guide marks measured points.
- **Tailor-only approval** (review page, approve / request correction with reason) enforced in the API; the reviewer is stored on the version.
- A read-only customer review (values, photos, guide) with no approval controls; role-specific statuses (staff / tailor / customer); the "collected by X through Y" text.
- Correction loop through the same staff job, with immutable versions; no auto-approval.
- The stitching gate across all items.
- An optional SVG visual guide that highlights the focused field (front/back).
- Status history and 14 notification events with role-specific texts; a notifications feed in every role.
- Mock JSON tables and Http-ready API classes.

**Partially implemented**
- Status history is stored, not displayed (no timeline screen yet).
- Notifications are in-app only (no push/SMS). The tailor recipient is known only for the `tailor/me.json` account (the only mock tailor login).
- Visual guide figures exist for upper-body and lower-body articles. Others show no guide.
- A partner company's profile is read-only (changes go through support).

**Pending / needs a business decision**
- **Per-item assignment:** the spec allows a different collector per item; the app uses **one job per tailor order** covering all items. Splitting is a model change (assignment per item) and was not done.
- **Numeric IDs** in the spec vs the app's string-prefix ids (`staff_…`, `masg_…`): kept string ids for consistency.
- **Customer-suggested values** were removed per spec (reason only). Confirm whether suggestions should return as a note.
- **Saved-measurement reuse** now also waits for the tailor's approval (before 13 Dec it was approved immediately). Confirm this is wanted.
- **Customer re-measurement requests**: customers can no longer create them (only the tailor requests corrections). Old requests are still read and can be accepted; the code can be removed once no data uses it.
- **Sheet photos** live only on the device in the mock (IndexedDB). They cannot be shown on another device until a real media backend stores them.
- **Photo-only versions** have no typed values, so they can't be saved to the customer's measurement profile or diffed between versions.
- **Staff who belong to two employers:** not supported (one employer per phone). Confirm whether a freelancer may work for several.
- **Partner commercial terms** (fees, settlement between tailor and partner) are not specified and not implemented.
- **Partner registration / verification flow** and staff invitation SMS: backend/admin work.
- **Waistcoat template:** not added, because that article doesn't exist in the catalogue.
- Real security (signed tokens, server checks) replaces the `localStorage` mock session.
