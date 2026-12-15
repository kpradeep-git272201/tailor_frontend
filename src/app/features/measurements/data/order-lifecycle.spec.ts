import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { API_CONFIG } from '../../../core/api/api.config';
import { ApiError } from '../../../core/api/api.models';
import { MockAuthApi } from '../../../core/auth/data/mock-auth.api';
import { OrderService } from '../../orders/services/order.service';
import { Order } from '../../orders/models/order.models';
import { makeOrder } from '../../../testing/mock-checkout';
import { TEST_API_CONFIG, fixtureHttp, setTestSession } from '../../../testing/mock-api-fixtures';
import { MockTailorApi, deviceOrderId } from '../../tailor/data/mock-tailor.api';
import { toLocalDateString } from '../../../shared/utils/date.utils';
import { MockMeasurementApi } from './mock-measurement.api';
import { customerOrderStage } from '../utils/measurement-workflow.utils';
import { greeting, initials, staffDashboard } from '../utils/staff-dashboard.utils';
import { visitClash } from '../utils/staff-management.utils';

const CUSTOMER = 'usr_1';
const RAVI = 'usr_staff_77777';
const SURESH = 'usr_staff_66666';
const SHIRT = { chest: 40, waist: 36, shoulder: 18, sleeve: 25, length: 30, neck: 15.5, cuff: 9 };

/**
 * The customer–tailor–staff lifecycle end to end on the mock APIs: reschedule requests,
 * staff reassignment, the approval gate for stitching, the trial / alteration loop and
 * delivery, plus the staff dashboard and the production lock on test login.
 */
describe('Order & measurement lifecycle', () => {
  let api: MockMeasurementApi;
  let tailor: MockTailorApi;
  let order: Order;
  let tailorOrderId: string;
  let recordFulfilmentStatus: ReturnType<typeof vi.fn>;

  const inDays = (days: number, hour = 11) => {
    const d = new Date();
    d.setDate(d.getDate() + days);
    d.setHours(hour, 0, 0, 0);
    return d;
  };
  /** A shop working day (not Sunday) `days` or more ahead, at 11:00. */
  const workday = (days: number) => {
    const d = inDays(days);
    if (d.getDay() === 0) d.setDate(d.getDate() + 1);
    return d.toISOString();
  };
  const fail = (p: Promise<unknown>) =>
    p.then(
      () => {
        throw new Error('expected an error');
      },
      (e: ApiError) => e
    );
  const asTailor = () => setTestSession();
  const asCustomer = () => setTestSession({ userId: CUSTOMER, roles: ['customer'], activeRole: 'customer' });
  const asStaff = (userId = RAVI) => setTestSession({ userId, roles: ['staff'], activeRole: 'staff' });

  beforeEach(() => {
    localStorage.clear();
    const due = toLocalDateString(new Date(Date.now() + 20 * 86_400_000));
    const base = makeOrder();
    order = makeOrder({
      userId: CUSTOMER,
      items: [{ ...base.items[0], tailorId: 'tailor_rajesh', quantity: 1 }],
      tailors: [{ ...base.tailors[0], tailorId: 'tailor_rajesh', deliveryDate: due }],
      estimatedDeliveryDate: due,
    });
    recordFulfilmentStatus = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        { provide: HttpClient, useValue: fixtureHttp },
        { provide: API_CONFIG, useValue: TEST_API_CONFIG },
        { provide: OrderService, useValue: { orders: signal<Order[]>([order]), recordFulfilmentStatus, recordTailorDecline: vi.fn() } },
      ],
    });
    api = TestBed.inject(MockMeasurementApi);
    tailor = TestBed.inject(MockTailorApi);
    tailorOrderId = deviceOrderId(order.id, 'tailor_rajesh');
  });

  afterEach(() => localStorage.clear());

  async function acceptAndAssign(staffId = 'staff_ravi'): Promise<string> {
    asTailor();
    await firstValueFrom(tailor.acceptOrder(tailorOrderId));
    const w = await firstValueFrom(tailor.assignMeasurementStaff(tailorOrderId, { staffId, visitAt: inDays(1).toISOString(), note: null }));
    return w.assignment!.id;
  }

  async function measureAndApprove(assignmentId: string, staffUser = RAVI): Promise<void> {
    const itemId = order.items[0].cartItemId;
    asStaff(staffUser);
    await firstValueFrom(api.startVisit(assignmentId));
    const submitted = await firstValueFrom(api.submitMeasurements(assignmentId, itemId, { unit: 'in', values: SHIRT, choices: {}, notes: '' }));
    asTailor();
    await firstValueFrom(tailor.approveMeasurement(tailorOrderId, submitted.items[0].latest!.id));
  }

  it('should label the customer order stage: Tailor Accepted → Measurement Pending → Under Review → Approved', async () => {
    asTailor();
    await firstValueFrom(tailor.acceptOrder(tailorOrderId));
    asCustomer();
    expect(customerOrderStage(await firstValueFrom(api.getOrderWorkflow(tailorOrderId)))?.label).toBe('Tailor Accepted');

    asTailor();
    const w = await firstValueFrom(tailor.assignMeasurementStaff(tailorOrderId, { staffId: 'staff_ravi', visitAt: inDays(1).toISOString(), note: null }));
    asCustomer();
    expect(customerOrderStage(await firstValueFrom(api.getOrderWorkflow(tailorOrderId)))?.label).toBe('Measurement Pending');

    const itemId = order.items[0].cartItemId;
    asStaff();
    await firstValueFrom(api.startVisit(w.assignment!.id));
    const sub = await firstValueFrom(api.submitMeasurements(w.assignment!.id, itemId, { unit: 'in', values: SHIRT, choices: {}, notes: '' }));
    asCustomer();
    const submitted = await firstValueFrom(api.getOrderWorkflow(tailorOrderId));
    expect(customerOrderStage(submitted)?.label).toBe('Measurement Under Review');
    // Never auto-approved: stitching stays locked until the tailor approves.
    expect(submitted.canStartStitching).toBe(false);

    asTailor();
    await firstValueFrom(tailor.approveMeasurement(tailorOrderId, sub.items[0].latest!.id));
    asCustomer();
    expect(customerOrderStage(await firstValueFrom(api.getOrderWorkflow(tailorOrderId)))?.label).toBe('Measurement Approved');
  });

  it('should handle a customer reschedule: validation, tailor acceptance, reassignment to another staff member', async () => {
    const first = await acceptAndAssign();
    asCustomer();
    expect((await fail(firstValueFrom(api.requestReschedule(tailorOrderId, { reasonCode: 'other', reason: '', preferredVisitAt: null })))).status).toBe(422);
    expect(
      (await fail(firstValueFrom(api.requestReschedule(tailorOrderId, { reasonCode: 'staff_no_show', reason: '', preferredVisitAt: inDays(-1).toISOString() })))).status
    ).toBe(422);
    const rq = await firstValueFrom(
      api.requestReschedule(tailorOrderId, { reasonCode: 'staff_no_show', reason: 'Nobody came at 11', preferredVisitAt: inDays(3).toISOString() })
    );
    expect(rq.items[0].status).toBe('reschedule_requested');
    expect(customerOrderStage(rq)?.label).toBe('Reschedule Requested');
    expect((await fail(firstValueFrom(api.requestReschedule(tailorOrderId, { reasonCode: 'other', reason: 'Again please', preferredVisitAt: null })))).status).toBe(409);

    // Ravi cannot submit while the reschedule waits for the tailor.
    asStaff();
    expect((await fail(firstValueFrom(api.submitMeasurements(first, order.items[0].cartItemId, { unit: 'in', values: SHIRT, choices: {}, notes: '' })))).status).toBe(409);

    asTailor();
    const wf = await firstValueFrom(tailor.getMeasurementWorkflow(tailorOrderId));
    const request = wf.remeasurements.find((r) => r.kind === 'reschedule')!;
    expect(request.reasonCode).toBe('staff_no_show');
    expect(request.preferredVisitAt).toBeTruthy();
    expect(wf.assignment?.visits.at(-1)?.status).toBe('cancelled');
    await firstValueFrom(tailor.acceptRemeasurement(tailorOrderId, request.id));

    // Reassign to Suresh with the customer's preferred time.
    const re = await firstValueFrom(tailor.assignMeasurementStaff(tailorOrderId, { staffId: 'staff_suresh', visitAt: inDays(3).toISOString(), note: null }));
    expect(re.assignment?.staffId).toBe('staff_suresh');
    expect(re.remeasurements.find((r) => r.id === request.id)).toBeUndefined(); // completed requests leave the open list

    // Staff see only their own jobs.
    asStaff(RAVI);
    expect((await firstValueFrom(api.listStaffAssignments())).filter((j) => j.assignment.status !== 'cancelled').map((j) => j.assignment.id)).not.toContain(re.assignment!.id);
    asStaff(SURESH);
    expect((await firstValueFrom(api.listStaffAssignments())).map((j) => j.assignment.id)).toContain(re.assignment!.id);

    await measureAndApprove(re.assignment!.id, SURESH);
    asCustomer();
    expect((await firstValueFrom(api.getOrderWorkflow(tailorOrderId))).measurementStatus).toBe('approved');
  });

  it('should run stitching → trial → alteration → ready → out for delivery → delivered, only after approval', async () => {
    const id = await acceptAndAssign();
    asTailor();
    expect((await fail(firstValueFrom(tailor.updateOrderStatus(tailorOrderId, { status: 'in_progress', note: null })))).status).toBe(409);
    await measureAndApprove(id);

    asTailor();
    await firstValueFrom(tailor.updateOrderStatus(tailorOrderId, { status: 'in_progress', note: null }));
    // A trial only once stitching is completed.
    expect((await fail(firstValueFrom(tailor.scheduleTrial(tailorOrderId, { scheduledAt: workday(2), location: 'tailor_shop', note: null })))).status).toBe(409);
    await firstValueFrom(tailor.updateOrderStatus(tailorOrderId, { status: 'stitching_completed', note: null }));
    const trial = await firstValueFrom(tailor.scheduleTrial(tailorOrderId, { scheduledAt: workday(2), location: 'tailor_shop', note: null }));
    expect(trial.status).toBe('trial_scheduled');

    expect(
      (await fail(firstValueFrom(tailor.updateOrderStatus(tailorOrderId, { status: 'alteration_required', note: null, alteration: { details: 'x', readyBy: '' } })))).status
    ).toBe(422);
    const readyBy = toLocalDateString(inDays(4));
    const alt = await firstValueFrom(
      tailor.updateOrderStatus(tailorOrderId, { status: 'alteration_required', note: null, alteration: { details: 'Take in the waist by 1 inch', readyBy } })
    );
    expect(alt.status).toBe('alteration_required');
    expect(alt.alteration?.details).toBe('Take in the waist by 1 inch');
    expect(alt.alteration?.readyBy).toBe(readyBy);

    for (const status of ['ready', 'out_for_delivery', 'delivered'] as const) {
      expect((await firstValueFrom(tailor.updateOrderStatus(tailorOrderId, { status, note: null }))).status).toBe(status);
    }
    const customerStatuses = recordFulfilmentStatus.mock.calls.map((c) => c[1]);
    expect(customerStatuses).toEqual(expect.arrayContaining(['stitching', 'stitched', 'trial', 'alteration', 'ready', 'out_for_delivery', 'delivered']));
  });

  it('should filter the tailor Accepted tab by measurement stage', async () => {
    const id = await acceptAndAssign();
    asTailor();
    const count = async (measurement: 'pending' | 'submitted' | 'approved') =>
      (await firstValueFrom(tailor.listOrders({ status: ['accepted'], measurement, page: 1, pageSize: 50 }))).items.filter((o) => o.id === tailorOrderId).length;
    expect(await count('pending')).toBe(1);
    asStaff();
    await firstValueFrom(api.startVisit(id));
    const sub = await firstValueFrom(api.submitMeasurements(id, order.items[0].cartItemId, { unit: 'in', values: SHIRT, choices: {}, notes: '' }));
    asTailor();
    expect([await count('pending'), await count('submitted')]).toEqual([0, 1]);
    await firstValueFrom(tailor.approveMeasurement(tailorOrderId, sub.items[0].latest!.id));
    expect([await count('submitted'), await count('approved')]).toEqual([0, 1]);
  });

  it('should show staff availability and warn about a clashing visit', async () => {
    await acceptAndAssign();
    asTailor();
    const staff = await firstValueFrom(tailor.listStaff());
    const ravi = staff.find((s) => s.id === 'staff_ravi')!;
    expect(ravi.availability?.openJobs).toBeGreaterThanOrEqual(1);
    expect(ravi.availability?.upcomingVisits.length).toBeGreaterThanOrEqual(1);
    const at = new Date(Date.parse(ravi.availability!.upcomingVisits[0]) + 30 * 60_000).toISOString();
    expect(visitClash(ravi.availability, at)).toBeTruthy();
    expect(visitClash(ravi.availability, inDays(9).toISOString())).toBeNull();
  });

  it('should build the staff dashboard summary from the staff member’s own jobs', async () => {
    const id = await acceptAndAssign();
    asStaff();
    const jobs = await firstValueFrom(api.listStaffAssignments());
    const tomorrow = inDays(1, 8);
    const view = staffDashboard(jobs, tomorrow);
    expect(view.summary.totalAssigned).toBe(jobs.filter((j) => j.assignment.status !== 'cancelled').length);
    expect(view.today.map((c) => c.job.assignment.id)).toContain(id);
    expect(view.summary.todaysVisits).toBeGreaterThanOrEqual(1);
    expect(view.summary.pendingMeasurements).toBeGreaterThanOrEqual(1);
    expect(initials('Ravi Kumar')).toBe('RK');
    expect(greeting(new Date(2026, 0, 1, 9))).toBe('Good morning');
  });

  it('should refuse test login when testLogin is off (production)', async () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: HttpClient, useValue: fixtureHttp },
        { provide: API_CONFIG, useValue: { ...TEST_API_CONFIG, testLogin: false } },
      ],
    });
    const auth = TestBed.inject(MockAuthApi);
    expect((await fail(firstValueFrom(auth.requestOtp({ countryCode: '+91', mobileNumber: '9999999999' })))).status).toBe(403);
    expect((await fail(firstValueFrom(auth.verifyOtp({ countryCode: '+91', mobileNumber: '9999999999', otp: '123456' })))).status).toBe(403);
  });
});
