import { Component, ElementRef, Injector, OnDestroy, afterNextRender, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { DatePipe, DecimalPipe } from '@angular/common';
import { IonContent, IonRouterOutlet, NavController } from '@ionic/angular';
import { ShoppingBagService } from '../../../../core/services/shopping-bag.service';
import { TailorAssignmentService } from '../../../../core/services/tailor-assignment.service';
import { ShoppingBagPricingService } from '../../../../core/services/shopping-bag-pricing.service';
import { OrderService } from '../../../../core/services/order.service';
import { DeliveryAddressCardComponent } from '../../../../shared/components/delivery-address-card/delivery-address-card.component';
import { BagItemPricing } from '../../../../core/models/bag-pricing.models';
import { BagEntry, BagLine, BagVariantOption, MAX_BAG_QUANTITY } from '../../../../core/models/bag.models';

/** How long the "Removed · Undo" bar stays visible. */
const UNDO_TIMEOUT_MS = 4000;
/** How long a notice (validation / success message) stays visible. */
const NOTICE_TIMEOUT_MS = 3500;

/**
 * Shopping Bag — /bag
 *
 * Shows the bag resolved by ShoppingBagService (items grouped by fabric,
 * article, quantity, colour, bill). "Add More Item" adds a pending card below
 * a line for another article of the same fabric; it joins the bill once an
 * article is selected. Cards can be ticked to book or auto-assign a tailor;
 * the assigned tailor and tentative delivery date are shown in each card.
 * The bill (fabric + the assigned tailors' stitching charges) comes from
 * ShoppingBagPricingService. The delivery address card sits on top
 * (AddressService); Place Order opens the Order Review once OrderService
 * reports nothing blocking (every article has a tailor who prices it and
 * delivers to the address, and the address is complete).
 * All bag and assignment logic lives in the services; this page only
 * forwards user actions and navigates.
 */
@Component({
  selector: 'app-shopping-bag',
  templateUrl: './shopping-bag.page.html',
  styleUrls: ['./shopping-bag.page.scss'],
  standalone: true,
  imports: [IonContent, DecimalPipe, DatePipe, DeliveryAddressCardComponent],
})
export class ShoppingBagPage implements OnDestroy {
  private readonly bag = inject(ShoppingBagService);
  private readonly assignment = inject(TailorAssignmentService);
  private readonly pricing = inject(ShoppingBagPricingService);
  private readonly orderService = inject(OrderService);
  private readonly navCtrl = inject(NavController);
  private readonly outlet = inject(IonRouterOutlet, { optional: true });
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  public readonly maxQuantity = MAX_BAG_QUANTITY;
  public readonly view = toSignal(this.bag.getBagView(), { initialValue: null });
  public readonly isLoading = computed(() => this.view() === null);
  public readonly isEmpty = computed(() => (this.view()?.lines.length ?? 0) === 0);

  /** Ticked cards (eligible ones only). */
  public readonly selectedIds = computed(() => new Set(this.assignment.selectedCartItemIds()));
  public readonly selectedCount = computed(() => this.selectedIds().size);
  /** Assigned tailor per bag line. */
  public readonly assignedTailors = toSignal(this.assignment.getAssignedTailors(), { initialValue: new Map() });

  /** Full bill: fabric + stitching + charges. */
  public readonly bill = toSignal(this.pricing.getBillBreakdown(), { initialValue: null });
  /** Price breakdown per bag line (confirmed lines only). */
  public readonly itemPricing = computed(
    () => new Map<string, BagItemPricing>((this.bill()?.items ?? []).map((item) => [item.cartItemId, item]))
  );

  /** Checkout state for Place Order: what still blocks the order (OrderService). */
  public readonly checkout = toSignal(this.orderService.getCheckoutDraft(), { initialValue: null });
  public readonly canPlaceOrder = computed(() => {
    const c = this.checkout();
    return !!c && !c.issues.length;
  });

  /** Short message in the snackbar: validation (error) or confirmation (success). */
  public readonly notice = signal<{ text: string; tone: 'error' | 'success' } | null>(null);
  private noticeTimer?: ReturnType<typeof setTimeout>;

  /** Last removed line, for Undo. */
  public readonly lastRemoved = signal<{ entry: BagEntry; index: number; name: string } | null>(null);
  private undoTimer?: ReturnType<typeof setTimeout>;

  public ngOnDestroy(): void {
    clearTimeout(this.undoTimer);
    clearTimeout(this.noticeTimer);
  }

  public onToggleSelect(line: BagLine, event: Event): void {
    const checkbox = event.target as HTMLInputElement;
    this.assignment.toggleSelection(line.entryId, checkbox.checked);
    // Keep the box in sync if the service refused (e.g. a pending card).
    checkbox.checked = this.selectedIds().has(line.entryId);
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
    this.notice.set(null);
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

  /** Book Tailor: pick a tailor on the existing Tailors page for the ticked cards. */
  public onBookTailor(): void {
    if (!this.requireSelection()) return;
    this.navCtrl.navigateForward(['/tailors'], { queryParams: { assign: 'manual' } });
  }

  /** Auto Assign: the assignment service picks the tailor for each ticked card. */
  public onAutoAssignTailor(): void {
    if (!this.requireSelection()) return;
    const requested = this.selectedCount();
    this.assignment.autoAssign().subscribe((assigned) => {
      const n = assigned.length;
      if (!n) {
        this.showNotice('No tailor can take the selected articles right now.', 'error');
      } else if (n < requested) {
        this.showNotice(`Tailor assigned to ${n} of ${requested} articles. No tailor can take the rest right now.`, 'error');
      } else {
        this.showNotice(`Tailor assigned to ${n} ${n === 1 ? 'article' : 'articles'}`, 'success');
      }
    });
  }

  /**
   * Place Order: opens the Order Review, or shows what is still missing
   * (a tailor for every article, a tailor who delivers there, the address).
   */
  public onPlaceOrder(): void {
    const checkout = this.checkout();
    if (!checkout) return;
    const issue = checkout.issues[0];
    if (issue) {
      this.showNotice(issue.message, 'error');
      return;
    }
    this.navCtrl.navigateForward('/checkout/review');
  }

  /** Shows the validation message and returns false when no eligible card is ticked. */
  private requireSelection(): boolean {
    if (this.selectedCount() > 0) return true;
    this.showNotice(TailorAssignmentService.NO_SELECTION_MESSAGE, 'error');
    return false;
  }

  private showNotice(text: string, tone: 'error' | 'success'): void {
    clearTimeout(this.noticeTimer);
    this.lastRemoved.set(null);
    this.notice.set({ text, tone });
    this.noticeTimer = setTimeout(() => this.notice.set(null), NOTICE_TIMEOUT_MS);
  }

  public onImageError(event: Event): void {
    const img = event.target as HTMLImageElement;
    const fallback = 'assets/images/articles/shirt_front.png';
    if (!img.src.includes(fallback)) {
      img.src = fallback;
    }
  }
}
