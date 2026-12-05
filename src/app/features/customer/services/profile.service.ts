import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ProfileUpdate } from '../models/account.models';
import { UserProfile } from '../../../core/auth/auth.models';
import { ProfileField, photoFileError, profileErrors } from '../utils/account.utils';
import { AuthService } from '../../../core/auth/auth.service';

/** The profile edit was refused; `errors` says why, per field. */
export class ProfileValidationError extends Error {
  constructor(public readonly errors: Partial<Record<ProfileField | 'photo' | 'session', string>>) {
    super(Object.values(errors)[0] ?? 'The profile could not be saved.');
    this.name = 'ProfileValidationError';
  }
}

/** Longest side of the stored profile photo, in pixels. */
const PHOTO_SIZE = 256;

/**
 * ProfileService — My Profile.
 *
 * Validates and saves the name, email and photo of the signed-in user
 * (AuthService keeps the session). The mobile number is the verified login and
 * is not changed here: changing it needs OTP verification by the backend.
 *
 * Future API: PATCH /api/v1/me (name, email), PUT /api/v1/me/photo (upload; returns photoUrl).
 */
@Injectable({
  providedIn: 'root',
})
export class ProfileService {
  private readonly auth = inject(AuthService);

  public readonly user = this.auth.currentUser;

  /** Saves the profile; throws ProfileValidationError when something is wrong. */
  public saveProfile(update: ProfileUpdate): UserProfile {
    const user = this.auth.currentUser();
    if (!user) throw new ProfileValidationError({ session: 'Please sign in again to update your profile.' });
    const errors = profileErrors(update);
    if (Object.keys(errors).length) throw new ProfileValidationError(errors);
    const name = update.name.trim().replace(/\s+/g, ' ');
    const email = update.email.trim().toLowerCase();
    const saved: UserProfile = { ...user, name, email, photoUrl: update.photoUrl, isProfileComplete: true };
    this.auth.updateCurrentUser(saved);
    return saved;
  }

  /**
   * Checks a chosen image and shrinks it to a square JPEG of at most 256 px
   * (centre crop), so it can be stored. Errors with ProfileValidationError.
   */
  public preparePhoto(file: File): Observable<string> {
    return new Observable<string>((subscriber) => {
      const problem = photoFileError(file);
      if (problem) {
        subscriber.error(new ProfileValidationError({ photo: problem }));
        return;
      }
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        try {
          const side = Math.min(img.naturalWidth, img.naturalHeight);
          const size = Math.min(PHOTO_SIZE, side);
          const canvas = document.createElement('canvas');
          canvas.width = canvas.height = size;
          const ctx = canvas.getContext('2d');
          if (!ctx || !side) throw new Error('no canvas');
          ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, size, size);
          subscriber.next(canvas.toDataURL('image/jpeg', 0.85));
          subscriber.complete();
        } catch {
          subscriber.error(new ProfileValidationError({ photo: 'This image could not be used. Please choose another one.' }));
        } finally {
          URL.revokeObjectURL(url);
        }
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        subscriber.error(new ProfileValidationError({ photo: 'This image could not be read. Please choose another one.' }));
      };
      img.src = url;
    });
  }
}
