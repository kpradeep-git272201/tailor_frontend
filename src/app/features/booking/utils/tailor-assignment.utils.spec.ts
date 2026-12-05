import { describe, it, expect } from 'vitest';
import { makeTailor } from '../../../testing/mock-tailors';
import { makeCapacity, makeContext, makeStandard } from '../../../testing/mock-schedule';
import { TailorPricing } from '../../shopping-bag/models/bag-pricing.models';
import { DeliveryEstimate } from '../models/stitching-schedule.models';
import { AutoAssignRules, TailorAssignment } from '../models/tailor-assignment.models';
import {
  autoAssignTailorId,
  buildAssignedTailorViews,
  chooseAutoAssignTailors,
  createAssignments,
  quoteTailor,
  upsertAssignments,
} from './tailor-assignment.utils';

const RULES: AutoAssignRules = {
  defaultTailorId: 't_default',
  rules: [
    { articleId: 'art_shirt', tailorId: 't_shirt' },
    { articleId: 'art_pant', tailorId: 't_pant' },
  ],
};
const NOW = '2026-12-05T10:00:00Z';
const price = (tailorId: string, articleId: string, stitchingPrice: number, isActive = true): TailorPricing => ({
  id: `${tailorId}_${articleId}`, tailorId, articleId, stitchingPrice, currency: 'INR', isActive,
});
const TAILORS = [
  makeTailor({ id: 't_shirt', name: 'Master Shirt', imageUrl: 'a.jpg', contactNumber: '+919000010001' }),
  makeTailor({ id: 't_pant', name: 'Pant Studio', imageUrl: '', contactNumber: '' }),
];

describe('tailor assignment utils', () => {
  it('should pick the tailor for an article from the rules, else the default', () => {
    expect(autoAssignTailorId('art_shirt', RULES)).toBe('t_shirt');
    expect(autoAssignTailorId('art_pant', RULES)).toBe('t_pant');
    expect(autoAssignTailorId('art_kurta', RULES)).toBe('t_default');
  });

  it('should create one assignment per cart item', () => {
    let n = 0;
    const result = createAssignments(
      [{ cartItemId: 'c1', tailorId: 't_shirt' }, { cartItemId: 'c2', tailorId: 't_pant' }],
      'auto', NOW, () => `a${++n}`
    );
    expect(result).toEqual([
      { id: 'a1', cartItemId: 'c1', tailorId: 't_shirt', mode: 'auto', status: 'assigned', assignedAt: NOW },
      { id: 'a2', cartItemId: 'c2', tailorId: 't_pant', mode: 'auto', status: 'assigned', assignedAt: NOW },
    ]);
  });

  describe('Auto Assign', () => {
    // Today Sat 2026-12-05; Shirt 8 h, Pant 6 h; every tailor 8 h/day Mon–Sat → 1 Shirt alone is delivered Thu 2026-12-10.
    const ctx = makeContext({ capacity: [makeCapacity('t_shirt'), makeCapacity('t_pant'), makeCapacity('t_default')] });
    const shirt = (cartItemId: string, quantity = 1) => ({ cartItemId, articleId: 'art_shirt', quantity });
    const TAILOR_IDS = ['t_shirt', 't_pant', 't_default'];
    const PRICING = [price('t_shirt', 'art_shirt', 200), price('t_pant', 'art_shirt', 250), price('t_default', 'art_shirt', 280)];

    it('should use the preferred tailor of the rules when they can price and deliver the article', () => {
      expect(chooseAutoAssignTailors([shirt('c1'), shirt('c2')], RULES, TAILOR_IDS, [], PRICING, ctx)).toEqual([
        { cartItemId: 'c1', tailorId: 't_shirt' },
        { cartItemId: 'c2', tailorId: 't_shirt' },
      ]);
    });

    it('should fall back to the earliest delivery, then the lower price, when the preferred tailor is not eligible', () => {
      const pricing = [price('t_shirt', 'art_shirt', 200, false), ...PRICING.slice(1)]; // t_shirt stopped stitching shirts
      // t_pant and t_default deliver on the same day: the cheaper t_pant (₹250) wins.
      expect(chooseAutoAssignTailors([shirt('c1')], RULES, TAILOR_IDS, [], pricing, ctx)).toEqual([{ cartItemId: 'c1', tailorId: 't_pant' }]);
      // t_pant is busy (16 h pending) → t_default delivers earlier, although it costs more.
      const busy = makeContext({ ...ctx, workload: [{ id: 'w', tailorId: 't_pant', pendingHours: 16, updatedAt: '' }] });
      expect(chooseAutoAssignTailors([shirt('c1')], RULES, TAILOR_IDS, [], pricing, busy)).toEqual([{ cartItemId: 'c1', tailorId: 't_default' }]);
    });

    it('should skip tailors who are not accepting orders and lines no tailor can take', () => {
      const closed = makeContext({ ...ctx, capacity: [makeCapacity('t_shirt', 8, { isAcceptingOrders: false }), makeCapacity('t_pant')] });
      expect(chooseAutoAssignTailors([shirt('c1')], RULES, TAILOR_IDS, [], PRICING, closed)).toEqual([{ cartItemId: 'c1', tailorId: 't_pant' }]);
      const none = makeContext({ ...ctx, capacity: [] });
      expect(chooseAutoAssignTailors([shirt('c1')], RULES, TAILOR_IDS, [], PRICING, none)).toEqual([]);
    });

    it('should let a tailor without an own price take the line at the standard rate', () => {
      // Kurta: no tailor has a price record; the standard exists, so the preferred (default) tailor takes it.
      const kurtaCtx = makeContext({ ...ctx, standards: [...ctx.standards, makeStandard('art_kurta', 350, 8)] });
      expect(chooseAutoAssignTailors([{ cartItemId: 'k', articleId: 'art_kurta', quantity: 1 }], RULES, TAILOR_IDS, [], PRICING, kurtaCtx))
        .toEqual([{ cartItemId: 'k', tailorId: 't_default' }]);
    });
  });

  describe('quoteTailor', () => {
    const ctx = makeContext({ capacity: [makeCapacity('A')], standards: [makeStandard('art_shirt', 300, 8), makeStandard('art_pant', 400, 6)] });
    const lines = [{ cartItemId: 'c1', articleId: 'art_shirt', quantity: 2 }, { cartItemId: 'c2', articleId: 'art_pant', quantity: 1 }];

    it('should total the tailor’s stitching prices and give the latest delivery date of the lines', () => {
      // Shirt: own price ₹200 × 2; Pant: no record → standard ₹400. 16 h + 6 h = Mon, Tue, Wed (6 h) → trial Thu, Fri; buffer Sat.
      expect(quoteTailor('A', lines, [], [price('A', 'art_shirt', 200)], ctx)).toEqual({
        tailorId: 'A', lineCount: 2, stitchingTotal: 800, standardRateCount: 1, unpricedCount: 0, deliveryDate: '2026-12-12',
      });
    });

    it('should queue the lines after the tailor’s other bag lines and count unpriced ones', () => {
      const queued = [{ cartItemId: 'other', tailorId: 'A', articleId: 'art_shirt', quantity: 1 }];
      const quote = quoteTailor('A', lines, queued, [price('A', 'art_shirt', 200), price('A', 'art_pant', 150, false)], ctx);
      // Other Shirt Mon, these Shirts Tue + Wed; the Pant (not stitched by A) is left out → trial Thu, Fri; buffer Sat.
      expect(quote).toMatchObject({ stitchingTotal: 400, unpricedCount: 1, deliveryDate: '2026-12-12' });
    });

    it('should have no date when the tailor cannot be scheduled', () => {
      expect(quoteTailor('nobody', lines, [], [], ctx).deliveryDate).toBeNull();
    });
  });

  it('should replace assignments of the same cart items only', () => {
    const a = (id: string, cartItemId: string, tailorId: string): TailorAssignment => ({
      id, cartItemId, tailorId, mode: 'manual', status: 'assigned', assignedAt: '',
    });
    const result = upsertAssignments([a('1', 'c1', 't_shirt'), a('2', 'c2', 't_shirt')], [a('3', 'c2', 't_pant')]);
    expect(result.map((x) => [x.cartItemId, x.tailorId])).toEqual([['c1', 't_shirt'], ['c2', 't_pant']]);
  });

  it('should join assignments with tailor profiles and delivery estimates', () => {
    const [manual, auto, gone] = [
      ...createAssignments([{ cartItemId: 'c1', tailorId: 't_shirt' }], 'manual', NOW, () => 'a1'),
      ...createAssignments([{ cartItemId: 'c2', tailorId: 't_pant' }, { cartItemId: 'c3', tailorId: 'gone' }], 'auto', '', () => 'a2'),
    ];
    const estimates = new Map([['c1', { cartItemId: 'c1', deliveryDate: '2026-12-10' } as DeliveryEstimate]]);
    const views = buildAssignedTailorViews([manual, auto, gone], TAILORS, estimates);
    expect(views.get('c1')).toMatchObject({
      tailorName: 'Master Shirt', tailorImage: 'a.jpg', contactNumber: '+91 90000 10001', contactHref: 'tel:+919000010001',
      statusLabel: 'Assigned · Booked', tentativeDeliveryDate: '2026-12-10',
    });
    expect(views.get('c2')).toMatchObject({ tailorName: 'Pant Studio', tailorImage: undefined, contactNumber: undefined, statusLabel: 'Assigned · Auto', tentativeDeliveryDate: null });
    expect(views.has('c3')).toBe(false); // unknown tailor
  });
});
