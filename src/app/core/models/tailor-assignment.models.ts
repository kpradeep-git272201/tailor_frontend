/**
 * Card-wise tailor assignment models.
 *
 * Independent datasets, linked only by ids:
 * - tailors/tailors.json             — tailor profiles (TopRatedTailor, `id` = tailorId)
 * - tailors/tailor-schedules.json    — tentative delivery date per tailor
 * - tailors/auto-assign-rules.json   — which tailor Auto Assign picks per article
 * - assignments (localStorage)       — the user's assignments per bag line (cartItemId)
 *
 * Future API: GET /api/v1/tailors/schedules, POST /api/v1/cart/items/{cartItemId}/tailor
 * (manual) and POST /api/v1/cart/tailor-assignments/auto (auto) return TailorAssignment.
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
  /** ISO date (yyyy-MM-dd) from the tailor's schedule; null when the tailor has none. */
  tentativeDeliveryDate: string | null;
  /** ISO timestamp. */
  assignedAt: string;
}

/** tailors/tailor-schedules.json */
export interface TailorSchedule {
  tailorId: string;
  tentativeDeliveryDate: string;
}

/** tailors/auto-assign-rules.json */
export interface AutoAssignRules {
  /** Tailor used for articles without a rule. */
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
  tentativeDeliveryDate: string | null;
}

/** What is persisted: selected cards and assignments. */
export interface TailorAssignmentState {
  selectedIds: string[];
  assignments: TailorAssignment[];
}
