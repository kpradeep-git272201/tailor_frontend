import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, catchError, map, of, timeout } from 'rxjs';
import { AddressSuggestion, GeoPoint, LocationSettings } from '../../../models/location.models';
import { NominatimReverseResult, fromNominatim } from '../utils/address.utils';

/** Longest wait for an address lookup before the user types the address instead. */
const LOOKUP_TIMEOUT_MS = 8000;

/**
 * ReverseGeocodingService — turns a position into address fields.
 *
 * The provider comes from settings/location-settings.json:
 * - `nominatim` — OpenStreetMap Nominatim (`/reverse?format=jsonv2`). The public
 *   server allows light use only (max 1 request/second, no bulk use); use your
 *   own instance or a commercial geocoder in production.
 * - `none`      — no lookup; the user types the address (the position is still used for distances).
 *
 * Only the coordinates are sent, and only after the user asked to use their location.
 * Any failure emits null, so the address form simply stays for the user to fill.
 * Future API: a backend endpoint (e.g. GET /api/v1/geo/reverse?lat=&lng=) can replace the provider.
 */
@Injectable({
  providedIn: 'root',
})
export class ReverseGeocodingService {
  private readonly http = inject(HttpClient);

  public reverse(point: GeoPoint, settings: LocationSettings['reverseGeocoding']): Observable<AddressSuggestion | null> {
    if (settings.provider !== 'nominatim' || !settings.endpoint) return of(null);
    const params = new HttpParams()
      .set('format', 'jsonv2')
      .set('lat', point.latitude.toFixed(6))
      .set('lon', point.longitude.toFixed(6))
      .set('addressdetails', '1')
      .set('accept-language', settings.language || 'en');
    return this.http.get<NominatimReverseResult>(settings.endpoint, { params }).pipe(
      timeout(LOOKUP_TIMEOUT_MS),
      map((result) => fromNominatim(result)),
      catchError((err) => {
        console.warn('Reverse geocoding failed:', err);
        return of(null);
      })
    );
  }
}
