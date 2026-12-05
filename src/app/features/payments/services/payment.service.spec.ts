import { describe, it, expect, beforeEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { PaymentService } from './payment.service';
import { MockDataService } from '../../../core/mock/mock-data.service';
import { Order, PaymentInitiation, PaymentSettings } from '../../orders/models/order.models';
import { makePaymentSettings } from '../../../testing/mock-checkout';

describe('PaymentService', () => {
  let service: PaymentService;
  let file: unknown;

  beforeEach(() => {
    file = makePaymentSettings();
    TestBed.configureTestingModule({
      providers: [{ provide: MockDataService, useValue: { load: (_: string, empty: unknown) => of(file ?? empty) } }],
    });
    service = TestBed.inject(PaymentService);
  });

  const read = () => {
    let s!: PaymentSettings;
    service.getSettings().subscribe((v) => (s = v));
    return s;
  };

  it('should read the payment methods and the gateway setting', () => {
    expect(read().methods.map((m) => [m.id, m.isEnabled])).toEqual([['online', true], ['cod', true]]);
    expect(read().gateway.provider).toBeNull();
    file = null;
    expect(read()).toEqual({ methods: [], gateway: { provider: null } });
  });

  it('should never report an online payment as done while no gateway is integrated', () => {
    const order = (method: 'online' | 'cod') => ({ payment: { method } }) as Order;
    const results: PaymentInitiation[] = [];
    service.initiatePayment(order('online')).subscribe((r) => results.push(r));
    service.initiatePayment(order('cod')).subscribe((r) => results.push(r));
    expect(results).toEqual([{ status: 'gateway_not_configured' }, { status: 'not_required' }]);
  });
});
