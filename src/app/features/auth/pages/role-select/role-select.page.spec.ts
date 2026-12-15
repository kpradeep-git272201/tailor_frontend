import { describe, it, expect, vi } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { of, throwError } from 'rxjs';
import { NavController } from '@ionic/angular';
import { RoleSelectPage } from './role-select.page';
import { ApiError } from '../../../../core/api/api.models';
import { UserRole } from '../../../../core/auth/auth.models';
import { AccountService } from '../../../customer/services/account.service';
import { AuthService } from '../../../../core/auth/auth.service';
import { PendingBagActionService } from '../../../shopping-bag/services/pending-bag-action.service';
import { TailorProfileService } from '../../../tailor/services/tailor-profile.service';

describe('RoleSelectPage', () => {
  let fixture: ComponentFixture<RoleSelectPage>;
  let navCtrl: { navigateRoot: ReturnType<typeof vi.fn>; navigateForward: ReturnType<typeof vi.fn> };
  let registerRole: ReturnType<typeof vi.fn>;
  let selectRole: ReturnType<typeof vi.fn>;
  let logout: ReturnType<typeof vi.fn>;
  let pendingBag: { resume: ReturnType<typeof vi.fn>; clear: ReturnType<typeof vi.fn> };

  async function open(roles: UserRole[], active: UserRole | null = null, tailorProfileComplete = true) {
    TestBed.resetTestingModule();
    navCtrl = { navigateRoot: vi.fn(), navigateForward: vi.fn() };
    selectRole = vi.fn((role: UserRole) => of(role));
    registerRole = vi.fn((role: UserRole) => {
      roles.push(role);
      return of({ id: 'u', roles });
    });
    logout = vi.fn();
    pendingBag = { resume: vi.fn(() => null), clear: vi.fn() };
    await TestBed.configureTestingModule({
      imports: [RoleSelectPage],
      providers: [
        { provide: NavController, useValue: navCtrl },
        {
          provide: AuthService,
          useValue: {
            currentUser: signal({ id: 'u', name: 'Test Customer', mobileNumber: '9999999999', countryCode: '+91' }),
            hasRole: (r: UserRole) => roles.includes(r),
            isNewAccount: () => roles.length === 0,
            activeRole: signal(active),
            selectRole,
            registerRole,
          },
        },
        { provide: AccountService, useValue: { logout } },
        { provide: PendingBagActionService, useValue: pendingBag },
        { provide: TailorProfileService, useValue: { isComplete: vi.fn(() => of(tailorProfileComplete)) } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(RoleSelectPage);
    fixture.detectChanges();
  }

  const el = () => fixture.nativeElement as HTMLElement;
  const card = (role: UserRole) => el().querySelector<HTMLButtonElement>(`.role-card[data-role="${role}"]`)!;
  const roleCards = () => [...el().querySelectorAll<HTMLElement>('.role-card')].map((c) => c.dataset['role']);
  const click = (node: HTMLElement) => {
    node.click();
    fixture.detectChanges();
  };

  it('should greet the user and offer both roles', async () => {
    await open(['customer', 'tailor']);
    expect(el().querySelector('.eyebrow')?.textContent).toContain('Welcome, Test');
    expect(card('customer')).not.toBeNull();
    expect(card('tailor').classList.contains('unavailable')).toBe(false);
  });

  it('should continue as customer to Home and as tailor to the dashboard', async () => {
    await open(['customer', 'tailor']);
    click(card('customer'));
    expect(selectRole).toHaveBeenCalledWith('customer');
    expect(navCtrl.navigateRoot).toHaveBeenLastCalledWith('/home', { replaceUrl: true });
    click(card('tailor'));
    expect(navCtrl.navigateRoot).toHaveBeenLastCalledWith('/tailor/dashboard', { replaceUrl: true });
  });

  it('should finish a pending Add to Bag when continuing as customer, and drop it for tailor', async () => {
    await open(['customer', 'tailor']);
    pendingBag.resume.mockReturnValue('/bag');
    click(card('customer'));
    expect(pendingBag.resume).toHaveBeenCalledTimes(1);
    expect(navCtrl.navigateRoot).toHaveBeenLastCalledWith('/bag', { replaceUrl: true });
    click(card('tailor'));
    expect(pendingBag.clear).toHaveBeenCalledTimes(1);
    expect(pendingBag.resume).toHaveBeenCalledTimes(1);
    expect(navCtrl.navigateRoot).toHaveBeenLastCalledWith('/tailor/dashboard', { replaceUrl: true });
  });

  it('should show Customer and Tailor, but not Staff, to a new account without a staff record', async () => {
    await open([]);
    expect(roleCards()).toEqual(['customer', 'tailor']);
    expect(card('customer').textContent).toContain('Continue as Customer');
    expect(card('tailor').textContent).toContain('Continue as Tailor');
    expect(card('tailor').textContent).toContain('New tailor? Set up your profile and shop');
    expect(navCtrl.navigateRoot).not.toHaveBeenCalled();
    expect(navCtrl.navigateForward).not.toHaveBeenCalled();
  });

  it('should register the tailor role on "Continue as Tailor", then open the profile setup', async () => {
    await open([], null, false);
    expect(card('tailor').classList.contains('register')).toBe(true);
    click(card('tailor'));
    expect(registerRole).toHaveBeenCalledWith('tailor');
    expect(selectRole).toHaveBeenCalledWith('tailor');
    expect(navCtrl.navigateRoot).toHaveBeenLastCalledWith('/tailor/register', { replaceUrl: true });
  });

  it('should resume the setup of a tailor whose profile is incomplete, and say so', async () => {
    await open(['customer', 'tailor'], null, false);
    fixture.detectChanges();
    expect(card('tailor').textContent).toContain('Finish your tailor profile');
    click(card('tailor'));
    expect(registerRole).not.toHaveBeenCalled();
    expect(navCtrl.navigateRoot).toHaveBeenLastCalledWith('/tailor/register', { replaceUrl: true });
  });

  it('should register the customer role on a new account, then continue as customer', async () => {
    await open([]);
    expect(card('customer').classList.contains('register')).toBe(true);
    click(card('customer'));
    expect(registerRole).toHaveBeenCalledWith('customer');
    expect(selectRole).toHaveBeenCalledWith('customer');
    expect(navCtrl.navigateRoot).toHaveBeenLastCalledWith('/home', { replaceUrl: true });
  });

  it('should hide the staff and measurement company roles from existing accounts without them', async () => {
    await open(['customer']);
    expect(card('staff')).toBeNull();
    expect(card('partner')).toBeNull();
    await open([]);
    expect(card('partner')).toBeNull();
  });

  it('should show "Continue as Staff" to a staff-only account and open the Staff dashboard', async () => {
    await open(['staff']);
    expect(roleCards()).toEqual(['customer', 'tailor', 'staff']);
    expect(card('staff').textContent).toContain('Continue as Staff');
    expect(card('staff').classList.contains('register')).toBe(false);
    click(card('staff'));
    expect(registerRole).not.toHaveBeenCalled();
    expect(selectRole).toHaveBeenCalledWith('staff');
    expect(navCtrl.navigateRoot).toHaveBeenLastCalledWith('/staff/dashboard', { replaceUrl: true });
  });

  it('should show the held roles of customer + staff, tailor + staff and customer + tailor + staff accounts', async () => {
    for (const roles of [['customer', 'staff'], ['tailor', 'staff'], ['customer', 'tailor', 'staff']] as UserRole[][]) {
      await open([...roles]);
      expect(roleCards()).toEqual(['customer', 'tailor', 'staff']);
      for (const r of roles) expect(card(r).classList.contains('register')).toBe(false);
    }
  });

  it('should open the dashboard of each held role for a customer + tailor + staff account', async () => {
    await open(['customer', 'tailor', 'staff']);
    click(card('staff'));
    expect(navCtrl.navigateRoot).toHaveBeenLastCalledWith('/staff/dashboard', { replaceUrl: true });
    click(card('customer'));
    expect(navCtrl.navigateRoot).toHaveBeenLastCalledWith('/home', { replaceUrl: true });
    click(card('tailor'));
    expect(navCtrl.navigateRoot).toHaveBeenLastCalledWith('/tailor/dashboard', { replaceUrl: true });
    expect(registerRole).not.toHaveBeenCalled();
  });

  it('should show the server refusal when the staff record was withdrawn since login, and stay on the page', async () => {
    await open(['staff']);
    selectRole.mockReturnValue(throwError(() => new ApiError(403, 'FORBIDDEN', 'Your staff access is no longer active.')));
    click(card('staff'));
    expect(navCtrl.navigateRoot).not.toHaveBeenCalled();
    expect(el().querySelector('.role-error')?.textContent).toContain('no longer active');
  });

  it('should let a staff account register as customer on the same account', async () => {
    await open(['staff'], 'staff');
    click(card('customer'));
    expect(registerRole).toHaveBeenCalledWith('customer');
    expect(navCtrl.navigateRoot).toHaveBeenLastCalledWith('/home', { replaceUrl: true });
  });

  it('should mark the current role and show errors', async () => {
    await open(['customer', 'tailor'], 'tailor');
    expect(card('tailor').classList.contains('current')).toBe(true);
    selectRole.mockReturnValue(throwError(() => new ApiError(0, 'NETWORK_ERROR', 'You appear to be offline.')));
    click(card('customer'));
    expect(el().querySelector('.role-error')?.textContent).toContain('You appear to be offline.');
    expect(navCtrl.navigateRoot).not.toHaveBeenCalled();
  });

  it('should log out to use another number', async () => {
    await open(['customer']);
    click(el().querySelector<HTMLElement>('.another-number')!);
    expect(logout).toHaveBeenCalled();
    expect(navCtrl.navigateRoot).toHaveBeenCalledWith('/login', { replaceUrl: true });
  });
});
