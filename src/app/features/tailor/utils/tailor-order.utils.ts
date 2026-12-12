import { ApiFieldError } from '../../../core/api/api.models';
import { OrderStatus } from '../../orders/models/order.models';
import { SchedulingContext, Weekday } from '../../booking/models/stitching-schedule.models';
import { estimateDeliveries } from '../../booking/utils/delivery-schedule.utils';
import {
  RejectTailorOrderRequest,
  ScheduleTrialRequest,
  TailorAvailabilityDto,
  TailorLookupsDto,
  TailorMeasurementFilter,
  TailorNotificationDto,
  TailorOrderDto,
  TailorOrderStatus,
  TailorProgressStatus,
  UpdateAvailabilityRequest,
} from '../models/tailor-portal.models';
import { toLocalDateString } from '../../../shared/utils/date.utils';

/**
 * Tailor order rules: the status workflow, the request validation (the same
 * rules the server applies; forms show them before sending), and grouping.
 */

export type StatusTone = 'info' | 'progress' | 'warning' | 'success' | 'danger';

export const TAILOR_STATUS_INFO: Record<TailorOrderStatus, { label: string; tone: StatusTone }> = {
  requested: { label: 'New request', tone: 'warning' },
  accepted: { label: 'Accepted', tone: 'info' },
  rejected: { label: 'Declined', tone: 'danger' },
  expired: { label: 'Expired', tone: 'danger' },
  in_progress: { label: 'Stitching', tone: 'progress' },
  stitching_completed: { label: 'Stitching completed', tone: 'progress' },
  trial_scheduled: { label: 'Trial pending', tone: 'progress' },
  trial_completed: { label: 'Trial completed', tone: 'success' },
  alteration_required: { label: 'Alteration required', tone: 'warning' },
  ready: { label: 'Ready for delivery', tone: 'success' },
  out_for_delivery: { label: 'Out for delivery', tone: 'progress' },
  delivered: { label: 'Delivered', tone: 'success' },
  cancelled: { label: 'Cancelled', tone: 'danger' },
};

/** Tabs of My Orders (tailor). */
export type TailorOrderGroup = 'new' | 'measurements' | 'stitching' | 'trial' | 'ready' | 'completed' | 'closed';
export const TAILOR_ORDER_GROUPS: Record<TailorOrderGroup, { label: string; statuses: TailorOrderStatus[]; empty: string }> = {
  new: { label: 'New Requests', statuses: ['requested'], empty: 'No new order requests right now.' },
  measurements: {
    label: 'Accepted',
    statuses: ['accepted'],
    empty: 'Accepted orders waiting for measurements show here.',
  },
  stitching: {
    label: 'Stitching',
    statuses: ['in_progress', 'stitching_completed'],
    empty: 'No orders in stitching. Orders move here once stitching starts.',
  },
  trial: {
    label: 'Trial',
    statuses: ['trial_scheduled', 'trial_completed', 'alteration_required'],
    empty: 'Orders with a trial or an alteration show here.',
  },
  ready: { label: 'Ready for Delivery', statuses: ['ready', 'out_for_delivery'], empty: 'Orders ready for delivery show here.' },
  completed: { label: 'Completed', statuses: ['delivered'], empty: 'Delivered orders will show here.' },
  closed: { label: 'Closed', statuses: ['rejected', 'expired', 'cancelled'], empty: 'Declined and cancelled orders show here.' },
};

/** Accepted and not yet delivered (measurements or stitching). */
export const ACTIVE_STATUSES: TailorOrderStatus[] = [
  ...TAILOR_ORDER_GROUPS.measurements.statuses,
  ...TAILOR_ORDER_GROUPS.stitching.statuses,
  ...TAILOR_ORDER_GROUPS.trial.statuses,
  ...TAILOR_ORDER_GROUPS.ready.statuses,
];
/** Stitching work still to do (stitching, trials and alterations). */
export const WORK_STATUSES: TailorOrderStatus[] = ['accepted', 'in_progress', 'stitching_completed', 'trial_scheduled', 'trial_completed', 'alteration_required'];

/**
 * The progress steps a tailor can report from each status (the server enforces the same):
 * stitching → stitching completed → (trial pending → trial completed | alteration required
 * → trial pending …) → ready for delivery → (out for delivery) → delivered. A trial is
 * scheduled with scheduleTrial (status trial_scheduled) from TRIAL_STATUSES.
 */
export const PROGRESS_TRANSITIONS: Partial<Record<TailorOrderStatus, TailorProgressStatus[]>> = {
  accepted: ['in_progress'],
  in_progress: ['stitching_completed'],
  stitching_completed: ['ready'],
  trial_scheduled: ['trial_completed', 'alteration_required'],
  alteration_required: ['ready'],
  trial_completed: ['ready'],
  ready: ['out_for_delivery', 'delivered'],
  out_for_delivery: ['delivered'],
};

export const PROGRESS_LABEL: Record<TailorProgressStatus, string> = {
  in_progress: 'Start stitching',
  stitching_completed: 'Complete stitching',
  trial_completed: 'Trial completed',
  alteration_required: 'Alteration required',
  ready: 'Ready for delivery',
  out_for_delivery: 'Out for delivery',
  delivered: 'Mark as delivered',
};

/** Statuses from which a trial can be (re)scheduled: after stitching, or after an alteration. */
export const TRIAL_STATUSES: TailorOrderStatus[] = ['stitching_completed', 'trial_scheduled', 'alteration_required'];

export const ALTERATION_DETAILS_MIN = 5;
export const ALTERATION_MAX_DAYS = 14;

/** Problems with an alteration request: details and a ready-by date within the next ALTERATION_MAX_DAYS days. */
export function alterationErrors(input: { details: string; readyBy: string } | null | undefined, today: string): ApiFieldError[] {
  const errors: ApiFieldError[] = [];
  const details = (input?.details ?? '').trim();
  if (details.length < ALTERATION_DETAILS_MIN) errors.push({ field: 'details', message: 'Describe what needs to be altered' });
  else if (details.length > 300) errors.push({ field: 'details', message: 'Use up to 300 characters' });
  const readyBy = input?.readyBy ?? '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(readyBy)) errors.push({ field: 'readyBy', message: 'Choose when the alteration will be ready' });
  else {
    const d = daysUntil(readyBy, today);
    if (d < 0) errors.push({ field: 'readyBy', message: 'Choose today or a later date' });
    else if (d > ALTERATION_MAX_DAYS) errors.push({ field: 'readyBy', message: `Choose a date within ${ALTERATION_MAX_DAYS} days` });
  }
  return errors;
}

export function canReportProgress(from: TailorOrderStatus, to: TailorProgressStatus): boolean {
  return PROGRESS_TRANSITIONS[from]?.includes(to) ?? false;
}

/** The customer-order status a tailor status corresponds to (null: no change for the customer). */
export const CUSTOMER_STATUS_FOR: Partial<Record<TailorOrderStatus, OrderStatus>> = {
  accepted: 'processing',
  in_progress: 'stitching',
  stitching_completed: 'stitched',
  trial_scheduled: 'trial',
  alteration_required: 'alteration',
  trial_completed: 'trial_completed',
  ready: 'ready',
  out_for_delivery: 'out_for_delivery',
  delivered: 'delivered',
};

/** Progress order of the customer statuses a tailor moves through. */
export const CUSTOMER_STAGE_RANK: Partial<Record<OrderStatus, number>> = {
  confirmed: 0,
  processing: 1,
  stitching: 2,
  stitched: 3,
  trial: 4,
  alteration: 5,
  trial_completed: 6,
  ready: 7,
  out_for_delivery: 8,
  delivered: 9,
};

/**
 * The customer order's status from all its tailors' statuses: the least
 * advanced one (an order is ready when every tailor's part is). null when
 * some part is not accepted yet.
 */
export function customerStatusFromParts(statuses: readonly TailorOrderStatus[]): OrderStatus | null {
  let best: OrderStatus | null = null;
  for (const s of statuses) {
    const mapped = CUSTOMER_STATUS_FOR[s];
    if (!mapped) return null;
    if (best === null || CUSTOMER_STAGE_RANK[mapped]! < CUSTOMER_STAGE_RANK[best]!) best = mapped;
  }
  return best;
}

/** Measurement sub-filters of the Accepted tab. */
export const MEASUREMENT_FILTERS: { id: TailorMeasurementFilter; label: string; empty: string }[] = [
  { id: 'pending', label: 'Measurement Pending', empty: 'No accepted orders waiting for measurements.' },
  { id: 'submitted', label: 'Measurement Submitted', empty: 'No measurements waiting for the customer’s approval.' },
  { id: 'approved', label: 'Measurement Approved', empty: 'No orders ready to start stitching.' },
];

/** Which measurement sub-filter an order is in (the same rule the server applies). */
export function measurementStage(order: Pick<TailorOrderDto, 'measurement'>): TailorMeasurementFilter {
  const m = order.measurement;
  if (m.canStartStitching) return 'approved';
  return m.status === 'approval_pending' ? 'submitted' : 'pending';
}

/* ------------------------------------------------------------- Deadlines */

/** Whole days from `today` to `date` (both yyyy-MM-dd): 0 today, negative when past. */
export function daysUntil(date: string, today: string): number {
  return Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
}

export function dueLabel(dueDate: string, today: string): string {
  const d = daysUntil(dueDate, today);
  if (d < -1) return `Overdue by ${-d} days`;
  if (d === -1) return 'Overdue by 1 day';
  if (d === 0) return 'Due today';
  if (d === 1) return 'Due tomorrow';
  return `Due in ${d} days`;
}

export function isOverdue(order: Pick<TailorOrderDto, 'status' | 'dueDate'>, today: string): boolean {
  return ACTIVE_STATUSES.includes(order.status) && order.status !== 'out_for_delivery' && daysUntil(order.dueDate, today) < 0;
}

export const itemCount = (order: Pick<TailorOrderDto, 'items'>): number => order.items.reduce((n, i) => n + i.quantity, 0);

/** e.g. "2 × Shirt, 1 × Pant" */
export function itemsSummary(order: Pick<TailorOrderDto, 'items'>): string {
  return order.items.map((i) => `${i.quantity} × ${i.articleName}`).join(', ');
}

/* ------------------------------------------------------------ Acceptance */

/**
 * Re-checked when a tailor accepts: still taking orders, and the order still fits the
 * tailor's schedule — the same scheduler (workload, working days, daily hours, holidays)
 * that gave the customer a delivery date at checkout, with the tailor's current availability.
 * Returns the reason it cannot be accepted, or null.
 */
export function acceptanceIssue(
  order: Pick<TailorOrderDto, 'id' | 'items' | 'tailorId'>,
  availability: Pick<TailorAvailabilityDto, 'tailorId' | 'isAcceptingOrders' | 'workingDays' | 'dailyCapacityHours'>,
  ctx: SchedulingContext | null
): string | null {
  if (!availability.isAcceptingOrders) return 'You are not accepting new orders. Turn on availability to accept it.';
  if (!ctx) return null;
  const capacity = ctx.capacity.map((c) => (c.tailorId === availability.tailorId ? { ...c, ...availability } : c));
  const jobs = order.items.map((i) => ({ cartItemId: i.id, tailorId: order.tailorId, articleId: i.articleId, quantity: i.quantity }));
  const estimates = [...estimateDeliveries(jobs, { ...ctx, capacity }).values()];
  if (estimates.some((e) => e.issue === 'no_capacity' || e.issue === 'beyond_horizon' || e.issue === 'not_accepting')) {
    return `Not enough capacity: this order cannot be stitched within the next ${ctx.settings.maxSchedulingDays} days with your current workload and hours.`;
  }
  return null;
}

/* ------------------------------------------------------------- Validation */

export const NOTE_MAX_LENGTH = 300;
export const PRICE_MIN_MINOR = 10_000; // ₹100
export const PRICE_MAX_MINOR = 5_000_000; // ₹50,000

export function rejectErrors(input: RejectTailorOrderRequest, lookups: TailorLookupsDto | null): ApiFieldError[] {
  const errors: ApiFieldError[] = [];
  const reason = lookups?.rejectReasons.find((r) => r.code === input.reasonCode);
  if (!reason) errors.push({ field: 'reasonCode', message: 'Choose why you are declining' });
  const note = (input.note ?? '').trim();
  if (reason?.requiresNote && note.length < 5) errors.push({ field: 'note', message: 'Tell the customer why (at least 5 characters)' });
  if (note.length > NOTE_MAX_LENGTH) errors.push({ field: 'note', message: `Use up to ${NOTE_MAX_LENGTH} characters` });
  return errors;
}

const WEEKDAYS: Weekday[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const minutesOf = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

/**
 * A trial must be in the future, on or before the due date, and — at the shop —
 * on a working day within working hours (device local time).
 */
export function trialErrors(
  input: ScheduleTrialRequest,
  order: Pick<TailorOrderDto, 'dueDate'>,
  availability: Pick<TailorAvailabilityDto, 'workingDays' | 'workingHours'> | null,
  now: Date
): ApiFieldError[] {
  const errors: ApiFieldError[] = [];
  const at = new Date(input.scheduledAt);
  if (!input.scheduledAt || Number.isNaN(at.getTime())) {
    errors.push({ field: 'scheduledAt', message: 'Choose the trial date and time' });
  } else if (at.getTime() <= now.getTime()) {
    errors.push({ field: 'scheduledAt', message: 'Choose a time in the future' });
  } else if (toLocalDateString(at) > order.dueDate) {
    errors.push({ field: 'scheduledAt', message: 'The trial must be on or before the due date' });
  } else if (input.location === 'tailor_shop' && availability) {
    const day = WEEKDAYS[at.getDay()];
    const minutes = at.getHours() * 60 + at.getMinutes();
    if (!availability.workingDays.includes(day)) errors.push({ field: 'scheduledAt', message: 'Your shop is closed on that day' });
    else if (minutes < minutesOf(availability.workingHours.start) || minutes > minutesOf(availability.workingHours.end)) {
      errors.push({ field: 'scheduledAt', message: `Choose a time between ${availability.workingHours.start} and ${availability.workingHours.end}` });
    }
  }
  if (input.location !== 'tailor_shop' && input.location !== 'customer_address') errors.push({ field: 'location', message: 'Choose where the trial is' });
  if ((input.note ?? '').length > NOTE_MAX_LENGTH) errors.push({ field: 'note', message: `Use up to ${NOTE_MAX_LENGTH} characters` });
  return errors;
}

export function availabilityErrors(input: UpdateAvailabilityRequest): ApiFieldError[] {
  const errors: ApiFieldError[] = [];
  if (input.workingDays !== undefined) {
    if (!input.workingDays.length) errors.push({ field: 'workingDays', message: 'Choose at least one working day' });
    else if (input.workingDays.some((d) => !WEEKDAYS.includes(d))) errors.push({ field: 'workingDays', message: 'Unknown day' });
  }
  if (input.dailyCapacityHours !== undefined) {
    const h = input.dailyCapacityHours;
    if (!Number.isInteger(h) || h < 1 || h > 16) errors.push({ field: 'dailyCapacityHours', message: 'Enter whole hours between 1 and 16' });
  }
  if (input.workingHours !== undefined) {
    const { start, end } = input.workingHours;
    if (!HHMM.test(start ?? '') || !HHMM.test(end ?? '')) errors.push({ field: 'workingHours', message: 'Enter the opening and closing time' });
    else if (minutesOf(end) - minutesOf(start) < 60) errors.push({ field: 'workingHours', message: 'Closing time must be at least 1 hour after opening' });
  }
  return errors;
}

export function priceErrors(stitchingPriceMinor: number): ApiFieldError[] {
  if (!Number.isInteger(stitchingPriceMinor) || stitchingPriceMinor % 100 !== 0) {
    return [{ field: 'stitchingPriceMinor', message: 'Enter a price in whole rupees' }];
  }
  if (stitchingPriceMinor < PRICE_MIN_MINOR || stitchingPriceMinor > PRICE_MAX_MINOR) {
    return [{ field: 'stitchingPriceMinor', message: 'Enter a price between ₹100 and ₹50,000' }];
  }
  return [];
}

/* -------------------------------------------------------------- Dashboard */

export interface DeadlineItem {
  order: TailorOrderDto;
  daysLeft: number;
  label: string;
  overdue: boolean;
}

export interface TailorDashboard {
  newRequests: TailorOrderDto[];
  /** Due today or overdue, or with a trial today. */
  todaysWork: TailorOrderDto[];
  pendingStitching: TailorOrderDto[];
  upcomingTrials: TailorOrderDto[];
  readyForDelivery: TailorOrderDto[];
  deadlines: DeadlineItem[];
  counts: { newRequests: number; active: number; stitching: number; ready: number; overdue: number; trialsToday: number };
}

/** Groups the tailor's open orders (requested + active) for the dashboard. `today` is yyyy-MM-dd (local). */
export function buildTailorDashboard(orders: readonly TailorOrderDto[], today: string, now: Date): TailorDashboard {
  const byDue = [...orders].sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.requestedAt.localeCompare(b.requestedAt));
  const trialToday = (o: TailorOrderDto) => o.status === 'trial_scheduled' && !!o.trial && toLocalDateString(new Date(o.trial.scheduledAt)) === today;
  const active = byDue.filter((o) => ACTIVE_STATUSES.includes(o.status));
  const work = byDue.filter((o) => WORK_STATUSES.includes(o.status));
  const upcomingTrials = byDue
    .filter((o) => o.status === 'trial_scheduled' && !!o.trial && Date.parse(o.trial.scheduledAt) >= now.getTime() - 3_600_000)
    .sort((a, b) => a.trial!.scheduledAt.localeCompare(b.trial!.scheduledAt));
  const deadlines = active
    .filter((o) => o.status !== 'out_for_delivery')
    .map((o) => ({ order: o, daysLeft: daysUntil(o.dueDate, today), label: dueLabel(o.dueDate, today), overdue: isOverdue(o, today) }));
  return {
    newRequests: [...orders].filter((o) => o.status === 'requested').sort((a, b) => b.requestedAt.localeCompare(a.requestedAt)),
    todaysWork: work.filter((o) => daysUntil(o.dueDate, today) <= 0 || trialToday(o)),
    pendingStitching: work,
    upcomingTrials,
    readyForDelivery: byDue.filter((o) => o.status === 'ready' || o.status === 'out_for_delivery'),
    deadlines,
    counts: {
      newRequests: orders.filter((o) => o.status === 'requested').length,
      active: active.length,
      stitching: work.length,
      ready: orders.filter((o) => o.status === 'ready').length,
      overdue: deadlines.filter((d) => d.overdue).length,
      trialsToday: orders.filter(trialToday).length,
    },
  };
}

/** Stitching tasks of My Work, by due date. */
export function groupWork(orders: readonly TailorOrderDto[], today: string): { id: 'overdue' | 'today' | 'week' | 'later'; label: string; orders: TailorOrderDto[] }[] {
  const groups = [
    { id: 'overdue' as const, label: 'Overdue', orders: [] as TailorOrderDto[] },
    { id: 'today' as const, label: 'Due today', orders: [] as TailorOrderDto[] },
    { id: 'week' as const, label: 'Next 7 days', orders: [] as TailorOrderDto[] },
    { id: 'later' as const, label: 'Later', orders: [] as TailorOrderDto[] },
  ];
  for (const o of [...orders].sort((a, b) => a.dueDate.localeCompare(b.dueDate))) {
    const d = daysUntil(o.dueDate, today);
    groups[d < 0 ? 0 : d === 0 ? 1 : d <= 7 ? 2 : 3].orders.push(o);
  }
  return groups.filter((g) => g.orders.length);
}

/** Steps of the work progress bar. */
export const WORK_STEPS: { status: TailorOrderStatus; label: string }[] = [
  { status: 'accepted', label: 'Accepted' },
  { status: 'in_progress', label: 'Stitching' },
  { status: 'stitching_completed', label: 'Stitched' },
  { status: 'trial_scheduled', label: 'Trial' },
  { status: 'ready', label: 'Ready' },
  { status: 'delivered', label: 'Delivered' },
];

/** Statuses that count as another work step (a trial result counts as the trial, out for delivery as ready). */
const WORK_STEP_ALIAS: Partial<Record<TailorOrderStatus, TailorOrderStatus>> = {
  trial_completed: 'trial_scheduled',
  alteration_required: 'trial_scheduled',
  out_for_delivery: 'ready',
};

/** Index of the last step reached. */
export function workStepIndex(order: Pick<TailorOrderDto, 'status' | 'statusHistory'>): number {
  const reached = new Set<TailorOrderStatus>(order.statusHistory.map((h) => WORK_STEP_ALIAS[h.status] ?? h.status));
  let index = -1;
  WORK_STEPS.forEach((s, i) => {
    if (reached.has(s.status)) index = i;
  });
  return index;
}

/* ---------------------------------------------------------- Notifications */

export function tailorNotificationText(n: TailorNotificationDto, formatMoney: (minor: number) => string): { title: string; message: string } {
  const order = n.orderNumber ? `Order ${n.orderNumber}` : 'Order';
  switch (n.type) {
    case 'order_request':
      return { title: `New order request · ${order}`, message: 'A customer wants you to stitch this order. Accept or decline it before the response time ends.' };
    case 'order_cancelled':
      return { title: `Order cancelled · ${order}`, message: 'The customer cancelled this order. No stitching is needed.' };
    case 'trial_reminder':
      return { title: `Trial coming up · ${order}`, message: 'A trial is scheduled for this order. Keep the garment ready for fitting.' };
    case 'delivery_due':
      return { title: `Delivery due soon · ${order}`, message: 'This order is due shortly. Finish stitching and mark it ready.' };
    case 'payout_sent':
      return { title: 'Payout sent', message: `${n.amountMinor !== null ? formatMoney(n.amountMinor) : 'Your earnings'} were sent to your bank account.` };
    case 'measurement_submitted':
      return { title: `Measurements submitted · ${order}`, message: 'Your staff sent the measurements. The customer has to approve them.' };
    case 'measurement_approved':
      return { title: `Measurements approved · ${order}`, message: 'The customer approved the measurements. You can start stitching once every item is approved.' };
    case 'measurement_correction':
      return { title: `Correction requested · ${order}`, message: 'The customer asked for a measurement correction. Schedule a new visit.' };
  }
}
