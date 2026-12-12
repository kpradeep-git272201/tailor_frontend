import {
  Order,
  OrderCategory,
  OrderStatus,
  OrderStatusDefinition,
  OrderStatusEvent,
  OrderStatusSettings,
  OrderTimelineStep,
  PaymentStatus,
  PaymentStatusDefinition,
} from '../models/order.models';

/**
 * My Orders helpers: reading stored orders, merging device and server copies,
 * list categories, the status timeline and customer cancellation.
 * Status labels, categories and order come from settings/order-statuses.json.
 */

const ORDER_STATUSES: readonly OrderStatus[] = [
  'payment_pending',
  'confirmed',
  'processing',
  'stitching',
  'stitched',
  'trial',
  'alteration',
  'trial_completed',
  'ready',
  'out_for_delivery',
  'delivered',
  'completed',
  'cancelled',
];

/** Statuses written by earlier versions of the app. */
const LEGACY_STATUS: Record<string, OrderStatus> = { placed: 'confirmed' };

function toStatus(value: unknown): OrderStatus | null {
  if (typeof value !== 'string') return null;
  if (LEGACY_STATUS[value]) return LEGACY_STATUS[value];
  return (ORDER_STATUSES as readonly string[]).includes(value) ? (value as OrderStatus) : null;
}

/**
 * Checks a stored or received order and fills fields older copies lack
 * (status history, updatedAt, deliveredAt). Returns null when it is not an order.
 */
export function normalizeOrder(raw: unknown): Order | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Partial<Order> & { status?: unknown; statusHistory?: unknown };
  const status = toStatus(o.status);
  if (
    typeof o.id !== 'string' ||
    typeof o.idempotencyKey !== 'string' ||
    typeof o.createdAt !== 'string' ||
    !Array.isArray(o.items) ||
    !Array.isArray(o.tailors) ||
    !o.payment ||
    !o.billing ||
    !o.deliveryAddress ||
    !status
  ) {
    return null;
  }
  const history: OrderStatusEvent[] = Array.isArray(o.statusHistory)
    ? o.statusHistory
        .map((e: Partial<OrderStatusEvent> & { status?: unknown }) => {
          const s = toStatus(e?.status);
          return s && typeof e.at === 'string' ? { ...e, status: s, at: e.at } : null;
        })
        .filter((e): e is OrderStatusEvent => e !== null)
    : [];
  if (history.length === 0 || history[history.length - 1].status !== status) {
    history.push({ status, at: history.length === 0 ? o.createdAt : (o.updatedAt ?? o.createdAt) });
  }
  return {
    ...(o as Order),
    status,
    statusHistory: history,
    updatedAt: typeof o.updatedAt === 'string' ? o.updatedAt : history[history.length - 1].at,
    deliveredAt: typeof o.deliveredAt === 'string' ? o.deliveredAt : (history.find((e) => e.status === 'delivered')?.at ?? null),
  };
}

/**
 * One list from the server's orders and the orders saved on this device.
 * The same order in both: the copy changed last wins (the server on a tie).
 * Newest order first.
 */
export function mergeOrders(server: readonly Order[], local: readonly Order[]): Order[] {
  const byId = new Map<string, Order>();
  for (const o of server) byId.set(o.id, o);
  for (const o of local) {
    const s = byId.get(o.id);
    if (!s || Date.parse(o.updatedAt) > Date.parse(s.updatedAt)) byId.set(o.id, o);
  }
  return [...byId.values()].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

export function statusDefinition(settings: OrderStatusSettings, status: OrderStatus): OrderStatusDefinition | null {
  return settings.statuses.find((s) => s.id === status) ?? null;
}

export function paymentStatusDefinition(settings: OrderStatusSettings, status: PaymentStatus): PaymentStatusDefinition | null {
  return settings.paymentStatuses.find((s) => s.id === status) ?? null;
}

/** The My Orders list the order belongs to; null for a status the settings do not know. */
export function orderCategory(order: Order, settings: OrderStatusSettings): OrderCategory | null {
  return statusDefinition(settings, order.status)?.category ?? null;
}

/** Orders of one category, or all of them. Keeps the given order. */
export function filterOrders(orders: readonly Order[], category: OrderCategory | 'all', settings: OrderStatusSettings): Order[] {
  return category === 'all' ? [...orders] : orders.filter((o) => orderCategory(o, settings) === category);
}

/** Number of orders per category. */
export function countByCategory(orders: readonly Order[], settings: OrderStatusSettings): Record<OrderCategory, number> {
  const counts: Record<OrderCategory, number> = { active: 0, history: 0, cancelled: 0 };
  for (const o of orders) {
    const c = orderCategory(o, settings);
    if (c) counts[c]++;
  }
  return counts;
}

/**
 * The status timeline of an order, showing only the stages that apply:
 * - stages already passed are done (with their time when recorded);
 *   optional stages (payment, trial, out for delivery, completed) only if the order went through them;
 * - the current status is highlighted (done once delivered/completed);
 * - required stages still ahead are upcoming;
 * - a cancelled order shows the stages it reached, then "Cancelled", and nothing ahead.
 */
export function orderTimeline(order: Order, settings: OrderStatusSettings): OrderTimelineStep[] {
  const reachedAt = new Map<OrderStatus, string>();
  for (const e of order.statusHistory) reachedAt.set(e.status, e.at);
  const stages = settings.statuses
    .filter((s): s is OrderStatusDefinition & { step: number } => s.step !== null)
    .sort((a, b) => a.step - b.step);
  const step = (def: OrderStatusDefinition, state: OrderTimelineStep['state']): OrderTimelineStep => ({
    status: def.id,
    label: def.label,
    description: def.description,
    state,
    at: reachedAt.get(def.id) ?? null,
  });

  const current = statusDefinition(settings, order.status);
  if (!current || current.step === null) {
    // Cancelled (or not on the timeline): what happened, then where it stopped.
    const steps = stages.filter((s) => reachedAt.has(s.id)).map((s) => step(s, 'done'));
    if (current) steps.push(step(current, current.category === 'cancelled' ? 'cancelled' : 'current'));
    return steps;
  }

  const finished = current.category === 'history';
  const steps: OrderTimelineStep[] = [];
  for (const s of stages) {
    if (s.id === current.id) {
      steps.push(step(s, finished ? 'done' : 'current'));
    } else if (s.step < current.step) {
      if (reachedAt.has(s.id) || !s.optional) steps.push(step(s, 'done'));
    } else if (!s.optional) {
      steps.push(step(s, 'upcoming'));
    }
  }
  return steps;
}

/** The customer may still cancel the order (settings: `customerCancellable`). */
export function canCustomerCancel(order: Order, settings: OrderStatusSettings): boolean {
  return statusDefinition(settings, order.status)?.customerCancellable === true;
}

/** Payment status after cancelling: nothing is due, or a paid amount is to be refunded. */
function paymentAfterCancel(status: PaymentStatus): PaymentStatus {
  if (status === 'paid') return 'refund_pending';
  if (status === 'refund_pending' || status === 'refunded') return status;
  return 'not_due';
}

/** The order cancelled at `now`; the input is not changed. */
export function cancelledOrder(order: Order, now: string, note: string | null = null): Order {
  return {
    ...order,
    status: 'cancelled',
    statusHistory: [...order.statusHistory, { status: 'cancelled', at: now, note }],
    updatedAt: now,
    payment: { ...order.payment, status: paymentAfterCancel(order.payment.status) },
  };
}

/** What an order card shows about the articles. */
export interface OrderCardSummary {
  title: string;
  image: string;
  fabricText: string;
  /** Other articles in the order. */
  moreCount: number;
  quantity: number;
  tailorText: string;
}

export function orderCardSummary(order: Order): OrderCardSummary {
  const [first] = order.items;
  const fabrics = [...new Set(order.items.map((i) => i.fabricName))];
  const tailors = order.tailors.map((t) => t.name);
  return {
    title: first ? first.articleName : '',
    image: first?.image ?? '',
    fabricText: first
      ? [first.fabricName, first.colorName].filter(Boolean).join(' · ') + (fabrics.length > 1 ? ` +${fabrics.length - 1} more` : '')
      : '',
    moreCount: Math.max(0, order.items.length - 1),
    quantity: order.items.reduce((sum, i) => sum + i.quantity, 0),
    tailorText: tailors.length ? tailors[0] + (tailors.length > 1 ? ` +${tailors.length - 1} more` : '') : '',
  };
}

/** The delivery date line of an order: when it was delivered or cancelled, or the expected date. */
export interface OrderDeliveryInfo {
  kind: 'cancelled' | 'delivered' | 'expected' | 'unknown';
  /** ISO timestamp (cancelled, delivered) or yyyy-MM-dd (expected); null when not known. */
  date: string | null;
}

export function orderDeliveryInfo(order: Order, settings: OrderStatusSettings): OrderDeliveryInfo {
  const category = orderCategory(order, settings);
  if (order.status === 'cancelled' || category === 'cancelled') {
    const at = [...order.statusHistory].reverse().find((e) => e.status === order.status)?.at ?? null;
    return { kind: 'cancelled', date: at };
  }
  if (category === 'history') return { kind: 'delivered', date: order.deliveredAt };
  return order.estimatedDeliveryDate ? { kind: 'expected', date: order.estimatedDeliveryDate } : { kind: 'unknown', date: null };
}
