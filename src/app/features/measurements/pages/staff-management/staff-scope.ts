import { ActivatedRouteSnapshot } from '@angular/router';
import { EmployerType } from '../../../../core/auth/auth.models';

/**
 * The Staff Management screens serve a tailor (/tailor/staff…) and a partner company
 * (/partner/staff…); the route's `data.scope` says which. The server decides the actual
 * employer from the session.
 */
export function staffScope(route: ActivatedRouteSnapshot): EmployerType {
  return route.data['scope'] === 'partner' ? 'partner' : 'tailor';
}

export function staffBaseUrl(scope: EmployerType): string {
  return `/${scope}/staff`;
}

/** Where Back goes from the staff list. */
export function staffHomeUrl(scope: EmployerType): string {
  return scope === 'partner' ? '/partner/dashboard' : '/tailor/menu';
}
