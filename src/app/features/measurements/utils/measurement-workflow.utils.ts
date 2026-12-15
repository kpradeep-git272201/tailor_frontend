import { ApiFieldError } from '../../../core/api/api.models';
import { MeasurementField, MeasurementProfile, MeasurementTemplate } from '../../customer/models/account.models';
import { MEASUREMENT_UNIT_LABEL, measurementErrors } from '../../customer/utils/account.utils';
import { TailorLookupsDto, TailorOrderDto, TailorOrderStatus } from '../../tailor/models/tailor-portal.models';
import { StatusTone } from '../../tailor/utils/tailor-order.utils';
import { toLocalDateString } from '../../../shared/utils/date.utils';
import { SchedulingContext } from '../../booking/models/stitching-schedule.models';
import { addBusinessDays, estimateDeliveries } from '../../booking/utils/delivery-schedule.utils';
import {
  ItemMeasurementView,
  MeasurementAssignmentDto,
  MeasurementMethod,
  MeasurementMethodChoiceDto,
  MeasurementStatus,
  MeasurementSubmissionMethod,
  MeasurementVisitDto,
  OrderMeasurementRecordDto,
  OrderWorkflowDto,
  PartnerRequestDto,
  RemeasurementRequestDto,
  RequestCorrectionRequest,
  RequestRescheduleInput,
  RescheduleReasonCode,
  SaveMeasurementsRequest,
  StitchingStatus,
} from '../models/measurement-workflow.models';

/**
 * Measurement workflow rules — pure functions shared by the mock server and the
 * customer, tailor and staff screens: templates, statuses, validation, version
 * differences, reuse of saved measurements and the progress steps.
 */

/* ------------------------------------------------------------ Templates */

export const templateIdOf = (t: MeasurementTemplate): string => t.templateId ?? `${t.articleId}-v${t.version ?? 1}`;
export const templateVersionOf = (t: MeasurementTemplate): number => t.version ?? 1;

/** The template new measurements of `articleId` use: its highest active version. */
export function currentTemplate(templates: readonly MeasurementTemplate[] | null, articleId: string): MeasurementTemplate | null {
  return (
    (templates ?? [])
      .filter((t) => t.articleId === articleId && t.status !== 'retired')
      .sort((a, b) => templateVersionOf(b) - templateVersionOf(a))[0] ?? null
  );
}

/** The exact template version a record was taken with (falls back to the current one). */
export function templateForRecord(
  templates: readonly MeasurementTemplate[] | null,
  record: Pick<OrderMeasurementRecordDto, 'articleId' | 'templateId'>
): MeasurementTemplate | null {
  return (templates ?? []).find((t) => templateIdOf(t) === record.templateId) ?? currentTemplate(templates, record.articleId);
}

export const isChoiceField = (f: MeasurementField): boolean => f.type === 'choice';

/** The template without its choice fields (saved sets in My Measurements store numbers only). */
export function numberTemplate(template: MeasurementTemplate): MeasurementTemplate {
  return { ...template, fields: template.fields.filter((f) => !isChoiceField(f)) };
}

/** Fields by their `group`, in template order (fields without a group go under "Measurements"). */
export function groupFields(fields: readonly MeasurementField[]): { group: string; fields: MeasurementField[] }[] {
  const groups: { group: string; fields: MeasurementField[] }[] = [];
  for (const f of fields) {
    const name = f.group ?? 'Measurements';
    let g = groups.find((x) => x.group === name);
    if (!g) groups.push((g = { group: name, fields: [] }));
    g.fields.push(f);
  }
  return groups;
}

/* ------------------------------------------------------------- Statuses */

export const MEASUREMENT_STATUS_INFO: Record<MeasurementStatus, { label: string; tone: StatusTone; customer: string; tailorNext: string }> = {
  pending: {
    label: 'Measurement Pending',
    tone: 'warning',
    customer: 'Your order has been accepted. Your tailor is arranging a measurement visit.',
    tailorNext: 'Assign measurement staff',
  },
  staff_assigned: {
    label: 'Awaiting Measurement',
    tone: 'info',
    customer: 'Measurement staff has been assigned. The visit time will be shared soon.',
    tailorNext: 'Schedule the measurement visit',
  },
  visit_scheduled: {
    label: 'Visit Scheduled',
    tone: 'info',
    customer: 'A measurement visit is scheduled. Please be available at your address.',
    tailorNext: 'Wait for the visit',
  },
  in_progress: {
    label: 'Measuring',
    tone: 'progress',
    customer: 'Your measurements are being taken.',
    tailorNext: 'Wait for the measurements',
  },
  approval_pending: {
    label: 'Measurement Approval Pending',
    tone: 'warning',
    customer: 'Your measurements were submitted and are under review by your tailor.',
    tailorNext: 'Review and approve the submitted measurements',
  },
  correction_requested: {
    label: 'Correction Required',
    tone: 'danger',
    customer: 'Your tailor asked for the measurements to be updated. New measurements will be taken.',
    tailorNext: 'Wait for the corrected measurements (or arrange a new visit)',
  },
  remeasurement_accepted: {
    label: 'Re-measurement Accepted',
    tone: 'info',
    customer: 'Your tailor accepted your re-measurement request and is arranging new measurements.',
    tailorNext: 'Assign a collector or schedule the new visit',
  },
  reschedule_requested: {
    label: 'Reschedule Requested',
    tone: 'danger',
    customer: 'You asked to reschedule the measurement visit. Your tailor will arrange a new visit.',
    tailorNext: 'Review and accept the reschedule request',
  },
  remeasurement_scheduled: {
    label: 'Re-measurement Scheduled',
    tone: 'info',
    customer: 'A new measurement visit is scheduled. Please be available at your address.',
    tailorNext: 'Wait for the new measurements',
  },
  approved: {
    label: 'Measurement Approved',
    tone: 'success',
    customer: 'Your tailor approved the measurements. Stitching can proceed.',
    tailorNext: 'Start stitching',
  },
};

/** Internal status codes of the backend contract. */
export const MEASUREMENT_STATUS_CODE: Record<MeasurementStatus, string> = {
  pending: 'PENDING',
  staff_assigned: 'ASSIGNED',
  visit_scheduled: 'SCHEDULED',
  in_progress: 'IN_PROGRESS',
  approval_pending: 'TAILOR_APPROVAL_PENDING',
  correction_requested: 'CORRECTION_REQUIRED',
  remeasurement_accepted: 'REMEASUREMENT_ACCEPTED',
  remeasurement_scheduled: 'REMEASUREMENT_SCHEDULED',
  reschedule_requested: 'RESCHEDULE_REQUESTED',
  approved: 'APPROVED',
};

export type CustomerMeasurementLabel =
  | 'Measurement Pending'
  | 'Measurement Under Review'
  | 'Measurement Update Pending'
  | 'Reschedule Requested'
  | 'Measurement Approved';

/**
 * The customer-facing measurement stage (My Orders, order details, the review screen):
 * Measurement Pending (staff assigned, visit, measuring) → Measurement Under Review (submitted,
 * the tailor reviews it) → Measurement Approved (the tailor accepted it); Measurement Update
 * Pending while the tailor's correction is being measured again. The customer never approves.
 */
export function customerMeasurementStatus(status: MeasurementStatus, _method: MeasurementMethod | null = null): { label: CustomerMeasurementLabel; tone: StatusTone } {
  switch (status) {
    case 'approved':
      return { label: 'Measurement Approved', tone: 'success' };
    case 'approval_pending':
      return { label: 'Measurement Under Review', tone: 'info' };
    case 'correction_requested':
    case 'remeasurement_accepted':
    case 'remeasurement_scheduled':
      return { label: 'Measurement Update Pending', tone: 'warning' };
    case 'reschedule_requested':
      return { label: 'Reschedule Requested', tone: 'danger' };
    default:
      return { label: 'Measurement Pending', tone: 'warning' };
  }
}

export type StaffMeasurementLabel = 'Measurement Pending' | 'Visit Scheduled' | 'Measuring' | 'Submitted' | 'Completed' | 'Correction Required' | 'Reschedule Requested';

/**
 * The measurer's status of an article (or, with orderMeasurementStatus, of a job): to measure,
 * submitted (the tailor reviews it), completed (the tailor accepted it) or to correct.
 */
export function staffItemStatus(status: MeasurementStatus): { label: StaffMeasurementLabel; tone: StatusTone } {
  switch (status) {
    case 'visit_scheduled':
      return { label: 'Visit Scheduled', tone: 'info' };
    case 'in_progress':
      return { label: 'Measuring', tone: 'progress' };
    case 'reschedule_requested':
      return { label: 'Reschedule Requested', tone: 'danger' };
    case 'approved':
      return { label: 'Completed', tone: 'success' };
    case 'approval_pending':
      return { label: 'Submitted', tone: 'info' };
    case 'correction_requested':
    case 'remeasurement_accepted':
    case 'remeasurement_scheduled':
      return { label: 'Correction Required', tone: 'danger' };
    default:
      return { label: 'Measurement Pending', tone: 'warning' };
  }
}

/**
 * The customer's order stage while the order is accepted (before stitching): the
 * measurement stage of the tailor part, or "Tailor Accepted" while nothing is arranged.
 * null when the order is not in the measurement phase (its own status label applies).
 */
export function customerOrderStage(w: Pick<OrderWorkflowDto, 'orderStatus' | 'measurementStatus' | 'assignment'>): { label: string; tone: StatusTone } | null {
  if (w.orderStatus !== 'accepted') return null;
  if (w.measurementStatus === 'pending') return { label: 'Tailor Accepted', tone: 'info' };
  return customerMeasurementStatus(w.measurementStatus, w.assignment?.method ?? null);
}

/** The customer's short per-item hint: what is happening (the customer never has to approve). */
export function customerItemHint(status: MeasurementStatus): string {
  if (status === 'approval_pending') return 'Under review';
  if (status === 'approved') return 'Approved';
  if (status === 'correction_requested' || status === 'remeasurement_accepted' || status === 'remeasurement_scheduled') return 'Update pending';
  if (status === 'reschedule_requested') return 'Reschedule requested';
  return 'Pending';
}

export const RECORD_STATUS_INFO: Record<OrderMeasurementRecordDto['status'], { label: string; tone: StatusTone }> = {
  draft: { label: 'Draft', tone: 'info' },
  approval_pending: { label: 'Approval Pending', tone: 'warning' },
  correction_requested: { label: 'Correction Required', tone: 'danger' },
  approved: { label: 'Approved', tone: 'success' },
};

export const STITCHING_STATUS_INFO: Record<StitchingStatus, { label: string; tone: StatusTone }> = {
  not_started: { label: 'Not started', tone: 'info' },
  in_progress: { label: 'Stitching in progress', tone: 'progress' },
  stitched: { label: 'Stitching completed', tone: 'progress' },
  trial: { label: 'Trial pending', tone: 'progress' },
  alteration: { label: 'Alteration required', tone: 'warning' },
  trial_completed: { label: 'Trial completed', tone: 'success' },
  ready: { label: 'Ready for delivery', tone: 'success' },
  out_for_delivery: { label: 'Out for delivery', tone: 'progress' },
  delivered: { label: 'Delivered', tone: 'success' },
  cancelled: { label: 'Cancelled', tone: 'danger' },
};

/** Statuses in which measurements are still taken / changed (before stitching starts). */
export const MEASURING_ORDER_STATUSES: readonly TailorOrderStatus[] = ['accepted'];
/** Statuses in which the customer may pick a measurement method (before stitching starts). */
export const METHOD_ORDER_STATUSES: readonly TailorOrderStatus[] = ['requested', 'accepted'];

export function stitchingStatusOf(status: TailorOrderStatus): StitchingStatus {
  switch (status) {
    case 'in_progress':
      return 'in_progress';
    case 'stitching_completed':
      return 'stitched';
    case 'trial_scheduled':
      return 'trial';
    case 'alteration_required':
      return 'alteration';
    case 'trial_completed':
      return 'trial_completed';
    case 'ready':
      return 'ready';
    case 'out_for_delivery':
      return 'out_for_delivery';
    case 'delivered':
      return 'delivered';
    case 'rejected':
    case 'expired':
    case 'cancelled':
      return 'cancelled';
    default:
      return 'not_started';
  }
}

/**
 * The status of one item from its latest submitted version, its draft, the order's job and
 * the item's open re-measurement request.
 */
export function itemStatus(
  latest: OrderMeasurementRecordDto | null,
  draft: OrderMeasurementRecordDto | null,
  assignment: MeasurementAssignmentDto | null,
  remeasurement: Pick<RemeasurementRequestDto, 'status' | 'kind'> | null = null
): MeasurementStatus {
  const visit = assignment?.visits.at(-1) ?? null;
  const activeAssignment = assignment && assignment.status !== 'cancelled' ? assignment : null;
  // A correction stays the status until a newer version is submitted (or work on it starts).
  if (latest?.status === 'approved') return 'approved';
  if (latest?.status === 'approval_pending') return 'approval_pending';
  // A visit the customer asked to reschedule: waiting for the tailor to accept it.
  if (remeasurement?.kind === 'reschedule' && remeasurement.status === 'requested') return 'reschedule_requested';
  if (draft || (activeAssignment && visit?.status === 'in_progress')) return 'in_progress';
  if (latest?.status === 'correction_requested') {
    // Re-measurement: only once the tailor accepted the request does it move on.
    if (remeasurement?.status === 'requested') return 'correction_requested';
    const scheduled = visit && visit.purpose === 'correction' && visit.status !== 'cancelled' && visit.status !== 'completed';
    if (remeasurement) return scheduled ? 'remeasurement_scheduled' : 'remeasurement_accepted';
    return scheduled ? 'visit_scheduled' : 'correction_requested';
  }
  if (!activeAssignment) return 'pending';
  if (visit && visit.status !== 'cancelled' && visit.status !== 'completed') return 'visit_scheduled';
  return 'staff_assigned';
}

const STATUS_RANK: Record<MeasurementStatus, number> = {
  correction_requested: 0,
  reschedule_requested: 0,
  remeasurement_accepted: 1,
  pending: 2,
  staff_assigned: 3,
  remeasurement_scheduled: 4,
  visit_scheduled: 4,
  in_progress: 5,
  approval_pending: 6,
  approved: 7,
};

/**
 * Stitching eligibility — the one rule the tailor screens, the mock server and (later) the
 * backend apply: the order is accepted and every required item's latest version is approved
 * by the tailor. Returns the items still blocking it.
 */
export function stitchingEligibility(
  orderStatus: TailorOrderStatus,
  items: readonly Pick<ItemMeasurementView, 'orderItemId' | 'articleName' | 'latest'>[]
): { eligible: boolean; blockingItems: string[]; reason: string | null } {
  const blocking = items.filter((i) => i.latest?.status !== 'approved');
  if (orderStatus !== 'accepted') return { eligible: false, blockingItems: blocking.map((i) => i.orderItemId), reason: 'The order is not waiting to start stitching.' };
  if (!items.length) return { eligible: false, blockingItems: [], reason: 'The order has no items.' };
  if (blocking.length) {
    return {
      eligible: false,
      blockingItems: blocking.map((i) => i.orderItemId),
      reason: `Measurements not approved by the tailor yet: ${blocking.map((i) => i.articleName).join(', ')}.`,
    };
  }
  return { eligible: true, blockingItems: [], reason: null };
}

/** The item's re-measurement request that is not completed yet (newest). */
export function openRemeasurement(requests: readonly RemeasurementRequestDto[], tailorOrderId: string, orderItemId: string): RemeasurementRequestDto | null {
  return (
    requests
      .filter(
        (r) =>
          r.tailorOrderId === tailorOrderId &&
          (r.orderItemId === orderItemId || (r.kind === 'reschedule' && r.orderItemId === null)) &&
          (r.status === 'requested' || r.status === 'accepted' || r.status === 'scheduled')
      )
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] ?? null
  );
}

/** The order's measurement status: that of its least advanced item. */
export function orderMeasurementStatus(items: readonly Pick<ItemMeasurementView, 'status'>[]): MeasurementStatus {
  if (!items.length) return 'pending';
  return items.reduce((worst, i) => (STATUS_RANK[i.status] < STATUS_RANK[worst] ? i.status : worst), items[0].status);
}

/** Stitching may start only when every item's latest version is approved. */
export function allApproved(items: readonly Pick<ItemMeasurementView, 'latest'>[]): boolean {
  return items.length > 0 && items.every((i) => i.latest?.status === 'approved');
}

/** Submitted versions of an item (oldest first) and its draft. */
export function versionsOf(records: readonly OrderMeasurementRecordDto[], tailorOrderId: string, orderItemId: string) {
  const mine = records.filter((r) => r.tailorOrderId === tailorOrderId && r.orderItemId === orderItemId).sort((a, b) => a.version - b.version);
  return { versions: mine.filter((r) => r.status !== 'draft'), draft: mine.find((r) => r.status === 'draft') ?? null };
}

/** The workflow view of a tailor order (the server builds it the same way). */
export function buildWorkflow(input: {
  order: TailorOrderDto;
  assignment: MeasurementAssignmentDto | null;
  records: readonly OrderMeasurementRecordDto[];
  choices: readonly MeasurementMethodChoiceDto[];
  lookups: Pick<TailorLookupsDto, 'rejectReasons'> | null;
  expectedDelivery: string | null;
  includeDrafts: boolean;
  remeasurements?: readonly RemeasurementRequestDto[];
  partnerRequest?: PartnerRequestDto | null;
  tailorName?: string;
}): OrderWorkflowDto {
  const { order, assignment } = input;
  const requests = input.remeasurements ?? [];
  const items: ItemMeasurementView[] = order.items.map((item) => {
    const { versions, draft } = versionsOf(input.records, order.id, item.id);
    const latest = versions.at(-1) ?? null;
    return {
      orderItemId: item.id,
      articleId: item.articleId,
      articleName: item.articleName,
      fabricName: item.fabricName ?? null,
      colorName: item.colorName ?? null,
      imageUrl: item.imageUrl,
      quantity: item.quantity,
      status: itemStatus(latest, draft, assignment, openRemeasurement(requests, order.id, item.id)),
      versions,
      latest,
      draft: input.includeDrafts ? draft : null,
      method: input.choices.find((c) => c.tailorOrderId === order.id && c.orderItemId === item.id)?.method ?? null,
    };
  });
  const submitted = input.records.filter((r) => r.tailorOrderId === order.id && r.submittedAt);
  const approvals = items.map((i) => (i.latest?.status === 'approved' ? i.latest.review.at : null));
  const at = (s: TailorOrderStatus) => order.statusHistory.find((h) => h.status === s)?.at ?? null;
  const lastAt = (s: TailorOrderStatus) => order.statusHistory.filter((h) => h.status === s).at(-1)?.at ?? null;
  const reason = order.rejection ? input.lookups?.rejectReasons.find((r) => r.code === order.rejection!.reasonCode) : undefined;
  return {
    tailorOrderId: order.id,
    orderId: order.orderId,
    orderNumber: order.orderNumber,
    tailorId: order.tailorId,
    tailorName: input.tailorName ?? '',
    orderStatus: order.status,
    measurementStatus: orderMeasurementStatus(items),
    stitchingStatus: stitchingStatusOf(order.status),
    canStartStitching: stitchingEligibility(order.status, items).eligible,
    assignment,
    partnerRequest: input.partnerRequest ?? null,
    alteration: order.status === 'alteration_required' ? (order.alteration ?? null) : null,
    remeasurements: requests.filter((r) => r.tailorOrderId === order.id && (r.status === 'requested' || r.status === 'accepted' || r.status === 'scheduled')),
    items,
    rejection: order.rejection
      ? { reasonCode: order.rejection.reasonCode, reasonLabel: reason?.label ?? order.rejection.reasonCode, note: order.rejection.note, rejectedAt: order.rejection.rejectedAt }
      : null,
    timestamps: {
      placedAt: order.requestedAt,
      acceptedAt: order.acceptedAt,
      declinedAt: order.rejection?.rejectedAt ?? null,
      measurementAssignedAt: assignment?.assignedAt ?? null,
      visitScheduledFor: assignment?.visits.at(-1)?.scheduledAt ?? null,
      measurementSubmittedAt: submitted.map((r) => r.submittedAt!).sort().at(-1) ?? null,
      measurementApprovedAt: approvals.every((a) => !!a) && approvals.length ? approvals.sort().at(-1)! : null,
      stitchingStartedAt: at('in_progress'),
      stitchingCompletedAt: at('stitching_completed'),
      trialScheduledFor: order.trial?.scheduledAt ?? null,
      trialCompletedAt: lastAt('trial_completed'),
      alterationAt: lastAt('alteration_required'),
      readyAt: at('ready'),
      outForDeliveryAt: at('out_for_delivery'),
      expectedDelivery: input.expectedDelivery,
      deliveredAt: order.deliveredAt,
    },
  };
}

/* ------------------------------------------------------------ Progress */

export interface WorkflowStep {
  id: string;
  label: string;
  state: 'done' | 'current' | 'upcoming' | 'cancelled';
  at: string | null;
}

/** How far an order is after stitching started (-1: not started). */
const POST_STITCH_RANK: Partial<Record<TailorOrderStatus, number>> = {
  in_progress: 0,
  stitching_completed: 1,
  trial_scheduled: 2,
  alteration_required: 3,
  trial_completed: 4,
  ready: 5,
  out_for_delivery: 6,
  delivered: 7,
};

/**
 * Order Placed → Tailor Accepted → Staff Assigned → Visit Scheduled → Measurements Submitted
 * → Measurements Approved → Stitching In Progress → Stitching Completed → Trial Pending →
 * Alteration Required (when recorded) → Trial Completed (when held) → Ready for Delivery →
 * Out for Delivery (when used) → Delivered.
 * The customer's progress leaves out Visit Scheduled (the visit time is shown with the staff
 * member instead); Staff Assigned is done as soon as the tailor assigns someone.
 */
export function workflowSteps(w: OrderWorkflowDto, role: 'customer' | 'tailor' = 'tailor'): WorkflowStep[] {
  const t = w.timestamps;
  const declined = w.orderStatus === 'rejected' || w.orderStatus === 'expired';
  const cancelled = w.orderStatus === 'cancelled';
  const reachedOrder = (s: TailorOrderStatus[]) => s.includes(w.orderStatus);
  const rank = POST_STITCH_RANK[w.orderStatus] ?? -1;
  const reusedOnly = w.items.length > 0 && w.items.every((i) => i.latest?.source === 'saved_profile' && i.latest.status === 'approved');
  const raw: { id: string; label: string; done: boolean; at: string | null; skip?: boolean }[] = [
    { id: 'placed', label: 'Order Placed', done: true, at: t.placedAt },
    { id: 'accepted', label: declined ? 'Declined by Tailor' : 'Tailor Accepted', done: !!t.acceptedAt || declined, at: declined ? t.declinedAt : t.acceptedAt },
    { id: 'assigned', label: w.assignment?.method === 'tailor_self' ? 'Tailor Measuring' : 'Staff Assigned', done: !!t.measurementAssignedAt, at: t.measurementAssignedAt, skip: reusedOnly && !t.measurementAssignedAt },
    { id: 'visit', label: 'Visit Scheduled', done: !!t.visitScheduledFor, at: t.visitScheduledFor, skip: role === 'customer' || (reusedOnly && !t.visitScheduledFor) },
    { id: 'submitted', label: reusedOnly ? 'Saved Measurements Reused' : 'Measurements Submitted', done: !!t.measurementSubmittedAt, at: t.measurementSubmittedAt },
    { id: 'approved', label: 'Measurements Approved', done: !!t.measurementApprovedAt, at: t.measurementApprovedAt },
    { id: 'stitching', label: 'Stitching In Progress', done: !!t.stitchingStartedAt, at: t.stitchingStartedAt },
    { id: 'stitched', label: 'Stitching Completed', done: rank >= 1, at: t.stitchingCompletedAt },
    { id: 'trial', label: 'Trial Pending', done: rank >= 3, at: t.trialScheduledFor, skip: !t.trialScheduledFor },
    { id: 'alteration', label: 'Alteration Required', done: !!t.alterationAt && rank !== 3, at: t.alterationAt, skip: !t.alterationAt },
    { id: 'trial_done', label: 'Trial Completed', done: !!t.trialCompletedAt && rank >= 4, at: t.trialCompletedAt, skip: !t.trialScheduledFor || (!t.trialCompletedAt && rank >= 5) },
    { id: 'ready', label: 'Ready for Delivery', done: rank >= 5, at: t.readyAt },
    { id: 'out', label: 'Out for Delivery', done: rank >= 6, at: t.outForDeliveryAt, skip: !t.outForDeliveryAt },
    { id: 'delivered', label: 'Delivered', done: reachedOrder(['delivered']), at: t.deliveredAt },
  ];
  const steps = raw.filter((s) => !s.skip);
  if (declined || cancelled) {
    const stop = declined ? steps.findIndex((s) => s.id === 'accepted') : steps.findIndex((s) => !s.done);
    return steps.slice(0, stop + 1).map((s, i) => ({ id: s.id, label: cancelled && i === stop ? 'Cancelled' : s.label, at: s.at, state: i === stop ? 'cancelled' : 'done' }));
  }
  const firstOpen = steps.findIndex((s) => !s.done);
  return steps.map((s, i) => ({ id: s.id, label: s.label, at: s.done ? s.at : null, state: s.done ? 'done' : i === firstOpen ? 'current' : 'upcoming' }));
}

/** Short line for a list card: what is happening with the measurements / who must act. */
export function workflowHeadline(w: Pick<OrderWorkflowDto, 'orderStatus' | 'measurementStatus' | 'assignment'>, role: 'customer' | 'tailor'): string | null {
  if (w.orderStatus === 'requested') return role === 'customer' ? 'Awaiting tailor acceptance' : 'Accept or decline';
  if (w.orderStatus !== 'accepted') return null;
  return role === 'customer' ? customerMeasurementStatus(w.measurementStatus, w.assignment?.method ?? null).label : `Next: ${MEASUREMENT_STATUS_INFO[w.measurementStatus].tailorNext}`;
}

/* ------------------------------------------------------------ Validation */

export const NOTE_MAX = 300;
export const VISIT_MAX_DAYS_AHEAD = 30;

/** Problems with entered measurements (number and choice fields), keyed by field id or `notes`. */
export function recordInputErrors(template: MeasurementTemplate, input: SaveMeasurementsRequest): Record<string, string> {
  const errors = measurementErrors(numberTemplate(template), { articleId: template.articleId, name: 'Order', unit: input.unit, values: input.values, notes: input.notes ?? '' });
  for (const f of template.fields.filter(isChoiceField)) {
    const v = input.choices?.[f.id] ?? null;
    if (!v) {
      if (f.required) errors[f.id] = `Choose the ${f.label.toLowerCase()}`;
    } else if (!(f.options ?? []).includes(v)) errors[f.id] = 'Choose one of the options';
  }
  if (input.unit !== 'in' && input.unit !== 'cm') errors['unit'] = 'Choose inches or centimetres';
  return errors;
}

/* ---------------------------------------------------- Submission method */

/** At most this many sheet photos (pages) per version. */
export const MEASUREMENT_PHOTOS_MAX = 6;

export const SUBMISSION_METHODS: readonly MeasurementSubmissionMethod[] = ['manual', 'paper_photos', 'manual_with_photos'];

export const SUBMISSION_METHOD_INFO: Record<MeasurementSubmissionMethod, { label: string; short: string; hint: string }> = {
  manual: { label: 'Entered manually', short: 'Enter manually', hint: 'Type each value into the form, using the guide.' },
  paper_photos: { label: 'Photos of the written sheet', short: 'Sheet photos', hint: 'Photograph the paper you wrote the measurements on. Add a photo per page.' },
  manual_with_photos: { label: 'Entered manually + sheet photos', short: 'Both', hint: 'Type the values and add the written sheet as support.' },
};

/** The method of a request (manual entry when not given). */
export function submissionMethodOf(request: Pick<SaveMeasurementsRequest, 'submissionMethod'>): MeasurementSubmissionMethod {
  return request.submissionMethod ?? 'manual';
}

/** The form's values are part of the method (required on submit); a photos-only version has none. */
export function valuesRequired(method: MeasurementSubmissionMethod): boolean {
  return method !== 'paper_photos';
}

/**
 * Problems with the method and photos of a draft or a submission (the values are checked by
 * recordInputErrors). Submitting with photos needs at least one; manual entry sends none.
 */
export function submissionErrors(request: Pick<SaveMeasurementsRequest, 'submissionMethod' | 'photoIds'>, submit: boolean): ApiFieldError[] {
  const method = submissionMethodOf(request);
  const photos = request.photoIds ?? [];
  if (!SUBMISSION_METHODS.includes(method)) return [{ field: 'submissionMethod', message: 'Choose how the measurements are submitted' }];
  if (photos.length > MEASUREMENT_PHOTOS_MAX) return [{ field: 'photos', message: `Add up to ${MEASUREMENT_PHOTOS_MAX} photos` }];
  if (new Set(photos).size !== photos.length) return [{ field: 'photos', message: 'The same photo was added twice' }];
  if (!submit) return [];
  if (method !== 'manual' && !photos.length) return [{ field: 'photos', message: 'Add at least one photo of the written measurements' }];
  if (method === 'manual' && photos.length) return [{ field: 'photos', message: 'Choose "Both" to send the sheet photos with the values' }];
  return [];
}

/** The choice values to store: known options only. */
export function cleanChoices(template: MeasurementTemplate, choices: SaveMeasurementsRequest['choices']): Record<string, string> {
  const clean: Record<string, string> = {};
  for (const f of template.fields.filter(isChoiceField)) {
    const v = choices?.[f.id];
    if (v && (f.options ?? []).includes(v)) clean[f.id] = v;
  }
  return clean;
}

/** A visit must be in the future, within 30 days, and on or before the order's due date. */
export function visitErrors(scheduledAt: string, now: Date, dueDate: string | null, note: string | null): ApiFieldError[] {
  const errors: ApiFieldError[] = [];
  const at = new Date(scheduledAt);
  if (!scheduledAt || Number.isNaN(at.getTime())) errors.push({ field: 'scheduledAt', message: 'Choose the visit date and time' });
  else if (at.getTime() <= now.getTime()) errors.push({ field: 'scheduledAt', message: 'Choose a time in the future' });
  else if (at.getTime() > now.getTime() + VISIT_MAX_DAYS_AHEAD * 86_400_000) errors.push({ field: 'scheduledAt', message: `Choose a time within ${VISIT_MAX_DAYS_AHEAD} days` });
  else if (dueDate && toLocalDateString(at) > dueDate) errors.push({ field: 'scheduledAt', message: 'The visit must be before the delivery date' });
  else if (at.getHours() < 8 || at.getHours() >= 20) errors.push({ field: 'scheduledAt', message: 'Choose a time between 8 AM and 8 PM' });
  if ((note ?? '').length > NOTE_MAX) errors.push({ field: 'note', message: `Use up to ${NOTE_MAX} characters` });
  return errors;
}

/** The tailor's correction request needs a reason the collector can act on. */
export function correctionErrors(input: RequestCorrectionRequest): ApiFieldError[] {
  const reason = (input.reason ?? '').trim();
  if (reason.length < 5) return [{ field: 'reason', message: 'Tell the measurer what to correct (at least 5 characters)' }];
  if (reason.length > NOTE_MAX) return [{ field: 'reason', message: `Use up to ${NOTE_MAX} characters` }];
  return [];
}

/** Why a customer asks for another visit (POST …/reschedule). */
export const RESCHEDULE_REASONS: { code: RescheduleReasonCode; label: string }[] = [
  { code: 'staff_no_show', label: 'Staff did not visit' },
  { code: 'customer_unavailable', label: 'I was not available' },
  { code: 'other', label: 'Other reason' },
];

/**
 * Problems with a reschedule request: a known reason (a description for "Other") and an
 * optional preferred time in the future, within VISIT_MAX_DAYS_AHEAD days.
 */
export function rescheduleErrors(input: RequestRescheduleInput, now: Date): ApiFieldError[] {
  const errors: ApiFieldError[] = [];
  if (!RESCHEDULE_REASONS.some((r) => r.code === input.reasonCode)) errors.push({ field: 'reasonCode', message: 'Choose why the visit needs rescheduling' });
  const reason = (input.reason ?? '').trim();
  if (input.reasonCode === 'other' && reason.length < 5) errors.push({ field: 'reason', message: 'Tell us why (at least 5 characters)' });
  else if (reason.length > NOTE_MAX) errors.push({ field: 'reason', message: `Use up to ${NOTE_MAX} characters` });
  if (input.preferredVisitAt) {
    const at = Date.parse(input.preferredVisitAt);
    if (!Number.isFinite(at)) errors.push({ field: 'preferredVisitAt', message: 'Choose a valid date and time' });
    else if (at <= now.getTime()) errors.push({ field: 'preferredVisitAt', message: 'Choose a time in the future' });
    else if (at > now.getTime() + VISIT_MAX_DAYS_AHEAD * 86_400_000) errors.push({ field: 'preferredVisitAt', message: `Choose a time within ${VISIT_MAX_DAYS_AHEAD} days` });
  }
  return errors;
}

/** A preferred visit time on a correction request (optional): in the future, within VISIT_MAX_DAYS_AHEAD days. */
export function preferredVisitErrors(preferredVisitAt: string | null | undefined, now: Date): ApiFieldError[] {
  if (!preferredVisitAt) return [];
  return rescheduleErrors({ reasonCode: 'other', reason: 'n/a — time only', preferredVisitAt }, now).filter((e) => e.field === 'preferredVisitAt');
}

/* ---------------------------------------------------- Saved measurements */

/**
 * The customer's saved sets that can be reused for an item: same article, and
 * every required field of the current template present and within range.
 */
export function compatibleProfiles(profiles: readonly MeasurementProfile[], template: MeasurementTemplate | null): MeasurementProfile[] {
  if (!template) return [];
  const numbers = numberTemplate(template);
  return profiles
    .filter((p) => p.articleId === template.articleId)
    .filter((p) => Object.keys(measurementErrors(numbers, { articleId: p.articleId, name: p.name || 'Saved', unit: p.unit, values: p.values, notes: '' })).length === 0)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

/* ------------------------------------------------------------- Display */

export interface MeasurementRowView {
  id: string;
  label: string;
  group: string;
  /** e.g. "40 in", "Regular" */
  value: string;
  required: boolean;
}

function formatValue(record: Pick<OrderMeasurementRecordDto, 'values' | 'choices' | 'unit'>, id: string): string | null {
  if (record.choices?.[id] !== undefined) return record.choices[id];
  const v = record.values[id];
  return v === undefined ? null : `${Number.isInteger(v) ? v : v.toFixed(1)} ${MEASUREMENT_UNIT_LABEL[record.unit]}`;
}

/** The record's values labelled in template order (fields the template no longer has come last). */
export function measurementRowsOf(record: Pick<OrderMeasurementRecordDto, 'values' | 'choices' | 'unit'>, template: MeasurementTemplate | null): MeasurementRowView[] {
  const fields = template?.fields ?? [];
  const rows: MeasurementRowView[] = [];
  for (const f of fields) {
    const value = formatValue(record, f.id);
    if (value !== null) rows.push({ id: f.id, label: f.label, group: f.group ?? 'Measurements', value, required: f.required });
  }
  const known = new Set(fields.map((f) => f.id));
  for (const id of [...Object.keys(record.values), ...Object.keys(record.choices ?? {})].filter((k) => !known.has(k))) {
    rows.push({ id, label: id, group: 'Other', value: formatValue(record, id)!, required: false });
  }
  return rows;
}

export interface DiffRow {
  id: string;
  label: string;
  before: string | null;
  after: string | null;
  changed: boolean;
}

/** Field-by-field comparison of two versions (values in each record's own unit). */
export function versionDiff(
  previous: Pick<OrderMeasurementRecordDto, 'values' | 'choices' | 'unit'> | null,
  next: Pick<OrderMeasurementRecordDto, 'values' | 'choices' | 'unit'>,
  template: MeasurementTemplate | null
): DiffRow[] {
  const ids = new Set([...(template?.fields.map((f) => f.id) ?? []), ...Object.keys(next.values), ...Object.keys(next.choices ?? {})]);
  if (previous) for (const id of [...Object.keys(previous.values), ...Object.keys(previous.choices ?? {})]) ids.add(id);
  return [...ids]
    .map((id) => {
      const field = template?.fields.find((f) => f.id === id);
      const before = previous ? formatValue(previous, id) : null;
      const after = formatValue(next, id);
      return { id, label: field?.label ?? id, before, after, changed: !!previous && before !== after };
    })
    .filter((r) => r.before !== null || r.after !== null);
}

/* ------------------------------------------------------------- Delivery */

/**
 * Expected delivery date (yyyy-MM-dd) of a tailor order, from the tailor's workload,
 * working days and the articles' stitching hours (the checkout scheduler), starting
 * when stitching can start:
 * - stitching underway → the promised due date;
 * - measurements approved → from today;
 * - otherwise → after the visit (or today) plus `measurementLeadWorkingDays`.
 * Never earlier than the promised due date; null once delivered or closed.
 */
export function expectedDeliveryFor(
  order: Pick<TailorOrderDto, 'status' | 'dueDate' | 'tailorId' | 'items'>,
  progress: { approved: boolean; visitAt: string | null },
  ctx: SchedulingContext
): string | null {
  if (['delivered', 'rejected', 'expired', 'cancelled'].includes(order.status)) return null;
  if (order.status !== 'requested' && order.status !== 'accepted') return order.dueDate;
  let start = ctx.today;
  if (!progress.approved) {
    const visitDay = progress.visitAt ? toLocalDateString(new Date(progress.visitAt)) : ctx.today;
    const from = visitDay > ctx.today ? visitDay : ctx.today;
    start = addBusinessDays(from, ctx.settings.measurementLeadWorkingDays ?? 2, ctx.calendar, ctx.settings.maxSchedulingDays) ?? from;
  }
  const jobs = order.items.map((i) => ({ cartItemId: i.id, tailorId: order.tailorId, articleId: i.articleId, quantity: i.quantity }));
  const dates = [...estimateDeliveries(jobs, { ...ctx, today: start }).values()].map((e) => e.deliveryDate);
  if (!dates.length || dates.some((d) => !d)) return order.dueDate;
  const estimate = (dates as string[]).sort().at(-1)!;
  return estimate > order.dueDate ? estimate : order.dueDate;
}

/* --------------------------------------------------------------- Visits */

/** The current visit when it is still to happen (scheduled / confirmed / in progress). */
export function openVisit(assignment: Pick<MeasurementAssignmentDto, 'visits'> | null): MeasurementVisitDto | null {
  const visit = assignment?.visits.at(-1) ?? null;
  return visit && (visit.status === 'scheduled' || visit.status === 'confirmed' || visit.status === 'in_progress') ? visit : null;
}

/**
 * The assignment with a new visit (a still-open earlier visit is cancelled, i.e. rescheduled).
 * The visit is for a correction when the latest version of any item asks for one.
 */
export function withVisit(
  assignment: MeasurementAssignmentDto,
  records: readonly OrderMeasurementRecordDto[],
  scheduledAt: string,
  note: string | null,
  scheduledBy: MeasurementVisitDto['scheduledBy'],
  at: string
): MeasurementAssignmentDto {
  const latestByItem = new Map<string, OrderMeasurementRecordDto>();
  for (const r of records.filter((x) => x.tailorOrderId === assignment.tailorOrderId && x.status !== 'draft').sort((a, b) => a.version - b.version)) {
    latestByItem.set(r.orderItemId, r);
  }
  const correction = [...latestByItem.values()].some((r) => r.status === 'correction_requested');
  const visits = assignment.visits.map((v) => (v.status === 'scheduled' || v.status === 'confirmed' ? { ...v, status: 'cancelled' as const } : v));
  const visit: MeasurementVisitDto = {
    id: `mvis_${assignment.id.replace(/^masg_/, '')}_${visits.length + 1}`,
    scheduledAt: new Date(scheduledAt).toISOString(),
    status: 'scheduled',
    purpose: correction ? 'correction' : 'initial',
    note: note?.trim() || null,
    scheduledBy,
    confirmedAt: null,
    startedAt: null,
    completedAt: null,
    createdAt: at,
  };
  return { ...assignment, status: 'visit_scheduled', visits: [...visits, visit], updatedAt: at };
}

/* ------------------------------------------------------------ Collector */

/** "Ravi Kumar", "Kavita Singh through MeasureRight Services", "your tailor". */
export function collectorText(record: Pick<OrderMeasurementRecordDto, 'source' | 'collectedBy'>): string {
  if (record.source === 'saved_profile') return 'your saved measurements';
  const c = record.collectedBy;
  if (c.role === 'tailor') return `${c.name} (your tailor)`;
  return c.partnerName ? `${c.name} through ${c.partnerName}` : c.name;
}

export const METHOD_LABEL: Record<MeasurementAssignmentDto['method'], string> = {
  tailor_self: 'Tailor measures',
  tailor_staff: 'Tailor staff',
  partner: 'Measurement company',
};
