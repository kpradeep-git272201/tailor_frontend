import { MediaUrlPipe } from '../../../../core/media/media-url.pipe';
import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { AsyncPipe, DatePipe, DecimalPipe } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { IonContent, IonRouterOutlet, NavController } from '@ionic/angular';
import { BehaviorSubject, combineLatest, map, startWith, switchMap } from 'rxjs';
import { CheckoutItem, Order } from '../../models/order.models';
import { OrderActionError, OrderService } from '../../services/order.service';
import { ADDRESS_LABEL_TEXT, formatAddressLines, toLocalPhone } from '../../../customer/utils/address.utils';
import {
  canCustomerCancel,
  orderDeliveryInfo,
  orderTimeline,
  paymentStatusDefinition,
  statusDefinition,
} from '../../utils/order-tracking.utils';
import { OrderMeasurementsPanelComponent } from '../../../measurements/components/order-measurements-panel/order-measurements-panel.component';

/**
 * Order Details — /orders/:id
 *
 * The full order snapshot from OrderService: status and timeline (only the
 * stages that apply), articles with their tailor and prices, tailors, delivery
 * address, bill and payment, and the acceptance and measurement workflow of each
 * tailor (OrderMeasurementsPanelComponent). The customer can cancel while the status allows it
 * (settings/order-statuses.json).
 */
@Component({
  selector: 'app-order-details',
  templateUrl: './order-details.page.html',
  styleUrls: ['./order-details.page.scss'],
  standalone: true,
  imports: [AsyncPipe, IonContent, DecimalPipe, DatePipe, OrderMeasurementsPanelComponent, MediaUrlPipe],
})
export class OrderDetailsPage {
  private readonly orderService = inject(OrderService);
  private readonly route = inject(ActivatedRoute);
  private readonly navCtrl = inject(NavController);
  private readonly outlet = inject(IonRouterOutlet, { optional: true });
  private readonly reload$ = new BehaviorSubject<void>(undefined);

  /** undefined while loading. */
  private readonly data = toSignal(
    combineLatest([this.route.paramMap.pipe(map((p) => p.get('id') ?? '')), this.reload$]).pipe(
      switchMap(([id]) =>
        combineLatest([this.orderService.getStatusSettings(), this.orderService.getOrder(id)]).pipe(
          map(([settings, order]) => ({ settings, order })),
          startWith(undefined)
        )
      )
    ),
    { initialValue: undefined }
  );

  public readonly isLoading = computed(() => this.data() === undefined);
  public readonly loadFailed = computed(() => this.data()?.settings === null);
  /** null when there is no such order (once loaded). */
  public readonly order = computed<Order | null>(() => this.data()?.order ?? null);

  public readonly status = computed(() => {
    const d = this.data();
    return d?.settings && d.order ? statusDefinition(d.settings, d.order.status) : null;
  });
  public readonly paymentStatus = computed(() => {
    const d = this.data();
    return d?.settings && d.order ? paymentStatusDefinition(d.settings, d.order.payment.status) : null;
  });
  public readonly timeline = computed(() => {
    const d = this.data();
    return d?.settings && d.order ? orderTimeline(d.order, d.settings) : [];
  });
  public readonly delivery = computed(() => {
    const d = this.data();
    return d?.settings && d.order ? orderDeliveryInfo(d.order, d.settings) : null;
  });
  public readonly canCancel = computed(() => {
    const d = this.data();
    return !!d?.settings && !!d.order && canCustomerCancel(d.order, d.settings);
  });
  public readonly cancelNote = computed(() => {
    const o = this.order();
    return o?.status === 'cancelled' ? (o.statusHistory.at(-1)?.note ?? null) : null;
  });

  public readonly addressLines = computed(() => {
    const o = this.order();
    return o ? formatAddressLines(o.deliveryAddress) : [];
  });
  public readonly addressLabel = computed(() => {
    const o = this.order();
    return o ? ADDRESS_LABEL_TEXT[o.deliveryAddress.label] : '';
  });
  public readonly phone = computed(() => {
    const o = this.order();
    return o?.deliveryAddress.phoneNumber ? '+91 ' + toLocalPhone(o.deliveryAddress.phoneNumber) : '';
  });

  public readonly tailorNames = computed(() => Object.fromEntries((this.order()?.tailors ?? []).map((t) => [t.tailorId, t.name])));

  public readonly confirmingCancel = signal(false);
  public readonly isCancelling = signal(false);
  public readonly cancelError = signal<string | null>(null);

  public tailorName(item: CheckoutItem): string {
    return this.order()?.tailors.find((t) => t.tailorId === item.tailorId)?.name ?? '';
  }

  public onAskCancel(): void {
    this.cancelError.set(null);
    this.confirmingCancel.set(true);
  }

  public onKeepOrder(): void {
    this.confirmingCancel.set(false);
  }

  public onConfirmCancel(): void {
    const o = this.order();
    if (!o || this.isCancelling()) return;
    this.isCancelling.set(true);
    this.orderService.cancelOrder(o.id, 'Cancelled by customer').subscribe({
      next: () => {
        this.isCancelling.set(false);
        this.confirmingCancel.set(false);
      },
      error: (err: unknown) => {
        this.isCancelling.set(false);
        this.confirmingCancel.set(false);
        this.cancelError.set(err instanceof OrderActionError ? err.message : 'Could not cancel the order. Please try again.');
      },
    });
  }

  public onRetry(): void {
    this.reload$.next();
  }

  public onBack(): void {
    if (this.outlet?.canGoBack()) this.navCtrl.back();
    else this.navCtrl.navigateBack('/orders');
  }

  public onAllOrders(): void {
    this.navCtrl.navigateBack('/orders');
  }

  public onImageError(event: Event): void {
    const img = event.target as HTMLImageElement;
    const fallback = 'assets/images/articles/shirt_front.png';
    if (!img.src.includes(fallback)) img.src = fallback;
  }
}
