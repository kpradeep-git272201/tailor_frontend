import { describe, it, expect, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { of } from 'rxjs';
import { NavController } from '@ionic/angular';
import { OrderConfirmationPage } from './order-confirmation.page';
import { OrderService } from '../../../../core/services/order.service';
import { Order } from '../../../../core/models/order.models';
import { makeAddress } from '../../../../core/testing/mock-checkout';

describe('OrderConfirmationPage', () => {
  const { isDefault, createdAt, updatedAt, ...address } = makeAddress();
  const cod: Order = {
    id: 'ord_7f3k9q2m-1111-4222-8333-444455556666',
    orderNumber: 'TA-7F3K9Q2M',
    userId: 'usr_1',
    status: 'confirmed',
    statusHistory: [{ status: 'confirmed', at: '2026-12-05T10:00:00.000Z' }],
    createdAt: '2026-12-05T10:00:00.000Z',
    updatedAt: '2026-12-05T10:00:00.000Z',
    deliveredAt: null,
    items: [{
      cartItemId: 'c1', fabricId: 'f1', fabricName: 'Cotton Fabric', categoryName: 'Cotton', variantId: 'v1', colorName: 'Mint', articleId: 'art_shirt',
      articleName: 'Shirt', image: '', quantity: 2, fabricUnitPrice: 499, fabricTotal: 998, stitchingUnitPrice: 300, stitchingPriceSource: 'tailor',
      stitchingTotal: 600, itemTotal: 1598, tailorId: 't_rajesh', tentativeDeliveryDate: '2026-12-11',
    }],
    tailors: [{
      tailorId: 't_rajesh', name: 'Master Rajesh', imageUrl: '', specialty: '', rating: 4.9, contactLabel: '', distanceKm: 4.29, distanceLabel: '4.3 km away',
      deliveryArea: 'inside', cartItemIds: ['c1'], articleCount: 2, stitchingTotal: 600, deliveryDate: '2026-12-11',
    }],
    deliveryAddress: address,
    billing: { currency: 'INR', itemCount: 2, fabricTotal: 998, stitchingTotal: 600, deliveryCharge: 0, handlingCharge: 9, grandTotal: 1607 },
    estimatedDeliveryDate: '2026-12-11',
    payment: { method: 'cod', methodLabel: 'Cash on Delivery', status: 'cod_due', amount: 1607, currency: 'INR', gatewayReference: null },
    idempotencyKey: 'ck_1',
  };
  const online: Order = {
    ...cod,
    status: 'payment_pending',
    payment: { ...cod.payment, method: 'online', methodLabel: 'Online Payment', status: 'awaiting_payment' },
  };

  function open(order: Order | null) {
    TestBed.resetTestingModule();
    const navCtrl = { navigateRoot: vi.fn(), navigateForward: vi.fn() };
    const getOrder = vi.fn(() => of(order));
    TestBed.configureTestingModule({
      imports: [OrderConfirmationPage],
      providers: [
        { provide: NavController, useValue: navCtrl },
        { provide: OrderService, useValue: { getOrder } },
        { provide: ActivatedRoute, useValue: { paramMap: of(convertToParamMap({ id: cod.id })) } },
      ],
    });
    const fixture = TestBed.createComponent(OrderConfirmationPage);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    const text = (sel: string) => el.querySelector(sel)?.textContent?.replace(/\s+/g, ' ').trim();
    return { el, text, navCtrl, getOrder, fixture };
  }

  it('should confirm a Cash on Delivery order with its id and summary', () => {
    const { el, text, navCtrl, getOrder, fixture } = open(cod);
    expect(getOrder).toHaveBeenCalledWith(cod.id);
    expect(text('.confirm-title')).toBe('Order confirmed');
    expect(text('.confirm-number')).toBe('Order TA-7F3K9Q2M');
    expect(text('.confirm-id')).toBe(`ID: ${cod.id}`);
    expect(text('.summary-payment')).toBe('Cash on Delivery · Pay on delivery');
    expect(text('.summary-eta')).toBe('11 Dec 2026');
    expect(text('.summary-address')).toBe('Flat 302, Shanti Apartments, MG Road, Pratap Pura, Near Collectorate, Agra, Uttar Pradesh 282001');
    expect(text('.summary-tailor')).toBe('Master Rajesh · 4.3 km away · 2 articles');
    expect(text('.summary-total')).toBe('₹1,607');
    expect(el.querySelector('.payment-pending')).toBeNull();
    (el.querySelector('.continue-btn') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(navCtrl.navigateRoot).toHaveBeenCalledWith('/home');
  });

  it('should open the order in My Orders', () => {
    const { el, navCtrl, fixture } = open(cod);
    (el.querySelector('.view-order-btn') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(navCtrl.navigateForward).toHaveBeenCalledWith(['/orders', cod.id]);
  });

  it('should show an online order as payment pending, never as paid', () => {
    const { text } = open(online);
    expect(text('.confirm-title')).toBe('Order placed, payment pending');
    expect(text('.summary-payment')).toBe('Online Payment · Pending');
    expect(text('.payment-pending')).toContain('no money has been taken');
    expect(text('.summary-row.grand span')).toBe('Amount due');
  });

  it('should say when the order does not exist', () => {
    const { text } = open(null);
    expect(text('.confirm-title')).toBe('Order not found');
  });
});
