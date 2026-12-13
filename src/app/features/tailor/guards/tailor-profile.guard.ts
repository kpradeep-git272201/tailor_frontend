import { inject } from '@angular/core';
import { CanActivateFn, Router, UrlTree } from '@angular/router';
import { Observable, catchError, map, of } from 'rxjs';
import { AuthService } from '../../../core/auth/auth.service';
import { roleHome } from '../../../core/guards/role.guard';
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
 * Tailor profile setup (/tailor/register): only after the user chose "Continue as Tailor" (holds
 * the TAILOR role and acts as tailor). Guests → /login; anyone else → their home / Role selection
 * (never straight into the setup); a completed profile → the tailor dashboard.
 */
export const tailorRegisterGuard: CanActivateFn = (): Observable<boolean | UrlTree> | UrlTree => {
  const auth = inject(AuthService);
  const router = inject(Router);
  if (!auth.isAuthenticated()) return router.createUrlTree(['/login']);
  if (auth.activeRole() !== 'tailor') return router.createUrlTree([roleHome(auth)]);
  return inject(TailorProfileService)
    .getMine()
    .pipe(
      map((s) => (s.status !== 'COMPLETED' ? true : router.createUrlTree(['/tailor/dashboard']))),
      catchError(() => of(true))
    );
};
