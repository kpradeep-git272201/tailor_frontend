import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { IonContent, NavController } from '@ionic/angular';
import { Subject, merge, startWith } from 'rxjs';
import { LOADING, dataOf, loadOnEach } from '../../../../../shared/utils/load-state.utils';
import { AppIconComponent, AppIconName } from '../../../../../shared/components/app-icon/app-icon.component';
import { ConfirmDialogComponent } from '../../../../../shared/components/confirm-dialog/confirm-dialog.component';
import { AccountService } from '../../../../customer/services/account.service';
import { AuthService } from '../../../../../core/auth/auth.service';
import { PartnerService, PartnerJobGroup } from '../../../services/partner.service';
import { MeasurementUpdatesComponent } from '../../../components/measurement-updates/measurement-updates.component';

interface DashboardLink {
  id: string;
  title: string;
  sub: string;
  icon: AppIconName;
  path: string;
  tab?: PartnerJobGroup;
}

/**
 * Measurement company dashboard — /partner/dashboard (THIRD_PARTY_COMPANY). Company Profile,
 * Staff Management, Incoming Measurement Requests, Assigned Jobs, Completed Jobs and Job
 * History, with the latest measurement updates.
 */
@Component({
  selector: 'app-partner-dashboard',
  templateUrl: './partner-dashboard.page.html',
  styleUrls: ['./partner-dashboard.page.scss'],
  standalone: true,
  imports: [IonContent, AppIconComponent, ConfirmDialogComponent, MeasurementUpdatesComponent],
})
export class PartnerDashboardPage {
  private readonly service = inject(PartnerService);
  private readonly navCtrl = inject(NavController);
  private readonly account = inject(AccountService);
  private readonly auth = inject(AuthService);
  private readonly reload$ = new Subject<void>();

  public readonly state = toSignal(
    loadOnEach(merge(this.reload$, this.service.changes$).pipe(startWith(null)), () => this.service.getDashboard()),
    { initialValue: LOADING }
  );
  public readonly view = computed(() => dataOf(this.state()));
  public readonly firstName = computed(() => this.auth.currentUser()?.name.split(' ')[0] ?? '');
  /** Switch role only for accounts holding more than one role. */
  public readonly canSwitch = computed(() => this.auth.roles().length > 1);
  public readonly confirmingLogout = signal(false);

  public readonly links: DashboardLink[] = [
    { id: 'incoming', title: 'Incoming Measurement Requests', sub: 'Accept or decline requests from tailors', icon: 'inbox', path: '/partner/jobs', tab: 'incoming' },
    { id: 'assigned', title: 'Assigned Jobs', sub: 'Assign your staff and follow the visits', icon: 'calendar', path: '/partner/jobs', tab: 'assigned' },
    { id: 'completed', title: 'Completed Jobs', sub: 'Measurements submitted to the customer', icon: 'check', path: '/partner/jobs', tab: 'completed' },
    { id: 'history', title: 'Job History', sub: 'Every request, including declined ones', icon: 'clipboard', path: '/partner/jobs', tab: 'history' },
    { id: 'staff', title: 'Staff Management', sub: 'Invite, edit and activate your staff', icon: 'user', path: '/partner/staff' },
    { id: 'company', title: 'Company Profile', sub: 'Contact details and service areas', icon: 'doc', path: '/partner/company' },
  ];

  public onRetry(): void {
    this.reload$.next();
  }

  public onGo(link: DashboardLink): void {
    this.navCtrl.navigateForward(link.path, link.tab ? { queryParams: { tab: link.tab } } : undefined);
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
