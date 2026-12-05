/**
 * Shopping bag models.
 *
 * A bag entry stores only references and the user's choices
 * (fabric id, colour variant id, article id, quantity). Names, prices,
 * images and colours are looked up from the catalog when the bag is shown,
 * so product master data is never copied into the bag.
 */

/** Highest quantity of one item in the bag. */
export const MAX_BAG_QUANTITY = 10;

/**
 * `pending`   — a card created by "Add More Item" that has no article yet.
 *               It is shown in the bag but is not part of the bill and is not saved.
 * `confirmed` — an article is selected; the line is billed and saved.
 */
export type BagSelectionStatus = 'pending' | 'confirmed';

/**
 * One bag line. A confirmed line is unique per fabric + colour variant + article:
 * the same fabric and colour can be stitched into several articles
 * (Linen Shirt, Linen Pant…), but never the same article twice.
 */
export interface BagEntry {
  /** Stable, opaque id of the line. */
  id: string;
  fabricId: string;
  variantId: string;
  /** Article to stitch from the fabric; `null` while the line is pending. */
  articleId: string | null;
  quantity: number;
  /** ISO timestamp of when the line was created. */
  addedAt: string;
}

/** Bill settings in rupees (bag/bag-charges.json sends paise: BagChargesDto). */
export interface BagCharges {
  currency: string;
  deliveryCharge: number;
  handlingCharge: number;
}

export interface BagVariantOption {
  id: string;
  colorName?: string;
  image: string;
}

/** An article in a line's Article dropdown. */
export interface BagArticleOption {
  id: string;
  name: string;
  /** Already chosen on another line of the same fabric + colour. */
  disabled: boolean;
}

/** A bag entry resolved against the catalog, ready to display. */
export interface BagLine {
  entryId: string;
  fabricId: string;
  variantId: string;
  /** Selected article; `null` for a pending line. */
  articleId: string | null;
  articleName: string;
  /** The article the fabric is listed under (used to open its details page). */
  fabricArticleId: string;
  selectionStatus: BagSelectionStatus;
  categoryId: string;
  categoryName: string;
  name: string;
  colorName?: string;
  image: string;
  imageAlt: string;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
  /** All colour options of this fabric, for switching colour in the bag. */
  variants: BagVariantOption[];
  /** Articles for the dropdown; ones used by other lines of this fabric + colour are disabled. */
  articleOptions: BagArticleOption[];
  /** Whether another article can still be added for this fabric + colour. */
  canAddMore: boolean;
}

export interface BagGroup {
  categoryId: string;
  categoryName: string;
  lines: BagLine[];
}

/**
 * Fabric-only bill of the confirmed lines (no stitching charges).
 * The full bill with stitching is BagBillBreakdown (ShoppingBagPricingService).
 */
export interface BagTotals {
  /** Sum of quantities of confirmed lines. */
  itemCount: number;
  itemTotal: number;
  deliveryCharge: number;
  handlingCharge: number;
  grandTotal: number;
}

export interface BagView {
  /** All lines, pending ones included, in bag order. */
  lines: BagLine[];
  /** Lines grouped by fabric category, in the order they were added. */
  groups: BagGroup[];
  totals: BagTotals;
}
