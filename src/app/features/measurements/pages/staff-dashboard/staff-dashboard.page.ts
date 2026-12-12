import { Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';
import { IonContent, NavController } from '@ionic/angular';
import { Subject, merge, startWith, switchMap } from 'rxjs';
import { LOADING, dataOf, loadOnEach } from '../../../../shared/utils/load-state.utils';
import { AppIconComponent } from '../../../../shared/components/app-icon/app-icon.component';
import { AuthService } from '../../../../core/auth/auth.service';
import { MeasurementWorkflowService } from '../../services/measurement-workflow.service';
import { MeasurementNotificationService } from '../../services/measurement-notification.service';
import { StaffTabBarComponent } from '../../components/staff-tab-bar/staff-tab-bar.component';
import { StaffJobCardComponent } from '../../components/staff-job-card/staff-job-card.component';
import { StaffJobCard, greeting, initials, staffDashboard } from '../../utils/staff-dashboard.utils';

/**
 * Measurement Staff Dashboard — /staff/dashboard (the staff home after OTP login).
 * Greeting, today's date and notifications; four summary cards (assigned jobs, articles to
 * measure, today's visits, measurements submitted); today's visits, the next visits and jobs
 * still to schedule. Only the signed-in staff member's own jobs (filtered by the server).
 */
@Component({
  selector: 'app-staff-dashboard',
  templateUrl: './staff-dashboard.page.html',
  styleUrls: ['./staff-dashboard.page.scss'],
  standalone: true,
  imports: [IonContent, DatePipe, AppIconComponent, StaffTabBarComponent, StaffJobCardComponent],
})
export class StaffDashboardPage {
  private readonly service = inject(MeasurementWorkflowService);
  private readonly notifications = inject(MeasurementNotificationService);
  private readonly auth = inject(AuthService);
  private readonly navCtrl = inject(NavController);
  private readonly reload$ = new Subject<void>();

  public readonly now = new Date();
  public readonly greeting = greeting(this.now);
  public readonly name = computed(() => this.auth.currentUser()?.name || 'there');
  public readonly initials = computed(() => initials(this.auth.currentUser()?.name));
  /** The employer (tailor or measurement company), set by the server at login. */
  public readonly employer = computed(() => this.auth.currentUser()?.employment?.employerName ?? null);

  public readonly state = toSignal(
    loadOnEach(merge(this.reload$, this.service.changes$).pipe(startWith(null)), () => this.service.listAssignments()),
    { initialValue: LOADING }
  );
  public readonly view = computed(() => {
    const jobs = dataOf(this.state());
    return jobs ? staffDashboard(jobs, this.now) : null;
  });
  public readonly unread = toSignal(
    merge(this.notifications.changes$, this.service.changes$).pipe(
      startWith(null),
      switchMap(() => this.notifications.listOrEmpty())
    ),
    { initialValue: [] }
  );
  public readonly unreadCount = computed(() => this.unread().filter((n) => !n.readAt).length);
  public readonly pendingJobs = computed(() => {
    const v = this.view();
    return v ? v.today.length + v.upcoming.length + v.unscheduled.length : 0;
  });

  public onOpen(card: StaffJobCard): void {
    this.navCtrl.navigateForward(['/staff/visits', card.job.assignment.id]);
  }

  public onGo(path: string, tab?: string): void {
    this.navCtrl.navigateRoot(path, { queryParams: tab ? { tab } : undefined, animated: false });
  }

  public onNotifications(): void {
    this.navCtrl.navigateForward('/staff/notifications');
  }

  public onRetry(): void {
    this.reload$.next();
  }
}
