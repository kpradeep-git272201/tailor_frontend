/**
 * localStorage helpers for the account stores (measurements, preferences,
 * notification read state, support requests). Storage errors (private mode,
 * quota) never break the app: reads fall back, writes keep the in-memory state.
 * These stores are replaced by API calls once the account endpoints exist.
 */

export function readStore<T>(key: string, fallback: T, isValid: (value: unknown) => value is T): T {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(key) ?? 'null');
    return isValid(parsed) ? parsed : fallback;
  } catch {
    return fallback;
  }
}

export function writeStore(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage unavailable: the change lasts for this session only.
  }
}

export function removeStore(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // ignore
  }
}

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);

export const isArray = (value: unknown): value is unknown[] => Array.isArray(value);

/** Key of the signed-in user's data, or of the guest's. */
export const userKey = (userId: string | null | undefined): string => userId ?? 'guest';
