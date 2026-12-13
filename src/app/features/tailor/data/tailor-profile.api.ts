import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { API_CONFIG } from '../../../core/api/api.config';
import { ApiClient } from '../../../core/api/api-client.service';
import { API_ENDPOINTS } from '../../../core/api/api-endpoints';
import {
  SaveTailorDraftRequest,
  TailorProfileInput,
  TailorProfileStateDto,
  TailorProfileSubmitResult,
} from '../models/tailor-profile.models';
import { MockTailorProfileApi } from './mock-tailor-profile.api';

/**
 * Tailor registration / profile (/api/v1/tailor-profile/me*). Always the signed-in user's own
 * profile (the server takes the user from the token — there is no profile id in the path), so a
 * user can never read or change another tailor's profile. Errors are ApiError:
 * 401 signed out, 409 wrong status (e.g. a draft save after completion), 422 validation.
 */
@Injectable({
  providedIn: 'root',
  useFactory: () => (inject(API_CONFIG).dataSource === 'http' ? inject(HttpTailorProfileApi) : inject(MockTailorProfileApi)),
})
export abstract class TailorProfileApi {
  /** GET /tailor-profile/me — NOT_STARTED (no profile) / IN_PROGRESS (draft) / COMPLETED. */
  public abstract getMine(): Observable<TailorProfileStateDto>;
  /** PUT /tailor-profile/me/draft — saves an unfinished registration (filled fields must be valid). */
  public abstract saveDraft(request: SaveTailorDraftRequest): Observable<TailorProfileStateDto>;
  /** POST /tailor-profile/me/submit — completes the profile and grants the TAILOR role. */
  public abstract submit(input: TailorProfileInput): Observable<TailorProfileSubmitResult>;
  /** PUT /tailor-profile/me — edits a completed profile (the same record). */
  public abstract update(input: TailorProfileInput): Observable<TailorProfileStateDto>;
}

/** TailorProfileApi over HTTP. */
@Injectable({
  providedIn: 'root',
})
export class HttpTailorProfileApi implements TailorProfileApi {
  private readonly api = inject(ApiClient);
  private readonly e = API_ENDPOINTS.tailorProfile;

  public getMine(): Observable<TailorProfileStateDto> {
    return this.api.get<TailorProfileStateDto>(this.e.me);
  }

  public saveDraft(request: SaveTailorDraftRequest): Observable<TailorProfileStateDto> {
    return this.api.put<TailorProfileStateDto>(this.e.draft, request);
  }

  public submit(input: TailorProfileInput): Observable<TailorProfileSubmitResult> {
    return this.api.post<TailorProfileSubmitResult>(this.e.submit, input);
  }

  public update(input: TailorProfileInput): Observable<TailorProfileStateDto> {
    return this.api.put<TailorProfileStateDto>(this.e.me, input);
  }
}
