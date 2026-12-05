import { StitchingPriceSource } from './bag-pricing.models';
import { Address, TailorDeliveryArea } from './location.models';

/**
 * Checkout and order models.
 *
 * CheckoutDraft is built live from the bag, the bill, the assigned tailors and
 * the selected delivery address (order.utils `buildCheckoutDraft`). Placing the
 * order freezes it into an Order snapshot: names, prices, the address and the
 * delivery estimate are copied, so later catalog or price changes never alter
 * a placed order.
 *
 * Datasets:
 * - settings/payment-methods.json — payment options and the gateway configuration
 * - orders (localStorage)         — placed orders until the Orders API exists
 *
 * Future API: POST /api/v1/orders (body: the draft ids + payment method,
 * `Idempotency-Key` header) returns Order; GET /api/v1/orders/{id}.
 */

export type PaymentMethodId = 'online' | 'cod';

/** One payment option (settings/payment-methods.json). */
export interface PaymentMethodOption {
  id: PaymentMethodId;
  label: string;
  description: string;
  isEnabled: boolean;
}

/** settings/payment-methods.json */
export interface PaymentSettings {
  methods: PaymentMethodOption[];
  gateway: {
    /** Payment gateway for `online`; null until one is integrated. */
    provider: string | null;
  };
}

/**
 * - `cod_due`          — Cash on Delivery: paid to the delivery person.
 * - `awaiting_payment` — Online: the order is saved, the payment has not been made yet.
 * - `paid` / `failed`  — set by the payment gateway (not integrated yet).
 */
export type PaymentStatus = 'cod_due' | 'awaiting_payment' | 'paid' | 'failed';

/**
 * - `placed`          — confirmed (Cash on Delivery, or an online order once paid).
 * - `payment_pending` — online order waiting for its payment.
 */
export type OrderStatus = 'placed' | 'payment_pending';

/** One billed bag line, ready for review. */
export interface CheckoutItem {
  cartItemId: string;
  fabricId: string;
  fabricName: string;
  categoryName: string;
  variantId: string;
  colorName: string | null;
  articleId: string;
  articleName: string;
  image: string;
  quantity: number;
  fabricUnitPrice: number;
  fabricTotal: number;
  stitchingUnitPrice: number | null;
  stitchingPriceSource: StitchingPriceSource | null;
  stitchingTotal: number;
  itemTotal: number;
  tailorId: string | null;
  /** yyyy-MM-dd; null when the line has no tailor or cannot be scheduled. */
  tentativeDeliveryDate: string | null;
}

/** A tailor booked for one or more lines. */
export interface CheckoutTailor {
  tailorId: string;
  name: string;
  imageUrl: string;
  specialty: string;
  rating: number;
  contactLabel: string;
  /** From the delivery address; null when unknown. */
  distanceKm: number | null;
  distanceLabel: string;
  deliveryArea: TailorDeliveryArea;
  cartItemIds: string[];
  /** Sum of quantities of the tailor's lines. */
  articleCount: number;
  stitchingTotal: number;
  /** Latest delivery date of the tailor's lines; null if any of them has none. */
  deliveryDate: string | null;
}

export interface CheckoutBilling {
  currency: string;
  itemCount: number;
  fabricTotal: number;
  stitchingTotal: number;
  deliveryCharge: number;
  handlingCharge: number;
  grandTotal: number;
}

export type CheckoutIssueCode =
  | 'empty'
  | 'tailor_missing'
  | 'price_missing'
  | 'outside_area'
  | 'no_address'
  | 'incomplete_address'
  | 'payment_missing'
  | 'payment_unavailable';

/** Why the order cannot be placed yet, with the message shown to the user. */
export interface CheckoutIssue {
  code: CheckoutIssueCode;
  message: string;
  /** Bag lines the issue is about, when it is about lines. */
  cartItemIds?: string[];
}

export interface CheckoutDraft {
  items: CheckoutItem[];
  tailors: CheckoutTailor[];
  address: Address | null;
  billing: CheckoutBilling;
  /** Latest delivery date of all lines; null if any line has none. */
  estimatedDeliveryDate: string | null;
  /** Blocking issues except payment (checked at confirmation). Empty when the order can be placed. */
  issues: CheckoutIssue[];
}

/** The delivery address as it was when the order was placed. */
export type OrderAddress = Omit<Address, 'isDefault' | 'createdAt' | 'updatedAt'>;

export interface OrderPayment {
  method: PaymentMethodId;
  /** Name of the method when the order was placed, e.g. "Cash on Delivery". */
  methodLabel: string;
  status: PaymentStatus;
  amount: number;
  currency: string;
  /** Gateway payment / session id; null until a gateway is integrated. */
  gatewayReference: string | null;
}

/** A placed order: a snapshot of the checkout. */
export interface Order {
  /** Unique id (UUID based). */
  id: string;
  /** Short reference shown to the user, e.g. "TA-7F3K9Q2M". */
  orderNumber: string;
  userId: string | null;
  status: OrderStatus;
  /** ISO 8601 UTC timestamp. */
  createdAt: string;
  items: CheckoutItem[];
  tailors: CheckoutTailor[];
  deliveryAddress: OrderAddress;
  billing: CheckoutBilling;
  estimatedDeliveryDate: string | null;
  payment: OrderPayment;
  /** Same checkout + payment method → same key, so a repeated submit returns the same order. */
  idempotencyKey: string;
}

/** What starting an online payment returned. */
export type PaymentInitiation =
  | { status: 'not_required' }
  | { status: 'gateway_not_configured' };
