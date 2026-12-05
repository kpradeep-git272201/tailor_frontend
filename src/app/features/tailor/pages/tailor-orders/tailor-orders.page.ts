import { Component, computed, inject, signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { IonContent, NavController } from '@ionic/angular';
import { Subject, catchError, combineLatest, map, merge, of, scan, startWith, switchMap } from 'rxjs';
import { ApiError, Pagination, errorMessage } from '../../../../core/api/api.models';
import { RejectTailorOrderRequest, TailorOrderDto } from '../../../../core/models/tailor-portal.models';
import { TailorAccountService } from '../../../../core/services/tailor-account.service';
import { TailorOrderService } from '../../../../core/services/tailor-order.service';
import { toLocalDateString } from '../../../../core/utils/delivery-schedule.utils';
import { TAILOR_ORDER_GROUPS, TailorOrderGroup } from '../../../../core/utils/tailor-order.utils';
import { AppIconComponent } from '../../../../shared/components/app-icon/app-icon.component';
import { RejectSheetComponent } from '../../components/reject-sheet.component';
import { TailorOrderCardComponent } from '../../components/tailor-order-card.component';
import { TailorTabBarComponent } from '../../components/tailor-tab-bar.component';

const GROUPS = Object.keys(TAILOR_ORDER_GROUPS) as TailorOrderGroup[];
const PAGE_SIZE = 10;

type ListState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; items: TailorOrderDto[]; pagination: Pagination; loadingMore: boolean; moreError: string | null };

/**
 * My Orders (tailor) — /tailor/orders?tab=new|active|completed|closed.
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
  public readonly tab = signal<TailorOrderGroup>(toGroup(inject(ActivatedRoute).snapshot.queryParamMap.get('tab')));
  public readonly today = toLocalDateString(new Date());
  private readonly reload$ = new Subject<void>();
  private readonly more$ = new Subject<number>();

  /** Pages 1..n of the selected tab; "Load more" appends the next page. */
  public readonly state = toSignal(
    combineLatest([toObservable(this.tab), merge(this.reload$, this.orders.changes$).pipe(startWith(null))]).pipe(
      switchMap(([group]) =>
        this.more$.pipe(
          startWith(1),
          switchMap((page) =>
            this.orders.listGroup(group, page, PAGE_SIZE).pipe(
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
  public readonly emptyText = computed(() => TAILOR_ORDER_GROUPS[this.tab()].empty);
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

function toGroup(value: string | null): TailorOrderGroup {
  return GROUPS.includes(value as TailorOrderGroup) ? (value as TailorOrderGroup) : 'new';
}
