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
  UserRole,
} from '../auth.models';
import type { AuthApi } from './auth.api';
import { DirectoryTables, MockUserDirectory, isWithdrawn, resolveAccount } from './mock-user-directory';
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
        if (!resolveAccount(tables, payload.countryCode, payload.mobileNumber)) {
          return this.mock.invalid([{ field: 'mobileNumber', message: notRegistered(config) }]);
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
        const user = resolveAccount(tables, payload.countryCode, payload.mobileNumber);
        if (!user) return this.mock.invalid([{ field: 'mobileNumber', message: notRegistered(config) }]);
        if (payload.otp !== config.testOtp) {
          return this.mock.invalid([{ field: 'otp', message: `Invalid OTP. Please enter the test OTP: ${config.testOtp}` }]);
        }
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

function notRegistered(config: AuthMockData): string {
  return `Only the test mobile numbers ${config.accounts.map((a) => a.mobileNumber).join(', ')} (and staff invited by a tailor or a measurement company) can log in during this mock trial.`;
}

function readSession(): AuthSession | null {
  try {
    return JSON.parse(localStorage.getItem(SESSION_KEY) ?? 'null') as AuthSession | null;
  } catch {
    return null;
  }
}
