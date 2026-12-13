import { inject } from '@angular/core';
import { CanActivateFn, Router, UrlTree } from '@angular/router';
import { Observable, catchError, map, of } from 'rxjs';
import { AuthService } from '../../../core/auth/auth.service';
import { ROLE_SELECT_URL } from '../../../core/guards/role.guard';
import { TailorProfileService } from '../services/tailor-profile.service';

export const TAILOR_REGISTER_URL = '/tailor/register';

/**
 * Tailor app pages (after tailorGuard): a tailor whose profile is not complete is sent to the
 * profile setup instead of the dashboard. When the profile cannot be loaded the page opens
 * (it shows its own error) rather than locking the tailor out.
 */
export const tailorProfileCompleteGuard: CanActivateFn = (): Observable<boolean | UrlTree> => {
  const router = inject(Router);
  return inject(TailorProfileService)
    .getMine()
    .pipe(
      map((s) => (s.status === 'COMPLETED' ? true : router.createUrlTree([TAILOR_REGISTER_URL]))),
      catchError(() => of(true))
    );
};

/**
 * Tailor registration (/tailor/register): any signed-in user (the TAILOR role is granted when the
 * profile is completed). Guests → /login; a completed profile → the tailor dashboard (or Role
 * selection when not acting as tailor).
 */
export const tailorRegisterGuard: CanActivateFn = (): Observable<boolean | UrlTree> | UrlTree => {
  const auth = inject(AuthService);
  const router = inject(Router);
  if (!auth.isAuthenticated()) return router.createUrlTree(['/login']);
  return inject(TailorProfileService)
    .getMine()
    .pipe(
      map((s) =>
        s.status !== 'COMPLETED' ? true : router.createUrlTree([auth.activeRole() === 'tailor' ? '/tailor/dashboard' : ROLE_SELECT_URL])
      ),
      catchError(() => of(true))
    );
};
