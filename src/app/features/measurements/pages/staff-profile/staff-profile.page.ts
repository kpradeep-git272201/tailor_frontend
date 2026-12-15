import { Component, computed, inject, signal } from '@angular/core';
import { IonContent, NavController } from '@ionic/angular';
import { AppIconComponent } from '../../../../shared/components/app-icon/app-icon.component';
import { ConfirmDialogComponent } from '../../../../shared/components/confirm-dialog/confirm-dialog.component';
import { AuthService } from '../../../../core/auth/auth.service';
import { AccountService } from '../../../customer/services/account.service';
import { initials } from '../../utils/staff-dashboard.utils';

/**
 * Measurement staff › Profile — /staff/profile. Who the staff member is and who employs
 * them (read-only: the employer manages staff details), notifications, switch role (only
 * for accounts with more than one role) and log out.
 */
@Component({
  selector: 'app-staff-profile',
  templateUrl: './staff-profile.page.html',
  styleUrls: ['./staff-profile.page.scss'],
  standalone: true,
  imports: [IonContent, AppIconComponent, ConfirmDialogComponent],
})
export class StaffProfilePage {
  private readonly auth = inject(AuthService);
  private readonly account = inject(AccountService);
  private readonly navCtrl = inject(NavController);

  public readonly user = this.auth.currentUser;
  public readonly initials = computed(() => initials(this.user()?.name));
  public readonly employment = computed(() => this.user()?.employment ?? null);
  /** Several roles: switch between them. Staff only: Role selection still offers registering as customer or tailor (same account). */
  public readonly canSwitch = computed(() => this.auth.roles().length > 1);
  public readonly confirmingLogout = signal(false);

  public onNotifications(): void {
    this.navCtrl.navigateForward('/staff/notifications');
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
