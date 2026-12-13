import { describe, it, expect } from 'vitest';
import { TailorProfileDto, TailorShopDto } from '../models/tailor-profile.models';
import {
  emptyProfileInput,
  firstStepWithError,
  inputOf,
  missingOptionalDetails,
  profileCompletion,
  stepErrors,
  tailorProfileErrors,
  toDirectoryTailor,
  toE164,
} from './tailor-profile.utils';

const profile: TailorProfileDto = {
  id: 'tprof_u1',
  userId: 'u1',
  tailorId: 'tailor_u1',
  shopId: 'shop_u1',
  fullName: 'Meena Devi',
  mobileNumber: '9123456780',
  countryCode: '+91',
  email: null,
  gender: 'female',
  profileImage: { id: 'img_1', url: 'mock-media://img_1' },
  profileStatus: 'COMPLETED',
  isProfileComplete: true,
  currentStep: 'review',
  submittedAt: '2026-12-01T00:00:00Z',
  createdAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-01T00:00:00Z',
  selfRegistered: true,
};
const shop: TailorShopDto = {
  id: 'shop_u1',
  profileId: 'tprof_u1',
  tailorId: 'tailor_u1',
  shopName: 'Meena Stitch House',
  description: 'Blouses and suits stitched to measure.',
  logo: null,
  images: [],
  addressLine: '14 Station Road',
  locality: 'Kamla Nagar',
  city: 'Agra',
  state: 'Uttar Pradesh',
  pinCode: '282005',
  coordinates: null,
  contactNumber: null,
  experienceYears: null,
  openingHours: null,
  createdAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-01T00:00:00Z',
};

describe('tailor profile rules', () => {
  it('should accept an empty draft but require every mandatory field to complete', () => {
    expect(tailorProfileErrors(emptyProfileInput(), 'draft')).toEqual([]);
    const fields = tailorProfileErrors(emptyProfileInput(), 'complete').map((e) => e.field);
    expect(fields).toEqual(['fullName', 'shopName', 'description', 'addressLine', 'locality', 'city', 'state', 'pinCode', 'profileImageId']);
  });

  it('should check the format of filled fields, also in drafts', () => {
    const errors = tailorProfileErrors(
      {
        ...emptyProfileInput(),
        fullName: 'M1',
        email: 'x@',
        description: 'short',
        contactNumber: '12345',
        experienceYears: 80,
        openingHours: { open: '19:00', close: '10:00' },
        pinCode: '012345',
        galleryImageIds: ['a', 'a'],
      },
      'draft'
    );
    expect(Object.fromEntries(errors.map((e) => [e.field, e.message]))).toEqual({
      fullName: 'Use letters, spaces, dots and hyphens only',
      email: 'Enter a valid email address',
      description: 'Write at least 20 characters',
      contactNumber: 'Enter a 10-digit mobile number starting with 6–9',
      experienceYears: 'Enter whole years from 0 to 60',
      openingHours: 'Closing time must be after opening time',
      pinCode: 'Enter a 6-digit PIN code',
      galleryImageIds: 'The same photo is added twice',
    });
  });

  it('should only accept states from the master list', () => {
    const input = { ...emptyProfileInput(), state: 'Atlantis' };
    expect(tailorProfileErrors(input, 'draft', ['Uttar Pradesh'])[0]).toEqual({ field: 'state', message: 'Choose a state from the list' });
    expect(tailorProfileErrors(input, 'draft')).toEqual([]);
  });

  it('should map errors to their steps', () => {
    const errors = tailorProfileErrors({ ...emptyProfileInput(), fullName: 'Meena' }, 'complete');
    expect(firstStepWithError(errors)).toBe('shop');
    expect(stepErrors('personal', errors)).toEqual([]);
    expect(stepErrors('photos', errors).map((e) => e.field)).toEqual(['profileImageId']);
  });

  it('should report optional details and completeness', () => {
    expect(missingOptionalDetails(profile, shop)).toEqual(['Shop logo', 'Shop photos', 'Opening hours', 'Experience', 'Shop location on the map', 'Shop contact number', 'Email']);
    expect(profileCompletion(profile, shop)).toBe(60);
    const full = { ...shop, logo: { id: 'l', url: 'u' }, images: [{ id: 'g', url: 'u' }], openingHours: { open: '10:00', close: '19:00' }, experienceYears: 3, coordinates: { latitude: 1, longitude: 1 }, contactNumber: '+919123400000' };
    expect(profileCompletion({ ...profile, email: 'a@b.co' }, full)).toBe(100);
  });

  it('should round-trip a saved profile into the form', () => {
    const input = inputOf(profile, { ...shop, contactNumber: '+919123400000' });
    expect(input.contactNumber).toBe('9123400000');
    expect(input.profileImageId).toBe('img_1');
    expect(toE164(input.contactNumber)).toBe('+919123400000');
    expect(toE164('123')).toBeNull();
  });

  it('should build the public directory record without private data, keeping marketplace values', () => {
    const fresh = toDirectoryTailor(profile, shop, 'tailor_u1', null, '2026-12-02T00:00:00Z');
    expect(fresh).toMatchObject({ id: 'tailor_u1', name: 'Meena Devi', rating: 0, reviewCount: 0, badge: 'New', location: 'Kamla Nagar, Agra', shopName: 'Meena Stitch House', selfRegistered: true });
    expect(JSON.stringify(fresh)).not.toContain('9123456780');
    expect(JSON.stringify(fresh)).not.toContain('female');
    const kept = toDirectoryTailor({ ...profile, selfRegistered: undefined }, shop, 'tailor_u1', { ...fresh, rating: 4.7, reviewCount: 12, badge: 'Top Rated', createdAt: '2026-01-01T00:00:00Z' }, '2026-12-03T00:00:00Z');
    expect(kept).toMatchObject({ rating: 4.7, reviewCount: 12, badge: 'Top Rated', createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-12-03T00:00:00Z' });
    expect(kept.selfRegistered).toBeUndefined();
  });
});
