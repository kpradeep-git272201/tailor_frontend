import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, catchError, combineLatest, defer, delay, map, of, shareReplay, switchMap, take, throwError } from 'rxjs';
import { API_CONFIG } from '../api/api.config';
import { readEnvelope, toApiError } from '../api/api-client.service';
import { ApiError, ApiErrorResponse, ApiFieldError, ApiMeta, ApiResponse, ApiSuccessResponse, Page, PageQuery } from '../api/api.models';
import { newUuid } from '../../shared/utils/id.utils';
import { MockDb } from './mock-db.service';

/**
 * Optional failure scenarios for trying the error states without a backend:
 * set localStorage `tailor_app_mock_api_scenario` to one of these and reload.
 */
export type MockScenario = 'normal' | 'empty' | 'server_error' | 'offline' | 'slow';
export const MOCK_SCENARIO_KEY = 'tailor_app_mock_api_scenario';

export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;

/**
 * MockApi — building blocks of the mock data sources.
 *
 * - `fixture()` reads a response fixture from src/assets/mock-api (a success
 *   envelope, exactly what the server returns) and unwraps it.
 * - `table()` is a fixture list with the MockDb writes laid over it.
 * - `ok()` / `page()` / `error()` build response envelopes; error envelopes start
 *   from the fixtures in mock-api/errors.
 * - `send()` adds latency and the scenario, then reads the envelope with the same
 *   `readEnvelope()` the HTTP client uses, so both data sources fail the same way.
 */
@Injectable({
  providedIn: 'root',
})
export class MockApi {
  private readonly http = inject(HttpClient);
  private readonly config = inject(API_CONFIG);
  private readonly db = inject(MockDb);
  private readonly cache = new Map<string, Observable<unknown>>();

  public scenario(): MockScenario {
    try {
      const value = localStorage.getItem(MOCK_SCENARIO_KEY);
      return value === 'empty' || value === 'server_error' || value === 'offline' || value === 'slow' ? value : 'normal';
    } catch {
      return 'normal';
    }
  }

  /** The raw JSON of a fixture file (cached). */
  public raw<T>(path: string): Observable<T> {
    let request = this.cache.get(path) as Observable<T> | undefined;
    if (!request) {
      request = this.http.get<T>(`${this.config.mockBaseUrl}/${path}`).pipe(
        catchError((err) => {
          this.cache.delete(path);
          return throwError(() => toApiError(err));
        }),
        shareReplay({ bufferSize: 1, refCount: false })
      );
      this.cache.set(path, request);
    }
    return request;
  }

  /** The `data` of a success-envelope fixture. */
  public fixture<T>(path: string): Observable<T> {
    return this.raw<unknown>(path).pipe(map((body) => readEnvelope<T>(body).data));
  }

  /** A list fixture as a server table: the seed records with this device's mock writes. */
  public table<T extends { id: string }>(path: string): Observable<T[]> {
    return combineLatest([this.fixture<T[]>(path), this.db.changes$]).pipe(map(([seed]) => this.db.apply(tableKey(path), seed)));
  }

  /** Writes a record to a fixture table. */
  public upsert<T extends { id: string }>(path: string, record: T): T {
    return this.db.upsert(tableKey(path), record);
  }

  public findWritten<T extends { id: string }>(path: string, id: string): T | undefined {
    return this.db.get<T>(tableKey(path), id);
  }

  public ok<T>(data: T, message: string | null = null, status = 200): ApiSuccessResponse<T> {
    return { success: true, status, message, data, meta: meta() };
  }

  /** One page of `items` (1-based `page`; `pageSize` 1–100, default 20). */
  public page<T>(items: readonly T[], query: PageQuery = {}): ApiSuccessResponse<T[]> {
    const all = this.scenario() === 'empty' ? [] : items;
    const pageSize = Math.min(MAX_PAGE_SIZE, Math.max(1, Math.floor(query.pageSize ?? DEFAULT_PAGE_SIZE)));
    const totalPages = Math.max(1, Math.ceil(all.length / pageSize));
    const page = Math.min(totalPages, Math.max(1, Math.floor(query.page ?? 1)));
    const data = all.slice((page - 1) * pageSize, page * pageSize);
    return {
      ...this.ok(data),
      pagination: { page, pageSize, totalItems: all.length, totalPages, hasNext: page < totalPages },
    };
  }

  /** An error envelope (from the mock-api/errors fixture of that status). */
  public error(status: 400 | 401 | 403 | 404 | 409 | 422 | 500, message?: string, details?: ApiFieldError[]): Observable<ApiErrorResponse> {
    return this.raw<ApiErrorResponse>(`errors/${status}.json`).pipe(
      map((template) => ({
        ...template,
        message: message ?? template.message,
        error: { ...template.error, ...(details ? { details } : {}) },
        meta: meta(),
      }))
    );
  }

  /** 422 with one message per invalid field. */
  public invalid(details: ApiFieldError[]): Observable<ApiErrorResponse> {
    return this.error(422, details[0]?.message ?? 'Some details are not valid.', details);
  }

  /** Runs a mock request: scenario, latency, then the envelope check. */
  public send<T>(handler: () => Observable<ApiResponse<T>> | ApiResponse<T>): Observable<ApiSuccessResponse<T>> {
    const scenario = this.scenario();
    const latency = this.config.mockLatencyMs * (scenario === 'slow' ? 8 : 1);
    const response$: Observable<ApiResponse<T>> =
      scenario === 'server_error'
        ? this.error(500)
        : scenario === 'offline'
          ? throwError(() => new ApiError(0, 'NETWORK_ERROR', 'You appear to be offline. Check your connection and try again.'))
          : defer(() => {
              const result = handler();
              return result instanceof Observable ? result : of(result);
            });
    return response$.pipe(
      latency > 0 ? delay(latency) : (source) => source,
      map((body) => readEnvelope<T>(body)),
      catchError((err) => throwError(() => toApiError(err)))
    );
  }

  /** `send()` for a list endpoint, as a Page. */
  public sendPage<T>(handler: () => Observable<ApiResponse<T[]>> | ApiResponse<T[]>): Observable<Page<T>> {
    return this.send(handler).pipe(map((r) => ({ items: r.data, pagination: r.pagination! })));
  }

  /** `send()` returning just the data. */
  public sendData<T>(handler: () => Observable<ApiResponse<T>> | ApiResponse<T>): Observable<T> {
    return this.send(handler).pipe(map((r) => r.data));
  }

  /** Chains a handler on the current value of a fixture/table (one read, like an HTTP request). */
  public with<A, T>(source: Observable<A>, fn: (value: A) => Observable<ApiResponse<T>> | ApiResponse<T>): Observable<ApiResponse<T>> {
    return source.pipe(
      take(1),
      switchMap((value) => {
        const result = fn(value);
        return result instanceof Observable ? result : of(result);
      })
    );
  }
}

const tableKey = (path: string) => `api/${path}`;

function meta(): ApiMeta {
  return { requestId: `req_${newUuid().replace(/-/g, '').slice(0, 16)}`, timestamp: new Date().toISOString() };
}
