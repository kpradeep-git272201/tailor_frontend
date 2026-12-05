import { AppNotification, NotificationCategory, UserPreferences } from '../models/account.models';
import { Order, OrderStatus, OrderStatusSettings } from '../../orders/models/order.models';

/**
 * Order updates for the Notifications page, built from each order's status
 * history (the same data My Orders shows), so nothing is stored twice.
 * Labels and descriptions come from settings/order-statuses.json.
 */

/** Which preference category a status update belongs to. */
const STATUS_CATEGORY: Record<OrderStatus, NotificationCategory> = {
  payment_pending: 'order',
  confirmed: 'order',
  processing: 'order',
  stitching: 'order',
  trial: 'trial',
  ready: 'order',
  out_for_delivery: 'delivery',
  delivered: 'delivery',
  completed: 'order',
  cancelled: 'order',
};

export function notificationCategory(status: OrderStatus): NotificationCategory {
  return STATUS_CATEGORY[status];
}

/**
 * Every update of the orders, newest first: one per status change, plus one per
 * tailor booked when the order was placed. Categories turned off in the
 * preferences are left out.
 */
export function buildNotifications(
  orders: readonly Order[],
  settings: OrderStatusSettings,
  preferences: UserPreferences,
  readIds: ReadonlySet<string>
): AppNotification[] {
  const list: AppNotification[] = [];
  const add = (n: Omit<AppNotification, 'read'>) => {
    if (preferences.notifications[n.category] === false) return;
    list.push({ ...n, read: readIds.has(n.id) });
  };
  for (const order of orders) {
    order.statusHistory.forEach((event, index) => {
      const def = settings.statuses.find((s) => s.id === event.status);
      add({
        id: `${order.id}:${index}:${event.status}`,
        category: notificationCategory(event.status),
        title: `${def?.label ?? event.status} · Order ${order.orderNumber}`,
        message: event.note ? `${def?.description ?? ''} ${event.note}.`.trim() : (def?.description ?? ''),
        at: event.at,
        orderId: order.id,
      });
    });
    for (const tailor of order.tailors) {
      add({
        id: `${order.id}:tailor:${tailor.tailorId}`,
        category: 'tailor',
        title: `Tailor assigned · Order ${order.orderNumber}`,
        message: `${tailor.name} will stitch ${tailor.articleCount} ${tailor.articleCount === 1 ? 'article' : 'articles'} of your order.`,
        at: order.createdAt,
        orderId: order.id,
      });
    }
  }
  return list.sort((a, b) => Date.parse(b.at) - Date.parse(a.at) || a.id.localeCompare(b.id));
}
