import { describe, it, expect, beforeEach, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { AccountService } from './account.service';
import { AddressService } from './address.service';
import { AuthService } from '../../../core/auth/auth.service';
import { MeasurementService } from './measurement.service';
import { NotificationService } from './notification.service';
import { OrderService } from '../../orders/services/order.service';
import { PreferencesService } from './preferences.service';
import { ShoppingBagService } from '../../shopping-bag/services/shopping-bag.service';
import { SupportService } from './support.service';

describe('AccountService', () => {
  let service: AccountService;
  let user: ReturnType<typeof signal<{ id: string } | null>>;
  let logout: ReturnType<typeof vi.fn>;
  let clear: ReturnType<typeof vi.fn>;
  let stores: Record<string, { clearForUser: ReturnType<typeof vi.fn> }>;

  beforeEach(() => {
    user = signal({ id: 'usr_1' });
    logout = vi.fn();
    clear = vi.fn();
    const store = () => ({ clearForUser: vi.fn() });
    stores = { address: store(), measurement: store(), order: store(), preferences: store(), notification: store(), support: store() };
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: { currentUser: user, logout } },
        { provide: AddressService, useValue: stores['address'] },
        { provide: MeasurementService, useValue: stores['measurement'] },
        { provide: OrderService, useValue: stores['order'] },
        { provide: PreferencesService, useValue: stores['preferences'] },
        { provide: NotificationService, useValue: stores['notification'] },
        { provide: SupportService, useValue: stores['support'] },
        { provide: ShoppingBagService, useValue: { clear } },
      ],
    });
    service = TestBed.inject(AccountService);
  });

  it('should log out without deleting anything', () => {
    service.logout();
    expect(logout).toHaveBeenCalled();
    expect(clear).not.toHaveBeenCalled();
  });

  it('should delete every store of the user, empty the bag and sign out', () => {
    expect(service.deleteAccount()).toBe(true);
    for (const s of Object.values(stores)) expect(s.clearForUser).toHaveBeenCalledWith('usr_1');
    expect(clear).toHaveBeenCalled();
    expect(logout).toHaveBeenCalled();
  });

  it('should do nothing when nobody is signed in', () => {
    user.set(null);
    expect(service.deleteAccount()).toBe(false);
    expect(logout).not.toHaveBeenCalled();
  });
});
