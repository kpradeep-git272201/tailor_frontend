import { Observable, catchError, map, of, startWith, switchMap } from 'rxjs';
import { ApiErrorCode, ApiError, errorMessage } from '../../core/api/api.models';

/** What a page shows for data it loads: a spinner, the data, or an error with Retry. */
export type LoadState<T> =
  | { status: 'loading' }
  | { status: 'ready'; data: T }
  | { status: 'error'; message: string; code: ApiErrorCode | null };

export const LOADING: LoadState<never> = { status: 'loading' };

/**
 * Loads `factory()` every time `trigger$` emits. The first load shows 'loading';
 * reloads keep showing the current data until the new data arrives.
 */
export function loadOnEach<T>(trigger$: Observable<unknown>, factory: () => Observable<T>): Observable<LoadState<T>> {
  return trigger$.pipe(
    switchMap(() =>
      factory().pipe(
        map((data): LoadState<T> => ({ status: 'ready', data })),
        catchError((err: unknown) =>
          of<LoadState<T>>({ status: 'error', message: errorMessage(err), code: err instanceof ApiError ? err.code : null })
        )
      )
    ),
    startWith<LoadState<T>>(LOADING)
  );
}

export function dataOf<T>(state: LoadState<T> | undefined): T | null {
  return state?.status === 'ready' ? state.data : null;
}
