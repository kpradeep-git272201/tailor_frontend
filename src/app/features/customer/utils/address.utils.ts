import { Address, AddressInput, AddressSuggestion, GeoPoint } from '../../../models/location.models';
import { isValidPoint } from '../../../shared/utils/geo.utils';

/** Indian PIN code: 6 digits, not starting with 0. */
export const POSTAL_CODE_PATTERN = /^[1-9]\d{5}$/;
/** PIN code leading digits → state name (master data `settings/india-states.json`, `pinPrefixes`). */
export type PinStatePrefixes = Readonly<Record<string, string>>;

/**
 * The state of a complete PIN code: the longest matching prefix wins (e.g. 403 Goa over 40
 * Maharashtra). Null for an incomplete / invalid PIN or an unknown range.
 */
export function stateForPinCode(pin: string, prefixes: PinStatePrefixes): string | null {
  const v = pin.trim();
  if (!POSTAL_CODE_PATTERN.test(v)) return null;
  for (let n = v.length; n >= 2; n--) {
    const state = prefixes[v.slice(0, n)];
    if (state) return state;
  }
  return null;
}

/** Indian mobile number in E.164: +91 and 10 digits starting 6–9. */
export const PHONE_E164_PATTERN = /^\+91[6-9]\d{9}$/;

export type AddressField = 'recipientName' | 'phoneNumber' | 'line1' | 'line2' | 'city' | 'state' | 'postalCode';

const FIELD_LABEL: Record<AddressField, string> = {
  recipientName: 'name',
  phoneNumber: 'phone number',
  line1: 'house / flat',
  line2: 'street / area',
  city: 'city',
  state: 'state',
  postalCode: 'PIN code',
};

/** Fields that are missing or invalid, in form order. Empty for a complete address. */
export function missingAddressFields(address: Pick<Address, AddressField>): AddressField[] {
  const blank = (v: string | null | undefined) => !v || !v.trim();
  const missing: AddressField[] = [];
  if (blank(address.recipientName)) missing.push('recipientName');
  if (!PHONE_E164_PATTERN.test(address.phoneNumber ?? '')) missing.push('phoneNumber');
  if (blank(address.line1)) missing.push('line1');
  if (blank(address.line2)) missing.push('line2');
  if (blank(address.city)) missing.push('city');
  if (blank(address.state)) missing.push('state');
  if (!POSTAL_CODE_PATTERN.test(address.postalCode ?? '')) missing.push('postalCode');
  return missing;
}

export function isAddressComplete(address: Pick<Address, AddressField>): boolean {
  return missingAddressFields(address).length === 0;
}

/** e.g. "name, PIN code" */
export function describeMissingFields(fields: readonly AddressField[]): string {
  return fields.map((f) => FIELD_LABEL[f]).join(', ');
}

/** Address as display lines: "Flat 302, Shanti Apartments", "MG Road, Near …", "Agra, Uttar Pradesh 282002". */
export function formatAddressLines(address: Pick<Address, 'line1' | 'line2' | 'landmark' | 'city' | 'state' | 'postalCode'>): string[] {
  const join = (parts: (string | undefined)[], sep = ', ') => parts.map((p) => p?.trim()).filter(Boolean).join(sep);
  const landmark = address.landmark?.trim() ? `Near ${address.landmark.trim()}` : '';
  return [
    join([address.line1]),
    join([address.line2, landmark]),
    join([join([address.city, address.state]), address.postalCode], ' '),
  ].filter(Boolean);
}

/** One-line address, e.g. for a summary. */
export function formatAddressInline(address: Parameters<typeof formatAddressLines>[0]): string {
  return formatAddressLines(address).join(', ');
}

export const ADDRESS_LABEL_TEXT: Record<Address['label'], string> = { home: 'Home', work: 'Work', other: 'Other' };

/** "+919999999999" → "9999999999" (for the form); other values unchanged. */
export function toLocalPhone(e164: string): string {
  return /^\+91\d{10}$/.test(e164) ? e164.slice(3) : e164;
}

/** "99999 99999" / "9999999999" → "+919999999999"; returns the digits as typed when not 10 digits. */
export function toE164Phone(input: string): string {
  const digits = input.replace(/\D/g, '').replace(/^(91|0)(?=\d{10}$)/, '');
  return digits.length === 10 ? `+91${digits}` : digits;
}

/** A blank form value, optionally prefilled from a location lookup and the device position. */
export function emptyAddressInput(countryCode: string, defaults: Partial<AddressInput> = {}): AddressInput {
  return {
    label: 'home',
    recipientName: '',
    phoneNumber: '',
    line1: '',
    line2: '',
    landmark: '',
    city: '',
    state: '',
    postalCode: '',
    countryCode,
    coordinates: null,
    coordinatesAccuracyM: null,
    source: 'manual',
    ...defaults,
  };
}

/** Trims every text field and drops invalid coordinates. */
export function normalizeAddressInput(input: AddressInput): AddressInput {
  const t = (v: string) => (v ?? '').trim();
  const coordinates = isValidPoint(input.coordinates) ? { latitude: input.coordinates.latitude, longitude: input.coordinates.longitude } : null;
  return {
    ...input,
    recipientName: t(input.recipientName),
    phoneNumber: t(input.phoneNumber),
    line1: t(input.line1),
    line2: t(input.line2),
    landmark: t(input.landmark),
    city: t(input.city),
    state: t(input.state),
    postalCode: t(input.postalCode),
    countryCode: t(input.countryCode).toUpperCase(),
    coordinates,
    coordinatesAccuracyM: coordinates && typeof input.coordinatesAccuracyM === 'number' ? Math.round(input.coordinatesAccuracyM) : null,
  };
}

/** The subset of a Nominatim (OpenStreetMap) `jsonv2` reverse result the app reads. */
export interface NominatimReverseResult {
  display_name?: string;
  address?: Partial<
    Record<
      | 'house_number' | 'building' | 'road' | 'neighbourhood' | 'suburb' | 'quarter' | 'city_district'
      | 'city' | 'town' | 'village' | 'county' | 'state_district' | 'state' | 'postcode' | 'country_code',
      string
    >
  >;
  error?: string;
}

/** Maps a Nominatim reverse result to address fields; null when it holds no address. */
export function fromNominatim(result: NominatimReverseResult | null | undefined): AddressSuggestion | null {
  const a = result?.address;
  if (!result || result.error || !a) return null;
  const unique = (parts: (string | undefined)[]) => [...new Set(parts.map((p) => p?.trim()).filter((p): p is string => !!p))];
  const suggestion: AddressSuggestion = {
    line1: unique([a.house_number, a.building]).join(', '),
    line2: unique([a.road, a.neighbourhood, a.suburb ?? a.quarter ?? a.city_district]).join(', '),
    city: a.city ?? a.town ?? a.village ?? a.state_district ?? a.county ?? '',
    state: a.state ?? '',
    postalCode: (a.postcode ?? '').replace(/\s/g, ''),
    countryCode: (a.country_code ?? '').toUpperCase(),
    displayName: result.display_name ?? '',
  };
  return suggestion.line2 || suggestion.city || suggestion.postalCode ? suggestion : null;
}

/** "27.18700, 78.01200" — shown when a position has no address text yet. */
export function formatCoordinates(point: GeoPoint): string {
  return `${point.latitude.toFixed(5)}, ${point.longitude.toFixed(5)}`;
}
