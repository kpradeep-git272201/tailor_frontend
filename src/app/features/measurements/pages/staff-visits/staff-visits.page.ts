import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { IonContent, NavController } from '@ionic/angular';
import { Subject, merge, startWith } from 'rxjs';
import { LOADING, dataOf, loadOnEach } from '../../../../shared/utils/load-state.utils';
import { AppIconComponent } from '../../../../shared/components/app-icon/app-icon.component';
import { ConfirmDialogComponent } from '../../../../shared/components/confirm-dialog/confirm-dialog.component';
import { AccountService } from '../../../customer/services/account.service';
import { AuthService } from '../../../../core/auth/auth.service';
import { MeasurementWorkflowService } from '../../services/measurement-workflow.service';
import { ItemMeasurementView, StaffAssignmentDto } from '../../models/measurement-workflow.models';
import { MEASUREMENT_STATUS_INFO, RECORD_STATUS_INFO, openVisit, orderMeasurementStatus } from '../../utils/measurement-workflow.utils';

type StaffTab = 'upcoming' | 'assigned' | 'submitted';
const TABS: { id: StaffTab; label: string; empty: string }[] = [
  { id: 'upcoming', label: 'Upcoming Visits', empty: 'No visits scheduled. Visits the tailor or you schedule show here.' },
  { id: 'assigned', label: 'Assigned Orders', empty: 'No orders need measurements right now.' },
  { id: 'submitted', label: 'Submitted', empty: 'Measurements you submit show here with the customer’s decision.' },
];

/**
 * Measurement staff home — /staff/visits. Only the signed-in staff member's assignments
 * (the server filters them): upcoming visits, orders still needing measurements, and
 * submitted measurements with the customer's approval status.
 */
@Component({
  selector: 'app-staff-visits',
  templateUrl: './staff-visits.page.html',
  styleUrls: ['./staff-visits.page.scss'],
  standalone: true,
  imports: [IonContent, DatePipe, AppIconComponent, ConfirmDialogComponent],
})
export class StaffVisitsPage {
  private readonly service = inject(MeasurementWorkflowService);
  private readonly navCtrl = inject(NavController);
  private readonly account = inject(AccountService);
  private readonly auth = inject(AuthService);
  private readonly reload$ = new Subject<void>();

  public readonly tabs = TABS;
  public readonly tab = signal<StaffTab>(toTab(inject(ActivatedRoute).snapshot.queryParamMap.get('tab')));
  public readonly firstName = computed(() => this.auth.currentUser()?.name.split(' ')[0] ?? '');
  public readonly confirmingLogout = signal(false);

  public readonly state = toSignal(
    loadOnEach(merge(this.reload$, this.service.changes$).pipe(startWith(null)), () => this.service.listAssignments()),
    { initialValue: LOADING }
  );
  private readonly all = computed(() => dataOf(this.state()) ?? []);
  public readonly upcoming = computed(() => this.all().filter((a) => a.orderStatus === 'accepted' && !!openVisit(a.assignment)));
  public readonly assigned = computed(() => this.all().filter((a) => a.orderStatus === 'accepted' && a.items.some((i) => needsWork(i))));
  /** Submitted versions taken by this staff member, newest first. */
  public readonly submitted = computed(() =>
    this.all()
      .flatMap((a) => a.items.filter((i) => i.latest?.source === 'staff_visit').map((i) => ({ a, i, r: i.latest! })))
      .sort((x, y) => (y.r.submittedAt ?? '').localeCompare(x.r.submittedAt ?? ''))
  );
  public readonly counts = computed(() => ({ upcoming: this.upcoming().length, assigned: this.assigned().length, submitted: this.submitted().length }));
  public readonly emptyText = computed(() => TABS.find((t) => t.id === this.tab())!.empty);

  public visit(a: StaffAssignmentDto) {
    return openVisit(a.assignment);
  }

  public status(a: StaffAssignmentDto) {
    return MEASUREMENT_STATUS_INFO[orderMeasurementStatus(a.items)];
  }

  public recordInfo(i: ItemMeasurementView) {
    return RECORD_STATUS_INFO[i.latest!.status];
  }

  public pendingCount(a: StaffAssignmentDto): number {
    return a.items.filter((i) => needsWork(i)).length;
  }

  public onTab(tab: StaffTab): void {
    this.tab.set(tab);
    this.navCtrl.navigateRoot(['/staff/visits'], { queryParams: { tab }, replaceUrl: true, animated: false });
  }

  public onOpen(a: StaffAssignmentDto): void {
    this.navCtrl.navigateForward(['/staff/visits', a.assignment.id]);
  }

  public onRetry(): void {
    this.reload$.next();
  }

  public onSwitchRole(): void {
    this.navCtrl.navigateForward('/select-role');
  }

  public onLogout(): void {
    this.confirmingLogout.set(false);
    this.account.logout();
    this.navCtrl.navigateRoot('/login', { replaceUrl: true });
  }
}

/** The item still needs measurements from staff (none yet, a draft, or a correction). */
export function needsWork(i: ItemMeasurementView): boolean {
  return !i.latest || i.latest.status === 'correction_requested' || (!!i.draft && i.latest.status !== 'approval_pending');
}

function toTab(v: string | null): StaffTab {
  return v === 'assigned' || v === 'submitted' ? v : 'upcoming';
}
