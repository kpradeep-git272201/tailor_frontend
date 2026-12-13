import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, catchError, map, throwError } from 'rxjs';
import { AuthApi } from './data/auth.api';
import { ApiError } from '../api/api.models';
import {
  AuthResponse,
  AuthSession,
  OtpRequestPayload,
  OtpRequestResponse,
  OtpVerifyPayload,
  UserProfile,
  ROLE_MISSING_MESSAGE,
  USER_ROLES,
  UserRole,
} from './auth.models';

/**
 * AuthService — mobile number + OTP login, the session, and the active role.
 *
 * Requests go through AuthApi (mock or HTTP, chosen by `environment.api`):
 *   POST /auth/otp, POST /auth/otp/verify, PUT /auth/session/role.
 *
 * After login the user picks a role (Role selection page): `selectRole()`.
 * One account can hold both roles; the session remembers the active one and
 * the role guards use it to keep the customer and tailor areas apart.
 */
@Injectable({
  providedIn: 'root',
})
export class AuthService {
  private readonly api = inject(AuthApi);
  private readonly storageKey = 'tailor_app_session';

  private readonly session = signal<AuthSession | null>(this.getStoredSession());
  public readonly currentUser = computed<UserProfile | null>(() => this.session()?.user ?? null);
  /** Roles the account holds. */
  public readonly roles = computed<UserRole[]>(() => (this.session() ? rolesOf(this.session()!.user) : []));
  /** The role chosen for this session; null until chosen (and when signed out). */
  public readonly activeRole = computed<UserRole | null>(() => this.session()?.activeRole ?? null);

  private readonly _pendingMobile = signal<string>('9999999999');
  public readonly pendingMobile = this._pendingMobile.asReadonly();

  public setPendingMobile(mobile: string): void {
    const clean = mobile.replace(/\D/g, '').trim();
    if (clean) {
      this._pendingMobile.set(clean);
    }
  }

  /** Sends an OTP to the mobile number. */
  public requestOtp(payload: OtpRequestPayload): Observable<OtpRequestResponse> {
    const cleanMobile = payload.mobileNumber.replace(/\D/g, '').trim();
    // Indian mobile numbers must be 10 digits
    if (cleanMobile.length !== 10) {
      return throwError(() => new Error('Please enter a valid 10-digit mobile number.'));
    }
    return this.api.requestOtp({ countryCode: payload.countryCode, mobileNumber: cleanMobile }).pipe(
      map((challenge) => {
        this.setPendingMobile(cleanMobile);
        return {
          success: true,
          message: `OTP sent successfully to ${payload.countryCode} ${cleanMobile}`,
          cooldownSeconds: challenge.cooldownSeconds,
          devHintOtp: challenge.devHintOtp,
        };
      }),
      catchError((err) => throwError(() => asError(err)))
    );
  }

  /** Verifies the OTP and starts the session (no role chosen yet). */
  public verifyOtp(payload: OtpVerifyPayload): Observable<AuthResponse> {
    const cleanMobile = payload.mobileNumber.replace(/\D/g, '').trim();
    const cleanOtp = payload.otp.replace(/\D/g, '').trim();
    if (!cleanOtp || cleanOtp.length < 6) {
      return throwError(() => new Error('Please enter the full 6-digit OTP code.'));
    }
    return this.api.verifyOtp({ countryCode: payload.countryCode, mobileNumber: cleanMobile, otp: cleanOtp }).pipe(
      map((tokens) => {
        const session: AuthSession = {
          token: tokens.accessToken,
          refreshToken: tokens.refreshToken,
          user: { ...tokens.user, roles: rolesOf(tokens.user) },
          expiresAt: tokens.expiresAt,
          activeRole: null,
        };
        this.saveSession(session);
        return { success: true, message: 'OTP verified successfully. Welcome to Tailor App!', session };
      }),
      catchError((err) => throwError(() => asError(err)))
    );
  }

  /** Resend OTP for the current mobile number. */
  public resendOtp(payload: OtpRequestPayload): Observable<OtpRequestResponse> {
    return this.requestOtp(payload);
  }

  public hasRole(role: UserRole): boolean {
    return this.roles().includes(role);
  }

  /**
   * Continues as `role` (Role selection, or switching from a menu).
   * Errors with ApiError 403 when the account does not hold the role.
   */
  public selectRole(role: UserRole): Observable<UserRole> {
    if (!this.isAuthenticated()) return throwError(() => new ApiError(401, 'UNAUTHORIZED', 'Your session has expired. Please log in again.'));
    if (!this.hasRole(role)) {
      return throwError(() => new ApiError(403, 'FORBIDDEN', ROLE_MISSING_MESSAGE[role]));
    }
    return this.api.setActiveRole(role).pipe(
      map((result) => {
        const session = this.getStoredSession();
        if (!session) throw new ApiError(401, 'UNAUTHORIZED', 'Your session has expired. Please log in again.');
        this.saveSession({ ...session, token: result.accessToken, expiresAt: result.expiresAt, activeRole: result.activeRole });
        return result.activeRole;
      })
    );
  }

  /**
   * Replaces the signed-in user's profile in the session (ProfileService validates it first).
   * Future API: PATCH /api/v1/me returns the profile to store here.
   */
  public updateCurrentUser(user: UserProfile): void {
    const session = this.getStoredSession();
    if (!session || session.user.id !== user.id) throw new Error('No signed-in user to update.');
    this.saveSession({ ...session, user: { ...user, roles: session.user.roles } });
  }

  /**
   * Stores the user as the server returned it after a registration (roles included):
   * registering as customer, or completing the tailor profile.
   */
  public applyServerUser(user: UserProfile): void {
    const session = this.getStoredSession();
    if (!session || session.user.id !== user.id) throw new Error('No signed-in user to update.');
    this.saveSession({ ...session, user: { ...session.user, ...user, roles: rolesOf(user) } });
  }

  /** POST /auth/roles — registers a self-service role (customer, tailor) chosen by the user; then the session holds it. */
  public registerRole(role: UserRole): Observable<UserProfile> {
    if (!this.isAuthenticated()) return throwError(() => new ApiError(401, 'UNAUTHORIZED', 'Your session has expired. Please log in again.'));
    return this.api.registerRole(role).pipe(
      map((user) => {
        this.applyServerUser(user);
        return user;
      })
    );
  }

  /** A signed-in account that has not registered any role yet (sign-up with a new number). */
  public isNewAccount(): boolean {
    return this.isAuthenticated() && this.roles().length === 0;
  }

  /** Clear current user session and state. */
  public logout(): void {
    try {
      localStorage.removeItem(this.storageKey);
    } catch {
      // Ignore storage access errors
    }
    this.session.set(null);
  }

  /** Check if user is currently authenticated with a valid session. */
  public isAuthenticated(): boolean {
    const session = this.getStoredSession();
    if (!session) return false;
    // Sessions saved before expiresAt became an ISO string hold epoch milliseconds.
    const expiresAt: unknown = session.expiresAt;
    const expiresMs = typeof expiresAt === 'number' ? expiresAt : Date.parse(String(expiresAt));
    if (!Number.isFinite(expiresMs) || Date.now() > expiresMs) {
      this.logout();
      return false;
    }
    return true;
  }

  private saveSession(session: AuthSession): void {
    try {
      localStorage.setItem(this.storageKey, JSON.stringify(session));
    } catch {
      // Storage unavailable / private mode fallback
    }
    this.session.set(session);
  }

  /** The saved session; sessions from before roles existed are customer sessions. */
  private getStoredSession(): AuthSession | null {
    try {
      const data = localStorage.getItem(this.storageKey);
      if (!data) return null;
      const session = JSON.parse(data) as AuthSession;
      if (!session?.user) return null;
      return {
        ...session,
        user: { ...session.user, roles: rolesOf(session.user) },
        activeRole: session.activeRole === undefined ? 'customer' : session.activeRole,
      };
    } catch {
      return null;
    }
  }
}

/** Sessions saved before roles existed (no `roles`) are customer sessions; an empty list is a new account that has not registered a role yet. */
function rolesOf(user: UserProfile): UserRole[] {
  if (user.roles === undefined) return ['customer'];
  return [...new Set(user.roles.filter((r): r is UserRole => USER_ROLES.includes(r)))];
}

/** Pages show `error.message`: keep the API's message (e.g. "Invalid OTP…"). */
function asError(err: unknown): Error {
  return err instanceof Error ? err : new Error('Something went wrong. Please try again.');
}
