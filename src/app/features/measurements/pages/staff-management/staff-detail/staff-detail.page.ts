import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { IonContent, IonRouterOutlet, NavController } from '@ionic/angular';
import { Observable, Subject, catchError, map, merge, of, startWith } from 'rxjs';
import { errorMessage } from '../../../../../core/api/api.models';
import { LOADING, dataOf, loadOnEach } from '../../../../../shared/utils/load-state.utils';
import { AppIconComponent } from '../../../../../shared/components/app-icon/app-icon.component';
import { ConfirmDialogComponent } from '../../../../../shared/components/confirm-dialog/confirm-dialog.component';
import { StaffManagementService } from '../../../services/staff-management.service';
import { TailorOrderService } from '../../../../tailor/services/tailor-order.service';
import { TailorOrderDto } from '../../../../tailor/models/tailor-portal.models';
import { StaffJobDto } from '../../../models/measurement-workflow.models';
import { isOpenJob } from '../../../utils/staff-management.utils';
import { staffBaseUrl, staffScope } from '../staff-scope';

type JobTab = 'assigned' | 'completed' | 'history';

const JOB_STATUS: Record<StaffJobDto['status'], { label: string; tone: string }> = {
  assigned: { label: 'Assigned', tone: 'info' },
  visit_scheduled: { label: 'Visit scheduled', tone: 'info' },
  in_progress: { label: 'In progress', tone: 'progress' },
  completed: { label: 'Completed', tone: 'success' },
  cancelled: { label: 'Cancelled', tone: 'danger' },
};

/**
 * Staff Management › Staff details — /…/staff/:id. Contact and status, Edit,
 * Activate / Deactivate, Assign a job (tailor: pick an accepted order waiting for
 * measurements; partner: from Incoming requests), and the assigned, completed and
 * past jobs (work history).
 */
@Component({
  selector: 'app-staff-detail',
  templateUrl: './staff-detail.page.html',
  styleUrls: ['./staff-detail.page.scss'],
  standalone: true,
  imports: [IonContent, DatePipe, AppIconComponent, ConfirmDialogComponent],
})
export class StaffDetailPage {
  private readonly service = inject(StaffManagementService);
  private readonly tailorOrders = inject(TailorOrderService);
  private readonly navCtrl = inject(NavController);
  private readonly outlet = inject(IonRouterOutlet, { optional: true });
  private readonly route = inject(ActivatedRoute).snapshot;
  public readonly scope = staffScope(this.route);
  private readonly id = this.route.paramMap.get('id') ?? '';
  private readonly reload$ = new Subject<void>();

  public readonly state = toSignal(
    loadOnEach(merge(this.reload$, this.service.changes$).pipe(startWith(null)), () => this.service.get(this.scope, this.id)),
    { initialValue: LOADING }
  );
  public readonly detail = computed(() => dataOf(this.state()));
  public readonly tab = signal<JobTab>('assigned');
  public readonly tabs: { id: JobTab; label: string }[] = [
    { id: 'assigned', label: 'Assigned' },
    { id: 'completed', label: 'Completed' },
    { id: 'history', label: 'Work history' },
  ];
  public readonly jobs = computed(() => {
    const all = this.detail()?.jobs ?? [];
    if (this.tab() === 'assigned') return all.filter(isOpenJob);
    if (this.tab() === 'completed') return all.filter((j) => j.status === 'completed');
    return all;
  });
  public readonly counts = computed(() => {
    const all = this.detail()?.jobs ?? [];
    return { assigned: all.filter(isOpenJob).length, completed: all.filter((j) => j.status === 'completed').length, history: all.length };
  });

  public readonly busy = signal(false);
  public readonly message = signal<{ text: string; error: boolean } | null>(null);
  public readonly confirming = signal<'activate' | 'deactivate' | null>(null);
  public readonly picking = signal(false);
  /** Tailor: accepted orders still waiting for measurements (to assign this staff member). */
  public readonly openOrders = signal<TailorOrderDto[] | null>(null);

  public jobStatus(status: StaffJobDto['status']) {
    return JOB_STATUS[status];
  }

  public onBack(): void {
    if (this.outlet?.canGoBack()) this.navCtrl.back();
    else this.navCtrl.navigateBack(staffBaseUrl(this.scope));
  }

  public onRetry(): void {
    this.reload$.next();
  }

  public onEdit(): void {
    this.navCtrl.navigateForward([staffBaseUrl(this.scope), this.id, 'edit']);
  }

  public onConfirmStatus(): void {
    const action = this.confirming();
    this.confirming.set(null);
    if (!action || this.busy()) return;
    this.busy.set(true);
    this.message.set(null);
    this.service.setActive(this.scope, this.id, action === 'activate').subscribe({
      next: (s) => {
        this.busy.set(false);
        this.message.set({ text: s.isActive ? `${s.name} is active and can log in.` : `${s.name} is deactivated.`, error: false });
      },
      error: (err) => {
        this.busy.set(false);
        this.message.set({ text: errorMessage(err), error: true });
      },
    });
  }

  /** Tailor: choose the order; partner: answer requests in Incoming. */
  public onAssignJob(): void {
    if (this.scope === 'partner') {
      this.navCtrl.navigateForward('/partner/jobs', { queryParams: { tab: 'assigned' } });
      return;
    }
    this.picking.set(true);
    this.openOrders.set(null);
    this.waitingOrders().subscribe((orders) => this.openOrders.set(orders));
  }

  public onPickOrder(order: TailorOrderDto): void {
    this.picking.set(false);
    this.navCtrl.navigateForward(['/tailor/orders', order.id], { queryParams: { assign: this.id } });
  }

  public onOpenJob(job: StaffJobDto): void {
    if (this.scope === 'tailor') this.navCtrl.navigateForward(['/tailor/orders', job.tailorOrderId]);
  }

  private waitingOrders(): Observable<TailorOrderDto[]> {
    return this.tailorOrders.getOpenOrders().pipe(
      map((orders) => orders.filter((o) => o.status === 'accepted' && !o.measurement.canStartStitching)),
      catchError(() => of([] as TailorOrderDto[]))
    );
  }
}
