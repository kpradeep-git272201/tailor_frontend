import { Article } from '../../products/models/article.models';
import {
  BagArticleOption,
  BagCharges,
  BagEntry,
  BagGroup,
  BagLine,
  BagTotals,
  BagView,
  MAX_BAG_QUANTITY,
} from '../models/bag.models';
import { Fabric, FabricCategory, FabricVariantView } from '../../products/models/fabric.models';
import { calculateFabricTotal, calculateGrandTotal, sumAmounts } from './bag-pricing.utils';

/**
 * Pure bag helpers. They never mutate their inputs.
 *
 * Rules:
 * - A line is `confirmed` once it has an article, `pending` while `articleId` is null.
 * - Confirmed lines are unique per fabric + colour variant + article.
 * - Only confirmed lines are billed.
 */

/** What identifies a bag item. */
export interface BagItemKey {
  fabricId: string;
  variantId: string;
  articleId: string;
}

export function clampQuantity(quantity: number): number {
  if (!Number.isFinite(quantity)) return 1;
  return Math.min(Math.max(Math.round(quantity), 1), MAX_BAG_QUANTITY);
}

export function isConfirmed(entry: BagEntry): entry is BagEntry & { articleId: string } {
  return entry.articleId !== null;
}

function sameFabricAndColour(a: Pick<BagEntry, 'fabricId' | 'variantId'>, b: Pick<BagEntry, 'fabricId' | 'variantId'>): boolean {
  return a.fabricId === b.fabricId && a.variantId === b.variantId;
}

/** The confirmed line for fabric + colour + article, if there is one. */
export function findItem(entries: readonly BagEntry[], key: BagItemKey, exceptEntryId?: string): BagEntry | undefined {
  return entries.find(
    (e) => e.id !== exceptEntryId && isConfirmed(e) && sameFabricAndColour(e, key) && e.articleId === key.articleId
  );
}

/** Articles already chosen on other lines of the same fabric + colour. */
export function takenArticleIds(
  entries: readonly BagEntry[],
  fabricId: string,
  variantId: string,
  exceptEntryId?: string
): Set<string> {
  const taken = new Set<string>();
  for (const e of entries) {
    if (e.id !== exceptEntryId && isConfirmed(e) && sameFabricAndColour(e, { fabricId, variantId })) {
      taken.add(e.articleId);
    }
  }
  return taken;
}

/**
 * Adds `quantity` of an item. If that fabric + colour + article is already
 * in the bag, its quantity is increased instead of adding a duplicate line.
 */
export function addToEntries(
  entries: readonly BagEntry[],
  key: BagItemKey,
  quantity: number,
  now: string,
  newId: string
): BagEntry[] {
  const existing = findItem(entries, key);
  if (existing) {
    return entries.map((e) => (e.id === existing.id ? { ...e, quantity: clampQuantity(e.quantity + quantity) } : e));
  }
  return [...entries, { id: newId, ...key, quantity: clampQuantity(quantity), addedAt: now }];
}

/**
 * "Add More Item": inserts a pending line (same fabric and colour, no article,
 * quantity 1) directly below `parentId`. Returns the entries unchanged when
 * the parent does not exist.
 */
export function insertPendingAfter(entries: readonly BagEntry[], parentId: string, newId: string, now: string): BagEntry[] {
  const index = entries.findIndex((e) => e.id === parentId);
  if (index < 0) return [...entries];
  const parent = entries[index];
  const pending: BagEntry = {
    id: newId,
    fabricId: parent.fabricId,
    variantId: parent.variantId,
    articleId: null,
    quantity: 1,
    addedAt: now,
  };
  return [...entries.slice(0, index + 1), pending, ...entries.slice(index + 1)];
}

/**
 * Selects (or clears, with `null`) the article of a line.
 * Returns `null` when the article is already used on another line of the
 * same fabric + colour, so duplicates can never be created.
 */
export function selectEntryArticle(entries: readonly BagEntry[], entryId: string, articleId: string | null): BagEntry[] | null {
  const entry = entries.find((e) => e.id === entryId);
  if (!entry) return null;
  if (articleId !== null && takenArticleIds(entries, entry.fabricId, entry.variantId, entryId).has(articleId)) {
    return null;
  }
  return entries.map((e) => (e.id === entryId ? { ...e, articleId } : e));
}

/**
 * Switches a line to another colour. A confirmed line merges into an
 * existing line of that colour and article, if there is one.
 */
export function changeEntryVariant(entries: readonly BagEntry[], entryId: string, variantId: string): BagEntry[] {
  const entry = entries.find((e) => e.id === entryId);
  if (!entry || entry.variantId === variantId) return [...entries];
  const target = isConfirmed(entry)
    ? findItem(entries, { fabricId: entry.fabricId, variantId, articleId: entry.articleId }, entryId)
    : undefined;
  if (target) {
    return entries
      .filter((e) => e.id !== entryId)
      .map((e) => (e.id === target.id ? { ...e, quantity: clampQuantity(e.quantity + entry.quantity) } : e));
  }
  return entries.map((e) => (e.id === entryId ? { ...e, variantId } : e));
}

/**
 * Puts a removed line back at its old position (Undo). If its article has
 * been used again in the meantime, the quantity is merged into that line.
 */
export function restoreEntry(entries: readonly BagEntry[], entry: BagEntry, index: number): BagEntry[] {
  if (entries.some((e) => e.id === entry.id)) return [...entries];
  const duplicate = isConfirmed(entry) ? findItem(entries, entry) : undefined;
  if (duplicate) {
    return entries.map((e) => (e.id === duplicate.id ? { ...e, quantity: clampQuantity(e.quantity + entry.quantity) } : e));
  }
  const next = [...entries];
  next.splice(Math.min(index, next.length), 0, entry);
  return next;
}

/**
 * Fabric-only bill of the confirmed lines (no stitching). Pending lines are
 * ignored; nothing is charged for an empty bill. The full bill with tailor
 * stitching charges is ShoppingBagPricingService.getBillBreakdown(); both use
 * the formulas in bag-pricing.utils.
 */
export function calculateBagTotals(lines: readonly BagLine[], charges: BagCharges): BagTotals {
  const billed = lines.filter((l) => l.selectionStatus === 'confirmed');
  const itemCount = billed.reduce((sum, l) => sum + l.quantity, 0);
  const itemTotal = sumAmounts(billed.map((l) => l.lineTotal));
  const hasItems = billed.length > 0;
  const deliveryCharge = hasItems ? charges.deliveryCharge : 0;
  const handlingCharge = hasItems ? charges.handlingCharge : 0;
  return { itemCount, itemTotal, deliveryCharge, handlingCharge, grandTotal: calculateGrandTotal(billed.map((l) => l.lineTotal), charges) };
}

export interface BagCatalog {
  articles: Article[];
  categories: FabricCategory[];
  fabrics: Fabric[];
  variantsByFabric: Map<string, FabricVariantView[]>;
  charges: BagCharges;
}

/**
 * Resolves entries against the catalog. Entries whose fabric, colour or
 * selected article no longer exists in the catalog are left out of the view.
 */
export function buildBagView(entries: readonly BagEntry[], catalog: BagCatalog): BagView {
  const fabrics = new Map(catalog.fabrics.map((f) => [f.id, f]));
  const articles = new Map(catalog.articles.map((a) => [a.id, a]));
  const categories = new Map(catalog.categories.map((c) => [c.id, c]));

  const lines: BagLine[] = [];
  for (const entry of entries) {
    const fabric = fabrics.get(entry.fabricId);
    const variants = catalog.variantsByFabric.get(entry.fabricId) ?? [];
    const variant = variants.find((v) => v.id === entry.variantId);
    const article = entry.articleId === null ? undefined : articles.get(entry.articleId);
    if (!fabric || !variant || (entry.articleId !== null && !article)) continue;

    // Only articles that offer the fabric's category can be stitched from it.
    const compatible = catalog.articles.filter((a) => a.categoryIds.includes(fabric.categoryId));
    const taken = takenArticleIds(entries, entry.fabricId, entry.variantId, entry.id);
    const pendingSiblings = entries.filter(
      (e) => e.id !== entry.id && e.articleId === null && sameFabricAndColour(e, entry)
    ).length;
    // Articles still free for this fabric + colour once other confirmed lines,
    // this line itself and the open pending cards each take one.
    const takenCompatible = compatible.filter((a) => taken.has(a.id)).length;
    const freeArticles = compatible.length - takenCompatible - 1 - pendingSiblings;

    const cover = variant.images[0];
    const unitPrice = fabric.price;
    lines.push({
      entryId: entry.id,
      fabricId: fabric.id,
      variantId: variant.id,
      articleId: entry.articleId,
      articleName: article?.name ?? '',
      fabricArticleId: fabric.articleId,
      selectionStatus: entry.articleId === null ? 'pending' : 'confirmed',
      categoryId: fabric.categoryId,
      categoryName: categories.get(fabric.categoryId)?.name ?? fabric.categoryId,
      name: fabric.name,
      colorName: variant.colorName,
      image: cover?.url ?? '',
      imageAlt: cover?.alt ?? fabric.name,
      unitPrice,
      quantity: entry.quantity,
      lineTotal: calculateFabricTotal(unitPrice, entry.quantity),
      variants: variants.map((v) => ({ id: v.id, colorName: v.colorName, image: v.images[0]?.url ?? '' })),
      articleOptions: articleOptionsFor(compatible, article, taken),
      canAddMore: freeArticles > 0,
    });
  }

  const groups: BagGroup[] = [];
  for (const line of lines) {
    let group = groups.find((g) => g.categoryId === line.categoryId);
    if (!group) {
      group = { categoryId: line.categoryId, categoryName: line.categoryName, lines: [] };
      groups.push(group);
    }
    group.lines.push(line);
  }

  return { lines, groups, totals: calculateBagTotals(lines, catalog.charges) };
}

/**
 * The Article dropdown: articles that offer the fabric's category, plus the
 * line's own article if an older bag saved one that is no longer compatible
 * (so the line still shows what it is). Articles used by other lines are disabled.
 */
function articleOptionsFor(
  compatible: readonly Article[],
  current: Article | undefined,
  taken: ReadonlySet<string>
): BagArticleOption[] {
  const list = current && !compatible.includes(current) ? [...compatible, current] : compatible;
  return list.map((a) => ({ id: a.id, name: a.name, disabled: taken.has(a.id) }));
}
