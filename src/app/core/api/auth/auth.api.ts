import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { API_CONFIG } from '../api.config';
import { ActiveRoleDto, AuthTokensDto, OtpChallengeDto, OtpRequestPayload, OtpVerifyPayload, UserRole } from '../../models/auth.models';
import { HttpAuthApi } from './http-auth.api';
import { MockAuthApi } from './mock-auth.api';

/**
 * Auth data source. AuthService talks only to this; the implementation is
 * chosen by `environment.api.dataSource` (MockAuthApi or HttpAuthApi).
 * Errors are ApiError.
 */
@Injectable({
  providedIn: 'root',
  useFactory: () => (inject(API_CONFIG).dataSource === 'http' ? inject(HttpAuthApi) : inject(MockAuthApi)),
})
export abstract class AuthApi {
  /** POST /auth/otp */
  public abstract requestOtp(payload: OtpRequestPayload): Observable<OtpChallengeDto>;
  /** POST /auth/otp/verify */
  public abstract verifyOtp(payload: OtpVerifyPayload): Observable<AuthTokensDto>;
  /** PUT /auth/session/role — 403 when the account does not hold the role. */
  public abstract setActiveRole(role: UserRole): Observable<ActiveRoleDto>;
}
