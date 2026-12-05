import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { GeolocationOutcome, LocationSettings } from '../../../models/location.models';

export type LocationPermission = 'granted' | 'denied' | 'prompt' | 'unknown';

/**
 * GeolocationService — the device position, through the browser Geolocation API
 * (also what the Capacitor web view uses).
 *
 * The position is requested only when `locate()` is called, so the browser asks
 * for permission only when the user needs it. Every failure is returned as a
 * status (never thrown), so pages can show the right message.
 *
 * Native builds: swap the body of `locate()` for @capacitor/geolocation
 * (not installed); the outcome shape stays the same.
 */
@Injectable({
  providedIn: 'root',
})
export class GeolocationService {
  /** Current permission without prompting; `unknown` when the browser cannot tell. */
  public async permission(): Promise<LocationPermission> {
    try {
      const status = await navigator.permissions?.query({ name: 'geolocation' as PermissionName });
      return status?.state ?? 'unknown';
    } catch {
      return 'unknown';
    }
  }

  /** Asks the device for its position once. Emits one outcome and completes. */
  public locate(options: LocationSettings['geolocation']): Observable<GeolocationOutcome> {
    return new Observable<GeolocationOutcome>((subscriber) => {
      const geo = typeof navigator !== 'undefined' ? navigator.geolocation : undefined;
      // Browsers only allow geolocation on secure origins (https, localhost).
      if (!geo || (typeof window !== 'undefined' && window.isSecureContext === false)) {
        subscriber.next({ status: 'unsupported' });
        subscriber.complete();
        return;
      }
      let done = false;
      geo.getCurrentPosition(
        (position) => {
          if (done) return;
          done = true;
          subscriber.next({
            status: 'ok',
            point: { latitude: position.coords.latitude, longitude: position.coords.longitude },
            accuracyM: position.coords.accuracy,
          });
          subscriber.complete();
        },
        (error) => {
          if (done) return;
          done = true;
          const status = error.code === 1 ? 'denied' : error.code === 3 ? 'timeout' : 'unavailable';
          subscriber.next({ status });
          subscriber.complete();
        },
        { enableHighAccuracy: options.enableHighAccuracy, timeout: options.timeoutMs, maximumAge: options.maximumAgeMs }
      );
      return () => {
        done = true;
      };
    });
  }
}
