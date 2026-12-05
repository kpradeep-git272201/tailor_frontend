/**
 * Card-wise tailor assignment models.
 *
 * Independent datasets, linked only by ids:
 * - tailors/tailors.json             — tailor profiles (Tailor, `id` = tailorId)
 * - tailors/auto-assign-rules.json   — preferred tailor per article for Auto Assign
 * - assignments (localStorage)       — the user's assignments per bag line (cartItemId)
 *
 * The tentative delivery date is not stored on the assignment: it depends on the
 * line's quantity and on the tailor's queue, so it is worked out live from the
 * capacity data (see stitching-schedule.models.ts and DeliveryScheduleService).
 *
 * Future API: PUT /api/v1/cart/items/{cartItemId}/tailor (manual) and
 * POST /api/v1/cart/tailor-assignments/auto (auto) return TailorAssignment.
 */

export type TailorAssignmentMode = 'manual' | 'auto';

/** Lifecycle of an assignment. Only `assigned` exists until the backend confirms bookings. */
export type TailorAssignmentStatus = 'assigned';

/** One tailor assigned to one bag line. */
export interface TailorAssignment {
  /** assignmentId */
  id: string;
  /** Bag line id (BagEntry.id). */
  cartItemId: string;
  tailorId: string;
  mode: TailorAssignmentMode;
  status: TailorAssignmentStatus;
  /** ISO timestamp. Lines assigned to the same tailor are queued in this order. */
  assignedAt: string;
}

/**
 * tailors/auto-assign-rules.json — the preferred tailor per article. Auto Assign
 * uses it when that tailor can price and deliver the article; otherwise it picks
 * the eligible tailor with the earliest delivery (chooseAutoAssignTailors).
 */
export interface AutoAssignRules {
  /** Preferred tailor for articles without a rule. */
  defaultTailorId: string;
  rules: { articleId: string; tailorId: string }[];
}

/** An assignment joined with the tailor profile, ready to show in a bag card. */
export interface AssignedTailorView {
  assignmentId: string;
  cartItemId: string;
  tailorId: string;
  tailorName: string;
  tailorImage?: string;
  contactNumber?: string;
  /** tel: link for the contact number. */
  contactHref?: string;
  mode: TailorAssignmentMode;
  status: TailorAssignmentStatus;
  /** e.g. "Assigned · Auto" */
  statusLabel: string;
  /** yyyy-MM-dd, worked out live; null when the line cannot be scheduled. */
  tentativeDeliveryDate: string | null;
}

/** What is persisted: selected cards and assignments. */
export interface TailorAssignmentState {
  selectedIds: string[];
  assignments: TailorAssignment[];
}
