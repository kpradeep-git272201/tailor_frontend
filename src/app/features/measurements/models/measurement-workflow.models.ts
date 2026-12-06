import { MeasurementUnit } from '../../customer/models/account.models';
import { TailorOrderAddressDto, TailorOrderStatus } from '../../tailor/models/tailor-portal.models';

/**
 * Order measurement workflow — API contracts of /api/v1/measurements/* (customer),
 * /api/v1/tailor/orders/{id}/measurement-* (tailor) and /api/v1/staff/* (measurement staff).
 * Mock fixtures: src/assets/mock-api/measurements. See API_CONTRACTS.md › Measurement workflow.
 *
 * Entities (one table each on the server):
 * - MeasurementStaffDto        — people a tailor sends to take measurements
 * - MeasurementAssignmentDto   — a tailor order handed to one staff member, with its visits
 * - OrderMeasurementRecordDto  — one version of the measurements of one order item;
 *                                versions are never overwritten, the customer's approval is on each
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
 * approval_pending → correction_requested → (new visit / new version) → approval_pending.
 */
export type MeasurementStatus =
  | 'pending'
  | 'staff_assigned'
  | 'visit_scheduled'
  | 'in_progress'
  | 'approval_pending'
  | 'correction_requested'
  | 'approved';

/** Stitching, independent of acceptance and measurements. */
export type StitchingStatus = 'not_started' | 'in_progress' | 'trial' | 'ready' | 'out_for_delivery' | 'delivered' | 'cancelled';

/* ---------------------------------------------------------------- Staff */

/** GET /tailor/staff — measurement staff working for the tailor (a third party sub-role). */
export interface MeasurementStaffDto {
  id: string;
  tailorId: string;
  /** The staff member's app account (role `staff`). */
  userId: string;
  name: string;
  phoneNumber: string;
  isActive: boolean;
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

/** A tailor order handed to a staff member to measure (one active assignment per order). */
export interface MeasurementAssignmentDto {
  id: string;
  tailorOrderId: string;
  orderId: string;
  orderNumber: string;
  tailorId: string;
  staffId: string;
  staffName: string;
  staffPhone: string;
  status: AssignmentStatus;
  /** Visits, oldest first; the last one is the current one. */
  visits: MeasurementVisitDto[];
  assignedAt: string;
  createdAt: string;
  updatedAt: string;
}

/* -------------------------------------------------------------- Records */

/**
 * - `draft`                — saved by the staff member, not submitted (only staff/tailor see it)
 * - `approval_pending`     — submitted; the customer has to approve it
 * - `correction_requested` — the customer asked for changes; a new version follows
 * - `approved`             — the customer approved it (or confirmed reusing saved measurements)
 */
export type MeasurementRecordStatus = 'draft' | 'approval_pending' | 'correction_requested' | 'approved';

export interface CustomerApprovalDto {
  status: 'pending' | 'approved' | 'correction_requested';
  /** When the customer approved or asked for a correction. */
  at: string | null;
  /** Why a correction is needed. */
  reason: string | null;
  /** Values the customer says are right (field id → value in the record's unit), when given. */
  requestedValues: Record<string, number> | null;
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
  collectedBy: { staffId: string | null; name: string; role: 'staff' | 'customer' };
  /** The customer's saved set it was copied from (source `saved_profile`); that set is never changed. */
  savedProfileId: string | null;
  unit: MeasurementUnit;
  /** Number fields: field id → value in `unit`. */
  values: Record<string, number>;
  /** Choice fields: field id → option. */
  choices: Record<string, string>;
  notes: string;
  submittedAt: string | null;
  customerApproval: CustomerApprovalDto;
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

/* ---------------------------------------------------------------- Views */

/** One order item with its measurement versions (newest last) and derived status. */
export interface ItemMeasurementView {
  orderItemId: string;
  articleId: string;
  articleName: string;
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
  trialScheduledFor: string | null;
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
  orderStatus: TailorOrderStatus;
  measurementStatus: MeasurementStatus;
  stitchingStatus: StitchingStatus;
  /** True when every item's latest version is approved. */
  canStartStitching: boolean;
  assignment: MeasurementAssignmentDto | null;
  items: ItemMeasurementView[];
  rejection: { reasonCode: string; reasonLabel: string; note: string | null; rejectedAt: string } | null;
  timestamps: WorkflowTimestamps;
}

/** What a staff member sees of an assignment: the visit, the customer contact and the items — no prices or other orders. */
export interface StaffAssignmentDto {
  assignment: MeasurementAssignmentDto;
  customer: { name: string; phoneNumber: string };
  address: TailorOrderAddressDto;
  /** Promised delivery date of the order, yyyy-MM-dd. */
  dueDate: string;
  orderStatus: TailorOrderStatus;
  items: ItemMeasurementView[];
}

/* ------------------------------------------------------------- Requests */

/** POST /tailor/orders/{id}/measurement-assignment */
export interface AssignStaffRequest {
  staffId: string;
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
}

/** POST /measurements/records/{id}/correction */
export interface RequestCorrectionRequest {
  reason: string;
  requestedValues: Record<string, number> | null;
}

/** POST /measurements/orders/{tailorOrderId}/items/{itemId}/method */
export interface ChooseMethodRequest {
  method: 'saved' | 'visit';
  /** Required for `saved`: the customer's saved set to reuse. */
  savedProfileId: string | null;
}
