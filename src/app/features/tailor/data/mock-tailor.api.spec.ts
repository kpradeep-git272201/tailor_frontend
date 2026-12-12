import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { API_CONFIG } from '../../../core/api/api.config';
import { ApiError } from '../../../core/api/api.models';
import { MOCK_SCENARIO_KEY } from '../../../core/mock/mock-api.service';
import { MockDataService } from '../../../core/mock/mock-data.service';
import { OrderService } from '../../orders/services/order.service';
import { Order } from '../../orders/models/order.models';
import { TailorCapacity } from '../../booking/models/stitching-schedule.models';
import { makeOrder } from '../../../testing/mock-checkout';
import { MockTailorApi, deviceOrderId } from './mock-tailor.api';
import { TEST_API_CONFIG, fixtureHttp, setTestSession } from '../../../testing/mock-api-fixtures';

describe('MockTailorApi', () => {
  let api: MockTailorApi;
  let localOrders: ReturnType<typeof signal<Order[]>>;
  let recordFulfilmentStatus: ReturnType<typeof vi.fn>;
  let recordTailorDecline: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    localStorage.clear();
    localOrders = signal<Order[]>([]);
    recordFulfilmentStatus = vi.fn();
    recordTailorDecline = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        { provide: HttpClient, useValue: fixtureHttp },
        { provide: API_CONFIG, useValue: TEST_API_CONFIG },
        { provide: OrderService, useValue: { orders: localOrders, recordFulfilmentStatus, recordTailorDecline } },
      ],
    });
    api = TestBed.inject(MockTailorApi);
    setTestSession();
  });

  afterEach(() => localStorage.clear());

  const fail = (p: Promise<unknown>) => p.then(() => { throw new Error('expected an error'); }, (e: ApiError) => e);

  describe('access', () => {
    it('should answer 401 without a valid session', async () => {
      localStorage.removeItem('tailor_app_session');
      const err = await fail(firstValueFrom(api.listOrders({})));
      expect(err).toBeInstanceOf(ApiError);
      expect(err.status).toBe(401);
      setTestSession({ expiresAt: new Date(Date.now() - 1000).toISOString() });
      expect((await fail(firstValueFrom(api.getAccount()))).status).toBe(401);
    });

    it('should answer 403 to customers, to sessions acting as customer and to users without a tailor account', async () => {
      setTestSession({ roles: ['customer'], activeRole: 'customer' });
      expect((await fail(firstValueFrom(api.listOrders({})))).message).toBe('This account is not registered as a tailor.');
      setTestSession({ activeRole: 'customer' });
      expect((await fail(firstValueFrom(api.listOrders({})))).status).toBe(403);
      setTestSession({ userId: 'usr_someone_else' });
      expect((await fail(firstValueFrom(api.getAccount()))).message).toBe('No tailor account is linked to this user.');
    });

    it('should return the linked tailor account', async () => {
      const account = await firstValueFrom(api.getAccount());
      expect(account.tailorId).toBe('tailor_rajesh');
      expect(account.userId).toBe('usr_tailor_99999');
    });

    it('should fail every request with the configured scenario', async () => {
      localStorage.setItem(MOCK_SCENARIO_KEY, 'server_error');
      expect((await fail(firstValueFrom(api.listOrders({})))).status).toBe(500);
      localStorage.setItem(MOCK_SCENARIO_KEY, 'offline');
      expect((await fail(firstValueFrom(api.listOrders({})))).code).toBe('NETWORK_ERROR');
      localStorage.setItem(MOCK_SCENARIO_KEY, 'empty');
      const page = await firstValueFrom(api.listOrders({}));
      expect(page.items).toEqual([]);
      expect(page.pagination.totalItems).toBe(0);
    });
  });

  describe('orders', () => {
    it("should list only the tailor's own orders, filtered and paged", async () => {
      const all = await firstValueFrom(api.listOrders({ pageSize: 100 }));
      expect(all.items.length).toBe(13);
      expect(all.items.every((o) => o.tailorId === 'tailor_rajesh')).toBe(true);
      const requested = await firstValueFrom(api.listOrders({ status: ['requested'] }));
      expect(requested.items.map((o) => o.id).sort()).toEqual(['tord_rj1001', 'tord_rj1002']);
      const page2 = await firstValueFrom(api.listOrders({ page: 2, pageSize: 5 }));
      expect(page2.items.length).toBe(5);
      expect(page2.pagination).toEqual({ page: 2, pageSize: 5, totalItems: 13, totalPages: 3, hasNext: true });
    });

    it("should answer 404 for another tailor's or an unknown order", async () => {
      expect((await fail(firstValueFrom(api.getOrder('tord_an2001')))).status).toBe(404);
      expect((await fail(firstValueFrom(api.getOrder('nope')))).status).toBe(404);
    });

    it('should accept a request once (409 afterwards) and keep the change', async () => {
      const accepted = await firstValueFrom(api.acceptOrder('tord_rj1001'));
      expect(accepted.status).toBe('accepted');
      expect(accepted.acceptedAt).toBeTruthy();
      expect(accepted.statusHistory.at(-1)?.status).toBe('accepted');
      expect((await firstValueFrom(api.getOrder('tord_rj1001'))).status).toBe('accepted');
      const err = await fail(firstValueFrom(api.acceptOrder('tord_rj1001')));
      expect(err.status).toBe(409);
    });

    it('should validate the decline reason (422) and then decline', async () => {
      const err = await fail(firstValueFrom(api.rejectOrder('tord_rj1002', { reasonCode: 'other', note: '' })));
      expect(err.status).toBe(422);
      expect(err.fieldErrors['note']).toBeTruthy();
      const bad = await fail(firstValueFrom(api.rejectOrder('tord_rj1002', { reasonCode: 'nope', note: null })));
      expect(bad.fieldErrors['reasonCode']).toBeTruthy();
      const rejected = await firstValueFrom(api.rejectOrder('tord_rj1002', { reasonCode: 'capacity_full', note: null }));
      expect(rejected.status).toBe('rejected');
      expect(rejected.rejection?.reasonCode).toBe('capacity_full');
    });

    it('should move orders forward only along the workflow', async () => {
      expect((await fail(firstValueFrom(api.updateOrderStatus('tord_rj1003', { status: 'delivered', note: null })))).status).toBe(409);
      expect((await firstValueFrom(api.updateOrderStatus('tord_rj1007', { status: 'out_for_delivery', note: null }))).status).toBe('out_for_delivery');
    });

    it('should not start stitching before every item has approved measurements (409)', async () => {
      const order = await firstValueFrom(api.getOrder('tord_rj1003'));
      expect(order.status).toBe('accepted');
      expect(order.measurement.canStartStitching).toBe(false);
      const err = await fail(firstValueFrom(api.updateOrderStatus('tord_rj1003', { status: 'in_progress', note: null })));
      expect(err.status).toBe(409);
      expect(err.message).toContain('approved the measurements');
    });

    it('should keep acceptance separate from stitching and re-check availability on accept', async () => {
      await firstValueFrom(api.updateAvailability({ isAcceptingOrders: false }));
      const err = await fail(firstValueFrom(api.acceptOrder('tord_rj1002')));
      expect(err.status).toBe(409);
      expect(err.message).toContain('not accepting');
      await firstValueFrom(api.updateAvailability({ isAcceptingOrders: true }));
      const accepted = await firstValueFrom(api.acceptOrder('tord_rj1002'));
      expect(accepted.status).toBe('accepted');
      expect(accepted.measurement.status).toBe('pending');
      expect(accepted.statusHistory.some((h) => h.status === 'in_progress')).toBe(false);
    });

    it('should record an earning when an order is delivered', async () => {
      const before = await firstValueFrom(api.getEarningsSummary());
      const delivered = await firstValueFrom(api.updateOrderStatus('tord_rj1008', { status: 'delivered', note: null }));
      expect(delivered.deliveredAt).toBeTruthy();
      const after = await firstValueFrom(api.getEarningsSummary());
      expect(after.completedOrders).toBe(before.completedOrders + 1);
      expect(after.pendingMinor).toBeGreaterThan(before.pendingMinor);
      const txns = await firstValueFrom(api.listTransactions({ type: 'order_earning' }));
      expect(txns.items.some((t) => t.tailorOrderId === 'tord_rj1008')).toBe(true);
    });

    it('should reject a trial in the past, before stitching is completed, or for an order not being stitched', async () => {
      const past = new Date(Date.now() - 86_400_000).toISOString();
      // tord_rj1004 is being stitched: a trial comes once stitching is completed.
      expect((await fail(firstValueFrom(api.scheduleTrial('tord_rj1004', { scheduledAt: past, location: 'tailor_shop', note: null })))).status).toBe(409);
      await firstValueFrom(api.updateOrderStatus('tord_rj1004', { status: 'stitching_completed', note: null }));
      expect((await fail(firstValueFrom(api.scheduleTrial('tord_rj1004', { scheduledAt: past, location: 'tailor_shop', note: null })))).status).toBe(422);
      expect((await fail(firstValueFrom(api.scheduleTrial('tord_rj1007', { scheduledAt: past, location: 'tailor_shop', note: null })))).status).toBe(409);
    });

    it('should summarise approved measurements on orders whose stitching started', async () => {
      const order = await firstValueFrom(api.getOrder('tord_rj1004'));
      expect(order.measurement.canStartStitching).toBe(true);
      expect(order.items.every((i) => !!i.approvedMeasurementId)).toBe(true);
    });
  });

  describe('measurement management', () => {
    const inDays = (days: number, hour = 11) => {
      const d = new Date();
      d.setDate(d.getDate() + days);
      d.setHours(hour, 0, 0, 0);
      return d.toISOString();
    };

    it("should list only the tailor's active staff", async () => {
      const staff = await firstValueFrom(api.listStaff());
      expect(staff.map((s) => s.id).sort()).toEqual(['staff_ravi', 'staff_suresh']);
    });

    it('should return the workflow with the assignment and visit', async () => {
      const w = await firstValueFrom(api.getMeasurementWorkflow('tord_rj1003'));
      expect(w.orderStatus).toBe('accepted');
      expect(w.stitchingStatus).toBe('not_started');
      expect(w.assignment?.staffId).toBe('staff_ravi');
      expect(w.measurementStatus).toBe('visit_scheduled');
      expect(w.canStartStitching).toBe(false);
    });

    it('should refuse to arrange measurements before acceptance (409) and validate the staff and visit (422)', async () => {
      expect((await fail(firstValueFrom(api.assignMeasurementStaff('tord_rj1001', { staffId: 'staff_ravi', visitAt: null, note: null })))).status).toBe(409);
      await firstValueFrom(api.acceptOrder('tord_rj1002'));
      const bad = await fail(firstValueFrom(api.assignMeasurementStaff('tord_rj1002', { staffId: 'staff_meena', visitAt: null, note: null })));
      expect(bad.status).toBe(422);
      expect(bad.fieldErrors['staffId']).toBeTruthy();
      const night = await fail(firstValueFrom(api.assignMeasurementStaff('tord_rj1002', { staffId: 'staff_ravi', visitAt: inDays(1, 22), note: null })));
      expect(night.fieldErrors['scheduledAt']).toBeTruthy();
      expect((await fail(firstValueFrom(api.scheduleMeasurementVisit('tord_rj1002', { scheduledAt: inDays(1), note: null })))).status).toBe(409);
    });

    it('should assign staff, then schedule and reschedule the visit', async () => {
      await firstValueFrom(api.acceptOrder('tord_rj1002'));
      const assigned = await firstValueFrom(api.assignMeasurementStaff('tord_rj1002', { staffId: 'staff_suresh', visitAt: null, note: null }));
      expect(assigned.measurementStatus).toBe('staff_assigned');
      const scheduled = await firstValueFrom(api.scheduleMeasurementVisit('tord_rj1002', { scheduledAt: inDays(1), note: 'Ring the bell' }));
      expect(scheduled.measurementStatus).toBe('visit_scheduled');
      const moved = await firstValueFrom(api.scheduleMeasurementVisit('tord_rj1002', { scheduledAt: inDays(2), note: null }));
      expect(moved.assignment?.visits.map((v) => v.status)).toEqual(['cancelled', 'scheduled']);
      expect(moved.timestamps.visitScheduledFor).toBe(inDays(2));
    });

    it('should tell the customer when every tailor declined', async () => {
      const order = makeOrder({ items: [{ ...makeOrder().items[0], tailorId: 'tailor_rajesh' }], tailors: [{ ...makeOrder().tailors[0], tailorId: 'tailor_rajesh' }] });
      localOrders.set([order]);
      await firstValueFrom(api.rejectOrder(deviceOrderId(order.id, 'tailor_rajesh'), { reasonCode: 'capacity_full', note: null }));
      expect(recordTailorDecline).toHaveBeenCalledWith(order.id, expect.stringContaining('fully booked'));
    });
  });

  describe('orders placed by customers on this device', () => {
    const customerOrder = () =>
      makeOrder({
        items: [{ ...makeOrder().items[0], tailorId: 'tailor_rajesh' }],
        tailors: [{ ...makeOrder().tailors[0], tailorId: 'tailor_rajesh' }],
      });

    it("should offer them to their tailor as new requests and move the customer's order on accept", async () => {
      const order = customerOrder();
      localOrders.set([order]);
      const id = deviceOrderId(order.id, 'tailor_rajesh');
      const requests = await firstValueFrom(api.listOrders({ status: ['requested'] }));
      const offered = requests.items.find((o) => o.id === id);
      expect(offered).toBeTruthy();
      expect(offered?.orderNumber).toBe(order.orderNumber);
      expect(offered?.items[0].quantity).toBe(2);

      await firstValueFrom(api.acceptOrder(id));
      expect(recordFulfilmentStatus).toHaveBeenCalledWith(order.id, 'processing', null);
    });

    it('should show a customer cancellation to the tailor', async () => {
      const order = customerOrder();
      localOrders.set([{ ...order, status: 'cancelled', statusHistory: [...order.statusHistory, { status: 'cancelled', at: order.updatedAt }] }]);
      const id = deviceOrderId(order.id, 'tailor_rajesh');
      expect((await firstValueFrom(api.getOrder(id))).status).toBe('cancelled');
    });

    it('should not offer unpaid online orders', async () => {
      const order = { ...customerOrder(), status: 'payment_pending' as const };
      localOrders.set([order]);
      expect((await fail(firstValueFrom(api.getOrder(deviceOrderId(order.id, 'tailor_rajesh'))))).status).toBe(404);
    });
  });

  describe('availability and prices', () => {
    it('should save availability where customer delivery scheduling reads it', async () => {
      const saved = await firstValueFrom(api.updateAvailability({ isAcceptingOrders: false, workingHours: { start: '09:00', end: '18:00' } }));
      expect(saved.isAcceptingOrders).toBe(false);
      expect((await firstValueFrom(api.getAvailability())).workingHours).toEqual({ start: '09:00', end: '18:00' });
      const capacity = await firstValueFrom(TestBed.inject(MockDataService).load<TailorCapacity[]>('tailors/tailor-capacity.json', []));
      expect(capacity.find((c) => c.tailorId === 'tailor_rajesh')?.isAcceptingOrders).toBe(false);
    });

    it('should validate availability (422)', async () => {
      const err = await fail(firstValueFrom(api.updateAvailability({ dailyCapacityHours: 30, workingDays: [] })));
      expect(err.status).toBe(422);
      expect(Object.keys(err.fieldErrors).sort()).toEqual(['dailyCapacityHours', 'workingDays']);
    });

    it('should validate and save a price', async () => {
      expect((await fail(firstValueFrom(api.updatePricing('art_shirt', { stitchingPriceMinor: 50, isActive: true })))).status).toBe(422);
      expect((await fail(firstValueFrom(api.updatePricing('art_nope', { stitchingPriceMinor: 50_000, isActive: true })))).status).toBe(404);
      const saved = await firstValueFrom(api.updatePricing('art_shirt', { stitchingPriceMinor: 65_000, isActive: true }));
      expect(saved.stitchingPriceMinor).toBe(65_000);
      const list = await firstValueFrom(api.getPricing());
      expect(list.find((p) => p.articleId === 'art_shirt')?.stitchingPriceMinor).toBe(65_000);
      expect(list.every((p) => p.tailorId === 'tailor_rajesh')).toBe(true);
    });
  });

  describe('earnings and notifications', () => {
    it('should compute the summary from the transactions', async () => {
      const s = await firstValueFrom(api.getEarningsSummary());
      expect(s.pendingMinor).toBe(179_820);
      expect(s.lifetimeNetMinor).toBe(179_820 + 143_820 + 404_910);
      expect(s.paidOutMinor).toBe(548_730);
      expect(s.lastPayout?.amountMinor).toBe(548_730);
    });

    it('should mark notifications read', async () => {
      const page = await firstValueFrom(api.listNotifications({}));
      const unread = page.items.filter((n) => !n.readAt);
      expect(unread.length).toBeGreaterThan(0);
      const result = await firstValueFrom(api.markNotificationsRead([unread[0].id]));
      expect(result.updated).toBe(1);
      const again = await firstValueFrom(api.listNotifications({}));
      expect(again.items.find((n) => n.id === unread[0].id)?.readAt).toBeTruthy();
    });
  });
});
