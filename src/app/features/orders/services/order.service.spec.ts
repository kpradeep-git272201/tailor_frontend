import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { of } from 'rxjs';
import { CheckoutValidationError, MyOrders, OrderActionError, OrderService } from './order.service';
import { ShoppingBagService } from '../../shopping-bag/services/shopping-bag.service';
import { TailorAssignmentService } from '../../booking/services/tailor-assignment.service';
import { ArticleService } from '../../products/services/article.service';
import { FabricService } from '../../products/services/fabric.service';
import { FabricCategoryService } from '../../products/services/fabric-category.service';
import { MockDataService } from '../../../core/mock/mock-data.service';
import { AuthService } from '../../../core/auth/auth.service';
import { CheckoutDraft, Order } from '../models/order.models';
import { FabricVariantView } from '../../products/models/fabric.models';
import { UserProfile } from '../../../core/auth/auth.models';
import { MOCK } from '../../../testing/mock-catalog';
import { makeCapacity } from '../../../testing/mock-schedule';
import { makePricingDto, makeTailorDto } from '../../../testing/mock-tailors';
import { makeAddress, makeOrder, makeOrderStatusSettings, makePaymentSettings } from '../../../testing/mock-checkout';

describe('OrderService', () => {
  let orders: OrderService;
  let bag: ShoppingBagService;
  let assignment: TailorAssignmentService;
  let user: ReturnType<typeof signal<UserProfile | null>>;

  const variantsByFabric = new Map<string, FabricVariantView[]>();
  for (const v of MOCK.variants) variantsByFabric.set(v.fabricId, [...(variantsByFabric.get(v.fabricId) ?? []), { ...v, images: [] }]);

  // Today: Saturday 2026-12-05. Shirt 8 h with an 8 h/day tailor → delivered Thu 2026-12-10.
  const files: Record<string, unknown> = {
    'bag/bag-charges.json': { currency: 'INR', deliveryChargeMinor: 0, handlingChargeMinor: 900 },
    'tailors/tailors.json': [
      // 4.3 km from the address, delivers within 8 km.
      makeTailorDto({ id: 't_near', name: 'Near Tailor', coordinates: { latitude: 27.1652, longitude: 78.0478 }, serviceRadiusKm: 8 }),
      // 1.5 km away but delivers within 1 km only.
      makeTailorDto({ id: 't_small', name: 'Small Radius', coordinates: { latitude: 27.1995, longitude: 78.0065 }, serviceRadiusKm: 1 }),
    ],
    'tailors/tailor-pricing.json': [makePricingDto('t_near', 'art_shirt', 300), makePricingDto('t_small', 'art_shirt', 250)],
    'tailors/tailor-capacity.json': [makeCapacity('t_near'), makeCapacity('t_small')],
    'tailors/auto-assign-rules.json': { defaultTailorId: 't_small', rules: [] },
    'articles/article-stitching-master.json': [
      { id: 'asm_shirt', articleId: 'art_shirt', standardStitchingPriceMinor: 40000, currency: 'INR', standardStitchingHours: 8, isActive: true },
    ],
    'user/addresses.json': [makeAddress()],
    'settings/payment-methods.json': makePaymentSettings(),
    'settings/order-statuses.json': makeOrderStatusSettings(),
    'orders/orders.json': [],
  };

  function create() {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: ArticleService, useValue: { getArticles: () => of(MOCK.articles) } },
        { provide: FabricCategoryService, useValue: { getCategories: () => of(MOCK.categories) } },
        { provide: FabricService, useValue: { getFabrics: () => of(MOCK.fabrics), getVariantsByFabric: () => of(variantsByFabric) } },
        { provide: MockDataService, useValue: { load: (path: string, empty: unknown) => of(files[path] ?? empty) } },
        { provide: AuthService, useValue: { currentUser: user } },
      ],
    });
    orders = TestBed.inject(OrderService);
    bag = TestBed.inject(ShoppingBagService);
    assignment = TestBed.inject(TailorAssignmentService);
  }

  function draft(): CheckoutDraft {
    let d!: CheckoutDraft;
    orders.getCheckoutDraft().subscribe((v) => (d = v)).unsubscribe();
    return d;
  }

  function mine(): MyOrders {
    let result!: MyOrders;
    orders.getMyOrders().subscribe((v) => (result = v)).unsubscribe();
    return result;
  }

  function placeShirt(method: 'cod' | 'online' = 'cod'): Order {
    const shirt = bag.addItem('f1', 'v1', 'art_shirt');
    assignment.assignTailor('t_near', [shirt]).subscribe();
    return place(draft(), method);
  }

  function place(d: CheckoutDraft, method: 'cod' | 'online'): Order {
    let order!: Order;
    orders.placeOrder(d, method).subscribe((o) => (order = o));
    return order;
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-05T10:00:00'));
    localStorage.clear();
    user = signal({ id: 'usr_1', name: 'Test Customer', mobileNumber: '9999999999', countryCode: '+91' } as UserProfile);
    create();
  });
  afterEach(() => {
    localStorage.clear();
    vi.useRealTimers();
  });

  it('should build the review: products, distance, delivery date and bill', () => {
    const shirt = bag.addItem('f1', 'v1', 'art_shirt');
    assignment.assignTailor('t_near', [shirt]).subscribe();
    const d = draft();
    expect(d.issues).toEqual([]);
    expect(d.items).toEqual([expect.objectContaining({ cartItemId: shirt, articleName: 'Shirt', stitchingTotal: 300, tentativeDeliveryDate: '2026-12-10' })]);
    expect(d.tailors).toEqual([expect.objectContaining({ tailorId: 't_near', distanceLabel: '4.3 km away', deliveryArea: 'inside', deliveryDate: '2026-12-10' })]);
    expect(d.address?.id).toBe('addr_home');
    expect(d.billing.grandTotal).toBe(499 + 300 + 9);
  });

  it('should block the order without a tailor, with a tailor outside the area, or without an address', () => {
    const shirt = bag.addItem('f1', 'v1', 'art_shirt');
    expect(draft().issues.map((i) => i.code)).toEqual(['tailor_missing']);
    assignment.assignTailor('t_small', [shirt]).subscribe();
    expect(draft().issues.map((i) => i.code)).toEqual(['outside_area']);

    // Signed out: no saved address. Without a reference point the area is unknown (not "outside"),
    // and the missing address blocks the order.
    user.set(null);
    create();
    expect(draft().issues.map((i) => i.code)).toEqual(['no_address']);
  });

  it('should not let Auto Assign pick a tailor who does not deliver to the address', () => {
    const shirt = bag.addItem('f1', 'v1', 'art_shirt');
    assignment.toggleSelection(shirt);
    assignment.autoAssign().subscribe();
    // The rule prefers t_small (cheaper), but the address is outside its radius.
    expect(assignment.assignments().map((a) => a.tailorId)).toEqual(['t_near']);
  });

  it('should place a Cash on Delivery order once, save it and clear the ordered lines', () => {
    const shirt = bag.addItem('f1', 'v1', 'art_shirt');
    assignment.assignTailor('t_near', [shirt]).subscribe();
    const d = draft();
    const order = place(d, 'cod');
    expect(order).toMatchObject({
      id: expect.stringMatching(/^ord_[0-9a-f-]{36}$/),
      orderNumber: expect.stringMatching(/^TA-[0-9A-F]{8}$/),
      userId: 'usr_1',
      status: 'confirmed',
      payment: { method: 'cod', methodLabel: 'Cash on Delivery', status: 'cod_due', amount: 808 },
      estimatedDeliveryDate: '2026-12-10',
      deliveryAddress: expect.objectContaining({ id: 'addr_home', postalCode: '282001' }),
    });
    expect(order.tailors[0]).toMatchObject({ name: 'Near Tailor', distanceLabel: '4.3 km away' });
    expect(bag.entries()).toEqual([]);
    expect(assignment.assignments()).toEqual([]);

    // A repeated submit of the same checkout returns the same order.
    expect(place(d, 'cod')).toBe(order);
    expect(orders.orders().length).toBe(1);

    // Kept after a restart.
    create();
    let found: Order | null = null;
    orders.getOrder(order.id).subscribe((o) => (found = o));
    expect(found).toEqual(order);
  });

  it('should save an online order with payment pending (no gateway yet)', () => {
    const shirt = bag.addItem('f1', 'v1', 'art_shirt');
    assignment.assignTailor('t_near', [shirt]).subscribe();
    const order = place(draft(), 'online');
    expect([order.status, order.payment.status, order.payment.gatewayReference]).toEqual(['payment_pending', 'awaiting_payment', null]);
  });

  it('should refuse an invalid checkout and keep the bag', () => {
    bag.addItem('f1', 'v1', 'art_shirt'); // no tailor
    let error: unknown;
    orders.placeOrder(draft(), 'cod').subscribe({ error: (e) => (error = e) });
    expect(error).toBeInstanceOf(CheckoutValidationError);
    expect((error as CheckoutValidationError).issues.map((i) => i.code)).toEqual(['tailor_missing']);
    expect(orders.orders()).toEqual([]);
    expect(bag.entries().length).toBe(1);
  });

  it('should give different checkouts different unique ids', () => {
    const a = bag.addItem('f1', 'v1', 'art_shirt');
    assignment.assignTailor('t_near', [a]).subscribe();
    const first = place(draft(), 'cod');
    const b = bag.addItem('f1', 'v1', 'art_shirt');
    assignment.assignTailor('t_near', [b]).subscribe();
    const second = place(draft(), 'cod');
    expect(second.id).not.toBe(first.id);
    expect(orders.orders().map((o) => o.id)).toEqual([first.id, second.id]);
  });

  describe('My Orders', () => {
    afterEach(() => {
      files['orders/orders.json'] = [];
    });

    it('should list every placed order of the signed-in user, newest first, with its status history', () => {
      const first = placeShirt('cod');
      vi.setSystemTime(new Date('2026-12-05T11:00:00'));
      const second = placeShirt('online');
      const list = mine();
      expect(list.serverError).toBe(false);
      expect(list.orders.map((o) => o.id)).toEqual([second.id, first.id]);
      expect(first.statusHistory).toEqual([{ status: 'confirmed', at: first.createdAt }]);
      expect(second.statusHistory.map((e) => e.status)).toEqual(['payment_pending']);

      // Kept after a restart.
      create();
      expect(mine().orders.map((o) => o.id)).toEqual([second.id, first.id]);
    });

    it("should not list another user's orders, and keep a guest's orders apart", () => {
      placeShirt();
      user.set({ id: 'usr_2', name: 'Other', mobileNumber: '8888888888', countryCode: '+91' } as UserProfile);
      create();
      expect(mine().orders).toEqual([]);
      user.set(null);
      create();
      expect(mine().orders).toEqual([]);
    });

    it("should add the user's server orders and say when they could not be loaded", () => {
      const placed = placeShirt();
      files['orders/orders.json'] = [
        makeOrder({ id: 'ord_server', createdAt: '2026-11-20T10:00:00.000Z', updatedAt: '2026-11-25T10:00:00.000Z', status: 'delivered' }),
        makeOrder({ id: 'ord_other', userId: 'usr_2' }),
        { id: 'broken' },
      ];
      create();
      const list = mine();
      expect(list.orders.map((o) => o.id)).toEqual([placed.id, 'ord_server']);
      expect(list.orders[1].statusHistory.at(-1)?.status).toBe('delivered');

      files['orders/orders.json'] = null; // failed to load
      create();
      expect(mine()).toEqual({ orders: [expect.objectContaining({ id: placed.id })], serverError: true });
    });

    it('should upgrade orders saved by the previous version', () => {
      const { statusHistory, updatedAt, deliveredAt, ...old } = makeOrder();
      localStorage.setItem(OrderService.STORAGE_KEY, JSON.stringify([{ ...old, status: 'placed' }]));
      create();
      expect(mine().orders).toEqual([expect.objectContaining({ id: old.id, status: 'confirmed', statusHistory: [{ status: 'confirmed', at: old.createdAt }] })]);
    });

    it('should cancel a confirmed order, keep it cancelled after a restart, and refuse once stitching started', () => {
      const order = placeShirt();
      let cancelled: Order | undefined;
      orders.cancelOrder(order.id, 'Cancelled by customer').subscribe((o) => (cancelled = o));
      expect(cancelled).toMatchObject({ id: order.id, status: 'cancelled', payment: { status: 'not_due' } });
      expect(cancelled!.statusHistory.map((e) => e.status)).toEqual(['confirmed', 'cancelled']);

      create();
      let found: Order | null = null;
      orders.getOrder(order.id).subscribe((o) => (found = o));
      expect(found!.status).toBe('cancelled');
      expect(orders.orders().length).toBe(1); // no duplicate

      let error: unknown;
      orders.cancelOrder(order.id).subscribe({ error: (e) => (error = e) });
      expect(error).toBeInstanceOf(OrderActionError);
      expect((error as Error).message).toBe('This order can no longer be cancelled.');

      files['orders/orders.json'] = [makeOrder({ id: 'ord_stitching' }, ['confirmed', 'processing', 'stitching'])];
      create();
      orders.cancelOrder('ord_stitching').subscribe({ error: (e) => (error = e) });
      expect((error as Error).message).toBe('This order can no longer be cancelled.');
      orders.cancelOrder('ord_missing').subscribe({ error: (e) => (error = e) });
      expect((error as Error).message).toBe('This order was not found.');
    });

    it('should record the tailor stages, allow a new trial after an alteration and never move back otherwise', () => {
      const order = placeShirt();
      for (const s of ['processing', 'stitching', 'stitched', 'trial', 'alteration'] as const) expect(orders.recordFulfilmentStatus(order.id, s)?.status).toBe(s);
      expect(orders.recordFulfilmentStatus(order.id, 'trial')?.status).toBe('trial');
      expect(orders.recordFulfilmentStatus(order.id, 'stitching')).toBeNull();
      for (const s of ['trial_completed', 'ready', 'delivered'] as const) orders.recordFulfilmentStatus(order.id, s);
      const done = orders.orders().find((o) => o.id === order.id)!;
      expect(done.statusHistory.map((e) => e.status)).toEqual(['confirmed', 'processing', 'stitching', 'stitched', 'trial', 'alteration', 'trial', 'trial_completed', 'ready', 'delivered']);
      expect(done.deliveredAt).toBeTruthy();
    });
  });
});
