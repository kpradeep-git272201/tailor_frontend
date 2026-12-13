import { describe, it, expect } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { Router, UrlTree, provideRouter } from '@angular/router';
import { Observable, firstValueFrom, isObservable, of, throwError } from 'rxjs';
import { signal } from '@angular/core';
import { AuthService } from '../../../core/auth/auth.service';
import { UserRole } from '../../../core/auth/auth.models';
import { TailorProfileStatus } from '../models/tailor-profile.models';
import { TailorProfileService } from '../services/tailor-profile.service';
import { tailorProfileCompleteGuard, tailorRegisterGuard } from './tailor-profile.guard';

describe('tailor profile guards', () => {
  function setup(opts: { signedIn?: boolean; active?: UserRole | null; status?: TailorProfileStatus | 'error' }) {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { isAuthenticated: () => opts.signedIn !== false, activeRole: signal(opts.active ?? null) } },
        {
          provide: TailorProfileService,
          useValue: {
            getMine: () => (opts.status === 'error' ? throwError(() => new Error('offline')) : of({ status: opts.status ?? 'NOT_STARTED', profile: null, shop: null })),
          },
        },
      ],
    });
  }

  async function run(guard: typeof tailorRegisterGuard): Promise<string | boolean> {
    const result = TestBed.runInInjectionContext(() => guard({} as never, {} as never)) as Observable<boolean | UrlTree> | UrlTree | boolean;
    const value = isObservable(result) ? await firstValueFrom(result) : result;
    return value instanceof UrlTree ? TestBed.inject(Router).serializeUrl(value) : (value as boolean);
  }

  it('should send a tailor with an incomplete profile to the profile setup', async () => {
    for (const status of ['NOT_STARTED', 'IN_PROGRESS'] as const) {
      setup({ active: 'tailor', status });
      expect(await run(tailorProfileCompleteGuard)).toBe('/tailor/register');
    }
    setup({ active: 'tailor', status: 'COMPLETED' });
    expect(await run(tailorProfileCompleteGuard)).toBe(true);
    setup({ active: 'tailor', status: 'error' });
    expect(await run(tailorProfileCompleteGuard)).toBe(true);
  });

  it('should open the setup only after "Continue as Tailor", and only while the profile is incomplete', async () => {
    setup({ signedIn: false });
    expect(await run(tailorRegisterGuard)).toBe('/login');
    // No role chosen yet (new account) → Role selection, never straight into the setup.
    setup({ status: 'NOT_STARTED', active: null });
    expect(await run(tailorRegisterGuard)).toBe('/select-role');
    setup({ status: 'NOT_STARTED', active: 'customer' });
    expect(await run(tailorRegisterGuard)).toBe('/home');
    for (const status of ['NOT_STARTED', 'IN_PROGRESS'] as const) {
      setup({ status, active: 'tailor' });
      expect(await run(tailorRegisterGuard)).toBe(true);
    }
    setup({ status: 'COMPLETED', active: 'tailor' });
    expect(await run(tailorRegisterGuard)).toBe('/tailor/dashboard');
  });
});
