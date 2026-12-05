import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { API_CONFIG } from './api.config';

/** Where AuthService keeps the session (read here to avoid a DI cycle with HttpClient). */
const SESSION_KEY = 'tailor_app_session';

/**
 * Adds `Authorization: Bearer <token>` and `X-Active-Role` to requests to the API
 * base URL (never to assets or third-party hosts such as the geocoder).
 */
export const apiAuthInterceptor: HttpInterceptorFn = (req, next) => {
  const { baseUrl } = inject(API_CONFIG);
  if (!req.url.startsWith(baseUrl)) return next(req);
  let session: { token?: string; activeRole?: string | null } | null = null;
  try {
    session = JSON.parse(localStorage.getItem(SESSION_KEY) ?? 'null');
  } catch {
    session = null;
  }
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (session?.token) headers['Authorization'] = `Bearer ${session.token}`;
  if (session?.activeRole) headers['X-Active-Role'] = session.activeRole;
  return next(req.clone({ setHeaders: headers }));
};
