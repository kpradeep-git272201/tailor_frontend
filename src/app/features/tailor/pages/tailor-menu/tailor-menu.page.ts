import { AsyncPipe } from '@angular/common';
import { MediaUrlPipe } from '../../../../core/media/media-url.pipe';
import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { IonContent, NavController } from '@ionic/angular';
import { Subject, catchError, merge, of, startWith } from 'rxjs';
import { errorMessage } from '../../../../core/api/api.models';
import { ROLE_HOME } from '../../../../core/guards/role.guard';
import { AccountService } from '../../../customer/services/account.service';
import { AuthService } from '../../../../core/auth/auth.service';
import { TailorAccountService } from '../../services/tailor-account.service';
import { TailorNotificationService } from '../../services/tailor-notification.service';
import { initials } from '../../../customer/utils/account.utils';
import { LOADING, dataOf, loadOnEach } from '../../../../shared/utils/load-state.utils';
import { AppIconComponent } from '../../../../shared/components/app-icon/app-icon.component';
import { ConfirmDialogComponent } from '../../../../shared/components/confirm-dialog/confirm-dialog.component';
import { TailorTabBarComponent } from '../../components/tailor-tab-bar/tailor-tab-bar.component';

const DAY_LABEL: Record<string, string> = { mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat', sun: 'Sun' };

/** Tailor Menu — /tailor/menu. Profile, availability, prices, notifications, legal, switch role, logout. */
@Component({
  selector: 'app-tailor-menu',
  templateUrl: './tailor-menu.page.html',
  styleUrls: ['./tailor-menu.page.scss'],
  standalone: true,
  imports: [IonContent, AsyncPipe, MediaUrlPipe, AppIconComponent, ConfirmDialogComponent, TailorTabBarComponent],
})
export class TailorMenuPage {
  private readonly tailorAccount = inject(TailorAccountService);
  private readonly notifications = inject(TailorNotificationService);
  private readonly auth = inject(AuthService);
  private readonly account = inject(AccountService);
  private readonly navCtrl = inject(NavController);
  private readonly reload$ = new Subject<void>();

  public readonly profile = toSignal(
    loadOnEach(merge(this.reload$, this.tailorAccount.changes$).pipe(startWith(null)), () => this.tailorAccount.getProfile()),
    { initialValue: LOADING }
  );
  public readonly view = computed(() => dataOf(this.profile()));
  public readonly availability = toSignal(this.tailorAccount.getAvailability().pipe(catchError(() => of(null))), { initialValue: null });
  public readonly unread = toSignal(this.notifications.getUnreadCount().pipe(catchError(() => of(0))), { initialValue: 0 });

  public readonly user = this.auth.currentUser;
  public readonly name = computed(() => this.view()?.tailor?.name ?? this.user()?.name ?? 'Tailor');
  public readonly initials = computed(() => initials(this.name()));
  public readonly canShop = computed(() => this.auth.hasRole('customer'));
  public readonly hoursText = computed(() => {
    const a = this.availability();
    if (!a) return 'Working days, hours and capacity';
    const days = a.workingDays.map((d) => DAY_LABEL[d]).join(', ');
    return `${a.isAcceptingOrders ? 'Online' : 'Offline'} · ${days} · ${a.workingHours.start}–${a.workingHours.end}`;
  });

  public readonly showLogout = signal(false);
  public readonly switching = signal(false);
  public readonly error = signal<string | null>(null);

  public onGo(path: string): void {
    this.navCtrl.navigateForward(path);
  }

  public onRetry(): void {
    this.reload$.next();
  }

  public onSwitchToCustomer(): void {
    if (this.switching()) return;
    this.switching.set(true);
    this.error.set(null);
    this.auth.selectRole('customer').subscribe({
      next: () => {
        this.switching.set(false);
        this.navCtrl.navigateRoot(ROLE_HOME.customer, { replaceUrl: true });
      },
      error: (err) => {
        this.switching.set(false);
        this.error.set(errorMessage(err));
      },
    });
  }

  public onConfirmLogout(): void {
    this.showLogout.set(false);
    this.account.logout();
    this.navCtrl.navigateRoot('/login', { replaceUrl: true });
  }
}
