import { describe, it, expect } from 'vitest';
import { TailorPricing } from '../models/bag-pricing.models';
import { BagCharges, BagLine } from '../models/bag.models';
import {
  buildBillBreakdown,
  calculateFabricTotal,
  calculateGrandTotal,
  calculateItemTotal,
  calculateStitchingTotal,
  findStitchingPrice,
  priceBagItem,
  resolveStitchingPrice,
  sumAmounts,
} from './bag-pricing.utils';
import { makeStandard } from '../../../testing/mock-schedule';

const NO_CHARGES: BagCharges = { currency: 'INR', deliveryCharge: 0, handlingCharge: 0 };
const CHARGES: BagCharges = { currency: 'INR', deliveryCharge: 40, handlingCharge: 9 };

const price = (tailorId: string, articleId: string, stitchingPrice: number, isActive = true): TailorPricing => ({
  id: `${tailorId}_${articleId}`, tailorId, articleId, stitchingPrice, currency: 'INR', isActive,
});
const PRICING: TailorPricing[] = [
  price('t1', 'art_shirt', 300),
  price('t1', 'art_pant', 200),
  price('t2', 'art_shirt', 450),
  price('t2', 'art_pant', 250),
  price('t2', 'art_blouse', 400, false), // not offered right now
];

// Standard (master) prices: the fallback when a tailor has no record for the article.
const STANDARDS = [makeStandard('art_shirt', 300, 8), makeStandard('art_kurta', 350, 8), makeStandard('art_suit', 4000, 24, false)];

const line = (entryId: string, articleId: string | null, unitPrice: number, quantity: number): BagLine =>
  ({
    entryId, articleId, unitPrice, quantity,
    lineTotal: unitPrice * quantity,
    selectionStatus: articleId === null ? 'pending' : 'confirmed',
  }) as BagLine;

describe('bag pricing utils', () => {
  it('should multiply fabric and stitching prices by quantity and add them per item', () => {
    expect(calculateFabricTotal(400, 2)).toBe(800);
    expect(calculateStitchingTotal(200, 2)).toBe(400);
    expect(calculateStitchingTotal(null, 2)).toBe(0);
    expect(calculateItemTotal(800, 400)).toBe(1200);
  });

  it('should compute in paise so decimal amounts stay exact', () => {
    expect(sumAmounts([0.1, 0.2])).toBe(0.3);
    expect(calculateFabricTotal(19.99, 3)).toBe(59.97);
    expect(calculateFabricTotal(-5, 2)).toBe(0);
  });

  it('should add charges only when something is billed', () => {
    expect(calculateGrandTotal([800, 1200], CHARGES)).toBe(2049);
    expect(calculateGrandTotal([], CHARGES)).toBe(0);
  });

  it('should find only active prices of the given tailor and article', () => {
    expect(findStitchingPrice(PRICING, 't1', 'art_shirt')).toBe(300);
    expect(findStitchingPrice(PRICING, 't2', 'art_shirt')).toBe(450); // tailors price differently
    expect(findStitchingPrice(PRICING, 't2', 'art_blouse')).toBeNull(); // inactive
    expect(findStitchingPrice(PRICING, 't1', 'art_kurta')).toBeNull(); // no record
    expect(findStitchingPrice(PRICING, 'nobody', 'art_shirt')).toBeNull();
  });

  describe('resolveStitchingPrice (fallback rule)', () => {
    // Reference example: master Shirt ₹300, Tailor A ₹200, Tailor B ₹250.
    const pricing = [price('A', 'art_shirt', 200), price('B', 'art_shirt', 250), price('B', 'art_kurta', 500, false)];

    it('should use the tailor’s own active price', () => {
      expect(resolveStitchingPrice(pricing, STANDARDS, 'A', 'art_shirt')).toEqual({ price: 200, source: 'tailor' });
      expect(resolveStitchingPrice(pricing, STANDARDS, 'B', 'art_shirt')).toEqual({ price: 250, source: 'tailor' });
    });

    it('should fall back to the standard price only when the tailor has no record for the article', () => {
      expect(resolveStitchingPrice(pricing, STANDARDS, 'A', 'art_kurta')).toEqual({ price: 350, source: 'standard' });
      expect(resolveStitchingPrice(pricing, STANDARDS, 'C', 'art_shirt')).toEqual({ price: 300, source: 'standard' });
    });

    it('should never fall back when the tailor’s record is inactive, or when there is no active standard', () => {
      expect(resolveStitchingPrice(pricing, STANDARDS, 'B', 'art_kurta')).toBeNull(); // B does not stitch kurtas
      expect(resolveStitchingPrice(pricing, STANDARDS, 'A', 'art_suit')).toBeNull(); // inactive standard
      expect(resolveStitchingPrice(pricing, STANDARDS, 'A', 'art_blouse')).toBeNull(); // no standard
    });
  });

  it('should price an item by its status', () => {
    expect(priceBagItem({ entryId: 'c1', articleId: 'art_pant', unitPrice: 400, quantity: 2 }, { tailorId: 't1' }, PRICING, STANDARDS)).toEqual({
      cartItemId: 'c1', articleId: 'art_pant', quantity: 2, fabricUnitPrice: 400, fabricTotal: 800,
      tailorId: 't1', stitchingUnitPrice: 200, stitchingPriceSource: 'tailor', stitchingTotal: 400, itemTotal: 1200, stitchingStatus: 'priced',
    });
    const unassigned = priceBagItem({ entryId: 'c2', articleId: 'art_pant', unitPrice: 400, quantity: 2 }, undefined, PRICING, STANDARDS);
    expect([unassigned.stitchingStatus, unassigned.stitchingTotal, unassigned.itemTotal]).toEqual(['unassigned', 0, 800]);
    const unavailable = priceBagItem({ entryId: 'c3', articleId: 'art_blouse', unitPrice: 400, quantity: 1 }, { tailorId: 't2' }, PRICING, STANDARDS);
    expect([unavailable.stitchingStatus, unavailable.stitchingUnitPrice, unavailable.itemTotal]).toEqual(['unavailable', null, 400]);
    const standard = priceBagItem({ entryId: 'c4', articleId: 'art_kurta', unitPrice: 400, quantity: 2 }, { tailorId: 't1' }, PRICING, STANDARDS);
    expect([standard.stitchingStatus, standard.stitchingPriceSource, standard.stitchingTotal, standard.itemTotal]).toEqual(['priced', 'standard', 700, 1500]);
  });

  describe('buildBillBreakdown', () => {
    it('should match the reference example (Shirt 1 × ₹500 + ₹300, Pant 2 × ₹400 + ₹200)', () => {
      const bill = buildBillBreakdown(
        [line('shirt', 'art_shirt', 500, 1), line('pant', 'art_pant', 400, 2)],
        [{ cartItemId: 'shirt', tailorId: 't1' }, { cartItemId: 'pant', tailorId: 't1' }],
        PRICING,
        STANDARDS,
        NO_CHARGES
      );
      expect(bill.items.map((i) => i.itemTotal)).toEqual([800, 1200]);
      expect([bill.fabricTotal, bill.stitchingTotal, bill.grandTotal]).toEqual([1300, 700, 2000]);
      expect(bill.itemCount).toBe(3);
    });

    it('should use each line\'s own tailor, charge nothing for unassigned lines and skip pending ones', () => {
      const bill = buildBillBreakdown(
        [
          line('a', 'art_shirt', 500, 1), // t2: 450
          line('b', 'art_pant', 400, 2), // t1: 2 × 200
          line('c', 'art_shirt', 300, 1), // no tailor
          line('d', null, 999, 3), // pending: never billed, even with a stale assignment
          line('e', 'art_blouse', 600, 1), // t2 has no active blouse price
        ],
        [
          { cartItemId: 'a', tailorId: 't2' },
          { cartItemId: 'b', tailorId: 't1' },
          { cartItemId: 'd', tailorId: 't1' },
          { cartItemId: 'e', tailorId: 't2' },
          { cartItemId: 'gone', tailorId: 't1' }, // line no longer in the bag
        ],
        PRICING,
        STANDARDS,
        CHARGES
      );
      expect(bill.items.map((i) => [i.cartItemId, i.stitchingTotal])).toEqual([['a', 450], ['b', 400], ['c', 0], ['e', 0]]);
      expect([bill.fabricTotal, bill.stitchingTotal]).toEqual([2200, 850]);
      expect([bill.stitchedLineCount, bill.unassignedLineCount, bill.unavailableLineCount]).toEqual([2, 1, 1]);
      expect(bill.grandTotal).toBe(2200 + 850 + 40 + 9);
    });

    it('should be zero with no charges for an empty or all-pending bag', () => {
      const bill = buildBillBreakdown([line('p', null, 499, 1)], [], PRICING, STANDARDS, CHARGES);
      expect(bill.items).toEqual([]);
      expect([bill.fabricTotal, bill.stitchingTotal, bill.deliveryCharge, bill.handlingCharge, bill.grandTotal]).toEqual([0, 0, 0, 0, 0]);
    });
  });
});
