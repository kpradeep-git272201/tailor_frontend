import { Component, computed, inject, signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';
import { IonContent } from '@ionic/angular';
import { Subject, catchError, map, merge, of, scan, startWith, switchMap } from 'rxjs';
import { Pagination, errorMessage } from '../../../../core/api/api.models';
import { EarningTransactionDto, EarningTransactionType } from '../../../../core/models/tailor-portal.models';
import { TailorAccountService } from '../../../../core/services/tailor-account.service';
import { TailorEarningsService } from '../../../../core/services/tailor-earnings.service';
import { TailorOrderService } from '../../../../core/services/tailor-order.service';
import { LOADING, dataOf, loadOnEach } from '../../../../core/utils/load-state.utils';
import { AppIconComponent } from '../../../../shared/components/app-icon/app-icon.component';
import { MoneyPipe } from '../../../../shared/pipes/money.pipe';
import { TailorTabBarComponent } from '../../components/tailor-tab-bar.component';

type Filter = 'all' | EarningTransactionType;
type TxnState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; items: EarningTransactionDto[]; pagination: Pagination; loadingMore: boolean };

const TXN_STATUS: Record<EarningTransactionDto['status'], string> = { pending: 'Pending', processing: 'Processing', paid: 'Paid', failed: 'Failed' };

/** Earnings — /tailor/earnings. Summary (this month, pending, paid out) and the paged transaction history. */
@Component({
  selector: 'app-tailor-earnings',
  templateUrl: './tailor-earnings.page.html',
  styleUrls: ['./tailor-earnings.page.scss'],
  standalone: true,
  imports: [IonContent, DatePipe, AppIconComponent, MoneyPipe, TailorTabBarComponent],
})
export class TailorEarningsPage {
  private readonly earnings = inject(TailorEarningsService);
  private readonly orders = inject(TailorOrderService);
  private readonly account = inject(TailorAccountService);
  private readonly reload$ = new Subject<void>();
  private readonly more$ = new Subject<number>();

  public readonly filters: { id: Filter; label: string }[] = [
    { id: 'all', label: 'All' },
    { id: 'order_earning', label: 'Earnings' },
    { id: 'payout', label: 'Payouts' },
  ];
  public readonly filter = signal<Filter>('all');

  public readonly summary = toSignal(
    loadOnEach(merge(this.reload$, this.orders.changes$).pipe(startWith(null)), () => this.earnings.getSummary()),
    { initialValue: LOADING }
  );
  public readonly summaryData = computed(() => dataOf(this.summary()));
  public readonly payoutMethod = toSignal(
    this.account.getProfile().pipe(
      map((p) => p.account.payoutMethod),
      catchError(() => of(null))
    ),
    { initialValue: null }
  );

  public readonly txns = toSignal(
    toObservable(this.filter).pipe(
      switchMap((filter) =>
        merge(this.reload$, this.orders.changes$).pipe(
          startWith(null),
          switchMap(() =>
            this.more$.pipe(
              startWith(1),
              switchMap((page) =>
                this.earnings.getTransactions({ type: filter === 'all' ? undefined : filter, page, pageSize: 10 }).pipe(
                  map((p) => ({ page, p, error: null as string | null })),
                  catchError((err) => of({ page, p: null, error: errorMessage(err) }))
                )
              ),
              scan<{ page: number; p: { items: EarningTransactionDto[]; pagination: Pagination } | null; error: string | null }, TxnState>(
                (acc, e) => {
                  if (e.error) return e.page === 1 || acc.status !== 'ready' ? { status: 'error', message: e.error } : { ...acc, loadingMore: false };
                  if (e.page === 1 || acc.status !== 'ready') return { status: 'ready', items: e.p!.items, pagination: e.p!.pagination, loadingMore: false };
                  return { status: 'ready', items: [...acc.items, ...e.p!.items], pagination: e.p!.pagination, loadingMore: false };
                },
                { status: 'loading' }
              ),
              startWith<TxnState>({ status: 'loading' })
            )
          )
        )
      )
    ),
    { initialValue: { status: 'loading' } as TxnState }
  );

  public statusLabel(t: EarningTransactionDto): string {
    return TXN_STATUS[t.status];
  }

  public onFilter(id: Filter): void {
    this.filter.set(id);
  }

  public onLoadMore(): void {
    const s = this.txns();
    if (s.status === 'ready' && s.pagination.hasNext) this.more$.next(s.pagination.page + 1);
  }

  public onRetry(): void {
    this.reload$.next();
  }
}
