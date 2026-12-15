import { Injectable, inject } from '@angular/core';
import { Observable, Subject, from, map, of, shareReplay, switchMap, tap, throwError } from 'rxjs';
import { ApiError } from '../../../core/api/api.models';
import { AuthService } from '../../../core/auth/auth.service';
import { MediaApi } from '../../../core/media/media.api';
import { MEDIA_MAX_SIDE, MediaImageDto, MediaPurpose } from '../../../core/media/media.models';
import { MockDataService } from '../../../core/mock/mock-data.service';
import { PinStatePrefixes } from '../../customer/utils/address.utils';
import { imageFileError, resizeImage } from '../../../shared/utils/image.utils';
import { TailorProfileApi } from '../data/tailor-profile.api';
import {
  TailorProfileInput,
  TailorProfileStateDto,
  TailorProfileStep,
} from '../models/tailor-profile.models';

/**
 * TailorProfileService — tailor registration and the tailor's own profile/shop.
 * - `getMine()` the signed-in user's registration state (cached until a write or sign-out);
 * - `saveDraft()` keeps an unfinished registration (resumed on the next visit);
 * - `submit()` completes it: the server grants the TAILOR role, the session is updated and
 *   the tailor is switched into the tailor app;
 * - `uploadImage()` checks, shrinks and uploads a photo (only its id + URL go into the profile).
 */
@Injectable({
  providedIn: 'root',
})
export class TailorProfileService {
  private readonly api = inject(TailorProfileApi);
  private readonly media = inject(MediaApi);
  private readonly auth = inject(AuthService);
  private readonly mockData = inject(MockDataService);
  private cache: { userId: string; state$: Observable<TailorProfileStateDto> } | null = null;
  private stateMaster$: Observable<{ states: string[]; pinPrefixes: PinStatePrefixes }> | null = null;
  private readonly changed$ = new Subject<void>();

  /** Emits after the profile is saved (draft, submit or edit). */
  public readonly changes$ = this.changed$.asObservable();

  public getMine(): Observable<TailorProfileStateDto> {
    const userId = this.auth.currentUser()?.id;
    if (!userId) return of({ status: 'NOT_STARTED', profile: null, shop: null });
    if (this.cache?.userId !== userId) {
      const state$ = this.api.getMine().pipe(
        tap({ error: () => (this.cache = null) }),
        shareReplay({ bufferSize: 1, refCount: false })
      );
      this.cache = { userId, state$ };
    }
    return this.cache.state$;
  }

  /** True when the signed-in user's tailor profile is complete. */
  public isComplete(): Observable<boolean> {
    return this.getMine().pipe(map((s) => s.status === 'COMPLETED'));
  }

  public saveDraft(input: TailorProfileInput, currentStep: TailorProfileStep): Observable<TailorProfileStateDto> {
    return this.api.saveDraft({ input, currentStep }).pipe(tap((state) => this.remember(state)));
  }

  /** Completes the registration, stores the user with the TAILOR role and switches to the tailor role. */
  public submit(input: TailorProfileInput): Observable<TailorProfileStateDto> {
    return this.api.submit(input).pipe(
      tap((result) => {
        this.auth.applyServerUser(result.user);
        this.remember({ status: result.status, profile: result.profile, shop: result.shop });
      }),
      switchMap((result) => this.auth.selectRole('tailor').pipe(map(() => ({ status: result.status, profile: result.profile, shop: result.shop }))))
    );
  }

  public update(input: TailorProfileInput): Observable<TailorProfileStateDto> {
    return this.api.update(input).pipe(tap((state) => this.remember(state)));
  }

  /** Checks the file, shrinks it for its purpose (logo and profile picture cropped square) and uploads it. */
  public uploadImage(file: File, purpose: MediaPurpose): Observable<MediaImageDto> {
    const problem = imageFileError(file);
    if (problem) return throwError(() => new ApiError(422, 'VALIDATION_FAILED', problem, [{ field: 'file', message: problem }]));
    const square = purpose !== 'shop_gallery';
    return from(resizeImage(file, MEDIA_MAX_SIDE[purpose], square)).pipe(
      switchMap((prepared) => this.media.upload(prepared.blob, purpose, file.name || 'photo.jpg'))
    );
  }

  /** Indian states and union territories (master data). */
  public getStates(): Observable<string[]> {
    return this.stateMaster().pipe(map((d) => d.states));
  }

  /** PIN code prefix → state (master data), for filling the state from the PIN code. */
  public getPinStatePrefixes(): Observable<PinStatePrefixes> {
    return this.stateMaster().pipe(map((d) => d.pinPrefixes));
  }

  private stateMaster(): Observable<{ states: string[]; pinPrefixes: PinStatePrefixes }> {
    this.stateMaster$ ??= this.mockData
      .load<{ states?: string[]; pinPrefixes?: PinStatePrefixes } | null>('settings/india-states.json', null)
      .pipe(
        map((d) => ({ states: d?.states ?? [], pinPrefixes: d?.pinPrefixes ?? {} })),
        shareReplay({ bufferSize: 1, refCount: false })
      );
    return this.stateMaster$;
  }

  /** Forgets the cached state (e.g. after signing out). */
  public clear(): void {
    this.cache = null;
  }

  private remember(state: TailorProfileStateDto): void {
    const userId = this.auth.currentUser()?.id;
    if (userId) this.cache = { userId, state$: of(state) };
    this.changed$.next();
  }
}
