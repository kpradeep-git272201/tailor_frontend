import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { API_CONFIG } from '../../../core/api/api.config';
import { ApiError } from '../../../core/api/api.models';
import { OrderService } from '../../orders/services/order.service';
import { Order } from '../../orders/models/order.models';
import { makeOrder } from '../../../testing/mock-checkout';
import { TEST_API_CONFIG, fixtureHttp, setTestSession } from '../../../testing/mock-api-fixtures';
import { MockTailorApi, deviceOrderId } from '../../tailor/data/mock-tailor.api';
import { toLocalDateString } from '../../../shared/utils/date.utils';
import { MockMeasurementApi } from './mock-measurement.api';
import { workflowSteps } from '../utils/measurement-workflow.utils';

const CUSTOMER = 'usr_1';
const STAFF_USER = 'usr_staff_77777';
const SHIRT = { chest: 40, waist: 36, shoulder: 18, sleeve: 25, length: 30, neck: 15.5, cuff: 9 };

describe('MockMeasurementApi (order measurement workflow)', () => {
  let api: MockMeasurementApi;
  let tailor: MockTailorApi;
  let localOrders: ReturnType<typeof signal<Order[]>>;
  let order: Order;
  let tailorOrderId: string;

  const inDays = (days: number, hour = 11) => {
    const d = new Date();
    d.setDate(d.getDate() + days);
    d.setHours(hour, 0, 0, 0);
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
  const asStaff = (userId = STAFF_USER) => setTestSession({ userId, roles: ['staff'], activeRole: 'staff' });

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
    localOrders = signal<Order[]>([order]);
    TestBed.configureTestingModule({
      providers: [
        { provide: HttpClient, useValue: fixtureHttp },
        { provide: API_CONFIG, useValue: TEST_API_CONFIG },
        { provide: OrderService, useValue: { orders: localOrders, recordFulfilmentStatus: vi.fn(), recordTailorDecline: vi.fn() } },
      ],
    });
    api = TestBed.inject(MockMeasurementApi);
    tailor = TestBed.inject(MockTailorApi);
    tailorOrderId = deviceOrderId(order.id, 'tailor_rajesh');
  });

  afterEach(() => localStorage.clear());

  /** Tailor accepts, assigns Ravi with a visit tomorrow. */
  async function acceptAndAssign(): Promise<string> {
    asTailor();
    await firstValueFrom(tailor.acceptOrder(tailorOrderId));
    const w = await firstValueFrom(tailor.assignMeasurementStaff(tailorOrderId, { staffId: 'staff_ravi', visitAt: inDays(1), note: null }));
    return w.assignment!.id;
  }

  it('should show the customer an order awaiting acceptance, then measurement pending', async () => {
    asCustomer();
    const [before] = await firstValueFrom(api.listOrderWorkflows());
    expect(before.orderStatus).toBe('requested');
    expect(before.stitchingStatus).toBe('not_started');
    await acceptAndAssign();
    asCustomer();
    const after = await firstValueFrom(api.getOrderWorkflow(tailorOrderId));
    expect(after.orderStatus).toBe('accepted');
    expect(after.measurementStatus).toBe('visit_scheduled');
    expect(after.assignment?.staffName).toBe('Ravi Kumar');
    expect(after.timestamps.acceptedAt).toBeTruthy();
    expect(after.timestamps.expectedDelivery).toBeTruthy();
  });

  it('should show the customer Staff Assigned as done once assigned, without a Visit Scheduled step', async () => {
    asTailor();
    await firstValueFrom(tailor.acceptOrder(tailorOrderId));
    await firstValueFrom(tailor.assignMeasurementStaff(tailorOrderId, { staffId: 'staff_ravi', visitAt: null, note: null }));
    asCustomer();
    const w = await firstValueFrom(api.getOrderWorkflow(tailorOrderId));
    const steps = workflowSteps(w, 'customer');
    expect(steps.map((s) => s.id)).not.toContain('visit');
    expect(steps.find((s) => s.id === 'assigned')?.state).toBe('done');
    expect(steps.find((s) => s.id === 'submitted')?.state).toBe('current');
    expect(workflowSteps(w).map((s) => s.id)).toContain('visit'); // the tailor still sees it
  });

  it('should let only the assigned staff member see the assignment, with no prices', async () => {
    const id = await acceptAndAssign();
    asStaff();
    const list = await firstValueFrom(api.listStaffAssignments());
    const mine = list.find((a) => a.assignment.id === id)!;
    expect(mine.customer.name).toBeTruthy();
    expect(JSON.stringify(mine)).not.toContain('stitchingUnitPriceMinor');
    asStaff('usr_staff_66666');
    expect(await fail(firstValueFrom(api.getStaffAssignment(id)))).toMatchObject({ status: 404 });
    asCustomer();
    expect((await fail(firstValueFrom(api.listStaffAssignments()))).status).toBe(403);
  });

  it('should run draft → submit → correction → new version → approval, keeping every version', async () => {
    const id = await acceptAndAssign();
    const itemId = order.items[0].cartItemId;
    asStaff();
    await firstValueFrom(api.startVisit(id));
    const draft = await firstValueFrom(api.saveDraft(id, itemId, { unit: 'in', values: { chest: 40 }, choices: {}, notes: '' }));
    expect(draft.items[0].draft?.status).toBe('draft');
    expect((await fail(firstValueFrom(api.submitMeasurements(id, itemId, { unit: 'in', values: { chest: 40 }, choices: {}, notes: '' })))).status).toBe(422);
    const v1 = await firstValueFrom(api.submitMeasurements(id, itemId, { unit: 'in', values: SHIRT, choices: { fit: 'Regular' }, notes: '' }));
    expect(v1.items[0].latest?.version).toBe(1);
    expect(v1.items[0].latest?.status).toBe('approval_pending');
    expect(v1.assignment.status).toBe('completed');

    asCustomer();
    const pending = await firstValueFrom(api.getOrderWorkflow(tailorOrderId));
    expect(pending.measurementStatus).toBe('approval_pending');
    expect(pending.items[0].draft).toBeNull();
    const recordV1 = pending.items[0].latest!.id;
    expect((await fail(firstValueFrom(api.requestCorrection(recordV1, { reason: 'no', requestedValues: null })))).status).toBe(422);
    const fix = await firstValueFrom(api.requestCorrection(recordV1, { reason: 'Sleeve is too short', requestedValues: { sleeve: 26 } }));
    expect(fix.measurementStatus).toBe('correction_requested');

    asTailor();
    // The re-measurement request goes to the tailor, who must accept it first.
    const requested = await firstValueFrom(tailor.getMeasurementWorkflow(tailorOrderId));
    expect(requested.items[0].status).toBe('correction_requested');
    expect(requested.remeasurements.map((r) => [r.status, r.reason])).toEqual([['requested', 'Sleeve is too short']]);
    expect((await fail(firstValueFrom(tailor.scheduleMeasurementVisit(tailorOrderId, { scheduledAt: inDays(2), note: null })))).status).toBe(409);
    asStaff();
    expect((await fail(firstValueFrom(api.submitMeasurements(id, itemId, { unit: 'in', values: SHIRT, choices: {}, notes: '' })))).status).toBe(409);
    asTailor();
    const accepted = await firstValueFrom(tailor.acceptRemeasurement(tailorOrderId, requested.remeasurements[0].id));
    expect(accepted.items[0].status).toBe('remeasurement_accepted');
    await firstValueFrom(tailor.scheduleMeasurementVisit(tailorOrderId, { scheduledAt: inDays(2), note: null }));
    const wf = await firstValueFrom(tailor.getMeasurementWorkflow(tailorOrderId));
    expect(wf.items[0].status).toBe('remeasurement_scheduled');
    expect(wf.assignment?.visits.at(-1)?.purpose).toBe('correction');
    expect((await fail(firstValueFrom(tailor.updateOrderStatus(tailorOrderId, { status: 'in_progress', note: null })))).status).toBe(409);

    asStaff();
    const v2 = await firstValueFrom(api.submitMeasurements(id, itemId, { unit: 'in', values: { ...SHIRT, sleeve: 26 }, choices: { fit: 'Regular' }, notes: '' }));
    expect(v2.items[0].versions.map((v) => [v.version, v.status])).toEqual([
      [1, 'correction_requested'],
      [2, 'approval_pending'],
    ]);
    expect(v2.items[0].versions[0].values['sleeve']).toBe(25);

    asCustomer();
    expect((await fail(firstValueFrom(api.approveRecord(recordV1)))).status).toBe(409);
    const approved = await firstValueFrom(api.approveRecord(v2.items[0].latest!.id));
    expect(approved.measurementStatus).toBe('approved');
    expect(approved.canStartStitching).toBe(true);
    expect(approved.timestamps.measurementApprovedAt).toBeTruthy();

    asTailor();
    const started = await firstValueFrom(tailor.updateOrderStatus(tailorOrderId, { status: 'in_progress', note: null }));
    expect(started.status).toBe('in_progress');
  });

  it('should reuse only compatible saved measurements, as an approved copy', async () => {
    const now = new Date().toISOString();
    localStorage.setItem(
      'tailor_app_measurements',
      JSON.stringify([
        { id: 'm_ok', userId: CUSTOMER, articleId: 'art_shirt', name: 'Me', unit: 'in', values: SHIRT, notes: '', createdAt: now, updatedAt: now },
        { id: 'm_old', userId: CUSTOMER, articleId: 'art_shirt', name: 'Old', unit: 'in', values: { chest: 40 }, notes: '', createdAt: now, updatedAt: now },
      ])
    );
    const itemId = order.items[0].cartItemId;
    asCustomer();
    const bad = await fail(firstValueFrom(api.chooseMethod(tailorOrderId, itemId, { method: 'saved', savedProfileId: 'm_old' })));
    expect(bad.status).toBe(422);
    const w = await firstValueFrom(api.chooseMethod(tailorOrderId, itemId, { method: 'saved', savedProfileId: 'm_ok' }));
    expect(w.items[0].latest?.source).toBe('saved_profile');
    expect(w.items[0].latest?.status).toBe('approved');
    expect(w.items[0].latest?.savedProfileId).toBe('m_ok');
    expect(JSON.parse(localStorage.getItem('tailor_app_measurements')!)[0].values).toEqual(SHIRT);
    expect((await fail(firstValueFrom(api.chooseMethod(tailorOrderId, itemId, { method: 'visit', savedProfileId: null })))).status).toBe(409);

    asTailor();
    const accepted = await firstValueFrom(tailor.acceptOrder(tailorOrderId));
    expect(accepted.measurement.canStartStitching).toBe(true);
  });
});
