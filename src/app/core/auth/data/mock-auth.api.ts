import { Injectable, inject } from '@angular/core';
import { Observable, map, switchMap, throwError } from 'rxjs';
import { MockApi } from '../../mock/mock-api.service';
import { ApiError } from '../../api/api.models';
import { MockDataService } from '../../mock/mock-data.service';
import { newUuid } from '../../../shared/utils/id.utils';
import {
  ActiveRoleDto,
  AuthMockData,
  AuthSession,
  AuthTokensDto,
  OtpChallengeDto,
  OtpRequestPayload,
  OtpVerifyPayload,
  ROLE_MISSING_MESSAGE,
  STAFF_NOT_INVITED_MESSAGE,
  UserProfile,
  UserRole,
} from '../auth.models';
import type { AuthApi } from './auth.api';
import { DirectoryTables, MockUserDirectory, USERS_TABLE_PATH, grantRole, isWithdrawn, resolveAccount, userIdForMobile } from './mock-user-directory';
import { API_CONFIG } from '../../api/api.config';

/** Where AuthService keeps the session; the mock server reads it as "the token's user". */
const SESSION_KEY = 'tailor_app_session';
const TEST_LOGIN_DISABLED = 'Sign-in is not available in this build. Test accounts work only in development.';

/**
 * AuthApi simulated on the device. Test accounts and the test OTP come from
 * auth/login.json (mock server configuration). Responses and errors use the
 * same envelopes as the backend.
 *
 * Role resolution is done here, like the server: the roles in the returned profile come
 * from MockUserDirectory (staff invitations, partner companies), and PUT /auth/session/role
 * checks them again — never the roles the client has stored.
 */
@Injectable({
  providedIn: 'root',
})
export class MockAuthApi implements AuthApi {
  private readonly mock = inject(MockApi);
  private readonly mockData = inject(MockDataService);
  private readonly directory = inject(MockUserDirectory);
  /** The development-only test login switch (environment.api.testLogin). */
  private readonly testLogin = inject(API_CONFIG).testLogin === true;

  private config(): Observable<AuthMockData> {
    return this.mockData.load<AuthMockData | null>('auth/login.json', null).pipe(
      map((config) => {
        if (!config || !Array.isArray(config.accounts)) throw new ApiError(500, 'SERVER_ERROR', 'Login is unavailable right now. Please try again.');
        return config;
      })
    );
  }

  /** The config with the directory tables (accounts + staff invitations + partner companies). */
  private directoryTables(): Observable<{ config: AuthMockData; tables: DirectoryTables }> {
    return this.config().pipe(switchMap((config) => this.directory.tables(config.accounts).pipe(map((tables) => ({ config, tables })))));
  }

  public requestOtp(payload: OtpRequestPayload): Observable<OtpChallengeDto> {
    if (!this.testLogin) return this.mock.sendData(() => this.mock.error(403, TEST_LOGIN_DISABLED));
    return this.mock.sendData(() =>
      this.mock.with(this.directoryTables(), ({ config, tables }) => {
        if (isWithdrawn(tables, payload.countryCode, payload.mobileNumber)) {
          return this.mock.error(403, 'Your staff account is deactivated. Please contact your employer.');
        }
        // A number without an account may sign up (the account is created when the OTP is verified).
        if (!resolveAccount(tables, payload.countryCode, payload.mobileNumber) && !MOBILE.test(payload.mobileNumber)) {
          return this.mock.invalid([{ field: 'mobileNumber', message: 'Enter a valid 10-digit mobile number starting with 6–9.' }]);
        }
        return this.mock.ok<OtpChallengeDto>(
          { cooldownSeconds: config.otpResendCooldownSeconds, expiresInSeconds: config.otpExpiresInSeconds, devHintOtp: config.testOtp },
          `OTP sent successfully to ${payload.countryCode} ${payload.mobileNumber}`
        );
      })
    );
  }

  public verifyOtp(payload: OtpVerifyPayload): Observable<AuthTokensDto> {
    if (!this.testLogin) return this.mock.sendData(() => this.mock.error(403, TEST_LOGIN_DISABLED));
    return this.mock.sendData(() =>
      this.mock.with(this.directoryTables(), ({ config, tables }) => {
        if (payload.otp !== config.testOtp) {
          return this.mock.invalid([{ field: 'otp', message: `Invalid OTP. Please enter the test OTP: ${config.testOtp}` }]);
        }
        if (isWithdrawn(tables, payload.countryCode, payload.mobileNumber)) {
          return this.mock.error(403, 'Your staff account is deactivated. Please contact your employer.');
        }
        // One account per mobile number: an existing one, else a new account without roles (sign-up).
        const user = resolveAccount(tables, payload.countryCode, payload.mobileNumber) ?? this.signUp(tables, payload.countryCode, payload.mobileNumber);
        if (!user) return this.mock.invalid([{ field: 'mobileNumber', message: 'Enter a valid 10-digit mobile number starting with 6–9.' }]);
        return this.mock.ok<AuthTokensDto>(
          {
            accessToken: `mock.${user.id}.${newUuid()}`,
            refreshToken: `mock-refresh.${newUuid()}`,
            expiresAt: new Date(Date.now() + config.mockSessionDurationSeconds * 1000).toISOString(),
            user,
          },
          'OTP verified successfully. Welcome to Tailor App!'
        );
      })
    );
  }

  /**
   * POST /auth/roles — registers a self-service role on the signed-in account: CUSTOMER or TAILOR
   * (the user chose it on Role selection). TAILOR starts the tailor onboarding only: the profile
   * stays incomplete and the tailor portal stays closed (no tailor account) until the tailor
   * profile is submitted. Staff and measurement company roles only come from an employer / the platform:
   * STAFF is verified here (Continue as Staff) — the account as it resolves now, when an employer's
   * active staff record exists for this number, else 403. Nothing is stored for it.
   */
  public registerRole(role: UserRole): Observable<UserProfile> {
    const session = readSession();
    if (!session) return throwError(() => new ApiError(401, 'UNAUTHORIZED', 'Your session has expired. Please log in again.'));
    return this.mock.sendData(() =>
      this.mock.with(this.directoryTables(), ({ tables }) => {
        const current = resolveAccount(tables, session.user.countryCode, session.user.mobileNumber);
        if (role === 'staff') {
          if (!current?.roles?.includes('staff')) return this.mock.error(403, STAFF_NOT_INVITED_MESSAGE);
          return this.mock.ok<UserProfile>(current, `Staff invitation verified: ${current.employment?.employerName ?? 'your employer'}.`);
        }
        if (role !== 'customer' && role !== 'tailor') return this.mock.error(403, ROLE_MISSING_MESSAGE[role]);
        if (!current) return this.mock.error(401);
        if (current.roles?.includes(role)) return this.mock.ok(current);
        const granted = grantRole(tables, session.user.countryCode, session.user.mobileNumber, role)!;
        this.mock.upsert<UserProfile>(USERS_TABLE_PATH, granted.record);
        return this.mock.ok<UserProfile>(granted.user, role === 'tailor' ? 'Registered as tailor. Complete your profile to start receiving orders.' : 'You are registered as a customer.');
      })
    );
  }

  /** Creates the account of a new number (no roles yet; the user registers one next). */
  private signUp(tables: DirectoryTables, countryCode: string, mobileNumber: string): UserProfile | null {
    if (!MOBILE.test(mobileNumber)) return null;
    const id = userIdForMobile(tables, countryCode, mobileNumber).replace(/^usr_staff_/, 'usr_');
    const user: UserProfile = { id, mobileNumber, countryCode, name: '', email: '', photoUrl: null, roles: [], isProfileComplete: false, createdAt: new Date().toISOString(), selfRegistered: true };
    return this.mock.upsert<UserProfile>(USERS_TABLE_PATH, user);
  }

  public setActiveRole(role: UserRole): Observable<ActiveRoleDto> {
    const session = readSession();
    if (!session) return throwError(() => new ApiError(401, 'UNAUTHORIZED', 'Your session has expired. Please log in again.'));
    return this.mock.sendData(() =>
      this.mock.with(this.directoryTables(), ({ tables }) => {
        // The server's current roles of the account, not the ones stored in the client.
        const roles = resolveAccount(tables, session.user.countryCode, session.user.mobileNumber)?.roles ?? [];
        if (!roles.includes(role)) {
          return this.mock.error(403, ROLE_MISSING_MESSAGE[role]);
        }
        return this.mock.ok<ActiveRoleDto>({ activeRole: role, accessToken: session.token, expiresAt: session.expiresAt });
      })
    );
  }
}

/** A valid Indian mobile number (10 digits, starting with 6–9). */
const MOBILE = /^[6-9]\d{9}$/;

function readSession(): AuthSession | null {
  try {
    return JSON.parse(localStorage.getItem(SESSION_KEY) ?? 'null') as AuthSession | null;
  } catch {
    return null;
  }
}
