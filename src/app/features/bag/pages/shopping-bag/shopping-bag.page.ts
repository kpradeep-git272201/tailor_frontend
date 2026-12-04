import { Component, ElementRef, Injector, OnDestroy, afterNextRender, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { DecimalPipe } from '@angular/common';
import { IonContent, IonRouterOutlet, NavController } from '@ionic/angular';
import { ShoppingBagService } from '../../../../core/services/shopping-bag.service';
import { BagEntry, BagLine, BagVariantOption, MAX_BAG_QUANTITY } from '../../../../core/models/bag.models';

/** How long the "Removed · Undo" bar stays visible. */
const UNDO_TIMEOUT_MS = 4000;

/**
 * Shopping Bag — /bag
 *
 * Shows the bag resolved by ShoppingBagService (items grouped by fabric,
 * article, quantity, colour, bill). "Add More Item" adds a pending card below
 * a line for another article of the same fabric; it joins the bill once an
 * article is selected. All bag logic lives in the service; this page only
 * forwards user actions and navigates.
 */
@Component({
  selector: 'app-shopping-bag',
  templateUrl: './shopping-bag.page.html',
  styleUrls: ['./shopping-bag.page.scss'],
  standalone: true,
  imports: [IonContent, DecimalPipe],
})
export class ShoppingBagPage implements OnDestroy {
  private readonly bag = inject(ShoppingBagService);
  private readonly navCtrl = inject(NavController);
  private readonly outlet = inject(IonRouterOutlet, { optional: true });
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  public readonly maxQuantity = MAX_BAG_QUANTITY;
  public readonly view = toSignal(this.bag.getBagView(), { initialValue: null });
  public readonly isLoading = computed(() => this.view() === null);
  public readonly isEmpty = computed(() => (this.view()?.lines.length ?? 0) === 0);

  /** Last removed line, for Undo. */
  public readonly lastRemoved = signal<{ entry: BagEntry; index: number; name: string } | null>(null);
  private undoTimer?: ReturnType<typeof setTimeout>;

  public ngOnDestroy(): void {
    clearTimeout(this.undoTimer);
  }

  public onIncrement(line: BagLine): void {
    this.bag.increment(line.entryId);
  }

  public onDecrement(line: BagLine): void {
    this.bag.decrement(line.entryId);
  }

  /** Adds a pending card (same fabric and colour, no article) below this line and focuses its Article field. */
  public onAddMore(line: BagLine): void {
    const id = this.bag.addMoreItem(line.entryId);
    if (!id) return;
    afterNextRender(
      () => this.host.nativeElement.querySelector<HTMLSelectElement>(`[data-entry-id="${id}"] .article-select`)?.focus(),
      { injector: this.injector }
    );
  }

  /** Selecting an article confirms the line (it joins the bill); the empty option makes it pending again. */
  public onSelectArticle(line: BagLine, event: Event): void {
    const select = event.target as HTMLSelectElement;
    const accepted = this.bag.selectArticle(line.entryId, select.value || null);
    if (!accepted) {
      // Already used on another line of this fabric + colour: keep the previous choice.
      select.value = line.articleId ?? '';
    }
  }

  public onChangeVariant(line: BagLine, variant: BagVariantOption): void {
    this.bag.changeVariant(line.entryId, variant.id);
  }

  public onRemove(line: BagLine): void {
    const removed = this.bag.removeItem(line.entryId);
    // Pending cards were never in the bill: remove them without an Undo prompt.
    if (!removed || line.selectionStatus === 'pending') return;
    clearTimeout(this.undoTimer);
    this.lastRemoved.set({ ...removed, name: line.articleName ? `${line.name} · ${line.articleName}` : line.name });
    this.undoTimer = setTimeout(() => this.lastRemoved.set(null), UNDO_TIMEOUT_MS);
  }

  public onUndoRemove(): void {
    const removed = this.lastRemoved();
    if (!removed) return;
    this.bag.restoreItem(removed.entry, removed.index);
    this.lastRemoved.set(null);
    clearTimeout(this.undoTimer);
  }

  public onOpenItem(line: BagLine): void {
    this.navCtrl.navigateForward(['/articles', line.fabricArticleId, 'fabrics', line.fabricId]);
  }

  public onBack(): void {
    if (this.outlet?.canGoBack()) {
      this.navCtrl.back();
    } else {
      this.navCtrl.navigateBack('/home');
    }
  }

  public onContinueShopping(): void {
    this.navCtrl.navigateBack('/home');
  }

  /** Existing Tailors page: choose who stitches the order. */
  public onBookTailor(): void {
    this.navCtrl.navigateForward('/tailors');
  }

  /**
   * Entry point for automatic tailor assignment. For now it opens the existing
   * Tailors page with `?assign=auto`; the assignment itself (and its API) is
   * not implemented yet, so that page can read this flag when it is.
   */
  public onAutoAssignTailor(): void {
    this.navCtrl.navigateForward(['/tailors'], { queryParams: { assign: 'auto' } });
  }

  public onImageError(event: Event): void {
    const img = event.target as HTMLImageElement;
    const fallback = 'assets/images/articles/shirt_front.png';
    if (!img.src.includes(fallback)) {
      img.src = fallback;
    }
  }
}
