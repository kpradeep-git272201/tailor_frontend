import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { Observable, catchError, map, throwError, timeout, TimeoutError } from 'rxjs';
import { API_CONFIG } from './api.config';
import { ApiError, ApiSuccessResponse, Page, isApiError, isApiSuccess } from './api.models';

export type QueryParams = Record<string, string | number | boolean | readonly (string | number)[] | null | undefined>;

/**
 * ApiClient — the one place that talks HTTP to the backend.
 *
 * - Builds URLs from `ApiConfig.baseUrl` and API_ENDPOINTS.
 * - Unwraps the `{ success, data, pagination }` envelope.
 * - Turns every failure (error envelope, HTTP error, timeout, offline) into ApiError.
 * The Authorization header is added by `apiAuthInterceptor`.
 */
@Injectable({
  providedIn: 'root',
})
export class ApiClient {
  private readonly http = inject(HttpClient);
  private readonly config = inject(API_CONFIG);

  public get<T>(path: string, query?: QueryParams): Observable<T> {
    return this.unwrap<T>(this.http.get<unknown>(this.url(path), { params: toParams(query) })).pipe(map((r) => r.data));
  }

  public getPage<T>(path: string, query?: QueryParams): Observable<Page<T>> {
    return this.unwrap<T[]>(this.http.get<unknown>(this.url(path), { params: toParams(query) })).pipe(
      map((r) => ({
        items: r.data,
        pagination: r.pagination ?? { page: 1, pageSize: r.data.length, totalItems: r.data.length, totalPages: 1, hasNext: false },
      }))
    );
  }

  public post<T>(path: string, body: unknown = {}): Observable<T> {
    return this.unwrap<T>(this.http.post<unknown>(this.url(path), body)).pipe(map((r) => r.data));
  }

  public put<T>(path: string, body: unknown): Observable<T> {
    return this.unwrap<T>(this.http.put<unknown>(this.url(path), body)).pipe(map((r) => r.data));
  }

  public patch<T>(path: string, body: unknown): Observable<T> {
    return this.unwrap<T>(this.http.patch<unknown>(this.url(path), body)).pipe(map((r) => r.data));
  }

  public delete<T = null>(path: string): Observable<T> {
    return this.unwrap<T>(this.http.delete<unknown>(this.url(path))).pipe(map((r) => r.data));
  }

  private url(path: string): string {
    return this.config.baseUrl.replace(/\/+$/, '') + path;
  }

  private unwrap<T>(request: Observable<unknown>): Observable<ApiSuccessResponse<T>> {
    return request.pipe(
      timeout(this.config.timeoutMs),
      map((body) => {
        if (isApiSuccess<T>(body)) return body;
        if (isApiError(body)) throw ApiError.from(body);
        throw new ApiError(502, 'SERVER_ERROR', 'The server sent an unexpected response.');
      }),
      catchError((err: unknown) => throwError(() => toApiError(err)))
    );
  }
}

/** Any failure → ApiError (centralised error handling). */
export function toApiError(err: unknown): ApiError {
  if (err instanceof ApiError) return err;
  if (err instanceof TimeoutError) return new ApiError(408, 'NETWORK_ERROR', 'The server is taking too long to respond. Please try again.');
  if (err instanceof HttpErrorResponse) {
    if (isApiError(err.error)) return ApiError.from(err.error);
    if (err.status === 0) return new ApiError(0, 'NETWORK_ERROR', 'You appear to be offline. Check your connection and try again.');
    const code = err.status === 401 ? 'UNAUTHORIZED' : err.status === 403 ? 'FORBIDDEN' : err.status === 404 ? 'NOT_FOUND' : 'SERVER_ERROR';
    return new ApiError(err.status, code, err.status === 401 ? 'Your session has expired. Please log in again.' : 'Something went wrong. Please try again.');
  }
  return new ApiError(500, 'SERVER_ERROR', err instanceof Error && err.message ? err.message : 'Something went wrong. Please try again.');
}

function toParams(query?: QueryParams): HttpParams {
  let params = new HttpParams();
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value === null || value === undefined || value === '') continue;
    params = params.set(key, Array.isArray(value) ? value.join(',') : String(value));
  }
  return params;
}

/** Checks a response body (HTTP or mock) and returns the success envelope; throws ApiError otherwise. */
export function readEnvelope<T>(body: unknown): ApiSuccessResponse<T> {
  if (isApiSuccess<T>(body)) return body;
  if (isApiError(body)) throw ApiError.from(body);
  throw new ApiError(502, 'SERVER_ERROR', 'The server sent an unexpected response.');
}
