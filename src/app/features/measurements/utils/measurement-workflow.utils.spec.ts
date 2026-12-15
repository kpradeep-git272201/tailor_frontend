import { describe, it, expect } from 'vitest';
import { MeasurementProfile, MeasurementTemplate } from '../../customer/models/account.models';
import { MeasurementAssignmentDto, OrderMeasurementRecordDto } from '../models/measurement-workflow.models';
import {
  allApproved,
  compatibleProfiles,
  MEASUREMENT_PHOTOS_MAX,
  MEASUREMENT_STATUS_INFO,
  NOTE_MAX,
  correctionErrors,
  currentTemplate,
  customerMeasurementStatus,
  staffItemStatus,
  submissionErrors,
  submissionMethodOf,
  valuesRequired,
  groupFields,
  itemStatus,
  orderMeasurementStatus,
  recordInputErrors,
  versionDiff,
  visitErrors,
  withVisit,
} from './measurement-workflow.utils';

const template = (version: number, status: 'active' | 'retired' = 'active'): MeasurementTemplate => ({
  templateId: `shirt-v${version}`,
  version,
  status,
  articleId: 'art_shirt',
  articleName: 'Shirt',
  fields: [
    { id: 'chest', label: 'Chest', hint: '', required: true, minIn: 28, maxIn: 60, group: 'Upper body' },
    { id: 'sleeve', label: 'Sleeve', hint: '', required: version > 1, minIn: 18, maxIn: 30, group: 'Arms' },
    { id: 'fit', label: 'Fit', hint: '', required: false, minIn: 0, maxIn: 0, type: 'choice', options: ['Slim', 'Regular'], group: 'Style' },
  ],
});

const record = (over: Partial<OrderMeasurementRecordDto> = {}): OrderMeasurementRecordDto => ({
  id: 'r1',
  tailorOrderId: 'to1',
  orderId: 'o1',
  orderNumber: 'TA-1',
  orderItemId: 'i1',
  articleId: 'art_shirt',
  articleName: 'Shirt',
  templateId: 'shirt-v2',
  templateVersion: 2,
  version: 1,
  status: 'approval_pending',
  source: 'staff_visit',
  method: 'tailor_staff',
  collectedBy: { staffId: 's1', userId: 'u1', name: 'Ravi', role: 'staff', employerType: 'tailor', employerId: 't1', partnerName: null },
  savedProfileId: null,
  unit: 'in',
  values: { chest: 40, sleeve: 25 },
  choices: {},
  notes: '',
  submittedAt: '2026-12-06T10:00:00Z',
  submissionMethod: 'manual',
  photos: [],
  review: { status: 'pending', at: null, reason: null, reviewedBy: null },
  createdAt: '2026-12-06T10:00:00Z',
  updatedAt: '2026-12-06T10:00:00Z',
  ...over,
});

const assignment = (visitStatus: 'scheduled' | 'in_progress' | 'completed' | null): MeasurementAssignmentDto => ({
  id: 'masg_1',
  tailorOrderId: 'to1',
  orderId: 'o1',
  orderNumber: 'TA-1',
  tailorId: 't1',
  method: 'tailor_staff',
  employerType: 'tailor',
  employerId: 't1',
  partnerCompanyId: null,
  partnerName: null,
  partnerRequestId: null,
  staffId: 's1',
  staffName: 'Ravi',
  staffPhone: '+917777777777',
  collectorUserId: 'u1',
  instructions: null,
  status: 'assigned',
  visits: visitStatus
    ? [{ id: 'v1', scheduledAt: '2026-12-08T05:30:00Z', status: visitStatus, purpose: 'initial', note: null, scheduledBy: 'tailor', confirmedAt: null, startedAt: null, completedAt: null, createdAt: '2026-12-06T00:00:00Z' }]
    : [],
  assignedAt: '2026-12-06T00:00:00Z',
  createdAt: '2026-12-06T00:00:00Z',
  updatedAt: '2026-12-06T00:00:00Z',
});

describe('measurement-workflow.utils', () => {
  it('should use the highest active template version and group its fields', () => {
    expect(currentTemplate([template(1, 'retired'), template(2)], 'art_shirt')?.templateId).toBe('shirt-v2');
    expect(currentTemplate([template(1, 'retired')], 'art_shirt')).toBeNull();
    expect(groupFields(template(2).fields).map((g) => g.group)).toEqual(['Upper body', 'Arms', 'Style']);
  });

  it('should derive the item status from versions, draft and assignment', () => {
    expect(itemStatus(null, null, null)).toBe('pending');
    expect(itemStatus(null, null, assignment(null))).toBe('staff_assigned');
    expect(itemStatus(null, null, assignment('scheduled'))).toBe('visit_scheduled');
    expect(itemStatus(null, null, assignment('in_progress'))).toBe('in_progress');
    expect(itemStatus(record(), null, assignment('completed'))).toBe('approval_pending');
    expect(itemStatus(record({ status: 'correction_requested' }), null, assignment('completed'))).toBe('correction_requested');
    expect(itemStatus(record({ status: 'approved' }), null, null)).toBe('approved');
  });

  it('should give the order the status of its least advanced item and allow stitching only when all are approved', () => {
    expect(orderMeasurementStatus([{ status: 'approved' }, { status: 'approval_pending' }])).toBe('approval_pending');
    expect(orderMeasurementStatus([{ status: 'approved' }, { status: 'correction_requested' }])).toBe('correction_requested');
    expect(allApproved([{ latest: record({ status: 'approved' }) }, { latest: record() }])).toBe(false);
    expect(allApproved([{ latest: record({ status: 'approved' }) }])).toBe(true);
    expect(allApproved([])).toBe(false);
  });

  it('should validate required numbers, ranges and choices', () => {
    const errors = recordInputErrors(template(2), { unit: 'in', values: { chest: 80 }, choices: { fit: 'Baggy' }, notes: '' });
    expect(Object.keys(errors).sort()).toEqual(['chest', 'fit', 'sleeve']);
    expect(recordInputErrors(template(2), { unit: 'cm', values: { chest: 101.6, sleeve: 63.5 }, choices: { fit: 'Slim' }, notes: '' })).toEqual({});
  });

  it('should reuse only saved sets that fill every required field of the current template', () => {
    const p = (id: string, values: Record<string, number>): MeasurementProfile => ({
      id, userId: 'u', articleId: 'art_shirt', name: id, unit: 'in', values, notes: '', createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z',
    });
    expect(compatibleProfiles([p('ok', { chest: 40, sleeve: 25 }), p('old', { chest: 40 })], template(2)).map((x) => x.id)).toEqual(['ok']);
    expect(compatibleProfiles([p('old', { chest: 40 })], template(1)).map((x) => x.id)).toEqual(['old']);
  });

  it('should show what changed between versions', () => {
    const diff = versionDiff(record(), record({ values: { chest: 40, sleeve: 26 }, choices: { fit: 'Slim' } }), template(2));
    expect(diff.filter((d) => d.changed).map((d) => [d.id, d.before, d.after])).toEqual([
      ['sleeve', '25 in', '26 in'],
      ['fit', null, 'Slim'],
    ]);
  });

  it('should validate visits: future, daytime, before the due date', () => {
    const now = new Date('2026-12-06T08:00:00');
    expect(visitErrors(new Date('2026-12-05T11:00:00').toISOString(), now, '2026-12-20', null)[0].message).toContain('future');
    expect(visitErrors(new Date('2026-12-07T22:00:00').toISOString(), now, '2026-12-20', null)[0].message).toContain('8 AM');
    expect(visitErrors(new Date('2026-12-21T11:00:00').toISOString(), now, '2026-12-20', null)[0].message).toContain('delivery date');
    expect(visitErrors(new Date('2026-12-07T11:00:00').toISOString(), now, '2026-12-20', null)).toEqual([]);
  });

  it('should need a correction reason from the tailor', () => {
    expect(correctionErrors({ reason: 'x' })[0].field).toBe('reason');
    expect(correctionErrors({ reason: 'y'.repeat(NOTE_MAX + 1) })[0].field).toBe('reason');
    expect(correctionErrors({ reason: 'Sleeve too short' })).toEqual([]);
  });

  it('should validate the submission method and the sheet photos', () => {
    const base = { unit: 'in' as const, values: {}, choices: {}, notes: '' };
    expect(submissionErrors({ ...base, submissionMethod: 'paper_photos', photoIds: [] }, true)[0].field).toBe('photos');
    expect(submissionErrors({ ...base, submissionMethod: 'paper_photos', photoIds: [] }, false)).toEqual([]);
    expect(submissionErrors({ ...base, submissionMethod: 'manual', photoIds: ['p1'] }, true)[0].field).toBe('photos');
    expect(submissionErrors({ ...base, submissionMethod: 'manual_with_photos', photoIds: ['p1', 'p1'] }, true)[0].field).toBe('photos');
    expect(submissionErrors({ ...base, submissionMethod: 'paper_photos', photoIds: Array.from({ length: MEASUREMENT_PHOTOS_MAX + 1 }, (_, i) => `p${i}`) }, true)[0].field).toBe('photos');
    expect(submissionErrors({ ...base, submissionMethod: 'manual_with_photos', photoIds: ['p1', 'p2'] }, true)).toEqual([]);
    expect(valuesRequired('paper_photos')).toBe(false);
    expect(valuesRequired('manual_with_photos')).toBe(true);
    expect(submissionMethodOf({})).toBe('manual');
    expect(submissionMethodOf({ submissionMethod: 'paper_photos' })).toBe('paper_photos');
  });

  it('should label each role for the same status (staff, tailor, customer)', () => {
    expect([staffItemStatus('approval_pending').label, MEASUREMENT_STATUS_INFO.approval_pending.label, customerMeasurementStatus('approval_pending').label]).toEqual(['Submitted', 'Measurement Approval Pending', 'Measurement Under Review']);
    expect([staffItemStatus('approved').label, MEASUREMENT_STATUS_INFO.approved.label, customerMeasurementStatus('approved').label]).toEqual(['Completed', 'Measurement Approved', 'Measurement Approved']);
    expect([staffItemStatus('correction_requested').label, MEASUREMENT_STATUS_INFO.correction_requested.label, customerMeasurementStatus('correction_requested').label]).toEqual(['Correction Required', 'Correction Required', 'Measurement Update Pending']);
    expect([staffItemStatus('staff_assigned').label, MEASUREMENT_STATUS_INFO.staff_assigned.label, customerMeasurementStatus('staff_assigned').label]).toEqual(['Measurement Pending', 'Awaiting Measurement', 'Measurement Pending']);
  });

  it('should reschedule by cancelling the open visit, and mark visits after a correction', () => {
    const moved = withVisit(assignment('scheduled'), [record({ status: 'correction_requested' })], '2026-12-09T05:30:00Z', null, 'tailor', '2026-12-06T09:00:00Z');
    expect(moved.visits.map((v) => [v.status, v.purpose])).toEqual([
      ['cancelled', 'initial'],
      ['scheduled', 'correction'],
    ]);
    expect(moved.status).toBe('visit_scheduled');
  });
});
