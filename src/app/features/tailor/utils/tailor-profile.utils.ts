import { ApiFieldError } from '../../../core/api/api.models';
import { ImageRef } from '../../../core/media/media.models';
import { TailorDto } from '../../../core/api/api.dto';
import {
  OpeningHours,
  TailorGender,
  TailorProfileDto,
  TailorProfileInput,
  TailorProfileStep,
  TailorShopDto,
} from '../models/tailor-profile.models';

/**
 * Tailor profile rules, shared by the registration page and the mock server (the backend
 * applies the same): what each step asks for, what is required to complete the profile,
 * how complete a profile is, and the public directory record customers see.
 */

export const TAILOR_PROFILE_STEPS: readonly { id: TailorProfileStep; label: string }[] = [
  { id: 'personal', label: 'Personal details' },
  { id: 'shop', label: 'Shop information' },
  { id: 'address', label: 'Address & location' },
  { id: 'photos', label: 'Photos' },
  { id: 'review', label: 'Review' },
];

export const GENDER_OPTIONS: readonly { code: TailorGender; label: string }[] = [
  { code: 'female', label: 'Female' },
  { code: 'male', label: 'Male' },
  { code: 'other', label: 'Other' },
  { code: 'prefer_not_to_say', label: 'Prefer not to say' },
];

export const PROFILE_LIMITS = {
  nameMin: 2,
  nameMax: 60,
  descriptionMin: 20,
  descriptionMax: 500,
  addressMin: 5,
  addressMax: 120,
  placeMax: 60,
  experienceMax: 60,
  galleryMax: 8,
};

/** Which input fields belong to which step (errors are shown on that step). */
export const STEP_FIELDS: Record<Exclude<TailorProfileStep, 'review'>, readonly (keyof TailorProfileInput)[]> = {
  personal: ['fullName', 'email', 'gender'],
  shop: ['shopName', 'description', 'contactNumber', 'experienceYears', 'openingHours'],
  address: ['addressLine', 'locality', 'city', 'state', 'pinCode', 'coordinates'],
  photos: ['profileImageId', 'logoImageId', 'galleryImageIds'],
};

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const MOBILE = /^[6-9]\d{9}$/;
const PIN = /^[1-9]\d{5}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const NAME = /^[\p{L}][\p{L} .'-]*$/u;

export function emptyProfileInput(): TailorProfileInput {
  return {
    fullName: '',
    email: '',
    gender: null,
    shopName: '',
    description: '',
    contactNumber: '',
    experienceYears: null,
    openingHours: null,
    addressLine: '',
    locality: '',
    city: '',
    state: '',
    pinCode: '',
    coordinates: null,
    profileImageId: null,
    logoImageId: null,
    galleryImageIds: [],
  };
}

/**
 * Field errors of the input.
 * - `draft`: only what is filled in must be valid (a draft may be incomplete);
 * - `complete`: also every required field (submit, and edits of a completed profile).
 * `states` = the allowed state names (master data); empty skips that check.
 */
export function tailorProfileErrors(input: TailorProfileInput, mode: 'draft' | 'complete', states: readonly string[] = []): ApiFieldError[] {
  const errors: ApiFieldError[] = [];
  const add = (field: keyof TailorProfileInput, message: string) => errors.push({ field, message });
  const required = mode === 'complete';
  const t = (v: string | null | undefined) => (v ?? '').trim();
  const L = PROFILE_LIMITS;

  const name = t(input.fullName);
  if (!name) required && add('fullName', 'Enter your full name');
  else if (name.length < L.nameMin || name.length > L.nameMax) add('fullName', `Use ${L.nameMin}–${L.nameMax} characters`);
  else if (!NAME.test(name)) add('fullName', 'Use letters, spaces, dots and hyphens only');

  if (t(input.email) && !EMAIL.test(t(input.email))) add('email', 'Enter a valid email address');
  if (input.gender !== null && !GENDER_OPTIONS.some((g) => g.code === input.gender)) add('gender', 'Choose an option from the list');

  const shop = t(input.shopName);
  if (!shop) required && add('shopName', 'Enter your shop name');
  else if (shop.length < L.nameMin || shop.length > L.nameMax) add('shopName', `Use ${L.nameMin}–${L.nameMax} characters`);

  const desc = t(input.description);
  if (!desc) required && add('description', 'Describe your shop and what you stitch');
  else if (desc.length < L.descriptionMin) add('description', `Write at least ${L.descriptionMin} characters`);
  else if (desc.length > L.descriptionMax) add('description', `Use up to ${L.descriptionMax} characters`);

  if (t(input.contactNumber) && !MOBILE.test(t(input.contactNumber))) add('contactNumber', 'Enter a 10-digit mobile number starting with 6–9');
  if (input.experienceYears !== null && (!Number.isInteger(input.experienceYears) || input.experienceYears < 0 || input.experienceYears > L.experienceMax)) {
    add('experienceYears', `Enter whole years from 0 to ${L.experienceMax}`);
  }
  if (input.openingHours) {
    const { open, close } = input.openingHours;
    if (!TIME.test(open) || !TIME.test(close)) add('openingHours', 'Choose the opening and closing time');
    else if (open >= close) add('openingHours', 'Closing time must be after opening time');
  }

  const line = t(input.addressLine);
  if (!line) required && add('addressLine', 'Enter the shop address (building, street)');
  else if (line.length < L.addressMin || line.length > L.addressMax) add('addressLine', `Use ${L.addressMin}–${L.addressMax} characters`);
  for (const [field, label] of [['locality', 'the area or locality'], ['city', 'the city']] as const) {
    const v = t(input[field]);
    if (!v) required && add(field, `Enter ${label}`);
    else if (v.length > L.placeMax) add(field, `Use up to ${L.placeMax} characters`);
  }
  const state = t(input.state);
  if (!state) required && add('state', 'Choose the state');
  else if (states.length && !states.includes(state)) add('state', 'Choose a state from the list');
  const pin = t(input.pinCode);
  if (!pin) required && add('pinCode', 'Enter the PIN code');
  else if (!PIN.test(pin)) add('pinCode', 'Enter a 6-digit PIN code');
  const c = input.coordinates;
  if (c && !(Math.abs(c.latitude) <= 90 && Math.abs(c.longitude) <= 180)) add('coordinates', 'The shop location is not valid');

  if (!input.profileImageId) required && add('profileImageId', 'Add a profile picture');
  if (input.galleryImageIds.length > L.galleryMax) add('galleryImageIds', `Add up to ${L.galleryMax} shop photos`);
  if (new Set(input.galleryImageIds).size !== input.galleryImageIds.length) add('galleryImageIds', 'The same photo is added twice');
  return errors;
}

/** The errors of one step (Next validates only the current step). */
export function stepErrors(step: TailorProfileStep, errors: readonly ApiFieldError[]): ApiFieldError[] {
  if (step === 'review') return [...errors];
  const fields = STEP_FIELDS[step] as readonly string[];
  return errors.filter((e) => fields.includes(e.field));
}

/** The first step with an error, or null. */
export function firstStepWithError(errors: readonly ApiFieldError[]): TailorProfileStep | null {
  for (const s of TAILOR_PROFILE_STEPS) if (s.id !== 'review' && stepErrors(s.id, errors).length) return s.id;
  return null;
}

/** Optional details that help customers choose (shown as "complete your profile"). */
export function missingOptionalDetails(profile: Pick<TailorProfileDto, 'email'>, shop: TailorShopDto): string[] {
  const missing: string[] = [];
  if (!shop.logo) missing.push('Shop logo');
  if (!shop.images.length) missing.push('Shop photos');
  if (!shop.openingHours) missing.push('Opening hours');
  if (shop.experienceYears === null) missing.push('Experience');
  if (!shop.coordinates) missing.push('Shop location on the map');
  if (!shop.contactNumber) missing.push('Shop contact number');
  if (!profile.email) missing.push('Email');
  return missing;
}

/** Profile completeness in percent: required details count 60 %, each optional detail an equal share of the rest. */
export function profileCompletion(profile: Pick<TailorProfileDto, 'email' | 'isProfileComplete'>, shop: TailorShopDto): number {
  const optional = 7;
  const filled = optional - missingOptionalDetails(profile, shop).length;
  return Math.round((profile.isProfileComplete ? 60 : 0) + (40 * filled) / optional);
}

/** E.164 for an Indian 10-digit number. */
export function toE164(mobile: string): string | null {
  const m = mobile.trim();
  return MOBILE.test(m) ? `+91${m}` : null;
}

/** The form input of a saved profile and shop (edit, or resume a draft). */
export function inputOf(profile: TailorProfileDto | null, shop: TailorShopDto | null): TailorProfileInput {
  const base = emptyProfileInput();
  if (!profile) return base;
  return {
    ...base,
    fullName: profile.fullName,
    email: profile.email ?? '',
    gender: profile.gender,
    profileImageId: profile.profileImage?.id ?? null,
    ...(shop
      ? {
          shopName: shop.shopName,
          description: shop.description,
          contactNumber: shop.contactNumber?.replace(/^\+91/, '') ?? '',
          experienceYears: shop.experienceYears,
          openingHours: shop.openingHours,
          addressLine: shop.addressLine,
          locality: shop.locality,
          city: shop.city,
          state: shop.state,
          pinCode: shop.pinCode,
          coordinates: shop.coordinates,
          logoImageId: shop.logo?.id ?? null,
          galleryImageIds: shop.images.map((i) => i.id),
        }
      : {}),
  };
}

/** One line of the shop location for customers, e.g. "Tajganj, Agra". */
export function publicLocation(shop: Pick<TailorShopDto, 'locality' | 'city'>): string {
  return [shop.locality, shop.city].map((v) => v.trim()).filter(Boolean).join(', ');
}

/**
 * The public directory record (tailors/tailors.json) customers see: name, picture, shop,
 * logo, photos, location, experience, hours. Never the email, gender, login mobile or staff.
 * `existing` keeps the marketplace values (rating, reviews, availability, badge, radius).
 */
export function toDirectoryTailor(profile: TailorProfileDto, shop: TailorShopDto, tailorId: string, existing: TailorDto | null, now: string): TailorDto {
  const opening: OpeningHours | null = shop.openingHours;
  return {
    id: tailorId,
    name: profile.fullName,
    specialty: existing?.specialty ?? '',
    experienceYears: shop.experienceYears ?? existing?.experienceYears ?? 0,
    rating: existing?.rating ?? 0,
    reviewCount: existing?.reviewCount ?? 0,
    location: publicLocation(shop),
    coordinates: shop.coordinates ?? existing?.coordinates ?? null,
    serviceRadiusKm: existing?.serviceRadiusKm ?? null,
    imageUrl: profile.profileImage?.url ?? existing?.imageUrl ?? '',
    imageAlt: profile.fullName,
    availability: existing?.availability ?? { status: 'available_today', nextAvailableAt: null },
    contactNumber: shop.contactNumber ?? '',
    ...(existing?.badge ? { badge: existing.badge } : existing ? {} : { badge: 'New' }),
    shopName: shop.shopName,
    shopDescription: shop.description,
    shopLogoUrl: shop.logo?.url ?? null,
    shopImageUrls: shop.images.map((i: ImageRef) => i.url),
    openingHours: opening,
    ...(profile.selfRegistered ? { selfRegistered: true } : {}),
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };
}
