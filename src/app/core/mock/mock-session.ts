import { AuthSession } from '../auth/auth.models';

/** Where AuthService keeps the session; the mock server reads it as "the token's user". */
export const MOCK_SESSION_KEY = 'tailor_app_session';

/** MOCK BACKEND ONLY — the session behind the request, or null when missing or expired (401). */
export function readMockSession(): AuthSession | null {
  try {
    const session = JSON.parse(localStorage.getItem(MOCK_SESSION_KEY) ?? 'null') as AuthSession | null;
    const expires = session ? Date.parse(String(session.expiresAt)) : NaN;
    return session && Number.isFinite(expires) && expires >= Date.now() ? session : null;
  } catch {
    return null;
  }
}
