import { Component, computed, inject, signal } from '@angular/core';
import { IonContent, NavController } from '@ionic/angular';
import { errorMessage } from '../../../../core/api/api.models';
import { ROLE_HOME } from '../../../../core/guards/role.guard';
import { UserRole } from '../../../../core/models/auth.models';
import { AccountService } from '../../../../core/services/account.service';
import { AuthService } from '../../../../core/services/auth.service';
import { AppIconComponent, AppIconName } from '../../../../shared/components/app-icon/app-icon.component';

interface RoleOption {
  role: UserRole;
  title: string;
  description: string;
  icon: AppIconName;
}

/**
 * Role selection — /select-role (after OTP login, or to switch roles).
 * Customer → Home; Tailor → Tailor dashboard. The Tailor option is enabled only
 * for accounts registered as tailors.
 */
@Component({
  selector: 'app-role-select',
  templateUrl: './role-select.page.html',
  styleUrls: ['./role-select.page.scss'],
  standalone: true,
  imports: [IonContent, AppIconComponent],
})
export class RoleSelectPage {
  private readonly auth = inject(AuthService);
  private readonly account = inject(AccountService);
  private readonly navCtrl = inject(NavController);

  public readonly user = this.auth.currentUser;
  public readonly firstName = computed(() => this.user()?.name.split(' ')[0] ?? '');
  public readonly busyRole = signal<UserRole | null>(null);
  public readonly error = signal<string | null>(null);

  public readonly options: RoleOption[] = [
    { role: 'customer', title: 'Continue as Customer', description: 'Shop fabrics, book a tailor and track your orders.', icon: 'bag' },
    { role: 'tailor', title: 'Continue as Tailor', description: 'Manage order requests, stitching work, trials and earnings.', icon: 'scissors' },
  ];

  public isAvailable(role: UserRole): boolean {
    return this.auth.hasRole(role);
  }

  public isCurrent(role: UserRole): boolean {
    return this.auth.activeRole() === role;
  }

  public onSelect(role: UserRole): void {
    if (this.busyRole() || !this.isAvailable(role)) return;
    this.error.set(null);
    this.busyRole.set(role);
    this.auth.selectRole(role).subscribe({
      next: (active) => {
        this.busyRole.set(null);
        this.navCtrl.navigateRoot(ROLE_HOME[active], { replaceUrl: true });
      },
      error: (err) => {
        this.busyRole.set(null);
        this.error.set(errorMessage(err));
      },
    });
  }

  public onUseAnotherNumber(): void {
    this.account.logout();
    this.navCtrl.navigateRoot('/login', { replaceUrl: true });
  }
}
