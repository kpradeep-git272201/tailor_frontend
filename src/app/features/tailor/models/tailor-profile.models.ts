import { ImageRef } from '../../../core/media/media.models';
import { GeoPoint } from '../../../models/location.models';
import { UserProfile } from '../../../core/auth/auth.models';

/**
 * Tailor registration / profile (tailor-profile API). One profile and one shop per user
 * account; the server derives the user from the token, so a user can only read and change
 * their own. Images are referenced by id + URL (MediaApi), never embedded.
 *
 * Statuses:
 * - NOT_STARTED — no profile yet (GET returns status only);
 * - IN_PROGRESS — draft saved, not submitted (the TAILOR role is not granted yet);
 * - SUBMITTED / REJECTED — reserved for a future verification step (not used: no approval process exists);
 * - COMPLETED — every required field saved; the TAILOR role and the tailor account exist.
 */
export type TailorProfileStatus = 'NOT_STARTED' | 'IN_PROGRESS' | 'SUBMITTED' | 'COMPLETED' | 'REJECTED';

export type TailorGender = 'male' | 'female' | 'other' | 'prefer_not_to_say';

/** Registration steps (1-based in the UI). */
export type TailorProfileStep = 'personal' | 'shop' | 'address' | 'photos' | 'review';

export interface OpeningHours {
  /** "HH:mm" */
  open: string;
  close: string;
}

/** tailor/profiles.json — private account-level details. */
export interface TailorProfileDto {
  id: string;
  userId: string;
  /** Set once the profile is completed (the tailor account / directory id). */
  tailorId: string | null;
  shopId: string;
  fullName: string;
  /** From the login (read-only). */
  mobileNumber: string;
  countryCode: string;
  email: string | null;
  gender: TailorGender | null;
  profileImage: ImageRef | null;
  profileStatus: TailorProfileStatus;
  isProfileComplete: boolean;
  /** Where the user left the registration. */
  currentStep: TailorProfileStep;
  submittedAt: string | null;
  createdAt: string;
  updatedAt: string;
  /** Mock only: created on this device (cleared by the dev reset). */
  selfRegistered?: boolean;
}

/** tailor/shops.json — the shop (mostly public). */
export interface TailorShopDto {
  id: string;
  profileId: string;
  tailorId: string | null;
  shopName: string;
  description: string;
  logo: ImageRef | null;
  images: ImageRef[];
  addressLine: string;
  locality: string;
  city: string;
  state: string;
  pinCode: string;
  coordinates: GeoPoint | null;
  /** E.164; null = not given. */
  contactNumber: string | null;
  experienceYears: number | null;
  openingHours: OpeningHours | null;
  createdAt: string;
  updatedAt: string;
  selfRegistered?: boolean;
}

/** GET /tailor-profile/me */
export interface TailorProfileStateDto {
  status: TailorProfileStatus;
  profile: TailorProfileDto | null;
  shop: TailorShopDto | null;
}

/** The form payload (draft save, submit and edit). Image fields carry uploaded image ids. */
export interface TailorProfileInput {
  fullName: string;
  email: string;
  gender: TailorGender | null;
  shopName: string;
  description: string;
  contactNumber: string;
  experienceYears: number | null;
  openingHours: OpeningHours | null;
  addressLine: string;
  locality: string;
  city: string;
  state: string;
  pinCode: string;
  coordinates: GeoPoint | null;
  profileImageId: string | null;
  logoImageId: string | null;
  galleryImageIds: string[];
}

/** PUT /tailor-profile/me/draft */
export interface SaveTailorDraftRequest {
  input: TailorProfileInput;
  currentStep: TailorProfileStep;
}

/** POST /tailor-profile/me/submit → the completed profile and the user with the TAILOR role. */
export interface TailorProfileSubmitResult extends TailorProfileStateDto {
  user: UserProfile;
}
