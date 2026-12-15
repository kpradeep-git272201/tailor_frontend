# Order & Measurement Workflow — Customer → Tailor → Staff → Approval → Stitching → Trial → Delivery

Status: implemented on the mock data layer (Angular 22 + Ionic 9), verified by unit tests and a headless-browser end-to-end run (12 Dec 2026). The Http implementations and endpoint map are in place for the Spring Boot backend.

Related: [MEASUREMENT_MANAGEMENT_WORKFLOW.md](MEASUREMENT_MANAGEMENT_WORKFLOW.md) (staff management, partners, role model in depth) and [TAILOR_APP_DEVELOPER_GUIDE.md](TAILOR_APP_DEVELOPER_GUIDE.md).

---

## 1. Existing implementation audit

The code was inspected before changes. Result per area:

| Area | Before this task | Action |
|---|---|---|
| OTP login, role resolution, Role Selection, switch role without OTP | Implemented (`AuthService`, `MockAuthApi`, `MockUserDirectory`, `/select-role`) | Kept. Staff home changed to `/staff/dashboard`. Test login locked to development (`testLogin`). |
| Customer order placement (bag → tailor → review → confirmation) | Implemented | Kept, unchanged. |
| Tailor accept / decline with full details | Implemented | Kept. Customer label for `processing` is now **Tailor Accepted**. |
| Staff Management (add / edit / deactivate, employer scoping) | Implemented | Kept. Staff availability added to the staff list. |
| Assign / reassign staff, schedule visit | Implemented | **Improved**: availability per staff member and a double-booking warning in the assign sheet; the staff list now reloads with the order (it was loaded once, so availability went stale — found by the e2e run). |
| Staff screens | Partial: a visits list (`/staff/visits`) with logout | **Implemented**: Staff Dashboard, Completed, Profile, Notifications, bottom navigation, job cards, Job Details. |
| Staff data security (own jobs only) | Implemented in the mock API | Kept; covered by new tests. |
| Dynamic JSON measurement forms per article | Implemented (`measurement-templates.json`) | Kept. Multiple articles are separate items/sections. |
| Visual measurement guide | Implemented on the staff form | **Added** to the customer review screen (same component and JSON). |
| Submission → approval, never auto-approved | Implemented (customer approved) | **Changed (13 Dec 2026)**: the **tailor** is the only approver; the customer reviews read-only and sees **Measurement Under Review** → **Measurement Approved**. See MEASUREMENT_MANAGEMENT_WORKFLOW.md §8. |
| Staff submission methods | Typed values only | **Added**: typed values, photos of the written sheet, or both (camera / gallery, several pages, retake / replace / remove). |
| Re-measurement request | Implemented | Kept; optional preferred time added. |
| **Reschedule request** (visit did not happen) | Missing | **Implemented** end to end (customer form, tailor acceptance, reassignment, notifications). |
| Stitching gate (all items approved) | Implemented in the service layer (`stitchingEligibility`, 409) | Kept. |
| Lifecycle after stitching | Partial: Stitching → Trial scheduled → Ready → Delivered | **Implemented**: Stitching Completed, Trial Completed, Alteration Required (details + ready-by), Out for Delivery; trial only after stitching completes. |
| Customer My Orders statuses | Partial | **Implemented** the full label set (section 13). |
| Tailor order categories | Partial: New / Measurements / Active / Completed | **Implemented**: New Requests, Accepted (with Measurement Pending / Submitted / Approved filter), Stitching, Trial, Ready, Completed. |
| Test accounts | Implemented, but some fixture phones were invalid Indian mobiles (4444…) and the test OTP also worked in production builds | **Fixed**: numbers start with 6–9; production build refuses test login. |

**Risk of breakage** — kept low by: reusing the existing order record and status pipeline (`MockTailorApi.save()` → `OrderService.recordFulfilmentStatus`); only adding statuses (no renames of stored values); customer statuses still move only forward (one exception: Alteration → Trial for a re-trial); all existing specs still pass (551 tests).

## 2. Authentication and role resolution

- `POST /auth/otp` → `POST /auth/otp/verify` returns the user with `roles[]`.
- Exactly one role → straight to `ROLE_HOME[role]` (no Role Selection). Several roles → `/select-role`.
- `ROLE_HOME`: customer `/home`, tailor `/tailor/dashboard`, staff `/staff/dashboard`, partner `/partner/staff`.
- Guards (`role.guard.ts`) check the **active** role: staff cannot open tailor or customer pages (verified: `/tailor/dashboard` as staff redirects to `/staff/dashboard`).
- Staff identity: `role MEASUREMENT_STAFF` (`staff` in the app), `employment.employerType` = `tailor` | `partner`, `employment.employerId` (e.g. `tailor_rajesh`). The employer comes from the token on the backend, never from the client.

## 3. Same-number Customer + Tailor login

`9999999999` has `roles: ["customer", "tailor"]`. After OTP the user picks a role; **Switch role** (`/select-role`) changes the active role without a new OTP (`POST /auth/role` on the backend). Orders are the same records seen from two sides: the customer's `Order` and the tailor's `TailorOrderDto` (`deviceOrderId(orderId, tailorId)`).

## 4. Customer order placement

Unchanged: Bag → Book tailor → Review → Place order (COD/online). The order starts as **Awaiting Acceptance** (`confirmed`).

## 5. Tailor acceptance / rejection

Tailor › My Orders › New Requests → order detail (items, fabric, customer, address, due date) → **Accept order** or **Decline** (reason required). Accepting sets the customer status `processing`, shown as **Tailor Accepted**. Stitching is not started by acceptance.

## 6. Staff Management

Tailor › Staff (and Partner › Staff): add / edit / deactivate staff (one phone per staff record; deactivated staff cannot log in). `GET /tailor/staff` now returns `availability: { openJobs, upcomingVisits[] }` per staff member (`staffAvailability()` in `staff-management.utils.ts`).

## 7. Staff login and dashboard

Staff accounts have one role, so login goes straight to **`/staff/dashboard`**:

- **Header** (navy): greeting by time of day, initials avatar, name, employer, notification bell with unread count, today's date.
- **4 summary cards**: Total assigned jobs, Pending measurements, Today's visits, Completed measurements (`staffDashboard()` in `staff-dashboard.utils.ts`).
- **Today's jobs**, **Needs a visit time** (no visit yet), **Coming up** (next 3) — job cards show order number, customer, area, articles × quantity, visit time, assigned date, tailor and status.
- **Job Details** (`/staff/visits/:id`): customer contact and address, assigned date, tailor, partner, instructions, items, visit actions (schedule / confirm / start), Measure button. No prices.
- **Bottom navigation**: Dashboard · My Jobs (`/staff/visits`) · Completed (`/staff/completed`) · Profile (`/staff/profile`: employer details, notifications, switch role if multi-role, log out).

**Security**: `GET /staff/assignments` returns only the signed-in staff member's assignments; another staff member's job id returns 404. After a reassignment the previous staff member no longer sees the job (tested).

## 8. Measurement assignment

Tailor order detail › Measurement Management › **Assign staff / measure myself** → pick staff (availability shown), optional first visit (08:00–20:00, not in the past). A visit within 2 hours of another visit of the same staff member shows a clash warning. **Change who measures** reassigns (same or another staff member). The customer sees **Measurement Pending** with the staff name and visit time.

## 9. Article-wise measurement forms

`assets/mock-data/measurements/measurement-templates.json` defines fields per article (groups, units in/cm, min/max, required, choice fields). Templates exist for Shirt, Pant, Kurta, Blouse, Suit and Sherwani. Each ordered item is its own section/record, so an order with a shirt and a pant gets two forms, two submissions and two approvals.

## 10. Measurement guide assets

`assets/mock-data/measurements/measurement-guides.json`: SVG figures (upper/lower body, front/back) and **marks keyed by template field id**, with per-article overrides (`articles.art_pant`). `MeasurementGuideComponent` renders the figure, highlights the selected field, and shows the field's hint as the instruction.

- Staff form: focusing a field highlights it on the figure; tapping a mark focuses the field.
- Customer review: the same component and JSON under the submitted values.

## 11. Measurement approval (tailor only) and customer review

Changed on 13 Dec 2026; details in MEASUREMENT_MANAGEMENT_WORKFLOW.md §8–§10.

- **Staff** submit typed values, photos of the written sheet, or both, to the **tailor** (`approval_pending`).
- **Tailor** › order › **Review & approve** (`/tailor/orders/:id/items/:itemId/review`): values with changes highlighted, sheet photos, guide, history → **Approve measurements** (confirmation) or **Request correction** (reason) → the same collector submits a new version.
- **Customer** › Order Details › Measurements (`/orders/:orderId/measurements/:tailorOrderId/:itemId`): read-only values, photos and guide. **No Accept / Approve / Reject buttons.** Notices: *Measurement Under Review*, *Measurement Update Pending* (with the tailor's reason), *Approved by your tailor … Stitching can proceed.*
- Nothing is ever auto-approved (reused saved measurements also wait for the tailor). All versions are kept (history).

Customer measurement stages (`customerMeasurementStatus` / `customerOrderStage`): Tailor Accepted → Measurement Pending → Measurement Under Review → Measurement Approved; plus Measurement Update Pending / Reschedule Requested.

## 12. Rescheduling workflow (new)

For a visit that did not happen (before measurements were submitted):

1. Customer, item page: **Visit didn't happen? Request reschedule** → reason (`staff_no_show` | `customer_unavailable` | `other`, details required for other), optional preferred date/time (future, within 30 days). `POST /measurements/orders/{tailorOrderId}/reschedule`.
2. The open visit is cancelled; a `RemeasurementRequestDto` with `kind: 'reschedule'` is created; tailor, collector and partner are notified. Items show **Reschedule Requested**.
3. While the request is not accepted: staff cannot submit (409), the tailor cannot arrange measurements (UI blocked).
4. Tailor: **Accept reschedule** (`POST /tailor/orders/{id}/remeasurements/{requestId}/accept`) → assign the same or another staff member with a new visit. Scheduling the visit completes the request.

Refused with 409: order not accepted, no assignment, a reschedule already open, every item already submitted/approved (use re-measurement instead), visit in progress. Invalid input: 422 with field errors.

## 13. Stitching eligibility

`stitchingEligibility()` (`measurement-workflow.utils.ts`) is the single rule: every item has a latest version **approved by the tailor**, no open re-measurement/reschedule, no pending partner request. `PATCH /tailor/orders/{id}/status {in_progress}` returns **409** otherwise, and the UI shows the gate text instead of **Start stitching**. The backend must enforce the same rule.

## 14. Trial and delivery

Tailor status transitions (`PROGRESS_TRANSITIONS` in `tailor-order.utils.ts`):

```
accepted ──(all approved)──> in_progress ──> stitching_completed ──> ready
                                                   │
                                             schedule trial
                                                   ▼
                                           trial_scheduled ──> trial_completed ──> ready
                                                   └──────> alteration_required ──> ready
ready ──> out_for_delivery ──> delivered      (ready ──> delivered for pickup)
```

- A trial can be scheduled only after **Stitching Completed** (and re-scheduled while pending): within shop hours, on a working day, before the due date.
- **Alteration Required** needs details (≥ 5 characters) and a ready-by date (today … +14 days); stored as `TailorOrderDto.alteration { details, readyBy, recordedAt }` and shown to the tailor and in the customer timeline.

Customer labels (`settings/order-statuses.json`) and mapping (`CUSTOMER_STATUS_FOR`):

| Tailor status | Customer status | Customer label |
|---|---|---|
| requested | confirmed | Awaiting Acceptance |
| accepted | processing | Tailor Accepted (then measurement stages) |
| in_progress | stitching | Stitching In Progress |
| stitching_completed | stitched | Stitching Completed |
| trial_scheduled | trial | Trial Pending |
| alteration_required | alteration | Alteration Required |
| trial_completed | trial_completed | Trial Completed |
| ready | ready | Ready for Delivery |
| out_for_delivery | out_for_delivery | Out for Delivery |
| delivered | delivered | Delivered |

Tailor My Orders tabs: New Requests · Accepted (sub-filter Measurement Pending / Submitted / Approved, `?measurement=`) · Stitching · Trial · Ready · Completed.

## 15. JSON structure

Existing files were extended; no duplicates were created. The transactional files (tailor orders, records, assignments, notifications, earnings) ship **empty** for fresh testing; the unit tests use sample copies in `src/app/testing/fixtures/mock-api`. Device data is cleared with the dev-only `/dev/reset-data` page (see `FRESH_TESTING_DATA_CLEANUP_REPORT.md`).

| Data | File |
|---|---|
| Login accounts, test OTP | `assets/mock-data/auth/login.json` |
| Roles | `assets/mock-data/auth/roles.json` |
| Order statuses + customer labels/steps | `assets/mock-data/settings/order-statuses.json` |
| Tailor orders | `assets/mock-api/tailor/orders.json` |
| Staff (role, employerType, employerId) | `assets/mock-api/measurements/staff.json` |
| Measurement company partners / requests | `assets/mock-api/measurements/partner-companies.json`, `partner-requests.json` |
| Assignments and visits | `assets/mock-api/measurements/assignments.json` |
| Measurement records (all versions) | `assets/mock-api/measurements/records.json` |
| Re-measurement and reschedule requests | `assets/mock-api/measurements/remeasurement-requests.json` (`kind`) |
| Status history / events | `assets/mock-api/measurements/status-history.json` |
| Notifications | `assets/mock-api/measurements/notifications.json` |
| Form templates | `assets/mock-data/measurements/measurement-templates.json` |
| Visual guide | `assets/mock-data/measurements/measurement-guides.json` |

`node scripts/validate-mock-data.mjs` checks references (staff ↔ employer, assignments ↔ staff, statuses, phone format, roles).

## 16. Service architecture

```
Page (signals) → Feature service (TailorOrderService, MeasurementWorkflowService, …)
              → Abstract API (TailorApi, MeasurementApi, AuthApi, …)
                 ├─ Mock*Api   (localStorage tables + JSON fixtures, same rules as the backend)
                 └─ Http*Api   (API_ENDPOINTS → Spring Boot)
```

- Implementation picked by `API_CONFIG.dataSource` (`useFactory`). Switching to the backend changes no page code.
- Shared rules live in pure utils (`measurement-workflow.utils.ts`, `tailor-order.utils.ts`, `staff-*.utils.ts`) so the backend can mirror them one to one.
- `MockMeasurementStore` holds cross-API rules: writes, event log, notifications, completion of requests when a visit is scheduled.
- The customer order status is derived from the tailor order (`customerStatusFromParts` → `OrderService.recordFulfilmentStatus`), never set separately.

New/changed endpoints: `POST /measurements/orders/{id}/reschedule`; `GET /tailor/orders?measurement=pending|submitted|approved`; `PATCH /tailor/orders/{id}/status` accepts `stitching_completed`, `trial_completed`, `alteration_required` (+ `alteration {details, readyBy}`), `out_for_delivery`; `GET /tailor/staff` returns `availability`.

## 17. Routes and components

| Route | Page | Guard |
|---|---|---|
| `/staff` | → `/staff/dashboard` | — |
| `/staff/dashboard` | `StaffDashboardPage` | staff |
| `/staff/visits` | `StaffVisitsPage` (My Jobs) | staff |
| `/staff/completed` | `StaffVisitsPage` (`view: 'completed'`) | staff |
| `/staff/visits/:id` | `StaffVisitDetailPage` (Job Details) | staff |
| `/staff/visits/:id/items/:itemId/measure` | `StaffMeasurePage` | staff |
| `/staff/profile` | `StaffProfilePage` | staff |
| `/staff/notifications` | `StaffNotificationsPage` | staff |
| `/orders/:orderId/measurements/:tailorOrderId/:itemId` | `ItemMeasurementsPage` (read-only review, photos, guide, reschedule) | customer |
| `/tailor/orders/:id/items/:itemId/review` | `TailorMeasurementReviewPage` (approve / request correction) | tailor |
| `/tailor/orders?tab=…&measurement=…` | `TailorOrdersPage` | tailor |
| `/tailor/orders/:id` | `TailorOrderDetailPage` (assign, accept requests, lifecycle, trial, alteration) | tailor |

New components: `StaffJobCardComponent`, `StaffTabBarComponent`, `AlterationSheetComponent`, `MeasurementPhotosComponent` (13 Dec). Reused: `MeasurementGuideComponent`, `VisitSheetComponent`, `TrialSheetComponent`, `MeasurementFormComponent`, `ConfirmDialogComponent`.

## 18. Test accounts and development OTP

Development builds only (`environment.ts` → `api.testLogin: true`). In the production build (`environment.prod.ts` → `testLogin: false`) the mock login refuses every request with 403 *"Sign-in is not available in this build. Test accounts work only in development."*, and production uses the real backend OTP. No real SMS is sent; the numbers are fixtures.

| Mobile | Roles | Notes |
|---|---|---|
| 9999999999 | Customer + Tailor | Tailor account `tailor_rajesh` (Master Rajesh); user `usr_tailor_99999` |
| 7777777777 | Measurement Staff | Ravi Kumar, `staff_ravi`, employerType `tailor`, employerId `tailor_rajesh` |
| 6666666666 | Measurement Staff | Suresh Yadav, `staff_suresh`, Rajesh's staff |
| 8888888888 | Customer | Priya Sharma |
| 9444444444 / 9454545454 | Partner admin | MeasureRight / FitPro |

**OTP: `123456`** (`login.json` → `testOtp`).

## 19. Test results

### 13 Dec 2026: tailor-only approval and sheet photos

- Unit tests: 598 / 598 passed.
- Browser end-to-end test: 72 / 72 checks passed.

Details are in MEASUREMENT_MANAGEMENT_WORKFLOW.md §17. The 12 Dec results below predate this change: where they say the customer approves, the tailor now approves.

### 12 Dec 2026

- **Unit/integration**: `ng test` — **551 / 551 passed** (62 files). New `order-lifecycle.spec.ts` covers customer stage labels, reschedule (422 validation, 409 duplicate, staff blocked until accepted, reassignment, staff isolation), the full lifecycle with alteration and the customer status sequence, the Accepted-tab measurement filter, staff availability and clash, dashboard counts, and test login refused when `testLogin` is off.
- **Lint**: `ng lint` — all files pass. **Types**: `tsc` app + spec — no errors. **Mock data**: validator OK.
- **End-to-end (headless Chrome via CDP, 390 × 844 mobile viewport, development build)**: **52 / 52 checks passed**, no console errors, no off-site requests. Covered:
  - unregistered number refused (at the time; new numbers now sign up — see TAILOR_REGISTRATION_AND_PROFILE_WORKFLOW.md), wrong OTP refused;
  - one number → Customer/Tailor role selection, role switch without OTP;
  - order placed → Awaiting Acceptance → tailor accepts → **Tailor Accepted**;
  - staff availability and double-booking warning; Ravi assigned → **Staff Assigned**;
  - customer reschedule (reason required) → tailor accepts → reassigned to Suresh → Ravi no longer sees the job → reassigned back to Ravi;
  - staff login straight to the dashboard; staff blocked from tailor pages; dashboard header, 4 cards, job card, bottom navigation;
  - Job Details, start visit, dynamic shirt form, guide highlights the focused field, required-field errors, submit → Completed tab;
  - tailor Accepted › Measurement Submitted filter; stitching blocked before approval;
  - customer sees **Measurement Submitted**, read-only review with the guide, approves;
  - Stitching → no trial before Stitching Completed → trial → alteration (validation) → customer sees **Alteration Required** → Ready → Out for Delivery → Delivered;
  - customer status history `confirmed > processing > stitching > stitched > trial > alteration > ready > out_for_delivery > delivered`;
  - staff screens fit a 320 px screen.
- **Not verified on a real device**: the run used desktop Chrome in mobile emulation, not an Android/iOS build. Push notifications and SMS are not part of the mock.

## 20. Pending work and known limitations

- **Waistcoat**: no waistcoat article exists in the catalogue (`articles.json`) or pricing, so there is no waistcoat template. Adding it needs a catalogue article, tailor prices and a template; the guide works by field id, so existing marks are reused.
- **Backend**: the production build needs the Spring Boot API for login and all data; the backend must enforce stitching eligibility, staff isolation, the reschedule rules and the status transitions above.
- **Trial Completed** is optional: the tailor can go from Trial Pending straight to Alteration Required, or record Trial Completed and then Ready.
- After an alteration, the order goes to Ready (no second trial step in the UI). The customer status pipeline allows Alteration → Trial if a re-trial is added later.
- Staff dashboard counts are computed on the device from the staff member's own assignments; a backend summary endpoint can replace `staffDashboard()` later without UI changes.
