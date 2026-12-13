import { Observable, catchError, combineLatest, map, of, take } from 'rxjs';
import { MockApi } from '../../../core/mock/mock-api.service';
import { AuthSession, EmployerType } from '../../../core/auth/auth.models';
import { mockTailorAccounts } from '../../tailor/data/mock-tailor-accounts';
import { PartnerCompanyDto } from '../models/measurement-workflow.models';
import { PARTNERS_TABLE } from './mock-measurement.store';

/** The employer behind a request (tailor or partner company), resolved by the server from the token. */
export interface MockEmployer {
  type: EmployerType;
  id: string;
  name: string;
  session: AuthSession;
}

/**
 * MOCK BACKEND ONLY — who the signed-in user employs staff as:
 * - `tailor`: acting as tailor and linked to a tailor account (tailor/me.json or a registered one);
 * - `partner`: acting as THIRD_PARTY_COMPANY and admin of an active partner company.
 * Emits an error code (401 / 403) instead when they are not.
 */
export function resolveEmployer(
  mock: MockApi,
  session: AuthSession | null,
  scope: EmployerType,
  tailorNames: Record<string, string> = {}
): Observable<MockEmployer | { error: 401 | 403; message: string }> {
  if (!session) return of({ error: 401 as const, message: 'Your session has expired. Please log in again.' });
  const roles = session.user.roles ?? ['customer'];
  if (scope === 'tailor') {
    if (!roles.includes('tailor') || session.activeRole !== 'tailor') return of({ error: 403 as const, message: 'Switch to the tailor role to manage your staff.' });
    return mockTailorAccounts(mock).pipe(
      map((accounts) => accounts.find((a) => a.userId === session.user.id)),
      map((account) =>
        account
          ? { type: 'tailor' as const, id: account.tailorId, name: tailorNames[account.tailorId] ?? 'Your shop', session }
          : { error: 403 as const, message: 'No tailor account is linked to this user.' }
      )
    );
  }
  if (!roles.includes('partner') || session.activeRole !== 'partner') return of({ error: 403 as const, message: 'This account is not registered as a measurement company.' });
  return combineLatest([mock.table<PartnerCompanyDto>(PARTNERS_TABLE).pipe(catchError(() => of([] as PartnerCompanyDto[])))]).pipe(
    take(1),
    map(([partners]) => {
      const company = partners.find((p) => p.adminUserId === session.user.id && p.isActive);
      return company
        ? { type: 'partner' as const, id: company.id, name: company.name, session }
        : { error: 403 as const, message: 'No active measurement company is linked to this user.' };
    })
  );
}

export function isEmployer(x: MockEmployer | { error: 401 | 403; message: string }): x is MockEmployer {
  return !('error' in x);
}
