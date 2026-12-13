import { Timestamps } from '../../../models/common.models';
import { GeoPoint, TailorDeliveryArea } from '../../../models/location.models';

/**
 * Tailor models (tailors/tailors.json).
 *
 * The JSON/API record (TailorDto in api.dto.ts) carries raw values only:
 * years of experience, map coordinates and service radius, an availability status
 * and an E.164 phone number. TailorService maps it to `Tailor`, adding the display
 * text the pages show, the "From ₹" price taken from the tailor's stitching prices
 * and the distance from the selected delivery address (never stored).
 */

export type TailorAvailabilityStatus = 'available_today' | 'next_day' | 'this_week' | 'unavailable';

export interface TailorAvailability {
  status: TailorAvailabilityStatus;
  /** ISO 8601 UTC timestamp of the next free slot, when known. */
  nextAvailableAt: string | null;
}

export interface Tailor extends Timestamps {
  id: string;
  name: string;
  specialty: string;
  experienceYears: number;
  rating: number;
  reviewCount: number;
  /** Area, e.g. "Tajganj, Agra". */
  location: string;
  /** Where the tailor works; null when unknown (then no distance is shown). */
  coordinates: GeoPoint | null;
  /** How far from the shop the tailor delivers, in km; null when not limited/unknown. */
  serviceRadiusKm: number | null;
  imageUrl: string;
  imageAlt: string;
  availability: TailorAvailability;
  /** E.164, e.g. "+919000010001". */
  contactNumber: string;
  badge?: string;

  // ---- Public shop profile (from the tailor's registration); missing for tailors without one ----
  shopName?: string | null;
  shopDescription?: string | null;
  /** Image URLs (https, assets, or mock-media:// — show with the mediaUrl pipe). */
  shopLogoUrl?: string | null;
  shopImageUrls?: string[];
  openingHours?: { open: string; close: string } | null;
  /** Mock only: registered on this device (cleared by the dev reset). */
  selfRegistered?: boolean;

  // ---- Added by TailorService (not in the JSON/API record) ----
  /** Cheapest active stitching price in rupees ("From ₹…"); null when the tailor has none. */
  startingPrice: number | null;
  /** e.g. "18+ yrs exp" */
  experienceLabel: string;
  /** Straight-line distance from the selected delivery address in km; null when either location is unknown. */
  distanceKm: number | null;
  /** e.g. "1.2 km away"; empty when the distance is unknown. */
  distanceLabel: string;
  /** Whether the delivery address is within the tailor's service radius. */
  deliveryArea: TailorDeliveryArea;
  /** e.g. "Available Today" */
  availabilityLabel: string;
  /** e.g. "+91 90000 10001" */
  contactLabel: string;
}
