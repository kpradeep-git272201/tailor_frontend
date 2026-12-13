import { Observable, catchError, combineLatest, map, of, take } from 'rxjs';
import { MockApi } from '../../../core/mock/mock-api.service';
import { TailorAccountDto } from '../models/tailor-portal.models';

/** Tailor accounts created by registration (the seed tailor's account is tailor/me.json). */
export const TAILOR_ACCOUNTS_TABLE = 'tailor/accounts.json';

/** MOCK BACKEND ONLY — every tailor account: the seed tailor's (tailor/me.json) and the registered ones. */
export function mockTailorAccounts(mock: MockApi): Observable<TailorAccountDto[]> {
  return combineLatest([
    mock.fixture<TailorAccountDto>('tailor/me.json').pipe(catchError(() => of(null))),
    mock.table<TailorAccountDto>(TAILOR_ACCOUNTS_TABLE).pipe(catchError(() => of([] as TailorAccountDto[]))),
  ]).pipe(
    take(1),
    map(([seed, registered]) => [...(seed ? [seed] : []), ...registered.filter((a) => a.userId !== seed?.userId)])
  );
}
