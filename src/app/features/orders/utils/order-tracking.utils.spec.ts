import { describe, it, expect } from 'vitest';
import { Order, OrderStatus } from '../models/order.models';
import { makeOrder, makeOrderStatusSettings } from '../../../testing/mock-checkout';
import {
  canCustomerCancel,
  cancelledOrder,
  countByCategory,
  filterOrders,
  mergeOrders,
  normalizeOrder,
  orderCardSummary,
  orderDeliveryInfo,
  orderTimeline,
} from './order-tracking.utils';

describe('order-tracking.utils', () => {
  const settings = makeOrderStatusSettings();
  const timeline = (history: OrderStatus[], overrides: Partial<Order> = {}) =>
    orderTimeline(makeOrder(overrides, history), settings).map((s) => `${s.status}:${s.state}`);

  it('should upgrade an order saved by the previous version (status "placed", no history)', () => {
    const { statusHistory, updatedAt, deliveredAt, ...old } = makeOrder();
    const upgraded = normalizeOrder({ ...old, status: 'placed' });
    expect(upgraded).toMatchObject({
      status: 'confirmed',
      statusHistory: [{ status: 'confirmed', at: old.createdAt }],
      updatedAt: old.createdAt,
      deliveredAt: null,
    });
    expect(normalizeOrder({ ...old, status: 'unknown' })).toBeNull();
    expect(normalizeOrder({ id: 'x' })).toBeNull();
    expect(normalizeOrder(null)).toBeNull();
  });

  it('should add the current status to a history that does not end with it', () => {
    const o = normalizeOrder({ ...makeOrder({}, ['confirmed', 'processing']), status: 'stitching', updatedAt: '2026-12-08T09:00:00.000Z' });
    expect(o!.statusHistory.map((e) => e.status)).toEqual(['confirmed', 'processing', 'stitching']);
    expect(o!.statusHistory[2].at).toBe('2026-12-08T09:00:00.000Z');
  });

  it('should merge server and device copies: the one changed last wins, newest order first', () => {
    const server = makeOrder({ id: 'a', createdAt: '2026-12-01T10:00:00.000Z', updatedAt: '2026-12-03T10:00:00.000Z', status: 'stitching' });
    const localOld = makeOrder({ id: 'a', createdAt: '2026-12-01T10:00:00.000Z', updatedAt: '2026-12-01T10:00:00.000Z' });
    const localOnly = makeOrder({ id: 'b', createdAt: '2026-12-04T10:00:00.000Z' });
    expect(mergeOrders([server], [localOld, localOnly]).map((o) => [o.id, o.status])).toEqual([['b', 'confirmed'], ['a', 'stitching']]);

    const localNewer = { ...localOld, status: 'cancelled' as const, updatedAt: '2026-12-04T10:00:00.000Z' };
    expect(mergeOrders([server], [localNewer])[0].status).toBe('cancelled');
  });

  it('should sort orders into Active, History and Cancelled from the settings', () => {
    const orders = [
      makeOrder({ id: '1' }, ['payment_pending']),
      makeOrder({ id: '2' }, ['confirmed', 'processing', 'stitching']),
      makeOrder({ id: '3' }, ['confirmed', 'processing', 'stitching', 'ready', 'out_for_delivery']),
      makeOrder({ id: '4' }, ['confirmed', 'delivered']),
      makeOrder({ id: '5' }, ['confirmed', 'delivered', 'completed']),
      makeOrder({ id: '6' }, ['confirmed', 'cancelled']),
    ];
    expect(countByCategory(orders, settings)).toEqual({ active: 3, history: 2, cancelled: 1 });
    expect(filterOrders(orders, 'active', settings).map((o) => o.id)).toEqual(['1', '2', '3']);
    expect(filterOrders(orders, 'history', settings).map((o) => o.id)).toEqual(['4', '5']);
    expect(filterOrders(orders, 'cancelled', settings).map((o) => o.id)).toEqual(['6']);
    expect(filterOrders(orders, 'all', settings).length).toBe(6);
  });

  it('should show a new order as confirmed with the required stages ahead (no optional ones)', () => {
    expect(timeline(['confirmed'])).toEqual([
      'confirmed:current', 'processing:upcoming', 'stitching:upcoming', 'ready:upcoming', 'delivered:upcoming',
    ]);
  });

  it('should show the payment stage only for an online order', () => {
    expect(timeline(['payment_pending'])[0]).toBe('payment_pending:current');
    expect(timeline(['payment_pending', 'confirmed']).slice(0, 2)).toEqual(['payment_pending:done', 'confirmed:current']);
  });

  it('should show trial and out for delivery only when the order went through them', () => {
    expect(timeline(['confirmed', 'processing', 'stitching', 'trial'])).toEqual([
      'confirmed:done', 'processing:done', 'stitching:done', 'trial:current', 'ready:upcoming', 'delivered:upcoming',
    ]);
    expect(timeline(['confirmed', 'processing', 'stitching', 'ready', 'out_for_delivery'])).toEqual([
      'confirmed:done', 'processing:done', 'stitching:done', 'ready:done', 'out_for_delivery:current', 'delivered:upcoming',
    ]);
  });

  it('should mark skipped required stages as done (without a time) and a delivered order as finished', () => {
    const steps = orderTimeline(makeOrder({}, ['confirmed', 'ready', 'delivered']), settings);
    expect(steps.map((s) => `${s.status}:${s.state}`)).toEqual([
      'confirmed:done', 'processing:done', 'stitching:done', 'ready:done', 'delivered:done',
    ]);
    expect(steps.map((s) => s.at === null)).toEqual([false, true, true, false, false]);
    expect(steps[0].label).toBe('Awaiting Acceptance');
  });

  it('should end a cancelled order at "Cancelled" with nothing ahead', () => {
    expect(timeline(['confirmed', 'processing', 'cancelled'])).toEqual(['confirmed:done', 'processing:done', 'cancelled:cancelled']);
  });

  it('should let the customer cancel only before stitching', () => {
    expect(canCustomerCancel(makeOrder({}, ['confirmed']), settings)).toBe(true);
    expect(canCustomerCancel(makeOrder({}, ['payment_pending']), settings)).toBe(true);
    expect(canCustomerCancel(makeOrder({}, ['confirmed', 'processing']), settings)).toBe(true);
    expect(canCustomerCancel(makeOrder({}, ['confirmed', 'processing', 'stitching']), settings)).toBe(false);
    expect(canCustomerCancel(makeOrder({}, ['confirmed', 'delivered']), settings)).toBe(false);
    expect(canCustomerCancel(makeOrder({}, ['confirmed', 'cancelled']), settings)).toBe(false);
  });

  it('should cancel without changing the input, and settle the payment', () => {
    const order = makeOrder();
    const cancelled = cancelledOrder(order, '2026-12-06T08:00:00.000Z', 'Cancelled by customer');
    expect(cancelled).toMatchObject({ status: 'cancelled', updatedAt: '2026-12-06T08:00:00.000Z', payment: { status: 'not_due' } });
    expect(cancelled.statusHistory.at(-1)).toEqual({ status: 'cancelled', at: '2026-12-06T08:00:00.000Z', note: 'Cancelled by customer' });
    expect(order.status).toBe('confirmed');
    const paid = makeOrder({ payment: { ...order.payment, method: 'online', status: 'paid' } });
    expect(cancelledOrder(paid, '2026-12-06T08:00:00.000Z').payment.status).toBe('refund_pending');
  });

  it('should give the delivery line: expected, to be confirmed, delivered or cancelled', () => {
    expect(orderDeliveryInfo(makeOrder(), settings)).toEqual({ kind: 'expected', date: '2026-12-11' });
    expect(orderDeliveryInfo(makeOrder({ estimatedDeliveryDate: null }), settings)).toEqual({ kind: 'unknown', date: null });
    expect(orderDeliveryInfo(makeOrder({}, ['confirmed', 'delivered']), settings)).toEqual({ kind: 'delivered', date: '2026-12-06T10:00:00.000Z' });
    expect(orderDeliveryInfo(makeOrder({}, ['confirmed', 'cancelled']), settings)).toEqual({ kind: 'cancelled', date: '2026-12-06T10:00:00.000Z' });
  });

  it('should summarise the articles for the order card', () => {
    const order = makeOrder();
    const second = { ...order.items[0], cartItemId: 'c2', articleName: 'Pant', fabricName: 'Linen', quantity: 1, tailorId: 't_ananya' };
    const two = makeOrder({
      items: [order.items[0], second],
      tailors: [order.tailors[0], { ...order.tailors[0], tailorId: 't_ananya', name: 'Ananya Boutique' }],
    });
    expect(orderCardSummary(order)).toEqual({
      title: 'Shirt', image: 'shirt.png', fabricText: 'Cotton Fabric · Mint', moreCount: 0, quantity: 2, tailorText: 'Master Rajesh',
    });
    expect(orderCardSummary(two)).toMatchObject({ moreCount: 1, quantity: 3, fabricText: 'Cotton Fabric · Mint +1 more', tailorText: 'Master Rajesh +1 more' });
  });
});
