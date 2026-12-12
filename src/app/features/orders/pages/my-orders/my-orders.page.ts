import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { DatePipe, DecimalPipe } from '@angular/common';
import { IonContent, IonRouterOutlet, NavController } from '@ionic/angular';
import { BehaviorSubject, combineLatest, map, merge, startWith, switchMap } from 'rxjs';
import { Order, OrderCategory, OrderStatusSettings } from '../../models/order.models';
import { OrderService } from '../../services/order.service';
import {
  countByCategory,
  filterOrders,
  orderCardSummary,
  orderDeliveryInfo,
  paymentStatusDefinition,
  statusDefinition,
} from '../../utils/order-tracking.utils';
import { MeasurementWorkflowService } from '../../../measurements/services/measurement-workflow.service';
import { customerOrderStage, workflowHeadline } from '../../../measurements/utils/measurement-workflow.utils';

type OrderFilter = OrderCategory | 'all';

/**
 * My Orders — /orders
 *
 * The signed-in user's orders from OrderService (every order placed at checkout,
 * plus the server's), newest first, filtered by All / Active / History / Cancelled.
 * Status labels, colours and categories come from settings/order-statuses.json.
 */
@Component({
  selector: 'app-my-orders',
  templateUrl: './my-orders.page.html',
  styleUrls: ['./my-orders.page.scss'],
  standalone: true,
  imports: [IonContent, DecimalPipe, DatePipe],
})
export class MyOrdersPage {
  private readonly orderService = inject(OrderService);
  private readonly navCtrl = inject(NavController);
  private readonly outlet = inject(IonRouterOutlet, { optional: true });
  private readonly reload$ = new BehaviorSubject<void>(undefined);
  private readonly measurements = inject(MeasurementWorkflowService);
  /** Measurement workflows of the orders (empty when unavailable: the cards work without them). */
  private readonly workflows = toSignal(
    merge(this.reload$, this.measurements.changes$).pipe(switchMap(() => this.measurements.workflowsOrEmpty())),
    { initialValue: [] }
  );

  /** undefined while loading; settings null when they could not be loaded. */
  private readonly data = toSignal(
    this.reload$.pipe(
      switchMap(() =>
        combineLatest([this.orderService.getStatusSettings(), this.orderService.getMyOrders()]).pipe(
          map(([settings, mine]) => ({ settings, ...mine })),
          startWith(undefined)
        )
      )
    ),
    { initialValue: undefined }
  );

  public readonly filter = signal<OrderFilter>('all');

  public readonly isLoading = computed(() => this.data() === undefined);
  public readonly loadFailed = computed(() => this.data()?.settings === null);
  public readonly serverError = computed(() => !!this.data()?.serverError);
  public readonly settings = computed<OrderStatusSettings | null>(() => this.data()?.settings ?? null);
  public readonly orders = computed<Order[]>(() => this.data()?.orders ?? []);

  public readonly filters = computed(() => {
    const settings = this.settings();
    if (!settings) return [];
    const counts = countByCategory(this.orders(), settings);
    return [
      { id: 'all' as OrderFilter, label: 'All', count: this.orders().length },
      ...settings.categories.map((c) => ({ id: c.id as OrderFilter, label: c.label, count: counts[c.id] })),
    ];
  });

  /** The selected category's empty-state text (null for "All"). */
  public readonly emptyCategory = computed(() => this.settings()?.categories.find((c) => c.id === this.filter()) ?? null);

  public readonly cards = computed(() => {
    const settings = this.settings();
    if (!settings) return [];
    return filterOrders(this.orders(), this.filter(), settings).map((order) => {
      const status = statusDefinition(settings, order.status);
      const payment = paymentStatusDefinition(settings, order.payment.status);
      // While the tailor arranges measurements, the pill shows the measurement stage
      // (Staff Assigned, Measurement Submitted, Measurement Approved…) of the least advanced tailor part.
      const stage =
        order.status === 'processing'
          ? (this.workflows()
              .filter((w) => w.orderId === order.id)
              .sort((a, b) => stageRank(a) - stageRank(b))
              .map((w) => customerOrderStage(w))
              .find((s) => !!s) ?? null)
          : null;
      return {
        order,
        summary: orderCardSummary(order),
        statusLabel: stage?.label ?? status?.label ?? order.status,
        statusTone: stage?.tone ?? status?.tone ?? 'info',
        paymentLabel: payment?.label ?? order.payment.status,
        paymentTone: payment?.tone ?? 'info',
        delivery: orderDeliveryInfo(order, settings),
        /** e.g. "Customer Approval Pending" — the first tailor part that needs attention. */
        measurement: this.workflows()
          .filter((w) => w.orderId === order.id && w.orderStatus === 'accepted')
          .map((w) => (w.items.some((i) => i.status === 'approval_pending') ? 'Measurements ready to approve' : workflowHeadline(w, 'customer')))
          .find((h) => !!h) ?? null,
      };
    });
  });

  public onSelectFilter(id: OrderFilter): void {
    this.filter.set(id);
  }

  public onViewDetails(order: Order): void {
    this.navCtrl.navigateForward(['/orders', order.id]);
  }

  public onRetry(): void {
    this.reload$.next();
  }

  public onStartShopping(): void {
    this.navCtrl.navigateRoot('/home');
  }

  /** Back to where My Orders was opened from (Home tab, Menu, confirmation); Home if there is no history. */
  public onBack(): void {
    if (this.outlet?.canGoBack()) this.navCtrl.back();
    else this.navCtrl.navigateBack('/home');
  }

  public onImageError(event: Event): void {
    const img = event.target as HTMLImageElement;
    const fallback = 'assets/images/articles/shirt_front.png';
    if (!img.src.includes(fallback)) img.src = fallback;
  }
}

/** The part that needs attention first: an unapproved one before an approved one. */
function stageRank(w: { measurementStatus: string }): number {
  return w.measurementStatus === 'approved' ? 1 : 0;
}
