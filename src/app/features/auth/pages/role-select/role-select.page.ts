import { Component, computed, inject, signal } from '@angular/core';
import { IonContent, NavController } from '@ionic/angular';
import { errorMessage } from '../../../../core/api/api.models';
import { ROLE_HOME } from '../../../../core/guards/role.guard';
import { ROLE_MISSING_MESSAGE, UserRole } from '../../../../core/auth/auth.models';
import { AccountService } from '../../../customer/services/account.service';
import { AuthService } from '../../../../core/auth/auth.service';
import { PendingBagActionService } from '../../../shopping-bag/services/pending-bag-action.service';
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
  private readonly pendingBag = inject(PendingBagActionService);

  public readonly user = this.auth.currentUser;
  public readonly firstName = computed(() => this.user()?.name.split(' ')[0] ?? '');
  public readonly busyRole = signal<UserRole | null>(null);
  public readonly error = signal<string | null>(null);

  public readonly options: RoleOption[] = [
    { role: 'customer', title: 'Continue as Customer', description: 'Shop fabrics, book a tailor and track your orders.', icon: 'bag' },
    { role: 'tailor', title: 'Continue as Tailor', description: 'Manage order requests, stitching work, trials and earnings.', icon: 'scissors' },
    { role: 'staff', title: 'Continue as Measurement Staff', description: 'See your measurement visits and submit customer measurements.', icon: 'ruler' },
    { role: 'partner', title: 'Continue as Measurement Company', description: 'Manage measurement requests from tailors and your company staff.', icon: 'clipboard' },
  ];

  /**
   * Roles to offer: customer and tailor always (tailor greyed out when not held); measurement
   * staff and measurement company only to accounts holding them. Nobody can pick a role they
   * do not hold — the server checks it again.
   */
  public readonly visibleOptions = computed(() =>
    this.options.filter((o) => (o.role !== 'staff' && o.role !== 'partner') || this.auth.hasRole(o.role))
  );

  public unavailableText(role: UserRole): string {
    return ROLE_MISSING_MESSAGE[role];
  }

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
        // A guest's Add to Bag continues as customer; choosing Tailor drops it.
        let next: string | null = null;
        if (active === 'customer') next = this.pendingBag.resume();
        else this.pendingBag.clear();
        this.navCtrl.navigateRoot(next ?? ROLE_HOME[active], { replaceUrl: true });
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
