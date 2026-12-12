import { Component, computed, inject, signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { IonContent, NavController } from '@ionic/angular';
import { Subject, catchError, combineLatest, map, merge, of, scan, startWith, switchMap } from 'rxjs';
import { ApiError, Pagination, errorMessage } from '../../../../core/api/api.models';
import { RejectTailorOrderRequest, TailorMeasurementFilter, TailorOrderDto } from '../../models/tailor-portal.models';
import { TailorAccountService } from '../../services/tailor-account.service';
import { TailorOrderService } from '../../services/tailor-order.service';
import { toLocalDateString } from '../../../../shared/utils/date.utils';
import { MEASUREMENT_FILTERS, TAILOR_ORDER_GROUPS, TailorOrderGroup } from '../../utils/tailor-order.utils';
import { AppIconComponent } from '../../../../shared/components/app-icon/app-icon.component';
import { RejectSheetComponent } from '../../components/reject-sheet/reject-sheet.component';
import { TailorOrderCardComponent } from '../../components/tailor-order-card/tailor-order-card.component';
import { TailorTabBarComponent } from '../../components/tailor-tab-bar/tailor-tab-bar.component';

const GROUPS = Object.keys(TAILOR_ORDER_GROUPS) as TailorOrderGroup[];
const PAGE_SIZE = 10;

type ListState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; items: TailorOrderDto[]; pagination: Pagination; loadingMore: boolean; moreError: string | null };

/**
 * My Orders (tailor) — /tailor/orders?tab=new|measurements|stitching|trial|ready|completed|closed
 * (&measurement=pending|submitted|approved on the Accepted tab).
 * Paged lists from GET /tailor/orders; requests can be accepted or declined here.
 */
@Component({
  selector: 'app-tailor-orders',
  templateUrl: './tailor-orders.page.html',
  styleUrls: ['./tailor-orders.page.scss'],
  standalone: true,
  imports: [IonContent, AppIconComponent, TailorTabBarComponent, TailorOrderCardComponent, RejectSheetComponent],
})
export class TailorOrdersPage {
  private readonly orders = inject(TailorOrderService);
  private readonly account = inject(TailorAccountService);
  private readonly navCtrl = inject(NavController);

  public readonly groups = GROUPS.map((id) => ({ id, label: TAILOR_ORDER_GROUPS[id].label }));
  private readonly query = inject(ActivatedRoute).snapshot.queryParamMap;
  public readonly tab = signal<TailorOrderGroup>(toGroup(this.query.get('tab')));
  public readonly measurementFilters = MEASUREMENT_FILTERS;
  /** Sub-filter of the Accepted tab (null: all accepted orders). */
  public readonly measurement = signal<TailorMeasurementFilter | null>(toMeasurement(this.query.get('measurement')));
  public readonly today = toLocalDateString(new Date());
  private readonly reload$ = new Subject<void>();
  private readonly more$ = new Subject<number>();

  /** Pages 1..n of the selected tab; "Load more" appends the next page. */
  public readonly state = toSignal(
    combineLatest([toObservable(this.tab), toObservable(this.measurement), merge(this.reload$, this.orders.changes$).pipe(startWith(null))]).pipe(
      switchMap(([group, measurement]) =>
        this.more$.pipe(
          startWith(1),
          switchMap((page) =>
            this.orders.listGroup(group, page, PAGE_SIZE, measurement).pipe(
              map((p) => ({ kind: 'page' as const, page, p })),
              catchError((err) => of({ kind: 'error' as const, page, message: errorMessage(err) })),
              startWith({ kind: 'loading' as const, page })
            )
          ),
          scan<{ kind: 'page' | 'error' | 'loading'; page: number; p?: { items: TailorOrderDto[]; pagination: Pagination }; message?: string }, ListState>(
            (acc, e) => {
              if (e.page === 1) {
                if (e.kind === 'loading') return acc.status === 'ready' ? acc : { status: 'loading' };
                if (e.kind === 'error') return { status: 'error', message: e.message! };
                return { status: 'ready', items: e.p!.items, pagination: e.p!.pagination, loadingMore: false, moreError: null };
              }
              if (acc.status !== 'ready') return acc;
              if (e.kind === 'loading') return { ...acc, loadingMore: true, moreError: null };
              if (e.kind === 'error') return { ...acc, loadingMore: false, moreError: e.message! };
              const seen = new Set(acc.items.map((o) => o.id));
              return { status: 'ready', items: [...acc.items, ...e.p!.items.filter((o) => !seen.has(o.id))], pagination: e.p!.pagination, loadingMore: false, moreError: null };
            },
            { status: 'loading' }
          )
        )
      )
    ),
    { initialValue: { status: 'loading' } as ListState }
  );

  public readonly lookups = toSignal(this.account.getLookups().pipe(catchError(() => of(null))), { initialValue: null });
  public readonly emptyText = computed(() =>
    this.tab() === 'measurements' && this.measurement() ? MEASUREMENT_FILTERS.find((f) => f.id === this.measurement())!.empty : TAILOR_ORDER_GROUPS[this.tab()].empty
  );
  public readonly busyOrderId = signal<string | null>(null);
  public readonly message = signal<{ text: string; error: boolean } | null>(null);
  public readonly rejectTarget = signal<TailorOrderDto | null>(null);
  public readonly rejectError = signal<ApiError | null>(null);
  public readonly newCount = computed(() => {
    const s = this.state();
    return this.tab() === 'new' && s.status === 'ready' ? s.pagination.totalItems : 0;
  });

  public onSelectTab(group: TailorOrderGroup): void {
    if (group === this.tab()) return;
    this.message.set(null);
    this.tab.set(group);
  }

  public onSelectMeasurement(filter: TailorMeasurementFilter | null): void {
    this.message.set(null);
    this.measurement.set(filter);
  }

  public onLoadMore(): void {
    const s = this.state();
    if (s.status === 'ready' && s.pagination.hasNext && !s.loadingMore) this.more$.next(s.pagination.page + 1);
  }

  public onRetry(): void {
    this.reload$.next();
  }

  public onOpen(order: TailorOrderDto): void {
    this.navCtrl.navigateForward(['/tailor/orders', order.id]);
  }

  public onAccept(order: TailorOrderDto): void {
    if (this.busyOrderId()) return;
    this.busyOrderId.set(order.id);
    this.message.set(null);
    this.orders.accept(order.id).subscribe({
      next: () => {
        this.busyOrderId.set(null);
        this.message.set({ text: `Order ${order.orderNumber} accepted.`, error: false });
      },
      error: (err) => {
        this.busyOrderId.set(null);
        this.message.set({ text: errorMessage(err), error: true });
      },
    });
  }

  public onDecline(order: TailorOrderDto): void {
    this.rejectError.set(null);
    this.rejectTarget.set(order);
  }

  public onConfirmDecline(request: RejectTailorOrderRequest): void {
    const order = this.rejectTarget();
    if (!order) return;
    this.busyOrderId.set(order.id);
    this.orders.reject(order.id, request).subscribe({
      next: () => {
        this.busyOrderId.set(null);
        this.rejectTarget.set(null);
        this.message.set({ text: `Order ${order.orderNumber} declined.`, error: false });
      },
      error: (err) => {
        this.busyOrderId.set(null);
        this.rejectError.set(err instanceof ApiError ? err : new ApiError(500, 'SERVER_ERROR', errorMessage(err)));
      },
    });
  }
}

function toMeasurement(value: string | null): TailorMeasurementFilter | null {
  return MEASUREMENT_FILTERS.some((f) => f.id === value) ? (value as TailorMeasurementFilter) : null;
}

function toGroup(value: string | null): TailorOrderGroup {
  return GROUPS.includes(value as TailorOrderGroup) ? (value as TailorOrderGroup) : 'new';
}
