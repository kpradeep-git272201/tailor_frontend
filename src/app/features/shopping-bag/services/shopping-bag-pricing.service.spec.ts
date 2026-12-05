import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { ShoppingBagPricingService } from './shopping-bag-pricing.service';
import { ShoppingBagService } from './shopping-bag.service';
import { TailorAssignmentService } from '../../booking/services/tailor-assignment.service';
import { ArticleService } from '../../products/services/article.service';
import { FabricService } from '../../products/services/fabric.service';
import { FabricCategoryService } from '../../products/services/fabric-category.service';
import { MockDataService } from '../../../core/mock/mock-data.service';
import { TailorService } from '../../booking/services/tailor.service';
import { BagBillBreakdown, TailorPricing } from '../models/bag-pricing.models';
import { FabricVariantView } from '../../products/models/fabric.models';
import { MOCK } from '../../../testing/mock-catalog';
import { makeCapacity } from '../../../testing/mock-schedule';
import { makeTailor } from '../../../testing/mock-tailors';

describe('ShoppingBagPricingService', () => {
  let pricing: ShoppingBagPricingService;
  let bag: ShoppingBagService;
  let assignment: TailorAssignmentService;
  let bills: BagBillBreakdown[];

  // Fabrics: Cotton (f1) ₹500, Linen (f2) ₹400, Wool (f3) ₹300.
  const fabrics = [
    { ...MOCK.fabrics[0], price: 500 },
    { ...MOCK.fabrics[1], price: 400 },
    { ...MOCK.fabrics[2], price: 300 },
  ];
  const articles = [...MOCK.articles, { id: 'art_kurta', name: 'Kurta', image: 'k.jpg', category: 'kurta', categoryIds: ['cotton'] }];
  const variantsByFabric = new Map<string, FabricVariantView[]>();
  for (const v of MOCK.variants) variantsByFabric.set(v.fabricId, [...(variantsByFabric.get(v.fabricId) ?? []), { ...v, images: [] }]);

  const p = (tailorId: string, articleId: string, stitchingPrice: number, isActive = true): TailorPricing => ({
    id: `${tailorId}_${articleId}`, tailorId, articleId, stitchingPrice, currency: 'INR', isActive,
  });
  const files: Record<string, unknown> = {
    'bag/bag-charges.json': { currency: 'INR', deliveryChargeMinor: 0, handlingChargeMinor: 900 },
  };
  const stitchingPrices: TailorPricing[] = [
      p('t_a', 'art_shirt', 300), p('t_a', 'art_pant', 200), p('t_a', 'art_kurta', 350),
      p('t_b', 'art_shirt', 450), p('t_b', 'art_pant', 250), p('t_b', 'art_kurta', 500, false),
  ];
  const scheduleFiles: Record<string, unknown> = {
    // Standard prices (paise, as in the JSON): the fallback for a tailor without an own price.
    'articles/article-stitching-master.json': [
      { id: 'asm_shirt', articleId: 'art_shirt', standardStitchingPriceMinor: 40000, currency: 'INR', standardStitchingHours: 8, isActive: true },
      { id: 'asm_pant', articleId: 'art_pant', standardStitchingPriceMinor: 30000, currency: 'INR', standardStitchingHours: 6, isActive: true },
      { id: 'asm_kurta', articleId: 'art_kurta', standardStitchingPriceMinor: 60000, currency: 'INR', standardStitchingHours: 8, isActive: true },
    ],
    'tailors/tailor-capacity.json': [makeCapacity('t_a'), makeCapacity('t_b')],
    'tailors/auto-assign-rules.json': { defaultTailorId: 't_a', rules: [{ articleId: 'art_pant', tailorId: 't_b' }] },
  };

  function create() {
    TestBed.configureTestingModule({
      providers: [
        { provide: ArticleService, useValue: { getArticles: () => of(articles) } },
        { provide: FabricCategoryService, useValue: { getCategories: () => of(MOCK.categories) } },
        { provide: FabricService, useValue: { getFabrics: () => of(fabrics), getVariantsByFabric: () => of(variantsByFabric) } },
        { provide: MockDataService, useValue: { load: (path: string, empty: unknown) => of(files[path] ?? scheduleFiles[path] ?? empty) } },
        { provide: TailorService, useValue: { getTailors: () => of([makeTailor({ id: 't_a', name: 'A' }), makeTailor({ id: 't_b', name: 'B' })]), getTailorPricing: () => of(stitchingPrices) } },
      ],
    });
    pricing = TestBed.inject(ShoppingBagPricingService);
    bag = TestBed.inject(ShoppingBagService);
    assignment = TestBed.inject(TailorAssignmentService);
    bills = [];
    pricing.getBillBreakdown().subscribe((b) => bills.push(b));
  }
  const bill = () => bills.at(-1)!;
  const assign = (tailorId: string, ...ids: string[]) => assignment.assignTailor(tailorId, ids).subscribe();

  beforeEach(() => {
    localStorage.clear();
    create();
  });
  afterEach(() => localStorage.clear());

  it('1. one Shirt, quantity 1, with a tailor: fabric + stitching', () => {
    const shirt = bag.addItem('f1', 'v1', 'art_shirt');
    assign('t_a', shirt);
    expect(bill().items[0]).toMatchObject({ fabricTotal: 500, stitchingUnitPrice: 300, stitchingTotal: 300, itemTotal: 800 });
    expect([bill().fabricTotal, bill().stitchingTotal, bill().grandTotal]).toEqual([500, 300, 809]);
  });

  it('2. two Pants: stitching is multiplied by quantity', () => {
    const pant = bag.addItem('f3', 'v3', 'art_pant', 2);
    assign('t_a', pant);
    expect(bill().items[0]).toMatchObject({ quantity: 2, fabricTotal: 600, stitchingTotal: 400, itemTotal: 1000 });
  });

  it('3 + 4. different articles and tailors use their own prices (reference example)', () => {
    const shirt = bag.addItem('f1', 'v1', 'art_shirt', 1); // ₹500
    const pant = bag.addItem('f2', 'v2', 'art_pant', 2); // ₹400 × 2
    assign('t_a', shirt, pant);
    expect(bill().items.map((i) => i.itemTotal)).toEqual([800, 1200]);
    expect([bill().fabricTotal, bill().stitchingTotal, bill().grandTotal]).toEqual([1300, 700, 2009]);

    assign('t_b', pant); // pant → t_b at ₹250
    expect(bill().items.map((i) => [i.tailorId, i.stitchingTotal])).toEqual([['t_a', 300], ['t_b', 500]]);
  });

  it('5. quantity changes update fabric, stitching, item and grand totals', () => {
    const shirt = bag.addItem('f1', 'v1', 'art_shirt');
    assign('t_a', shirt);
    bag.increment(shirt);
    bag.increment(shirt);
    expect(bill().items[0]).toMatchObject({ quantity: 3, fabricTotal: 1500, stitchingTotal: 900, itemTotal: 2400 });
    expect(bill().grandTotal).toBe(2409);
    bag.decrement(shirt);
    expect(bill().items[0]).toMatchObject({ quantity: 2, stitchingTotal: 600, itemTotal: 1600 });
  });

  it('6. changing the tailor or the article re-prices the stitching; unassigning removes it', () => {
    const shirt = bag.addItem('f1', 'v1', 'art_shirt');
    assign('t_a', shirt);
    expect(bill().stitchingTotal).toBe(300);
    assign('t_b', shirt);
    expect(bill().stitchingTotal).toBe(450);
    bag.selectArticle(shirt, 'art_kurta'); // t_b's kurta price is inactive
    expect(bill().items[0].stitchingStatus).toBe('unavailable');
    expect(bill().stitchingTotal).toBe(0);
    assign('t_a', shirt);
    expect(bill().stitchingTotal).toBe(350);
    assignment.unassign(shirt);
    expect(bill().items[0].stitchingStatus).toBe('unassigned');
    expect(bill().grandTotal).toBe(509);
  });

  it('6b. auto-assigned tailors are priced the same way', () => {
    const pant = bag.addItem('f3', 'v3', 'art_pant');
    assignment.toggleSelection(pant);
    assignment.autoAssign().subscribe();
    expect(bill().items[0]).toMatchObject({ tailorId: 't_b', stitchingTotal: 250 });
  });

  it('7 + 8. unassigned and pending cards get no stitching; pending cards are not billed at all', () => {
    const shirt = bag.addItem('f1', 'v1', 'art_shirt');
    const pant = bag.addItem('f3', 'v3', 'art_pant');
    assign('t_a', shirt);
    const pending = bag.addMoreItem(shirt)!;
    expect(bill().items.map((i) => i.cartItemId)).toEqual([shirt, pant]);
    expect(bill().items[1].stitchingTotal).toBe(0);
    expect([bill().stitchedLineCount, bill().unassignedLineCount]).toEqual([1, 1]);
    expect(bill().grandTotal).toBe(500 + 300 + 300 + 9);
    bag.selectArticle(pending, 'art_pant'); // confirmed: billed (fabric only, no tailor yet)
    expect(bill().items.length).toBe(3);
    expect(bill().grandTotal).toBe(500 + 300 + 300 + 500 + 9);
  });

  it('9. deleting an item updates the grand total, and Undo brings its tailor charge back', () => {
    const shirt = bag.addItem('f1', 'v1', 'art_shirt');
    const pant = bag.addItem('f3', 'v3', 'art_pant');
    assign('t_a', shirt, pant);
    expect(bill().grandTotal).toBe(800 + 500 + 9);
    const removed = bag.removeItem(pant)!;
    expect(bill().grandTotal).toBe(809);
    bag.restoreItem(removed.entry, removed.index);
    expect(bill().grandTotal).toBe(1309);
    bag.removeItem(shirt);
    bag.removeItem(pant);
    expect(bill().grandTotal).toBe(0);
  });

  it('10. a refresh restores the bag, assignments and the same bill', () => {
    const shirt = bag.addItem('f1', 'v1', 'art_shirt');
    const pant = bag.addItem('f2', 'v2', 'art_pant', 2);
    assign('t_a', shirt);
    assign('t_b', pant);
    const before = bill();

    TestBed.resetTestingModule();
    create();
    expect(bill()).toEqual(before);
    expect(bill().grandTotal).toBe(800 + 1300 + 9);
  });

  it('should expose the stitching price lookup and formulas', () => {
    const prices: unknown[] = [];
    pricing.getStitchingPrice('t_a', 'art_shirt').subscribe((v) => prices.push(v));
    pricing.getStitchingPrice('t_c', 'art_shirt').subscribe((v) => prices.push(v)); // no own price → standard
    pricing.getStitchingPrice('t_b', 'art_kurta').subscribe((v) => prices.push(v)); // inactive → no fallback
    expect(prices).toEqual([{ price: 300, source: 'tailor' }, { price: 400, source: 'standard' }, null]);
    expect(pricing.calculateFabricTotal(400, 2)).toBe(800);
    expect(pricing.calculateStitchingTotal(200, 2)).toBe(400);
    expect(pricing.calculateItemTotal(800, 400)).toBe(1200);
    expect(pricing.calculateGrandTotal([800, 1200], { currency: 'INR', deliveryCharge: 0, handlingCharge: 0 })).toBe(2000);
  });
});
