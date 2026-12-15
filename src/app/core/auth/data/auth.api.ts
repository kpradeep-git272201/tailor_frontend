import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { API_CONFIG } from '../../api/api.config';
import { ActiveRoleDto, AuthTokensDto, OtpChallengeDto, OtpRequestPayload, OtpVerifyPayload, UserProfile, UserRole } from '../auth.models';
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
  /**
   * POST /auth/roles — role registration chosen on Role selection; returns the user as the server resolves it.
   * CUSTOMER and TAILOR are self-service. MEASUREMENT_STAFF is only verified: the server grants it when an
   * employer's active staff record exists for the mobile number (with that employer), else 403.
   */
  public abstract registerRole(role: UserRole): Observable<UserProfile>;
  /** PUT /auth/session/role — 403 when the account does not hold the role. */
  public abstract setActiveRole(role: UserRole): Observable<ActiveRoleDto>;
}
