import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router, ActivatedRoute, ParamMap, convertToParamMap } from '@angular/router';
import { BehaviorSubject, of } from 'rxjs';
import { ArticlesPage } from './articles.page';
import { ArticleService } from '../../../../core/services/article.service';
import { NavController } from '@ionic/angular';
import { signal } from '@angular/core';
import { ShoppingBagService } from '../../../../core/services/shopping-bag.service';
import { ArticleCatalog } from '../../../../core/models/article.models';
import { FabricCategory, FabricListItem } from '../../../../core/models/fabric.models';
import { FabricService } from '../../../../core/services/fabric.service';
import { filterFabricsByCategories } from '../../../../core/utils/fabric-filter.utils';
import { fabricHeroAnimation } from '../../../../shared/animations/fabric-hero.animation';

describe('ArticlesPage', () => {
  let component: ArticlesPage;
  let fixture: ComponentFixture<ArticlesPage>;
  let router: Router;
  let getArticleCatalog: ReturnType<typeof vi.fn>;
  let navCtrl: { navigateForward: ReturnType<typeof vi.fn> };
  let paramMap$: BehaviorSubject<ParamMap>;
  let queryParamMap$: BehaviorSubject<ParamMap>;
  let snapshotQuery: ParamMap;

  const category = (id: string, name: string): FabricCategory => ({ id, name, imageUrl: `${id}.png` });
  const cotton = category('cotton', 'Cotton');
  const linen = category('linen', 'Linen');
  const silk = category('silk', 'Silk');
  const wool = category('wool', 'Wool');

  const fabric = (id: string, articleId: string, categoryId: string, name: string): FabricListItem => ({
    id, articleId, categoryId, name, price: 499, thumbnail: `${id}.png`, thumbnailAlt: name,
  });

  const catalogs: Record<string, ArticleCatalog> = {
    art_shirt: {
      article: { id: 'art_shirt', name: 'Shirt', imageUrl: 'shirt.jpg', category: 'shirts', categoryIds: ['cotton', 'linen', 'silk', 'wool'] },
      categories: [cotton, linen, silk, wool],
      fabrics: [
        fabric('s1', 'art_shirt', 'cotton', 'Mint Mandarin Shirt'),
        fabric('s2', 'art_shirt', 'cotton', 'White Oxford Shirt'),
        fabric('s3', 'art_shirt', 'linen', 'Oxford Blue Linen'),
        fabric('s4', 'art_shirt', 'silk', 'Ivory Silk Shirt'),
      ],
    },
    art_pant: {
      article: { id: 'art_pant', name: 'Pant', imageUrl: 'pant.jpg', category: 'pants', categoryIds: ['cotton', 'wool'] },
      categories: [cotton, wool],
      fabrics: [fabric('p1', 'art_pant', 'cotton', 'Slim Chino'), fabric('p2', 'art_pant', 'wool', 'Wool Trouser')],
    },
  };

  const ids = () => component.filteredFabrics().map((f) => f.id);

  async function setup(articleId: string, query: Record<string, string> = {}) {
    paramMap$ = new BehaviorSubject(convertToParamMap({ id: articleId }));
    snapshotQuery = convertToParamMap(query);
    queryParamMap$ = new BehaviorSubject(snapshotQuery);
    getArticleCatalog = vi.fn((id: string) => of(catalogs[id]));
    navCtrl = { navigateForward: vi.fn().mockResolvedValue(true) };

    await TestBed.configureTestingModule({
      imports: [ArticlesPage],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: paramMap$,
            queryParamMap: queryParamMap$,
            get snapshot() {
              return { queryParamMap: snapshotQuery };
            },
          },
        },
        { provide: ArticleService, useValue: { getArticleCatalog } },
        { provide: FabricService, useValue: { filterByCategories: filterFabricsByCategories } },
        { provide: NavController, useValue: navCtrl },
        { provide: ShoppingBagService, useValue: { itemCount: signal(3) } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(ArticlesPage);
    component = fixture.componentInstance;
    router = TestBed.inject(Router);
    vi.spyOn(router, 'navigate').mockResolvedValue(true);
    fixture.detectChanges();
  }

  describe('Shirt listing', () => {
    beforeEach(() => setup('art_shirt'));

    it('should load the article catalog for the route id', () => {
      expect(getArticleCatalog).toHaveBeenCalledWith('art_shirt');
      expect(component.article()?.name).toBe('Shirt');
      expect(component.fabricCategories().map((c) => c.name)).toEqual(['Cotton', 'Linen', 'Silk', 'Wool']);
      expect(component.isLoading()).toBe(false);
    });

    it('should show all article fabrics when no category is selected', () => {
      expect(ids()).toEqual(['s1', 's2', 's3', 's4']);
    });

    it('Scenario 1: selecting Cotton shows only Cotton fabrics', () => {
      component.toggleCategory(cotton);
      expect(component.isCategorySelected(cotton)).toBe(true);
      expect(ids()).toEqual(['s1', 's2']);
    });

    it('Scenario 2: Cotton + Linen shows the combined (OR) results', () => {
      component.toggleCategory(cotton);
      component.toggleCategory(linen);
      expect(component.isCategorySelected(cotton)).toBe(true);
      expect(component.isCategorySelected(linen)).toBe(true);
      expect(ids()).toEqual(['s1', 's2', 's3']);
    });

    it('Scenario 3: deselecting Cotton keeps Linen selected', () => {
      component.toggleCategory(cotton);
      component.toggleCategory(linen);
      component.toggleCategory(cotton);
      expect(component.isCategorySelected(cotton)).toBe(false);
      expect(component.isCategorySelected(linen)).toBe(true);
      expect(ids()).toEqual(['s3']);
    });

    it('Scenario 4: deselecting everything restores all fabrics', () => {
      component.toggleCategory(cotton);
      component.toggleCategory(linen);
      component.toggleCategory(cotton);
      component.toggleCategory(linen);
      expect(component.selectedCategoryIds().size).toBe(0);
      expect(ids()).toEqual(['s1', 's2', 's3', 's4']);
    });

    it('should not call the service again when toggling filters', () => {
      component.toggleCategory(cotton);
      component.toggleCategory(silk);
      expect(getArticleCatalog).toHaveBeenCalledTimes(1);
    });

    it('should write the selection to the "fabric" query param', () => {
      component.toggleCategory(cotton);
      component.toggleCategory(linen);
      expect(router.navigate).toHaveBeenLastCalledWith([], expect.objectContaining({
        queryParams: { fabric: 'cotton,linen' },
        queryParamsHandling: 'merge',
      }));
      component.toggleCategory(cotton);
      component.toggleCategory(linen);
      expect(router.navigate).toHaveBeenLastCalledWith([], expect.objectContaining({ queryParams: { fabric: null } }));
    });

    it('should render the selected state on the category chips', () => {
      component.toggleCategory(linen);
      fixture.detectChanges();
      const chips: HTMLElement[] = [...fixture.nativeElement.querySelectorAll('.category-item')];
      expect(chips.map((c) => c.classList.contains('selected'))).toEqual([false, true, false, false]);
      expect(chips[1].getAttribute('aria-pressed')).toBe('true');
      expect(fixture.nativeElement.querySelectorAll('.fabric-card').length).toBe(1);
    });

    it('should show an empty state with "Show All" when a selection has no results, and reset it', () => {
      component.toggleCategory(wool);
      fixture.detectChanges();
      const empty: HTMLElement = fixture.nativeElement.querySelector('.empty-state');
      expect(empty.textContent).toContain('No fabrics match your selection.');

      (empty.querySelector('.reset-filter-btn') as HTMLButtonElement).click();
      expect(component.selectedCategoryIds().size).toBe(0);
      expect(ids()).toEqual(['s1', 's2', 's3', 's4']);
    });

    it('should combine the category filter with the text search', () => {
      component.toggleCategory(cotton);
      component.onSearchInput({ target: { value: 'mint' } } as unknown as Event);
      expect(ids()).toEqual(['s1']);
      component.onClearSearch();
      expect(ids()).toEqual(['s1', 's2']);
    });

    it('should open Article Details with both ids, the hero transition and the filter kept', () => {
      component.onSelectFabric(catalogs['art_shirt'].fabrics[2]);
      expect(navCtrl.navigateForward).toHaveBeenCalledWith(['/articles', 'art_shirt', 'fabrics', 's3'], {
        queryParamsHandling: 'preserve',
        animation: fabricHeroAnimation,
      });
    });

    it('should mark each card image as a hero source for the transition', () => {
      const media: HTMLElement[] = [...fixture.nativeElement.querySelectorAll('.fabric-media')];
      expect(media.map((m) => m.getAttribute('data-hero-id'))).toEqual(['s1', 's2', 's3', 's4']);
      expect(media[0].querySelector('img')?.getAttribute('src')).toBe('s1.png');
    });

    it('should open Article Details when a fabric card is clicked', () => {
      const card: HTMLElement = fixture.nativeElement.querySelectorAll('.fabric-card')[0];
      card.click();
      expect(navCtrl.navigateForward).toHaveBeenCalledWith(['/articles', 'art_shirt', 'fabrics', 's1'], expect.anything());
    });

    it('should not leak the selection or fabrics into another article', () => {
      component.toggleCategory(cotton);
      component.toggleCategory(silk);

      snapshotQuery = convertToParamMap({});
      paramMap$.next(convertToParamMap({ id: 'art_pant' }));

      expect(getArticleCatalog).toHaveBeenLastCalledWith('art_pant');
      expect(component.article()?.name).toBe('Pant');
      expect(component.selectedCategoryIds().size).toBe(0);
      expect(ids()).toEqual(['p1', 'p2']);
    });

    it('should navigate back to /home and between tabs', () => {
      component.onGoBack();
      expect(router.navigate).toHaveBeenCalledWith(['/home']);
      component.onSelectTab('tailors');
      expect(router.navigate).toHaveBeenCalledWith(['/tailors']);
      component.onSelectTab('fabric');
      expect(router.navigate).toHaveBeenCalledWith(['/fabrics']);
      component.onSelectTab('cart');
      expect(router.navigate).toHaveBeenCalledWith(['/bag']);
    });

    it('should show the bag count on the Cart tab', () => {
      expect(fixture.nativeElement.querySelector('.nav-tab-btn[aria-label="Cart"] .nav-tab-badge')?.textContent.trim()).toBe('3');
    });

    it('should replace a broken image with the fallback once', () => {
      const img = { src: 'broken.png' } as HTMLImageElement;
      component.onImageError({ target: img } as unknown as Event, 'assets/images/articles/shirt.jpg');
      expect(img.src).toBe('assets/images/articles/shirt.jpg');
    });
  });

  describe('deep link / refresh', () => {
    beforeEach(() => setup('art_shirt', { fabric: 'linen,silk' }));

    it('should restore the selection from the URL', () => {
      expect(component.isCategorySelected(linen)).toBe(true);
      expect(component.isCategorySelected(silk)).toBe(true);
      expect(ids()).toEqual(['s3', 's4']);
    });

    it('should follow back/forward changes of the query param', () => {
      queryParamMap$.next(convertToParamMap({ fabric: 'cotton' }));
      expect(ids()).toEqual(['s1', 's2']);
      queryParamMap$.next(convertToParamMap({}));
      expect(ids()).toEqual(['s1', 's2', 's3', 's4']);
    });
  });

  describe('stale category in the URL', () => {
    beforeEach(() => setup('art_pant', { fabric: 'silk' }));

    it('should ignore categories the article does not offer', () => {
      expect(component.isCategorySelected(silk)).toBe(false);
      expect(ids()).toEqual(['p1', 'p2']);
    });
  });
});
