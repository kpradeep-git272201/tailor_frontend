# API Contracts for Backend Integration

Date: 2026-12-05

The mock JSON in `src/assets/mock-data/` follows the conventions below. Each file has the shape the matching endpoint should return. The raw shapes are typed in `src/app/core/api/api.dto.ts`. `npm run validate:mock-data` enforces the conventions on the mock files.

This document also defines the contracts that the frontend cannot implement without a backend. They are listed under **Not implemented yet**.

## Conventions

| Topic | Rule |
|---|---|
| Ids | Opaque strings issued by the server. The app never parses or builds them. Every foreign key is a string. |
| Money | Integer minor units (paise) in fields ending in `Minor`, e.g. `priceMinor: 49900` is ₹499. Records that carry money also carry an ISO 4217 `currency` where relevant. The services convert to rupees in `core/api/api-mappers.ts`, so pages and app models work in rupees. |
| Timestamps | ISO 8601 UTC strings: `createdAt`, `updatedAt`, `assignedAt`, `expiresAt`. Calendar dates are `yyyy-MM-dd`, e.g. `tentativeDeliveryDate`. |
| Booleans | Always sent explicitly as `true` or `false`. |
| Relations | Referenced by id, never copied. For example, the home feed sends `topRatedTailorIds`, not tailor objects. |
| Display text | Not sent by the API. Send values (`experienceYears`, `coordinates`, `availability.status`, E.164 `contactNumber`); the app formats them. Distances are never sent or stored: the app measures them from the delivery address. |
| Envelope | Auth and tailor endpoints wrap every response in `{ success, status, message, data, pagination?, meta }`, and errors in `{ success: false, status, message, error: { code, details? }, meta }`. See [Response envelope](#response-envelope-auth-and-tailor-endpoints). The catalog files below are still the bare `data` part. |
| Errors | Use the HTTP status code and the error envelope. Validation errors (422) list `{ field, message }` per field. |
| Lists | Small lookup lists are bare arrays: articles, categories, tailor pricing. Lists that grow are paged. See [Paged response](#paged-response). |

## Endpoints backed by mock JSON

| Endpoint | Mock file | Response | Mapped in |
|---|---|---|---|
| `GET /api/v1/articles` | `articles/articles.json` | `Article[]` | ArticleService |
| `GET /api/v1/fabric-categories` | `fabric/fabric-categories.json` | `FabricCategory[]` | FabricCategoryService |
| `GET /api/v1/fabrics` (paged later) | `fabric/fabrics.json` | `FabricDto[]` | FabricService (`toFabric`) |
| `GET /api/v1/fabric-variants` | `fabric/fabric-variants.json` | `FabricVariant[]` | FabricService |
| `GET /api/v1/fabric-images` | `fabric/fabric-images.json` | `FabricImage[]` | FabricService |
| `GET /api/v1/premium-fabrics` | `fabric/premium-fabrics.json` | `PremiumFabricDto[]` | FabricService (`toPremiumFabric`) |
| `GET /api/v1/tailors` (paged later) | `tailors/tailors.json` | `TailorDto[]` | TailorService (`toTailor`) |
| `GET /api/v1/tailors/pricing` | `tailors/tailor-pricing.json` | `TailorPricingDto[]` | TailorService (`toTailorPricing`) |
| `GET /api/v1/articles/stitching-standards` | `articles/article-stitching-master.json` | `ArticleStitchingStandardDto[]` | StitchingMasterService (`toStitchingStandard`) |
| `GET /api/v1/tailors/capacity` | `tailors/tailor-capacity.json` | `TailorCapacity[]` | DeliveryScheduleService |
| `GET /api/v1/tailors/workload` | `tailors/tailor-workload.json` | `TailorWorkload[]` | DeliveryScheduleService |
| `GET /api/v1/calendar` | `settings/working-calendar.json` | `WorkingCalendar` | DeliveryScheduleService |
| `GET /api/v1/settings/workflow` | `settings/workflow-settings.json` | `WorkflowSettings` | DeliveryScheduleService |
| `GET /api/v1/home/feed` | `home/home-data.json` | `HomeFeedDto` | HomeService (joins ids) |
| `GET /api/v1/cart/charges` | `bag/bag-charges.json` | `BagChargesDto` | ShoppingBagService (`toBagCharges`) |
| `GET /api/v1/me/addresses` | `user/addresses.json` (filtered by `userId`) | `Address[]` | AddressService |
| `GET /api/v1/settings/location` | `settings/location-settings.json` | `LocationSettings` | AddressService |
| `GET /api/v1/settings/payment-methods` | `settings/payment-methods.json` | `PaymentSettings` | PaymentService |
| `GET /api/v1/settings/order-statuses` | `settings/order-statuses.json` | `OrderStatusSettings` | OrderService (`getStatusSettings`) |
| `GET /api/v1/me/orders` | `orders/orders.json` (filtered by `userId`) | `Order[]` | OrderService (`getMyOrders`) |
| `GET /api/v1/measurements/templates` | `measurements/measurement-templates.json` | `MeasurementTemplate[]` | MeasurementService (`getTemplates`) |
| `GET /api/v1/settings/preferences` | `settings/app-preferences.json` | `AppPreferenceSettings` | PreferencesService (`getSettings`) |
| `GET /api/v1/support/help-center` | `support/help-center.json` | `HelpCenterContent` | SupportService (`getHelpCenter`) |
| `GET /api/v1/legal/{privacy|terms}` | `legal/legal-documents.json` | `LegalDocument` | SupportService (`getLegalDocument`) |

`tailors/auto-assign-rules.json` is mock-only. In production, Auto Assign is the server call below.

## Rules the frontend applies (keep the server identical)

- **Fabric → article.** A fabric can be stitched into any article whose `categoryIds` includes the fabric's `categoryId`. `Fabric.articleId` is only the listing it appears under. The cart API must reject other combinations.
- **Stitching price.** Per piece, multiplied by quantity (`resolveStitchingPrice` in `bag-pricing.utils.ts`):
  1. The tailor's active `TailorPricing` for the article (source `tailor`).
  2. The tailor has a record for the article but none is active: the tailor does not stitch it. No price, no charge, no delivery date. There is no fallback.
  3. The tailor has no record for the article: the article's active standard price from the stitching master (source `standard`). The bag labels it "Standard rate".
  4. No active standard either: no price, no charge.
- **Tailor "From ₹".** This is the cheapest active stitching price of the tailor. The client computes it, so it isn't stored on the tailor.
- **Tentative delivery date** (`delivery-schedule.utils.ts`). Each tailor works through their own queue: `pendingHours` first, then their assigned cart lines in `assignedAt` order. A line takes `standardStitchingHours × quantity`. A tailor's working day is one of their `workingDays` that is not a holiday or one of their leave days, and it gives `dailyCapacityHours`; a job may use hours left over on the previous job's last day. Tailors work in parallel, and one line is never split across tailors. Delivery date = stitching end + `trialWorkingDays` + `deliveryBufferWorkingDays`, counted in business working days (`businessWorkingDays` minus holidays). Stitching starts the day after booking unless `startOnBookingDay`. There is no date when the tailor has no capacity, takes no orders, the article has no stitching time, or the work does not fit within `maxSchedulingDays`. The server should calculate this and return it with the cart.
- **Distance and delivery area** (`geo.utils.ts`). Straight-line (haversine, mean Earth radius 6371.0088 km) distance from the selected delivery address's `coordinates` to the tailor's `coordinates`. Unknown (no label, area `unknown`) when either point is missing: never guessed. Label: under 1 km in metres rounded to 10 m, under 10 km to 0.1 km, otherwise whole km. The tailor delivers there when the distance ≤ `serviceRadiusKm` (null = no limit). Lists are sorted nearest first; unknown distances go last. Road distance would need a routing API.
- **Checkout validation** (`order.utils.ts`, in this order): the bag has billed lines; every line has a tailor; every line has a stitching price with that tailor; no tailor is outside their delivery area for the address; there is a delivery address and it is complete (name, E.164 Indian mobile, house, street/area, city, state, 6-digit PIN). At confirmation also: an enabled payment method. The server must repeat these checks.
- **Order snapshot.** Placing an order copies the lines (names, prices, quantities, tailor, delivery date), the tailors (with distance), the address and the bill. Later catalog or price changes never change a placed order. The ordered lines leave the cart.
- **Idempotency.** `checkoutKey` hashes the address (id + updatedAt), the lines (id, article, colour, quantity, tailor, item total), the grand total and the payment method. The same key returns the existing order. Send it as the `Idempotency-Key` header of `POST /orders`.
- **Auto Assign** (`chooseAutoAssignTailors`). Only tailors who deliver to the selected address are considered (an unknown distance is allowed). A tailor is eligible when they can price the article and deliver it. The rule's preferred tailor is used when eligible. Otherwise the eligible tailor with the earliest delivery date is used, then the lower price. Lines no tailor can take stay unassigned.

## Not implemented yet (needs the backend)

### Error response

Superseded by the [response envelope](#response-envelope-auth-and-tailor-endpoints) used by the auth and tailor endpoints. Earlier draft, kept for reference:

```json
{
  "type": "https://api.tailorapp.example/errors/validation",
  "title": "Validation failed",
  "status": 422,
  "detail": "Article art_blouse is not available for fabric fab_shirt_blue_cloth.",
  "errors": [{ "field": "items[0].articleId", "code": "ARTICLE_NOT_COMPATIBLE", "message": "…" }]
}
```

### Paged response

```json
{ "data": [], "page": { "page": 1, "size": 20, "totalItems": 134, "totalPages": 7 } }
```

The services unwrap `data`, so pages keep receiving plain arrays.

### Cart (replaces localStorage `tailor_app_bag` / `tailor_app_bag_tailors`)

| Call | Body / response |
|---|---|
| `GET /api/v1/cart` | `CartDto` |
| `POST /api/v1/cart/items` | `{ fabricId, variantId, articleId, quantity }` → `CartItemDto` |
| `PATCH /api/v1/cart/items/{id}` | `{ articleId?, variantId?, quantity? }` → `CartItemDto` |
| `DELETE /api/v1/cart/items/{id}` | `204` |
| `PUT /api/v1/cart/items/{id}/tailor` | `{ tailorId }` → `TailorAssignment` (manual) |
| `DELETE /api/v1/cart/items/{id}/tailor` | `204` |
| `POST /api/v1/cart/tailor-assignments/auto` | `{ cartItemIds: string[] }` → `TailorAssignment[]` |

```ts
interface CartDto {
  id: string;
  currency: string;
  items: CartItemDto[];
  bill: BagBillBreakdown;         // calculated by the server; amounts in paise (…Minor) on the wire
  updatedAt: string;
}
interface CartItemDto {
  id: string;                     // server id; replaces the client-generated bag_… id
  fabricId: string;
  variantId: string;
  articleId: string;
  quantity: number;               // 1–10
  tailorAssignment: TailorAssignment | null;
  deliveryEstimate: DeliveryEstimate | null; // live, recalculated by the server; not stored on the assignment
  addedAt: string;
}
```

**What stays on the device:**
- Pending "Add More Item" cards stay client-side until an article is chosen.
- Card selection (`selectedIds`) is UI state.
- After login, upload a guest bag once with `POST /cart/items` per line, then drop the local copy.

### Orders and payments (replaces localStorage `tailor_app_orders`)

The app saves orders on the device in the `Order` shape (`order.models.ts`); the API should return the same shape, with money in paise (`…Minor`) on the wire.

| Call | Body / response |
|---|---|
| `POST /api/v1/orders` | Header `Idempotency-Key: <checkoutKey>`. Body `{ cartItemIds, deliveryAddressId, paymentMethod: 'online' \| 'cod' }` → `Order` (`201`; `200` with the existing order for a repeated key; `422` with the checkout issues) |
| `GET /api/v1/orders/{id}` | `Order` (only the signed-in user's) |
| `GET /api/v1/me/orders` (paged) | `Order[]`, newest first |
| `POST /api/v1/orders/{id}/cancel` | Body `{ note? }` → `Order` (`409` when the status no longer allows it) |
| `POST /api/v1/orders/{id}/payments` | Online only: creates the gateway order/session → `{ gateway, sessionId, … }` for the gateway checkout |
| Gateway webhook → server | Marks the payment `paid` / `failed`, moves the order to `placed`. The app reads the result with `GET /orders/{id}`; it never marks a payment as paid itself. |

```ts
interface Order {
  id: string;                     // unique (UUID based)
  orderNumber: string;            // short reference, e.g. "TA-7F3K9Q2M"
  userId: string | null;
  status: 'payment_pending' | 'confirmed' | 'processing' | 'stitching' | 'trial' | 'ready' | 'out_for_delivery' | 'delivered' | 'completed' | 'cancelled';
  statusHistory: { status: OrderStatus; at: string; note?: string | null }[]; // oldest first; last = status
  createdAt: string;
  updatedAt: string;              // last status/payment change
  deliveredAt: string | null;     // actual delivery time
  items: CheckoutItem[];          // snapshot: names, quantities, fabric + stitching prices, tailorId, tentativeDeliveryDate
  tailors: CheckoutTailor[];      // snapshot: name, distance from the address, stitching total, delivery date
  deliveryAddress: OrderAddress;  // snapshot of the address
  billing: CheckoutBilling;       // fabric, stitching, delivery, handling, grand total
  estimatedDeliveryDate: string | null;
  payment: { method: 'online' | 'cod'; methodLabel: string; status: 'cod_due' | 'awaiting_payment' | 'paid' | 'failed' | 'not_due' | 'refund_pending' | 'refunded'; amount: number; currency: string; gatewayReference: string | null };
  idempotencyKey: string;
}
```

**Order lifecycle (My Orders).** Status labels, descriptions, colours (`tone`), list category (`active` / `history` / `cancelled`), timeline position (`step`), `optional` stages (payment, trial, out for delivery, completed: shown only when reached) and `customerCancellable` come from `settings/order-statuses.json`. A COD order starts `confirmed`; an online order starts `payment_pending`. The server (tailor/admin tools, payment webhook) moves orders along `statusHistory`; the app only cancels (while `customerCancellable`: payment pending, confirmed, processing). Cancelling an unpaid order sets the payment to `not_due`; a paid one to `refund_pending`. The app merges the server's orders with the ones saved on the device by id; the copy with the later `updatedAt` wins. Orders saved by earlier app versions (`status: "placed"`, no history) are read as `confirmed`.

No payment gateway is integrated (`gateway.provider: null` in `settings/payment-methods.json`). An online order is saved as `payment_pending` / `awaiting_payment` and shown as "payment pending". It is never shown as paid.

### Customers and addresses

```ts
interface CustomerDto {
  id: string;
  mobileNumber: string;           // E.164
  name: string;
  email: string | null;
  photoUrl: string | null;        // profile photo (see PUT /me/photo)
  isProfileComplete: boolean;
  createdAt: string;
  updatedAt: string;
}
interface Address {               // user/addresses.json; same shape on the API
  id: string;
  userId: string | null;
  label: 'home' | 'work' | 'other';
  recipientName: string;
  phoneNumber: string;            // E.164
  line1: string;                  // house / flat, building
  line2: string;                  // street, area
  landmark: string;
  city: string;
  state: string;
  postalCode: string;             // 6-digit PIN
  countryCode: string;            // ISO 3166-1 alpha-2
  coordinates: { latitude: number; longitude: number } | null; // null: no distances
  coordinatesAccuracyM: number | null; // device fix accuracy
  source: 'manual' | 'current_location';
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
}
```

**Endpoints:** `GET/PATCH /api/v1/me`, `GET/POST /api/v1/me/addresses`, `PUT /api/v1/me/addresses/{id}`, `DELETE /api/v1/me/addresses/{id}` (`204`; the server picks a new default when the default is deleted), `PUT /api/v1/me/addresses/{id}/default` (→ `Address[]`). These replace the local copies in `tailor_app_addresses` (including its `deletedIds`, which hides deleted server addresses until the API exists); the selected address id can stay on the device.

**Location.** The device position comes from the browser Geolocation API, requested only when the user has no address (once per session) or taps "Use my current location". Reverse geocoding uses OpenStreetMap Nominatim (`settings/location-settings.json`); only latitude and longitude are sent. The public Nominatim server allows light use only (1 request/second, no bulk). For production, use a backend proxy (e.g. `GET /api/v1/geo/reverse?lat=&lng=`) or a commercial geocoder. Set `provider: "none"` to turn the lookup off. Native builds can switch to `@capacitor/geolocation` in `GeolocationService`.

**Tailor location.** `tailors.json` carries `coordinates` and `serviceRadiusKm` per tailor. A nearby search can later move to the server (`GET /api/v1/tailors?lat=&lng=&radiusKm=`, returning `distanceKm`).

### Authentication (replaces `auth/login.json`, which is mock-only)

Implemented through `AuthApi`. See [Roles and the Tailor portal](#roles-and-the-tailor-portal) for the current contract with roles. The table below is the original draft.

| Call | Body → response |
|---|---|
| `POST /api/v1/auth/otp` | `{ countryCode, mobileNumber }` → `{ cooldownSeconds }` |
| `POST /api/v1/auth/otp/verify` | `{ countryCode, mobileNumber, otp }` → `{ accessToken, refreshToken, expiresAt, user: CustomerDto }` |
| `POST /api/v1/auth/refresh` | `{ refreshToken }` → same as verify |

`AuthSession.expiresAt` is already an ISO string. Sessions saved earlier with epoch milliseconds still load.

### My Account (Menu)

The Menu pages work today with the mock JSON above and data kept on the device. Each local store below should be replaced by its endpoint. The mock JSON is checked by `scripts/validate-mock-data.mjs`.

| Feature | Today | Endpoint |
|---|---|---|
| Edit profile (name, email) | `AuthService.updateCurrentUser` updates the session in `tailor_app_auth` | `PATCH /api/v1/me` `{ name, email }` → `CustomerDto` (`422` with field errors) |
| Profile photo | Resized on the device to a 256 px JPEG data URL, kept in the session | `PUT /api/v1/me/photo` (multipart, JPG/PNG/WebP ≤ 5 MB) → `{ photoUrl }`; `DELETE /api/v1/me/photo` → `204` |
| Change mobile number | Not offered (read-only, "contact support") | Needs OTP to the new number: `POST /api/v1/me/mobile/otp`, `POST /api/v1/me/mobile/verify` |
| My Measurements | localStorage `tailor_app_measurements` | `GET/POST /api/v1/me/measurements`, `PUT/DELETE /api/v1/me/measurements/{id}` |
| Settings | localStorage `tailor_app_preferences` (per user) | `GET/PUT /api/v1/me/preferences` `{ language, notifications }` |
| Notifications | Built from the user's orders (status history and tailors); read ids in localStorage `tailor_app_notifications_read` | `GET /api/v1/me/notifications` (paged), `POST /api/v1/me/notifications/read` `{ ids }`; push/SMS need `POST /api/v1/me/devices` `{ token, platform }` |
| Complaints | localStorage `tailor_app_support_tickets` (shown as "saved in the app") | `POST /api/v1/support/tickets` `{ orderId, categoryId, description }` → `SupportTicket`; `GET /api/v1/me/support/tickets` |
| Contact Us | `contact.phone/email/whatsapp` are `null` in `support/help-center.json`, so the page says the details are not set up | Fill in the real values (E.164 phone/WhatsApp) |
| Payment methods | Options from `settings/payment-methods.json`; transactions are the user's orders' `payment` | `GET /api/v1/me/payments` once a gateway is integrated; saved cards/UPI need the gateway's vault |
| Delete account | `AccountService.deleteAccount` clears every local store for the user, the bag and the session | `DELETE /api/v1/me` → `204` (server deletes the account and its data); the server addresses in the mock come back on the next mock login |

```ts
interface MeasurementTemplate { articleId: string; articleName: string; fields: MeasurementField[] }
interface MeasurementField { id: string; label: string; hint: string; required: boolean; minIn: number; maxIn: number } // range in inches
interface MeasurementProfile {
  id: string; userId: string; articleId: string;
  name: string;                    // e.g. "Me", "Regular fit"
  unit: 'in' | 'cm';               // values are stored in this unit
  values: Record<string, number>;  // field id → value, one decimal
  notes: string;
  createdAt: string; updatedAt: string;
}
interface UserPreferences { language: string; notifications: Record<'order' | 'tailor' | 'trial' | 'delivery', boolean> }
interface SupportTicket {
  id: string; ticketNumber: string; userId: string;
  orderId: string; orderNumber: string;
  categoryId: string; categoryLabel: string;
  description: string;             // 20–1000 characters
  status: 'submitted' | 'in_progress' | 'resolved';
  createdAt: string;
}
interface LegalDocument { id: 'privacy' | 'terms'; title: string; version: string; lastUpdated: string; sections: { heading: string; body: string }[] }
```

The Privacy Policy and Terms in `legal/legal-documents.json` are drafts (`version: "draft-1"`) and need legal review before release. Hindi is listed with `isAvailable: false` until the app is translated.

## Roles and the Tailor portal

One account can hold the `customer` role, the `tailor` role or both (`UserProfile.roles`). After OTP login the user picks a role on **Role selection** (`/select-role`). The session stores the choice as `activeRole`. Sessions saved before roles existed load as `roles: ['customer']`, `activeRole: 'customer'`.

| Area | Routes | Guard |
|---|---|---|
| Role selection | `/select-role` | `roleSelectGuard`: signed in |
| Customer | `/home`, `/fabrics`, `/tailors`, `/articles…`, `/bag`, `/addresses`, `/checkout/review`, `/orders…`, `/account…` | `customerAreaGuard`: guests and customers. A session acting as tailor is sent to `/tailor/dashboard`; one with no role chosen, to `/select-role`. `authGuard` stays on the account-only pages. |
| Tailor | `/tailor/dashboard`, `/tailor/orders`, `/tailor/orders/:id`, `/tailor/work`, `/tailor/earnings`, `/tailor/menu`, `/tailor/availability`, `/tailor/pricing`, `/tailor/notifications` | `tailorGuard`: signed in **and** acting as tailor. Guests go to `/login`; customers go to `/home`. |
| Shared | `/login`, `/otp`, `/account/legal/:id` | none |

Switching roles: the customer Menu shows **Switch to Tailor** to tailor accounts, and the tailor Menu shows **Switch to Customer**. Both call `PUT /auth/session/role`. The server must enforce the role too. The route guards only shape the UI.

### Response envelope (auth and tailor endpoints)

Every response of the new endpoints uses one envelope. `ApiClient` unwraps it (`readEnvelope`), so services receive `data` or an `ApiError`.

```json
{ "success": true, "status": 200, "message": null, "data": {}, "meta": { "requestId": "req_…", "timestamp": "2026-12-05T08:00:00Z" } }
```

List endpoints add `pagination`. The query uses `page` (1-based) and `pageSize` (1–100, default 20):

```json
{ "success": true, "status": 200, "message": null, "data": [], "pagination": { "page": 1, "pageSize": 20, "totalItems": 13, "totalPages": 1, "hasNext": false }, "meta": { "requestId": "req_…", "timestamp": "…" } }
```

Errors use the HTTP status and this body. A 422 lists one `{ field, message }` per invalid field, and forms show each message next to its field (`ApiError.fieldErrors`):

```json
{ "success": false, "status": 422, "message": "Some details are not valid.", "error": { "code": "VALIDATION_FAILED", "details": [{ "field": "stitchingPriceMinor", "message": "Enter a price between ₹100 and ₹50,000" }] }, "meta": { "requestId": "req_…", "timestamp": "…" } }
```

| Status | `error.code` | When |
|---|---|---|
| 400 | `VALIDATION_FAILED` | Malformed request |
| 401 | `UNAUTHORIZED` | No token, or the token has expired |
| 403 | `FORBIDDEN` | The user lacks the tailor role, the session is not acting as tailor, or no tailor account is linked |
| 404 | `NOT_FOUND` | Unknown id, or another tailor's order |
| 409 | `CONFLICT` | The status change is not allowed now (for example, accepting a request that is no longer open) |
| 422 | `VALIDATION_FAILED` | Field errors in `details` |
| 500 | `SERVER_ERROR` | Anything else |
| 0 (client) | `NETWORK_ERROR` | Offline or timed out (`ApiClient`, `timeoutMs`) |

The catalog endpoints listed earlier still return bare arrays from `src/assets/mock-data`. To move them to the envelope, wrap each file's content in `data`, and read it through `ApiClient` instead of `MockDataService`. Their services and pages do not change.

### Requests

`apiAuthInterceptor` adds `Authorization: Bearer <accessToken>`, `X-Active-Role: customer|tailor` and `Accept: application/json` to requests sent to `environment.api.baseUrl` only.

### Endpoints

| Call | Body → `data` | Errors |
|---|---|---|
| `POST /auth/otp` | `OtpRequestPayload { countryCode, mobileNumber }` → `OtpChallengeDto { cooldownSeconds, expiresInSeconds, devHintOtp? }` | 422 |
| `POST /auth/otp/verify` | `OtpVerifyPayload { countryCode, mobileNumber, otp }` → `AuthTokensDto { accessToken, refreshToken, expiresAt, user: UserProfile (with roles) }` | 422 |
| `PUT /auth/session/role` | `ActiveRoleRequest { role }` → `ActiveRoleDto { activeRole, accessToken, expiresAt }` | 401, 403 |
| `GET /tailor/me` | → `TailorAccountDto` (account status, linked `tailorId`, `commissionRateBps`, masked payout method) | 401, 403 |
| `GET /tailor/lookups` | → `TailorLookupsDto { acceptWindowHours, rejectReasons[], trialLocations[] }` | 401, 403 |
| `GET /tailor/me/availability` | → `TailorAvailabilityDto` (the tailor's `tailor-capacity` record plus `workingHours`) | 401, 403 |
| `PATCH /tailor/me/availability` | `UpdateAvailabilityRequest` (any of `isAcceptingOrders`, `workingDays`, `workingHours`, `dailyCapacityHours`) → `TailorAvailabilityDto` | 422 |
| `GET /tailor/me/pricing` | → `TailorPricingDto[]` (the tailor's rows of `tailor-pricing`) | 401, 403 |
| `PUT /tailor/me/pricing/{articleId}` | `UpdatePricingRequest { stitchingPriceMinor, isActive }` → `TailorPricingDto` | 404, 422 |
| `GET /tailor/orders?status=a,b&sort=&page=&pageSize=` | → `TailorOrderDto[]`, paged. `sort` is `-requested_at` (default), `due_date` or `-updated_at`. | 401, 403 |
| `GET /tailor/orders/{id}` | → `TailorOrderDto` | 404 |
| `POST /tailor/orders/{id}/accept` | → `TailorOrderDto` (status `accepted`; stitching does **not** start). 409 when no longer open, not accepting orders, or the scheduler finds no capacity | 404, 409 |
| `POST /tailor/orders/{id}/reject` | `RejectTailorOrderRequest { reasonCode, note }` → `TailorOrderDto` | 404, 409, 422 |
| `PATCH /tailor/orders/{id}/status` | `UpdateTailorOrderStatusRequest { status: in_progress, ready, out_for_delivery or delivered; note }` → `TailorOrderDto`. `in_progress` needs every item's measurements approved (409) | 404, 409, 422 |
| `POST /tailor/orders/{id}/trial` | `ScheduleTrialRequest { scheduledAt, location, note }` → `TailorOrderDto` (status `trial_scheduled`) | 404, 409, 422 |
| `GET /tailor/staff` | → `MeasurementStaffDto[]` (the tailor's active measurement staff) | 401, 403 |
| `GET /tailor/orders/{id}/measurement-workflow` | → `OrderWorkflowDto` (assignment, visits, every version incl. drafts, three statuses, timestamps) | 404 |
| `POST /tailor/orders/{id}/measurement-assignment` | `AssignStaffRequest { staffId, visitAt?, note? }` → `OrderWorkflowDto` (assign or reassign) | 404, 409, 422 |
| `POST /tailor/orders/{id}/measurement-visits` | `ScheduleVisitRequest { scheduledAt, note }` → `OrderWorkflowDto` (an open visit is cancelled = rescheduled) | 404, 409, 422 |
| `GET /measurements/orders` | Customer → `OrderWorkflowDto[]` of their own tailor orders (no drafts) | 401, 403 |
| `GET /measurements/orders/{tailorOrderId}` | Customer → `OrderWorkflowDto` | 404 |
| `POST /measurements/orders/{tailorOrderId}/items/{itemId}/method` | Customer `ChooseMethodRequest { method: saved or visit, savedProfileId }` → `OrderWorkflowDto`. `saved` copies a compatible saved set as an approved version | 404, 409, 422 |
| `POST /measurements/records/{id}/approve` | Customer → `OrderWorkflowDto` (latest version, `approval_pending` only) | 404, 409 |
| `POST /measurements/records/{id}/correction` | Customer `RequestCorrectionRequest { reason, requestedValues? }` → `OrderWorkflowDto` | 404, 409, 422 |
| `GET /staff/assignments` | Staff → `StaffAssignmentDto[]` (only their own; customer name, phone, address, items — no prices) | 401, 403 |
| `GET /staff/assignments/{id}` | Staff → `StaffAssignmentDto` (with their drafts) | 404 |
| `POST /staff/assignments/{id}/visits` | Staff `ScheduleVisitRequest` → `StaffAssignmentDto` | 404, 409, 422 |
| `POST /staff/assignments/{id}/visit/confirm`, `…/visit/start` | Staff → `StaffAssignmentDto` | 404, 409 |
| `PUT /staff/assignments/{id}/items/{itemId}/measurements` | Staff `SaveMeasurementsRequest { unit, values, choices, notes }` → `StaffAssignmentDto` (draft; required fields not enforced) | 404, 409, 422 |
| `POST /staff/assignments/{id}/items/{itemId}/measurements/submit` | Staff `SaveMeasurementsRequest` → `StaffAssignmentDto` (a new version, `approval_pending`) | 404, 409, 422 |
| `GET /tailor/earnings/summary` | → `EarningsSummaryDto` (lifetime, pending, paid out, this month, today, completed orders, last payout) | 401, 403 |
| `GET /tailor/earnings/transactions?type=&page=&pageSize=` | → `EarningTransactionDto[]`, paged | 401, 403 |
| `GET /tailor/notifications?page=&pageSize=` | → `TailorNotificationDto[]`, paged | 401, 403 |
| `POST /tailor/notifications/read` | `{ ids: string[] }` → `{ updated }` | 422 |

Paths are relative to `environment.api.baseUrl` (`/api/v1`). They are defined once in `core/api/api-endpoints.ts`. DTOs are in `core/auth/auth.models.ts`, `features/tailor/models/tailor-portal.models.ts` and `features/measurements/models/measurement-workflow.models.ts`.

### Tailor order workflow (the server must enforce it)

```
requested --accept--> accepted --> in_progress --(trial)--> trial_scheduled --> ready --> out_for_delivery --> delivered
    |--reject--> rejected          (a trial can be re-scheduled while in_progress / trial_scheduled)
    |--(no answer by respondBy)--> expired
    '--(customer cancels before stitching starts)--> cancelled
```

- **One tailor order per tailor per customer order.** A customer order with lines for two tailors creates two tailor orders. `TailorOrderDto` carries only that tailor's items, priced at its stitching price. Fabric prices are not shown to the tailor.
- **Customer status.** Each tailor status maps to a customer status (labels: `confirmed` = "Awaiting Acceptance", `processing` = "Accepted"): accepted → `processing`, in_progress → `stitching`, trial_scheduled → `trial`, ready → `ready`, out_for_delivery → `out_for_delivery`, delivered → `delivered`. The customer order shows the least advanced status across its tailors (`customerStatusFromParts`), and it only moves forward.
- **Rejection / expiry.** A decline needs a reason. When every tailor of a customer order declined, the customer order is cancelled with the note "Declined by the tailor: <reason>" (shown in Order Details and Notifications; any payment is marked for refund). Reassigning the lines to another tailor (Auto Assign) is left to the backend.
- **Contact details.** The customer's phone number is shown only once the order is accepted.
- **Validation** (same rules in `features/tailor/utils/tailor-order.utils.ts`):
  - **Decline:** the reason must be a known code. "Other" needs a note of at least 5 characters, and the note is at most 300 characters.
  - **Trial:** must be in the future and on or before `dueDate`. At the shop it must also fall on a working day, within working hours.
  - **Availability:** at least one working day; 1–16 whole hours; closing at least 1 hour after opening.
  - **Prices:** whole rupees from ₹100 to ₹50,000.
- **Earnings.** Delivering an order creates an `order_earning` with `grossMinor` equal to the stitching total. `platformFeeMinor` is `gross × commissionRateBps / 10000`, rounded. `netMinor` is `gross − fee`, with status `pending` until the payout.

### Measurement workflow (the server must enforce it)

Three independent statuses per tailor order: `orderStatus` (above), `measurementStatus` and `stitchingStatus`. Models: `features/measurements/models/measurement-workflow.models.ts`; rules: `features/measurements/utils/measurement-workflow.utils.ts`. Mock tables: `src/assets/mock-api/measurements/*.json` (staff, assignments, records, method-choices).

```
measurementStatus (per item; the order shows its least advanced item):
pending --assign--> staff_assigned --schedule--> visit_scheduled --start/draft--> in_progress --submit--> approval_pending
approval_pending --approve--> approved
approval_pending --correction--> correction_requested --(new visit / new version)--> approval_pending
(pending|correction_requested) --customer reuses a compatible saved set--> approved
```

- **Acceptance ≠ stitching.** Accepting re-checks `isAcceptingOrders` and the schedule (same estimator as checkout). Stitching (`PATCH status in_progress`) is refused until every item's latest version is `approved`.
- **Versions are never overwritten.** Each submission is a new `OrderMeasurementRecordDto` (`version` 1, 2, …); approving or asking for a correction only records the decision on that version. A new version of an approved item needs approval again. Drafts are visible only to staff and tailor.
- **Templates are versioned** (`measurement-templates.json`: `templateId`, `version`, `status`). New measurements use the highest active version; records keep `templateId` so old values keep their labels. Adding an article = adding a template (number fields with ranges in inches, choice fields with `options`, optional `group` and `placeholder`).
- **Reuse of saved measurements** only when the saved set fills every required field of the current template within range (`compatibleProfiles`); the order gets a copy (`source: saved_profile`, `savedProfileId`), the saved set is untouched.
- **Visits:** in the future, within 30 days, before `dueDate`, 8 AM – 8 PM. A visit after a correction has `purpose: correction`.
- **Staff access:** role `staff` + a `MeasurementStaffDto` linked by `userId`; only their own assignments; customer name, phone and address only.
- **Timestamps:** `OrderWorkflowDto.timestamps` (placed, accepted, declined, staff assigned, visit, submitted, approved, stitching started, trial, expected delivery, delivered). `expectedDelivery` = scheduler estimate from when stitching can start (approval, or the visit + `measurementLeadWorkingDays`), never before `dueDate`.
- **Notifications:** customer — staff assigned, visit scheduled, measurements ready to approve (category `measurement`); tailor — `measurement_submitted`, `measurement_approved`, `measurement_correction`.

### Mock data source and switching to the real API

| Piece | File |
|---|---|
| Configuration | `environment.api = { dataSource: 'mock' or 'http', baseUrl, mockBaseUrl, mockLatencyMs, timeoutMs }`, injected as `API_CONFIG` |
| HTTP client | `core/api/api-client.service.ts` (`ApiClient`: envelope, timeout, `toApiError`) and `api-auth.interceptor.ts` |
| Data sources | `AuthApi` and `TailorApi` (abstract classes used as DI tokens), with `Http*` and `Mock*` implementations chosen by `dataSource` |
| Mock server | `MockApi` (latency, envelopes, paging, error fixtures) and `MockDb` (writes kept in localStorage `tailor_app_mock_db`, laid over the seed files) |
| Fixtures | `src/assets/mock-api/tailor/*.json` and `errors/*.json`: the exact response bodies. `auth/login.json` lists the test accounts (`9999999999` customer + tailor, `8888888888` customer only; OTP `123456`). |
| Services | `TailorAccountService`, `TailorOrderService`, `TailorEarningsService`, `TailorNotificationService`, `TailorDashboardService`. Pages use only these services. |

The mock behaves like the server. It enforces the guards (401/403), the workflow (409) and the validation (422). It also connects both sides on one device:
- Orders placed in the customer app are offered to their tailor as new requests.
- Tailor progress moves the customer's order forward (`OrderService.recordFulfilmentStatus`).
- Availability and price changes are written to `tailors/tailor-capacity.json` and `tailors/tailor-pricing.json`, which the customer side reads (delivery dates, tailor selection, bag prices).

To try the error and empty states, set localStorage `tailor_app_mock_api_scenario` to `empty`, `server_error`, `offline` or `slow`, then reload.

**Switching to the backend:**
1. Implement the endpoints above with the same envelope.
2. In `environment.prod.ts`, set `api.dataSource: 'http'` and `api.baseUrl`. No page or service changes.
3. Remove the mock-only parts:
   - `devHintOtp`
   - `auth/login.json`
   - the device-order bridge in `MockTailorApi`
   - `OrderService.recordFulfilmentStatus`, because the server changes the customer's order.
4. Add `POST /auth/refresh` (refresh token is already stored in the session) and server push for new requests (the app currently refreshes on each visit).

`npm run validate:mock-data` checks the mock data:
- the envelopes, enums and ISO timestamps
- relations (tailor, article, fabric and variant ids; measurement items; transactions referencing delivered orders)
- totals and commission math
- the error fixtures
