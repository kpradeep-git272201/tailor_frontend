import { EmployerType } from '../../../core/auth/auth.models';
import { MeasurementUnit } from '../../customer/models/account.models';
import { AlterationDto, TailorOrderAddressDto, TailorOrderStatus } from '../../tailor/models/tailor-portal.models';

/**
 * Order measurement workflow — API contracts of /api/v1/measurements/* (customer),
 * /api/v1/tailor/orders/{id}/measurement-* (tailor) and /api/v1/staff/* (measurement staff).
 * Mock fixtures: src/assets/mock-api/measurements. See API_CONTRACTS.md › Measurement workflow.
 *
 * Entities (one table each on the server):
 * - MeasurementStaffDto        — MEASUREMENT_STAFF of a tailor or of a partner company
 * - PartnerCompanyDto          — a third-party measurement company (THIRD_PARTY_COMPANY admin)
 * - PartnerRequestDto          — a tailor asking a partner company to take an order's measurements
 * - MeasurementAssignmentDto   — a measurement job: a tailor order handed to one collector
 *                                (the tailor, a tailor's staff member or a partner's staff member), with its visits
 * - RemeasurementRequestDto    — the customer asking for new measurements; the tailor must accept it
 * - MeasurementStatusEventDto  — audit trail of every measurement status change
 * - MeasurementNotificationDto — measurement notifications per recipient
 * - OrderMeasurementRecordDto  — one version of the measurements of one order item;
 *                                versions are never overwritten, the tailor's review is on each
 * - MeasurementMethodChoiceDto — the customer's choice per item: reuse saved measurements or a new visit
 *
 * Three independent statuses per tailor order: `orderStatus` (TailorOrderStatus),
 * `measurementStatus` (MeasurementStatus, derived from assignment + records) and
 * `stitchingStatus` (StitchingStatus, derived from the order status).
 */

/* ------------------------------------------------------------- Statuses */

/**
 * Where the measurements of an item (or, for an order, of its least advanced item) are.
 * pending → staff_assigned → visit_scheduled → in_progress → approval_pending → approved;
 * approval_pending → correction_requested (re-measurement requested) → remeasurement_accepted
 * (the tailor accepted it) → remeasurement_scheduled (a correction visit) → in_progress →
 * approval_pending (a new version) → approved. The tailor approves, or asks for a correction
 * (approval_pending → correction_requested → the collector submits a new version). Nothing is
 * ever approved automatically, and the customer never approves: they review, read-only.
 *
 * Internal codes of the backend contract: PENDING, ASSIGNED, SCHEDULED, IN_PROGRESS,
 * TAILOR_APPROVAL_PENDING, CORRECTION_REQUIRED, REMEASUREMENT_ACCEPTED,
 * REMEASUREMENT_SCHEDULED, APPROVED (see MEASUREMENT_STATUS_CODE). Each role has its own labels
 * (MEASUREMENT_STATUS_INFO for the tailor, customerMeasurementStatus, staffItemStatus).
 */
export type MeasurementStatus =
  | 'pending'
  | 'staff_assigned'
  | 'visit_scheduled'
  | 'in_progress'
  | 'approval_pending'
  | 'correction_requested'
  | 'remeasurement_accepted'
  | 'remeasurement_scheduled'
  | 'reschedule_requested'
  | 'approved';

/**
 * How an order's measurements are collected. The original tailor stays responsible for the
 * order whichever method is used.
 */
export type MeasurementMethod = 'tailor_self' | 'tailor_staff' | 'partner' | 'saved_profile';

/** Stitching, independent of acceptance and measurements. */
export type StitchingStatus =
  | 'not_started'
  | 'in_progress'
  | 'stitched'
  | 'trial'
  | 'alteration'
  | 'trial_completed'
  | 'ready'
  | 'out_for_delivery'
  | 'delivered'
  | 'cancelled';

/* ---------------------------------------------------------------- Staff */

/**
 * GET /tailor/staff, /partner/staff — a MEASUREMENT_STAFF member. The role and the employer
 * are set by the server from who invited them; nobody can choose them.
 */
export interface MeasurementStaffDto {
  id: string;
  /** Always MEASUREMENT_STAFF (`staff`). */
  role: 'staff';
  employerType: EmployerType;
  /** tailorId (employerType `tailor`) or partnerCompanyId (`partner`). */
  employerId: string;
  /** The staff member's app account; they log in with this mobile number + OTP. */
  userId: string;
  name: string;
  /** +91XXXXXXXXXX */
  phoneNumber: string;
  email: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  /** Set on the tailor's assignment list (GET /tailor/measurement-staff): how busy the staff member is. */
  availability?: StaffAvailabilityDto;
}

export interface StaffAvailabilityDto {
  /** Open measurement jobs (assigned, not completed). */
  openJobs: number;
  /** Upcoming visits (ISO 8601, soonest first, at most 5) — to avoid double booking. */
  upcomingVisits: string[];
}

/** A staff member with their job counts (staff lists). */
export interface StaffMemberSummaryDto extends MeasurementStaffDto {
  openJobs: number;
  completedJobs: number;
}

/** One job of a staff member (Staff details › assigned / completed / history). */
export interface StaffJobDto {
  assignmentId: string;
  tailorOrderId: string;
  orderNumber: string;
  tailorName: string;
  customerName: string;
  status: AssignmentStatus;
  visitAt: string | null;
  assignedAt: string;
  completedAt: string | null;
}

/** GET /tailor/staff/{id}, /partner/staff/{id} */
export interface StaffMemberDetailDto {
  staff: StaffMemberSummaryDto;
  jobs: StaffJobDto[];
}

/* ------------------------------------------------------------- Partners */

/** A third-party measurement company. It never owns the customer's order. */
export interface PartnerCompanyDto {
  id: string;
  name: string;
  /** The THIRD_PARTY_COMPANY admin's account. */
  adminUserId: string;
  contactName: string;
  phoneNumber: string;
  email: string | null;
  city: string;
  /** Cities / areas served. */
  serviceAreas: string[];
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export type PartnerRequestStatus = 'requested' | 'accepted' | 'declined' | 'cancelled' | 'completed';

/** A tailor asking a partner company to take the measurements of one tailor order. */
export interface PartnerRequestDto {
  id: string;
  tailorOrderId: string;
  orderId: string;
  orderNumber: string;
  tailorId: string;
  tailorName: string;
  partnerCompanyId: string;
  partnerName: string;
  /** First measurements, or a re-measurement. */
  purpose: 'initial' | 'correction';
  status: PartnerRequestStatus;
  /** The tailor's visit instructions. */
  note: string | null;
  /** Suggested visit time (ISO 8601). */
  preferredVisitAt: string | null;
  declineReason: string | null;
  /** The job created when the partner assigned a staff member. */
  assignmentId: string | null;
  /** City and area of the visit (the full address is shared with the assigned staff member only). */
  area: string;
  itemCount: number;
  dueDate: string;
  requestedAt: string;
  respondedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/* ---------------------------------------------------------- Assignments */

export type AssignmentStatus = 'assigned' | 'visit_scheduled' | 'in_progress' | 'completed' | 'cancelled';
export type VisitStatus = 'scheduled' | 'confirmed' | 'in_progress' | 'completed' | 'cancelled';

/** One measurement visit at the customer's address. A correction may need another visit. */
export interface MeasurementVisitDto {
  id: string;
  scheduledAt: string;
  status: VisitStatus;
  /** First visit, or a visit to correct submitted measurements. */
  purpose: 'initial' | 'correction';
  note: string | null;
  scheduledBy: 'tailor' | 'staff';
  confirmedAt: string | null;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
}

/**
 * A measurement job: a tailor order handed to one collector (one active job per order).
 * `tailor_self`: the tailor measures (staffId null); `tailor_staff`: the tailor's staff;
 * `partner`: a partner company's staff member, through a PartnerRequestDto.
 */
export interface MeasurementAssignmentDto {
  id: string;
  tailorOrderId: string;
  orderId: string;
  orderNumber: string;
  tailorId: string;
  method: Exclude<MeasurementMethod, 'saved_profile'>;
  /** The collector's employer (the tailor for `tailor_self`). */
  employerType: EmployerType;
  employerId: string;
  /** `partner` only. */
  partnerCompanyId: string | null;
  partnerName: string | null;
  partnerRequestId: string | null;
  /** null for `tailor_self`. */
  staffId: string | null;
  staffName: string;
  staffPhone: string;
  /** The collector's account (for `tailor_self`, the tailor's). */
  collectorUserId: string;
  /** Visit instructions from the tailor (or the partner admin). */
  instructions: string | null;
  status: AssignmentStatus;
  /** Visits, oldest first; the last one is the current one. */
  visits: MeasurementVisitDto[];
  assignedAt: string;
  createdAt: string;
  updatedAt: string;
}

/* -------------------------------------------------------------- Records */

/**
 * - `draft`                — saved by the collector, not submitted (only staff/tailor see it)
 * - `approval_pending`     — submitted; the tailor has to accept it (the customer sees "Under Review")
 * - `correction_requested` — the tailor asked for a correction / re-measurement; a new version follows
 * - `approved`             — the tailor accepted it; only then can stitching start
 */
export type MeasurementRecordStatus = 'draft' | 'approval_pending' | 'correction_requested' | 'approved';

/**
 * The tailor's decision on one version. Only the order's tailor approves or asks for a
 * correction (enforced by the tailor endpoints); the customer only reviews, read-only.
 */
export interface MeasurementReviewDto {
  status: 'pending' | 'approved' | 'correction_requested';
  /** When the tailor approved or asked for a correction. */
  at: string | null;
  /** Why a correction is needed. */
  reason: string | null;
  /** The tailor who decided (null while pending). */
  reviewedBy: { userId: string; tailorId: string; name: string } | null;
}

/**
 * How a version was submitted: values typed into the article's form, photos of the
 * measurements written on paper, or both (typed values with the sheet as support).
 */
export type MeasurementSubmissionMethod = 'manual' | 'paper_photos' | 'manual_with_photos';

/** A photo of a handwritten measurement sheet (an uploaded image: id + URL only, never bytes). */
export interface MeasurementPhotoDto {
  id: string;
  url: string;
}

/** One version of the measurements of one order item. */
export interface OrderMeasurementRecordDto {
  id: string;
  tailorOrderId: string;
  orderId: string;
  orderNumber: string;
  orderItemId: string;
  articleId: string;
  articleName: string;
  /** The template version used: later template changes never alter this record. */
  templateId: string;
  templateVersion: number;
  /** 1, 2, … per order item. A draft carries the version it will get when submitted. */
  version: number;
  status: MeasurementRecordStatus;
  source: 'staff_visit' | 'saved_profile';
  /** How it was collected (`tailor_self`, `tailor_staff`, `partner` or `saved_profile`). */
  method: MeasurementMethod;
  /** Who collected it: role, employer and — for partner staff — the company. */
  collectedBy: {
    staffId: string | null;
    userId: string | null;
    name: string;
    role: 'staff' | 'customer' | 'tailor';
    employerType: EmployerType | null;
    employerId: string | null;
    partnerName: string | null;
  };
  /** The customer's saved set it was copied from (source `saved_profile`); that set is never changed. */
  savedProfileId: string | null;
  unit: MeasurementUnit;
  /** Number fields: field id → value in `unit`. */
  values: Record<string, number>;
  /** Choice fields: field id → option. */
  choices: Record<string, string>;
  notes: string;
  /** Manual values, paper-sheet photos, or both. */
  submissionMethod: MeasurementSubmissionMethod;
  /** Photos of the written measurement sheet (pages in order); empty for manual entry. */
  photos: MeasurementPhotoDto[];
  submittedAt: string | null;
  /** The tailor's acceptance (or correction request) of this version. */
  review: MeasurementReviewDto;
  createdAt: string;
  updatedAt: string;
}

/** The customer's choice for an item: reuse saved measurements, or have them taken at a visit. */
export interface MeasurementMethodChoiceDto {
  /** `${tailorOrderId}:${orderItemId}` */
  id: string;
  tailorOrderId: string;
  orderItemId: string;
  method: 'saved' | 'visit';
  chosenAt: string;
}

/* --------------------------------------------------------- Re-measurement */

/**
 * The customer asks for another measurement visit:
 * - `remeasurement`: a submitted version is wrong (one item, `recordId` set);
 *   requested → accepted (by the tailor) → scheduled (a correction visit or a partner request)
 *   → completed (a new version was submitted);
 * - `reschedule`: the visit did not happen (staff did not come, the customer was not
 *   available) — the whole order, no record; requested → accepted → completed (a new visit
 *   is scheduled).
 * Stitching stays blocked throughout, and the tailor must accept before anything else happens.
 */
export type RemeasurementStatus = 'requested' | 'accepted' | 'scheduled' | 'completed' | 'cancelled';
export type RemeasurementKind = 'remeasurement' | 'reschedule';
export type RescheduleReasonCode = 'staff_no_show' | 'customer_unavailable' | 'other';

export interface RemeasurementRequestDto {
  id: string;
  kind: RemeasurementKind;
  tailorOrderId: string;
  orderId: string;
  orderNumber: string;
  /** null for a reschedule (the visit of the whole order). */
  orderItemId: string | null;
  articleName: string | null;
  /** The version the customer did not approve (null for a reschedule). */
  recordId: string | null;
  recordVersion: number | null;
  /** Why the visit has to be rescheduled (null for a re-measurement). */
  reasonCode: RescheduleReasonCode | null;
  reason: string;
  /** When the customer would like the new visit (optional). */
  preferredVisitAt: string | null;
  customerId: string;
  status: RemeasurementStatus;
  requestedAt: string;
  acceptedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/* ---------------------------------------------------------- Audit trail */

/** One measurement status change (measurements/status-history.json). */
export interface MeasurementStatusEventDto {
  id: string;
  tailorOrderId: string;
  orderItemId: string | null;
  event: MeasurementEventType;
  actor: { userId: string; role: 'customer' | 'tailor' | 'staff' | 'partner'; name: string };
  note: string | null;
  at: string;
}

export type MeasurementEventType =
  | 'collector_assigned'
  | 'partner_requested'
  | 'partner_accepted'
  | 'partner_declined'
  | 'partner_cancelled'
  | 'visit_scheduled'
  | 'visit_started'
  | 'draft_saved'
  | 'submitted'
  | 'approved'
  | 'correction_requested'
  | 'remeasurement_requested'
  | 'remeasurement_accepted'
  | 'reschedule_requested'
  | 'saved_profile_reused';

/* -------------------------------------------------------- Notifications */

export type MeasurementNotificationType =
  | 'order_accepted'
  | 'job_assigned'
  | 'partner_request_received'
  | 'partner_request_accepted'
  | 'partner_request_declined'
  | 'partner_staff_assigned'
  | 'visit_scheduled'
  | 'measurement_submitted'
  | 'approval_pending'
  | 'measurement_approved'
  | 'measurement_correction_requested'
  | 'remeasurement_requested'
  | 'remeasurement_accepted'
  | 'remeasurement_completed'
  | 'reschedule_requested'
  | 'reschedule_accepted';

/** GET /me/notifications/measurements — the app writes the text from `type` and the references. */
export interface MeasurementNotificationDto {
  id: string;
  /** The recipient's account and the role the notification is for. */
  recipientUserId: string;
  recipientRole: 'customer' | 'tailor' | 'staff' | 'partner';
  type: MeasurementNotificationType;
  tailorOrderId: string;
  orderId: string;
  orderNumber: string;
  /** e.g. the staff member, the partner company or the article. */
  subject: string | null;
  createdAt: string;
  readAt: string | null;
}

/* ---------------------------------------------------------------- Views */

/** One order item with its measurement versions (newest last) and derived status. */
export interface ItemMeasurementView {
  orderItemId: string;
  articleId: string;
  articleName: string;
  /** The fabric chosen for the article (order details). */
  fabricName: string | null;
  colorName: string | null;
  imageUrl: string | null;
  quantity: number;
  status: MeasurementStatus;
  /** Submitted versions, oldest first (drafts excluded). */
  versions: OrderMeasurementRecordDto[];
  /** The latest submitted version; null when none yet. */
  latest: OrderMeasurementRecordDto | null;
  /** The staff member's unsubmitted draft (staff / tailor only). */
  draft: OrderMeasurementRecordDto | null;
  method: MeasurementMethodChoiceDto['method'] | null;
}

/** Workflow timestamps of a tailor order (null when the stage was not reached). */
export interface WorkflowTimestamps {
  placedAt: string;
  acceptedAt: string | null;
  declinedAt: string | null;
  measurementAssignedAt: string | null;
  visitScheduledFor: string | null;
  measurementSubmittedAt: string | null;
  measurementApprovedAt: string | null;
  stitchingStartedAt: string | null;
  stitchingCompletedAt: string | null;
  trialScheduledFor: string | null;
  trialCompletedAt: string | null;
  /** The latest time the tailor recorded an alteration after a trial. */
  alterationAt: string | null;
  readyAt: string | null;
  outForDeliveryAt: string | null;
  /** yyyy-MM-dd */
  expectedDelivery: string | null;
  deliveredAt: string | null;
}

/** The measurement workflow of one tailor order, as each role sees it. */
export interface OrderWorkflowDto {
  tailorOrderId: string;
  orderId: string;
  orderNumber: string;
  tailorId: string;
  /** The original tailor, who stays responsible for the order whoever measures. */
  tailorName: string;
  orderStatus: TailorOrderStatus;
  measurementStatus: MeasurementStatus;
  stitchingStatus: StitchingStatus;
  /** True when every item's latest version is approved. */
  canStartStitching: boolean;
  assignment: MeasurementAssignmentDto | null;
  /** The latest request to a partner company (tailor view; null for the customer). */
  partnerRequest: PartnerRequestDto | null;
  /** What the tailor is altering after the trial (while the order is alteration_required). */
  alteration: AlterationDto | null;
  /** Re-measurement requests not completed yet. */
  remeasurements: RemeasurementRequestDto[];
  items: ItemMeasurementView[];
  rejection: { reasonCode: string; reasonLabel: string; note: string | null; rejectedAt: string } | null;
  timestamps: WorkflowTimestamps;
}

/** What a staff member sees of an assignment: the visit, the customer contact and the items — no prices or other orders. */
export interface StaffAssignmentDto {
  assignment: MeasurementAssignmentDto;
  /** The tailor who owns the order (partner staff work for them). */
  tailorName: string;
  customer: { name: string; phoneNumber: string };
  address: TailorOrderAddressDto;
  /** Promised delivery date of the order, yyyy-MM-dd. */
  dueDate: string;
  orderStatus: TailorOrderStatus;
  items: ItemMeasurementView[];
}

/* ------------------------------------------------------------- Requests */

/** POST /tailor/orders/{id}/measurement-assignment (`staffId` null = the tailor measures) */
export interface AssignStaffRequest {
  staffId: string | null;
  /** Optional first visit (ISO 8601). */
  visitAt: string | null;
  note: string | null;
}

/** POST /tailor/orders/{id}/measurement-visits, POST /staff/assignments/{id}/visits */
export interface ScheduleVisitRequest {
  scheduledAt: string;
  note: string | null;
}

/** PUT /staff/assignments/{id}/items/{itemId}/measurements (draft) and …/submit */
export interface SaveMeasurementsRequest {
  unit: MeasurementUnit;
  values: Record<string, number | null>;
  choices: Record<string, string | null>;
  notes: string;
  /** Manual entry (default), paper-sheet photos only, or both. */
  submissionMethod?: MeasurementSubmissionMethod;
  /** Uploaded sheet photos (POST /media/images, purpose `measurement_sheet`), pages in order. */
  photoIds?: string[];
}

/** POST /tailor/orders/{id}/measurements/{recordId}/correction — the tailor asks for new measurements. */
export interface RequestCorrectionRequest {
  reason: string;
}

/** POST /measurements/orders/{tailorOrderId}/reschedule — the measurement visit did not happen. */
export interface RequestRescheduleInput {
  reasonCode: RescheduleReasonCode;
  /** Required for `other` (and up to NOTE_MAX characters). */
  reason: string;
  preferredVisitAt: string | null;
}

/** POST /measurements/orders/{tailorOrderId}/items/{itemId}/method */
export interface ChooseMethodRequest {
  method: 'saved' | 'visit';
  /** Required for `saved`: the customer's saved set to reuse. */
  savedProfileId: string | null;
}

/** POST /tailor/staff, PATCH /tailor/staff/{id} (and /partner/staff). Role and employer are never sent. */
export interface StaffInput {
  name: string;
  /** 10 digits */
  mobileNumber: string;
  email: string | null;
  isActive: boolean;
}

/** POST /tailor/orders/{id}/partner-request */
export interface PartnerRequestInput {
  partnerCompanyId: string;
  note: string | null;
  preferredVisitAt: string | null;
}

/** POST /partner/requests/{id}/decline */
export interface DeclinePartnerRequestInput {
  reason: string;
}

/** POST /partner/requests/{id}/assign */
export interface AssignPartnerStaffInput {
  staffId: string;
  visitAt: string | null;
  note: string | null;
}

/** A job of the partner company (Assigned / Completed jobs, history). */
export interface PartnerJobDto {
  request: PartnerRequestDto;
  assignment: MeasurementAssignmentDto | null;
  /** Items with a submitted version / all items. */
  submittedItems: number;
  totalItems: number;
}

/** GET /partner/dashboard */
export interface PartnerDashboardDto {
  company: PartnerCompanyDto;
  incoming: number;
  active: number;
  completed: number;
  activeStaff: number;
}
