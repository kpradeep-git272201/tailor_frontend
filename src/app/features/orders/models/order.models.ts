import { StitchingPriceSource } from '../../shopping-bag/models/bag-pricing.models';
import { Address, TailorDeliveryArea } from '../../../models/location.models';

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
 * - settings/order-statuses.json  — order and payment status labels, list categories, timeline order
 * - orders/orders.json            — the user's orders from the server (future GET /api/v1/me/orders)
 * - orders (localStorage)         — orders placed on this device until the Orders API exists
 *
 * Future API: POST /api/v1/orders (body: the draft ids + payment method,
 * `Idempotency-Key` header) returns Order; GET /api/v1/me/orders; GET /api/v1/orders/{id};
 * POST /api/v1/orders/{id}/cancel.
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
 * - `not_due`          — the order was cancelled before anything was paid.
 * - `refund_pending` / `refunded` — a paid order was cancelled (set by the server).
 */
export type PaymentStatus = 'cod_due' | 'awaiting_payment' | 'paid' | 'failed' | 'not_due' | 'refund_pending' | 'refunded';

/**
 * Order lifecycle. Labels, list category and timeline order come from
 * settings/order-statuses.json; the server moves an order along it.
 * - `payment_pending` — online order waiting for its payment.
 * - `confirmed`       — Cash on Delivery order, or an online order once paid.
 * - `processing` → `stitching` → `trial` → `ready` → `out_for_delivery` → `delivered` → `completed`.
 * - `cancelled`       — by the customer (while allowed) or the tailor/admin.
 */
export type OrderStatus =
  | 'payment_pending'
  | 'confirmed'
  | 'processing'
  | 'stitching'
  | 'stitched'
  | 'trial'
  | 'alteration'
  | 'trial_completed'
  | 'ready'
  | 'out_for_delivery'
  | 'delivered'
  | 'completed'
  | 'cancelled';

/** One status change of an order. */
export interface OrderStatusEvent {
  status: OrderStatus;
  /** ISO 8601 UTC timestamp. */
  at: string;
  /** Optional reason or remark, e.g. why it was cancelled. */
  note?: string | null;
}

/** Which My Orders list an order belongs to. */
export type OrderCategory = 'active' | 'history' | 'cancelled';

export type StatusTone = 'info' | 'progress' | 'warning' | 'success' | 'danger';

/** One order status (settings/order-statuses.json). */
export interface OrderStatusDefinition {
  id: OrderStatus;
  label: string;
  /** What the status means for the customer. */
  description: string;
  category: OrderCategory;
  tone: StatusTone;
  /** Position on the timeline; null = not on it (cancelled). */
  step: number | null;
  /** Shown on the timeline only when the order went through it (payment, trial, out for delivery, completed). */
  optional: boolean;
  /** The customer may cancel the order in this status. */
  customerCancellable: boolean;
}

/** One My Orders filter (settings/order-statuses.json). */
export interface OrderCategoryDefinition {
  id: OrderCategory;
  label: string;
  emptyTitle: string;
  emptyMessage: string;
}

export interface PaymentStatusDefinition {
  id: PaymentStatus;
  label: string;
  tone: StatusTone;
}

/** settings/order-statuses.json */
export interface OrderStatusSettings {
  statuses: OrderStatusDefinition[];
  categories: OrderCategoryDefinition[];
  paymentStatuses: PaymentStatusDefinition[];
}

/** One stage on the order timeline. */
export interface OrderTimelineStep {
  status: OrderStatus;
  label: string;
  description: string;
  state: 'done' | 'current' | 'upcoming' | 'cancelled';
  /** When the order reached it; null when not reached or not recorded. */
  at: string | null;
}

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
  /** Every status change, oldest first; the last one is `status`. */
  statusHistory: OrderStatusEvent[];
  /** ISO 8601 UTC timestamp. */
  createdAt: string;
  /** Last change (status or payment); ISO 8601 UTC. */
  updatedAt: string;
  items: CheckoutItem[];
  tailors: CheckoutTailor[];
  deliveryAddress: OrderAddress;
  billing: CheckoutBilling;
  /** Tentative delivery date (yyyy-MM-dd) from checkout; the server may update it. */
  estimatedDeliveryDate: string | null;
  /** When the order was delivered (ISO 8601); null until then. */
  deliveredAt: string | null;
  payment: OrderPayment;
  /** Same checkout + payment method → same key, so a repeated submit returns the same order. */
  idempotencyKey: string;
}

/** What starting an online payment returned. */
export type PaymentInitiation =
  | { status: 'not_required' }
  | { status: 'gateway_not_configured' };
