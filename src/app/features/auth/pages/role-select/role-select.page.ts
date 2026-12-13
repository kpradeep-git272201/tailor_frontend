import { Component, computed, inject, signal } from '@angular/core';
import { Observable, switchMap } from 'rxjs';
import { IonContent, NavController } from '@ionic/angular';
import { errorMessage } from '../../../../core/api/api.models';
import { ROLE_HOME } from '../../../../core/guards/role.guard';
import { ROLE_MISSING_MESSAGE, UserRole } from '../../../../core/auth/auth.models';
import { AccountService } from '../../../customer/services/account.service';
import { AuthService } from '../../../../core/auth/auth.service';
import { PendingBagActionService } from '../../../shopping-bag/services/pending-bag-action.service';
import { AppIconComponent, AppIconName } from '../../../../shared/components/app-icon/app-icon.component';
import { TAILOR_REGISTER_URL } from '../../../tailor/guards/tailor-profile.guard';

interface RoleOption {
  role: UserRole;
  title: string;
  description: string;
  /** Shown when the account does not hold the role yet but may register it (customer, tailor). */
  registerText?: string;
  icon: AppIconName;
}

/** Roles a user registers themselves; staff and measurement company come from an employer / the platform. */
const SELF_SERVICE: readonly UserRole[] = ['customer', 'tailor'];

/**
 * Role selection — /select-role (after OTP login, or to switch roles).
 * Customer → Home; Tailor → Tailor dashboard. An account without the role registers it:
 * Customer is added at once (POST /auth/roles); Tailor opens the tailor profile setup — the
 * TAILOR role is granted when that profile is completed. One account per mobile number:
 * a customer who registers as tailor keeps the same account and can switch between both.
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
    {
      role: 'customer',
      title: 'Continue as Customer',
      description: 'Shop fabrics, book a tailor and track your orders.',
      registerText: 'Shop fabrics, book a tailor and track your orders.',
      icon: 'bag',
    },
    {
      role: 'tailor',
      title: 'Continue as Tailor',
      description: 'Manage order requests, stitching work, trials and earnings.',
      registerText: 'New tailor? Set up your profile and shop to start receiving orders.',
      icon: 'scissors',
    },
    { role: 'staff', title: 'Continue as Measurement Staff', description: 'See your measurement visits and submit customer measurements.', icon: 'ruler' },
    { role: 'partner', title: 'Continue as Measurement Company', description: 'Manage measurement requests from tailors and your company staff.', icon: 'clipboard' },
  ];

  /**
   * Roles to offer: customer and tailor always (registered on selection when not held);
   * measurement staff and measurement company only to accounts holding them. Nobody can act in
   * a role they do not hold — the server checks it again.
   */
  public readonly visibleOptions = computed(() =>
    this.options.filter((o) => (o.role !== 'staff' && o.role !== 'partner') || this.auth.hasRole(o.role))
  );

  public descriptionOf(o: RoleOption): string {
    if (this.auth.hasRole(o.role)) return o.description;
    return o.registerText ?? ROLE_MISSING_MESSAGE[o.role];
  }

  /** A self-service role the account does not hold yet (selecting it registers it). */
  public needsRegistration(role: UserRole): boolean {
    return !this.auth.hasRole(role) && SELF_SERVICE.includes(role);
  }

  /** Selectable: held roles, and the self-service roles (registered on selection). */
  public isAvailable(role: UserRole): boolean {
    return this.auth.hasRole(role) || SELF_SERVICE.includes(role);
  }

  public isCurrent(role: UserRole): boolean {
    return this.auth.activeRole() === role;
  }

  public onSelect(role: UserRole): void {
    if (this.busyRole() || !this.isAvailable(role)) return;
    this.error.set(null);
    if (role === 'tailor' && !this.auth.hasRole('tailor')) {
      // Not a tailor yet: the profile setup (resumes a saved draft). The role is granted on completion.
      this.pendingBag.clear();
      this.navCtrl.navigateForward(TAILOR_REGISTER_URL);
      return;
    }
    this.busyRole.set(role);
    const register$: Observable<unknown> | null = this.auth.hasRole(role) ? null : this.auth.registerRole(role);
    (register$ ? register$.pipe(switchMap(() => this.auth.selectRole(role))) : this.auth.selectRole(role)).subscribe({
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
