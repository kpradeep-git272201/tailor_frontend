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

describe('RoleSelectPage', () => {
  let fixture: ComponentFixture<RoleSelectPage>;
  let navCtrl: { navigateRoot: ReturnType<typeof vi.fn> };
  let selectRole: ReturnType<typeof vi.fn>;
  let logout: ReturnType<typeof vi.fn>;
  let pendingBag: { resume: ReturnType<typeof vi.fn>; clear: ReturnType<typeof vi.fn> };

  async function open(roles: UserRole[], active: UserRole | null = null) {
    TestBed.resetTestingModule();
    navCtrl = { navigateRoot: vi.fn() };
    selectRole = vi.fn((role: UserRole) => of(role));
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
            activeRole: signal(active),
            selectRole,
          },
        },
        { provide: AccountService, useValue: { logout } },
        { provide: PendingBagActionService, useValue: pendingBag },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(RoleSelectPage);
    fixture.detectChanges();
  }

  const el = () => fixture.nativeElement as HTMLElement;
  const card = (role: UserRole) => el().querySelector<HTMLButtonElement>(`.role-card[data-role="${role}"]`)!;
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

  it('should not offer the tailor role to customer-only accounts', async () => {
    await open(['customer']);
    expect(card('tailor').classList.contains('unavailable')).toBe(true);
    expect(card('tailor').textContent).toContain('This account is not registered as a tailor.');
    click(card('tailor'));
    expect(selectRole).not.toHaveBeenCalled();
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
