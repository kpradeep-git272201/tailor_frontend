import { TopRatedTailor } from '../models/home.models';
import {
  AssignedTailorView,
  AutoAssignRules,
  TailorAssignment,
  TailorAssignmentMode,
  TailorSchedule,
} from '../models/tailor-assignment.models';

/** Pure helpers for card-wise tailor assignment. They never mutate their inputs. */

/** Tailor that Auto Assign uses for an article, from the mock rules (no availability algorithm). */
export function autoAssignTailorId(articleId: string, rules: AutoAssignRules): string {
  return rules.rules.find((r) => r.articleId === articleId)?.tailorId ?? rules.defaultTailorId;
}

/** Creates one assignment per cart item. */
export function createAssignments(
  items: readonly { cartItemId: string; tailorId: string }[],
  schedules: readonly TailorSchedule[],
  mode: TailorAssignmentMode,
  now: string,
  newId: () => string
): TailorAssignment[] {
  return items.map(({ cartItemId, tailorId }) => ({
    id: newId(),
    cartItemId,
    tailorId,
    mode,
    status: 'assigned',
    tentativeDeliveryDate: schedules.find((s) => s.tailorId === tailorId)?.tentativeDeliveryDate ?? null,
    assignedAt: now,
  }));
}

/** Replaces the assignments of the given cart items; other cards keep theirs. */
export function upsertAssignments(
  existing: readonly TailorAssignment[],
  added: readonly TailorAssignment[]
): TailorAssignment[] {
  const replaced = new Set(added.map((a) => a.cartItemId));
  return [...existing.filter((a) => !replaced.has(a.cartItemId)), ...added];
}

const MODE_LABEL: Record<TailorAssignmentMode, string> = { manual: 'Booked', auto: 'Auto' };

/** Joins assignments with tailor profiles, keyed by cartItemId. Assignments of unknown tailors are left out. */
export function buildAssignedTailorViews(
  assignments: readonly TailorAssignment[],
  tailors: readonly TopRatedTailor[]
): Map<string, AssignedTailorView> {
  const byId = new Map(tailors.map((t) => [t.id, t]));
  const views = new Map<string, AssignedTailorView>();
  for (const a of assignments) {
    const tailor = byId.get(a.tailorId);
    if (!tailor) continue;
    views.set(a.cartItemId, {
      assignmentId: a.id,
      cartItemId: a.cartItemId,
      tailorId: a.tailorId,
      tailorName: tailor.name,
      tailorImage: tailor.imageUrl || undefined,
      contactNumber: tailor.contactNumber || undefined,
      contactHref: tailor.contactNumber ? `tel:${tailor.contactNumber.replace(/[^+\d]/g, '')}` : undefined,
      mode: a.mode,
      status: a.status,
      statusLabel: `Assigned · ${MODE_LABEL[a.mode]}`,
      tentativeDeliveryDate: a.tentativeDeliveryDate,
    });
  }
  return views;
}
