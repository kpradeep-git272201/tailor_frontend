import { Injectable, inject } from '@angular/core';
import { Observable, catchError, combineLatest, map, of, switchMap, take } from 'rxjs';
import { MockApi } from '../../../core/mock/mock-api.service';
import { MockDb } from '../../../core/mock/mock-db.service';
import { MockDataService } from '../../../core/mock/mock-data.service';
import { readMockSession } from '../../../core/mock/mock-session';
import { ApiFieldError, ApiResponse } from '../../../core/api/api.models';
import { AuthMockData, AuthSession, UserProfile } from '../../../core/auth/auth.models';
import { MockUserDirectory, USERS_TABLE_PATH, grantRole } from '../../../core/auth/data/mock-user-directory';
import { MEDIA_TABLE } from '../../../core/media/mock-media.api';
import { ImageRef, MediaImageDto, MediaPurpose } from '../../../core/media/media.models';
import { TailorDto } from '../../../core/api/api.dto';
import { TailorAccountDto } from '../models/tailor-portal.models';
import {
  SaveTailorDraftRequest,
  TailorProfileDto,
  TailorProfileInput,
  TailorProfileStateDto,
  TailorProfileStep,
  TailorProfileSubmitResult,
  TailorShopDto,
} from '../models/tailor-profile.models';
import { TAILOR_PROFILE_STEPS, emptyProfileInput, tailorProfileErrors, toDirectoryTailor, toE164 } from '../utils/tailor-profile.utils';
import type { TailorProfileApi } from './tailor-profile.api';
import { TAILOR_ACCOUNTS_TABLE, mockTailorAccounts } from './mock-tailor-accounts';

export const PROFILES_TABLE = 'tailor/profiles.json';
export const SHOPS_TABLE = 'tailor/shops.json';
/** Platform defaults of a new tailor account (commission, payout schedule). */
const REGISTRATION_SETTINGS = 'tailor/registration-settings.json';
/** The public tailor directory (mock-data file; customer pages read it through MockDataService). */
export const DIRECTORY_PATH = 'tailors/tailors.json';
const STATES_PATH = 'settings/india-states.json';

interface RegistrationSettings {
  commissionRateBps: number;
  payoutSchedule: TailorAccountDto['payoutSchedule'];
}

interface Tables {
  profiles: TailorProfileDto[];
  shops: TailorShopDto[];
  media: MediaImageDto[];
}

/**
 * TailorProfileApi simulated on the device, with the rules the backend applies:
 * - the profile is always the token user's (one profile + one shop per user, fixed ids → no duplicates);
 * - drafts accept partial data, but what is filled in must be valid; a completed profile is
 *   changed only through `update`, with every required field;
 * - image ids must be images this user uploaded for that purpose (or already on the record);
 * - submit creates the tailor account, grants the TAILOR role on the user and publishes the
 *   public directory record customers browse.
 */
@Injectable({
  providedIn: 'root',
})
export class MockTailorProfileApi implements TailorProfileApi {
  private readonly mock = inject(MockApi);
  private readonly db = inject(MockDb);
  private readonly mockData = inject(MockDataService);
  private readonly directory = inject(MockUserDirectory);

  public getMine(): Observable<TailorProfileStateDto> {
    return this.mock.sendData(() => this.guard((session) => this.mock.with(this.tables(), (t) => this.mock.ok(this.state(t, session.user.id)))));
  }

  public saveDraft(request: SaveTailorDraftRequest): Observable<TailorProfileStateDto> {
    return this.mock.sendData(() =>
      this.guard((session) =>
        this.mock.with(this.tables(), (t) => {
          const current = this.state(t, session.user.id);
          if (current.status === 'COMPLETED') return this.mock.error(409, 'Your profile is already complete. Edit it from your profile page.');
          const input = normalize(request?.input);
          const step = TAILOR_PROFILE_STEPS.some((s) => s.id === request?.currentStep) ? request.currentStep : 'personal';
          const errors = tailorProfileErrors(input, 'draft');
          const images = this.images(input, current, t.media, session.user.id, errors);
          if (errors.length) return this.mock.invalid(errors);
          const saved = this.write(session, current, input, images, { status: 'IN_PROGRESS', step, tailorId: null });
          return this.mock.ok(saved, 'Draft saved.');
        })
      )
    );
  }

  public submit(raw: TailorProfileInput): Observable<TailorProfileSubmitResult> {
    return this.mock.sendData(() =>
      this.guard((session) =>
        this.mock.with(this.context(), ({ t, states, settings, accounts }) => {
          const current = this.state(t, session.user.id);
          if (current.status === 'COMPLETED') return this.mock.error(409, 'Your tailor profile is already complete.');
          const input = normalize(raw);
          const errors = tailorProfileErrors(input, 'complete', states);
          const images = this.images(input, current, t.media, session.user.id, errors);
          if (errors.length) return this.mock.invalid(errors);
          return this.mock.with(this.directoryTables(), ({ tables, directory }) => {
            const granted = grantRole(tables, session.user.countryCode, session.user.mobileNumber, 'tailor');
            if (!granted) return this.mock.error(401);
            const now = new Date().toISOString();
            const existingAccount = accounts.find((a) => a.userId === session.user.id) ?? null;
            const tailorId = existingAccount?.tailorId ?? `tailor_${session.user.id.replace(/^usr_/, '')}`;
            if (!existingAccount) {
              this.mock.upsert<TailorAccountDto>(TAILOR_ACCOUNTS_TABLE, {
                id: `tacc_${session.user.id.replace(/^usr_/, '')}`,
                userId: session.user.id,
                tailorId,
                status: 'active',
                commissionRateBps: settings.commissionRateBps,
                payoutMethod: null,
                payoutSchedule: settings.payoutSchedule,
                joinedAt: now,
                createdAt: now,
                updatedAt: now,
                selfRegistered: true,
              });
            }
            const saved = this.write(session, current, input, images, { status: 'COMPLETED', step: 'review', tailorId, submittedAt: now });
            this.publish(saved, directory, now);
            this.mock.upsert<UserProfile>(USERS_TABLE_PATH, granted.record);
            return this.mock.ok<TailorProfileSubmitResult>({ ...saved, user: granted.user }, 'Your tailor profile is complete. Welcome!', 201);
          });
        })
      )
    );
  }

  public update(raw: TailorProfileInput): Observable<TailorProfileStateDto> {
    return this.mock.sendData(() =>
      this.guard((session) =>
        this.mock.with(this.context(), ({ t, states }) => {
          const current = this.state(t, session.user.id);
          if (current.status !== 'COMPLETED' || !current.profile?.tailorId) return this.mock.error(409, 'Complete your tailor registration first.');
          const input = normalize(raw);
          const errors = tailorProfileErrors(input, 'complete', states);
          const images = this.images(input, current, t.media, session.user.id, errors);
          if (errors.length) return this.mock.invalid(errors);
          return this.mock.with(this.directoryTables(), ({ directory }) => {
            const now = new Date().toISOString();
            const saved = this.write(session, current, input, images, {
              status: 'COMPLETED',
              step: 'review',
              tailorId: current.profile!.tailorId,
              submittedAt: current.profile!.submittedAt,
            });
            this.publish(saved, directory, now);
            return this.mock.ok(saved, 'Profile updated.');
          });
        })
      )
    );
  }

  /* -------------------------------------------------------------- Helpers */

  /** 401 without a valid session. Any signed-in user may register; the profile is always their own. */
  private guard<T>(handler: (session: AuthSession) => Observable<ApiResponse<T>> | ApiResponse<T>): Observable<ApiResponse<T>> {
    const session = readMockSession();
    if (!session) return this.mock.error(401);
    const result = handler(session);
    return result instanceof Observable ? result : of(result);
  }

  private tables(): Observable<Tables> {
    return combineLatest([
      this.mock.table<TailorProfileDto>(PROFILES_TABLE),
      this.mock.table<TailorShopDto>(SHOPS_TABLE),
      this.mock.table<MediaImageDto>(MEDIA_TABLE).pipe(catchError(() => of([] as MediaImageDto[]))),
    ]).pipe(
      take(1),
      map(([profiles, shops, media]) => ({ profiles, shops, media }))
    );
  }

  private context(): Observable<{ t: Tables; states: string[]; settings: RegistrationSettings; accounts: TailorAccountDto[] }> {
    return combineLatest([
      this.tables(),
      this.mockData.load<{ states: string[] } | null>(STATES_PATH, null),
      this.mock.fixture<RegistrationSettings>(REGISTRATION_SETTINGS),
      mockTailorAccounts(this.mock),
    ]).pipe(
      take(1),
      map(([t, states, settings, accounts]) => ({ t, states: states?.states ?? [], settings, accounts }))
    );
  }

  private directoryTables() {
    return this.mockData.load<AuthMockData | null>('auth/login.json', null).pipe(
      switchMap((config) =>
        combineLatest([this.directory.tables(config?.accounts ?? []), this.mockData.load<TailorDto[]>(DIRECTORY_PATH, [])]).pipe(take(1))
      ),
      map(([tables, directory]) => ({ tables, directory }))
    );
  }

  private state(t: Tables, userId: string): TailorProfileStateDto {
    const profile = t.profiles.find((p) => p.userId === userId) ?? null;
    const shop = profile ? (t.shops.find((s) => s.id === profile.shopId) ?? null) : null;
    return { status: profile?.profileStatus ?? 'NOT_STARTED', profile, shop };
  }

  /**
   * The image references of the input; adds a field error for an id that is not this user's
   * image of that purpose (nor already on the record).
   */
  private images(input: TailorProfileInput, current: TailorProfileStateDto, media: MediaImageDto[], userId: string, errors: ApiFieldError[]) {
    const known: ImageRef[] = [current.profile?.profileImage, current.shop?.logo, ...(current.shop?.images ?? [])].filter((r): r is ImageRef => !!r);
    const resolve = (id: string, purpose: MediaPurpose): ImageRef | null => {
      const kept = known.find((r) => r.id === id);
      if (kept) return kept;
      const m = media.find((x) => x.id === id && x.ownerUserId === userId && x.purpose === purpose);
      return m ? { id: m.id, url: m.url } : null;
    };
    const one = (field: keyof TailorProfileInput, id: string | null, purpose: MediaPurpose): ImageRef | null => {
      if (!id) return null;
      const ref = resolve(id, purpose);
      if (!ref) errors.push({ field, message: 'This photo was not found. Please upload it again.' });
      return ref;
    };
    const profileImage = one('profileImageId', input.profileImageId, 'tailor_profile');
    const logo = one('logoImageId', input.logoImageId, 'shop_logo');
    const gallery = input.galleryImageIds.map((id) => resolve(id, 'shop_gallery'));
    if (gallery.some((g) => !g)) errors.push({ field: 'galleryImageIds', message: 'A shop photo was not found. Please upload it again.' });
    return { profileImage, logo, gallery: gallery.filter((g): g is ImageRef => !!g) };
  }

  private write(
    session: AuthSession,
    current: TailorProfileStateDto,
    input: TailorProfileInput,
    images: { profileImage: ImageRef | null; logo: ImageRef | null; gallery: ImageRef[] },
    next: { status: TailorProfileDto['profileStatus']; step: TailorProfileStep; tailorId: string | null; submittedAt?: string | null }
  ): TailorProfileStateDto {
    const now = new Date().toISOString();
    const user = session.user;
    // Profiles created on this device are cleared by the dev reset; the seed tailor's edits are kept.
    const flag = !current.profile || current.profile.selfRegistered ? { selfRegistered: true } : {};
    const profileId = current.profile?.id ?? `tprof_${user.id}`;
    const shopId = current.profile?.shopId ?? `shop_${user.id}`;
    const profile: TailorProfileDto = {
      id: profileId,
      userId: user.id,
      tailorId: next.tailorId,
      shopId,
      fullName: input.fullName,
      mobileNumber: user.mobileNumber,
      countryCode: user.countryCode,
      email: input.email || null,
      gender: input.gender,
      profileImage: images.profileImage,
      profileStatus: next.status,
      isProfileComplete: next.status === 'COMPLETED',
      currentStep: next.step,
      submittedAt: next.submittedAt ?? null,
      createdAt: current.profile?.createdAt ?? now,
      updatedAt: now,
      ...flag,
    };
    const shop: TailorShopDto = {
      id: shopId,
      profileId,
      tailorId: next.tailorId,
      shopName: input.shopName,
      description: input.description,
      logo: images.logo,
      images: images.gallery,
      addressLine: input.addressLine,
      locality: input.locality,
      city: input.city,
      state: input.state,
      pinCode: input.pinCode,
      coordinates: input.coordinates,
      contactNumber: input.contactNumber ? toE164(input.contactNumber) : null,
      experienceYears: input.experienceYears,
      openingHours: input.openingHours,
      createdAt: current.shop?.createdAt ?? now,
      updatedAt: now,
      ...flag,
    };
    this.mock.upsert(PROFILES_TABLE, profile);
    this.mock.upsert(SHOPS_TABLE, shop);
    return { status: profile.profileStatus, profile, shop };
  }

  /** Writes the public directory record (customer tailor discovery reads tailors/tailors.json with these writes). */
  private publish(state: TailorProfileStateDto, directory: TailorDto[], now: string): void {
    const { profile, shop } = state;
    if (!profile?.tailorId || !shop) return;
    const existing = directory.find((d) => d.id === profile.tailorId) ?? null;
    this.db.upsert<TailorDto>(DIRECTORY_PATH, toDirectoryTailor(profile, shop, profile.tailorId, existing, now));
  }
}

/** Trims text fields and fills missing ones (the request body may be partial or malformed). */
function normalize(raw: Partial<TailorProfileInput> | null | undefined): TailorProfileInput {
  const base = emptyProfileInput();
  const r = (raw ?? {}) as Partial<TailorProfileInput>;
  const s = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  const id = (v: unknown) => (typeof v === 'string' && v ? v : null);
  return {
    ...base,
    fullName: s(r.fullName).replace(/\s+/g, ' '),
    email: s(r.email),
    gender: (r.gender ?? null) as TailorProfileInput['gender'],
    shopName: s(r.shopName).replace(/\s+/g, ' '),
    description: s(r.description),
    contactNumber: s(r.contactNumber),
    experienceYears: typeof r.experienceYears === 'number' ? r.experienceYears : null,
    openingHours: r.openingHours && typeof r.openingHours === 'object' ? { open: s(r.openingHours.open), close: s(r.openingHours.close) } : null,
    addressLine: s(r.addressLine),
    locality: s(r.locality),
    city: s(r.city),
    state: s(r.state),
    pinCode: s(r.pinCode),
    coordinates:
      r.coordinates && typeof r.coordinates.latitude === 'number' && typeof r.coordinates.longitude === 'number'
        ? { latitude: r.coordinates.latitude, longitude: r.coordinates.longitude }
        : null,
    profileImageId: id(r.profileImageId),
    logoImageId: id(r.logoImageId),
    galleryImageIds: Array.isArray(r.galleryImageIds) ? r.galleryImageIds.filter((x): x is string => typeof x === 'string' && !!x) : [],
  };
}
