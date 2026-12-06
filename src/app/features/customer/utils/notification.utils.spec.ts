import { describe, it, expect } from 'vitest';
import { UserPreferences } from '../models/account.models';
import { makeOrder, makeOrderStatusSettings } from '../../../testing/mock-checkout';
import { buildNotifications, notificationCategory } from './notification.utils';

const allOn: UserPreferences = { language: 'en', notifications: { order: true, tailor: true, measurement: true, trial: true, delivery: true } };

describe('notification.utils', () => {
  it('should map statuses to preference categories', () => {
    expect(notificationCategory('confirmed')).toBe('order');
    expect(notificationCategory('trial')).toBe('trial');
    expect(notificationCategory('out_for_delivery')).toBe('delivery');
    expect(notificationCategory('delivered')).toBe('delivery');
  });

  it('should build one update per status change plus one per tailor, newest first', () => {
    const settings = makeOrderStatusSettings();
    const order = makeOrder({}, ['confirmed', 'stitching', 'trial']);
    const list = buildNotifications([order], settings, allOn, new Set());
    expect(list.map((n) => n.category)).toEqual(['trial', 'order', 'order', 'tailor']);
    const tailor = list.find((n) => n.category === 'tailor')!;
    expect(tailor.title).toBe('Tailor assigned · Order TA-7F3K9Q2M');
    expect(tailor.message).toBe('Master Rajesh will stitch 2 articles of your order.');
    const trialLabel = settings.statuses.find((s) => s.id === 'trial')!.label;
    expect(list[0].title).toBe(`${trialLabel} · Order TA-7F3K9Q2M`);
    expect(list.every((n) => n.orderId === order.id && !n.read)).toBe(true);
  });

  it('should leave out categories turned off and mark read ids', () => {
    const order = makeOrder({}, ['confirmed', 'out_for_delivery']);
    const prefs: UserPreferences = { ...allOn, notifications: { ...allOn.notifications, tailor: false, delivery: false } };
    const readId = `${order.id}:0:confirmed`;
    const list = buildNotifications([order], makeOrderStatusSettings(), prefs, new Set([readId]));
    expect(list.map((n) => n.id)).toEqual([readId]);
    expect(list[0].read).toBe(true);
  });

  it('should append the note of a status change to its description', () => {
    const order = makeOrder({}, ['confirmed']);
    order.statusHistory[0] = { ...order.statusHistory[0], note: 'Paid by UPI' };
    const [first] = buildNotifications([order], makeOrderStatusSettings(), allOn, new Set()).filter((n) => n.category === 'order');
    expect(first.message.endsWith('Paid by UPI.')).toBe(true);
  });
});
