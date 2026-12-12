import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { IonContent, NavController } from '@ionic/angular';
import { Subject, merge, startWith } from 'rxjs';
import { LOADING, dataOf, loadOnEach } from '../../../../shared/utils/load-state.utils';
import { AppIconComponent } from '../../../../shared/components/app-icon/app-icon.component';
import { MeasurementUpdatesComponent } from '../../components/measurement-updates/measurement-updates.component';
import { StaffTabBarComponent } from '../../components/staff-tab-bar/staff-tab-bar.component';
import { AuthService } from '../../../../core/auth/auth.service';
import { needsWork } from '../../utils/staff-dashboard.utils';
import { MeasurementWorkflowService } from '../../services/measurement-workflow.service';
import { ItemMeasurementView, StaffAssignmentDto } from '../../models/measurement-workflow.models';
import { MEASUREMENT_STATUS_INFO, RECORD_STATUS_INFO, openVisit, orderMeasurementStatus } from '../../utils/measurement-workflow.utils';

type StaffTab = 'upcoming' | 'assigned' | 'submitted';
const TABS: { id: StaffTab; label: string; empty: string }[] = [
  { id: 'upcoming', label: 'Upcoming Visits', empty: 'No visits scheduled. Visits the tailor or you schedule show here.' },
  { id: 'assigned', label: 'Assigned Jobs', empty: 'No orders need measurements right now.' },
];
const COMPLETED_EMPTY = 'Measurements you submit show here with the customer’s decision.';

/**
 * Measurement staff › My Jobs — /staff/visits (upcoming visits, jobs still needing
 * measurements) and Completed — /staff/completed (route data `view: 'completed'`: submitted
 * measurements with the customer's approval status). Only the signed-in staff member's
 * assignments (the server filters them).
 */
@Component({
  selector: 'app-staff-visits',
  templateUrl: './staff-visits.page.html',
  styleUrls: ['./staff-visits.page.scss'],
  standalone: true,
  imports: [IonContent, DatePipe, AppIconComponent, MeasurementUpdatesComponent, StaffTabBarComponent],
})
export class StaffVisitsPage {
  private readonly service = inject(MeasurementWorkflowService);
  private readonly navCtrl = inject(NavController);
  private readonly auth = inject(AuthService);
  private readonly reload$ = new Subject<void>();
  private readonly route = inject(ActivatedRoute).snapshot;

  /** My Jobs or Completed (the bottom navigation's two lists). */
  public readonly completedView = this.route.data['view'] === 'completed' || this.route.queryParamMap.get('tab') === 'submitted';
  public readonly tabs = TABS;
  public readonly tab = signal<StaffTab>(this.completedView ? 'submitted' : toTab(this.route.queryParamMap.get('tab')));
  /** The employer (tailor or measurement company), set by the server at login. */
  public readonly employer = computed(() => this.auth.currentUser()?.employment?.employerName ?? null);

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
  public readonly emptyText = computed(() => (this.tab() === 'submitted' ? COMPLETED_EMPTY : TABS.find((t) => t.id === this.tab())!.empty));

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
}

export { needsWork };

function toTab(v: string | null): StaffTab {
  return v === 'assigned' ? v : 'upcoming';
}
