import { describe, it, expect, beforeEach, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ProfileService, ProfileValidationError } from './profile.service';
import { AuthService } from '../../../core/auth/auth.service';
import { UserProfile } from '../../../core/auth/auth.models';

describe('ProfileService', () => {
  let service: ProfileService;
  let user: ReturnType<typeof signal<UserProfile | null>>;
  let updateCurrentUser: ReturnType<typeof vi.fn>;
  const testUser = { id: 'usr_1', name: 'Test Customer', mobileNumber: '9999999999', countryCode: '+91', email: 'old@x.com' } as UserProfile;

  beforeEach(() => {
    user = signal<UserProfile | null>(testUser);
    updateCurrentUser = vi.fn();
    TestBed.configureTestingModule({ providers: [{ provide: AuthService, useValue: { currentUser: user, updateCurrentUser } }] });
    service = TestBed.inject(ProfileService);
  });

  it('should save a normalised profile, keeping the mobile number', () => {
    const saved = service.saveProfile({ name: '  Asha   Rao ', email: ' Asha@Example.COM ', photoUrl: 'data:image/jpeg;base64,x' });
    expect(saved).toMatchObject({ id: 'usr_1', name: 'Asha Rao', email: 'asha@example.com', mobileNumber: '9999999999', isProfileComplete: true });
    expect(updateCurrentUser).toHaveBeenCalledWith(saved);
  });

  it('should refuse invalid fields and a missing session', () => {
    expect(() => service.saveProfile({ name: '', email: 'bad', photoUrl: null })).toThrow(ProfileValidationError);
    user.set(null);
    expect(() => service.saveProfile({ name: 'Asha', email: 'a@b.com', photoUrl: null })).toThrow('sign in');
    expect(updateCurrentUser).not.toHaveBeenCalled();
  });

  it('should refuse a photo of the wrong type before reading it', async () => {
    const file = new File(['x'], 'a.gif', { type: 'image/gif' });
    await expect(firstValueFrom(service.preparePhoto(file))).rejects.toThrow('JPG, PNG or WebP');
  });
});
