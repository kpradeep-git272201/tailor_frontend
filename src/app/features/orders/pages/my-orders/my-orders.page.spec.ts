import { describe, it, expect, vi } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { BehaviorSubject, Observable, Subject, of } from 'rxjs';
import { NavController } from '@ionic/angular';
import { MyOrdersPage } from './my-orders.page';
import { MyOrders, OrderService } from '../../../../core/services/order.service';
import { OrderStatusSettings } from '../../../../core/models/order.models';
import { makeOrder, makeOrderStatusSettings } from '../../../../core/testing/mock-checkout';

describe('MyOrdersPage', () => {
  let fixture: ComponentFixture<MyOrdersPage>;
  let navCtrl: { navigateForward: ReturnType<typeof vi.fn>; navigateRoot: ReturnType<typeof vi.fn>; navigateBack: ReturnType<typeof vi.fn> };

  const confirmed = makeOrder({ id: 'o_new', orderNumber: 'TA-NEW00001', createdAt: '2026-12-05T10:00:00.000Z' });
  const stitching = makeOrder({ id: 'o_stitch', orderNumber: 'TA-STITCH01' }, ['confirmed', 'processing', 'stitching']);
  const delivered = makeOrder({ id: 'o_done', orderNumber: 'TA-DONE0001' }, ['confirmed', 'processing', 'stitching', 'ready', 'delivered']);
  const cancelled = makeOrder(
    { id: 'o_cancel', orderNumber: 'TA-CANCEL01', payment: { ...confirmed.payment, method: 'online', methodLabel: 'Online Payment', status: 'not_due' } },
    ['payment_pending', 'cancelled']
  );

  async function open(settings$: Observable<OrderStatusSettings | null>, orders$: Observable<MyOrders>) {
    TestBed.resetTestingModule();
    navCtrl = { navigateForward: vi.fn(), navigateRoot: vi.fn(), navigateBack: vi.fn() };
    await TestBed.configureTestingModule({
      imports: [MyOrdersPage],
      providers: [
        { provide: NavController, useValue: navCtrl },
        { provide: OrderService, useValue: { getStatusSettings: () => settings$, getMyOrders: () => orders$ } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(MyOrdersPage);
    fixture.detectChanges();
  }

  const el = () => fixture.nativeElement as HTMLElement;
  const text = (sel: string, root: ParentNode = el()) => root.querySelector(sel)?.textContent?.replace(/\s+/g, ' ').trim();
  const all = (sel: string) => [...el().querySelectorAll(sel)].map((n) => n.textContent?.replace(/\s+/g, ' ').trim());
  const click = (sel: string) => {
    (el().querySelector(sel) as HTMLElement).click();
    fixture.detectChanges();
  };

  it('should list all orders with their card details', async () => {
    await open(of(makeOrderStatusSettings()), of({ orders: [confirmed, stitching, delivered, cancelled], serverError: false }));
    expect(all('.filter-chip')).toEqual(['All 4', 'Active 2', 'History 1', 'Cancelled 1']);
    expect(all('.order-number')).toEqual(['Order TA-NEW00001', 'Order TA-STITCH01', 'Order TA-DONE0001', 'Order TA-CANCEL01']);
    expect(all('.order-status')).toEqual(['Confirmed', 'Stitching', 'Delivered', 'Cancelled']);

    const card = el().querySelector('[data-order-id="o_new"]')!;
    expect(text('.order-date', card)).toBe('Placed on 5 Dec 2026');
    expect(text('.order-title', card)).toBe('Shirt');
    expect(text('.order-fabric', card)).toBe('Cotton Fabric · Mint');
    expect(text('.order-qty', card)).toBe('Qty 2');
    expect(text('.order-tailor', card)).toBe('Tailor: Master Rajesh');
    expect(text('.order-total', card)).toBe('₹1,607');
    expect(text('.order-payment', card)).toBe('Cash on Delivery · Pay on delivery');
    expect(text('.order-delivery', card)).toBe('11 Dec 2026');
    expect((card.querySelector('.order-img') as HTMLImageElement).getAttribute('src')).toBe('shirt.png');
    expect(card.querySelector('.order-status')!.classList).toContain('tone-info');

    expect(all('.order-delivery')).toEqual(['11 Dec 2026', '11 Dec 2026', '9 Dec 2026', '6 Dec 2026']);
    expect(text('[data-order-id="o_cancel"] .order-payment')).toBe('Online Payment · No payment due');
  });

  it('should filter by Active, History and Cancelled, with an empty message per filter', async () => {
    await open(of(makeOrderStatusSettings()), of({ orders: [confirmed, stitching], serverError: false }));
    click('[data-filter="active"]');
    expect(all('.order-number')).toEqual(['Order TA-NEW00001', 'Order TA-STITCH01']);
    expect(el().querySelector('[data-filter="active"]')!.getAttribute('aria-selected')).toBe('true');
    click('[data-filter="history"]');
    expect(el().querySelector('.order-card')).toBeNull();
    expect(text('.category-empty h2')).toBe('No past orders');
    click('[data-filter="cancelled"]');
    expect(text('.category-empty h2')).toBe('No cancelled orders');
  });

  it('should open the order details', async () => {
    await open(of(makeOrderStatusSettings()), of({ orders: [confirmed], serverError: false }));
    click('.view-details-btn');
    expect(navCtrl.navigateForward).toHaveBeenCalledWith(['/orders', 'o_new']);
  });

  it('should show new orders as they are placed', async () => {
    const orders$ = new BehaviorSubject<MyOrders>({ orders: [], serverError: false });
    await open(of(makeOrderStatusSettings()), orders$);
    expect(text('.empty-orders h2')).toBe('No orders yet');
    click('.shop-btn');
    expect(navCtrl.navigateRoot).toHaveBeenCalledWith('/home');

    orders$.next({ orders: [confirmed], serverError: false });
    fixture.detectChanges();
    expect(all('.order-number')).toEqual(['Order TA-NEW00001']);
  });

  it('should show loading, then an error with a retry when the statuses cannot be loaded', async () => {
    const settings$ = new Subject<OrderStatusSettings | null>();
    await open(settings$, of({ orders: [confirmed], serverError: false }));
    expect(el().querySelector('.orders-loading')).not.toBeNull();
    settings$.next(null);
    fixture.detectChanges();
    expect(text('.orders-state h2')).toBe("Couldn't load your orders");
    click('.retry-btn');
    expect(el().querySelector('.orders-loading')).not.toBeNull();
    settings$.next(makeOrderStatusSettings());
    fixture.detectChanges();
    expect(all('.order-number')).toEqual(['Order TA-NEW00001']);
  });

  it('should say when server orders could not be loaded', async () => {
    await open(of(makeOrderStatusSettings()), of({ orders: [confirmed], serverError: true }));
    expect(text('.server-error')).toContain('Showing orders saved on this device');
  });
});
