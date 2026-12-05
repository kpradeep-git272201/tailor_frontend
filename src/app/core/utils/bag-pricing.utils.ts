import { BagBillBreakdown, BagItemPricing, ResolvedStitchingPrice, TailorPricing } from '../models/bag-pricing.models';
import { ArticleStitchingStandard } from '../models/stitching-schedule.models';
import { BagCharges, BagLine } from '../models/bag.models';
import { TailorAssignment } from '../models/tailor-assignment.models';

/**
 * Pure pricing helpers for the shopping bag. Every money formula of the bag
 * lives here once; ShoppingBagPricingService and the fabric-only totals in
 * bag.utils both use them.
 *
 * Amounts are major units (₹) in and out; the arithmetic runs on integer
 * minor units (paise) so sums and products stay exact.
 */

/** ₹ → paise (integer). Non-finite or negative amounts count as 0. */
export function toMinorUnits(amount: number): number {
  return Number.isFinite(amount) && amount > 0 ? Math.round(amount * 100) : 0;
}

/** paise → ₹ */
export function fromMinorUnits(minor: number): number {
  return minor / 100;
}

/** A finite, non-negative number. */
const isValidAmount = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0;

/** Exact sum of amounts. */
export function sumAmounts(amounts: readonly number[]): number {
  return fromMinorUnits(amounts.reduce((sum, a) => sum + toMinorUnits(a), 0));
}

/** unit price × quantity, exactly. A quantity below 0 counts as 0. */
function multiply(unitPrice: number, quantity: number): number {
  return fromMinorUnits(toMinorUnits(unitPrice) * Math.max(0, Math.floor(quantity)));
}

/** Fabric Total = Fabric Unit Price × Quantity */
export function calculateFabricTotal(fabricUnitPrice: number, quantity: number): number {
  return multiply(fabricUnitPrice, quantity);
}

/** Stitching Total = Stitching Price × Quantity (0 without a price). */
export function calculateStitchingTotal(stitchingUnitPrice: number | null, quantity: number): number {
  return stitchingUnitPrice === null ? 0 : multiply(stitchingUnitPrice, quantity);
}

/** Item Total = Fabric Total + Stitching Total */
export function calculateItemTotal(fabricTotal: number, stitchingTotal: number): number {
  return sumAmounts([fabricTotal, stitchingTotal]);
}

/**
 * Grand Total = item totals + delivery + handling. Charges apply only when
 * something is billed, so an empty bill is 0.
 */
export function calculateGrandTotal(itemTotals: readonly number[], charges: BagCharges): number {
  if (!itemTotals.length) return 0;
  return sumAmounts([...itemTotals, charges.deliveryCharge, charges.handlingCharge]);
}

/** Active pricing record of a tailor for an article, or undefined. */
export function findTailorPricing(
  pricing: readonly TailorPricing[],
  tailorId: string,
  articleId: string
): TailorPricing | undefined {
  return pricing.find(
    (p) =>
      p.isActive &&
      p.tailorId === tailorId &&
      p.articleId === articleId &&
      isValidAmount(p.stitchingPrice)
  );
}

/** Stitching price for one piece, or null when the tailor has no active price for the article. */
export function findStitchingPrice(pricing: readonly TailorPricing[], tailorId: string, articleId: string): number | null {
  return findTailorPricing(pricing, tailorId, articleId)?.stitchingPrice ?? null;
}

/** Active, valid stitching standard (master record) of an article, or undefined. */
export function findStitchingStandard(
  standards: readonly ArticleStitchingStandard[],
  articleId: string
): ArticleStitchingStandard | undefined {
  return standards.find((s) => s.isActive && s.articleId === articleId);
}

/**
 * The stitching price a tailor charges for one piece of an article:
 * 1. the tailor's active price record → source `tailor`;
 * 2. the tailor has a record for the article, but none is active → null
 *    (the tailor does not stitch it; never fall back to another price);
 * 3. the tailor has no record for the article → the article's active standard
 *    price, source `standard`;
 * 4. no standard either → null.
 */
export function resolveStitchingPrice(
  pricing: readonly TailorPricing[],
  standards: readonly ArticleStitchingStandard[],
  tailorId: string,
  articleId: string
): ResolvedStitchingPrice | null {
  const own = findTailorPricing(pricing, tailorId, articleId);
  if (own) return { price: own.stitchingPrice, source: 'tailor' };
  if (pricing.some((p) => p.tailorId === tailorId && p.articleId === articleId)) return null;
  const standard = findStitchingStandard(standards, articleId);
  return standard && isValidAmount(standard.standardStitchingPrice)
    ? { price: standard.standardStitchingPrice, source: 'standard' }
    : null;
}

/** Price breakdown of one confirmed line with its (optional) assignment. */
export function priceBagItem(
  line: Pick<BagLine, 'entryId' | 'articleId' | 'quantity' | 'unitPrice'> & { articleId: string },
  assignment: Pick<TailorAssignment, 'tailorId'> | undefined,
  pricing: readonly TailorPricing[],
  standards: readonly ArticleStitchingStandard[]
): BagItemPricing {
  const fabricTotal = calculateFabricTotal(line.unitPrice, line.quantity);
  const tailorId = assignment?.tailorId ?? null;
  const resolved = tailorId ? resolveStitchingPrice(pricing, standards, tailorId, line.articleId) : null;
  const stitchingUnitPrice = resolved?.price ?? null;
  const stitchingTotal = calculateStitchingTotal(stitchingUnitPrice, line.quantity);
  return {
    cartItemId: line.entryId,
    articleId: line.articleId,
    quantity: line.quantity,
    fabricUnitPrice: line.unitPrice,
    fabricTotal,
    tailorId,
    stitchingUnitPrice,
    stitchingPriceSource: resolved?.source ?? null,
    stitchingTotal,
    itemTotal: calculateItemTotal(fabricTotal, stitchingTotal),
    stitchingStatus: !tailorId ? 'unassigned' : stitchingUnitPrice === null ? 'unavailable' : 'priced',
  };
}

/**
 * Full bill: confirmed lines only (pending lines have no article and are not
 * billed). Assignments are matched to lines by cartItemId; assignments of
 * lines that are not in `lines` are ignored.
 */
export function buildBillBreakdown(
  lines: readonly BagLine[],
  assignments: readonly Pick<TailorAssignment, 'cartItemId' | 'tailorId'>[],
  pricing: readonly TailorPricing[],
  standards: readonly ArticleStitchingStandard[],
  charges: BagCharges
): BagBillBreakdown {
  const byLine = new Map(assignments.map((a) => [a.cartItemId, a]));
  const items = lines
    .filter((l): l is BagLine & { articleId: string } => l.selectionStatus === 'confirmed' && l.articleId !== null)
    .map((l) => priceBagItem(l, byLine.get(l.entryId), pricing, standards));
  const count = (status: BagItemPricing['stitchingStatus']) => items.filter((i) => i.stitchingStatus === status).length;
  const hasItems = items.length > 0;
  return {
    currency: charges.currency,
    items,
    itemCount: items.reduce((sum, i) => sum + i.quantity, 0),
    fabricTotal: sumAmounts(items.map((i) => i.fabricTotal)),
    stitchingTotal: sumAmounts(items.map((i) => i.stitchingTotal)),
    stitchedLineCount: count('priced'),
    unassignedLineCount: count('unassigned'),
    unavailableLineCount: count('unavailable'),
    deliveryCharge: hasItems ? charges.deliveryCharge : 0,
    handlingCharge: hasItems ? charges.handlingCharge : 0,
    grandTotal: calculateGrandTotal(items.map((i) => i.itemTotal), charges),
  };
}
