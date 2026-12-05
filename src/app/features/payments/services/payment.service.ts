import { Injectable, inject } from '@angular/core';
import { Observable, map, of } from 'rxjs';
import { Order, PaymentInitiation, PaymentSettings } from '../../orders/models/order.models';
import { MockDataService } from '../../../core/mock/mock-data.service';

const EMPTY_SETTINGS: PaymentSettings = { methods: [], gateway: { provider: null } };

/**
 * PaymentService — payment options and the hand-off to a payment gateway.
 *
 * No gateway is integrated yet (`gateway.provider` is null in
 * settings/payment-methods.json), so an online payment is never reported as
 * successful: the order is saved with payment `awaiting_payment`.
 *
 * Integration point: in `initiatePayment`, create the gateway order/session on
 * the backend (e.g. POST /api/v1/orders/{id}/payments), open the gateway
 * checkout, and let the backend confirm the result via the gateway webhook;
 * then update the order's payment status from GET /api/v1/orders/{id}.
 */
@Injectable({
  providedIn: 'root',
})
export class PaymentService {
  private readonly mockData = inject(MockDataService);
  private readonly settingsPath = 'settings/payment-methods.json';

  public getSettings(): Observable<PaymentSettings> {
    return this.mockData.load<PaymentSettings>(this.settingsPath, EMPTY_SETTINGS).pipe(
      map((s) => ({
        methods: Array.isArray(s?.methods) ? s.methods : [],
        gateway: { provider: s?.gateway?.provider ?? null },
      }))
    );
  }

  /** Starts the payment of an order. Cash on Delivery needs none. */
  public initiatePayment(order: Order): Observable<PaymentInitiation> {
    if (order.payment.method === 'cod') return of({ status: 'not_required' });
    return this.getSettings().pipe(
      // A configured provider is where the gateway call goes; none is integrated yet.
      map((): PaymentInitiation => ({ status: 'gateway_not_configured' }))
    );
  }
}
