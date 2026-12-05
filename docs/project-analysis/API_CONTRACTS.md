# API Contracts for Backend Integration

Date: 2026-12-05

The mock JSON in `src/assets/mock-data/` follows the conventions below. Each file has the shape the matching endpoint should return. The raw shapes are typed in `src/app/core/models/api.dto.ts`. `npm run validate:mock-data` enforces the conventions on the mock files.

This document also defines the contracts that the frontend cannot implement without a backend. They are listed under **Not implemented yet**.

## Conventions

| Topic | Rule |
|---|---|
| Ids | Opaque strings issued by the server. The app never parses or builds them. Every foreign key is a string. |
| Money | Integer minor units (paise) in fields ending in `Minor`, e.g. `priceMinor: 49900` is ₹499. Records that carry money also carry an ISO 4217 `currency` where relevant. The services convert to rupees in `core/utils/api-mappers.ts`, so pages and app models work in rupees. |
| Timestamps | ISO 8601 UTC strings: `createdAt`, `updatedAt`, `assignedAt`, `expiresAt`. Calendar dates are `yyyy-MM-dd`, e.g. `tentativeDeliveryDate`. |
| Booleans | Always sent explicitly as `true` or `false`. |
| Relations | Referenced by id, never copied. For example, the home feed sends `topRatedTailorIds`, not tailor objects. |
| Display text | Not sent by the API. Send values (`experienceYears`, `coordinates`, `availability.status`, E.164 `contactNumber`); the app formats them. Distances are never sent or stored: the app measures them from the delivery address. |
| Errors | Follow RFC 7807 and use the HTTP status code; there is no `success` flag. See [Error response](#error-response). |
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

Every non-2xx response uses this body:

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
| `GET /api/v1/orders/{id}` | `Order` |
| `GET /api/v1/orders` (paged) | `Order[]` |
| `POST /api/v1/orders/{id}/payments` | Online only: creates the gateway order/session → `{ gateway, sessionId, … }` for the gateway checkout |
| Gateway webhook → server | Marks the payment `paid` / `failed`, moves the order to `placed`. The app reads the result with `GET /orders/{id}`; it never marks a payment as paid itself. |

```ts
interface Order {
  id: string;                     // unique (UUID based)
  orderNumber: string;            // short reference, e.g. "TA-7F3K9Q2M"
  userId: string | null;
  status: 'placed' | 'payment_pending'; // later: confirmed, stitching, ready, delivered, cancelled
  createdAt: string;
  items: CheckoutItem[];          // snapshot: names, quantities, fabric + stitching prices, tailorId, tentativeDeliveryDate
  tailors: CheckoutTailor[];      // snapshot: name, distance from the address, stitching total, delivery date
  deliveryAddress: OrderAddress;  // snapshot of the address
  billing: CheckoutBilling;       // fabric, stitching, delivery, handling, grand total
  estimatedDeliveryDate: string | null;
  payment: { method: 'online' | 'cod'; methodLabel: string; status: 'cod_due' | 'awaiting_payment' | 'paid' | 'failed'; amount: number; currency: string; gatewayReference: string | null };
  idempotencyKey: string;
}
```

No payment gateway is integrated (`gateway.provider: null` in `settings/payment-methods.json`). An online order is saved as `payment_pending` / `awaiting_payment` and shown as "payment pending". It is never shown as paid.

### Customers and addresses

```ts
interface CustomerDto {
  id: string;
  mobileNumber: string;           // E.164
  name: string;
  email: string | null;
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

**Endpoints:** `GET/PATCH /api/v1/me`, `GET/POST /api/v1/me/addresses`, `PUT /api/v1/me/addresses/{id}` (replace the local copies in `tailor_app_addresses`; the selected address id can stay on the device).

**Location.** The device position comes from the browser Geolocation API, requested only when the user has no address (once per session) or taps "Use my current location". Reverse geocoding uses OpenStreetMap Nominatim (`settings/location-settings.json`); only latitude and longitude are sent. The public Nominatim server allows light use only (1 request/second, no bulk). For production, use a backend proxy (e.g. `GET /api/v1/geo/reverse?lat=&lng=`) or a commercial geocoder. Set `provider: "none"` to turn the lookup off. Native builds can switch to `@capacitor/geolocation` in `GeolocationService`.

**Tailor location.** `tailors.json` carries `coordinates` and `serviceRadiusKm` per tailor. A nearby search can later move to the server (`GET /api/v1/tailors?lat=&lng=&radiusKm=`, returning `distanceKm`).

### Authentication (replaces `auth/login.json`, which is mock-only)

| Call | Body → response |
|---|---|
| `POST /api/v1/auth/otp` | `{ countryCode, mobileNumber }` → `{ cooldownSeconds }` |
| `POST /api/v1/auth/otp/verify` | `{ countryCode, mobileNumber, otp }` → `{ accessToken, refreshToken, expiresAt, user: CustomerDto }` |
| `POST /api/v1/auth/refresh` | `{ refreshToken }` → same as verify |

`AuthSession.expiresAt` is already an ISO string. Sessions saved earlier with epoch milliseconds still load.
