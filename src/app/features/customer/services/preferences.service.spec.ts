import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { firstValueFrom, of } from 'rxjs';
import { PreferencesService } from './preferences.service';
import { AuthService } from '../../../core/auth/auth.service';
import { MockDataService } from '../../../core/mock/mock-data.service';

const settings = {
  defaultLanguage: 'en',
  languages: [
    { code: 'en', label: 'English', nativeLabel: 'English', isAvailable: true },
    { code: 'hi', label: 'Hindi', nativeLabel: 'हिन्दी', isAvailable: false },
  ],
  notificationCategories: [],
};

describe('PreferencesService', () => {
  let service: PreferencesService;
  let user: ReturnType<typeof signal<{ id: string } | null>>;

  function create(file: unknown = settings) {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: { currentUser: user } },
        { provide: MockDataService, useValue: { load: vi.fn((_p: string, empty: unknown) => of(file ?? empty)) } },
      ],
    });
    service = TestBed.inject(PreferencesService);
  }

  beforeEach(() => {
    localStorage.clear();
    user = signal({ id: 'usr_1' });
    create();
  });
  afterEach(() => localStorage.clear());

  it('should default to the default language with every category on', async () => {
    expect(await firstValueFrom(service.getPreferences())).toEqual({
      language: 'en',
      notifications: { order: true, tailor: true, measurement: true, trial: true, delivery: true },
    });
  });

  it('should return null settings when they could not be loaded', async () => {
    create(null);
    expect(await firstValueFrom(service.getSettings())).toBeNull();
  });

  it('should save choices per user and keep them on this device', async () => {
    service.update({ notifications: { tailor: false } });
    create();
    expect((await firstValueFrom(service.getPreferences())).notifications.tailor).toBe(false);
    user.set({ id: 'usr_2' });
    expect((await firstValueFrom(service.getPreferences())).notifications.tailor).toBe(true);
  });

  it('should ignore a language that is not available', async () => {
    service.update({ language: 'hi' });
    expect((await firstValueFrom(service.getPreferences())).language).toBe('en');
  });

  it('should clear a user’s preferences', async () => {
    service.update({ notifications: { order: false } });
    service.clearForUser('usr_1');
    expect((await firstValueFrom(service.getPreferences())).notifications.order).toBe(true);
  });
});
