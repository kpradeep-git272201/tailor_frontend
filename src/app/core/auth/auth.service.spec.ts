import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { firstValueFrom } from 'rxjs';
import { AuthService } from './auth.service';
import { AuthMockData } from './auth.models';
import { API_CONFIG, ApiConfig } from '../api/api.config';
import { ApiError } from '../api/api.models';

const LOGIN_URL = 'assets/mock-data/auth/login.json';
const STAFF_URL = 'assets/mock-api/measurements/staff.json';
const PARTNERS_URL = 'assets/mock-api/measurements/partner-companies.json';
const TAILORS_URL = 'assets/mock-data/tailors/tailors.json';
const USERS_URL = 'assets/mock-api/auth/users.json';
const envelope = (data: unknown) => ({ success: true, status: 200, message: null, data, meta: { requestId: 'req_fixture', timestamp: '2026-12-05T08:00:00Z' } });

/** A measurement staff record (the employer's invitation). */
const staffRow = (over: Record<string, unknown> = {}) => ({
  id: 'staff_x',
  role: 'staff',
  employerType: 'tailor',
  employerId: 'tailor_rajesh',
  userId: 'usr_staff_x',
  name: 'Invited Staff',
  phoneNumber: '+917000000001',
  email: null,
  isActive: true,
  createdAt: '2026-11-01T08:00:00Z',
  updatedAt: '2026-11-01T08:00:00Z',
  ...over,
});
const errorFixture = (status: number, code: string) => ({
  success: false,
  status,
  message: 'Error',
  error: { code, details: [] },
  meta: { requestId: 'req_fixture', timestamp: '2026-12-05T08:00:00Z' },
});

describe('AuthService', () => {
  let service: AuthService;
  let httpMock: HttpTestingController;

  const mockData: AuthMockData = {
    countryCode: '+91',
    testOtp: '123456',
    otpResendCooldownSeconds: 30,
    otpExpiresInSeconds: 300,
    mockSessionDurationSeconds: 86400,
    accounts: [
      {
        mobileNumber: '9999999999',
        user: {
          id: 'usr_both',
          mobileNumber: '9999999999',
          countryCode: '+91',
          name: 'Test Tailor User',
          email: 'test@tailorapp.local',
          isProfileComplete: false,
          createdAt: '2026-10-17T08:00:00Z',
          roles: ['customer', 'tailor'],
        },
      },
      {
        mobileNumber: '8888888888',
        user: {
          id: 'usr_customer',
          mobileNumber: '8888888888',
          countryCode: '+91',
          name: 'Customer Only',
          email: '',
          isProfileComplete: false,
          createdAt: '2026-10-17T08:00:00Z',
          roles: ['customer'],
        },
      },
    ],
  };

  const config: ApiConfig = { dataSource: 'mock', baseUrl: '/api/v1', mockBaseUrl: 'assets/mock-api', mockLatencyMs: 0, timeoutMs: 20000, testLogin: true };

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [AuthService, provideHttpClient(), provideHttpClientTesting(), { provide: API_CONFIG, useValue: config }],
    });
    service = TestBed.inject(AuthService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
    localStorage.clear();
  });

  /** The server's role sources: staff invitations, partner companies, tailor names. */
  const flushDirectory = (staff: unknown[] = [], partners: unknown[] = []) => {
    httpMock.expectOne(STAFF_URL).flush(envelope(staff));
    httpMock.expectOne(PARTNERS_URL).flush(envelope(partners));
    httpMock.expectOne(TAILORS_URL).flush([{ id: 'tailor_rajesh', name: 'Master Rajesh' }]);
    httpMock.expectOne(USERS_URL).flush({ ...envelope([]), pagination: { page: 1, pageSize: 20, totalItems: 0, totalPages: 1, hasNext: false } });
  };
  const flushLogin = (staff: unknown[] = [], partners: unknown[] = []) => {
    httpMock.expectOne(LOGIN_URL).flush(mockData);
    flushDirectory(staff, partners);
  };
  const flushError = (status: number, code: string) => httpMock.expectOne(`assets/mock-api/errors/${status}.json`).flush(errorFixture(status, code));

  /** Logs in through the mock API and returns the session result. */
  async function login(mobileNumber: string, staff: unknown[] = [], partners: unknown[] = []) {
    const promise = firstValueFrom(service.verifyOtp({ countryCode: '+91', mobileNumber, otp: '123456' }));
    flushLogin(staff, partners);
    return promise;
  }

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  describe('pendingMobile', () => {
    it('should set and get pending mobile number', () => {
      service.setPendingMobile('9876543210');
      expect(service.pendingMobile()).toBe('9876543210');
    });

    it('should strip non-digits when setting pending mobile number', () => {
      service.setPendingMobile('99999-99999');
      expect(service.pendingMobile()).toBe('9999999999');
    });
  });

  describe('requestOtp', () => {
    it('should fail if mobile number is not 10 digits', async () => {
      await expect(firstValueFrom(service.requestOtp({ countryCode: '+91', mobileNumber: '123' }))).rejects.toThrow(
        'Please enter a valid 10-digit mobile number.'
      );
    });

    it('should succeed for a registered test number', async () => {
      const promise = firstValueFrom(service.requestOtp({ countryCode: '+91', mobileNumber: '8888888888' }));
      const req = httpMock.expectOne(LOGIN_URL);
      expect(req.request.method).toBe('GET');
      req.flush(mockData);
      flushDirectory();
      const res = await promise;
      expect(res.success).toBe(true);
      expect(res.cooldownSeconds).toBe(30);
      expect(res.devHintOtp).toBe('123456');
      expect(service.pendingMobile()).toBe('8888888888');
    });

    it('should send an OTP to a new number (sign-up), but refuse an invalid one with a 422', async () => {
      const fresh = firstValueFrom(service.requestOtp({ countryCode: '+91', mobileNumber: '9876543210' }));
      flushLogin();
      expect((await fresh).success).toBe(true);
      const promise = firstValueFrom(service.requestOtp({ countryCode: '+91', mobileNumber: '5123456789' }));
      flushError(422, 'VALIDATION_FAILED');
      const error = await promise.catch((e) => e);
      expect(error).toBeInstanceOf(ApiError);
      expect(error.status).toBe(422);
      expect(error.fieldErrors.mobileNumber).toContain('valid 10-digit mobile number');
    });
  });

  describe('verifyOtp', () => {
    it('should fail if OTP is less than 6 digits', async () => {
      await expect(firstValueFrom(service.verifyOtp({ countryCode: '+91', mobileNumber: '9999999999', otp: '1234' }))).rejects.toThrow(
        'Please enter the full 6-digit OTP code.'
      );
    });

    it('should fail if OTP is incorrect', async () => {
      const promise = firstValueFrom(service.verifyOtp({ countryCode: '+91', mobileNumber: '9999999999', otp: '999999' }));
      flushLogin();
      flushError(422, 'VALIDATION_FAILED');
      const error = await promise.catch((e) => e);
      expect(error.message).toContain('Invalid OTP. Please enter the test OTP: 123456');
      expect(service.isAuthenticated()).toBe(false);
    });

    it('should create an account without roles for a new number (one account per number)', async () => {
      const res = await login('9876543210');
      expect(res.session?.user.id).toBe('usr_9876543210');
      expect(service.roles()).toEqual([]);
      expect(service.isNewAccount()).toBe(true);
      expect(service.activeRole()).toBeNull();
      await expect(firstValueFrom(service.selectRole('tailor'))).rejects.toMatchObject({ status: 403 });
    });

    it('should start a session with the account roles and no active role', async () => {
      const res = await login('9999999999');
      expect(res.success).toBe(true);
      expect(service.isAuthenticated()).toBe(true);
      expect(service.currentUser()?.name).toBe('Test Tailor User');
      expect(service.roles()).toEqual(['customer', 'tailor']);
      expect(service.activeRole()).toBeNull();
      const saved = JSON.parse(localStorage.getItem('tailor_app_session')!);
      expect(saved.expiresAt).toMatch(/^\d{4}-\d{2}-\d{2}T.*Z$/); // ISO 8601 UTC
      expect(saved.activeRole).toBeNull();
      expect(saved.token).toContain('usr_both');
    });
  });

  describe('selectRole', () => {
    it('should set the active role for a role the account holds', async () => {
      await login('9999999999');
      const role = await firstValueFrom(service.selectRole('tailor'));
      expect(role).toBe('tailor');
      expect(service.activeRole()).toBe('tailor');
      expect(JSON.parse(localStorage.getItem('tailor_app_session')!).activeRole).toBe('tailor');

      await firstValueFrom(service.selectRole('customer'));
      expect(service.activeRole()).toBe('customer');
    });

    it('should refuse a role the account does not hold (403)', async () => {
      await login('8888888888');
      expect(service.hasRole('tailor')).toBe(false);
      const error = await firstValueFrom(service.selectRole('tailor')).catch((e) => e);
      expect(error).toBeInstanceOf(ApiError);
      expect(error.status).toBe(403);
      expect(error.message).toBe('This account is not registered as a tailor.');
      expect(service.activeRole()).toBeNull();
    });

    it('should refuse when signed out (401)', async () => {
      const error = await firstValueFrom(service.selectRole('customer')).catch((e) => e);
      expect(error.status).toBe(401);
    });

    it('should keep roles when the profile is updated', async () => {
      await login('9999999999');
      service.updateCurrentUser({ ...service.currentUser()!, name: 'Renamed', roles: undefined });
      expect(service.currentUser()?.name).toBe('Renamed');
      expect(service.roles()).toEqual(['customer', 'tailor']);
    });
  });

  describe('role resolution (server-side)', () => {
    it('should give an invited staff member only MEASUREMENT_STAFF with their employer', async () => {
      const res = await login('7000000001', [staffRow()]);
      expect(res.success).toBe(true);
      expect(service.roles()).toEqual(['staff']);
      expect(service.currentUser()?.id).toBe('usr_staff_x');
      expect(service.currentUser()?.employment).toEqual({ employerType: 'tailor', employerId: 'tailor_rajesh', employerName: 'Master Rajesh', staffId: 'staff_x' });
    });

    it('should resolve partner staff to the partner company', async () => {
      const partner = { id: 'partner_a', name: 'MeasureRight', adminUserId: 'usr_p', isActive: true };
      await login('7000000001', [staffRow({ employerType: 'partner', employerId: 'partner_a' })], [partner]);
      expect(service.roles()).toEqual(['staff']);
      expect(service.currentUser()?.employment?.employerType).toBe('partner');
      expect(service.currentUser()?.employment?.employerName).toBe('MeasureRight');
    });

    it('should add the staff role to an existing account (one identity, several roles)', async () => {
      await login('8888888888', [staffRow({ phoneNumber: '+918888888888', userId: 'usr_customer' })]);
      expect(service.currentUser()?.id).toBe('usr_customer');
      expect(service.roles()).toEqual(['customer', 'staff']);
    });

    it('should never trust a staff role the account stores without an active invitation', async () => {
      // login.json lists the account with a stale "staff" role: the server ignores it.
      const stale = structuredClone(mockData);
      stale.accounts[1].user.roles = ['customer', 'staff'];
      const promise = firstValueFrom(service.verifyOtp({ countryCode: '+91', mobileNumber: '8888888888', otp: '123456' }));
      httpMock.expectOne(LOGIN_URL).flush(stale);
      flushDirectory();
      await promise;
      expect(service.roles()).toEqual(['customer']);
    });

    it('should refuse login for a deactivated staff-only account (403)', async () => {
      const promise = firstValueFrom(service.requestOtp({ countryCode: '+91', mobileNumber: '7000000001' }));
      flushLogin([staffRow({ isActive: false })]);
      flushError(403, 'FORBIDDEN');
      const error = await promise.catch((e) => e);
      expect(error.status).toBe(403);
      expect(error.message).toContain('deactivated');
    });

    it('should refuse a role the client stored but the server no longer grants (403)', async () => {
      await login('7000000001', [staffRow()]);
      // The staff member is deactivated after login; the stored session still says "staff".
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({ providers: [AuthService, provideHttpClient(), provideHttpClientTesting(), { provide: API_CONFIG, useValue: config }] });
      const fresh = TestBed.inject(AuthService);
      httpMock = TestBed.inject(HttpTestingController);
      const promise = firstValueFrom(fresh.selectRole('staff'));
      flushLogin([staffRow({ isActive: false })]);
      flushError(403, 'FORBIDDEN');
      const error = await promise.catch((e) => e);
      expect(error.status).toBe(403);
      expect(fresh.activeRole()).toBeNull();
    });
  });

  describe('logout and session', () => {
    const session = (expiresAt: unknown, extra: Record<string, unknown> = {}) =>
      localStorage.setItem('tailor_app_session', JSON.stringify({ token: 't', user: mockData.accounts[1].user, expiresAt, ...extra }));

    it('should accept an unexpired ISO session and reject an expired one', () => {
      session(new Date(Date.now() + 60_000).toISOString());
      expect(service.isAuthenticated()).toBe(true);
      session(new Date(Date.now() - 60_000).toISOString());
      expect(service.isAuthenticated()).toBe(false);
    });

    it('should still read sessions saved with expiresAt in epoch milliseconds', () => {
      session(Date.now() + 60_000);
      expect(service.isAuthenticated()).toBe(true);
    });

    it('should treat sessions saved before roles existed as customer sessions', () => {
      const { roles: _roles, ...legacyUser } = mockData.accounts[1].user;
      localStorage.setItem('tailor_app_session', JSON.stringify({ token: 't', user: legacyUser, expiresAt: Date.now() + 60_000 }));
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({ providers: [AuthService, provideHttpClient(), provideHttpClientTesting(), { provide: API_CONFIG, useValue: config }] });
      const fresh = TestBed.inject(AuthService);
      httpMock = TestBed.inject(HttpTestingController);
      expect(fresh.roles()).toEqual(['customer']);
      expect(fresh.activeRole()).toBe('customer');
    });

    it('should clear session, roles and active role on logout', async () => {
      await login('9999999999');
      await firstValueFrom(service.selectRole('tailor'));
      service.logout();
      expect(service.currentUser()).toBeNull();
      expect(service.activeRole()).toBeNull();
      expect(service.roles()).toEqual([]);
      expect(service.isAuthenticated()).toBe(false);
    });
  });
});
