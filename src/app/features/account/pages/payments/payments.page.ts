import { Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { DatePipe, DecimalPipe } from '@angular/common';
import { IonContent, IonRouterOutlet, NavController } from '@ionic/angular';
import { BehaviorSubject, combineLatest, map, startWith, switchMap } from 'rxjs';
import { OrderService } from '../../../../core/services/order.service';
import { PaymentService } from '../../../../core/services/payment.service';
import { paymentStatusDefinition } from '../../../../core/utils/order-tracking.utils';
import { AppIconComponent } from '../../../../shared/components/app-icon/app-icon.component';

/**
 * Payment Methods — /account/payments
 *
 * The payment options (settings/payment-methods.json via PaymentService) and the
 * transaction history: the payment of each of the user's orders (OrderService),
 * with its status label from settings/order-statuses.json. No card or UPI
 * details are stored: there is no payment gateway yet.
 */
@Component({
  selector: 'app-payments',
  templateUrl: './payments.page.html',
  styleUrls: ['./payments.page.scss'],
  standalone: true,
  imports: [IonContent, DecimalPipe, DatePipe, AppIconComponent],
})
export class PaymentsPage {
  private readonly navCtrl = inject(NavController);
  private readonly outlet = inject(IonRouterOutlet, { optional: true });
  private readonly orderService = inject(OrderService);
  private readonly paymentService = inject(PaymentService);
  private readonly reload$ = new BehaviorSubject<void>(undefined);

  private readonly data = toSignal(
    this.reload$.pipe(
      switchMap(() =>
        combineLatest([this.paymentService.getSettings(), this.orderService.getMyOrders(), this.orderService.getStatusSettings()]).pipe(
          map(([payment, mine, statuses]) => ({ payment, orders: mine.orders, statuses })),
          startWith(undefined)
        )
      )
    ),
    { initialValue: undefined }
  );

  public readonly isLoading = computed(() => this.data() === undefined);
  public readonly loadFailed = computed(() => !!this.data() && (!this.data()!.statuses || !this.data()!.payment.methods.length));
  public readonly methods = computed(() => this.data()?.payment.methods ?? []);
  public readonly gatewayReady = computed(() => !!this.data()?.payment.gateway.provider);

  public readonly transactions = computed(() => {
    const d = this.data();
    if (!d?.statuses) return [];
    return d.orders.map((o) => {
      const status = paymentStatusDefinition(d.statuses!, o.payment.status);
      return {
        id: o.id,
        orderNumber: o.orderNumber,
        at: o.createdAt,
        method: o.payment.methodLabel,
        amount: o.payment.amount,
        statusLabel: status?.label ?? o.payment.status,
        tone: status?.tone ?? 'info',
        reference: o.payment.gatewayReference,
      };
    });
  });

  public onOpenOrder(id: string): void {
    this.navCtrl.navigateForward(['/orders', id]);
  }

  public onRetry(): void {
    this.reload$.next();
  }

  public onBack(): void {
    if (this.outlet?.canGoBack()) this.navCtrl.back();
    else this.navCtrl.navigateBack('/account');
  }
}
