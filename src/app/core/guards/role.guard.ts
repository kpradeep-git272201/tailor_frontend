import { inject } from '@angular/core';
import { CanActivateFn, Router, UrlTree } from '@angular/router';
import { UserRole } from '../auth/auth.models';
import { AuthService } from '../auth/auth.service';

/** Start page of each role. */
export const ROLE_HOME: Record<UserRole, string> = {
  customer: '/home',
  tailor: '/tailor/dashboard',
  staff: '/staff/dashboard',
  partner: '/partner/dashboard',
};

export const ROLE_SELECT_URL = '/select-role';

/** Where a signed-in user belongs: their role's home, or Role selection when no role is chosen. */
export function roleHome(auth: AuthService): string {
  const role = auth.activeRole();
  return role ? ROLE_HOME[role] : ROLE_SELECT_URL;
}

/**
 * Tailor area (/tailor/*): only signed-in users acting as tailor.
 * Guests → /login; no role chosen → Role selection; customers → their home.
 */
export const tailorGuard: CanActivateFn = (): boolean | UrlTree => requireRole('tailor');

/** Measurement staff area (/staff/*): only signed-in users acting as staff. */
export const staffGuard: CanActivateFn = (): boolean | UrlTree => requireRole('staff');

/** Measurement company area (/partner/*): only signed-in users acting as THIRD_PARTY_COMPANY. */
export const partnerGuard: CanActivateFn = (): boolean | UrlTree => requireRole('partner');

/**
 * Customer area (shop, bag, orders, account): guests and customers.
 * A session acting as tailor is sent to the tailor dashboard; one without a
 * chosen role, to Role selection.
 */
export const customerAreaGuard: CanActivateFn = (): boolean | UrlTree => {
  const auth = inject(AuthService);
  if (!auth.isAuthenticated()) return true; // guests can browse and shop
  const role = auth.activeRole();
  return role === 'customer' ? true : inject(Router).createUrlTree([roleHome(auth)]);
};

/**
 * Login / OTP: a signed-in user (refresh, app restart, back navigation) goes to where they belong —
 * their active role's home, or Role selection — instead of the login form.
 */
export const guestOnlyGuard: CanActivateFn = (): boolean | UrlTree => {
  const auth = inject(AuthService);
  return auth.isAuthenticated() ? inject(Router).createUrlTree([roleHome(auth)]) : true;
};

/** Role selection: signed-in users only. */
export const roleSelectGuard: CanActivateFn = (): boolean | UrlTree => {
  const auth = inject(AuthService);
  return auth.isAuthenticated() ? true : inject(Router).createUrlTree(['/login']);
};

function requireRole(role: UserRole): boolean | UrlTree {
  const auth = inject(AuthService);
  const router = inject(Router);
  if (!auth.isAuthenticated()) return router.createUrlTree(['/login']);
  if (auth.activeRole() === role) return true;
  return router.createUrlTree([roleHome(auth)]);
}
