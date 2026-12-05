import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { firstValueFrom } from 'rxjs';
import { AuthService } from './auth.service';
import { AuthMockData } from '../models/auth.models';
import { API_CONFIG, ApiConfig } from '../api/api.config';
import { ApiError } from '../api/api.models';

const LOGIN_URL = 'assets/mock-data/auth/login.json';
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

  const config: ApiConfig = { dataSource: 'mock', baseUrl: '/api/v1', mockBaseUrl: 'assets/mock-api', mockLatencyMs: 0, timeoutMs: 20000 };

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

  const flushLogin = () => httpMock.expectOne(LOGIN_URL).flush(mockData);
  const flushError = (status: number, code: string) => httpMock.expectOne(`assets/mock-api/errors/${status}.json`).flush(errorFixture(status, code));

  /** Logs in through the mock API and returns the session result. */
  async function login(mobileNumber: string) {
    const promise = firstValueFrom(service.verifyOtp({ countryCode: '+91', mobileNumber, otp: '123456' }));
    flushLogin();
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
      const res = await promise;
      expect(res.success).toBe(true);
      expect(res.cooldownSeconds).toBe(30);
      expect(res.devHintOtp).toBe('123456');
      expect(service.pendingMobile()).toBe('8888888888');
    });

    it('should fail with a 422 for a number that is not registered', async () => {
      const promise = firstValueFrom(service.requestOtp({ countryCode: '+91', mobileNumber: '9876543210' }));
      flushLogin();
      flushError(422, 'VALIDATION_FAILED');
      const error = await promise.catch((e) => e);
      expect(error).toBeInstanceOf(ApiError);
      expect(error.status).toBe(422);
      expect(error.message).toContain('Only the test mobile numbers 9999999999, 8888888888');
      expect(error.fieldErrors.mobileNumber).toBeTruthy();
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
