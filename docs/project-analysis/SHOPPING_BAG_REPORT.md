# Shopping Bag & Add to Bag — Implementation Report

Date: 2026-12-03

## Flow

Article listing → Fabric details → **Add to Bag** → `/bag` (Shopping Bag).
The bag also opens from the **Cart** tab on Home and on the Article listing. The tab shows a badge with the number of items.

## Files

### Created

| File | Purpose |
|---|---|
| `src/app/core/models/bag.models.ts` | `BagEntry` (stored), `BagCharges`, `BagLine`/`BagGroup`/`BagTotals`/`BagView` (resolved for display), `MAX_BAG_QUANTITY = 10` |
| `src/app/core/utils/bag.utils.ts` | Pure functions: entry id, quantity clamp, add/merge, colour change, totals, `buildBagView` |
| `src/app/core/services/shopping-bag.service.ts` | All bag state and logic, plus localStorage persistence |
| `src/app/features/bag/pages/shopping-bag/shopping-bag.page.{ts,html,scss}` | Shopping Bag page |
| `src/assets/mock-data/bag/bag-charges.json` | Delivery (₹0) and handling (₹9) charges, kept as data rather than code |
| Specs: `bag.utils.spec.ts`, `shopping-bag.service.spec.ts`, `shopping-bag.page.spec.ts` | Unit and component tests |

### Modified

| File | Change |
|---|---|
| `src/app/app.routes.ts` | Lazy `bag` route |
| `article-details.page.{ts,html,scss}` | Add to Bag calls `ShoppingBagService.addItem(fabricId, variantId, 1)` and then opens `/bag`. Shows "N already in your bag" |
| `home.page.{ts,html,scss}`, `articles.page.{ts,html,scss}` | Cart tab opens `/bag` and shows a count badge |
| `scripts/validate-mock-data.mjs` | Validates `bag-charges.json` |
| Specs for details, articles and home | Updated for the new behaviour |

No other pages, routes or dependencies were changed.

## Implementation details

- **Stored data is references only.** Each entry is `{ id, fabricId, variantId, quantity, addedAt }`. Name, image, colour, article, category and price are resolved from the catalog JSON when the page is displayed, so master data is never duplicated.
- **Stable ids and duplicates.** The entry id is `fabricId__variantId`. Adding the same fabric and colour again increases its quantity instead of creating a new line. A different colour of the same fabric becomes a separate line. Quantity is limited to 1–10.
- **Live totals.** `getBagView()` combines the catalog with the bag's `BehaviorSubject`. Any change (add, +/−, remove, colour switch) recalculates the item total, charges and grand total. No charges are applied when the bag is empty.
- **Persistence.** localStorage key `tailor_app_bag`. Ionic Storage is not installed, and AuthService already uses localStorage. Unreadable or invalid stored data is ignored, and stored quantities are clamped to the allowed range.
- **Backend-ready.** Components only call service methods (`addItem`, `increment`, `decrement`, `removeItem`, `changeVariant`, `clear`). A Cart API can replace the storage layer inside `ShoppingBagService` without changing the page.
- **UI.**
  - No delivery address card (removed at the user's request; there is no address feature).
  - Items grouped as "Fabric: <category>".
  - Each item card shows the image, article, name, colour, line price with the unit price, a quantity stepper, a remove button and colour dots (shown when a fabric has more than one colour).
  - Bill Details card.
  - Sticky footer with the grand total.
  - An Undo bar after a remove.
  - An empty state with Continue Shopping.
  - Supports reduced motion; content width is capped at 480px.

## Verification

All checks were run from `D:\Project\tailor_forntend`. Vitest fails to start from a lowercase `d:\` path.

| Check | Result |
|---|---|
| `npm run validate:mock-data` | OK |
| `ng build` (production) | Success, no warnings; `shopping-bag-page` chunk 21.5 kB (5.2 kB gzip) |
| `ng test` | 20 files, 172 tests passed |
| `ng lint` | Clean |
| Headless Chrome walkthrough (390×844, production build) | 16/16 checks passed, no console errors |

The browser walkthrough covered:

- details → Add to Bag → `/bag` with the right fabric, colour, image and price;
- bill = ₹499 + ₹9 = ₹508;
- adding the same item again gives quantity 2 on one line;
- + and − update the grand total (₹1,506 / ₹1,007);
- a second product adds a second line under its own fabric group;
- the bag survives a page reload;
- the Home Cart badge shows 3, and the Cart tab opens the bag;
- Remove followed by Undo restores the item;
- removing the last item shows the empty state, and storage becomes `[]`;
- Continue Shopping goes to Home, and the badge disappears.

## Remaining issues / not implemented

- **Place Order and Auto Assign** from the reference were not added, because no checkout or order flow exists. **Book Tailor** reuses the existing `/tailors` page.
- **Charges** (₹0 delivery, ₹9 handling) come from the reference image and live in `bag-charges.json`. Confirm the real values.
- **Prices are live, not snapshotted.** A catalog price change updates bag totals. Fabrics without a `price` in the JSON show ₹0.
- **Entries whose fabric is removed from the catalog** are hidden from the bag but stay in storage.
- **Colour switching inside the bag** is covered by unit tests only. Every fabric in the current mock data has a single variant, so the colour dots don't appear in the real app yet.
- **Wishlist** on the details page is still local page state and is not persisted.
- **No cross-tab sync** of the bag between browser tabs.

---

## Update 2026-12-04 — "Add More Item" (several articles per fabric)

### Behaviour

- Every confirmed card has **+ Add More Item**. It inserts a **pending** card directly below with the same fabric, colour and price, quantity 1 and no article. Focus moves to the new card's Article dropdown.
- Each card has an **Article** dropdown. Its options come from `articles.json`, nothing is hardcoded.
  - Articles already used on another line of the same fabric + colour are disabled and marked "(in bag)".
  - Other fabrics, and other colours of the same fabric, are not affected.
- **Pending** cards (dashed amber border, "Not in bill yet") are not counted, billed or saved.
  - Selecting an article confirms the card and adds it to the bill immediately.
  - Choosing "Select article" again makes a card pending and takes it out of the bill.
- Deleting a card updates the disabled options and the bill. Deleting a pending card shows no Undo.
- **+ Add More Item** is disabled once every article is used for that fabric + colour.
- **Book Tailor** is disabled while nothing is confirmed.
- The bottom link was renamed from "+ Add more items" to "Browse more fabrics" so it doesn't clash with the new button.

### Data

- `BagEntry` is now `{ id, fabricId, variantId, articleId | null, quantity, addedAt }`.
  - `id` is a generated, stable line id.
  - `articleId: null` means pending.
  - The bag view exposes `selectionStatus`, `unitPrice`, `articleOptions` and `canAddMore`. These are derived, not stored.
- **Uniqueness rule:** fabric + colour + article. Add to Bag on the details page now passes the page's article.
- **Old saved bags:** lines saved before this change (no `articleId`) are converted once to the fabric's own article. That is a single `fabrics.json` lookup at start-up.
- **Where the logic lives:** in `ShoppingBagService` (`addMoreItem`, `selectArticle`, `quantityOf`) and the pure functions in `bag.utils.ts` (`insertPendingAfter`, `selectEntryArticle`, `takenArticleIds`, `restoreEntry`). No JSON files changed.

### Verification

- `ng test`: 192 / 192 passed. `ng lint`: clean. `validate:mock-data`: OK. Production build: OK.
- **Add More Item walkthrough** (headless Chrome, production build, Linen fabric "Oxford Blue Cotton" ₹549): all 12 scenarios from the task plus 4 extra checks passed, with no console errors. The extra checks were:
  - the dropdown lists articles from the JSON;
  - the pending card is not billed;
  - focus moves to the new card;
  - Add to Bag merges into the existing line.
- The original bag walkthrough was re-run: 16/16 passed.

### Open points

- The dropdown lists **all** articles, as the task asked. `articles.json` also says which fabric categories each article supports (`categoryIds`; for example, Blouse lists no linen). Limiting the list to those is a one-line filter in `buildBagView` if that is wanted.
- Pending cards are kept only in memory, so they disappear on refresh, as specified.
- Price is per fabric: every article from the same fabric costs the same, as specified.

---

## Update 2026-12-04 — "Auto Assign Tailor" button

- **Footer layout:** two rows. The Grand Total is on top. Below it are two equal-width buttons: **Auto Assign Tailor** (new, outlined teal `.btn-secondary`) and **Book Tailor** (unchanged filled `.btn-primary`, still opens `/tailors`). Both are disabled while nothing is confirmed.
- **Auto Assign Tailor:** calls `ShoppingBagPage.onAutoAssignTailor()`, which opens the existing `/tailors` route with `?assign=auto`. There is no assignment algorithm or API yet. The Tailors page doesn't read the flag yet; the future auto-assignment can start from there.
- **Spacing:** the bottom spacer and the Undo bar position were raised to fit the taller footer.
- **Verification:**
  - Unit tests: 192/192 passed, including a new check that the button navigates. Lint is clean and the production build passes.
  - Browser check (390 px):
    - both buttons sit on one row with no text overflow;
    - the content scrolls clear of the footer;
    - Auto Assign opens `/tailors?assign=auto`;
    - Book Tailor still opens `/tailors`;
    - no console errors.
  - Both earlier bag walkthroughs were re-run: 16/16 each.

---

## Update 2026-12-04 — Item card redesign

- **Layout:** three zones, keeping every field and interaction:
  1. **Product:** 4:5 image, then the name (at most 2 lines, then "…"; full name in the tooltip), colour, and price with MRP or the unit price on one baseline. Delete is a quiet 36 px icon in the top-right corner that turns red on press.
  2. **Controls:** the Article field (label above the value, with the native select covering the whole field) and the quantity stepper, both 44 px tall with the same radius and border.
  3. **Footer strip:** a full-width "+ Add More Item" action separated by a hairline. Pending cards show their hint in the same slot, in amber.
- **Styling:** sizes come from card-level CSS variables (`--item-gap`, `--item-control-height`, `--item-control-radius`) plus the theme tokens. The three old card style blocks were merged into one.
- **Also fixed:** on 320 px screens the footer buttons now wrap their label instead of overflowing. This was a regression from the Auto Assign update.
- **Verification:**
  - Unit tests: 192/192 passed. Lint is clean and the build passes.
  - Browser check at 390, 360 and 320 px:
    - the field and stepper are equal height (44 px);
    - a hit-test at the centre of every control lands on that control;
    - nothing extends outside the card;
    - a long name stays within 2 lines;
    - real taps on +, −, Add More Item and delete work;
    - no console errors.
  - The earlier walkthroughs were re-run: 16/16, 16/16 and 5/5.
