import { describe, it, expect, vi } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { BehaviorSubject, Subject, of, throwError } from 'rxjs';
import { NavController } from '@ionic/angular';
import { OrderReviewPage } from './order-review.page';
import { CheckoutValidationError, OrderService } from '../../../../core/services/order.service';
import { PaymentService } from '../../../../core/services/payment.service';
import { AddressService } from '../../../../core/services/address.service';
import { CheckoutDraft, CheckoutItem, Order } from '../../../../core/models/order.models';
import { makeAddress, makePaymentSettings } from '../../../../core/testing/mock-checkout';

describe('OrderReviewPage', () => {
  let fixture: ComponentFixture<OrderReviewPage>;
  let navCtrl: { navigateRoot: ReturnType<typeof vi.fn>; navigateBack: ReturnType<typeof vi.fn>; navigateForward: ReturnType<typeof vi.fn>; back: ReturnType<typeof vi.fn> };
  let orderService: { getCheckoutDraft: () => BehaviorSubject<CheckoutDraft>; placeOrder: ReturnType<typeof vi.fn> };
  let payment: { getSettings: ReturnType<typeof vi.fn>; initiatePayment: ReturnType<typeof vi.fn> };

  const item = (cartItemId: string, articleName: string, quantity: number, stitching: number): CheckoutItem => ({
    cartItemId, fabricId: 'f1', fabricName: 'Cotton Fabric', categoryName: 'Cotton', variantId: 'v1', colorName: 'Mint', articleId: 'art_x',
    articleName, image: 'x.png', quantity, fabricUnitPrice: 499, fabricTotal: 499 * quantity, stitchingUnitPrice: stitching,
    stitchingPriceSource: 'tailor', stitchingTotal: stitching * quantity, itemTotal: (499 + stitching) * quantity, tailorId: 't_rajesh',
    tentativeDeliveryDate: '2026-12-11',
  });
  const validDraft = (): CheckoutDraft => ({
    items: [item('c1', 'Shirt', 2, 300), item('c2', 'Pant', 1, 200)],
    tailors: [{
      tailorId: 't_rajesh', name: 'Master Rajesh', imageUrl: 'r.jpg', specialty: 'Suits', rating: 4.9, contactLabel: '', distanceKm: 4.29,
      distanceLabel: '4.3 km away', deliveryArea: 'inside', cartItemIds: ['c1', 'c2'], articleCount: 3, stitchingTotal: 800, deliveryDate: '2026-12-11',
    }],
    address: makeAddress(),
    billing: { currency: 'INR', itemCount: 3, fabricTotal: 1497, stitchingTotal: 800, deliveryCharge: 0, handlingCharge: 9, grandTotal: 2306 },
    estimatedDeliveryDate: '2026-12-11',
    issues: [],
  });
  const order = { id: 'ord_1', payment: { method: 'cod' } } as Order;

  async function open(draft: CheckoutDraft = validDraft()) {
    TestBed.resetTestingModule();
    navCtrl = { navigateRoot: vi.fn(), navigateBack: vi.fn(), navigateForward: vi.fn(), back: vi.fn() };
    const draft$ = new BehaviorSubject(draft);
    orderService = { getCheckoutDraft: () => draft$, placeOrder: vi.fn(() => of(order)) };
    payment = { getSettings: vi.fn(() => of(makePaymentSettings())), initiatePayment: vi.fn(() => of({ status: 'not_required' })) };
    await TestBed.configureTestingModule({
      imports: [OrderReviewPage],
      providers: [
        { provide: NavController, useValue: navCtrl },
        { provide: OrderService, useValue: orderService },
        { provide: PaymentService, useValue: payment },
        {
          provide: AddressService,
          useValue: { selectedAddress$: of(draft.address), detection: signal({ status: 'idle' }), autoDetectIfNeeded: vi.fn() },
        },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(OrderReviewPage);
    fixture.detectChanges();
  }

  const el = () => fixture.nativeElement as HTMLElement;
  const text = (sel: string) => el().querySelector(sel)?.textContent?.replace(/\s+/g, ' ').trim();
  const all = (sel: string) => [...el().querySelectorAll(sel)].map((n) => n.textContent?.replace(/\s+/g, ' ').trim());
  const click = (sel: string) => {
    (el().querySelector(sel) as HTMLElement).click();
    fixture.detectChanges();
  };
  const confirmBtn = () => el().querySelector<HTMLButtonElement>('.confirm-btn')!;

  it('should show products, address, tailor with distance and date, and the bill', async () => {
    await open();
    expect(all('.review-item-name')).toEqual(['Shirt · Cotton Fabric', 'Pant · Cotton Fabric']);
    expect(all('.review-item-meta')).toEqual(['Fabric: Cotton · Mint · Qty 2', 'Fabric: Cotton · Mint · Qty 1']);
    expect(all('.review-stitching')).toEqual(['₹600', '₹200']);
    expect(all('.review-item-total dd')).toEqual(['₹1,598', '₹699']);
    expect(text('.address-name strong')).toBe('Test Customer');
    expect(text('.tailor-name')).toBe('Master Rajesh');
    expect(text('.tailor-distance')).toBe('4.3 km away');
    expect(text('.tailor-stitching')).toBe('₹800');
    expect(text('.tailor-date')).toBe('11 Dec 2026');
    expect([text('.bill-fabric'), text('.bill-stitching'), text('.bill-grand')]).toEqual(['₹1,497', '₹800', '₹2,306']);
    expect(text('.bill-eta')).toBe('Estimated delivery: 11 Dec 2026');
  });

  it('should enable Confirm Order only after a payment method is chosen, and show the choice', async () => {
    await open();
    expect(confirmBtn().disabled).toBe(true);
    expect(all('.footer-issues li')).toEqual(['Please choose a payment method.']);
    click('[data-method="cod"]');
    expect(text('.payment-selected')).toBe('Selected: Cash on Delivery');
    expect(el().querySelector('.payment-pending-note')).toBeNull();
    expect(confirmBtn().disabled).toBe(false);
    expect(el().querySelector('.footer-issues')).toBeNull();

    click('[data-method="online"]');
    expect(text('.payment-selected')).toBe('Selected: Online Payment');
    expect(text('.payment-pending-note')).toContain('payment pending');
  });

  it('should place the order once and open the confirmation', async () => {
    await open();
    const pending = new Subject<Order>();
    orderService.placeOrder.mockReturnValue(pending);
    click('[data-method="cod"]');
    click('.confirm-btn');
    expect(confirmBtn().disabled).toBe(true); // submitting
    expect(text('.confirm-btn')).toBe('Placing…');
    click('.confirm-btn');
    fixture.componentInstance.onConfirm(); // a second submit (double tap) is ignored
    expect(orderService.placeOrder).toHaveBeenCalledTimes(1);
    expect(orderService.placeOrder).toHaveBeenCalledWith(expect.objectContaining({ billing: expect.objectContaining({ grandTotal: 2306 }) }), 'cod');

    pending.next(order);
    pending.complete();
    expect(payment.initiatePayment).toHaveBeenCalledWith(order);
    expect(navCtrl.navigateRoot).toHaveBeenCalledWith(['/orders', 'ord_1', 'confirmation'], { replaceUrl: true });
  });

  it('should show why the order was refused and allow another try', async () => {
    await open();
    orderService.placeOrder.mockReturnValue(throwError(() => new CheckoutValidationError([{ code: 'tailor_missing', message: 'Please select a tailor before placing your order.' }])));
    click('[data-method="cod"]');
    click('.confirm-btn');
    fixture.detectChanges();
    expect(text('.footer-issue.error')).toBe('Please select a tailor before placing your order.');
    expect(confirmBtn().disabled).toBe(false);
    expect(navCtrl.navigateRoot).not.toHaveBeenCalled();
  });

  it('should keep Confirm Order disabled while something blocks the order', async () => {
    const draft = validDraft();
    draft.tailors[0] = { ...draft.tailors[0], deliveryArea: 'outside', distanceLabel: '9.2 km away' };
    draft.issues = [{ code: 'outside_area', message: 'Master Rajesh does not deliver to your address. Please choose another tailor.' }];
    await open(draft);
    click('[data-method="cod"]');
    expect(confirmBtn().disabled).toBe(true);
    expect(all('.footer-issues li')).toEqual(['Master Rajesh does not deliver to your address. Please choose another tailor.']);
    expect(text('.tailor-warn')).toBe('Does not deliver to this address');
    click('.review-section .link-btn'); // Change tailor
    expect(navCtrl.navigateBack).toHaveBeenCalledWith('/bag');
  });

  it('should show "Distance unavailable" and an open date when they are not known', async () => {
    const draft = validDraft();
    draft.tailors[0] = { ...draft.tailors[0], distanceKm: null, distanceLabel: '', deliveryArea: 'unknown', deliveryDate: null };
    draft.estimatedDeliveryDate = null;
    await open(draft);
    expect(text('.tailor-distance')).toBe('Distance unavailable');
    expect(text('.tailor-date')).toBe('To be confirmed');
    expect(text('.bill-eta')).toBe('Estimated delivery: To be confirmed');
  });

  it('should show an empty state when nothing can be ordered', async () => {
    await open({ ...validDraft(), items: [], tailors: [], issues: [{ code: 'empty', message: 'Your bag has no articles to order.' }] });
    expect(text('.empty-review h2')).toBe('Nothing to review');
    expect(el().querySelector('.review-footer')).toBeNull();
  });
});
