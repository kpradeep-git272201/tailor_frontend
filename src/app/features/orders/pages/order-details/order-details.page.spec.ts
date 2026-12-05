import { describe, it, expect, vi } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { BehaviorSubject, of, throwError } from 'rxjs';
import { IonRouterOutlet, NavController } from '@ionic/angular';
import { OrderDetailsPage } from './order-details.page';
import { OrderActionError, OrderService } from '../../../../core/services/order.service';
import { Order, OrderStatusSettings } from '../../../../core/models/order.models';
import { cancelledOrder } from '../../../../core/utils/order-tracking.utils';
import { makeOrder, makeOrderStatusSettings } from '../../../../core/testing/mock-checkout';

describe('OrderDetailsPage', () => {
  let fixture: ComponentFixture<OrderDetailsPage>;
  let navCtrl: { back: ReturnType<typeof vi.fn>; navigateBack: ReturnType<typeof vi.fn> };
  let order$: BehaviorSubject<Order | null>;
  let cancelOrder: ReturnType<typeof vi.fn>;

  async function open(order: Order | null, settings: OrderStatusSettings | null = makeOrderStatusSettings(), canGoBack = false) {
    TestBed.resetTestingModule();
    navCtrl = { back: vi.fn(), navigateBack: vi.fn() };
    order$ = new BehaviorSubject(order);
    cancelOrder = vi.fn((id: string, note: string) => {
      const updated = cancelledOrder(order$.value!, '2026-12-06T08:00:00.000Z', note);
      order$.next(updated);
      return of(updated);
    });
    const getOrder = vi.fn(() => order$);
    await TestBed.configureTestingModule({
      imports: [OrderDetailsPage],
      providers: [
        { provide: NavController, useValue: navCtrl },
        { provide: IonRouterOutlet, useValue: { canGoBack: () => canGoBack } },
        { provide: OrderService, useValue: { getStatusSettings: () => of(settings), getOrder, cancelOrder } },
        { provide: ActivatedRoute, useValue: { paramMap: of(convertToParamMap({ id: order?.id ?? 'ord_x' })) } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(OrderDetailsPage);
    fixture.detectChanges();
    return getOrder;
  }

  const el = () => fixture.nativeElement as HTMLElement;
  const text = (sel: string) => el().querySelector(sel)?.textContent?.replace(/\s+/g, ' ').trim();
  const all = (sel: string) => [...el().querySelectorAll(sel)].map((n) => n.textContent?.replace(/\s+/g, ' ').trim());
  const delivery = () => [text('.delivery-line span'), text('.delivery-date')];
  const steps = () => [...el().querySelectorAll('.timeline-step')].map((n) => `${n.getAttribute('data-status')}:${[...n.classList].find((c) => c.startsWith('state-'))}`);
  const click = (sel: string) => {
    (el().querySelector(sel) as HTMLElement).click();
    fixture.detectChanges();
  };

  it('should show the order, its articles, tailor, address, bill and payment', async () => {
    const order = makeOrder();
    const getOrder = await open(order);
    expect(getOrder).toHaveBeenCalledWith(order.id);
    expect(text('.order-number')).toBe('Order TA-7F3K9Q2M');
    expect(text('.order-id')).toBe(`ID: ${order.id}`);
    expect(text('.order-status')).toBe('Confirmed');
    expect(delivery()).toEqual(['Tentative delivery', 'Fri, 11 Dec 2026']);

    expect(all('.detail-item-name')).toEqual(['Shirt · Cotton Fabric']);
    expect(all('.detail-item-meta')).toEqual(['Fabric: Cotton · Mint · Qty 2', 'Tailor: Master Rajesh']);
    expect(all('.detail-stitching')).toEqual(['₹600']);
    expect(all('.detail-item-total dd')).toEqual(['₹1,598']);

    expect(text('.tailor-name')).toBe('Master Rajesh');
    expect(text('.tailor-meta')).toBe('Suits · ★ 4.9 · 4.3 km away');
    expect([text('.tailor-stitching'), text('.tailor-date')]).toEqual(['₹600', '11 Dec 2026']);

    expect([text('.address-label'), text('.address-name strong')]).toEqual(['Home', 'Test Customer']);
    expect(all('.address-line')).toEqual([
      'Flat 302, Shanti Apartments',
      'MG Road, Pratap Pura, Near Collectorate',
      'Agra, Uttar Pradesh 282001',
      'Phone: +91 9999999999',
    ]);
    expect([text('.bill-fabric'), text('.bill-stitching'), text('.bill-delivery'), text('.bill-handling'), text('.bill-grand')]).toEqual([
      '₹998', '₹600', 'Free', '₹9', '₹1,607',
    ]);
    expect([text('.payment-method'), text('.payment-status'), text('.payment-amount')]).toEqual(['Cash on Delivery', 'Pay on delivery', '₹1,607']);
  });

  it('should show only the stages that apply to the order', async () => {
    await open(makeOrder({}, ['confirmed']));
    expect(steps()).toEqual(['confirmed:state-current', 'processing:state-upcoming', 'stitching:state-upcoming', 'ready:state-upcoming', 'delivered:state-upcoming']);
    expect(el().querySelector('[data-status="confirmed"]')!.getAttribute('aria-current')).toBe('step');

    await open(makeOrder({}, ['confirmed', 'processing', 'stitching', 'trial', 'ready', 'delivered']));
    expect(steps()).toEqual([
      'confirmed:state-done', 'processing:state-done', 'stitching:state-done', 'trial:state-done', 'ready:state-done', 'delivered:state-done',
    ]);
    expect(delivery()).toEqual(['Delivered on', '10 Dec 2026']);
    expect(el().querySelector('.cancel-btn')).toBeNull();
  });

  it('should cancel after the customer confirms, and then show the cancelled timeline', async () => {
    await open(makeOrder({}, ['confirmed', 'processing']));
    click('.cancel-btn');
    expect(text('.cancel-title')).toBe('Cancel this order?');
    click('.keep-btn');
    expect(cancelOrder).not.toHaveBeenCalled();

    click('.cancel-btn');
    click('.confirm-cancel-btn');
    expect(cancelOrder).toHaveBeenCalledWith('ord_7f3k9q2m-1111-4222-8333-444455556666', 'Cancelled by customer');
    expect(text('.order-status')).toBe('Cancelled');
    expect(steps()).toEqual(['confirmed:state-done', 'processing:state-done', 'cancelled:state-cancelled']);
    expect(delivery()).toEqual(['Cancelled on', '6 Dec 2026']);
    expect(text('.payment-status')).toBe('No payment due');
    expect(text('.cancel-note')).toBe('Cancelled by customer');
    expect(el().querySelector('.cancel-btn')).toBeNull();
  });

  it('should show why cancelling failed', async () => {
    await open(makeOrder());
    cancelOrder.mockReturnValue(throwError(() => new OrderActionError('This order can no longer be cancelled.')));
    click('.cancel-btn');
    click('.confirm-cancel-btn');
    expect(text('.cancel-error')).toBe('This order can no longer be cancelled.');
  });

  it('should not offer cancelling once stitching has started', async () => {
    await open(makeOrder({}, ['confirmed', 'processing', 'stitching']));
    expect(el().querySelector('.cancel-btn')).toBeNull();
  });

  it('should show the online payment as pending', async () => {
    const order = makeOrder({}, ['payment_pending']);
    await open({ ...order, payment: { ...order.payment, method: 'online', methodLabel: 'Online Payment', status: 'awaiting_payment' } });
    expect(text('.order-status')).toBe('Payment Pending');
    expect(text('.payment-status')).toBe('Payment pending');
    expect(text('.payment-pending')).toContain('no money has been taken');
    expect(steps()[0]).toBe('payment_pending:state-current');
  });

  it('should show not found and error states, and go back to My Orders', async () => {
    await open(null);
    expect(text('.details-state h2')).toBe('Order not found');
    click('.details-state .btn-primary');
    expect(navCtrl.navigateBack).toHaveBeenCalledWith('/orders');

    await open(makeOrder(), null);
    expect(text('.details-state h2')).toBe("Couldn't load this order");

    await open(makeOrder(), makeOrderStatusSettings(), true);
    click('.back-btn');
    expect(navCtrl.back).toHaveBeenCalled();
  });
});
