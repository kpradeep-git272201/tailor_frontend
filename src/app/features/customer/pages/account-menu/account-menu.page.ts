import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { IonContent, NavController } from '@ionic/angular';
import { Observable, catchError, combineLatest, map, of, switchMap } from 'rxjs';
import { errorMessage } from '../../../../core/api/api.models';
import { ROLE_HOME } from '../../../../core/guards/role.guard';
import { AccountService } from '../../services/account.service';
import { AddressService } from '../../services/address.service';
import { AuthService } from '../../../../core/auth/auth.service';
import { MeasurementService } from '../../services/measurement.service';
import { NotificationService } from '../../services/notification.service';
import { OrderService } from '../../../orders/services/order.service';
import { PreferencesService } from '../../services/preferences.service';
import { initials } from '../../utils/account.utils';
import { formatAddressInline } from '../../utils/address.utils';
import { countByCategory } from '../../../orders/utils/order-tracking.utils';
import { AppIconComponent, AppIconName } from '../../../../shared/components/app-icon/app-icon.component';
import { ConfirmDialogComponent } from '../../../../shared/components/confirm-dialog/confirm-dialog.component';
import { TailorProfileService } from '../../../tailor/services/tailor-profile.service';
import { TAILOR_REGISTER_URL } from '../../../tailor/guards/tailor-profile.guard';

interface MenuRow {
  id: string;
  label: string;
  sub: string;
  icon: AppIconName;
  route: string;
  queryParams?: Record<string, string>;
  badge?: number;
  /** Switches the active role instead of opening a page. */
  switchTo?: 'tailor';
}

interface MenuGroup {
  title: string;
  rows: MenuRow[];
}

/**
 * My Account — /account (bottom navigation "Menu").
 *
 * Profile summary and the account features in groups. Each row opens its page;
 * My Orders and Your Addresses reuse the existing pages. Guests see a sign-in
 * card instead of the account-only rows (profile, measurements, logout).
 */
@Component({
  selector: 'app-account-menu',
  templateUrl: './account-menu.page.html',
  styleUrls: ['./account-menu.page.scss'],
  standalone: true,
  imports: [IonContent, AppIconComponent, ConfirmDialogComponent],
})
export class AccountMenuPage {
  private readonly auth = inject(AuthService);
  private readonly tailorProfile = inject(TailorProfileService);
  private readonly account = inject(AccountService);
  private readonly navCtrl = inject(NavController);
  private readonly addressService = inject(AddressService);
  private readonly orderService = inject(OrderService);

  public readonly user = this.auth.currentUser;
  public readonly initials = computed(() => initials(this.user()?.name));
  public readonly showLogout = signal(false);
  public readonly switchError = signal<string | null>(null);
  private switching = false;

  private readonly addresses = toSignal(this.addressService.addresses$, { initialValue: undefined });
  private readonly selectedAddress = toSignal(this.addressService.selectedAddress$, { initialValue: null });
  private readonly activeOrders = toSignal(
    combineLatest([this.orderService.getMyOrders(), this.orderService.getStatusSettings()]).pipe(
      map(([mine, settings]) => (settings ? countByCategory(mine.orders, settings).active : null))
    ),
    { initialValue: null }
  );
  private readonly measurements = toSignal(inject(MeasurementService).getMeasurements(), { initialValue: [] });
  private readonly unread = toSignal(inject(NotificationService).getUnreadCount(), { initialValue: 0 });
  private readonly language = toSignal(
    combineLatest([inject(PreferencesService).getPreferences(), inject(PreferencesService).getSettings()]).pipe(
      map(([prefs, settings]) => settings?.languages.find((l) => l.code === prefs.language)?.label ?? '')
    ),
    { initialValue: '' }
  );

  public readonly groups = computed<MenuGroup[]>(() => {
    const signedIn = !!this.user();
    const addresses = this.addresses();
    const selected = this.selectedAddress();
    const active = this.activeOrders();
    const count = this.measurements().length;
    const account: MenuRow[] = [];
    if (signedIn) {
      account.push({ id: 'profile', label: 'My Profile', sub: this.user()?.email || 'Name, email and photo', icon: 'user', route: '/account/profile' });
    }
    account.push(
      {
        id: 'addresses',
        label: 'Your Addresses',
        sub: addresses === undefined ? 'Loading…' : selected ? formatAddressInline(selected) : 'Add a delivery address',
        icon: 'pin',
        route: '/addresses',
        queryParams: { manage: '1' },
      },
      {
        id: 'orders',
        label: 'My Orders',
        sub: active === null ? 'Active, delivered and cancelled orders' : active ? `${active} active ${active === 1 ? 'order' : 'orders'}` : 'Track and view your orders',
        icon: 'bag',
        route: '/orders',
      }
    );
    if (signedIn) {
      account.push({
        id: 'measurements',
        label: 'My Measurements',
        sub: count ? `${count} saved ${count === 1 ? 'set' : 'sets'}` : 'Shirt, Pant and more',
        icon: 'ruler',
        route: '/account/measurements',
      });
    }
    if (signedIn && this.auth.hasRole('tailor')) {
      account.push({ id: 'switch-tailor', label: 'Switch to Tailor', sub: 'Your tailor dashboard, orders and earnings', icon: 'scissors', route: ROLE_HOME.tailor, switchTo: 'tailor' });
    } else if (signedIn) {
      // Same account (one per mobile number): registers the TAILOR role, then the tailor profile setup.
      account.push({ id: 'register-tailor', label: 'Register as Tailor', sub: 'Set up your tailor profile and shop', icon: 'scissors', route: TAILOR_REGISTER_URL, switchTo: 'tailor' });
    }
    return [
      { title: 'My Account', rows: account },
      {
        title: 'Payments & Updates',
        rows: [
          { id: 'payments', label: 'Payment Methods', sub: 'Payment options and transactions', icon: 'card', route: '/account/payments' },
          {
            id: 'notifications',
            label: 'Notifications',
            sub: 'Order, tailor, trial and delivery updates',
            icon: 'bell',
            route: '/account/notifications',
            badge: this.unread() || undefined,
          },
        ],
      },
      {
        title: 'Help & Preferences',
        rows: [
          { id: 'help', label: 'Help & Support', sub: 'FAQs, contact us and complaints', icon: 'help', route: '/account/help' },
          { id: 'settings', label: 'Settings', sub: this.language() ? `Language: ${this.language()} · Notifications` : 'Language and notifications', icon: 'settings', route: '/account/settings' },
          { id: 'privacy', label: 'Privacy & Legal', sub: 'Privacy policy, terms, delete account', icon: 'shield', route: '/account/privacy' },
        ],
      },
    ];
  });

  public onOpen(row: MenuRow): void {
    if (row.switchTo) {
      this.switchRole(row.switchTo);
      return;
    }
    this.navCtrl.navigateForward([row.route], row.queryParams ? { queryParams: row.queryParams } : undefined);
  }

  public onEditProfile(): void {
    this.navCtrl.navigateForward('/account/profile');
  }

  public onLogin(): void {
    this.navCtrl.navigateForward('/login');
  }

  public onAskLogout(): void {
    this.showLogout.set(true);
  }

  public onCancelLogout(): void {
    this.showLogout.set(false);
  }

  public onConfirmLogout(): void {
    this.showLogout.set(false);
    this.account.logout();
    this.navCtrl.navigateRoot('/login', { replaceUrl: true });
  }

  private switchRole(role: 'tailor'): void {
    if (this.switching) return;
    this.switching = true;
    this.switchError.set(null);
    // Not a tailor yet → register the role first (POST /auth/roles). Then the dashboard, or the
    // profile setup while the tailor profile is not complete.
    const register$: Observable<unknown> = this.auth.hasRole(role) ? of(null) : this.auth.registerRole(role);
    register$
      .pipe(
        switchMap(() => this.auth.selectRole(role)),
        switchMap(() => this.tailorProfile.isComplete().pipe(catchError(() => of(true))))
      )
      .subscribe({
        next: (complete) => {
          this.switching = false;
          this.navCtrl.navigateRoot(complete ? ROLE_HOME[role] : TAILOR_REGISTER_URL, { replaceUrl: true });
        },
        error: (err) => {
          this.switching = false;
          this.switchError.set(errorMessage(err));
        },
      });
  }

  public onBack(): void {
    this.navCtrl.navigateBack('/home');
  }
}
