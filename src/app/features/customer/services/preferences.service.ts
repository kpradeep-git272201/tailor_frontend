import { Injectable, inject } from '@angular/core';
import { BehaviorSubject, Observable, combineLatest, defer, map } from 'rxjs';
import { AppPreferenceSettings, NotificationCategory, UserPreferences } from '../models/account.models';
import { isRecord, readStore, userKey, writeStore } from '../../../shared/utils/local-store.utils';
import { AuthService } from '../../../core/auth/auth.service';
import { MockDataService } from '../../../core/mock/mock-data.service';

const CATEGORIES: readonly NotificationCategory[] = ['order', 'tailor', 'measurement', 'trial', 'delivery'];

/**
 * PreferencesService — Settings: language and which order updates to show.
 *
 * Options come from settings/app-preferences.json; the user's choices are kept
 * per user on this device until the API exists (future GET/PUT /api/v1/me/preferences).
 * Every notification category is on by default.
 */
@Injectable({
  providedIn: 'root',
})
export class PreferencesService {
  public static readonly STORAGE_KEY = 'tailor_app_preferences';

  private readonly auth = inject(AuthService);
  private readonly mockData = inject(MockDataService);
  private readonly settingsPath = 'settings/app-preferences.json';
  private readonly store$ = new BehaviorSubject<Record<string, Partial<UserPreferences>>>(
    readStore<Record<string, Partial<UserPreferences>>>(PreferencesService.STORAGE_KEY, {}, (v): v is Record<string, Partial<UserPreferences>> => isRecord(v))
  );

  /** Languages and notification categories; null if they could not be loaded. */
  public getSettings(): Observable<AppPreferenceSettings | null> {
    return this.mockData
      .load<AppPreferenceSettings | null>(this.settingsPath, null)
      .pipe(map((s) => (s && Array.isArray(s.languages) && Array.isArray(s.notificationCategories) ? s : null)));
  }

  /** The current user's preferences, with defaults for anything not chosen yet. */
  public getPreferences(): Observable<UserPreferences> {
    return defer(() => {
      const key = userKey(this.auth.currentUser()?.id);
      return combineLatest([this.getSettings(), this.store$]).pipe(
        map(([settings, store]) => {
          const saved = store[key] ?? {};
          const language =
            settings?.languages.find((l) => l.code === saved.language && l.isAvailable)?.code ?? settings?.defaultLanguage ?? 'en';
          const notifications = Object.fromEntries(
            CATEGORIES.map((c) => [c, saved.notifications?.[c] !== false])
          ) as Record<NotificationCategory, boolean>;
          return { language, notifications };
        })
      );
    });
  }

  /** Saves part of the current user's preferences. */
  public update(patch: { language?: string; notifications?: Partial<Record<NotificationCategory, boolean>> }): void {
    const key = userKey(this.auth.currentUser()?.id);
    const current = this.store$.value[key] ?? {};
    const next: Partial<UserPreferences> = {
      ...current,
      ...(patch.language ? { language: patch.language } : {}),
      notifications: { ...(current.notifications ?? {}), ...(patch.notifications ?? {}) } as Record<NotificationCategory, boolean>,
    };
    this.commit({ ...this.store$.value, [key]: next });
  }

  /** Removes `userId`'s preferences (account deletion). */
  public clearForUser(userId: string): void {
    const { [userKey(userId)]: _removed, ...rest } = this.store$.value;
    this.commit(rest);
  }

  private commit(store: Record<string, Partial<UserPreferences>>): void {
    this.store$.next(store);
    writeStore(PreferencesService.STORAGE_KEY, store);
  }
}
