import { Timestamps } from './common.models';

/**
 * Delivery address and location models.
 *
 * Datasets (linked by ids only):
 * - user/addresses.json             — the signed-in user's saved addresses (future GET /api/v1/me/addresses)
 * - localStorage                    — addresses added or edited on this device and the selected address id
 * - settings/location-settings.json — geolocation and reverse-geocoding settings
 * - tailors/tailors.json            — each tailor's `coordinates` and `serviceRadiusKm`
 *
 * Distances are never stored: they are worked out from the selected delivery
 * address and the tailor's coordinates (geo.utils), and are unknown when either is missing.
 */

/** WGS 84 coordinates in decimal degrees. */
export interface GeoPoint {
  latitude: number;
  longitude: number;
}

export type AddressLabel = 'home' | 'work' | 'other';

/** How the address was created: typed in, or filled from the device location. */
export type AddressSource = 'manual' | 'current_location';

export interface Address extends Timestamps {
  id: string;
  /** Owner; null for an address saved on this device before signing in. */
  userId: string | null;
  label: AddressLabel;
  recipientName: string;
  /** E.164, e.g. "+919999999999". */
  phoneNumber: string;
  /** House / flat no., building. */
  line1: string;
  /** Street, area, locality. */
  line2: string;
  landmark: string;
  city: string;
  state: string;
  postalCode: string;
  /** ISO 3166-1 alpha-2, e.g. "IN". */
  countryCode: string;
  /** Where the address is on the map; null when unknown (then no distances are shown). */
  coordinates: GeoPoint | null;
  /** Accuracy of a device location fix, in metres; null otherwise. */
  coordinatesAccuracyM: number | null;
  source: AddressSource;
  isDefault: boolean;
}

/** What the address form edits. */
export type AddressInput = Omit<Address, 'id' | 'userId' | 'isDefault' | 'createdAt' | 'updatedAt'>;

/** Address fields read from a reverse-geocoding result. Empty strings when unknown. */
export type AddressSuggestion = Pick<Address, 'line1' | 'line2' | 'city' | 'state' | 'postalCode' | 'countryCode'> & {
  /** One-line text of the whole result, e.g. for display before the user confirms. */
  displayName: string;
};

/** Result of asking the device for its location. */
export type GeolocationOutcome =
  | { status: 'ok'; point: GeoPoint; accuracyM: number }
  | { status: GeolocationFailure };

/**
 * - `denied`      — the user (or browser policy) refused location access.
 * - `unavailable` — the device could not get a position (GPS off, no signal).
 * - `timeout`     — no position within the configured time.
 * - `unsupported` — no geolocation in this browser, or the page is not on a secure (https) origin.
 */
export type GeolocationFailure = 'denied' | 'unavailable' | 'timeout' | 'unsupported';

/** State of "use my current location". */
export type LocationDetection =
  | { status: 'idle' }
  | { status: 'locating' }
  | { status: 'found'; point: GeoPoint; accuracyM: number; suggestion: AddressSuggestion | null }
  | { status: GeolocationFailure };

export type ReverseGeocodingProvider = 'none' | 'nominatim';

/** settings/location-settings.json */
export interface LocationSettings {
  /** Ask for the device location automatically when the user has no saved address. */
  autoDetectWhenNoAddress: boolean;
  geolocation: {
    enableHighAccuracy: boolean;
    timeoutMs: number;
    /** How old a cached device position may be. */
    maximumAgeMs: number;
  };
  reverseGeocoding: {
    /** `none` turns address lookup off: the user types the address, the coordinates are kept. */
    provider: ReverseGeocodingProvider;
    endpoint: string;
    /** Preferred language of the returned address, e.g. "en". */
    language: string;
  };
  defaultCountryCode: string;
}

/** Used when settings/location-settings.json cannot be loaded: no third-party lookups. */
export const DEFAULT_LOCATION_SETTINGS: LocationSettings = {
  autoDetectWhenNoAddress: true,
  geolocation: { enableHighAccuracy: true, timeoutMs: 15000, maximumAgeMs: 300000 },
  reverseGeocoding: { provider: 'none', endpoint: '', language: 'en' },
  defaultCountryCode: 'IN',
};

/** Where a tailor is relative to the delivery address. */
export type TailorDeliveryArea = 'inside' | 'outside' | 'unknown';
