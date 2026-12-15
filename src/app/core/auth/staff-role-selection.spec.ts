import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { API_CONFIG } from '../api/api.config';
import { ApiError } from '../api/api.models';
import { MockApi } from '../mock/mock-api.service';
import { MockDb } from '../mock/mock-db.service';
import { TEST_API_CONFIG, fixtureHttp } from '../../testing/mock-api-fixtures';
import { OrderService } from '../../features/orders/services/order.service';
import { MockMeasurementApi } from '../../features/measurements/data/mock-measurement.api';
import { AuthService } from './auth.service';
import { STAFF_NOT_INVITED_MESSAGE } from './auth.models';
import { STAFF_TABLE_PATH } from './data/mock-user-directory';

/**
 * "Continue as Staff" on Role selection: the server grants MEASUREMENT_STAFF only from an employer's
 * active staff record for the mobile number (with its employer), never because the option was chosen.
 * One mobile number stays one user; staff can add the customer and tailor roles to the same account.
 */
describe('Staff role on login and Role selection (mock backend)', () => {
  let auth: AuthService;

  const FRESH = '9123456781';
  const fail = (p: Promise<unknown>) =>
    p.then(
      () => {
        throw new Error('expected an error');
      },
      (e: ApiError) => e
    );

  function setup(): void {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: HttpClient, useValue: fixtureHttp },
        { provide: API_CONFIG, useValue: TEST_API_CONFIG },
        { provide: OrderService, useValue: { orders: signal([]), recordFulfilmentStatus: () => undefined, recordTailorDecline: () => undefined } },
      ],
    });
    auth = TestBed.inject(AuthService);
  }

  async function login(mobileNumber: string): Promise<void> {
    await firstValueFrom(auth.requestOtp({ countryCode: '+91', mobileNumber }));
    await firstValueFrom(auth.verifyOtp({ countryCode: '+91', mobileNumber, otp: '123456' }));
  }

  /** An employer (Master Rajesh) adds the number as staff — the invitation the server checks. */
  function invite(mobileNumber: string, userId: string, isActive = true): void {
    const at = new Date().toISOString();
    TestBed.inject(MockApi).upsert(STAFF_TABLE_PATH, {
      id: 'staff_invited',
      role: 'staff',
      employerType: 'tailor',
      employerId: 'tailor_rajesh',
      userId,
      name: 'Invited Staff',
      phoneNumber: `+91${mobileNumber}`,
      email: null,
      isActive,
      createdAt: at,
      updatedAt: at,
    });
  }

  const storedUsers = () => JSON.parse(localStorage.getItem(MockDb.STORAGE_KEY) ?? '{}')['api/auth/users.json'] ?? {};

  beforeEach(() => {
    localStorage.clear();
    setup();
  });

  afterEach(() => localStorage.clear());

  it('should refuse "Continue as Staff" for a new number without an invitation (no staff access)', async () => {
    await login(FRESH);
    expect(auth.isNewAccount()).toBe(true);
    const error = await fail(firstValueFrom(auth.registerRole('staff')));
    expect(error.status).toBe(403);
    expect(error.message).toBe(STAFF_NOT_INVITED_MESSAGE);
    expect(auth.roles()).toEqual([]);
    expect((await fail(firstValueFrom(auth.selectRole('staff')))).status).toBe(403);
    expect(auth.activeRole()).toBeNull();
    expect((await fail(firstValueFrom(TestBed.inject(MockMeasurementApi).listStaffAssignments()))).status).toBe(403);
    // Nothing was stored for the attempt.
    expect(Object.values(storedUsers()).flatMap((u) => (u as { roles: string[] }).roles)).not.toContain('staff');
  });

  it('should verify an invitation on "Continue as Staff" and resolve the employer from it', async () => {
    await login(FRESH);
    const id = auth.currentUser()!.id;
    invite(FRESH, id);
    const user = await firstValueFrom(auth.registerRole('staff'));
    expect(user.id).toBe(id);
    expect(auth.roles()).toEqual(['staff']);
    expect(auth.currentUser()?.employment).toMatchObject({ employerType: 'tailor', employerId: 'tailor_rajesh', employerName: 'Master Rajesh', staffId: 'staff_invited' });
    expect(await firstValueFrom(auth.selectRole('staff'))).toBe('staff');
    expect(await firstValueFrom(TestBed.inject(MockMeasurementApi).listStaffAssignments())).toEqual([]);
    // The staff role always comes from the staff record, never from the stored user.
    expect((storedUsers()[id]?.roles ?? []) as string[]).not.toContain('staff');

    // Refresh / next login: still one user, still staff.
    auth.logout();
    setup();
    await login(FRESH);
    expect(auth.currentUser()?.id).toBe(id);
    expect(auth.roles()).toEqual(['staff']);
  });

  it('should let registered staff become customer and tailor on the same account, and switch between them', async () => {
    await login('7777777777');
    const id = auth.currentUser()!.id;
    expect(auth.roles()).toEqual(['staff']);
    expect(auth.currentUser()?.employment?.employerId).toBe('tailor_rajesh');

    await firstValueFrom(auth.registerRole('customer'));
    await firstValueFrom(auth.registerRole('tailor'));
    expect(auth.currentUser()?.id).toBe(id);
    expect([...auth.roles()].sort()).toEqual(['customer', 'staff', 'tailor']);
    for (const role of ['customer', 'tailor', 'staff'] as const) {
      expect(await firstValueFrom(auth.selectRole(role))).toBe(role);
    }

    // After logout and login the same account holds all three roles (no duplicate user).
    auth.logout();
    setup();
    await login('7777777777');
    expect(auth.currentUser()?.id).toBe(id);
    expect([...auth.roles()].sort()).toEqual(['customer', 'staff', 'tailor']);
    expect(Object.keys(storedUsers())).toEqual([id]);
  });

  it('should resolve customer + staff at the next OTP login after an employer adds a customer, and drop staff once inactive', async () => {
    await login(FRESH);
    const id = auth.currentUser()!.id;
    await firstValueFrom(auth.registerRole('customer'));
    invite(FRESH, id);

    auth.logout();
    setup();
    await login(FRESH);
    expect(auth.currentUser()?.id).toBe(id);
    expect([...auth.roles()].sort()).toEqual(['customer', 'staff']);
    expect(auth.currentUser()?.employment?.employerId).toBe('tailor_rajesh');

    // The employer deactivates the staff member: the next login no longer resolves staff.
    invite(FRESH, id, false);
    auth.logout();
    setup();
    await login(FRESH);
    expect(auth.roles()).toEqual(['customer']);
    expect((await fail(firstValueFrom(auth.selectRole('staff')))).status).toBe(403);
    expect(Object.keys(storedUsers())).toEqual([id]);
  });

  it('should not offer staff to an existing account without an invitation', async () => {
    await login('8888888888');
    expect(auth.roles()).not.toContain('staff');
    expect((await fail(firstValueFrom(auth.registerRole('staff')))).message).toBe(STAFF_NOT_INVITED_MESSAGE);
    expect((await fail(firstValueFrom(auth.selectRole('staff')))).status).toBe(403);
  });
});
