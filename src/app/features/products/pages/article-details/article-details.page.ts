import {
  Component,
  DestroyRef,
  ElementRef,
  OnInit,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { map, switchMap, tap } from 'rxjs';
import { IonContent, NavController } from '@ionic/angular';
import { ArticleService } from '../../services/article.service';
import { ShoppingBagService } from '../../../shopping-bag/services/shopping-bag.service';
import { PendingBagActionService } from '../../../shopping-bag/services/pending-bag-action.service';
import { AuthService } from '../../../../core/auth/auth.service';
import { FabricDetail, FabricImage, FabricVariantView } from '../../models/fabric.models';

const BAG_URL = '/bag';

/**
 * Article Details — /articles/:id/fabrics/:fabricId
 *
 * Shows one fabric of an article: photo gallery, price, colour variants
 * and product details. Data is combined by
 * ArticleService.getFabricDetail from the independent fabric datasets.
 */
@Component({
  selector: 'app-article-details',
  templateUrl: './article-details.page.html',
  styleUrls: ['./article-details.page.scss'],
  standalone: true,
  imports: [IonContent],
})
export class ArticleDetailsPage implements OnInit {
  private readonly navCtrl = inject(NavController);
  private readonly route = inject(ActivatedRoute);
  private readonly articleService = inject(ArticleService);
  private readonly bag = inject(ShoppingBagService);
  private readonly pendingBag = inject(PendingBagActionService);
  private readonly auth = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);

  private readonly gallery = viewChild<ElementRef<HTMLElement>>('gallery');

  public readonly articleId = signal<string>('');
  public readonly fabricId = signal<string>('');
  public readonly detail = signal<FabricDetail | null>(null);
  public readonly isLoading = signal<boolean>(true);
  public readonly selectedVariantId = signal<string | null>(null);
  public readonly activeImageIndex = signal<number>(0);

  // Wishlist is local UI state only — there is no wishlist feature yet.
  public readonly isWishlisted = signal<boolean>(false);
  public readonly shareMessage = signal<string | null>(null);

  public readonly selectedVariant = computed<FabricVariantView | undefined>(() => {
    const variants = this.detail()?.variants ?? [];
    return variants.find((v) => v.id === this.selectedVariantId()) ?? variants[0];
  });

  public readonly images = computed<FabricImage[]>(() => this.selectedVariant()?.images ?? []);

  /** How many of this fabric, in the selected colour, for this article are already in the bag. */
  public readonly quantityInBag = computed(() => {
    const d = this.detail();
    const variant = this.selectedVariant();
    if (!d || !variant) return 0;
    return this.bag.quantityOf(d.fabric.id, variant.id, d.article.id);
  });

  /** Photo currently in view; used by the page transition on the way back. */
  public readonly activeImage = computed<FabricImage | undefined>(
    () => this.images()[this.activeImageIndex()] ?? this.images()[0]
  );

  public ngOnInit(): void {
    this.route.paramMap
      .pipe(
        map((params) => ({
          articleId: params.get('id') ?? '',
          fabricId: params.get('fabricId') ?? '',
        })),
        tap(({ articleId, fabricId }) => {
          this.isLoading.set(true);
          this.articleId.set(articleId);
          this.fabricId.set(fabricId);
          this.detail.set(null);
          this.selectedVariantId.set(null);
          this.activeImageIndex.set(0);
          this.isWishlisted.set(false);
        }),
        switchMap(({ articleId, fabricId }) => this.articleService.getFabricDetail(articleId, fabricId)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((detail) => {
        this.detail.set(detail ?? null);
        this.isLoading.set(false);
      });
  }

  /** Back to the article listing, keeping its category filter. Ionic replays the hero transition in reverse. */
  public onGoBack(): void {
    const articleId = this.detail()?.fabric.articleId ?? this.articleId();
    this.navCtrl.navigateBack(articleId ? ['/articles', articleId] : ['/home'], {
      queryParamsHandling: 'preserve',
    });
  }

  public onSelectVariant(variant: FabricVariantView): void {
    if (variant.id === this.selectedVariant()?.id) return;
    this.selectedVariantId.set(variant.id);
    this.activeImageIndex.set(0);
    this.gallery()?.nativeElement.scrollTo?.({ left: 0 });
  }

  /** Keeps the dots in sync while the user swipes the gallery. */
  public onGalleryScroll(): void {
    const el = this.gallery()?.nativeElement;
    if (!el || el.clientWidth === 0) return;
    const index = Math.round(el.scrollLeft / el.clientWidth);
    if (index !== this.activeImageIndex()) {
      this.activeImageIndex.set(Math.min(Math.max(index, 0), this.images().length - 1));
    }
  }

  public goToImage(index: number): void {
    this.activeImageIndex.set(index);
    const el = this.gallery()?.nativeElement;
    el?.scrollTo?.({ left: index * el.clientWidth, behavior: 'smooth' });
  }

  public toggleWishlist(): void {
    this.isWishlisted.update((v) => !v);
  }

  /**
   * Adds the fabric in the selected colour for this article (same choice again = quantity + 1) and opens the bag.
   * Guests sign in first: the choice is kept and added once they have logged in.
   */
  public onAddToBag(): void {
    const d = this.detail();
    const variant = this.selectedVariant();
    if (!d || !variant) return;
    const item = { fabricId: d.fabric.id, variantId: variant.id, articleId: d.article.id, quantity: 1 };
    if (!this.auth.isAuthenticated()) {
      this.pendingBag.save({ ...item, redirectTo: BAG_URL });
      this.navCtrl.navigateForward('/login');
      return;
    }
    this.bag.addItem(item.fabricId, item.variantId, item.articleId, item.quantity);
    this.navCtrl.navigateForward(BAG_URL);
  }

  /** Native share sheet where available, otherwise copy the link. */
  public async onShare(): Promise<void> {
    const fabric = this.detail()?.fabric;
    if (!fabric) return;
    const url = window.location.href;
    try {
      if (navigator.share) {
        await navigator.share({ title: fabric.name, text: fabric.name, url });
        return;
      }
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(url);
        this.flashShareMessage('Link copied');
        return;
      }
    } catch {
      // Share sheet dismissed or clipboard blocked: nothing to do.
      return;
    }
    this.flashShareMessage('Sharing is not available on this device');
  }

  public onImageError(event: Event): void {
    const img = event.target as HTMLImageElement;
    const fallback = 'assets/images/articles/shirt_front.png';
    if (!img.src.includes(fallback)) {
      img.src = fallback;
    }
  }

  private flashShareMessage(message: string): void {
    this.shareMessage.set(message);
    setTimeout(() => this.shareMessage.set(null), 2000);
  }
}
