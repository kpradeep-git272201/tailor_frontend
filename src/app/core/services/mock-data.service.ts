import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, catchError, of, shareReplay } from 'rxjs';

/** Base folder of the mock JSON files (served from `src/assets`). */
export const MOCK_DATA_BASE_URL = 'assets/mock-data';

/**
 * MockDataService
 *
 * The single place that reads mock JSON files. Each file is requested once and
 * cached; if it cannot be loaded, the error is logged and `emptyValue` is
 * returned so pages render their empty state instead of crashing.
 *
 * Feature services (ArticleService, FabricService, HomeService) call `load()`
 * with a path. When the backend is ready, those services swap `load()` for
 * `HttpClient` calls to the API — components do not change.
 */
@Injectable({
  providedIn: 'root',
})
export class MockDataService {
  private readonly http = inject(HttpClient);
  private readonly cache = new Map<string, Observable<unknown>>();

  /**
   * @param path File path relative to `assets/mock-data`, e.g. `articles/articles.json`.
   * @param emptyValue Value emitted if the file cannot be loaded.
   */
  public load<T>(path: string, emptyValue: T): Observable<T> {
    let request = this.cache.get(path) as Observable<T> | undefined;
    if (!request) {
      request = this.http.get<T>(`${MOCK_DATA_BASE_URL}/${path}`).pipe(
        catchError((err) => {
          console.error(`Failed to load mock data "${path}":`, err);
          this.cache.delete(path); // allow a retry on the next call
          return of(emptyValue);
        }),
        shareReplay(1)
      );
      this.cache.set(path, request);
    }
    return request;
  }

  /** Drops the cached copy so the next `load()` re-reads the file. */
  public invalidate(path: string): void {
    this.cache.delete(path);
  }
}
