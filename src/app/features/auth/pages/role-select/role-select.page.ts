import { Component, computed, inject, signal } from '@angular/core';
import { Observable, catchError, map, of, switchMap } from 'rxjs';
import { IonContent, NavController } from '@ionic/angular';
import { errorMessage } from '../../../../core/api/api.models';
import { ROLE_HOME } from '../../../../core/guards/role.guard';
import { ROLE_MISSING_MESSAGE, UserRole } from '../../../../core/auth/auth.models';
import { AccountService } from '../../../customer/services/account.service';
import { AuthService } from '../../../../core/auth/auth.service';
import { PendingBagActionService } from '../../../shopping-bag/services/pending-bag-action.service';
import { AppIconComponent, AppIconName } from '../../../../shared/components/app-icon/app-icon.component';
import { TAILOR_REGISTER_URL } from '../../../tailor/guards/tailor-profile.guard';
import { TailorProfileService } from '../../../tailor/services/tailor-profile.service';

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
 * Every new account lands here after OTP. Selecting a role the account does not hold registers
 * it on the server first (POST /auth/roles), then activates it:
 * - Customer → Home (no tailor profile is created);
 * - Tailor → the tailor profile setup while the profile is not complete (resumes the saved step),
 *   else the Tailor dashboard. Registering as tailor does not complete the profile; the tailor
 *   portal opens only after the profile is submitted.
 * One account per mobile number: a customer who registers as tailor keeps the same account.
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
  private readonly tailorProfile = inject(TailorProfileService);

  public readonly user = this.auth.currentUser;
  public readonly firstName = computed(() => this.user()?.name.split(' ')[0] ?? '');
  public readonly busyRole = signal<UserRole | null>(null);
  public readonly error = signal<string | null>(null);
  /** The account is a tailor whose profile setup is not finished. */
  public readonly tailorSetupPending = signal(false);

  constructor() {
    if (this.auth.hasRole('tailor')) {
      this.tailorProfile
        .isComplete()
        .pipe(catchError(() => of(true)))
        .subscribe((done) => this.tailorSetupPending.set(!done));
    }
  }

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
    if (o.role === 'tailor' && this.tailorSetupPending()) return 'Finish your tailor profile and shop setup to start receiving orders.';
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
    this.busyRole.set(role);
    const register$: Observable<unknown> = this.auth.hasRole(role) ? of(null) : this.auth.registerRole(role);
    register$
      .pipe(
        switchMap(() => this.auth.selectRole(role)),
        switchMap((active) => this.destination(active))
      )
      .subscribe({
        next: (url) => {
          this.busyRole.set(null);
          this.navCtrl.navigateRoot(url, { replaceUrl: true });
        },
        error: (err) => {
          this.busyRole.set(null);
          this.error.set(errorMessage(err));
        },
      });
  }

  /**
   * Where the chosen role continues. Customer: a guest's pending Add to Bag (once), else Home.
   * Tailor: the dashboard only with a completed profile, else the setup at its saved step.
   * Other roles drop a pending bag action.
   */
  private destination(active: UserRole): Observable<string> {
    if (active === 'customer') return of(this.pendingBag.resume() ?? ROLE_HOME.customer);
    this.pendingBag.clear();
    if (active !== 'tailor') return of(ROLE_HOME[active]);
    return this.tailorProfile.isComplete().pipe(
      map((done) => (done ? ROLE_HOME.tailor : TAILOR_REGISTER_URL)),
      catchError(() => of(ROLE_HOME.tailor)) // the dashboard guard decides again
    );
  }

  public onUseAnotherNumber(): void {
    this.account.logout();
    this.navCtrl.navigateRoot('/login', { replaceUrl: true });
  }
}
