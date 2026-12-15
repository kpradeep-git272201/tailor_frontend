import { describe, it, expect, afterEach, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { API_CONFIG } from '../../../core/api/api.config';
import { ApiError } from '../../../core/api/api.models';
import { MockMediaApi } from '../../../core/media/mock-media.api';
import { OrderService } from '../../orders/services/order.service';
import { Order } from '../../orders/models/order.models';
import { makeOrder } from '../../../testing/mock-checkout';
import { TEST_API_CONFIG, fixtureHttp, setTestSession } from '../../../testing/mock-api-fixtures';
import { MockTailorApi, deviceOrderId } from '../../tailor/data/mock-tailor.api';
import { toLocalDateString } from '../../../shared/utils/date.utils';
import { SaveMeasurementsRequest } from '../models/measurement-workflow.models';
import { MockMeasurementApi } from './mock-measurement.api';
import { MockMeasurementNotificationApi } from './mock-measurement-notification.api';
import { customerMeasurementStatus, staffItemStatus, MEASUREMENT_STATUS_INFO } from '../utils/measurement-workflow.utils';

const CUSTOMER = 'usr_1';
const RAVI = 'usr_staff_77777';
const OTHER_STAFF = 'usr_staff_66666';
const SHIRT = { chest: 40, waist: 36, shoulder: 18, sleeve: 25, length: 30, neck: 15.5, cuff: 9 };
const PANT = { waist: 34, hip: 38, thigh: 22, knee: 17, inseam: 30, length: 40 };

/**
 * Staff submission (photos of the written sheet, manual entry, or both) and tailor-only
 * approval, end to end on the mock APIs: the role-specific statuses, the correction loop with
 * immutable versions, the customer's read-only review and the stitching gate.
 */
describe('Measurement submission & tailor-only approval', () => {
  let api: MockMeasurementApi;
  let tailor: MockTailorApi;
  let media: MockMediaApi;
  let notifications: MockMeasurementNotificationApi;
  let order: Order;
  let tailorOrderId: string;
  let assignmentId: string;

  const inDays = (days: number) => {
    const d = new Date();
    d.setDate(d.getDate() + days);
    d.setHours(11, 0, 0, 0);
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
  const sheet = async () => (await firstValueFrom(media.upload(new Blob(['x'.repeat(64)], { type: 'image/jpeg' }), 'measurement_sheet', 'sheet.jpg'))).id;
  const req = (over: Partial<SaveMeasurementsRequest> = {}): SaveMeasurementsRequest => ({ unit: 'in', values: SHIRT, choices: { fit: 'Regular' }, notes: '', ...over });

  /** One shirt by default (`withPant` adds a pant); the tailor accepts and assigns Ravi; Ravi starts the visit. */
  async function setup(withPant = false): Promise<void> {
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
    media = TestBed.inject(MockMediaApi);
    notifications = TestBed.inject(MockMeasurementNotificationApi);
    tailorOrderId = deviceOrderId(order.id, 'tailor_rajesh');

    asTailor();
    await firstValueFrom(tailor.acceptOrder(tailorOrderId));
    const w = await firstValueFrom(tailor.assignMeasurementStaff(tailorOrderId, { staffId: 'staff_ravi', visitAt: inDays(1), note: null }));
    assignmentId = w.assignment!.id;
    asStaff();
    await firstValueFrom(api.startVisit(assignmentId));
  }

  afterEach(() => localStorage.clear());

  it('should accept photos of the written sheet only (no typed values), several pages, saved against the order item', async () => {
    await setup();
    const [p1, p2] = [await sheet(), await sheet()];
    const job = await firstValueFrom(api.submitMeasurements(assignmentId, 'c1', req({ submissionMethod: 'paper_photos', photoIds: [p1, p2], values: {}, choices: {} })));
    const v1 = job.items[0].latest!;
    expect(v1).toMatchObject({ version: 1, status: 'approval_pending', submissionMethod: 'paper_photos', orderItemId: 'c1', articleId: order.items[0].articleId });
    expect(v1.values).toEqual({});
    expect(v1.photos.map((p) => p.id)).toEqual([p1, p2]);
    expect(v1.photos.every((p) => p.url.startsWith('mock-media://'))).toBe(true);
    expect(v1.collectedBy).toMatchObject({ userId: RAVI, role: 'staff' });
    expect(staffItemStatus(job.items[0].status).label).toBe('Submitted');

    asTailor();
    const tw = await firstValueFrom(tailor.getMeasurementWorkflow(tailorOrderId));
    expect(MEASUREMENT_STATUS_INFO[tw.items[0].status].label).toBe('Measurement Approval Pending');
    expect(tw.items[0].latest?.photos).toHaveLength(2);
  });

  it('should accept manual entry only, with every required value', async () => {
    await setup();
    expect((await fail(firstValueFrom(api.submitMeasurements(assignmentId, 'c1', req({ submissionMethod: 'manual', values: { chest: 40 } }))))).status).toBe(422);
    const job = await firstValueFrom(api.submitMeasurements(assignmentId, 'c1', req({ submissionMethod: 'manual' })));
    expect(job.items[0].latest).toMatchObject({ submissionMethod: 'manual', photos: [], values: SHIRT, review: { status: 'pending', reviewedBy: null } });
  });

  it('should accept manual entry with photos, and reject invalid photo combinations', async () => {
    await setup();
    const own = await sheet();
    // Photos mode without photos, manual mode with photos, duplicates.
    expect((await fail(firstValueFrom(api.submitMeasurements(assignmentId, 'c1', req({ submissionMethod: 'manual_with_photos', photoIds: [] }))))).status).toBe(422);
    expect((await fail(firstValueFrom(api.submitMeasurements(assignmentId, 'c1', req({ submissionMethod: 'manual', photoIds: [own] }))))).status).toBe(422);
    expect((await fail(firstValueFrom(api.submitMeasurements(assignmentId, 'c1', req({ submissionMethod: 'manual_with_photos', photoIds: [own, own] }))))).status).toBe(422);
    // A photo uploaded by someone else, or an unknown id, is not accepted.
    asStaff(OTHER_STAFF);
    const foreign = await sheet();
    asStaff();
    expect((await fail(firstValueFrom(api.submitMeasurements(assignmentId, 'c1', req({ submissionMethod: 'manual_with_photos', photoIds: [foreign] }))))).status).toBe(422);
    expect((await fail(firstValueFrom(api.submitMeasurements(assignmentId, 'c1', req({ submissionMethod: 'manual_with_photos', photoIds: ['img_missing'] }))))).status).toBe(422);
    // The values are still required alongside photos.
    expect((await fail(firstValueFrom(api.submitMeasurements(assignmentId, 'c1', req({ submissionMethod: 'manual_with_photos', photoIds: [own], values: {} }))))).status).toBe(422);

    const job = await firstValueFrom(api.submitMeasurements(assignmentId, 'c1', req({ submissionMethod: 'manual_with_photos', photoIds: [own] })));
    expect(job.items[0].latest).toMatchObject({ submissionMethod: 'manual_with_photos', values: SHIRT });
    expect(job.items[0].latest?.photos.map((p) => p.id)).toEqual([own]);
  });

  it('should keep a photos draft and submit it later', async () => {
    await setup();
    const p = await sheet();
    const draft = await firstValueFrom(api.saveDraft(assignmentId, 'c1', req({ submissionMethod: 'paper_photos', photoIds: [], values: {} })));
    expect(draft.items[0].draft?.submissionMethod).toBe('paper_photos');
    const withPhoto = await firstValueFrom(api.saveDraft(assignmentId, 'c1', req({ submissionMethod: 'paper_photos', photoIds: [p], values: {} })));
    expect(withPhoto.items[0].draft?.photos.map((x) => x.id)).toEqual([p]);
    const sent = await firstValueFrom(api.submitMeasurements(assignmentId, 'c1', req({ submissionMethod: 'paper_photos', photoIds: [p], values: {} })));
    expect(sent.items[0].latest?.status).toBe('approval_pending');
    expect(sent.items[0].draft).toBeNull();
  });

  it('should show the customer Under Review (read-only) before the tailor approves, then Approved with a notification', async () => {
    await setup();
    const sent = await firstValueFrom(api.submitMeasurements(assignmentId, 'c1', req({ submissionMethod: 'manual' })));
    const recordId = sent.items[0].latest!.id;

    asCustomer();
    const review = await firstValueFrom(api.getOrderWorkflow(tailorOrderId));
    expect(customerMeasurementStatus(review.measurementStatus).label).toBe('Measurement Under Review');
    expect(review.canStartStitching).toBe(false);
    expect((await firstValueFrom(notifications.list())).map((n) => n.type)).toContain('measurement_submitted');
    // The customer has no approval endpoint at all, and the tailor's is closed to them.
    expect('approveRecord' in api).toBe(false);
    expect('requestCorrection' in api).toBe(false);
    expect((await fail(firstValueFrom(tailor.approveMeasurement(tailorOrderId, recordId)))).status).toBe(403);

    asTailor();
    expect((await firstValueFrom(notifications.list())).map((n) => n.type)).toContain('approval_pending');
    const approved = await firstValueFrom(tailor.approveMeasurement(tailorOrderId, recordId));
    expect(approved.measurementStatus).toBe('approved');
    expect(approved.items[0].latest?.review).toMatchObject({ status: 'approved', reviewedBy: { userId: 'usr_tailor_99999', tailorId: 'tailor_rajesh' } });
    expect(approved.items[0].latest?.review.at).toBeTruthy();
    // Approving twice is a conflict (the decision is final for this version).
    expect((await fail(firstValueFrom(tailor.approveMeasurement(tailorOrderId, recordId)))).status).toBe(409);

    asCustomer();
    const after = await firstValueFrom(api.getOrderWorkflow(tailorOrderId));
    expect(customerMeasurementStatus(after.measurementStatus).label).toBe('Measurement Approved');
    expect(after.canStartStitching).toBe(true);
    expect((await firstValueFrom(notifications.list())).map((n) => n.type)).toContain('measurement_approved');

    asStaff();
    const job = await firstValueFrom(api.getStaffAssignment(assignmentId));
    expect(staffItemStatus(job.items[0].status).label).toBe('Completed');
  });

  it('should send a correction back to the staff member and take an updated version, keeping the history', async () => {
    await setup();
    const p1 = await sheet();
    const v1 = (await firstValueFrom(api.submitMeasurements(assignmentId, 'c1', req({ submissionMethod: 'paper_photos', photoIds: [p1], values: {} })))).items[0].latest!;

    asStaff();
    expect((await fail(firstValueFrom(tailor.requestMeasurementCorrection(tailorOrderId, v1.id, { reason: 'Please re-measure' })))).status).toBe(403);

    asTailor();
    expect((await fail(firstValueFrom(tailor.requestMeasurementCorrection(tailorOrderId, v1.id, { reason: '' })))).status).toBe(422);
    const corrected = await firstValueFrom(tailor.requestMeasurementCorrection(tailorOrderId, v1.id, { reason: 'Page 2 is unreadable, type the values' }));
    expect(MEASUREMENT_STATUS_INFO[corrected.items[0].status].label).toBe('Correction Required');
    expect(corrected.assignment?.status).toBe('assigned');

    asCustomer();
    const cw = await firstValueFrom(api.getOrderWorkflow(tailorOrderId));
    expect(customerMeasurementStatus(cw.measurementStatus).label).toBe('Measurement Update Pending');
    expect((await firstValueFrom(notifications.list())).map((n) => n.type)).toContain('measurement_correction_requested');

    asStaff();
    const job = await firstValueFrom(api.getStaffAssignment(assignmentId));
    expect(staffItemStatus(job.items[0].status).label).toBe('Correction Required');
    expect(job.items[0].latest?.review.reason).toBe('Page 2 is unreadable, type the values');
    expect((await firstValueFrom(notifications.list())).map((n) => n.type)).toContain('measurement_correction_requested');
    // The earlier sheet photo can be kept on the new version.
    const v2 = (await firstValueFrom(api.submitMeasurements(assignmentId, 'c1', req({ submissionMethod: 'manual_with_photos', photoIds: [p1] })))).items[0];
    expect(v2.versions.map((v) => [v.version, v.status, v.submissionMethod])).toEqual([
      [1, 'correction_requested', 'paper_photos'],
      [2, 'approval_pending', 'manual_with_photos'],
    ]);
    expect(v2.versions[0].review.reason).toBe('Page 2 is unreadable, type the values');
    expect(staffItemStatus(v2.status).label).toBe('Submitted');

    asCustomer();
    expect(customerMeasurementStatus((await firstValueFrom(api.getOrderWorkflow(tailorOrderId))).measurementStatus).label).toBe('Measurement Under Review');

    asTailor();
    expect(MEASUREMENT_STATUS_INFO[(await firstValueFrom(tailor.getMeasurementWorkflow(tailorOrderId))).items[0].status].label).toBe('Measurement Approval Pending');
    expect((await fail(firstValueFrom(tailor.approveMeasurement(tailorOrderId, v1.id)))).status).toBe(409);
    const done = await firstValueFrom(tailor.approveMeasurement(tailorOrderId, v2.latest!.id));
    expect(done.items[0].versions.map((v) => v.status)).toEqual(['correction_requested', 'approved']);
    expect(done.canStartStitching).toBe(true);
  });

  it('should block stitching until the tailor approves every required item', async () => {
    await setup(true);
    const shirt = (await firstValueFrom(api.submitMeasurements(assignmentId, 'c1', req({ submissionMethod: 'manual' })))).items.find((i) => i.orderItemId === 'c1')!;

    asTailor();
    const afterShirt = await firstValueFrom(tailor.approveMeasurement(tailorOrderId, shirt.latest!.id));
    expect(afterShirt.canStartStitching).toBe(false);
    expect((await fail(firstValueFrom(tailor.updateOrderStatus(tailorOrderId, { status: 'in_progress', note: null })))).status).toBe(409);

    asStaff();
    const pant = (await firstValueFrom(api.submitMeasurements(assignmentId, 'c2', { unit: 'in', values: PANT, choices: {}, notes: '', submissionMethod: 'manual' }))).items.find((i) => i.orderItemId === 'c2')!;

    asTailor();
    // Submitted but not yet approved: still blocked.
    expect((await fail(firstValueFrom(tailor.updateOrderStatus(tailorOrderId, { status: 'in_progress', note: null })))).status).toBe(409);
    const all = await firstValueFrom(tailor.approveMeasurement(tailorOrderId, pant.latest!.id));
    expect(all.canStartStitching).toBe(true);
    expect((await firstValueFrom(tailor.updateOrderStatus(tailorOrderId, { status: 'in_progress', note: null }))).status).toBe('in_progress');
  });
});
