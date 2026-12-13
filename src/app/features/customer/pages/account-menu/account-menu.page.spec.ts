import { describe, it, expect, vi } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { of, throwError } from 'rxjs';
import { ApiError } from '../../../../core/api/api.models';
import { NavController } from '@ionic/angular';
import { TailorProfileService } from '../../../tailor/services/tailor-profile.service';
import { AccountMenuPage } from './account-menu.page';
import { AccountService } from '../../services/account.service';
import { AddressService } from '../../services/address.service';
import { AuthService } from '../../../../core/auth/auth.service';
import { MeasurementService } from '../../services/measurement.service';
import { NotificationService } from '../../services/notification.service';
import { OrderService } from '../../../orders/services/order.service';
import { PreferencesService } from '../../services/preferences.service';
import { UserProfile } from '../../../../core/auth/auth.models';
import { makeAddress, makeOrder, makeOrderStatusSettings } from '../../../../testing/mock-checkout';

describe('AccountMenuPage', () => {
  let fixture: ComponentFixture<AccountMenuPage>;
  let navCtrl: Record<'navigateForward' | 'navigateRoot' | 'navigateBack', ReturnType<typeof vi.fn>>;
  let logout: ReturnType<typeof vi.fn>;
  let selectRole: ReturnType<typeof vi.fn>;
  let registerRole: ReturnType<typeof vi.fn>;
  const testUser = { id: 'usr_1', name: 'Test Customer', mobileNumber: '9999999999', countryCode: '+91', email: 'test@example.com' } as UserProfile;

  async function open(user: UserProfile | null = testUser, roles: string[] = ['customer'], tailorProfileComplete = true) {
    TestBed.resetTestingModule();
    navCtrl = { navigateForward: vi.fn(), navigateRoot: vi.fn(), navigateBack: vi.fn() };
    logout = vi.fn();
    selectRole = vi.fn((role: string) => of(role));
    registerRole = vi.fn((role: string) => {
      roles.push(role);
      return of({ roles });
    });
    const address = makeAddress();
    await TestBed.configureTestingModule({
      imports: [AccountMenuPage],
      providers: [
        { provide: NavController, useValue: navCtrl },
        { provide: AuthService, useValue: { currentUser: signal(user), hasRole: (r: string) => !!user && roles.includes(r), selectRole, registerRole } },
        { provide: TailorProfileService, useValue: { isComplete: () => of(tailorProfileComplete) } },
        { provide: AccountService, useValue: { logout } },
        { provide: AddressService, useValue: { addresses$: of([address]), selectedAddress$: of(address) } },
        {
          provide: OrderService,
          useValue: { getMyOrders: () => of({ orders: [makeOrder(), makeOrder({ id: 'o2' }, ['confirmed', 'delivered'])], serverError: false }), getStatusSettings: () => of(makeOrderStatusSettings()) },
        },
        { provide: MeasurementService, useValue: { getMeasurements: () => of([{ id: 'm1' }, { id: 'm2' }]) } },
        { provide: NotificationService, useValue: { getUnreadCount: () => of(3) } },
        {
          provide: PreferencesService,
          useValue: {
            getPreferences: () => of({ language: 'en', notifications: {} }),
            getSettings: () => of({ defaultLanguage: 'en', languages: [{ code: 'en', label: 'English', nativeLabel: 'English', isAvailable: true }], notificationCategories: [] }),
          },
        },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(AccountMenuPage);
    fixture.detectChanges();
  }

  const el = () => fixture.nativeElement as HTMLElement;
  const text = (sel: string) => el().querySelector(sel)?.textContent?.replace(/\s+/g, ' ').trim();
  const rows = () => [...el().querySelectorAll<HTMLElement>('.menu-row')].map((r) => r.dataset['menu']);
  const click = (sel: string) => {
    (el().querySelector(sel) as HTMLElement).click();
    fixture.detectChanges();
  };

  it('should show the profile summary and every menu item, grouped', async () => {
    await open();
    expect(text('.summary-name')).toBe('Test Customer');
    expect(text('.avatar')).toBe('TC');
    expect(text('.profile-summary')).toContain('test@example.com');
    expect([...el().querySelectorAll('.group-title')].map((g) => g.textContent?.trim())).toEqual(['My Account', 'Payments & Updates', 'Help & Preferences']);
    expect(rows()).toEqual(['profile', 'addresses', 'orders', 'measurements', 'register-tailor', 'payments', 'notifications', 'help', 'settings', 'privacy']);
    expect(text('[data-menu="orders"] .row-sub')).toBe('1 active order');
    expect(text('[data-menu="measurements"] .row-sub')).toBe('2 saved sets');
    expect(text('[data-menu="notifications"] .row-badge')).toBe('3');
    expect(text('[data-menu="settings"] .row-sub')).toBe('Language: English · Notifications');
    expect(el().querySelector('.logout-row')).not.toBeNull();
  });

  it('should open each page', async () => {
    await open();
    click('[data-menu="addresses"]');
    expect(navCtrl.navigateForward).toHaveBeenLastCalledWith(['/addresses'], { queryParams: { manage: '1' } });
    click('[data-menu="orders"]');
    expect(navCtrl.navigateForward).toHaveBeenLastCalledWith(['/orders'], undefined);
    click('[data-menu="privacy"]');
    expect(navCtrl.navigateForward).toHaveBeenLastCalledWith(['/account/privacy'], undefined);
    click('.summary-edit');
    expect(navCtrl.navigateForward).toHaveBeenLastCalledWith('/account/profile');
  });

  it('should log out only after confirming', async () => {
    await open();
    click('.logout-row');
    click('app-confirm-dialog .dialog-btn.cancel');
    expect(logout).not.toHaveBeenCalled();
    expect(el().querySelector('app-confirm-dialog')).toBeNull();
    click('.logout-row');
    click('app-confirm-dialog .dialog-btn.confirm');
    expect(logout).toHaveBeenCalled();
    expect(navCtrl.navigateRoot).toHaveBeenCalledWith('/login', { replaceUrl: true });
  });

  it('should switch to the tailor dashboard for accounts that are also tailors', async () => {
    await open();
    expect(rows()).not.toContain('switch-tailor');
    await open(testUser, ['customer'], false);
    click('[data-menu="register-tailor"]');
    // Registers the TAILOR role on the same account, switches to it and opens the profile setup.
    expect(registerRole).toHaveBeenCalledWith('tailor');
    expect(selectRole).toHaveBeenCalledWith('tailor');
    expect(navCtrl.navigateRoot).toHaveBeenCalledWith('/tailor/register', { replaceUrl: true });
    await open(testUser, ['customer', 'tailor']);
    expect(rows()).not.toContain('register-tailor');
    expect(rows()).toEqual(['profile', 'addresses', 'orders', 'measurements', 'switch-tailor', 'payments', 'notifications', 'help', 'settings', 'privacy']);
    click('[data-menu="switch-tailor"]');
    expect(selectRole).toHaveBeenCalledWith('tailor');
    expect(navCtrl.navigateRoot).toHaveBeenCalledWith('/tailor/dashboard', { replaceUrl: true });
    expect(navCtrl.navigateForward).not.toHaveBeenCalled();
  });

  it('should show the error when switching role fails', async () => {
    await open(testUser, ['customer', 'tailor']);
    selectRole.mockReturnValue(throwError(() => new ApiError(403, 'FORBIDDEN', 'This account is not registered as a tailor.')));
    click('[data-menu="switch-tailor"]');
    expect(text('.switch-error')).toBe('This account is not registered as a tailor.');
    expect(navCtrl.navigateRoot).not.toHaveBeenCalled();
  });

  it('should show guests a sign-in card without account-only items', async () => {
    await open(null);
    expect(el().querySelector('.profile-summary.guest')).not.toBeNull();
    expect(rows()).not.toContain('profile');
    expect(rows()).not.toContain('measurements');
    expect(el().querySelector('.logout-row')).toBeNull();
    click('.login-btn');
    expect(navCtrl.navigateForward).toHaveBeenCalledWith('/login');
  });
});
