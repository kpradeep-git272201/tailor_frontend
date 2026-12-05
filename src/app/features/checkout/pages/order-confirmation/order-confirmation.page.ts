import { Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { DatePipe, DecimalPipe } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { IonContent, NavController } from '@ionic/angular';
import { map, switchMap } from 'rxjs';
import { OrderService } from '../../../orders/services/order.service';
import { ADDRESS_LABEL_TEXT, formatAddressInline } from '../../../customer/utils/address.utils';

/**
 * Order Confirmation — /orders/:id/confirmation
 *
 * Shows the placed order snapshot (OrderService): order number, payment state,
 * delivery address, tailors, estimated delivery and total, with a link to the
 * order in My Orders. An online order
 * without a payment gateway is shown as "payment pending", never as paid.
 */
@Component({
  selector: 'app-order-confirmation',
  templateUrl: './order-confirmation.page.html',
  styleUrls: ['./order-confirmation.page.scss'],
  standalone: true,
  imports: [IonContent, DecimalPipe, DatePipe],
})
export class OrderConfirmationPage {
  private readonly orderService = inject(OrderService);
  private readonly route = inject(ActivatedRoute);
  private readonly navCtrl = inject(NavController);

  /** undefined while loading, null when there is no such order. */
  public readonly order = toSignal(
    this.route.paramMap.pipe(
      map((p) => p.get('id') ?? ''),
      switchMap((id) => this.orderService.getOrder(id))
    ),
    { initialValue: undefined }
  );

  public readonly isPaymentPending = computed(() => this.order()?.payment.status === 'awaiting_payment');
  public readonly addressText = computed(() => {
    const o = this.order();
    return o ? formatAddressInline(o.deliveryAddress) : '';
  });
  public readonly addressLabel = computed(() => {
    const o = this.order();
    return o ? ADDRESS_LABEL_TEXT[o.deliveryAddress.label] : '';
  });

  /** Opens the order in My Orders (status, timeline, full details). */
  public onViewOrder(id: string): void {
    this.navCtrl.navigateForward(['/orders', id]);
  }

  public onContinueShopping(): void {
    this.navCtrl.navigateRoot('/home');
  }
}
