import { Injectable, inject } from '@angular/core';
import { Observable, catchError, combineLatest, map, of, take } from 'rxjs';
import { MockApi } from '../../../core/mock/mock-api.service';
import { MockDataService } from '../../../core/mock/mock-data.service';
import { ApiFieldError } from '../../../core/api/api.models';
import { MeasurementTemplate } from '../../customer/models/account.models';
import { cleanMeasurementValues } from '../../customer/utils/account.utils';
import { SchedulingContext } from '../../booking/models/stitching-schedule.models';
import { DeliveryScheduleService } from '../../booking/services/delivery-schedule.service';
import { TailorAccountDto, TailorLookupsDto, TailorOrderDto, TailorOrderMeasurementSummary } from '../../tailor/models/tailor-portal.models';
import { newUuid } from '../../../shared/utils/id.utils';
import { mockTailorAccounts } from '../../tailor/data/mock-tailor-accounts';
import { MEDIA_TABLE } from '../../../core/media/mock-media.api';
import { MediaImageDto } from '../../../core/media/media.models';
import {
  MeasurementAssignmentDto,
  MeasurementEventType,
  MeasurementMethodChoiceDto,
  MeasurementNotificationDto,
  MeasurementNotificationType,
  MeasurementPhotoDto,
  MeasurementStaffDto,
  MeasurementStatusEventDto,
  OrderMeasurementRecordDto,
  OrderWorkflowDto,
  PartnerCompanyDto,
  PartnerRequestDto,
  RemeasurementRequestDto,
  SaveMeasurementsRequest,
} from '../models/measurement-workflow.models';
import {
  MEASURING_ORDER_STATUSES,
  allApproved,
  buildWorkflow,
  cleanChoices,
  currentTemplate,
  expectedDeliveryFor,
  itemStatus,
  openRemeasurement,
  openVisit,
  orderMeasurementStatus,
  recordInputErrors,
  submissionErrors,
  submissionMethodOf,
  templateForRecord,
  valuesRequired,
  templateIdOf,
  templateVersionOf,
  versionsOf,
} from '../utils/measurement-workflow.utils';

export const STAFF_TABLE = 'measurements/staff.json';
export const ASSIGNMENTS_TABLE = 'measurements/assignments.json';
export const RECORDS_TABLE = 'measurements/records.json';
export const CHOICES_TABLE = 'measurements/method-choices.json';
export const PARTNERS_TABLE = 'measurements/partner-companies.json';
export const PARTNER_REQUESTS_TABLE = 'measurements/partner-requests.json';
export const REMEASUREMENTS_TABLE = 'measurements/remeasurement-requests.json';
export const HISTORY_TABLE = 'measurements/status-history.json';
export const NOTIFICATIONS_TABLE = 'measurements/notifications.json';
const TEMPLATES = 'measurements/measurement-templates.json';

/** Everything the measurement endpoints read, taken once per request. */
export interface MeasurementSnapshot {
  staff: MeasurementStaffDto[];
  assignments: MeasurementAssignmentDto[];
  records: OrderMeasurementRecordDto[];
  choices: MeasurementMethodChoiceDto[];
  partners: PartnerCompanyDto[];
  partnerRequests: PartnerRequestDto[];
  remeasurements: RemeasurementRequestDto[];
  templates: MeasurementTemplate[];
  schedule: SchedulingContext | null;
  /** Tailor display names by tailorId. */
  tailorNames: Record<string, string>;
  /** The tailor accounts (userId per tailorId) — for notifications. */
  tailorAccounts: Pick<TailorAccountDto, 'userId' | 'tailorId'>[];
  /** Uploaded images (media/images.json) — measurement sheet photos are checked against it. */
  media: MediaImageDto[];
}

/** Who did something (audit trail). */
export interface MeasurementActor {
  userId: string;
  role: MeasurementStatusEventDto['actor']['role'];
  name: string;
}

/** The result of saving a draft / submitting a version. */
export type RecordWriteResult =
  | { ok: true; record: OrderMeasurementRecordDto; message: string }
  | { ok: false; status: 404 | 409 | 422; message: string; fields?: ApiFieldError[] };

/**
 * MOCK BACKEND ONLY — the measurement tables of the simulated server
 * (src/assets/mock-api/measurements, with MockDb writes), shared by the tailor,
 * customer, staff and partner mock data sources so they see the same records.
 * The rules every role's endpoints share live here once: recording a version (draft or
 * submission), re-measurement gating, the audit trail and the notifications.
 * The HTTP data sources never use it.
 */
@Injectable({
  providedIn: 'root',
})
export class MockMeasurementStore {
  private readonly mock = inject(MockApi);
  private readonly mockData = inject(MockDataService);
  private readonly schedule = inject(DeliveryScheduleService);

  public snapshot(): Observable<MeasurementSnapshot> {
    return combineLatest([
      this.mock.table<MeasurementStaffDto>(STAFF_TABLE),
      this.mock.table<MeasurementAssignmentDto>(ASSIGNMENTS_TABLE),
      this.mock.table<OrderMeasurementRecordDto>(RECORDS_TABLE),
      this.mock.table<MeasurementMethodChoiceDto>(CHOICES_TABLE),
      this.mock.table<PartnerCompanyDto>(PARTNERS_TABLE),
      this.mock.table<PartnerRequestDto>(PARTNER_REQUESTS_TABLE),
      this.mock.table<RemeasurementRequestDto>(REMEASUREMENTS_TABLE),
      this.mockData.load<MeasurementTemplate[] | null>(TEMPLATES, null),
      this.schedule.getContext().pipe(catchError(() => of(null))),
      this.mockData.load<{ id: string; name: string }[] | null>('tailors/tailors.json', null),
      mockTailorAccounts(this.mock),
      this.mock.table<MediaImageDto>(MEDIA_TABLE),
    ]).pipe(
      take(1),
      map(([staff, assignments, records, choices, partners, partnerRequests, remeasurements, templates, schedule, tailors, accounts, media]) => ({
        staff,
        assignments,
        records,
        choices,
        partners,
        partnerRequests,
        remeasurements,
        templates: Array.isArray(templates) ? templates : [],
        schedule,
        tailorNames: Object.fromEntries((Array.isArray(tailors) ? tailors : []).map((t) => [t.id, t.name])),
        tailorAccounts: accounts.map((a) => ({ userId: a.userId, tailorId: a.tailorId })),
        media,
      }))
    );
  }

  /** The order's live job (the newest one not cancelled). */
  public assignmentOf(snap: MeasurementSnapshot, tailorOrderId: string): MeasurementAssignmentDto | null {
    return (
      snap.assignments
        .filter((a) => a.tailorOrderId === tailorOrderId && a.status !== 'cancelled')
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] ?? null
    );
  }

  /** The order's newest partner request. */
  public partnerRequestOf(snap: MeasurementSnapshot, tailorOrderId: string): PartnerRequestDto | null {
    return snap.partnerRequests.filter((r) => r.tailorOrderId === tailorOrderId).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] ?? null;
  }

  /** The order's partner request waiting for the partner's answer. */
  public pendingPartnerRequest(snap: MeasurementSnapshot, tailorOrderId: string): PartnerRequestDto | null {
    const r = this.partnerRequestOf(snap, tailorOrderId);
    return r?.status === 'requested' ? r : null;
  }

  /**
   * The workflow of a tailor order. `internal` (tailor, staff): with drafts and the partner
   * request. The customer's view has neither.
   */
  public workflow(order: TailorOrderDto, snap: MeasurementSnapshot, lookups: TailorLookupsDto | null, internal: boolean): OrderWorkflowDto {
    const assignment = this.assignmentOf(snap, order.id);
    const base = buildWorkflow({
      order,
      assignment,
      records: snap.records,
      choices: snap.choices,
      lookups,
      expectedDelivery: null,
      includeDrafts: internal,
      remeasurements: snap.remeasurements,
      partnerRequest: internal ? this.partnerRequestOf(snap, order.id) : null,
      tailorName: this.tailorName(snap, order.tailorId),
    });
    const expectedDelivery = snap.schedule
      ? expectedDeliveryFor(order, { approved: allApproved(base.items), visitAt: base.timestamps.visitScheduledFor }, snap.schedule)
      : order.dueDate;
    return { ...base, timestamps: { ...base.timestamps, expectedDelivery } };
  }

  /** What the order list shows; also sets each item's approvedMeasurementId. */
  public decorate(order: TailorOrderDto, snap: MeasurementSnapshot): TailorOrderDto {
    const assignment = this.assignmentOf(snap, order.id);
    const items = order.items.map((item) => {
      const { versions, draft } = versionsOf(snap.records, order.id, item.id);
      const latest = versions.at(-1) ?? null;
      const rq = openRemeasurement(snap.remeasurements, order.id, item.id);
      return { item, latest, status: itemStatus(latest, draft, assignment, rq) };
    });
    const approvedItems = items.filter((i) => i.latest?.status === 'approved').length;
    const measurement: TailorOrderMeasurementSummary = {
      status: orderMeasurementStatus(items),
      approvedItems,
      totalItems: items.length,
      canStartStitching: items.length > 0 && approvedItems === items.length,
    };
    return {
      ...order,
      items: items.map(({ item, latest }) => ({ ...item, approvedMeasurementId: latest?.status === 'approved' ? latest.id : null })),
      measurement,
    };
  }

  /* ---------------------------------------------------------- Recording */

  /**
   * Saves the collector's draft, or submits it as a new immutable version for the tailor to
   * review. Shared by the tailor (self measurement) and the staff endpoints.
   * - manual values, photos of the written sheet, or both (`submissionMethod`); photos must be
   *   images the collector uploaded as `measurement_sheet`;
   * - never overwrites a submitted version; a submission is version n+1;
   * - blocked while the last version waits for the tailor's approval, and while a
   *   re-measurement request is not accepted by the tailor yet;
   * - a submission completes the re-measurement request, and the visit / job / partner
   *   request once every item is submitted.
   */
  public writeRecord(input: {
    snap: MeasurementSnapshot;
    order: TailorOrderDto;
    assignment: MeasurementAssignmentDto;
    itemId: string;
    request: SaveMeasurementsRequest;
    submit: boolean;
    collectedBy: OrderMeasurementRecordDto['collectedBy'];
    actor: MeasurementActor;
    now: Date;
  }): RecordWriteResult {
    const { snap, order, assignment: a, itemId, request, submit } = input;
    const item = order.items.find((i) => i.id === itemId);
    if (!item) return { ok: false, status: 404, message: 'This item was not found.' };
    if (!MEASURING_ORDER_STATUSES.includes(order.status)) return { ok: false, status: 409, message: 'This order no longer needs measurements.' };
    const { versions, draft } = versionsOf(snap.records, order.id, item.id);
    const latest = versions.at(-1) ?? null;
    if (latest?.status === 'approval_pending') return { ok: false, status: 409, message: 'The last measurements are waiting for the tailor’s approval.' };
    if (latest?.status === 'approved' && order.measurement.canStartStitching) return { ok: false, status: 409, message: 'All measurements are approved; stitching can start.' };
    if (this.unacceptedReschedule(snap, order.id)) return { ok: false, status: 409, message: 'The customer asked to reschedule the visit. The tailor has to accept it first.' };
    const open = latest?.status === 'correction_requested' ? openRemeasurement(snap.remeasurements, order.id, item.id) : null;
    const rq = open?.kind === 'remeasurement' ? open : null;
    if (rq?.status === 'requested') return { ok: false, status: 409, message: 'The tailor has not accepted the re-measurement request yet.' };
    const template = draft ? templateForRecord(snap.templates, draft) : currentTemplate(snap.templates, item.articleId);
    if (!template) return { ok: false, status: 409, message: 'There is no measurement form for this article.' };
    const method = submissionMethodOf(request);
    // Photos only: the sheet carries the values, so the form's values are not kept.
    const entry = valuesRequired(method) ? request : { ...request, values: {}, choices: {} };
    const checked = submit && valuesRequired(method) ? template : { ...template, fields: template.fields.map((f) => ({ ...f, required: false })) };
    const errors = recordInputErrors(checked, { ...entry, notes: entry.notes ?? '' });
    const fields = [...submissionErrors(request, submit), ...Object.entries(errors).map(([field, message]) => ({ field, message }))];
    const photos = this.sheetPhotos(snap, request.photoIds ?? [], input.actor.userId, [...versions, ...(draft ? [draft] : [])]);
    if (!photos) fields.unshift({ field: 'photos', message: 'A photo could not be used. Upload it again.' });
    if (fields.length) return { ok: false, status: 422, message: fields[0].message, fields };
    const at = input.now.toISOString();
    const version = versions.length + 1;
    const record: OrderMeasurementRecordDto = {
      id: draft?.id ?? `omsr_${shortId(order.id)}_${item.id}_v${version}`,
      tailorOrderId: order.id,
      orderId: order.orderId,
      orderNumber: order.orderNumber,
      orderItemId: item.id,
      articleId: item.articleId,
      articleName: item.articleName,
      templateId: templateIdOf(template),
      templateVersion: templateVersionOf(template),
      version,
      status: submit ? 'approval_pending' : 'draft',
      source: 'staff_visit',
      method: a.method,
      collectedBy: input.collectedBy,
      savedProfileId: null,
      unit: request.unit,
      values: cleanMeasurementValues(template, entry.values),
      choices: cleanChoices(template, entry.choices),
      notes: (request.notes ?? '').trim(),
      submissionMethod: method,
      photos: photos!,
      submittedAt: submit ? at : null,
      review: { status: 'pending', at: null, reason: null, reviewedBy: null },
      createdAt: draft?.createdAt ?? at,
      updatedAt: at,
    };
    this.saveRecord(record);
    this.log(order.id, item.id, submit ? 'submitted' : 'draft_saved', input.actor, submit ? `Version ${version}` : null, at);
    if (submit) {
      if (rq) {
        this.saveRemeasurement({ ...rq, status: 'completed', completedAt: at, updatedAt: at });
        this.notify('remeasurement_completed', order, this.customerRecipients(order), item.articleName, at);
      }
      this.completeJobIfDone(snap, a, order, record, at);
      // The tailor reviews it; the customer and the partner are informed (no action for them).
      this.notify('approval_pending', order, this.tailorRecipients(snap, order.tailorId), item.articleName, at);
      this.notify('measurement_submitted', order, [...this.customerRecipients(order), ...this.partnerRecipients(snap, a)], item.articleName, at);
    }
    return { ok: true, record, message: submit ? `Version ${version} sent to the tailor for approval.` : 'Draft saved.' };
  }

  /**
   * The sheet photos of a draft / submission, in the order given: images the collector uploaded
   * as `measurement_sheet`, or already on this item's records (a draft continued). Null when any
   * id is unknown, someone else's or uploaded for another purpose.
   */
  private sheetPhotos(snap: MeasurementSnapshot, ids: readonly string[], userId: string, own: readonly OrderMeasurementRecordDto[]): MeasurementPhotoDto[] | null {
    const known = new Map(own.flatMap((r) => r.photos ?? []).map((p) => [p.id, p]));
    const photos: MeasurementPhotoDto[] = [];
    for (const id of ids) {
      const image = snap.media.find((m) => m.id === id && m.ownerUserId === userId && m.purpose === 'measurement_sheet');
      const photo = image ? { id: image.id, url: image.url } : known.get(id);
      if (!photo) return null;
      photos.push(photo);
    }
    return photos;
  }

  /** Once every item has a submitted version waiting for (or with) approval, the visit, job and partner request are complete. */
  private completeJobIfDone(snap: MeasurementSnapshot, a: MeasurementAssignmentDto, order: TailorOrderDto, submitted: OrderMeasurementRecordDto, at: string): void {
    const records = [...snap.records.filter((r) => r.id !== submitted.id), submitted];
    const done = order.items.every((i) => {
      const latest = versionsOf(records, order.id, i.id).versions.at(-1);
      return latest?.status === 'approval_pending' || latest?.status === 'approved';
    });
    if (!done) return;
    const visit = openVisit(a);
    this.saveAssignment(
      visit
        ? { ...a, status: 'completed', visits: a.visits.map((v) => (v.id === visit.id ? { ...v, status: 'completed', completedAt: at, startedAt: v.startedAt ?? at } : v)), updatedAt: at }
        : { ...a, status: 'completed', updatedAt: at }
    );
    const pr = a.partnerRequestId ? snap.partnerRequests.find((r) => r.id === a.partnerRequestId) : null;
    if (pr && pr.status === 'accepted') this.savePartnerRequest({ ...pr, status: 'completed', updatedAt: at });
  }

  /**
   * The tailor's decision on the latest submitted version of an item — only the order's tailor
   * calls this (the tailor endpoints check the role and the order). Approve: the version is
   * final for stitching. Correction: the version stays in the history, and the job goes back
   * to its collector for a new version. Either way nothing is overwritten.
   */
  public review(input: {
    snap: MeasurementSnapshot;
    order: TailorOrderDto;
    recordId: string;
    decision: 'approve' | 'correction';
    reason: string | null;
    reviewer: { userId: string; tailorId: string; name: string };
    actor: MeasurementActor;
    now: Date;
  }): RecordWriteResult {
    const { snap, order } = input;
    const record = snap.records.find((r) => r.id === input.recordId && r.tailorOrderId === order.id && r.status !== 'draft');
    if (!record) return { ok: false, status: 404, message: 'These measurements were not found.' };
    if (!MEASURING_ORDER_STATUSES.includes(order.status)) return { ok: false, status: 409, message: 'Measurements can no longer be changed for this order.' };
    if (versionsOf(snap.records, order.id, record.orderItemId).versions.at(-1)?.id !== record.id) return { ok: false, status: 409, message: 'A newer version of these measurements exists.' };
    if (record.status !== 'approval_pending') return { ok: false, status: 409, message: 'These measurements are not waiting for your approval.' };
    const at = input.now.toISOString();
    const job = this.assignmentOf(snap, order.id);
    if (input.decision === 'approve') {
      const saved = this.saveRecord({ ...record, status: 'approved', review: { status: 'approved', at, reason: null, reviewedBy: input.reviewer }, updatedAt: at });
      this.log(order.id, record.orderItemId, 'approved', input.actor, `Version ${record.version}`, at);
      this.notify('measurement_approved', order, [...this.customerRecipients(order), ...this.collectorRecipients(job), ...this.partnerRecipients(snap, job)], record.articleName, at);
      return { ok: true, record: saved, message: `Measurements approved (version ${record.version}).` };
    }
    const reason = (input.reason ?? '').trim();
    const saved = this.saveRecord({ ...record, status: 'correction_requested', review: { status: 'correction_requested', at, reason, reviewedBy: input.reviewer }, updatedAt: at });
    // The same job (and collector) takes the corrected measurements; a finished job opens again.
    if (job?.status === 'completed') this.saveAssignment({ ...job, status: 'assigned', updatedAt: at });
    this.log(order.id, record.orderItemId, 'correction_requested', input.actor, reason, at);
    this.notify('measurement_correction_requested', order, [...this.collectorRecipients(job), ...this.partnerRecipients(snap, job), ...this.customerRecipients(order)], record.articleName, at);
    return { ok: true, record: saved, message: `Correction requested for version ${record.version}.` };
  }

  /** A re-measurement request of the order the tailor has not accepted yet. */
  public unacceptedRemeasurement(snap: MeasurementSnapshot, tailorOrderId: string): RemeasurementRequestDto | null {
    return snap.remeasurements.find((r) => r.tailorOrderId === tailorOrderId && r.status === 'requested') ?? null;
  }

  /** A reschedule request of the order's visit the tailor has not accepted yet. */
  public unacceptedReschedule(snap: MeasurementSnapshot, tailorOrderId: string): RemeasurementRequestDto | null {
    return snap.remeasurements.find((r) => r.tailorOrderId === tailorOrderId && r.kind === 'reschedule' && r.status === 'requested') ?? null;
  }

  /**
   * After a visit is scheduled: accepted re-measurements are scheduled, accepted reschedule
   * requests are done (the new visit is arranged); the customer and the collector are told.
   */
  public visitScheduled(snap: MeasurementSnapshot, order: TailorOrderDto, a: MeasurementAssignmentDto, actor: MeasurementActor, at: string): void {
    for (const r of snap.remeasurements.filter((x) => x.tailorOrderId === order.id && x.status === 'accepted')) {
      this.saveRemeasurement(r.kind === 'reschedule' ? { ...r, status: 'completed', completedAt: at, updatedAt: at } : { ...r, status: 'scheduled', updatedAt: at });
    }
    const visit = a.visits.at(-1);
    this.log(order.id, null, 'visit_scheduled', actor, visit ? visit.scheduledAt : null, at);
    this.notify('visit_scheduled', order, [...this.customerRecipients(order), ...this.collectorRecipients(a)], a.staffName, at);
  }

  /* ------------------------------------------------------------- Writes */

  public saveAssignment(a: MeasurementAssignmentDto): MeasurementAssignmentDto {
    return this.mock.upsert(ASSIGNMENTS_TABLE, a);
  }

  public saveRecord(r: OrderMeasurementRecordDto): OrderMeasurementRecordDto {
    return this.mock.upsert(RECORDS_TABLE, r);
  }

  public saveChoice(c: MeasurementMethodChoiceDto): MeasurementMethodChoiceDto {
    return this.mock.upsert(CHOICES_TABLE, c);
  }

  public saveStaff(s: MeasurementStaffDto): MeasurementStaffDto {
    return this.mock.upsert(STAFF_TABLE, s);
  }

  public savePartnerRequest(r: PartnerRequestDto): PartnerRequestDto {
    return this.mock.upsert(PARTNER_REQUESTS_TABLE, r);
  }

  public saveRemeasurement(r: RemeasurementRequestDto): RemeasurementRequestDto {
    return this.mock.upsert(REMEASUREMENTS_TABLE, r);
  }

  /* --------------------------------------------- Audit trail & notifications */

  /** Appends a status change to the audit trail (measurements/status-history.json). */
  public log(tailorOrderId: string, orderItemId: string | null, event: MeasurementEventType, actor: MeasurementActor, note: string | null, at: string): void {
    this.mock.upsert<MeasurementStatusEventDto>(HISTORY_TABLE, { id: `mevt_${newUuid()}`, tailorOrderId, orderItemId, event, actor, note, at });
  }

  public history(): Observable<MeasurementStatusEventDto[]> {
    return this.mock.table<MeasurementStatusEventDto>(HISTORY_TABLE).pipe(take(1));
  }

  /** Writes one notification per recipient (the notification service of the backend). */
  public notify(
    type: MeasurementNotificationType,
    order: Pick<TailorOrderDto, 'id' | 'orderId' | 'orderNumber'>,
    recipients: readonly { userId: string; role: MeasurementNotificationDto['recipientRole'] }[],
    subject: string | null,
    at: string
  ): void {
    const seen = new Set<string>();
    for (const r of recipients) {
      const key = `${r.userId}:${r.role}`;
      if (!r.userId || seen.has(key)) continue;
      seen.add(key);
      this.mock.upsert<MeasurementNotificationDto>(NOTIFICATIONS_TABLE, {
        id: `mntf_${newUuid()}`,
        recipientUserId: r.userId,
        recipientRole: r.role,
        type,
        tailorOrderId: order.id,
        orderId: order.orderId,
        orderNumber: order.orderNumber,
        subject,
        createdAt: at,
        readAt: null,
      });
    }
  }

  public notifications(): Observable<MeasurementNotificationDto[]> {
    return this.mock.table<MeasurementNotificationDto>(NOTIFICATIONS_TABLE).pipe(take(1));
  }

  public markNotificationRead(n: MeasurementNotificationDto, at: string): void {
    this.mock.upsert<MeasurementNotificationDto>(NOTIFICATIONS_TABLE, { ...n, readAt: n.readAt ?? at });
  }

  public customerRecipients(order: Pick<TailorOrderDto, 'customer'>): { userId: string; role: 'customer' }[] {
    return order.customer.id ? [{ userId: order.customer.id, role: 'customer' }] : [];
  }

  public tailorRecipients(snap: MeasurementSnapshot, tailorId: string): { userId: string; role: 'tailor' }[] {
    const account = snap.tailorAccounts.find((t) => t.tailorId === tailorId);
    return account ? [{ userId: account.userId, role: 'tailor' }] : [];
  }

  /** The admin of the job's partner company (partner jobs only). */
  public partnerRecipients(snap: MeasurementSnapshot, a: Pick<MeasurementAssignmentDto, 'partnerCompanyId'> | null): { userId: string; role: 'partner' }[] {
    const p = a?.partnerCompanyId ? snap.partners.find((x) => x.id === a.partnerCompanyId) : null;
    return p ? [{ userId: p.adminUserId, role: 'partner' }] : [];
  }

  /** The staff member doing the job (not for the tailor's own jobs). */
  public collectorRecipients(a: Pick<MeasurementAssignmentDto, 'method' | 'collectorUserId'> | null): { userId: string; role: 'staff' }[] {
    return a && a.method !== 'tailor_self' && a.collectorUserId ? [{ userId: a.collectorUserId, role: 'staff' }] : [];
  }

  public tailorName(snap: MeasurementSnapshot, tailorId: string): string {
    return snap.tailorNames[tailorId] ?? 'Tailor';
  }
}

const shortId = (tailorOrderId: string) => tailorOrderId.replace(/^tord_/, '');

/** The record id of a new version (also used by the saved-measurements reuse). */
export function recordId(tailorOrderId: string, itemId: string, version: number): string {
  return `omsr_${shortId(tailorOrderId)}_${itemId}_v${version}`;
}
