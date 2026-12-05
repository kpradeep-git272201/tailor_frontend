import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { of } from 'rxjs';
import { NavController } from '@ionic/angular';
import { ShoppingBagPage } from './shopping-bag.page';
import { ShoppingBagService } from '../../../../core/services/shopping-bag.service';
import { ArticleService } from '../../../../core/services/article.service';
import { FabricService } from '../../../../core/services/fabric.service';
import { FabricCategoryService } from '../../../../core/services/fabric-category.service';
import { MockDataService } from '../../../../core/services/mock-data.service';
import { TailorService } from '../../../../core/services/tailor.service';
import { TailorAssignmentService } from '../../../../core/services/tailor-assignment.service';
import { FabricVariantView } from '../../../../core/models/fabric.models';
import { MOCK } from '../../../../core/testing/mock-catalog';

describe('ShoppingBagPage', () => {
  let fixture: ComponentFixture<ShoppingBagPage>;
  let component: ShoppingBagPage;
  let bag: ShoppingBagService;
  let navCtrl: { navigateForward: ReturnType<typeof vi.fn>; navigateBack: ReturnType<typeof vi.fn>; back: ReturnType<typeof vi.fn> };

  const articles = [...MOCK.articles, { id: 'art_kurta', name: 'Kurta', image: 'k.jpg', category: 'kurta', categoryIds: ['cotton'] }];
  const variantsByFabric = new Map<string, FabricVariantView[]>();
  for (const v of MOCK.variants) {
    const images = MOCK.images.filter((i) => i.variantId === v.id).sort((a, b) => a.sortOrder - b.sortOrder);
    variantsByFabric.set(v.fabricId, [...(variantsByFabric.get(v.fabricId) ?? []), { ...v, images }]);
  }

  // Mock data files by path (charges, tailor schedules, auto-assign rules, stitching prices).
  const mockFiles: Record<string, unknown> = {
    'bag/bag-charges.json': { currency: 'INR', deliveryCharge: 0, handlingCharge: 9 },
    'tailors/tailor-schedules.json': [
      { tailorId: 't_rajesh', tentativeDeliveryDate: '2026-12-15' },
      { tailorId: 't_modern', tentativeDeliveryDate: '2026-12-15' },
    ],
    'tailors/auto-assign-rules.json': {
      defaultTailorId: 't_rajesh',
      rules: [{ articleId: 'art_shirt', tailorId: 't_rajesh' }, { articleId: 'art_pant', tailorId: 't_modern' }],
    },
    'tailors/tailor-pricing.json': [
      { id: 'p1', tailorId: 't_rajesh', articleId: 'art_shirt', stitchingPrice: 300, currency: 'INR', isActive: true },
      { id: 'p2', tailorId: 't_rajesh', articleId: 'art_pant', stitchingPrice: 200, currency: 'INR', isActive: true },
      { id: 'p3', tailorId: 't_modern', articleId: 'art_shirt', stitchingPrice: 450, currency: 'INR', isActive: true },
      { id: 'p4', tailorId: 't_modern', articleId: 'art_pant', stitchingPrice: 250, currency: 'INR', isActive: true },
    ],
  };
  const tailors = [
    { id: 't_rajesh', name: 'Master Rajesh', specialty: '', experience: '', rating: 4.9, distance: '', imageUrl: 'rajesh.jpg', contactNumber: '+91 90000 10001' },
    { id: 't_modern', name: 'Modern Cut Studio', specialty: '', experience: '', rating: 4.7, distance: '', imageUrl: 'modern.jpg' },
  ];

  async function setup(seed: (bag: ShoppingBagService) => void = () => undefined) {
    navCtrl = { navigateForward: vi.fn(), navigateBack: vi.fn(), back: vi.fn() };
    await TestBed.configureTestingModule({
      imports: [ShoppingBagPage],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: NavController, useValue: navCtrl },
        { provide: ArticleService, useValue: { getArticles: () => of(articles) } },
        { provide: FabricCategoryService, useValue: { getCategories: () => of(MOCK.categories) } },
        { provide: FabricService, useValue: { getFabrics: () => of(MOCK.fabrics), getVariantsByFabric: () => of(variantsByFabric) } },
        { provide: MockDataService, useValue: { load: (path: string) => of(mockFiles[path]) } },
        { provide: TailorService, useValue: { getTailors: () => of(tailors) } },
      ],
    }).compileComponents();
    bag = TestBed.inject(ShoppingBagService);
    seed(bag);
    fixture = TestBed.createComponent(ShoppingBagPage);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  const el = () => fixture.nativeElement as HTMLElement;
  const text = (sel: string) => el().querySelector(sel)?.textContent?.replace(/\s+/g, ' ').trim();
  const all = (sel: string) => [...el().querySelectorAll(sel)].map((n) => n.textContent?.replace(/\s+/g, ' ').trim());
  const selects = () => [...el().querySelectorAll<HTMLSelectElement>('.article-select')];
  const disabledOptions = (select: HTMLSelectElement) =>
    [...select.options].filter((o) => o.disabled).map((o) => o.value);
  const choose = (index: number, articleId: string) => {
    const select = selects()[index];
    select.value = articleId;
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();
  };
  const statuses = () => [...el().querySelectorAll('.bag-item')].map((n) => n.getAttribute('data-status'));
  const click = (sel: string, index = 0) => {
    (el().querySelectorAll(sel)[index] as HTMLElement).click();
    fixture.detectChanges();
  };

  beforeEach(() => localStorage.clear());
  afterEach(() => {
    component?.ngOnDestroy();
    localStorage.clear();
  });

  it('should show the empty state with Continue Shopping', async () => {
    await setup();
    expect(text('.empty-title')).toBe('Your bag is empty');
    expect(el().querySelector('.bag-footer')).toBeNull();
    click('.empty-state .btn-primary');
    expect(navCtrl.navigateBack).toHaveBeenCalledWith('/home');
  });

  describe('with items', () => {
    beforeEach(() =>
      setup((b) => {
        b.addItem('f1', 'v1', 'art_shirt', 2);
        b.addItem('f2', 'v2', 'art_shirt', 1);
      })
    );

    it('should list items grouped by fabric with details from the catalog', () => {
      expect(all('.group-title')).toEqual(['Fabric: Cotton', 'Fabric: Linen']);
      expect(all('.item-name')).toEqual(['Cotton Shirt', 'Linen Shirt']);
      expect(selects().map((s) => s.value)).toEqual(['art_shirt', 'art_shirt']);
      expect(text('.item-color')).toBe('Color: Mint');
      expect(el().querySelector('.item-media img')?.getAttribute('src')).toBe('f1-front.png');
      expect(all('.qty-value')).toEqual(['2', '1']);
      expect(el().querySelector('.delivery-card')).toBeNull();
    });

    it('should show line prices and the bill', () => {
      expect(all('.price-total')).toEqual(['₹998', '₹0']);
      expect(text('.price-unit')).toBe('₹499 each');
      expect(text('.bill-fabric-total')).toBe('₹998');
      expect(text('.bill-row .free')).toBe('FREE');
      expect(text('.bill-stitching-total')).toBe('₹0');
      expect(text('.bill-hint')).toBe('Assign a tailor to add stitching for 2 articles.');
      expect(text('.bill-grand-total')).toBe('₹1,007');
      expect(text('.footer-amount')).toBe('₹1,007');
      expect(text('.topbar-count')).toBe('3 items');
    });

    it('should update totals when the quantity changes', () => {
      click('.qty-btn[aria-label="Increase quantity"]', 0);
      expect(all('.qty-value')[0]).toBe('3');
      expect(text('.bill-grand-total')).toBe('₹1,506');
      click('.qty-btn[aria-label="Decrease quantity"]', 0);
      click('.qty-btn[aria-label="Decrease quantity"]', 0);
      expect(all('.qty-value')[0]).toBe('1');
      const minus = el().querySelectorAll<HTMLButtonElement>('.qty-btn[aria-label="Decrease quantity"]')[0];
      expect(minus.disabled).toBe(true);
    });

    it('should switch colour from the bag', () => {
      expect(el().querySelectorAll('.bag-item')[0].querySelectorAll('.variant-dot').length).toBe(2);
      click('.variant-dot', 1);
      expect(bag.entries()[0].variantId).toBe('v1b');
      expect(bag.entries()[0].articleId).toBe('art_shirt');
      expect(text('.item-color')).toBe('Color: Sky');
    });

    it('should remove items, offer undo, and show the empty state after the last one', () => {
      click('.remove-btn', 0);
      expect(all('.item-name')).toEqual(['Linen Shirt']);
      expect(text('.undo-bar')).toContain('Removed Cotton Shirt');
      click('.undo-bar button');
      expect(all('.item-name')).toEqual(['Cotton Shirt', 'Linen Shirt']);

      click('.remove-btn', 0);
      click('.remove-btn', 0);
      expect(text('.empty-title')).toBe('Your bag is empty');
      expect(bag.itemCount()).toBe(0);
    });

    it('should open the item details', () => {
      click('.item-media', 1);
      expect(navCtrl.navigateForward).toHaveBeenCalledWith(['/articles', 'art_shirt', 'fabrics', 'f2']);
    });

    it('should go back to Home when there is no page to go back to', () => {
      component.onBack();
      expect(navCtrl.navigateBack).toHaveBeenCalledWith('/home');
    });
  });
  describe('Add More Item', () => {
    // Cotton Shirt (f1, Mint, ₹499) is in the bag; Wool Pant (f3) is another fabric.
    beforeEach(() =>
      setup((b) => {
        b.addItem('f1', 'v1', 'art_shirt', 1);
        b.addItem('f3', 'v3', 'art_pant', 1);
      })
    );

    it('should add a pending card below the line with the same fabric, colour and price, quantity 1 and no article', () => {
      click('.add-more-btn', 0);
      expect(all('.item-name')).toEqual(['Cotton Shirt', 'Cotton Shirt', 'Wool Pant']);
      expect(statuses()).toEqual(['confirmed', 'pending', 'confirmed']);
      const card = el().querySelectorAll('.bag-item')[1];
      expect(card.querySelector('.item-color')?.textContent?.replace(/\s+/g, ' ').trim()).toBe('Color: Mint');
      expect(card.querySelector('.qty-value')?.textContent?.trim()).toBe('1');
      expect(card.querySelector('.price-total')?.textContent?.trim()).toBe('₹499');
      expect(card.querySelector('.remove-btn')).not.toBeNull();
      expect(card.querySelector('.pending-note')).not.toBeNull();
      expect(selects()[1].value).toBe('');
      expect(selects()[0].value).toBe('art_shirt');
    });

    it('should disable Shirt in the new card only, and keep the bill unchanged while it is pending', () => {
      const before = text('.bill-grand-total');
      click('.add-more-btn', 0);
      expect(disabledOptions(selects()[1])).toEqual(['art_shirt']);
      expect(disabledOptions(selects()[0])).toEqual([]);
      expect(disabledOptions(selects()[2])).toEqual([]); // other fabric not affected
      expect(text('.bill-grand-total')).toBe(before);
      expect(text('.topbar-count')).toBe('2 items');
    });

    it('should bill the card once an article is selected and update restrictions as lines change', () => {
      click('.add-more-btn', 0);
      choose(1, 'art_pant');
      expect(statuses()).toEqual(['confirmed', 'confirmed', 'confirmed']);
      expect(text('.bill-fabric-total')).toBe('₹998'); // Shirt 499 + Pant 499 (+ Wool Pant without a price)
      expect(text('.bill-grand-total')).toBe('₹1,007');
      expect(text('.topbar-count')).toBe('3 items');

      // Another card: Shirt and Pant are both taken.
      click('.add-more-btn', 0);
      expect(statuses()).toEqual(['confirmed', 'pending', 'confirmed', 'confirmed']);
      expect(disabledOptions(selects()[1]).sort()).toEqual(['art_pant', 'art_shirt']);

      // Delete the Pant line: Pant is available again, and the bill drops.
      click('.remove-btn', 2);
      expect(text('.undo-bar')).toContain('Removed Cotton Shirt · Pant');
      expect(disabledOptions(selects()[1])).toEqual(['art_shirt']);
      expect(text('.bill-grand-total')).toBe('₹508');

      // Deleting the unselected card leaves the bill unchanged and shows no Undo.
      click('.remove-btn', 1);
      expect(statuses()).toEqual(['confirmed', 'confirmed']);
      expect(text('.bill-grand-total')).toBe('₹508');
      // The Undo bar still refers to the Pant line; the pending card gets no Undo of its own.
      expect(text('.undo-bar')).toContain('Removed Cotton Shirt · Pant');
    });

    it('should move the line out of the bill when its article is cleared, and back when chosen again', () => {
      click('.add-more-btn', 0);
      choose(1, 'art_kurta');
      expect(text('.bill-grand-total')).toBe('₹1,007');
      choose(1, '');
      expect(statuses()[1]).toBe('pending');
      expect(text('.bill-grand-total')).toBe('₹508');
      choose(1, 'art_pant');
      expect(text('.bill-grand-total')).toBe('₹1,007');
      expect(disabledOptions(selects()[0])).toEqual(['art_pant']);
    });

    it('should support quantity on the new card without going below 1', () => {
      click('.add-more-btn', 0);
      const minus = () => el().querySelectorAll<HTMLButtonElement>('.qty-btn[aria-label="Decrease quantity"]')[1];
      expect(minus().disabled).toBe(true);
      click('.qty-btn[aria-label="Increase quantity"]', 1);
      expect(all('.qty-value')[1]).toBe('2');
      choose(1, 'art_pant');
      expect(text('.bill-fabric-total')).toBe('₹1,497'); // 499 + 2 × 499
    });

    it('should disable Add More Item once every article is used for that fabric + colour', () => {
      click('.add-more-btn', 0);
      choose(1, 'art_pant');
      click('.add-more-btn', 0);
      choose(1, 'art_kurta');
      const buttons = [...el().querySelectorAll<HTMLButtonElement>('.add-more-btn')];
      expect(buttons.slice(0, 3).map((b) => b.disabled)).toEqual([true, true, true]);
      expect(buttons[3].disabled).toBe(false); // Wool Pant, another fabric
    });

    it('should keep only confirmed lines after a refresh', () => {
      click('.add-more-btn', 0);
      choose(1, 'art_pant');
      click('.add-more-btn', 0);
      const saved = JSON.parse(localStorage.getItem(ShoppingBagService.STORAGE_KEY)!) as { articleId: string }[];
      expect(saved.map((e) => e.articleId)).toEqual(['art_shirt', 'art_pant', 'art_pant']);
    });
  });
  describe('Tailor selection & assignment', () => {
    // Cotton Shirt (f1) + Cotton Pant (f1) + Linen Shirt (f2)
    beforeEach(() =>
      setup((b) => {
        b.addItem('f1', 'v1', 'art_shirt', 1);
        b.addItem('f1', 'v1', 'art_pant', 1);
        b.addItem('f2', 'v2', 'art_shirt', 1);
      })
    );

    const boxes = () => [...el().querySelectorAll<HTMLInputElement>('.item-checkbox')];
    const tick = (i: number) => {
      const box = boxes()[i];
      box.checked = !box.checked;
      box.dispatchEvent(new Event('change'));
      fixture.detectChanges();
    };
    const cards = () => [...el().querySelectorAll('.bag-item')];
    const tailorOf = (i: number) => cards()[i].querySelector('.item-tailor');
    const tailorText = (i: number, sel: string) => tailorOf(i)?.querySelector(sel)?.textContent?.replace(/\s+/g, ' ').trim();
    const NO_SELECTION = 'Please select at least one article to continue.';

    it('should show a checkbox on every card, unticked, and keep quantity, article and delete working', () => {
      expect(boxes().length).toBe(3);
      expect(boxes().every((b) => !b.checked && !b.disabled)).toBe(true);
      tick(0);
      expect(cards()[0].classList).toContain('selected');
      click('.qty-btn[aria-label="Increase quantity"]', 0);
      expect(all('.qty-value')[0]).toBe('2');
      expect(boxes()[0].checked).toBe(true);
      expect(text('.footer-selection')).toBe('· 1 selected');
    });

    it('should disable the checkbox on a pending card', () => {
      click('.add-more-btn', 0);
      expect(boxes()[1].disabled).toBe(true);
    });

    it('should show the validation message for Book Tailor and Auto Assign without a selection', () => {
      click('.bag-footer .btn-primary');
      expect(text('.notice-bar')).toBe(NO_SELECTION);
      expect(el().querySelector('.notice-bar')?.getAttribute('role')).toBe('alert');
      click('.bag-footer .btn-secondary');
      expect(text('.notice-bar')).toBe(NO_SELECTION);
      expect(navCtrl.navigateForward).not.toHaveBeenCalled();
      expect(el().querySelector('.item-tailor')).toBeNull();
    });

    it('should open the Tailors page in pick mode for Book Tailor when a card is selected', () => {
      tick(1);
      click('.bag-footer .btn-primary');
      expect(navCtrl.navigateForward).toHaveBeenCalledWith(['/tailors'], { queryParams: { assign: 'manual' } });
      expect(el().querySelector('.notice-bar')).toBeNull();
    });

    it('should auto-assign only the selected card and show its tailor and delivery date', () => {
      tick(0);
      click('.bag-footer .btn-secondary');
      expect(tailorText(0, '.tailor-name')).toBe('Master Rajesh');
      expect(tailorText(0, '.tailor-phone')).toBe('+91 90000 10001');
      expect(tailorOf(0)?.querySelector('.tailor-phone')?.getAttribute('href')).toBe('tel:+919000010001');
      expect(tailorOf(0)?.querySelector('.tailor-avatar')?.getAttribute('src')).toBe('rajesh.jpg');
      expect(tailorText(0, '.tailor-status')).toBe('Assigned · Auto');
      expect(tailorText(0, '.tailor-delivery')).toBe('Tentative Delivery Date: 15 Dec 2026');
      expect(tailorOf(1)).toBeNull();
      expect(tailorOf(2)).toBeNull();
      expect(cards()[0].classList).toContain('assigned');
      expect(boxes()[0].checked).toBe(false); // unticked after assignment
      expect(text('.notice-bar')).toBe('Tailor assigned to 1 article');
    });

    it('should process several selected cards and leave the others unchanged', () => {
      tick(1);
      tick(2);
      click('.bag-footer .btn-secondary');
      expect(tailorOf(0)).toBeNull();
      expect(tailorText(1, '.tailor-name')).toBe('Modern Cut Studio');
      expect(tailorOf(1)?.querySelector('.tailor-phone')).toBeNull(); // no contact number in the profile
      expect(tailorText(2, '.tailor-name')).toBe('Master Rajesh');
      expect(text('.notice-bar')).toBe('Tailor assigned to 2 articles');
      // Product and article details are unchanged
      expect(all('.item-name')).toEqual(['Cotton Shirt', 'Cotton Shirt', 'Linen Shirt']);
      expect(selects().map((s) => s.value)).toEqual(['art_shirt', 'art_pant', 'art_shirt']);
      // Bill: fabric 499 + 499 + 0, stitching Pant (Modern Cut) 250 + Shirt (Rajesh) 300, handling 9
      expect(text('.bill-fabric-total')).toBe('₹998');
      expect(text('.bill-stitching-total')).toBe('₹550');
      expect(text('.bill-grand-total')).toBe('₹1,557');
      expect(text('.footer-amount')).toBe('₹1,557');
    });

    it('should show the stitching charge and item total in an assigned card, following quantity and tailor changes', () => {
      tick(0);
      click('.bag-footer .btn-secondary'); // Cotton Shirt → Master Rajesh (₹300)
      expect(tailorText(0, '.stitching-row small')).toBe('₹300 × 1');
      expect(tailorText(0, '.stitching-total')).toBe('₹300');
      expect(tailorText(0, '.item-total')).toBe('₹799');
      expect(text('.bill-stitching-total')).toBe('₹300');
      expect(text('.bill-row small')).toBe('(3 items)');

      click('.qty-btn[aria-label="Increase quantity"]', 0);
      expect(tailorText(0, '.stitching-row small')).toBe('₹300 × 2');
      expect(tailorText(0, '.stitching-total')).toBe('₹600');
      expect(tailorText(0, '.item-total')).toBe('₹1,598');
      expect(text('.bill-grand-total')).toBe('₹2,106'); // 998 + 499 + 600 + 9

      TestBed.inject(TailorAssignmentService).assignTailor('t_modern', [bag.entries()[0].id]).subscribe();
      fixture.detectChanges();
      expect(tailorText(0, '.stitching-row small')).toBe('₹450 × 2');
      expect(tailorText(0, '.stitching-total')).toBe('₹900');
      expect(text('.bill-grand-total')).toBe('₹2,406');

      TestBed.inject(TailorAssignmentService).unassign(bag.entries()[0].id);
      fixture.detectChanges();
      expect(tailorOf(0)).toBeNull();
      expect(text('.bill-stitching-total')).toBe('₹0');
      expect(text('.bill-grand-total')).toBe('₹1,506');
    });

    it('should not charge stitching when the tailor has no price for the article', () => {
      click('.add-more-btn', 0);
      choose(1, 'art_kurta'); // no tailor prices Kurta
      TestBed.inject(TailorAssignmentService).assignTailor('t_rajesh', [bag.entries()[1].id]).subscribe();
      fixture.detectChanges();
      expect(tailorText(1, '.charge-na')).toBe('Price not available');
      expect(text('.bill-hint.warn')).toBe('Stitching price not available for 1 article with the chosen tailor.');
      expect(text('.bill-stitching-total')).toBe('₹0');
    });

    it('should show a tailor booked from the Tailors page in the right card', () => {
      tick(2);
      TestBed.inject(TailorAssignmentService).assignTailor('t_modern').subscribe();
      fixture.detectChanges();
      expect(tailorOf(0)).toBeNull();
      expect(tailorText(2, '.tailor-name')).toBe('Modern Cut Studio');
      expect(tailorText(2, '.tailor-status')).toBe('Assigned · Booked');
    });
  });
});
