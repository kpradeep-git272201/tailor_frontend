import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { API_CONFIG } from '../../../core/api/api.config';
import { ApiError } from '../../../core/api/api.models';
import { AuthService } from '../../../core/auth/auth.service';
import { MockAuthApi } from '../../../core/auth/data/mock-auth.api';
import { MockMediaApi } from '../../../core/media/mock-media.api';
import { MockDataService } from '../../../core/mock/mock-data.service';
import { MockDb } from '../../../core/mock/mock-db.service';
import { TailorDto } from '../../../core/api/api.dto';
import { MediaPurpose } from '../../../core/media/media.models';
import { runReset } from '../../../core/dev/dev-data-reset.service';
import { TEST_API_CONFIG, fixtureHttp } from '../../../testing/mock-api-fixtures';
import { TailorProfileInput } from '../models/tailor-profile.models';
import { emptyProfileInput } from '../utils/tailor-profile.utils';
import { MockTailorProfileApi } from './mock-tailor-profile.api';
import { MockTailorApi } from './mock-tailor.api';
import { OrderService } from '../../orders/services/order.service';

/**
 * Tailor registration end to end on the mock servers: sign-up with a new number, draft,
 * resume, submit (TAILOR role + tailor account + public directory row), edit, security rules
 * and the dev reset.
 */
describe('Tailor registration (mock backend)', () => {
  let auth: AuthService;
  let profiles: MockTailorProfileApi;
  let media: MockMediaApi;

  const FRESH = '9123456780';
  const fail = (p: Promise<unknown>) => p.then(() => { throw new Error('expected an error'); }, (e: ApiError) => e);

  function setup(): void {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: HttpClient, useValue: fixtureHttp },
        { provide: API_CONFIG, useValue: TEST_API_CONFIG },
        { provide: OrderService, useValue: { orders: signal([]), recordFulfilmentStatus: () => undefined, recordTailorDecline: () => undefined } },
      ],
    });
    auth = TestBed.inject(AuthService);
    profiles = TestBed.inject(MockTailorProfileApi);
    media = TestBed.inject(MockMediaApi);
  }

  async function login(mobileNumber: string): Promise<void> {
    await firstValueFrom(auth.requestOtp({ countryCode: '+91', mobileNumber }));
    await firstValueFrom(auth.verifyOtp({ countryCode: '+91', mobileNumber, otp: '123456' }));
  }

  const upload = (purpose: MediaPurpose, type = 'image/jpeg') => firstValueFrom(media.upload(new Blob(['x'.repeat(64)], { type }), purpose, 'p.jpg'));

  async function fullInput(): Promise<TailorProfileInput> {
    const [photo, logo, g1, g2] = await Promise.all([upload('tailor_profile'), upload('shop_logo'), upload('shop_gallery'), upload('shop_gallery')]);
    return {
      ...emptyProfileInput(),
      fullName: 'Meena Devi',
      email: 'meena@example.com',
      gender: 'female',
      shopName: 'Meena Stitch House',
      description: 'Blouses, salwar suits and lehengas stitched to measure.',
      contactNumber: '9123400000',
      experienceYears: 9,
      openingHours: { open: '10:00', close: '20:00' },
      addressLine: '14 Station Road',
      locality: 'Kamla Nagar',
      city: 'Agra',
      state: 'Uttar Pradesh',
      pinCode: '282005',
      coordinates: { latitude: 27.21, longitude: 78.01 },
      profileImageId: photo.id,
      logoImageId: logo.id,
      galleryImageIds: [g1.id, g2.id],
    };
  }

  const directory = () => firstValueFrom(TestBed.inject(MockDataService).load<TailorDto[]>('tailors/tailors.json', []));

  beforeEach(() => {
    localStorage.clear();
    setup();
  });

  afterEach(() => localStorage.clear());

  it('Scenario 1: a fresh number signs up without roles, registers as tailor and opens the tailor app', async () => {
    await login(FRESH);
    expect(auth.isNewAccount()).toBe(true);
    expect(auth.currentUser()?.id).toBe(`usr_${FRESH}`);
    expect((await firstValueFrom(profiles.getMine())).status).toBe('NOT_STARTED');
    // "Continue as Tailor": the TAILOR role is registered, but the profile stays incomplete and the
    // tailor portal stays closed (no tailor account) until the profile is submitted.
    const registered = await firstValueFrom(auth.registerRole('tailor'));
    expect(registered.roles).toEqual(['tailor']);
    await firstValueFrom(auth.selectRole('tailor'));
    expect((await firstValueFrom(profiles.getMine())).status).toBe('NOT_STARTED');
    expect((await fail(firstValueFrom(TestBed.inject(MockTailorApi).getAccount()))).message).toBe('No tailor account is linked to this user.');
    // Staff needs an employer's invitation (none for this number); the measurement company role is never self-service.
    expect((await fail(firstValueFrom(TestBed.inject(MockAuthApi).registerRole('staff')))).status).toBe(403);

    const input = await fullInput();
    const result = await firstValueFrom(profiles.submit(input));
    expect(result.status).toBe('COMPLETED');
    expect(result.profile?.isProfileComplete).toBe(true);
    expect(result.profile?.userId).toBe(`usr_${FRESH}`);
    expect(result.profile?.mobileNumber).toBe(FRESH);
    expect(result.shop?.contactNumber).toBe('+919123400000');
    expect(result.shop?.images.map((i) => i.id)).toEqual(input.galleryImageIds);
    expect(result.user.roles).toEqual(['tailor']);

    auth.applyServerUser(result.user);
    await firstValueFrom(auth.selectRole('tailor'));
    const account = await firstValueFrom(TestBed.inject(MockTailorApi).getAccount());
    expect(account.userId).toBe(`usr_${FRESH}`);
    expect(account.tailorId).toBe(result.profile?.tailorId);

    // Public directory row customers browse: public fields only.
    const row = (await directory()).find((t) => t.id === result.profile?.tailorId)!;
    expect(row).toMatchObject({ name: 'Meena Devi', shopName: 'Meena Stitch House', location: 'Kamla Nagar, Agra', experienceYears: 9, rating: 0, badge: 'New' });
    expect(row.imageUrl).toMatch(/^mock-media:\/\/img_/);
    expect(row.shopImageUrls).toHaveLength(2);
    expect(JSON.stringify(row)).not.toContain('meena@example.com');
    expect(JSON.stringify(row)).not.toContain('female');
  });

  it('Scenario 2: a draft is kept and resumed after logging in again, without a second profile', async () => {
    await login(FRESH);
    await firstValueFrom(auth.registerRole('tailor'));
    const draft = await firstValueFrom(profiles.saveDraft({ input: { ...emptyProfileInput(), fullName: 'Meena Devi', shopName: 'Meena' }, currentStep: 'address' }));
    expect(draft.status).toBe('IN_PROGRESS');
    expect(auth.roles()).toEqual(['tailor']);

    auth.logout();
    setup();
    await login(FRESH);
    expect(auth.currentUser()?.id).toBe(`usr_${FRESH}`); // same account
    expect(auth.roles()).toEqual(['tailor']); // single role → the OTP page opens the tailor app → setup guard
    // Registering again changes nothing (idempotent, no duplicate user).
    await firstValueFrom(auth.registerRole('tailor'));
    expect(Object.keys(JSON.parse(localStorage.getItem(MockDb.STORAGE_KEY)!)['api/auth/users.json'])).toEqual([`usr_${FRESH}`]);
    const resumed = await firstValueFrom(profiles.getMine());
    expect(resumed.status).toBe('IN_PROGRESS');
    expect(resumed.profile?.currentStep).toBe('address');
    expect(resumed.profile?.fullName).toBe('Meena Devi');

    await firstValueFrom(profiles.saveDraft({ input: { ...emptyProfileInput(), fullName: 'Meena Devi', shopName: 'Meena Stitch House' }, currentStep: 'photos' }));
    const rows = Object.keys(JSON.parse(localStorage.getItem(MockDb.STORAGE_KEY)!)['api/tailor/profiles.json']);
    expect(rows).toEqual([`tprof_usr_${FRESH}`]);
  });

  it('Scenario 3: the existing tailor is already complete (seed profile)', async () => {
    await login('9999999999');
    expect(auth.roles()).toContain('tailor');
    const state = await firstValueFrom(profiles.getMine());
    expect(state.status).toBe('COMPLETED');
    expect(state.profile?.tailorId).toBe('tailor_rajesh');
    expect((await fail(firstValueFrom(profiles.saveDraft({ input: emptyProfileInput(), currentStep: 'personal' })))).status).toBe(409);
    expect((await fail(firstValueFrom(profiles.submit(emptyProfileInput())))).status).toBe(409);
  });

  it('Scenario 4: a customer registers as tailor on the same account and can use both roles', async () => {
    await login('8888888888');
    expect(auth.roles()).toEqual(['customer']);
    const result = await firstValueFrom(profiles.submit(await fullInput()));
    expect(result.user.id).toBe('usr_customer_88888');
    expect(result.user.roles).toEqual(['customer', 'tailor']);

    auth.logout();
    setup();
    await login('8888888888');
    expect(auth.currentUser()?.id).toBe('usr_customer_88888');
    expect(auth.roles()).toEqual(['customer', 'tailor']);
    await firstValueFrom(auth.selectRole('customer'));
    await firstValueFrom(auth.selectRole('tailor'));
    expect((await firstValueFrom(TestBed.inject(MockTailorApi).getAccount())).userId).toBe('usr_customer_88888');
  });

  it('Scenario 5: editing changes the same profile, shop and directory row', async () => {
    await login(FRESH);
    const input = await fullInput();
    const first = await firstValueFrom(profiles.submit(input));
    const newPhoto = await upload('tailor_profile');
    const extra = await upload('shop_gallery');
    const updated = await firstValueFrom(
      profiles.update({ ...input, shopName: 'Meena Couture', profileImageId: newPhoto.id, logoImageId: null, galleryImageIds: [input.galleryImageIds[1], extra.id] })
    );
    expect(updated.profile?.id).toBe(first.profile?.id);
    expect(updated.shop?.id).toBe(first.shop?.id);
    expect(updated.profile?.tailorId).toBe(first.profile?.tailorId);
    expect(updated.profile?.profileImage?.id).toBe(newPhoto.id);
    expect(updated.shop?.logo).toBeNull();
    expect(updated.shop?.images.map((i) => i.id)).toEqual([input.galleryImageIds[1], extra.id]);
    const rows = (await directory()).filter((t) => t.id === first.profile?.tailorId);
    expect(rows).toHaveLength(1);
    expect(rows[0].shopName).toBe('Meena Couture');
    expect(rows[0].createdAt).toBe((await directory()).find((t) => t.id === first.profile?.tailorId)!.createdAt);
  });

  it('should validate the profile like the backend (draft = filled fields, submit = every required field)', async () => {
    await login(FRESH);
    const bad = await fail(firstValueFrom(profiles.saveDraft({ input: { ...emptyProfileInput(), email: 'not-an-email', pinCode: '12' }, currentStep: 'personal' })));
    expect(bad.status).toBe(422);
    expect(bad.details.map((d) => d.field).sort()).toEqual(['email', 'pinCode']);
    const missing = await fail(firstValueFrom(profiles.submit({ ...emptyProfileInput(), fullName: 'Meena Devi' })));
    expect(missing.details.map((d) => d.field)).toEqual(
      expect.arrayContaining(['shopName', 'description', 'addressLine', 'locality', 'city', 'state', 'pinCode', 'profileImageId'])
    );
    const wrongState = await fail(firstValueFrom(profiles.submit({ ...(await fullInput()), state: 'Atlantis' })));
    expect(wrongState.details).toEqual([{ field: 'state', message: 'Choose a state from the list' }]);
    expect((await firstValueFrom(profiles.getMine())).status).toBe('NOT_STARTED'); // nothing saved
  });

  it('should reject images of another user, of another purpose and invalid files', async () => {
    await login('8888888888');
    const theirs = await upload('tailor_profile');
    auth.logout();
    setup();
    await login(FRESH);
    const input = await fullInput();
    const err = await fail(firstValueFrom(profiles.submit({ ...input, profileImageId: theirs.id })));
    expect(err.details).toEqual([{ field: 'profileImageId', message: 'This photo was not found. Please upload it again.' }]);
    const wrongPurpose = await fail(firstValueFrom(profiles.submit({ ...input, logoImageId: input.galleryImageIds[0] })));
    expect(wrongPurpose.details[0].field).toBe('logoImageId');
    expect((await fail(upload('tailor_profile', 'image/gif'))).details[0].message).toBe('Choose a JPG, PNG or WebP image.');
    const big = await fail(firstValueFrom(media.upload(new Blob([new Uint8Array(5 * 1024 * 1024 + 1)], { type: 'image/png' }), 'shop_logo', 'big.png')));
    expect(big.details[0].message).toBe('Choose an image smaller than 5 MB.');
  });

  it('should require a signed-in user and keep one account per mobile number', async () => {
    expect((await fail(firstValueFrom(profiles.getMine()))).status).toBe(401);
    await login(FRESH);
    const id = auth.currentUser()?.id;
    auth.logout();
    setup();
    await login(FRESH);
    expect(auth.currentUser()?.id).toBe(id);
    const users = Object.keys(JSON.parse(localStorage.getItem(MockDb.STORAGE_KEY)!)['api/auth/users.json']);
    expect(users).toEqual([id]);
    expect((await fail(firstValueFrom(auth.requestOtp({ countryCode: '+91', mobileNumber: '1234567890' })))).message).toContain('valid 10-digit');
  });

  it('should let a new account register the customer role', async () => {
    await login(FRESH);
    const user = await firstValueFrom(auth.registerRole('customer'));
    expect(user.roles).toEqual(['customer']);
    expect(auth.roles()).toEqual(['customer']);
    await firstValueFrom(auth.selectRole('customer'));
    expect(auth.activeRole()).toBe('customer');
    // Choosing Customer creates no tailor profile.
    expect((await firstValueFrom(profiles.getMine())).status).toBe('NOT_STARTED');
    expect(JSON.parse(localStorage.getItem(MockDb.STORAGE_KEY)!)['api/tailor/profiles.json']).toBeUndefined();
  });

  it('should be cleared by the dev reset, keeping the seed tailor', async () => {
    await login(FRESH);
    const result = await firstValueFrom(profiles.submit(await fullInput()));
    const report = runReset(localStorage);
    expect(report.mediaIds?.length).toBe(4);
    const db = JSON.parse(localStorage.getItem(MockDb.STORAGE_KEY) ?? '{}');
    expect(db['api/tailor/profiles.json']).toBeUndefined();
    expect(db['api/auth/users.json']).toBeUndefined();
    expect(db['tailors/tailors.json']).toBeUndefined();
    setup();
    const ids = (await directory()).map((t) => t.id);
    expect(ids).toContain('tailor_rajesh');
    expect(ids).not.toContain(result.profile?.tailorId);
  });
});

