import { Timestamps } from '../../../models/common.models';

/**
 * Shopping bag pricing models: fabric + tailor stitching charges.
 *
 * Datasets stay independent and are linked only by ids:
 * - tailors/tailor-pricing.json — stitching price per tailor + article (TailorPricing)
 * - articles/article-stitching-master.json — standard price per article, the fallback
 *   when a tailor has no price record (ArticleStitchingStandard)
 * - tailors/tailors.json        — tailor profiles
 * - articles/articles.json      — articles
 * - fabric/fabrics.json         — fabric prices
 * - bag/bag-charges.json        — delivery / handling charges
 *
 * Amounts are in major units (rupees), as in the rest of the app. The JSON/API
 * sends them in paise (`stitchingPriceMinor`, see api.dto.ts) and the services
 * convert them. All arithmetic is done in integer minor units (paise) and converted back once,
 * so totals never pick up floating-point errors.
 *
 * Future API: GET /api/v1/tailors/pricing?tailorId=&articleId= returns TailorPricing,
 * and the cart endpoint can return BagBillBreakdown as-is.
 */

/** One stitching price: what a tailor charges to stitch one piece of an article. */
export interface TailorPricing extends Timestamps {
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
 * - `priced`      — a tailor is assigned and the line has a stitching price (see StitchingPriceSource).
 * - `unassigned`  — no tailor yet: no stitching charge.
 * - `unavailable` — the tailor does not stitch the article (inactive price record), or has no
 *                   price and there is no active standard to fall back on: no charge.
 */
export type StitchingStatus = 'priced' | 'unassigned' | 'unavailable';

/**
 * Where a stitching price comes from:
 * - `tailor`   — the tailor's own active price for the article.
 * - `standard` — the tailor has no price record for the article, so the article's
 *                standard (master) price applies. The bag labels it "Standard rate".
 */
export type StitchingPriceSource = 'tailor' | 'standard';

/** A resolved stitching price for one piece. */
export interface ResolvedStitchingPrice {
  price: number;
  source: StitchingPriceSource;
}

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
  /** Where stitchingUnitPrice comes from; null when not priced. */
  stitchingPriceSource: StitchingPriceSource | null;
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
