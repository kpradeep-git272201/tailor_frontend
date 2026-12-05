import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { BehaviorSubject, of } from 'rxjs';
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
import { makePricingDto, makeTailor } from '../../../../core/testing/mock-tailors';
import { toTailorPricing } from '../../../../core/utils/api-mappers';
import { makeCapacity } from '../../../../core/testing/mock-schedule';
import { AddressService } from '../../../../core/services/address.service';
import { Address, LocationDetection } from '../../../../core/models/location.models';
import { makeAddress } from '../../../../core/testing/mock-checkout';

describe('ShoppingBagPage', () => {
  let fixture: ComponentFixture<ShoppingBagPage>;
  let component: ShoppingBagPage;
  let bag: ShoppingBagService;
  let navCtrl: { navigateForward: ReturnType<typeof vi.fn>; navigateBack: ReturnType<typeof vi.fn>; back: ReturnType<typeof vi.fn> };

  // Pant and Kurta also offer cotton and wool here, so both fixture fabrics (f1 cotton, f3 wool) have several articles.
  const articles = [...MOCK.articles.map((a) => (a.id === 'art_pant' ? { ...a, categoryIds: ['wool', 'cotton'] } : a)), { id: 'art_kurta', name: 'Kurta', imageUrl: 'k.jpg', category: 'kurta', categoryIds: ['cotton', 'wool'] }];
  const variantsByFabric = new Map<string, FabricVariantView[]>();
  for (const v of MOCK.variants) {
    const images = MOCK.images.filter((i) => i.variantId === v.id).sort((a, b) => a.sortOrder - b.sortOrder);
    variantsByFabric.set(v.fabricId, [...(variantsByFabric.get(v.fabricId) ?? []), { ...v, images }]);
  }

  // Mock data files by path (charges, scheduling data, auto-assign rules). Missing files load as empty.
  // Both tailors: 8 h/day Mon–Sat, nothing pending. Shirt 8 h → from Sat 2026-12-05: stitched Mon, trial Tue + Wed, buffer Thu 10 Dec.
  const mockFiles: Record<string, unknown> = {
    'bag/bag-charges.json': { currency: 'INR', deliveryChargeMinor: 0, handlingChargeMinor: 900 },
    'tailors/tailor-capacity.json': [makeCapacity('t_rajesh'), makeCapacity('t_modern')],
    'articles/article-stitching-master.json': [
      { id: 'asm_shirt', articleId: 'art_shirt', standardStitchingPriceMinor: 30000, currency: 'INR', standardStitchingHours: 8, isActive: true },
      { id: 'asm_pant', articleId: 'art_pant', standardStitchingPriceMinor: 20000, currency: 'INR', standardStitchingHours: 6, isActive: true },
      { id: 'asm_kurta', articleId: 'art_kurta', standardStitchingPriceMinor: 35000, currency: 'INR', standardStitchingHours: 8, isActive: true },
    ],
    'tailors/auto-assign-rules.json': {
      defaultTailorId: 't_rajesh',
      rules: [{ articleId: 'art_shirt', tailorId: 't_rajesh' }, { articleId: 'art_pant', tailorId: 't_modern' }],
    },
  };
  const pricing = [
    makePricingDto('t_rajesh', 'art_shirt', 300),
    makePricingDto('t_rajesh', 'art_pant', 200),
    makePricingDto('t_modern', 'art_shirt', 450),
    makePricingDto('t_modern', 'art_pant', 250),
    makePricingDto('t_rajesh', 'art_kurta', 500, false), // Rajesh does not stitch kurtas; Modern Cut has no kurta price (standard ₹350)
  ];
  const tailors = [
    makeTailor({ id: 't_rajesh', name: 'Master Rajesh', imageUrl: 'rajesh.jpg', contactNumber: '+919000010001' }, pricing),
    makeTailor({ id: 't_modern', name: 'Modern Cut Studio', imageUrl: 'modern.jpg', contactNumber: '' }, pricing),
  ];

  // Delivery address (AddressService stub). Fixture tailors have no coordinates: distances are unknown.
  let deliveryAddress$: BehaviorSubject<Address | null>;
  let addressStub: { detection: ReturnType<typeof signal<LocationDetection>>; autoDetectIfNeeded: ReturnType<typeof vi.fn> };

  async function setup(seed: (bag: ShoppingBagService) => void = () => undefined, address: Address | null = makeAddress()) {
    navCtrl = { navigateForward: vi.fn(), navigateBack: vi.fn(), back: vi.fn() };
    deliveryAddress$ = new BehaviorSubject(address);
    addressStub = { detection: signal<LocationDetection>({ status: 'idle' }), autoDetectIfNeeded: vi.fn() };
    await TestBed.configureTestingModule({
      imports: [ShoppingBagPage],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: NavController, useValue: navCtrl },
        { provide: ArticleService, useValue: { getArticles: () => of(articles) } },
        { provide: FabricCategoryService, useValue: { getCategories: () => of(MOCK.categories) } },
        { provide: FabricService, useValue: { getFabrics: () => of(MOCK.fabrics), getVariantsByFabric: () => of(variantsByFabric) } },
        { provide: MockDataService, useValue: { load: (path: string, empty: unknown) => of(mockFiles[path] ?? empty) } },
        { provide: TailorService, useValue: { getTailors: () => of(tailors), getTailorPricing: () => of(pricing.map(toTailorPricing)) } },
        {
          provide: AddressService,
          useValue: {
            selectedAddress$: deliveryAddress$,
            deliveryPoint$: of(null),
            detection: addressStub.detection,
            autoDetectIfNeeded: addressStub.autoDetectIfNeeded,
            detectCurrentLocation: vi.fn(() => of({ status: 'idle' })),
          },
        },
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
      expect(el().querySelector('.delivery-card')).toBeNull(); // the old hardcoded card stays gone
    });

    it('should show the selected delivery address at the top, with Change', () => {
      expect(text('.address-card .address-name strong')).toBe('Test Customer');
      expect(text('.address-card .address-line')).toBe('Flat 302, Shanti Apartments');
      click('.address-change');
      expect(navCtrl.navigateForward).toHaveBeenCalledWith(['/addresses']);
      expect(addressStub.autoDetectIfNeeded).toHaveBeenCalledTimes(1);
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
    // Cotton Shirt (f1) + Cotton Pant (f1) + Linen Shirt (f2); "today" is Saturday 2026-12-05.
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2026-12-05T10:00:00'));
      return setup((b) => {
        b.addItem('f1', 'v1', 'art_shirt', 1);
        b.addItem('f1', 'v1', 'art_pant', 1);
        b.addItem('f2', 'v2', 'art_shirt', 1);
      });
    });
    afterEach(() => vi.useRealTimers());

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
      click('.bag-footer .book-tailor-btn');
      expect(text('.notice-bar')).toBe(NO_SELECTION);
      expect(el().querySelector('.notice-bar')?.getAttribute('role')).toBe('alert');
      click('.bag-footer .auto-assign-btn');
      expect(text('.notice-bar')).toBe(NO_SELECTION);
      expect(navCtrl.navigateForward).not.toHaveBeenCalled();
      expect(el().querySelector('.item-tailor')).toBeNull();
    });

    it('should open the Tailors page in pick mode for Book Tailor when a card is selected', () => {
      tick(1);
      click('.bag-footer .book-tailor-btn');
      expect(navCtrl.navigateForward).toHaveBeenCalledWith(['/tailors'], { queryParams: { assign: 'manual' } });
      expect(el().querySelector('.notice-bar')).toBeNull();
    });

    it('should auto-assign only the selected card and show its tailor and delivery date', () => {
      tick(0);
      click('.bag-footer .auto-assign-btn');
      expect(tailorText(0, '.tailor-name')).toBe('Master Rajesh');
      expect(tailorText(0, '.tailor-phone')).toBe('+91 90000 10001');
      expect(tailorOf(0)?.querySelector('.tailor-phone')?.getAttribute('href')).toBe('tel:+919000010001');
      expect(tailorOf(0)?.querySelector('.tailor-avatar')?.getAttribute('src')).toBe('rajesh.jpg');
      expect(tailorText(0, '.tailor-status')).toBe('Assigned · Auto');
      expect(tailorText(0, '.tailor-delivery')).toBe('Tentative Delivery Date: 10 Dec 2026');
      expect(tailorOf(1)).toBeNull();
      expect(tailorOf(2)).toBeNull();
      expect(cards()[0].classList).toContain('assigned');
      expect(boxes()[0].checked).toBe(false); // unticked after assignment
      expect(text('.notice-bar')).toBe('Tailor assigned to 1 article');
    });

    it('should process several selected cards and leave the others unchanged', () => {
      tick(1);
      tick(2);
      click('.bag-footer .auto-assign-btn');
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
      click('.bag-footer .auto-assign-btn'); // Cotton Shirt → Master Rajesh (₹300)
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
      expect(tailorText(0, '.tailor-delivery')).toBe('Tentative Delivery Date: 11 Dec 2026'); // 16 h: one more stitching day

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

    it('should not charge stitching (or give a date) when the tailor does not stitch the article', () => {
      click('.add-more-btn', 0);
      choose(1, 'art_kurta'); // Rajesh's Kurta price is inactive: no fallback
      TestBed.inject(TailorAssignmentService).assignTailor('t_rajesh', [bag.entries()[1].id]).subscribe();
      fixture.detectChanges();
      expect(tailorText(1, '.charge-na')).toBe('Price not available');
      expect(tailorText(1, '.tailor-delivery')).toBe('Tentative Delivery Date: To be confirmed');
      expect(text('.bill-hint.warn')).toBe('Stitching price not available for 1 article with the chosen tailor.');
      expect(text('.bill-stitching-total')).toBe('₹0');
    });

    it('should charge the standard rate, and say so, when the tailor has no own price for the article', () => {
      click('.add-more-btn', 0);
      choose(1, 'art_kurta');
      TestBed.inject(TailorAssignmentService).assignTailor('t_modern', [bag.entries()[1].id]).subscribe();
      fixture.detectChanges();
      expect(tailorText(1, '.stitching-row small')).toBe('₹350 × 1');
      expect(tailorText(1, '.rate-standard')).toBe('Standard rate');
      expect(tailorText(1, '.stitching-total')).toBe('₹350');
      expect(text('.bill-stitching-total')).toBe('₹350');
    });

    it('should say when Auto Assign finds no tailor for a selected card', () => {
      mockFiles['tailors/tailor-capacity.json'] = [makeCapacity('t_rajesh', 8, { isAcceptingOrders: false }), makeCapacity('t_modern')];
      try {
        tick(0); // Shirt → Modern Cut instead of Rajesh
        click('.bag-footer .auto-assign-btn');
        expect(tailorText(0, '.tailor-name')).toBe('Modern Cut Studio');
        mockFiles['tailors/tailor-capacity.json'] = [];
        tick(2);
        click('.bag-footer .auto-assign-btn');
        expect(tailorOf(2)).toBeNull();
        expect(text('.notice-bar')).toBe('No tailor can take the selected articles right now.');
      } finally {
        mockFiles['tailors/tailor-capacity.json'] = [makeCapacity('t_rajesh'), makeCapacity('t_modern')];
      }
    });

    const assignAll = (tailorId: string) => {
      TestBed.inject(TailorAssignmentService).assignTailor(tailorId, bag.entries().map((e) => e.id)).subscribe();
      fixture.detectChanges();
    };
    const placeOrderBtn = () => el().querySelector<HTMLButtonElement>('.place-order-btn')!;

    it('should block Place Order until every article has a tailor, with a clear message', () => {
      expect(placeOrderBtn().getAttribute('aria-disabled')).toBe('true');
      click('.place-order-btn');
      expect(text('.notice-bar')).toBe('Please select a tailor before placing your order.');
      expect(el().querySelector('.notice-bar')?.getAttribute('role')).toBe('alert');

      TestBed.inject(TailorAssignmentService).assignTailor('t_rajesh', [bag.entries()[0].id]).subscribe();
      fixture.detectChanges();
      click('.place-order-btn');
      expect(text('.notice-bar')).toBe('Please select a tailor for 2 more articles before placing your order.');
      expect(navCtrl.navigateForward).not.toHaveBeenCalled();
    });

    it('should open the Order Review once every article has a priced tailor and the address is set', () => {
      assignAll('t_rajesh');
      expect(placeOrderBtn().getAttribute('aria-disabled')).toBe('false');
      click('.place-order-btn');
      expect(navCtrl.navigateForward).toHaveBeenCalledWith('/checkout/review');
      expect(el().querySelector('.notice-bar')).toBeNull();
    });

    it('should ask for a delivery address before placing the order', () => {
      assignAll('t_rajesh');
      deliveryAddress$.next(null);
      fixture.detectChanges();
      expect(text('.address-card .address-note')).toBe('Add a delivery address to see tailors near you.');
      click('.place-order-btn');
      expect(text('.notice-bar')).toBe('Please add a delivery address to place your order.');
      expect(navCtrl.navigateForward).not.toHaveBeenCalledWith('/checkout/review');
    });

    it('should keep the bill and selections working with the new footer', () => {
      tick(0);
      expect(text('.footer-selection')).toBe('· 1 selected');
      expect(all('.bag-footer button')).toEqual(['Auto Assign Tailor', 'Book Tailor', 'Place Order']);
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
