import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiClient } from '../../api/api-client.service';
import { API_ENDPOINTS } from '../../api/api-endpoints';
import { ActiveRoleDto, AuthTokensDto, OtpChallengeDto, OtpRequestPayload, OtpVerifyPayload, UserProfile, UserRole } from '../auth.models';
import type { AuthApi } from './auth.api';

/** AuthApi over HTTP (the backend). */
@Injectable({
  providedIn: 'root',
})
export class HttpAuthApi implements AuthApi {
  private readonly api = inject(ApiClient);

  public requestOtp(payload: OtpRequestPayload): Observable<OtpChallengeDto> {
    return this.api.post<OtpChallengeDto>(API_ENDPOINTS.auth.requestOtp, payload);
  }

  public verifyOtp(payload: OtpVerifyPayload): Observable<AuthTokensDto> {
    return this.api.post<AuthTokensDto>(API_ENDPOINTS.auth.verifyOtp, payload);
  }

  public registerRole(role: UserRole): Observable<UserProfile> {
    return this.api.post<UserProfile>(API_ENDPOINTS.auth.roles, { role });
  }

  public setActiveRole(role: UserRole): Observable<ActiveRoleDto> {
    return this.api.put<ActiveRoleDto>(API_ENDPOINTS.auth.activeRole, { role });
  }
}
