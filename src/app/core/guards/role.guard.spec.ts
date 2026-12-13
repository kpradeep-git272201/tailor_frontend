import { describe, it, expect, beforeEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot, UrlTree, provideRouter } from '@angular/router';
import { UserRole } from '../auth/auth.models';
import { AuthService } from '../auth/auth.service';
import { customerAreaGuard, guestOnlyGuard, roleHome, roleSelectGuard, tailorGuard } from './role.guard';

describe('role guards', () => {
  const state = { signedIn: false, role: null as UserRole | null };
  const auth = { isAuthenticated: () => state.signedIn, activeRole: signal<UserRole | null>(null) };

  beforeEach(() => {
    state.signedIn = false;
    auth.activeRole.set(null);
    TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: AuthService, useValue: auth }] });
  });

  const as = (signedIn: boolean, role: UserRole | null) => {
    state.signedIn = signedIn;
    auth.activeRole.set(role);
  };
  const run = (guard: typeof tailorGuard): string | true => {
    const result = TestBed.runInInjectionContext(() => guard({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot));
    return result instanceof UrlTree ? TestBed.inject(Router).serializeUrl(result) : (result as true);
  };

  it('should let only tailors into the tailor area', () => {
    as(false, null);
    expect(run(tailorGuard)).toBe('/login');
    as(true, null);
    expect(run(tailorGuard)).toBe('/select-role');
    as(true, 'customer');
    expect(run(tailorGuard)).toBe('/home');
    as(true, 'tailor');
    expect(run(tailorGuard)).toBe(true);
  });

  it('should let guests and customers into the customer area and send tailors to their dashboard', () => {
    as(false, null);
    expect(run(customerAreaGuard)).toBe(true);
    as(true, 'customer');
    expect(run(customerAreaGuard)).toBe(true);
    as(true, 'tailor');
    expect(run(customerAreaGuard)).toBe('/tailor/dashboard');
    as(true, null);
    expect(run(customerAreaGuard)).toBe('/select-role');
  });

  it('should keep signed-in users off the login page (refresh / restart / back)', () => {
    as(false, null);
    expect(run(guestOnlyGuard)).toBe(true);
    as(true, null);
    expect(run(guestOnlyGuard)).toBe('/select-role');
    as(true, 'customer');
    expect(run(guestOnlyGuard)).toBe('/home');
    as(true, 'tailor');
    expect(run(guestOnlyGuard)).toBe('/tailor/dashboard');
  });

  it('should open Role selection only when signed in', () => {
    as(false, null);
    expect(run(roleSelectGuard)).toBe('/login');
    as(true, null);
    expect(run(roleSelectGuard)).toBe(true);
  });

  it("should give each role's home", () => {
    as(true, 'tailor');
    expect(roleHome(auth as unknown as AuthService)).toBe('/tailor/dashboard');
    as(true, null);
    expect(roleHome(auth as unknown as AuthService)).toBe('/select-role');
  });
});
