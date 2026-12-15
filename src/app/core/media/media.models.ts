/** What an uploaded image is for (decides the server's size limits and who may see it). */
export type MediaPurpose = 'tailor_profile' | 'shop_logo' | 'shop_gallery' | 'measurement_sheet';

/**
 * An uploaded image (POST /media/images). `url` is what pages display: an https URL from
 * storage (e.g. S3/CloudFront) with the backend; `mock-media://<id>` with the mock, read
 * from the device's image store (MediaUrlPipe resolves both).
 */
export interface MediaImageDto {
  id: string;
  ownerUserId: string;
  purpose: MediaPurpose;
  url: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  width: number | null;
  height: number | null;
  createdAt: string;
  /** Mock only: uploaded by an account created on this device (cleared by the dev reset). */
  selfRegistered?: boolean;
}

/** A reference to an image from a profile or shop record. */
export interface ImageRef {
  id: string;
  url: string;
}

export const MOCK_MEDIA_SCHEME = 'mock-media://';

/** Longest side kept for each purpose (the device shrinks images before uploading). */
export const MEDIA_MAX_SIDE: Record<MediaPurpose, number> = {
  tailor_profile: 512,
  shop_logo: 512,
  shop_gallery: 1280,
  // Handwritten numbers must stay legible.
  measurement_sheet: 2048,
};

/** JPEG quality used when shrinking (sheet photos keep more detail for the handwriting). */
export const MEDIA_JPEG_QUALITY: Record<MediaPurpose, number> = {
  tailor_profile: 0.85,
  shop_logo: 0.85,
  shop_gallery: 0.85,
  measurement_sheet: 0.92,
};
