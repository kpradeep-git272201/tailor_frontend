import { describe, it, expect, vi, afterEach } from 'vitest';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, ParamMap, convertToParamMap } from '@angular/router';
import { BehaviorSubject, of } from 'rxjs';
import { NavController } from '@ionic/angular';
import { ArticleDetailsPage } from './article-details.page';
import { ArticleService } from '../../services/article.service';
import { ShoppingBagService } from '../../../shopping-bag/services/shopping-bag.service';
import { BagEntry } from '../../../shopping-bag/models/bag.models';
import { FabricDetail } from '../../models/fabric.models';
import { AuthService } from '../../../../core/auth/auth.service';
import { PendingBagActionService } from '../../../shopping-bag/services/pending-bag-action.service';

describe('ArticleDetailsPage', () => {
  const detail: FabricDetail = {
    fabric: { id: 'fab_1', articleId: 'art_shirt', categoryId: 'cotton', name: 'Mint Shirt', price: 499, rating: 4.9, tag: 'Popular' },
    article: { id: 'art_shirt', name: 'Shirt', imageUrl: 'shirt.jpg', category: 'shirts', categoryIds: ['cotton'] },
    category: { id: 'cotton', name: 'Cotton', imageUrl: 'c.png', description: 'Organic cotton' },
    variants: [
      {
        id: 'v_mint', fabricId: 'fab_1', colorName: 'Mint', isDefault: true,
        images: [
          { id: 'i1', variantId: 'v_mint', url: 'front.png', alt: 'front', sortOrder: 1 },
          { id: 'i2', variantId: 'v_mint', url: 'back.png', alt: 'back', sortOrder: 2 },
        ],
      },
      {
        id: 'v_sky', fabricId: 'fab_1', colorName: 'Sky', isDefault: false,
        images: [{ id: 'i3', variantId: 'v_sky', url: 'sky.png', alt: 'sky', sortOrder: 1 }],
      },
    ],
  };

  let paramMap$: BehaviorSubject<ParamMap>;

  async function setup(result: FabricDetail | undefined, params = { id: 'art_shirt', fabricId: 'fab_1' }, signedIn = true) {
    paramMap$ = new BehaviorSubject(convertToParamMap(params));
    const articleService = { getFabricDetail: vi.fn().mockReturnValue(of(result)) };
    const navCtrl = { navigateBack: vi.fn().mockResolvedValue(true), navigateForward: vi.fn().mockResolvedValue(true) };
    const entries = signal<BagEntry[]>([]);
    const bag = {
      entries,
      addItem: vi.fn((fabricId: string, variantId: string, articleId: string, quantity: number) => {
        entries.set([{ id: 'line_1', fabricId, variantId, articleId, quantity, addedAt: '' }]);
      }),
      quantityOf: (fabricId: string, variantId: string, articleId: string) =>
        entries().find((e) => e.fabricId === fabricId && e.variantId === variantId && e.articleId === articleId)?.quantity ?? 0,
    };
    await TestBed.configureTestingModule({
      imports: [ArticleDetailsPage],
      providers: [
        { provide: ActivatedRoute, useValue: { paramMap: paramMap$ } },
        { provide: ArticleService, useValue: articleService },
        { provide: NavController, useValue: navCtrl },
        { provide: ShoppingBagService, useValue: bag },
        { provide: AuthService, useValue: { isAuthenticated: () => signedIn } },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(ArticleDetailsPage);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    return { fixture, component: fixture.componentInstance, el, articleService, navCtrl, bag };
  }

  const text = (el: HTMLElement, sel: string) => el.querySelector(sel)?.textContent?.replace(/\s+/g, ' ').trim();

  afterEach(() => vi.restoreAllMocks());

  it('should load the fabric for the articleId and fabricId in the route', async () => {
    const { component, articleService } = await setup(detail);
    expect(articleService.getFabricDetail).toHaveBeenCalledWith('art_shirt', 'fab_1');
    expect(component.detail()?.fabric.id).toBe('fab_1');
  });

  it('should render name, price, chips, colour and product details without the delivery section', async () => {
    const { el } = await setup(detail);
    expect(text(el, '.topbar-title')).toBe('Mint Shirt');
    expect(text(el, '.fabric-name')).toBe('Mint Shirt');
    expect(text(el, '.fabric-price')).toBe('MRP ₹499');
    expect([...el.querySelectorAll('.chip')].map((c) => c.textContent?.trim())).toEqual(['★ 4.9', 'Cotton', 'Popular']);
    expect(text(el, '#color-title')).toBe('Color · Mint');
    expect(el.querySelector('.address-row')).toBeNull();
    expect(el.textContent).not.toContain('Delivery & Services');
    expect([...el.querySelectorAll('.spec-row dd')].map((d) => d.textContent?.trim())).toEqual([
      'Shirt', 'Cotton', 'Organic cotton', 'Mint',
    ]);
  });

  it('should expose the hero target and current photo for the page transition', async () => {
    const { el } = await setup(detail);
    const frame = el.querySelector('.hero-frame') as HTMLElement;
    expect(frame.getAttribute('data-hero-target')).toBe('fab_1');
    expect(frame.getAttribute('data-hero-src')).toBe('front.png');
    expect([...frame.querySelectorAll('.gallery-img')].map((i) => i.getAttribute('src'))).toEqual(['front.png', 'back.png']);
    expect(el.querySelectorAll('.gallery-dots .dot').length).toBe(2);
  });

  it('should switch the gallery when another colour is selected', async () => {
    const { fixture, component, el } = await setup(detail);
    (el.querySelectorAll('.swatch')[1] as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(component.selectedVariant()?.id).toBe('v_sky');
    expect([...el.querySelectorAll('.gallery-img')].map((i) => i.getAttribute('src'))).toEqual(['sky.png']);
    expect(el.querySelectorAll('.swatch')[1].getAttribute('aria-checked')).toBe('true');
    expect(text(el, '#color-title')).toBe('Color · Sky');
    expect(el.querySelector('.gallery-dots')).toBeNull();
  });

  it('should move the active dot when a dot is tapped', async () => {
    const { fixture, component, el } = await setup(detail);
    (el.querySelectorAll('.gallery-dots .dot')[1] as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(component.activeImageIndex()).toBe(1);
    expect(el.querySelector('.hero-frame')?.getAttribute('data-hero-src')).toBe('back.png');
  });

  it('should toggle the wishlist state', async () => {
    const { fixture, component, el } = await setup(detail);
    (el.querySelector('.wishlist-btn') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(component.isWishlisted()).toBe(true);
    expect(text(el, '.wishlist-btn')).toBe('Wishlisted');
  });

  it('should add the fabric in the selected colour for this article to the bag and open the bag', async () => {
    const { fixture, el, bag, navCtrl } = await setup(detail);
    (el.querySelectorAll('.swatch')[1] as HTMLButtonElement).click();
    (el.querySelector('.bag-btn') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(bag.addItem).toHaveBeenCalledWith('fab_1', 'v_sky', 'art_shirt', 1);
    expect(navCtrl.navigateForward).toHaveBeenCalledWith('/bag');
    expect(text(el, '.in-bag-note')).toContain('1 already in your bag');
  });

  it('should send a guest to Login and keep the chosen item for after sign-in, without adding it yet', async () => {
    localStorage.clear();
    const { el, bag, navCtrl } = await setup(detail, undefined, false);
    (el.querySelectorAll('.swatch')[1] as HTMLButtonElement).click();
    (el.querySelector('.bag-btn') as HTMLButtonElement).click();
    expect(bag.addItem).not.toHaveBeenCalled();
    expect(navCtrl.navigateForward).toHaveBeenCalledWith('/login');
    expect(TestBed.inject(PendingBagActionService).peek()).toMatchObject({
      fabricId: 'fab_1', variantId: 'v_sky', articleId: 'art_shirt', quantity: 1, redirectTo: '/bag',
    });
    // Resuming after login adds it once and leads to the bag.
    expect(TestBed.inject(PendingBagActionService).resume()).toBe('/bag');
    expect(bag.addItem).toHaveBeenCalledExactlyOnceWith('fab_1', 'v_sky', 'art_shirt', 1);
    localStorage.clear();
  });

  it('should go back to the article listing keeping its filter', async () => {
    const { component, navCtrl } = await setup(detail);
    component.onGoBack();
    expect(navCtrl.navigateBack).toHaveBeenCalledWith(['/articles', 'art_shirt'], { queryParamsHandling: 'preserve' });
  });

  it('should show a not-found message when the fabric does not belong to the article', async () => {
    const { component, el } = await setup(undefined, { id: 'art_pant', fabricId: 'fab_1' });
    expect(component.detail()).toBeNull();
    expect(el.textContent).toContain('This item could not be found.');
  });

  it('should reset state when the route switches to another fabric', async () => {
    const { component, articleService } = await setup(detail);
    component.toggleWishlist();
    paramMap$.next(convertToParamMap({ id: 'art_shirt', fabricId: 'fab_2' }));
    expect(articleService.getFabricDetail).toHaveBeenLastCalledWith('art_shirt', 'fab_2');
    expect(component.isWishlisted()).toBe(false);
    expect(component.fabricId()).toBe('fab_2');
  });
});
