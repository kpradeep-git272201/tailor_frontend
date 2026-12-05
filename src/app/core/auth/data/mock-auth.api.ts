import { Injectable, inject } from '@angular/core';
import { Observable, map, throwError } from 'rxjs';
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
  UserRole,
} from '../auth.models';
import type { AuthApi } from './auth.api';

/** Where AuthService keeps the session; the mock server reads it as "the token's user". */
const SESSION_KEY = 'tailor_app_session';

/**
 * AuthApi simulated on the device. Test accounts and the test OTP come from
 * auth/login.json (mock server configuration). Responses and errors use the
 * same envelopes as the backend.
 */
@Injectable({
  providedIn: 'root',
})
export class MockAuthApi implements AuthApi {
  private readonly mock = inject(MockApi);
  private readonly mockData = inject(MockDataService);

  private config(): Observable<AuthMockData> {
    return this.mockData.load<AuthMockData | null>('auth/login.json', null).pipe(
      map((config) => {
        if (!config || !Array.isArray(config.accounts)) throw new ApiError(500, 'SERVER_ERROR', 'Login is unavailable right now. Please try again.');
        return config;
      })
    );
  }

  public requestOtp(payload: OtpRequestPayload): Observable<OtpChallengeDto> {
    return this.mock.sendData(() =>
      this.mock.with(this.config(), (config) => {
        if (!config.accounts.some((a) => a.mobileNumber === payload.mobileNumber && a.user.countryCode === payload.countryCode)) {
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
    return this.mock.sendData(() =>
      this.mock.with(this.config(), (config) => {
        const account = config.accounts.find((a) => a.mobileNumber === payload.mobileNumber && a.user.countryCode === payload.countryCode);
        if (!account) return this.mock.invalid([{ field: 'mobileNumber', message: notRegistered(config) }]);
        if (payload.otp !== config.testOtp) {
          return this.mock.invalid([{ field: 'otp', message: `Invalid OTP. Please enter the test OTP: ${config.testOtp}` }]);
        }
        return this.mock.ok<AuthTokensDto>(
          {
            accessToken: `mock.${account.user.id}.${newUuid()}`,
            refreshToken: `mock-refresh.${newUuid()}`,
            expiresAt: new Date(Date.now() + config.mockSessionDurationSeconds * 1000).toISOString(),
            user: account.user,
          },
          'OTP verified successfully. Welcome to Tailor App!'
        );
      })
    );
  }

  public setActiveRole(role: UserRole): Observable<ActiveRoleDto> {
    const session = readSession();
    if (!session) return throwError(() => new ApiError(401, 'UNAUTHORIZED', 'Your session has expired. Please log in again.'));
    return this.mock.sendData(() => {
      const roles = session.user.roles ?? ['customer'];
      if (!roles.includes(role)) {
        return this.mock.error(
          403,
          role === 'tailor' ? 'This account is not registered as a tailor.' : 'This account cannot shop as a customer.'
        );
      }
      return this.mock.ok<ActiveRoleDto>({ activeRole: role, accessToken: session.token, expiresAt: session.expiresAt });
    });
  }
}

function notRegistered(config: AuthMockData): string {
  return `Only the test mobile numbers ${config.accounts.map((a) => a.mobileNumber).join(', ')} can log in during this mock trial.`;
}

function readSession(): AuthSession | null {
  try {
    return JSON.parse(localStorage.getItem(SESSION_KEY) ?? 'null') as AuthSession | null;
  } catch {
    return null;
  }
}
