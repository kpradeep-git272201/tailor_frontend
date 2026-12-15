# End-to-End Test Cases — Customer → Tailor → Staff → Measurement → Approval → Stitching → Trial → Delivery

Manual test cases for the development build with mock data. Run them in order: later cases use the order created in earlier ones. Record **Pass / Fail** and notes in the last column of each case.

## Setup

| Item | Value |
|---|---|
| App | `ng serve` → `http://localhost:4200` (development build only) |
| Device | Chrome, DevTools device toolbar at 390 × 844 (or a phone on the same network) |
| OTP | `123456` (test accounts only, never in production) |
| Customer + Tailor | **9999999999** (Test Customer / Master Rajesh) |
| Measurement Staff | **7777777777** (Ravi Kumar, employer Master Rajesh) |
| Second staff | **6666666666** (Suresh Yadav, Master Rajesh) |
| Customer only | **8888888888** (Priya Sharma) |
| New numbers (sign-up) | **9123456780**, **9123456781** — any 10-digit number starting with 6–9 that is not a test account |
| Fabric used | `Royal Blue Denim` (Shirt) — `/articles/art_shirt/fabrics/fab_shirt_blue_cloth` |
| Second article | `Custom Tailored Slim Chino` (Pant) — `/articles/art_pant/fabrics/fab_pant_chinos` |
| Shop hours (Rajesh) | Mon–Sat, 10:00–19:00 |
| Visit hours | 08:00–20:00, within 30 days, before the delivery date |

**Switch role** below means: menu or profile → **Switch role** → pick the role. No new OTP is needed.

---

## A. Fresh start and login

### TC-01 Reset test data
**Precondition:** none.

| # | Step | Expected result |
|---|---|---|
| 1 | Open `/dev/reset-data` | "Reset test data" page, "Development only · mock data", the **Will be cleared** and **Kept** lists with counts |
| 2 | Tap **Clear test data** | Dialog "Clear all test data?"; **Clear data** is disabled |
| 3 | Type `RESET`, tap **Clear data** | App reloads; "Test data cleared — N records removed"; every row shows `→ 0` |
| 4 | Tap **Start fresh testing (log in)** | Login page |

Pass / Fail: ____

### TC-02 New number signs up; an invalid number is refused
| # | Step | Expected result |
|---|---|---|
| 1 | Enter `5123456789`, tap **Continue** | Stays on Login; error "Enter a valid 10-digit mobile number starting with 6–9." |
| 2 | Enter `9123456780`, tap **Continue**, OTP `123456` | **Select role** with **Customer** and **Tailor**; Tailor reads "New tailor? Set up your profile and shop…" (no other roles) |
| 3 | Open `/tailor/dashboard` in the address bar | Sent back to **Select role** (not a tailor yet) |

Full tailor registration and role selection: TC-27 – TC-33.

Pass / Fail: ____

### TC-03 Wrong OTP is refused
| # | Step | Expected result |
|---|---|---|
| 1 | Enter `9999999999`, tap **Continue** | OTP screen |
| 2 | Enter `000000` | Error "Invalid OTP. Please enter the test OTP: 123456"; stays on OTP |

Pass / Fail: ____

### TC-04 One number, two roles
| # | Step | Expected result |
|---|---|---|
| 1 | Enter OTP `123456` | **Select role** screen with **Customer** and **Tailor** |
| 2 | Choose **Customer** | Home page |
| 3 | Switch role → **Tailor** | Tailor Dashboard, no OTP asked |
| 4 | Switch role → **Customer** | Home page |

Pass / Fail: ____

---

## B. Order placement and tailor decision

### TC-05 Customer places an order (Order A)
**Precondition:** logged in as Customer.

| # | Step | Expected result |
|---|---|---|
| 1 | Open the Royal Blue Denim fabric, tap **Add to bag** | Bag shows 1 item |
| 2 | Tick the item, tap **Book Tailor**, select **Master Rajesh** | Item shows the tailor |
| 3 | Tap **Place order**, choose **Cash on delivery**, confirm | Confirmation page with order number (note it: **Order A**) |
| 4 | Open **My Orders** | Order A with status **Awaiting Acceptance** |
| 5 | Open Order A | Status **Awaiting Acceptance**; measurements card "Awaiting Acceptance" |

Pass / Fail: ____  Order A number: ________

### TC-06 Tailor declines an order (Order B)
**Precondition:** place a second order the same way (Oxford Blue Cotton, Master Rajesh) → **Order B**.

| # | Step | Expected result |
|---|---|---|
| 1 | Switch role → Tailor → **My Orders › New Requests** | Order A and Order B listed |
| 2 | Open Order B | Full details: items, fabric, customer, address, due date; **Accept order** and **Decline** |
| 3 | Tap **Decline**, submit without a reason | Field error, not declined |
| 4 | Choose "I'm fully booked", confirm | Status **Declined** |
| 5 | Switch role → Customer → My Orders → Order B | Status **Cancelled**; timeline note "Declined by the tailor: I'm fully booked"; measurements card "Declined" |

Pass / Fail: ____

### TC-07 Tailor accepts Order A
| # | Step | Expected result |
|---|---|---|
| 1 | Switch role → Tailor → open Order A → **Accept order** | Status **Accepted**; Measurement Management card shows **Measurement Pending** |
| 2 | Check the actions area | No **Start stitching** button; note says stitching appears after you approve the measurements |
| 3 | Switch role → Customer → My Orders | Order A shows **Tailor Accepted** |

Pass / Fail: ____

---

## C. Staff assignment

### TC-08 Assign staff with visit-time validation
**Precondition:** Tailor, Order A open.

| # | Step | Expected result |
|---|---|---|
| 1 | Tap **Assign staff / measure myself** | Sheet lists only Rajesh's staff (Ravi Kumar, Suresh Yadav), each with availability (e.g. "No open jobs" / "1 open job") |
| 2 | Pick **Ravi Kumar**, date tomorrow, time **22:00**, confirm | Error "Choose a time between 8 AM and 8 PM" |
| 3 | Change the time to **11:00**, confirm | Sheet closes; Assigned staff **Ravi Kumar**; visit tomorrow 11:00 |

Pass / Fail: ____

### TC-09 Double-booking warning
| # | Step | Expected result |
|---|---|---|
| 1 | Tap **Change who measures**, pick Ravi, tick plan a visit, date tomorrow, time **11:30** | Warning "Ravi Kumar already has a visit at … 11:00 AM. Pick another time or staff member." |
| 2 | Close the sheet without saving | Assignment unchanged |

Pass / Fail: ____

### TC-10 Customer sees Measurement Pending with the staff member
| # | Step | Expected result |
|---|---|---|
| 1 | Switch role → Customer → My Orders | Order A: **Measurement Pending** |
| 2 | Open Order A | Measurements card: **Measurement Pending**, staff **Ravi Kumar**, visit date and time |

Pass / Fail: ____

---

## D. Reschedule and reassignment

### TC-11 Customer requests a reschedule
**Precondition:** Customer, Order A open.

| # | Step | Expected result |
|---|---|---|
| 1 | Tap the Shirt item's **Details** | Item page with "Visit didn't happen? Request reschedule" |
| 2 | Tap it, then **Send request** without choosing a reason | Field error |
| 3 | Choose **Staff did not visit**, set a preferred date/time in the past, send | Error "Choose a time in the future" |
| 4 | Set a preferred time 3 days ahead at 11:00, **Send request** | Notice "You asked to reschedule the visit: “Staff did not visit”…"; item shows **Reschedule requested** |
| 5 | Try to request again | Not offered (one open request at a time) |

Pass / Fail: ____

### TC-12 Staff is blocked while the reschedule waits
| # | Step | Expected result |
|---|---|---|
| 1 | Log out, log in as **7777777777** | Opens **Staff Dashboard** directly (no role selection) |
| 2 | Open the Order A job | The visit is cancelled; measurements cannot be submitted until the tailor accepts the request |

Pass / Fail: ____

### TC-13 Tailor accepts and reassigns
| # | Step | Expected result |
|---|---|---|
| 1 | Log in as 9999999999 → Tailor → Order A | Card "Visit reschedule requested" with reason and preferred time; **Accept reschedule**; note "Accept the re-measurement request before arranging new measurements" |
| 2 | Tap **Accept reschedule** | Dialog "Accept the reschedule request?" → **Accept** |
| 3 | **Change who measures** → **Suresh Yadav**, the customer's preferred date, 11:00 | Assigned staff **Suresh Yadav** |
| 4 | Log in as **7777777777** | Order A is **not** in Ravi's jobs |
| 5 | Log in as 9999999999 → Tailor → Order A → **Change who measures** → **Ravi Kumar**, preferred date 11:00 | Assigned staff **Ravi Kumar** again |

Pass / Fail: ____

---

## E. Staff dashboard and measurement

### TC-14 Staff dashboard
**Precondition:** logged in as 7777777777.

| # | Step | Expected result |
|---|---|---|
| 1 | Look at the header | "Good morning/afternoon/evening, Ravi Kumar", initials **RK**, "Measurement staff · Master Rajesh", bell, today's date |
| 2 | Look at the summary cards | 4 cards: Total assigned jobs, Pending measurements, Today's visits, Completed measurements |
| 3 | Look at the job sections | Order A under **Coming up** (or **Today's jobs** if the visit is today): order number, customer, area, "Shirt × 1 · 1 piece", visit time, "Assigned … · Master Rajesh" |
| 4 | Look at the bottom bar | **Dashboard · My Jobs · Completed · Profile** |
| 5 | Open `/tailor/dashboard` in the address bar | Redirected back to the Staff Dashboard |

Pass / Fail: ____

### TC-15 Job details and start visit
| # | Step | Expected result |
|---|---|---|
| 1 | Tap the Order A card | **Job Details**: customer name, phone, address, assigned date, tailor, items; no prices (no ₹) |
| 2 | Tap **Start visit**, confirm | Visit status **in progress**; **Measure** button on the item |

Pass / Fail: ____

### TC-16 Submission method, sheet photos, guide, draft
| # | Step | Expected result |
|---|---|---|
| 1 | Tap **Measure** | "Take Measurements" with **How are you submitting?**: *Typed values*, *Photos*, *Both* |
| 2 | Choose **Photos**, tap **Submit to tailor** | Error "Add at least one photo of the written measurements"; no typed fields or guide shown |
| 3 | **Upload from gallery** a PDF or GIF | Error that only JPG, PNG or WebP images are accepted |
| 4 | **Upload from gallery** two photos of a written sheet (or **Take photo** on a phone) | Two pages with previews; tap a page to open it full screen |
| 5 | **Remove** page 2; **Replace** (or **Retake**) page 1 | One page left, showing the new photo |
| 6 | Choose **Both** | The photo stays; the Shirt form (grouped, in/cm) and the visual guide return |
| 7 | Tap **Submit to tailor** with fields empty | Field errors on required fields; nothing submitted |
| 8 | Tap into **Chest** | Chest is highlighted on the figure with its instruction |
| 9 | Enter neck 15, chest 40, shoulder 17, waist 34, sleeve 24, length 28; **Save draft** | "Draft saved"; the guide marks those points (✓) and shows "X of Y points measured" |
| 10 | Enter a value out of range (e.g. chest 5) | Field error with the allowed range; fix it back to 40 |
| 11 | Choose Fit **Slim**, tap **Submit to tailor** → **Submit** | Back on Job Details; item **Submitted** |
| 12 | Open **Completed** tab | Order A listed |

Pass / Fail: ____

### TC-17 Tailor: approval pending, stitching still blocked
| # | Step | Expected result |
|---|---|---|
| 1 | Log in as 9999999999 → Tailor → **My Orders › Accepted › Approval Pending** | Order A listed |
| 2 | Open Order A | Item **Measurement Approval Pending**, method "Typed values + sheet photos"; **Review & approve** button; no **Start stitching** |

Pass / Fail: ____

---

## F. Review and approval

### TC-18 Customer sees Under Review (read-only)
| # | Step | Expected result |
|---|---|---|
| 1 | Switch role → Customer → My Orders | Order A: **Measurement Under Review** |
| 2 | Open Order A → Measurements → **View (under review)** | Notice "Measurement Under Review"; read-only values (no input boxes), "Measurement collected by Ravi Kumar", the sheet photo (tap to view), the visual guide |
| 3 | Look for approval controls | **No** Accept, Approve, Reject or Correction buttons; photos have no Remove/Replace |

Pass / Fail: ____

### TC-19 Tailor requests a correction; staff resubmits
| # | Step | Expected result |
|---|---|---|
| 1 | Switch role → Tailor → Order A → **Review & approve** | Version 1: method, values, sheet photo, guide; **Approve measurements** and **Request correction** |
| 2 | **Request correction**, send with reason `no` | Error "Tell the measurer what to correct (at least 5 characters)" |
| 3 | Reason `Sleeve is too short`, send | **Correction Required** with the reason; stitching still blocked |
| 4 | Switch role → Customer → My Orders | Order A: **Measurement Update Pending**; the item page shows the tailor's reason |
| 5 | Log in as 7777777777 → Order A job | Item **Correction Required** with "Sleeve is too short" |
| 6 | **Measure** | Form pre-filled from version 1 (method *Both*, values, photo) with the correction note; change sleeve to 25, **Submit to tailor** | 
| 7 | Job Details | Item **Submitted** |

Pass / Fail: ____

### TC-19a Tailor approves
| # | Step | Expected result |
|---|---|---|
| 1 | Log in as 9999999999 → Tailor → Order A → **Review & approve** | Version 2; the changed sleeve is highlighted with "was 24"; history shows version 1 with the correction reason |
| 2 | Tap **Approve measurements** → **Approve** | "You approved this version" with date; status **Measurement Approved** |
| 3 | Switch role → Customer → My Orders | Order A: **Measurement Approved**; item page "Approved by your tailor on … Stitching can proceed." |
| 4 | Account › Notifications | "Measurement approved … Stitching can proceed" |

Pass / Fail: ____

### TC-19b Photos-only submission
| # | Step | Expected result |
|---|---|---|
| 1 | On another order, staff chooses **Photos**, adds one sheet photo, **Submit to tailor** | Item **Submitted**; no typed values needed |
| 2 | Tailor › **Review & approve** | Method "Photos of written sheet"; the photo is shown, no values table; tailor can approve or request a correction |

Pass / Fail: ____

---

## G. Stitching, trial, alteration, delivery

### TC-20 Start and complete stitching
| # | Step | Expected result |
|---|---|---|
| 1 | Order A (tailor) | Measurement status **Measurement Approved**; **Start stitching** shown; no **Schedule trial** |
| 2 | **Start stitching** → confirm | Status **Stitching**; customer sees **Stitching In Progress** |
| 3 | **Complete stitching** → confirm | Status **Stitching completed**; **Schedule trial** appears |

Pass / Fail: ____

### TC-21 Schedule a trial
| # | Step | Expected result |
|---|---|---|
| 1 | **Schedule trial** → pick a Sunday | Error "Your shop is closed on that day" |
| 2 | Pick a weekday at 20:00 | Error "Choose a time between 10:00 and 19:00" |
| 3 | Pick a date after the due date | Error "The trial must be on or before the due date" |
| 4 | Weekday in 2–5 days, 11:00, **At my shop**, **Save trial** | Status **Trial pending**; trial date shown |
| 5 | Customer → My Orders | **Trial Pending** |

Pass / Fail: ____

### TC-22 Alteration required
| # | Step | Expected result |
|---|---|---|
| 1 | Tailor → Order A → **Alteration required** → **Save alteration** empty | Field errors on details and ready-by date |
| 2 | Details `Take in the waist by 1 inch`, ready-by 20 days ahead, save | Error: ready-by must be within 14 days |
| 3 | Change ready-by to 3 days ahead, save | Status **Alteration required**; trial card shows the alteration note and ready-by date |
| 4 | Customer → My Orders | **Alteration Required**; order timeline shows the step |

Pass / Fail: ____

### TC-23 Ready → Out for delivery → Delivered
| # | Step | Expected result |
|---|---|---|
| 1 | Tailor → **Ready for delivery** → confirm | Status **Ready for delivery**; customer **Ready for Delivery** |
| 2 | **Out for delivery** → confirm | Customer **Out for Delivery** |
| 3 | **Mark as delivered** → confirm | "Delivered …. Your earning is in Earnings."; order in **Completed** tab |
| 4 | Customer → My Orders → Order A | **Delivered**; timeline: Awaiting Acceptance → Tailor Accepted → Stitching In Progress → Stitching Completed → Trial Pending → Alteration Required → Ready for Delivery → Out for Delivery → Delivered |

Pass / Fail: ____

**Alternative path (optional):** at TC-22 tap **Trial completed** instead → status **Trial completed** → **Ready for delivery**; the customer sees **Trial Completed**.

---

## H. Multiple articles and rules

### TC-24 Two articles: separate forms and approvals (Order C)
| # | Step | Expected result |
|---|---|---|
| 1 | Customer: add Royal Blue Denim (Shirt) and Slim Chino (Pant), book Master Rajesh, place order → **Order C** | One order with two items |
| 2 | Tailor: accept, assign Ravi tomorrow 11:00 | — |
| 3 | Staff: Start visit | Job shows two items: Shirt and Pant, each with **Measure** |
| 4 | Measure and submit **Shirt** only | Shirt **Submitted**, Pant still pending; Pant form has pant fields (waist, hip, thigh, knee, inseam, length, bottom) |
| 5 | Tailor approves Shirt (**Review & approve**) | — |
| 6 | Tailor opens Order C | No **Start stitching**; gate "(1/2 approved)" |
| 7 | Staff submits Pant; tailor approves Pant | — |
| 8 | Tailor opens Order C | **Start stitching** shown |

Pass / Fail: ____

### TC-25 Staff profile and logout
| # | Step | Expected result |
|---|---|---|
| 1 | Log in as 7777777777 → **Profile** | Name, phone, **Measurement Staff**, Works for **Master Rajesh**, Type **Tailor**; no Switch role (one role) |
| 2 | **Notifications** | Job updates (assigned, visit changes, approvals) |
| 3 | **Log out** → confirm | Login page; back button does not reopen staff pages |

Pass / Fail: ____

### TC-26 Data isolation
| # | Step | Expected result |
|---|---|---|
| 1 | Log in as **6666666666** (Suresh) | Staff Dashboard without Order A / Order C (assigned to Ravi) |
| 2 | Open `/staff/visits/<Ravi's job id>` (copy from Ravi's URL) | "This assignment was not found" |
| 3 | Log in as **8888888888** (another customer) → My Orders | None of the 9999999999 orders |

Pass / Fail: ____

---

## I. Tailor registration and shop profile

Reset the data first (TC-01) so the new numbers start fresh. Keep two small JPG/PNG photos on the device, plus one file over 5 MB or a GIF.

### TC-27 New tailor registers (fresh number)
| # | Step | Expected result |
|---|---|---|
| 1 | Log in with `9123456780`, OTP `123456`, choose **Tailor** | **Tailor registration**, "Step 1 of 5 · Personal details"; mobile shows `+91 9123456780` and cannot be edited |
| 2 | Tap **Next** with the name empty | Stays on step 1; "Enter your full name" |
| 3 | Name `Meena Devi`, Gender **Female**, tap **Next** | Step 2 Shop information (the draft is saved) |
| 4 | Shop name `Meena Stitch House`, description of 20+ characters, shop phone `9123400000`, experience `9`, turn on **Opening hours**, **Next** | Step 3 Address & location |
| 5 | Tap **Use current location** and allow it | "Location saved", empty address fields filled; check them. Or type: `14 Station Road`, `Kamla Nagar`, `Agra`, `282005`, **Uttar Pradesh** |
| 6 | **Next** → step 4; tap **Next** without photos | "Add a profile picture" |
| 7 | Profile picture → **Gallery** → choose the GIF / the >5 MB file | "Choose a JPG, PNG or WebP image." / "Choose an image smaller than 5 MB." |
| 8 | Add a profile picture, a shop logo (**Camera** on a phone) and 2 shop photos | Round profile preview, square logo, 2 photo tiles with ✕ |
| 9 | **Next** | Review lists all details; "2 shop photos" |
| 10 | **Submit profile** | Tailor Dashboard: photo, **Meena Devi**, logo + **Meena Stitch House**, "New · Kamla Nagar, Agra", profile card with **Edit profile** |

Pass / Fail: ____

### TC-28 Customer sees the new tailor
| # | Step | Expected result |
|---|---|---|
| 1 | Log out, log in with `8888888888` | Home (customer) |
| 2 | Open **Tailors** | 5 tailors; **Meena Devi** with her photo, shop name + logo, rating **New**, location, "9+ yrs exp" |
| 3 | Tap **View shop** | Description, "Open 10:00 – 19:00", 2 shop photos. No email, gender or login number anywhere |
| 4 | Bag → **Book Tailor** → pick tailor | Meena shows stitching **Not offered** until she sets prices (Tailor menu → Stitching prices); the other tailors work as before |

Pass / Fail: ____

### TC-29 Unfinished registration is resumed
| # | Step | Expected result |
|---|---|---|
| 1 | Log in with `9123456781`, choose **Tailor**, name `Ravi Darzi`, **Next** | Step 2 |
| 2 | Shop name `Ravi Tailors`, tap **Save draft and finish later** | Select role screen; Tailor reads "Finish your tailor profile and shop setup…" |
| 3 | Log out, log in again with `9123456781` | Registration opens directly at **Step 2 of 5** with `Ravi Tailors` filled (no role selection, no dashboard) |
| 3a | Refresh the page; then open `/login` | Still step 2; `/login` returns to the registration |
| 4 | Open `/dev/reset-data` (do not clear) | "Tailor profiles registered on this device" counts 1 for this number's attempts (no duplicates) |

Pass / Fail: ____

### TC-30 Existing tailor goes straight to the dashboard
| # | Step | Expected result |
|---|---|---|
| 1 | Log in with `9999999999`, choose **Tailor** | Tailor Dashboard (no registration); shop **Rajesh Tailors** |
| 2 | Open `/tailor/register` | Back on the Tailor Dashboard |

Pass / Fail: ____

### TC-31 Customer becomes a tailor (one account, two roles)
| # | Step | Expected result |
|---|---|---|
| 1 | Log in with `8888888888` → Menu | **Register as Tailor** row (no "Switch to Tailor") |
| 2 | Tap it, fill step 1, **Save draft and finish later** | Select role offers Customer and Tailor ("Finish your tailor profile…") |
| 2a | **Customer** → Menu → **Switch to Tailor** | Registration resumes at the saved step; complete it (as TC-27) → Tailor Dashboard |
| 3 | Log out, log in with `8888888888` | **Select role** now offers Customer and Tailor |
| 4 | **Customer** → Menu → **Switch to Tailor** | Tailor Dashboard of the same account, no OTP |

Pass / Fail: ____

### TC-33 New number always reaches Role selection
| # | Step | Expected result |
|---|---|---|
| 1 | Log in with `9123456782`, OTP `123456` | **How would you like to continue?** with exactly Continue as Customer / Continue as Tailor; no profile setup |
| 2 | Open `/tailor/register`, then `/` | Back on Select role both times |
| 3 | **Continue as Customer** | Home; Menu shows **Register as Tailor**; `/tailor/register` → Home |
| 4 | Log out, log in with `9123456782` | Home directly; no tailor profile was created |

Pass / Fail: ____

### TC-32 Edit the tailor profile
| # | Step | Expected result |
|---|---|---|
| 1 | Log in with `9123456780` | Tailor Dashboard directly (only role) |
| 2 | **Edit profile** | "Edit tailor profile", saved details; step dots can be tapped |
| 3 | Step 2: shop name `Meena Couture`; step 4: replace the profile picture and the logo, remove one shop photo, add another | Previews update |
| 4 | **Save changes now** | Dashboard shows **Meena Couture** and the new photo; Tailor menu → summary shows Meena Couture |
| 5 | As a customer, open **Tailors** | Same tailor (one card), new shop name and photos |

Pass / Fail: ____

---

## Not testable manually here

| Rule | Covered by |
|---|---|
| Test login refused in the production build | Unit test (`order-lifecycle.spec.ts`, `testLogin: false` → 403); `/dev/reset-data` has no route in production (`dev-data-reset.service.spec.ts`) |
| Another user's image ids, a second profile per user, self-granting the TAILOR role (403) | Unit tests (`tailor-registration.spec.ts`) |
| Stitching refused by the API before approval (409) | Unit tests (`mock-measurement.api.spec.ts`, `order-lifecycle.spec.ts`, `measurement-approval.spec.ts`) |
| Customer / staff calling the tailor approval endpoint (403); another user's sheet photo id (422); approving an older version (409) | Unit tests (`measurement-approval.spec.ts`, `measurement-management.spec.ts`) |

## Result summary

| Area | Cases | Passed | Failed | Notes |
|---|---|---|---|---|
| A. Fresh start and login | TC-01 – TC-04 | | | |
| B. Order and tailor decision | TC-05 – TC-07 | | | |
| C. Staff assignment | TC-08 – TC-10 | | | |
| D. Reschedule | TC-11 – TC-13 | | | |
| E. Staff and measurement | TC-14 – TC-17 | | | |
| F. Review and approval | TC-18 – TC-19b | | | |
| G. Stitching → delivery | TC-20 – TC-23 | | | |
| H. Multiple articles and rules | TC-24 – TC-26 | | | |
| I. Tailor registration and role selection | TC-27 – TC-33 | | | |

Tester: ____________ Date: ____________ Build: ____________
