import { TailorPricing } from '../../shopping-bag/models/bag-pricing.models';
import { DeliveryEstimate, ScheduleJob, SchedulingContext, TailorQuote } from '../models/stitching-schedule.models';
import {
  AssignedTailorView,
  AutoAssignRules,
  TailorAssignment,
  TailorAssignmentMode,
} from '../models/tailor-assignment.models';
import { Tailor } from '../models/tailor.models';
import { calculateStitchingTotal, resolveStitchingPrice, sumAmounts } from '../../shopping-bag/utils/bag-pricing.utils';
import { estimateDeliveries, stitchableJobs } from './delivery-schedule.utils';

/** Pure helpers for card-wise tailor assignment. They never mutate their inputs. */

/** Preferred tailor for an article, from the auto-assign rules. */
export function autoAssignTailorId(articleId: string, rules: AutoAssignRules): string {
  return rules.rules.find((r) => r.articleId === articleId)?.tailorId ?? rules.defaultTailorId;
}

/** A bag line Auto Assign has to place. */
export interface AutoAssignLine {
  cartItemId: string;
  articleId: string;
  quantity: number;
}

/**
 * Auto Assign: picks a tailor for each line, in the given order.
 *
 * A tailor is eligible for a line when they are in the directory, can price
 * the article (own price, or standard price when they have no record; see
 * resolveStitchingPrice) and can deliver it (capacity, accepting orders,
 * within the scheduling horizon).
 * - The rule's preferred tailor is used when eligible.
 * - Otherwise the eligible tailor with the earliest delivery date wins; then
 *   the lower stitching price; then directory order.
 * - Lines no tailor is eligible for are left out.
 * Each pick joins that tailor's queue, so later lines see the extra workload.
 *
 * @param queued jobs of lines that keep their tailor, in queue order.
 */
export function chooseAutoAssignTailors(
  lines: readonly AutoAssignLine[],
  rules: AutoAssignRules,
  tailorIds: readonly string[],
  queued: readonly ScheduleJob[],
  pricing: readonly TailorPricing[],
  ctx: SchedulingContext
): { cartItemId: string; tailorId: string }[] {
  const jobs = stitchableJobs(queued, pricing, ctx.standards);
  const picks: { cartItemId: string; tailorId: string }[] = [];
  for (const line of lines) {
    const preferred = autoAssignTailorId(line.articleId, rules);
    const candidates = [...new Set([preferred, ...tailorIds])].filter((id) => tailorIds.includes(id));
    const options = candidates
      .map((tailorId, order) => {
        const price = resolveStitchingPrice(pricing, ctx.standards, tailorId, line.articleId)?.price ?? null;
        const job: ScheduleJob = { ...line, tailorId };
        const deliveryDate = price === null ? null : estimateDeliveries([...jobs, job], ctx).get(line.cartItemId)?.deliveryDate ?? null;
        return { tailorId, order, price, deliveryDate, job };
      })
      .filter((o): o is typeof o & { price: number; deliveryDate: string } => o.price !== null && o.deliveryDate !== null);
    const best =
      options.find((o) => o.tailorId === preferred) ??
      [...options].sort((a, b) => a.deliveryDate.localeCompare(b.deliveryDate) || a.price - b.price || a.order - b.order)[0];
    if (!best) continue;
    jobs.push(best.job);
    picks.push({ cartItemId: line.cartItemId, tailorId: best.tailorId });
  }
  return picks;
}

/**
 * What booking `tailorId` for `lines` would cost (stitching only) and when the
 * lines would be delivered. The lines join the end of the tailor's queue, after
 * `queued` (jobs of lines that keep their tailor). Lines the tailor does not
 * stitch are counted in `unpricedCount` and left out of the queue and the date.
 */
export function quoteTailor(
  tailorId: string,
  lines: readonly AutoAssignLine[],
  queued: readonly ScheduleJob[],
  pricing: readonly TailorPricing[],
  ctx: SchedulingContext
): TailorQuote {
  const prices = lines.map((line) => ({ line, resolved: resolveStitchingPrice(pricing, ctx.standards, tailorId, line.articleId) }));
  const priced = prices.filter((p) => p.resolved).map((p) => ({ ...p.line, tailorId }));
  const estimates = estimateDeliveries([...stitchableJobs(queued, pricing, ctx.standards), ...priced], ctx);
  const dates = priced.map((job) => estimates.get(job.cartItemId)?.deliveryDate ?? null);
  return {
    tailorId,
    lineCount: lines.length,
    stitchingTotal: sumAmounts(prices.map(({ line, resolved }) => calculateStitchingTotal(resolved?.price ?? null, line.quantity))),
    standardRateCount: prices.filter((p) => p.resolved?.source === 'standard').length,
    unpricedCount: prices.filter((p) => !p.resolved).length,
    deliveryDate: dates.length && dates.every((d) => d !== null) ? [...(dates as string[])].sort().at(-1)! : null,
  };
}

/** Creates one assignment per cart item. */
export function createAssignments(
  items: readonly { cartItemId: string; tailorId: string }[],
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

/**
 * Joins assignments with tailor profiles and delivery estimates, keyed by
 * cartItemId. Assignments of unknown tailors are left out.
 */
export function buildAssignedTailorViews(
  assignments: readonly TailorAssignment[],
  tailors: readonly Tailor[],
  estimates: ReadonlyMap<string, DeliveryEstimate>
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
      contactNumber: tailor.contactLabel || undefined,
      contactHref: tailor.contactNumber ? `tel:${tailor.contactNumber}` : undefined,
      mode: a.mode,
      status: a.status,
      statusLabel: `Assigned · ${MODE_LABEL[a.mode]}`,
      tentativeDeliveryDate: estimates.get(a.cartItemId)?.deliveryDate ?? null,
    });
  }
  return views;
}
