/**
 * Shopping bag pricing models: fabric + tailor stitching charges.
 *
 * Datasets stay independent and are linked only by ids:
 * - tailors/tailor-pricing.json — stitching price per tailor + article (TailorPricing)
 * - tailors/tailors.json        — tailor profiles
 * - articles/articles.json      — articles
 * - fabric/fabrics.json         — fabric prices
 * - bag/bag-charges.json        — delivery / handling charges
 *
 * Amounts are in major units (rupees), as in the rest of the catalog. All
 * arithmetic is done in integer minor units (paise) and converted back once,
 * so totals never pick up floating-point errors.
 *
 * Future API: GET /api/v1/tailors/pricing?tailorId=&articleId= returns TailorPricing,
 * and the cart endpoint can return BagBillBreakdown as-is.
 */

/** One stitching price: what a tailor charges to stitch one piece of an article. */
export interface TailorPricing {
  id: string;
  tailorId: string;
  articleId: string;
  /** Price for one piece, in major units (₹). */
  stitchingPrice: number;
  /** ISO 4217 code, e.g. "INR". */
  currency: string;
  /** Inactive records are ignored (the tailor does not offer this article right now). */
  isActive: boolean;
}

/**
 * Stitching state of a bag line:
 * - `priced`      — a tailor is assigned and has an active price for the article.
 * - `unassigned`  — no tailor yet: no stitching charge.
 * - `unavailable` — a tailor is assigned but has no active price for the article: no charge.
 */
export type StitchingStatus = 'priced' | 'unassigned' | 'unavailable';

/** Price breakdown of one confirmed bag line. */
export interface BagItemPricing {
  /** Bag line id (BagEntry.id). */
  cartItemId: string;
  articleId: string;
  quantity: number;
  fabricUnitPrice: number;
  /** fabricUnitPrice × quantity */
  fabricTotal: number;
  /** Assigned tailor, or null. */
  tailorId: string | null;
  /** Stitching price for one piece, or null when not priced. */
  stitchingUnitPrice: number | null;
  /** stitchingUnitPrice × quantity (0 when not priced). */
  stitchingTotal: number;
  /** fabricTotal + stitchingTotal */
  itemTotal: number;
  stitchingStatus: StitchingStatus;
}

/** Full bill of the confirmed lines. Pending lines are never billed. */
export interface BagBillBreakdown {
  currency: string;
  items: BagItemPricing[];
  /** Sum of quantities of the billed lines. */
  itemCount: number;
  fabricTotal: number;
  stitchingTotal: number;
  /** Billed lines that have a stitching charge. */
  stitchedLineCount: number;
  /** Billed lines without a tailor. */
  unassignedLineCount: number;
  /** Billed lines whose tailor has no price for the article. */
  unavailableLineCount: number;
  deliveryCharge: number;
  handlingCharge: number;
  /** fabricTotal + stitchingTotal + deliveryCharge + handlingCharge */
  grandTotal: number;
}
