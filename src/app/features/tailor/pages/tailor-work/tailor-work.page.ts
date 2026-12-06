import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';
import { IonContent, NavController } from '@ionic/angular';
import { Subject, merge, startWith } from 'rxjs';
import { errorMessage } from '../../../../core/api/api.models';
import { TailorOrderDto, TailorProgressStatus } from '../../models/tailor-portal.models';
import { TailorOrderService } from '../../services/tailor-order.service';
import { toLocalDateString } from '../../../../shared/utils/date.utils';
import { LOADING, dataOf, loadOnEach } from '../../../../shared/utils/load-state.utils';
import {
  PROGRESS_LABEL,
  PROGRESS_TRANSITIONS,
  TAILOR_STATUS_INFO,
  WORK_STEPS,
  dueLabel,
  groupWork,
  isOverdue,
  workStepIndex,
} from '../../utils/tailor-order.utils';
import { MEASUREMENT_STATUS_INFO } from '../../../measurements/utils/measurement-workflow.utils';
import { AppIconComponent } from '../../../../shared/components/app-icon/app-icon.component';
import { ConfirmDialogComponent } from '../../../../shared/components/confirm-dialog/confirm-dialog.component';
import { TailorTabBarComponent } from '../../components/tailor-tab-bar/tailor-tab-bar.component';

/**
 * My Work — /tailor/work. Stitching still to do (accepted, stitching, trial),
 * grouped by due date, with each order's progress, its articles and whether the
 * customer approved their measurements, and the next step.
 */
@Component({
  selector: 'app-tailor-work',
  templateUrl: './tailor-work.page.html',
  styleUrls: ['./tailor-work.page.scss'],
  standalone: true,
  imports: [IonContent, DatePipe, AppIconComponent, ConfirmDialogComponent, TailorTabBarComponent],
})
export class TailorWorkPage {
  private readonly orders = inject(TailorOrderService);
  private readonly navCtrl = inject(NavController);
  private readonly reload$ = new Subject<void>();

  public readonly today = toLocalDateString(new Date());
  public readonly state = toSignal(
    loadOnEach(merge(this.reload$, this.orders.changes$).pipe(startWith(null)), () => this.orders.getWorkOrders()),
    { initialValue: LOADING }
  );
  public readonly groups = computed(() => groupWork(dataOf(this.state()) ?? [], this.today));
  public readonly total = computed(() => (dataOf(this.state()) ?? []).length);
  public readonly steps = WORK_STEPS;
  public readonly progressLabel = PROGRESS_LABEL;

  public readonly busyId = signal<string | null>(null);
  public readonly message = signal<{ text: string; error: boolean } | null>(null);
  public readonly pending = signal<{ order: TailorOrderDto; status: TailorProgressStatus } | null>(null);

  public stepIndex(order: TailorOrderDto): number {
    return workStepIndex(order);
  }

  public statusLabel(order: TailorOrderDto): string {
    return TAILOR_STATUS_INFO[order.status].label;
  }

  public due(order: TailorOrderDto): string {
    return dueLabel(order.dueDate, this.today);
  }

  public overdue(order: TailorOrderDto): boolean {
    return isOverdue(order, this.today);
  }

  /** The next step; Start stitching only once every item's measurements are approved. */
  public next(order: TailorOrderDto): TailorProgressStatus | null {
    const step = PROGRESS_TRANSITIONS[order.status]?.[0] ?? null;
    return step === 'in_progress' && !order.measurement.canStartStitching ? null : step;
  }

  public measurementLabel(order: TailorOrderDto): string {
    return MEASUREMENT_STATUS_INFO[order.measurement.status].label;
  }

  public onOpen(order: TailorOrderDto): void {
    this.navCtrl.navigateForward(['/tailor/orders', order.id]);
  }

  public onAskNext(order: TailorOrderDto): void {
    const status = this.next(order);
    if (status) this.pending.set({ order, status });
  }

  public onConfirmNext(): void {
    const p = this.pending();
    this.pending.set(null);
    if (!p || this.busyId()) return;
    this.busyId.set(p.order.id);
    this.message.set(null);
    this.orders.reportProgress(p.order.id, p.status).subscribe({
      next: () => {
        this.busyId.set(null);
        this.message.set({ text: `Order ${p.order.orderNumber}: ${TAILOR_STATUS_INFO[p.status].label.toLowerCase()}.`, error: false });
      },
      error: (err) => {
        this.busyId.set(null);
        this.message.set({ text: errorMessage(err), error: true });
      },
    });
  }

  public onRetry(): void {
    this.reload$.next();
  }
}
