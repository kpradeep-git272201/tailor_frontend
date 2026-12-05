import { Injectable, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { BehaviorSubject, Observable, forkJoin, map, switchMap, take } from 'rxjs';
import { BagChargesDto } from '../../../core/api/api.dto';
import { BagCharges, BagEntry, BagView } from '../models/bag.models';
import { toBagCharges } from '../../../core/api/api-mappers';
import {
  BagItemKey,
  addToEntries,
  buildBagView,
  changeEntryVariant,
  clampQuantity,
  findItem,
  insertPendingAfter,
  isConfirmed,
  restoreEntry,
  selectEntryArticle,
} from '../utils/bag.utils';
import { MockDataService } from '../../../core/mock/mock-data.service';
import { ArticleService } from '../../products/services/article.service';
import { FabricService } from '../../products/services/fabric.service';
import { FabricCategoryService } from '../../products/services/fabric-category.service';

const EMPTY_CHARGES: BagChargesDto = { currency: 'INR', deliveryChargeMinor: 0, handlingChargeMinor: 0 };

/** A line saved before articles were selectable per line (no `articleId`). */
interface LegacyEntry {
  fabricId: string;
  variantId: string;
  quantity: number;
  addedAt: string;
}

/**
 * ShoppingBagService — the user's bag. All bag rules live here (and in the
 * pure helpers in bag.utils); pages only call these methods.
 *
 * - Confirmed lines ({ fabricId, variantId, articleId, quantity }) are kept in
 *   localStorage so the bag survives refreshes.
 * - "Add More Item" creates a pending line (same fabric + colour, no article).
 *   Pending lines are not billed and not saved; selecting an article confirms them.
 * - An article can be chosen only once per fabric + colour.
 *
 * Future Cart API: replace `readStorage`/`writeStorage` with
 *   GET /api/v1/cart, POST /api/v1/cart/items, PATCH/DELETE /api/v1/cart/items/{id}
 * Pending lines stay client-side. The public methods and the BagView shape stay the same.
 */
@Injectable({
  providedIn: 'root',
})
export class ShoppingBagService {
  public static readonly STORAGE_KEY = 'tailor_app_bag';

  private readonly mockData = inject(MockDataService);
  private readonly articleService = inject(ArticleService);
  private readonly fabricService = inject(FabricService);
  private readonly categoryService = inject(FabricCategoryService);
  private readonly chargesPath = 'bag/bag-charges.json';
  private idSeq = 0;

  private readonly entries$ = new BehaviorSubject<BagEntry[]>([]);

  /** Current entries (references only), pending lines included. */
  public readonly entries = toSignal(this.entries$, { requireSync: true });
  /** Entries as a stream: emits on every change (quantity, article, colour, add/remove). */
  public readonly entryChanges$: Observable<BagEntry[]> = this.entries$.asObservable();

  /** Total quantity of confirmed lines, e.g. for the Cart tab badge. */
  public readonly itemCount = computed(() =>
    this.entries().reduce((sum, e) => (isConfirmed(e) ? sum + e.quantity : sum), 0)
  );

  constructor() {
    const { entries, legacy } = this.readStorage();
    this.entries$.next(entries);
    if (legacy.length) this.adoptLegacy(legacy);
  }

  /** Bag lines resolved against the catalog plus the bill; re-emits on every bag change. */
  public getBagView(): Observable<BagView> {
    return forkJoin({
      articles: this.articleService.getArticles(),
      categories: this.categoryService.getCategories(),
      fabrics: this.fabricService.getFabrics(),
      variantsByFabric: this.fabricService.getVariantsByFabric(),
      charges: this.getCharges(),
    }).pipe(switchMap((catalog) => this.entries$.pipe(map((entries) => buildBagView(entries, catalog)))));
  }

  public getCharges(): Observable<BagCharges> {
    return this.mockData.load<BagChargesDto>(this.chargesPath, EMPTY_CHARGES).pipe(map(toBagCharges));
  }

  /**
   * Adds a fabric in a colour, to be stitched as `articleId`. The same
   * fabric + colour + article again increases its quantity. Returns the line id.
   */
  public addItem(fabricId: string, variantId: string, articleId: string, quantity = 1): string {
    const key: BagItemKey = { fabricId, variantId, articleId };
    const next = addToEntries(this.entries$.value, key, quantity, new Date().toISOString(), this.newId());
    this.commit(next);
    return findItem(next, key)!.id;
  }

  /** Quantity of fabric + colour + article that is already in the bag (0 if none). */
  public quantityOf(fabricId: string, variantId: string, articleId: string): number {
    return findItem(this.entries(), { fabricId, variantId, articleId })?.quantity ?? 0;
  }

  /**
   * "Add More Item": adds a pending line directly below `entryId` with the same
   * fabric and colour, no article and quantity 1. Returns its id, or null when
   * the line does not exist.
   */
  public addMoreItem(entryId: string): string | null {
    if (!this.find(entryId)) return null;
    const id = this.newId();
    this.commit(insertPendingAfter(this.entries$.value, entryId, id, new Date().toISOString()));
    return id;
  }

  /**
   * Selects the article of a line (confirming it) or clears it with `null`
   * (making it pending again, so it leaves the bill). Returns false, and
   * changes nothing, when the article is already used on another line of
   * the same fabric + colour.
   */
  public selectArticle(entryId: string, articleId: string | null): boolean {
    const next = selectEntryArticle(this.entries$.value, entryId, articleId);
    if (!next) return false;
    this.commit(next);
    return true;
  }

  /** Sets a quantity, kept between 1 and MAX_BAG_QUANTITY. Use `removeItem` to delete. */
  public setQuantity(entryId: string, quantity: number): void {
    this.commit(this.entries$.value.map((e) => (e.id === entryId ? { ...e, quantity: clampQuantity(quantity) } : e)));
  }

  public increment(entryId: string): void {
    const entry = this.find(entryId);
    if (entry) this.setQuantity(entryId, entry.quantity + 1);
  }

  public decrement(entryId: string): void {
    const entry = this.find(entryId);
    if (entry) this.setQuantity(entryId, entry.quantity - 1);
  }

  public changeVariant(entryId: string, variantId: string): void {
    this.commit(changeEntryVariant(this.entries$.value, entryId, variantId));
  }

  /** Removes a line and returns it with its position, so the UI can offer Undo. */
  public removeItem(entryId: string): { entry: BagEntry; index: number } | null {
    const index = this.entries$.value.findIndex((e) => e.id === entryId);
    if (index < 0) return null;
    const entry = this.entries$.value[index];
    this.commit(this.entries$.value.filter((e) => e.id !== entryId));
    return { entry, index };
  }

  /** Puts a removed line back (Undo). Merges into a line that has since taken its article. */
  public restoreItem(entry: BagEntry, index: number): void {
    this.commit(restoreEntry(this.entries$.value, entry, index));
  }

  public clear(): void {
    this.commit([]);
  }

  private find(entryId: string): BagEntry | undefined {
    return this.entries$.value.find((e) => e.id === entryId);
  }

  private newId(): string {
    return `bag_${Date.now().toString(36)}_${(++this.idSeq).toString(36)}`;
  }

  private commit(entries: BagEntry[]): void {
    this.entries$.next(entries);
    this.writeStorage(entries);
  }

  /**
   * Lines saved before per-line articles existed meant "the fabric's own
   * article". Look that up once and convert them to confirmed lines.
   */
  private adoptLegacy(legacy: LegacyEntry[]): void {
    this.fabricService
      .getFabrics()
      .pipe(take(1))
      .subscribe((fabrics) => {
        let next = this.entries$.value;
        for (const old of legacy) {
          const fabric = fabrics.find((f) => f.id === old.fabricId);
          if (!fabric) continue;
          const key = { fabricId: old.fabricId, variantId: old.variantId, articleId: fabric.articleId };
          next = addToEntries(next, key, old.quantity, old.addedAt, this.newId());
        }
        this.commit(next);
      });
  }

  private readStorage(): { entries: BagEntry[]; legacy: LegacyEntry[] } {
    const entries: BagEntry[] = [];
    const legacy: LegacyEntry[] = [];
    try {
      const raw = localStorage.getItem(ShoppingBagService.STORAGE_KEY);
      const parsed: unknown = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(parsed)) return { entries, legacy };
      for (const e of parsed) {
        const valid =
          !!e &&
          typeof e.id === 'string' &&
          typeof e.fabricId === 'string' &&
          typeof e.variantId === 'string' &&
          typeof e.quantity === 'number';
        if (!valid) continue;
        const quantity = clampQuantity(e.quantity);
        const addedAt = typeof e.addedAt === 'string' ? e.addedAt : '';
        if (typeof e.articleId === 'string') {
          entries.push({ id: e.id, fabricId: e.fabricId, variantId: e.variantId, articleId: e.articleId, quantity, addedAt });
        } else if (!('articleId' in e)) {
          legacy.push({ fabricId: e.fabricId, variantId: e.variantId, quantity, addedAt });
        }
      }
    } catch {
      // Unreadable storage: start with an empty bag.
    }
    return { entries, legacy };
  }

  /** Saves confirmed lines only; pending "Add More Item" cards are temporary. */
  private writeStorage(entries: BagEntry[]): void {
    try {
      localStorage.setItem(ShoppingBagService.STORAGE_KEY, JSON.stringify(entries.filter(isConfirmed)));
    } catch {
      // Storage full or unavailable (private mode): the bag still works for this session.
    }
  }
}
