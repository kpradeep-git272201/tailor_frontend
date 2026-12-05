import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { distinctUntilChanged, map, switchMap, tap } from 'rxjs';
import {
  IonContent,
  IonThumbnail,
  IonIcon,
  IonGrid,
  IonRow,
  IonCol,
  IonCard,
  IonCardHeader,
  IonCardTitle,
  NavController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { checkmarkCircle } from 'ionicons/icons';
import { ArticleService } from '../../../../core/services/article.service';
import { FabricService } from '../../../../core/services/fabric.service';
import { ShoppingBagService } from '../../../../core/services/shopping-bag.service';
import { Article } from '../../../../core/models/article.models';
import { FabricCategory, FabricListItem } from '../../../../core/models/fabric.models';
import { fabricHeroAnimation } from '../../../../shared/animations/fabric-hero.animation';
import {
  parseIdList,
  searchFabrics,
  serializeIdList,
  toggleInSet,
} from '../../../../core/utils/fabric-filter.utils';

export interface NavTabItem {
  id: string;
  label: string;
  icon: string;
}

/** Query parameter holding the selected fabric category ids, e.g. `?fabric=cotton,linen`. */
const CATEGORY_QUERY_PARAM = 'fabric';

@Component({
  selector: 'app-articles',
  templateUrl: './articles.page.html',
  styleUrls: ['./articles.page.scss'],
  standalone: true,
  imports: [
    IonContent,
    IonThumbnail,
    IonIcon,
    IonGrid,
    IonRow,
    IonCol,
    IonCard,
    IonCardHeader,
    IonCardTitle,
  ],
})
export class ArticlesPage implements OnInit {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly articleService = inject(ArticleService);
  private readonly fabricService = inject(FabricService);
  private readonly navCtrl = inject(NavController);
  public readonly bagCount = inject(ShoppingBagService).itemCount;
  private readonly destroyRef = inject(DestroyRef);

  public readonly article = signal<Article | null>(null);
  public readonly fabricCategories = signal<FabricCategory[]>([]);
  public readonly articleFabrics = signal<FabricListItem[]>([]);
  /** Selected fabric category ids (multi-select; empty = show all). */
  public readonly selectedCategoryIds = signal<ReadonlySet<string>>(new Set());
  public readonly searchQuery = signal<string>('');
  public readonly isLoading = signal<boolean>(true);
  public readonly activeTab = signal<string>('home');

  public readonly tabs: NavTabItem[] = [
    { id: 'home', label: 'Home', icon: 'home' },
    { id: 'tailors', label: 'Tailors', icon: 'scissors' },
    { id: 'fabric', label: 'Fabric', icon: 'shirt' },
    { id: 'order', label: 'Order', icon: 'book' },
    { id: 'cart', label: 'Cart', icon: 'cart' },
    { id: 'menu', label: 'Menu', icon: 'menu' },
  ];

  /**
   * Selection limited to categories this article offers, so a stale id
   * (e.g. from an old URL) cannot empty the list.
   */
  private readonly activeCategoryIds = computed<ReadonlySet<string>>(() => {
    const offered = new Set(this.fabricCategories().map((c) => c.id));
    return new Set([...this.selectedCategoryIds()].filter((id) => offered.has(id)));
  });

  /** Article fabrics after the category filter (OR) and the text search. */
  public readonly filteredFabrics = computed<FabricListItem[]>(() =>
    searchFabrics(
      this.fabricService.filterByCategories(this.articleFabrics(), this.activeCategoryIds()),
      this.searchQuery()
    )
  );

  public readonly hasActiveFilters = computed(
    () => this.activeCategoryIds().size > 0 || this.searchQuery().trim() !== ''
  );

  constructor() {
    addIcons({ checkmarkCircle, 'checkmark-circle': checkmarkCircle });
  }

  public ngOnInit(): void {
    // Article id → load its catalog. Only re-runs when the article changes,
    // never when a filter (query param) changes.
    this.route.paramMap
      .pipe(
        map((params) => params.get('id') ?? ''),
        distinctUntilChanged(),
        tap(() => this.resetForNewArticle()),
        switchMap((id) => this.articleService.getArticleCatalog(id)),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((catalog) => {
        this.article.set(catalog?.article ?? null);
        this.fabricCategories.set(catalog?.categories ?? []);
        this.articleFabrics.set(catalog?.fabrics ?? []);
        this.isLoading.set(false);
      });

    // Keep the selection in sync with the URL (deep links, refresh, back/forward).
    this.route.queryParamMap
      .pipe(
        map((params) => params.get(CATEGORY_QUERY_PARAM)),
        distinctUntilChanged(),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((value) => this.selectedCategoryIds.set(parseIdList(value)));
  }

  public isCategorySelected(category: FabricCategory): boolean {
    return this.activeCategoryIds().has(category.id);
  }

  /** Multi-select toggle: adds the category, or removes it if already selected. */
  public toggleCategory(category: FabricCategory): void {
    this.setSelection(toggleInSet(this.activeCategoryIds(), category.id));
  }

  /** Clears the search text and all selected categories. */
  public onResetFilters(): void {
    this.searchQuery.set('');
    this.setSelection(new Set());
  }

  /**
   * Opens Article Details with a shared-element transition (the card photo
   * flies into the details photo). The filter stays in the URL so going back
   * restores it.
   */
  public onSelectFabric(fabric: FabricListItem): void {
    this.navCtrl.navigateForward(['/articles', fabric.articleId, 'fabrics', fabric.id], {
      queryParamsHandling: 'preserve',
      animation: fabricHeroAnimation,
    });
  }

  public onGoBack(): void {
    this.router.navigate(['/home']);
  }

  public onScrollMaterialsRight(trackEl: HTMLElement): void {
    trackEl.scrollBy({ left: 160, behavior: 'smooth' });
  }

  public onSearchInput(event: Event): void {
    const target = event.target as HTMLInputElement;
    this.searchQuery.set(target.value);
  }

  public onClearSearch(): void {
    this.searchQuery.set('');
  }

  public onImageError(event: Event, fallbackPath: string): void {
    const img = event.target as HTMLImageElement;
    if (img && !img.src.includes(fallbackPath)) {
      img.src = fallbackPath;
    }
  }

  public onSelectTab(tabId: string): void {
    this.activeTab.set(tabId);
    if (tabId === 'home') {
      this.router.navigate(['/home']);
    } else if (tabId === 'tailors') {
      this.router.navigate(['/tailors']);
    } else if (tabId === 'fabric') {
      this.router.navigate(['/fabrics']);
    } else if (tabId === 'order') {
      this.router.navigate(['/orders']);
    } else if (tabId === 'cart') {
      this.router.navigate(['/bag']);
    } else if (tabId === 'menu') {
      this.router.navigate(['/account']);
    }
  }

  /** New article: clear per-article state; selection comes from the URL only. */
  private resetForNewArticle(): void {
    this.isLoading.set(true);
    this.article.set(null);
    this.fabricCategories.set([]);
    this.articleFabrics.set([]);
    this.searchQuery.set('');
    this.selectedCategoryIds.set(
      parseIdList(this.route.snapshot?.queryParamMap.get(CATEGORY_QUERY_PARAM))
    );
  }

  private setSelection(ids: ReadonlySet<string>): void {
    this.selectedCategoryIds.set(ids);
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { [CATEGORY_QUERY_PARAM]: serializeIdList(ids) },
      queryParamsHandling: 'merge',
    });
  }
}
