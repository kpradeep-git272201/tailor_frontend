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
import { MockStaffManagementApi } from './mock-staff-management.api';
import { MockPartnerApi } from './mock-partner.api';
import { MockMeasurementNotificationApi } from './mock-measurement-notification.api';
import { MockMeasurementStore } from './mock-measurement.store';
import { customerMeasurementStatus, stitchingEligibility } from '../utils/measurement-workflow.utils';

const CUSTOMER = 'usr_1';
const RAVI = 'usr_staff_77777';
const KAVITA = 'usr_staff_33333';
const NEHA = 'usr_staff_11111';
const MEASURERIGHT_ADMIN = 'usr_partner_44444';
const FITPRO_ADMIN = 'usr_partner_45454';
const SHIRT = { chest: 40, waist: 36, shoulder: 18, sleeve: 25, length: 30, neck: 15.5, cuff: 9 };
const PANT = { waist: 34, hip: 38, thigh: 22, knee: 17, inseam: 30, length: 40 };

describe('Measurement management (staff, partners, self measurement, authorization)', () => {
  let api: MockMeasurementApi;
  let tailor: MockTailorApi;
  let staffMgmt: MockStaffManagementApi;
  let partner: MockPartnerApi;
  let notifications: MockMeasurementNotificationApi;
  let store: MockMeasurementStore;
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
  const asStaff = (userId = RAVI) => setTestSession({ userId, roles: ['staff'], activeRole: 'staff' });
  const asPartner = (userId = MEASURERIGHT_ADMIN) => setTestSession({ userId, roles: ['partner'], activeRole: 'partner' });

  /** Shirt only by default; `withPant` adds a second article (two items in one tailor order). */
  function setup(withPant = false): void {
    localStorage.clear();
    const due = toLocalDateString(new Date(Date.now() + 20 * 86_400_000));
    const base = makeOrder();
    const shirt = { ...base.items[0], tailorId: 'tailor_rajesh', quantity: 1 };
    const pant = { ...shirt, cartItemId: 'c2', articleId: 'art_pant', articleName: 'Pant' };
    order = makeOrder({
      userId: CUSTOMER,
      items: withPant ? [shirt, pant] : [shirt],
      tailors: [{ ...base.tailors[0], tailorId: 'tailor_rajesh', deliveryDate: due, cartItemIds: withPant ? ['c1', 'c2'] : ['c1'] }],
      estimatedDeliveryDate: due,
    });
    TestBed.configureTestingModule({
      providers: [
        { provide: HttpClient, useValue: fixtureHttp },
        { provide: API_CONFIG, useValue: TEST_API_CONFIG },
        { provide: OrderService, useValue: { orders: signal<Order[]>([order]), recordFulfilmentStatus: vi.fn(), recordTailorDecline: vi.fn() } },
      ],
    });
    api = TestBed.inject(MockMeasurementApi);
    tailor = TestBed.inject(MockTailorApi);
    staffMgmt = TestBed.inject(MockStaffManagementApi);
    partner = TestBed.inject(MockPartnerApi);
    notifications = TestBed.inject(MockMeasurementNotificationApi);
    store = TestBed.inject(MockMeasurementStore);
    tailorOrderId = deviceOrderId(order.id, 'tailor_rajesh');
  }

  afterEach(() => localStorage.clear());

  describe('Staff Management', () => {
    beforeEach(() => setup());

    it('should list only the signed-in tailor’s own staff', async () => {
      asTailor();
      const list = await firstValueFrom(staffMgmt.list('tailor'));
      expect(list.map((s) => s.id).sort()).toEqual(['staff_ravi', 'staff_suresh']);
      expect(list.every((s) => s.employerType === 'tailor' && s.employerId === 'tailor_rajesh')).toBe(true);
      // Another tailor's and partner companies' staff are not reachable.
      expect((await fail(firstValueFrom(staffMgmt.get('tailor', 'staff_meena')))).status).toBe(404);
      expect((await fail(firstValueFrom(staffMgmt.get('tailor', 'staff_kavita')))).status).toBe(404);
    });

    it('should list only the partner company’s own staff', async () => {
      asPartner();
      expect((await firstValueFrom(staffMgmt.list('partner'))).map((s) => s.id).sort()).toEqual(['staff_imran', 'staff_kavita']);
      asPartner(FITPRO_ADMIN);
      expect((await firstValueFrom(staffMgmt.list('partner'))).map((s) => s.id)).toEqual(['staff_neha']);
      expect((await fail(firstValueFrom(staffMgmt.get('partner', 'staff_kavita')))).status).toBe(404);
    });

    it('should add staff, reject a duplicate mobile and keep the mobile fixed', async () => {
      asTailor();
      const created = await firstValueFrom(staffMgmt.create('tailor', { name: 'Anil Verma', mobileNumber: '9876500011', email: null, isActive: true }));
      expect(created).toMatchObject({ role: 'staff', employerType: 'tailor', employerId: 'tailor_rajesh', phoneNumber: '+919876500011', isActive: true });
      const dup = await fail(firstValueFrom(staffMgmt.create('tailor', { name: 'Someone', mobileNumber: '9876500011', email: null, isActive: true })));
      expect(dup.status).toBe(422);
      // A partner's staff phone can't be invited by a tailor either (one employer per phone).
      expect((await fail(firstValueFrom(staffMgmt.create('tailor', { name: 'K', mobileNumber: '9333333333', email: null, isActive: true })))).status).toBe(422);
      const renamed = await firstValueFrom(staffMgmt.update('tailor', created.id, { name: 'Anil V.', mobileNumber: '9876500011', email: 'anil@example.com', isActive: true }));
      expect(renamed.name).toBe('Anil V.');
      expect((await fail(firstValueFrom(staffMgmt.update('tailor', created.id, { name: 'Anil', mobileNumber: '9876500099', email: null, isActive: true })))).status).toBe(422);
      expect((await firstValueFrom(staffMgmt.list('tailor'))).map((s) => s.id)).toContain(created.id);
    });

    it('should not deactivate staff with open jobs, and show their jobs', async () => {
      asTailor();
      await firstValueFrom(tailor.acceptOrder(tailorOrderId));
      await firstValueFrom(tailor.assignMeasurementStaff(tailorOrderId, { staffId: 'staff_ravi', visitAt: inDays(1), note: null }));
      const detail = await firstValueFrom(staffMgmt.get('tailor', 'staff_ravi'));
      expect(detail.staff.openJobs).toBeGreaterThan(0);
      expect(detail.jobs.some((j) => j.tailorOrderId === tailorOrderId)).toBe(true);
      expect((await fail(firstValueFrom(staffMgmt.setActive('tailor', 'staff_ravi', false)))).status).toBe(409);
      const suresh = await firstValueFrom(staffMgmt.setActive('tailor', 'staff_suresh', false));
      expect(suresh.isActive).toBe(false);
      // An inactive staff member can't be given a job.
      expect((await fail(firstValueFrom(tailor.assignMeasurementStaff(tailorOrderId, { staffId: 'staff_suresh', visitAt: null, note: null })))).status).toBe(422);
    });

    it('should refuse staff management to customers, staff and the wrong scope', async () => {
      asCustomer();
      expect((await fail(firstValueFrom(staffMgmt.list('tailor')))).status).toBe(403);
      asStaff();
      expect((await fail(firstValueFrom(staffMgmt.list('tailor')))).status).toBe(403);
      asTailor();
      expect((await fail(firstValueFrom(staffMgmt.list('partner')))).status).toBe(403);
      asPartner();
      expect((await fail(firstValueFrom(staffMgmt.list('tailor')))).status).toBe(403);
    });
  });

  describe('Partner company workflow', () => {
    beforeEach(() => setup());

    async function requestMeasureRight(): Promise<string> {
      asTailor();
      await firstValueFrom(tailor.acceptOrder(tailorOrderId));
      const partners = await firstValueFrom(tailor.listPartners());
      expect(partners.map((p) => p.id)).toContain('partner_measureright');
      const w = await firstValueFrom(tailor.requestPartnerMeasurement(tailorOrderId, { partnerCompanyId: 'partner_measureright', note: 'Evening visit please', preferredVisitAt: null }));
      expect(w.partnerRequest?.status).toBe('requested');
      return w.partnerRequest!.id;
    }

    it('should run request → accept → assign → partner staff submits → customer approves', async () => {
      const requestId = await requestMeasureRight();
      // While waiting, the tailor can't request again or assign their own staff.
      expect((await fail(firstValueFrom(tailor.requestPartnerMeasurement(tailorOrderId, { partnerCompanyId: 'partner_fitpro', note: null, preferredVisitAt: null })))).status).toBe(409);
      expect((await fail(firstValueFrom(tailor.assignMeasurementStaff(tailorOrderId, { staffId: 'staff_ravi', visitAt: null, note: null })))).status).toBe(409);

      // Another company sees nothing of it.
      asPartner(FITPRO_ADMIN);
      expect(await firstValueFrom(partner.listJobs())).toEqual([]);
      expect((await fail(firstValueFrom(partner.accept(requestId)))).status).toBe(404);

      asPartner();
      const [incoming] = await firstValueFrom(partner.listJobs());
      expect(incoming.request).toMatchObject({ id: requestId, status: 'requested', tailorName: expect.any(String) });
      expect(JSON.stringify(incoming)).not.toContain('stitchingUnitPrice');
      expect((await fail(firstValueFrom(partner.assignStaff(requestId, { staffId: 'staff_kavita', visitAt: null, note: null })))).status).toBe(409);
      await firstValueFrom(partner.accept(requestId));
      // Only the company's own active staff can be assigned.
      expect((await fail(firstValueFrom(partner.assignStaff(requestId, { staffId: 'staff_neha', visitAt: null, note: null })))).status).toBe(422);
      expect((await fail(firstValueFrom(partner.assignStaff(requestId, { staffId: 'staff_ravi', visitAt: null, note: null })))).status).toBe(422);
      const job = await firstValueFrom(partner.assignStaff(requestId, { staffId: 'staff_kavita', visitAt: inDays(1), note: null }));
      expect(job.assignment).toMatchObject({ method: 'partner', staffId: 'staff_kavita', partnerCompanyId: 'partner_measureright', employerType: 'partner' });
      const assignmentId = job.assignment!.id;

      // The tailor stays the order's owner and sees who collects; they don't schedule partner visits.
      asTailor();
      const tw = await firstValueFrom(tailor.getMeasurementWorkflow(tailorOrderId));
      expect(tw.assignment?.partnerName).toBe('MeasureRight Services');
      expect((await fail(firstValueFrom(tailor.scheduleMeasurementVisit(tailorOrderId, { scheduledAt: inDays(2), note: null })))).status).toBe(409);

      // Staff of another company can't open the job; the tailor's own staff can't either.
      asStaff(NEHA);
      expect((await fail(firstValueFrom(api.getStaffAssignment(assignmentId)))).status).toBe(404);
      asStaff(RAVI);
      expect((await fail(firstValueFrom(api.getStaffAssignment(assignmentId)))).status).toBe(404);

      asStaff(KAVITA);
      const mine = await firstValueFrom(api.listStaffAssignments());
      expect(mine.map((a) => a.assignment.id)).toContain(assignmentId);
      await firstValueFrom(api.startVisit(assignmentId));
      const submitted = await firstValueFrom(api.submitMeasurements(assignmentId, order.items[0].cartItemId, { unit: 'in', values: SHIRT, choices: { fit: 'Regular' }, notes: '' }));
      expect(submitted.items[0].latest?.status).toBe('approval_pending');

      asCustomer();
      const cw = await firstValueFrom(api.getOrderWorkflow(tailorOrderId));
      const latest = cw.items[0].latest!;
      expect(latest.method).toBe('partner');
      expect(latest.collectedBy).toMatchObject({ name: 'Kavita Singh', partnerName: 'MeasureRight Services', employerType: 'partner' });
      expect(customerMeasurementStatus(cw.measurementStatus).label).toBe('Measurement Under Review');
      asTailor();
      await firstValueFrom(tailor.approveMeasurement(tailorOrderId, latest.id));
      asCustomer();
      const approved = await firstValueFrom(api.getOrderWorkflow(tailorOrderId));
      expect(customerMeasurementStatus(approved.measurementStatus).label).toBe('Measurement Approved');

      asPartner();
      const [done] = await firstValueFrom(partner.listJobs());
      expect(done.request.status).toBe('completed');
      expect(done.submittedItems).toBe(1);
    });

    it('should let the company decline with a reason, and free the tailor to choose again', async () => {
      const requestId = await requestMeasureRight();
      asPartner();
      expect((await fail(firstValueFrom(partner.decline(requestId, { reason: '' })))).status).toBe(422);
      const declined = await firstValueFrom(partner.decline(requestId, { reason: 'No staff free in Agra this week' }));
      expect(declined.request).toMatchObject({ status: 'declined', declineReason: 'No staff free in Agra this week' });
      expect((await fail(firstValueFrom(partner.accept(requestId)))).status).toBe(409);

      asTailor();
      const w = await firstValueFrom(tailor.assignMeasurementStaff(tailorOrderId, { staffId: 'staff_ravi', visitAt: null, note: null }));
      expect(w.assignment).toMatchObject({ method: 'tailor_staff', staffId: 'staff_ravi' });
    });

    it('should let the tailor cancel a waiting request', async () => {
      const requestId = await requestMeasureRight();
      const w = await firstValueFrom(tailor.cancelPartnerRequest(tailorOrderId));
      expect(w.partnerRequest?.status ?? 'cancelled').toBe('cancelled');
      asPartner();
      const jobs = await firstValueFrom(partner.listJobs());
      expect(jobs.find((j) => j.request.id === requestId)?.request.status).toBe('cancelled');
      expect((await fail(firstValueFrom(partner.accept(requestId)))).status).toBe(409);
    });

    it('should notify the company, then the tailor, and record the status history', async () => {
      const requestId = await requestMeasureRight();
      asPartner();
      expect((await firstValueFrom(notifications.list())).map((n) => n.type)).toContain('partner_request_received');
      await firstValueFrom(partner.accept(requestId));
      await firstValueFrom(partner.assignStaff(requestId, { staffId: 'staff_kavita', visitAt: inDays(1), note: null }));

      asTailor();
      const tailorTypes = (await firstValueFrom(notifications.list())).map((n) => n.type);
      expect(tailorTypes).toEqual(expect.arrayContaining(['partner_request_accepted']));
      asStaff(KAVITA);
      const staffNotes = await firstValueFrom(notifications.list());
      expect(staffNotes.map((n) => n.type)).toContain('job_assigned');
      // Notifications are per user: marking them read touches only one's own.
      expect((await firstValueFrom(notifications.markRead(staffNotes.map((n) => n.id)))).updated).toBe(staffNotes.length);
      asCustomer();
      expect((await firstValueFrom(notifications.list())).some((n) => n.recipientUserId !== CUSTOMER)).toBe(false);

      const events = (await firstValueFrom(store.history())).filter((e) => e.tailorOrderId === tailorOrderId).map((e) => e.event);
      expect(events).toEqual(expect.arrayContaining(['partner_requested', 'partner_accepted', 'collector_assigned']));
    });
  });

  describe('Tailor self measurement and stitching gate', () => {
    beforeEach(() => setup(true));

    it('should block stitching until every item is approved', async () => {
      asTailor();
      await firstValueFrom(tailor.acceptOrder(tailorOrderId));
      expect((await fail(firstValueFrom(tailor.getSelfMeasurementJob(tailorOrderId)))).status).toBe(409);
      const assigned = await firstValueFrom(tailor.assignMeasurementStaff(tailorOrderId, { staffId: null, visitAt: null, note: null }));
      expect(assigned.assignment).toMatchObject({ method: 'tailor_self', staffId: null, collectorUserId: 'usr_tailor_99999' });

      const job = await firstValueFrom(tailor.getSelfMeasurementJob(tailorOrderId));
      expect(job.items.map((i) => i.articleName)).toEqual(['Shirt', 'Pant']);
      await firstValueFrom(tailor.saveSelfDraft(tailorOrderId, 'c1', { unit: 'in', values: { chest: 40 }, choices: {}, notes: '' }));
      await firstValueFrom(tailor.submitSelfMeasurements(tailorOrderId, 'c1', { unit: 'in', values: SHIRT, choices: { fit: 'Regular' }, notes: '' }));

      asCustomer();
      let cw = await firstValueFrom(api.getOrderWorkflow(tailorOrderId));
      const shirt = cw.items.find((i) => i.orderItemId === 'c1')!;
      expect(shirt.latest?.collectedBy).toMatchObject({ role: 'tailor' });
      expect(shirt.latest?.method).toBe('tailor_self');
      asTailor();
      const afterShirt = await firstValueFrom(tailor.approveMeasurement(tailorOrderId, shirt.latest!.id));
      expect(afterShirt.canStartStitching).toBe(false);
      asCustomer();
      cw = await firstValueFrom(api.getOrderWorkflow(tailorOrderId));
      const gate = stitchingEligibility('accepted', cw.items);
      expect(gate).toMatchObject({ eligible: false, blockingItems: ['c2'] });
      expect(gate.reason).toContain('Pant');

      asTailor();
      expect((await fail(firstValueFrom(tailor.updateOrderStatus(tailorOrderId, { status: 'in_progress', note: null })))).status).toBe(409);
      await firstValueFrom(tailor.submitSelfMeasurements(tailorOrderId, 'c2', { unit: 'in', values: PANT, choices: {}, notes: '' }));
      expect((await fail(firstValueFrom(tailor.updateOrderStatus(tailorOrderId, { status: 'in_progress', note: null })))).status).toBe(409);

      const pant = (await firstValueFrom(tailor.getMeasurementWorkflow(tailorOrderId))).items.find((i) => i.orderItemId === 'c2')!;
      const all = await firstValueFrom(tailor.approveMeasurement(tailorOrderId, pant.latest!.id));
      expect(all.canStartStitching).toBe(true);

      expect((await firstValueFrom(tailor.updateOrderStatus(tailorOrderId, { status: 'in_progress', note: null }))).status).toBe('in_progress');
    });
  });

  describe('Role authorization', () => {
    beforeEach(() => setup());

    it('should keep staff and customers out of tailor endpoints, and customers out of staff endpoints', async () => {
      asStaff();
      expect((await fail(firstValueFrom(tailor.getMeasurementWorkflow(tailorOrderId)))).status).toBe(403);
      expect((await fail(firstValueFrom(tailor.acceptOrder(tailorOrderId)))).status).toBe(403);
      asPartner();
      expect((await fail(firstValueFrom(tailor.listPartners()))).status).toBe(403);
      asCustomer();
      expect((await fail(firstValueFrom(tailor.getMeasurementWorkflow(tailorOrderId)))).status).toBe(403);
      expect((await fail(firstValueFrom(api.listStaffAssignments()))).status).toBe(403);
      expect((await fail(firstValueFrom(partner.listJobs()))).status).toBe(403);
    });

    it('should let only the tailor approve: customers and staff get 403, and there is no customer approval endpoint', async () => {
      asTailor();
      await firstValueFrom(tailor.acceptOrder(tailorOrderId));
      await firstValueFrom(tailor.assignMeasurementStaff(tailorOrderId, { staffId: null, visitAt: null, note: null }));
      const job = await firstValueFrom(tailor.submitSelfMeasurements(tailorOrderId, 'c1', { unit: 'in', values: SHIRT, choices: {}, notes: '' }));
      const recordId = job.items[0].latest!.id;
      expect('approveRecord' in api).toBe(false);
      expect('requestCorrection' in api).toBe(false);
      asCustomer();
      expect((await fail(firstValueFrom(tailor.approveMeasurement(tailorOrderId, recordId)))).status).toBe(403);
      asStaff();
      expect((await fail(firstValueFrom(tailor.approveMeasurement(tailorOrderId, recordId)))).status).toBe(403);
      expect((await fail(firstValueFrom(tailor.requestMeasurementCorrection(tailorOrderId, recordId, { reason: 'Please re-measure' })))).status).toBe(403);
      asTailor();
      expect((await firstValueFrom(tailor.approveMeasurement(tailorOrderId, recordId))).measurementStatus).toBe('approved');
    });
  });
});
