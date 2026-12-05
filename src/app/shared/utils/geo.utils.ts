import { GeoPoint, TailorDeliveryArea } from '../../models/location.models';

/** Mean Earth radius (IUGG), km. */
const EARTH_RADIUS_KM = 6371.0088;

/** True for finite coordinates within the valid latitude/longitude range. */
export function isValidPoint(point: GeoPoint | null | undefined): point is GeoPoint {
  return (
    !!point &&
    typeof point.latitude === 'number' &&
    typeof point.longitude === 'number' &&
    Number.isFinite(point.latitude) &&
    Number.isFinite(point.longitude) &&
    Math.abs(point.latitude) <= 90 &&
    Math.abs(point.longitude) <= 180
  );
}

/**
 * Great-circle (straight-line) distance between two points in km (haversine formula).
 * Road distance is longer; a routing API is needed for that.
 */
export function distanceKm(from: GeoPoint, to: GeoPoint): number {
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = rad(to.latitude - from.latitude);
  const dLon = rad(to.longitude - from.longitude);
  const a =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(from.latitude)) * Math.cos(rad(to.latitude)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** "850 m away" under 1 km, otherwise "2.4 km away" / "12 km away". */
export function formatDistance(km: number): string {
  if (km < 1) return `${Math.max(10, Math.round((km * 1000) / 10) * 10)} m away`;
  const rounded = km < 10 ? Math.round(km * 10) / 10 : Math.round(km);
  return `${rounded} km away`;
}

/** Distance of a tailor from the delivery location, and whether they deliver there. */
export interface TailorDistance {
  distanceKm: number | null;
  distanceLabel: string;
  deliveryArea: TailorDeliveryArea;
}

/**
 * Works out a tailor's distance from the delivery location. Unknown (null, no
 * label, area `unknown`) when either point is missing or invalid, so the app
 * never shows a guessed distance.
 */
export function tailorDistance(
  tailor: { coordinates: GeoPoint | null; serviceRadiusKm: number | null },
  from: GeoPoint | null
): TailorDistance {
  if (!isValidPoint(from) || !isValidPoint(tailor.coordinates)) {
    return { distanceKm: null, distanceLabel: '', deliveryArea: 'unknown' };
  }
  const km = Math.round(distanceKm(from, tailor.coordinates) * 100) / 100;
  const radius = tailor.serviceRadiusKm;
  const deliveryArea: TailorDeliveryArea =
    typeof radius === 'number' && Number.isFinite(radius) && radius > 0 ? (km <= radius ? 'inside' : 'outside') : 'inside';
  return { distanceKm: km, distanceLabel: formatDistance(km), deliveryArea };
}

/** Sorts by distance, nearest first; tailors without a distance keep their order at the end. */
export function sortByDistance<T extends { distanceKm: number | null }>(items: readonly T[]): T[] {
  return items
    .map((item, index) => ({ item, index }))
    .sort((a, b) => {
      const da = a.item.distanceKm, db = b.item.distanceKm;
      if (da === null || db === null) return (da === null ? 1 : 0) - (db === null ? 1 : 0) || a.index - b.index;
      return da - db || a.index - b.index;
    })
    .map(({ item }) => item);
}
