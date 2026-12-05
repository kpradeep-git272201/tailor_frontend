import { describe, it, expect } from 'vitest';
import { BagBillBreakdown, BagItemPricing } from '../../shopping-bag/models/bag-pricing.models';
import { BagLine } from '../../shopping-bag/models/bag.models';
import { AssignedTailorView } from '../../booking/models/tailor-assignment.models';
import { makeAddress, makePaymentSettings } from '../../../testing/mock-checkout';
import { makeTailor } from '../../../testing/mock-tailors';
import { buildCheckoutDraft, buildOrder, checkoutKey, confirmationIssues, orderNumberFrom } from './order.utils';

const HOME = makeAddress();

function line(entryId: string, articleName: string, quantity = 1): BagLine {
  return {
    entryId, fabricId: 'f1', variantId: 'v1', articleId: `art_${articleName.toLowerCase()}`, articleName, fabricArticleId: 'art_shirt',
    selectionStatus: 'confirmed', categoryId: 'cotton', categoryName: 'Cotton', name: 'Cotton Fabric', colorName: 'Mint',
    image: `${entryId}.png`, imageAlt: '', unitPrice: 500, quantity, lineTotal: 500 * quantity, variants: [], articleOptions: [], canAddMore: true,
  };
}

function priced(cartItemId: string, tailorId: string | null, stitching: number | null, quantity = 1, status?: BagItemPricing['stitchingStatus']): BagItemPricing {
  const stitchingTotal = stitching === null ? 0 : stitching * quantity;
  return {
    cartItemId, articleId: 'art_x', quantity, fabricUnitPrice: 500, fabricTotal: 500 * quantity, tailorId,
    stitchingUnitPrice: stitching, stitchingPriceSource: stitching === null ? null : 'tailor', stitchingTotal,
    itemTotal: 500 * quantity + stitchingTotal,
    stitchingStatus: status ?? (tailorId ? (stitching === null ? 'unavailable' : 'priced') : 'unassigned'),
  };
}

function bill(items: BagItemPricing[]): BagBillBreakdown {
  const fabricTotal = items.reduce((s, i) => s + i.fabricTotal, 0);
  const stitchingTotal = items.reduce((s, i) => s + i.stitchingTotal, 0);
  return {
    currency: 'INR', items, itemCount: items.reduce((s, i) => s + i.quantity, 0), fabricTotal, stitchingTotal,
    stitchedLineCount: items.filter((i) => i.stitchingStatus === 'priced').length,
    unassignedLineCount: items.filter((i) => i.stitchingStatus === 'unassigned').length,
    unavailableLineCount: items.filter((i) => i.stitchingStatus === 'unavailable').length,
    deliveryCharge: 0, handlingCharge: 9, grandTotal: fabricTotal + stitchingTotal + 9,
  };
}

function view(cartItemId: string, tailorId: string, date: string | null): AssignedTailorView {
  return {
    assignmentId: `a_${cartItemId}`, cartItemId, tailorId, tailorName: tailorId, mode: 'manual', status: 'assigned',
    statusLabel: 'Assigned · Booked', tentativeDeliveryDate: date,
  };
}

// Rajesh 4.3 km (radius 8), Ananya 1.5 km (radius 1 → outside).
const rajesh = makeTailor({ id: 't_rajesh', name: 'Master Rajesh', coordinates: { latitude: 27.1652, longitude: 78.0478 }, serviceRadiusKm: 8 }, [], HOME.coordinates);
const ananya = makeTailor({ id: 't_ananya', name: 'Ananya Boutique', coordinates: { latitude: 27.1995, longitude: 78.0065 }, serviceRadiusKm: 1 }, [], HOME.coordinates);

function draftOf(items: BagItemPricing[], views: AssignedTailorView[] = [], address = HOME) {
  return buildCheckoutDraft({
    lines: [line('c1', 'Shirt', 2), line('c2', 'Pant'), line('c3', 'Kurta')],
    bill: bill(items),
    assigned: new Map(views.map((v) => [v.cartItemId, v])),
    tailors: [rajesh, ananya],
    address,
  });
}

describe('order utils', () => {
  it('should join bag lines, prices, tailors and delivery dates into the review', () => {
    const d = draftOf(
      [priced('c1', 't_rajesh', 300, 2), priced('c2', 't_rajesh', 200)],
      [view('c1', 't_rajesh', '2026-12-11'), view('c2', 't_rajesh', '2026-12-12')]
    );
    expect(d.issues).toEqual([]);
    expect(d.items.map((i) => [i.cartItemId, i.articleName, i.fabricName, i.colorName, i.quantity, i.stitchingTotal, i.itemTotal, i.tentativeDeliveryDate])).toEqual([
      ['c1', 'Shirt', 'Cotton Fabric', 'Mint', 2, 600, 1600, '2026-12-11'],
      ['c2', 'Pant', 'Cotton Fabric', 'Mint', 1, 200, 700, '2026-12-12'],
    ]);
    expect(d.tailors).toEqual([
      expect.objectContaining({
        tailorId: 't_rajesh', name: 'Master Rajesh', distanceKm: 4.29, distanceLabel: '4.3 km away', deliveryArea: 'inside',
        cartItemIds: ['c1', 'c2'], articleCount: 3, stitchingTotal: 800, deliveryDate: '2026-12-12',
      }),
    ]);
    expect(d.billing).toEqual({ currency: 'INR', itemCount: 3, fabricTotal: 1500, stitchingTotal: 800, deliveryCharge: 0, handlingCharge: 9, grandTotal: 2309 });
    expect(d.estimatedDeliveryDate).toBe('2026-12-12');
    expect(d.address).toBe(HOME);
  });

  it('should leave the delivery date open when any line has none', () => {
    const d = draftOf([priced('c1', 't_rajesh', 300), priced('c2', 't_rajesh', 200)], [view('c1', 't_rajesh', '2026-12-11'), view('c2', 't_rajesh', null)]);
    expect(d.estimatedDeliveryDate).toBeNull();
    expect(d.tailors[0].deliveryDate).toBeNull();
  });

  it('should block the order without a tailor, with a clear message', () => {
    expect(draftOf([priced('c1', null, null), priced('c2', null, null)]).issues.map((i) => i.message)).toEqual([
      'Please select a tailor before placing your order.',
    ]);
    const some = draftOf([priced('c1', 't_rajesh', 300), priced('c2', null, null)]).issues;
    expect(some).toEqual([{ code: 'tailor_missing', cartItemIds: ['c2'], message: 'Please select a tailor for 1 more article before placing your order.' }]);
  });

  it('should block unpriced lines, tailors outside their delivery area and a missing or incomplete address', () => {
    const d = draftOf([priced('c1', 't_rajesh', null), priced('c2', 't_ananya', 250)], [], null as unknown as typeof HOME);
    expect(d.issues.map((i) => i.code)).toEqual(['price_missing', 'outside_area', 'no_address']);
    expect(d.issues[1].message).toBe('Ananya Boutique does not deliver to your address. Please choose another tailor.');
    const incomplete = draftOf([priced('c1', 't_rajesh', 300)], [], makeAddress({ postalCode: '', phoneNumber: '' }));
    expect(incomplete.issues).toEqual([{ code: 'incomplete_address', message: 'Your delivery address is missing: phone number, PIN code.' }]);
    expect(draftOf([]).issues).toEqual([{ code: 'empty', message: 'Your bag has no articles to order.' }]);
  });

  it('should ask for an enabled payment method at confirmation', () => {
    const d = draftOf([priced('c1', 't_rajesh', 300)]);
    const settings = makePaymentSettings();
    expect(confirmationIssues(d, null, settings).map((i) => i.message)).toEqual(['Please choose a payment method.']);
    expect(confirmationIssues(d, 'cod', settings)).toEqual([]);
    const noOnline = makePaymentSettings({ methods: [{ ...settings.methods[0], isEnabled: false }, settings.methods[1]] });
    expect(confirmationIssues(d, 'online', noOnline).map((i) => i.message)).toEqual(['Online Payment is not available right now.']);
  });

  it('should give the same checkout the same idempotency key, and a different one when anything changes', () => {
    const items = [priced('c1', 't_rajesh', 300, 2), priced('c2', 't_rajesh', 200)];
    const a = checkoutKey(draftOf(items), 'cod');
    expect(checkoutKey(draftOf([...items].reverse()), 'cod')).toBe(a);
    expect(a).toMatch(/^ck_[0-9a-f]{16}$/);
    expect(checkoutKey(draftOf(items), 'online')).not.toBe(a);
    expect(checkoutKey(draftOf([priced('c1', 't_rajesh', 300, 3), items[1]]), 'cod')).not.toBe(a);
    expect(checkoutKey(draftOf(items, [], makeAddress({ id: 'addr_work' })), 'cod')).not.toBe(a);
  });

  it('should freeze the checkout into an order snapshot', () => {
    const d = draftOf([priced('c1', 't_rajesh', 300, 2)], [view('c1', 't_rajesh', '2026-12-11')]);
    const meta = { id: 'ord_1', orderNumber: 'TA-1', userId: 'usr_1', now: '2026-12-05T10:00:00.000Z', idempotencyKey: 'ck_1' };
    const cod = buildOrder(d, 'cod', { ...meta, paymentLabel: 'Cash on Delivery' });
    expect(cod).toMatchObject({
      id: 'ord_1', status: 'confirmed', estimatedDeliveryDate: '2026-12-11',
      payment: { method: 'cod', methodLabel: 'Cash on Delivery', status: 'cod_due', amount: 1609, currency: 'INR', gatewayReference: null },
    });
    expect(cod.deliveryAddress).not.toHaveProperty('isDefault');
    expect(cod.deliveryAddress.line1).toBe('Flat 302, Shanti Apartments');
    expect(cod.items).not.toBe(d.items); // copied
    d.items[0].quantity = 9;
    expect(cod.items[0].quantity).toBe(2);

    const online = buildOrder(draftOf([priced('c1', 't_rajesh', 300)]), 'online', { ...meta, paymentLabel: 'Online Payment' });
    expect([online.status, online.payment.status]).toEqual(['payment_pending', 'awaiting_payment']);
  });

  it('should make a short order number from the UUID', () => {
    expect(orderNumberFrom('7f3k9q2m-1111-4222-8333-444455556666')).toBe('TA-7F3K9Q2M');
  });
});
