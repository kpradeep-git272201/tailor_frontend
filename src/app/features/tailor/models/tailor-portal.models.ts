import { GeoPoint } from '../../../models/location.models';
import { MeasurementUnit } from '../../customer/models/account.models';
import { TailorPricingDto } from '../../../core/api/api.dto';
import { TailorCapacity } from '../../booking/models/stitching-schedule.models';
import { PageQuery } from '../../../core/api/api.models';

/**
 * Tailor portal — API contracts (request/response DTOs) of /api/v1/tailor/*.
 * Mock fixtures: src/assets/mock-api/tailor. See API_CONTRACTS.md › Tailor portal.
 *
 * Conventions: money in minor units (`…Minor` + `currency`), ISO 8601 UTC
 * timestamps, `yyyy-MM-dd` dates, relations by id. Order line items are
 * snapshots taken when the order was placed (names, image, price).
 */

/* --------------------------------------------------------------- Account */

export type TailorAccountStatus = 'active' | 'pending_verification' | 'suspended';

/** GET /tailor/me — the signed-in user's tailor account. Public details (name, rating, photo) come from GET /tailors/{tailorId}. */
export interface TailorAccountDto {
  id: string;
  userId: string;
  tailorId: string;
  status: TailorAccountStatus;
  /** Platform fee in basis points (1000 = 10%). */
  commissionRateBps: number;
  payoutMethod: { type: 'bank_account' | 'upi'; bankName: string | null; maskedAccount: string; holderName: string } | null;
  payoutSchedule: 'daily' | 'weekly' | 'monthly';
  joinedAt: string;
  createdAt: string;
  updatedAt: string;
}

/** GET /tailor/me/availability — the tailor's capacity record (tailors/tailor-capacity.json). */
export type TailorAvailabilityDto = TailorCapacity & { workingHours: { start: string; end: string } };

/** PATCH /tailor/me/availability */
export type UpdateAvailabilityRequest = Partial<Pick<TailorAvailabilityDto, 'isAcceptingOrders' | 'workingDays' | 'dailyCapacityHours' | 'workingHours'>>;

/** GET /tailor/me/pricing → TailorPricingDto[]; PUT /tailor/me/pricing/{articleId} */
export interface UpdatePricingRequest {
  stitchingPriceMinor: number;
  isActive: boolean;
}
export type { TailorPricingDto };

export interface TailorLookupsDto {
  /** Hours a tailor has to accept or reject a request. */
  acceptWindowHours: number;
  rejectReasons: { code: string; label: string; requiresNote: boolean }[];
  trialLocations: { code: TrialLocation; label: string }[];
}

/* ---------------------------------------------------------------- Orders */

/**
 * The tailor's part of a customer order (the items assigned to this tailor).
 * requested → accepted → in_progress → (trial_scheduled) → ready → out_for_delivery → delivered;
 * requested → rejected | expired; cancelled by the customer before stitching starts.
 */
export type TailorOrderStatus =
  | 'requested'
  | 'accepted'
  | 'rejected'
  | 'expired'
  | 'in_progress'
  | 'trial_scheduled'
  | 'ready'
  | 'out_for_delivery'
  | 'delivered'
  | 'cancelled';

export const TAILOR_ORDER_STATUSES: readonly TailorOrderStatus[] = [
  'requested',
  'accepted',
  'rejected',
  'expired',
  'in_progress',
  'trial_scheduled',
  'ready',
  'out_for_delivery',
  'delivered',
  'cancelled',
];

export type TrialLocation = 'tailor_shop' | 'customer_address';

export interface TailorOrderStatusEvent {
  status: TailorOrderStatus;
  at: string;
  note: string | null;
}

export interface TailorOrderItemDto {
  id: string;
  articleId: string;
  articleName: string;
  fabricId: string | null;
  variantId: string | null;
  fabricName: string | null;
  colorName: string | null;
  imageUrl: string | null;
  quantity: number;
  stitchingUnitPriceMinor: number;
  /** The customer's measurements for this item (GET /tailor/orders/{id}/measurements); null when not shared yet. */
  measurementProfileId: string | null;
}

export interface TailorOrderAddressDto {
  recipientName: string;
  phoneNumber: string;
  line1: string;
  line2: string;
  landmark: string;
  city: string;
  state: string;
  postalCode: string;
  countryCode: string;
  coordinates: GeoPoint | null;
}

export interface TrialAppointmentDto {
  scheduledAt: string;
  location: TrialLocation;
  note: string | null;
}

export interface TailorOrderDto {
  id: string;
  orderId: string;
  orderNumber: string;
  tailorId: string;
  status: TailorOrderStatus;
  statusHistory: TailorOrderStatusEvent[];
  customer: { id: string | null; name: string; phoneNumber: string };
  items: TailorOrderItemDto[];
  deliveryAddress: TailorOrderAddressDto;
  currency: string;
  stitchingTotalMinor: number;
  requestedAt: string;
  /** Accept or reject before this time, or the request expires. */
  respondBy: string;
  acceptedAt: string | null;
  /** Promised delivery date, yyyy-MM-dd. */
  dueDate: string;
  deliveredAt: string | null;
  trial: TrialAppointmentDto | null;
  rejection: { reasonCode: string; note: string | null; rejectedAt: string } | null;
  createdAt: string;
  updatedAt: string;
}

/** GET /tailor/orders?status=a,b&sort=&page=&pageSize= */
export interface TailorOrderQuery extends PageQuery {
  status?: readonly TailorOrderStatus[];
  /** due_date (soonest first) or -requested_at / -updated_at (newest first). Default -requested_at. */
  sort?: 'due_date' | '-requested_at' | '-updated_at';
}

/** POST /tailor/orders/{id}/reject */
export interface RejectTailorOrderRequest {
  reasonCode: string;
  note: string | null;
}

/** PATCH /tailor/orders/{id}/status — the steps a tailor reports. */
export type TailorProgressStatus = 'in_progress' | 'ready' | 'out_for_delivery' | 'delivered';
export interface UpdateTailorOrderStatusRequest {
  status: TailorProgressStatus;
  note: string | null;
}

/** POST /tailor/orders/{id}/trial */
export interface ScheduleTrialRequest {
  scheduledAt: string;
  location: TrialLocation;
  note: string | null;
}

/** GET /tailor/orders/{id}/measurements */
export interface OrderMeasurementDto {
  id: string;
  tailorOrderId: string;
  orderItemId: string;
  articleId: string;
  source: 'customer_profile' | 'tailor_visit';
  profileName: string;
  unit: MeasurementUnit;
  /** Template field id → value in `unit`. */
  values: Record<string, number>;
  notes: string;
  takenAt: string;
}

/* -------------------------------------------------------------- Earnings */

export type EarningTransactionType = 'order_earning' | 'payout' | 'adjustment';
export type EarningTransactionStatus = 'pending' | 'processing' | 'paid' | 'failed';

export interface EarningTransactionDto {
  id: string;
  tailorId: string;
  type: EarningTransactionType;
  status: EarningTransactionStatus;
  tailorOrderId: string | null;
  orderNumber: string | null;
  grossMinor: number;
  platformFeeMinor: number;
  netMinor: number;
  currency: string;
  /** Bank / UPI reference of a payout. */
  payoutReference: string | null;
  createdAt: string;
  settledAt: string | null;
}

/** GET /tailor/earnings/transactions?type=&page=&pageSize= */
export interface TransactionQuery extends PageQuery {
  type?: EarningTransactionType;
}

/** GET /tailor/earnings/summary — computed by the server from the transactions. */
export interface EarningsSummaryDto {
  currency: string;
  /** Net earnings of all delivered orders. */
  lifetimeNetMinor: number;
  /** Earned but not paid out yet. */
  pendingMinor: number;
  paidOutMinor: number;
  thisMonthNetMinor: number;
  todayNetMinor: number;
  completedOrders: number;
  lastPayout: { amountMinor: number; paidAt: string } | null;
  asOf: string;
}

/* --------------------------------------------------------- Notifications */

export type TailorNotificationType = 'order_request' | 'order_cancelled' | 'trial_reminder' | 'delivery_due' | 'payout_sent';

/** GET /tailor/notifications — the app writes the text from `type` and the references. */
export interface TailorNotificationDto {
  id: string;
  tailorId: string;
  type: TailorNotificationType;
  tailorOrderId: string | null;
  orderNumber: string | null;
  amountMinor: number | null;
  createdAt: string;
  readAt: string | null;
}
