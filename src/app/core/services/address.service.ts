import { Injectable, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  BehaviorSubject,
  Observable,
  combineLatest,
  defer,
  distinctUntilChanged,
  filter,
  from,
  map,
  of,
  switchMap,
  take,
  tap,
} from 'rxjs';
import {
  Address,
  AddressInput,
  DEFAULT_LOCATION_SETTINGS,
  GeoPoint,
  LocationDetection,
  LocationSettings,
} from '../models/location.models';
import { normalizeAddressInput } from '../utils/address.utils';
import { isValidPoint } from '../utils/geo.utils';
import { newUuid } from '../utils/id.utils';
import { AuthService } from './auth.service';
import { GeolocationService } from './geolocation.service';
import { MockDataService } from './mock-data.service';
import { ReverseGeocodingService } from './reverse-geocoding.service';

/** What is kept on the device. */
interface LocalAddressStore {
  /** Addresses added on this device, and edited copies of saved (server) ones. */
  addresses: Address[];
  /** The address the user chose for delivery. */
  selectedId: string | null;
}

interface AddressBook {
  addresses: Address[];
  selected: Address | null;
}

/**
 * AddressService — the user's delivery addresses and the selected delivery location.
 *
 * - Saved addresses: user/addresses.json (the signed-in user's, future
 *   GET /api/v1/me/addresses) merged with addresses added or edited on this
 *   device (localStorage; future POST/PUT /api/v1/me/addresses).
 * - The delivery address is the one the user selected, else their default, else the first.
 * - `detectCurrentLocation()` asks for the device position (only when called)
 *   and looks up the address for it; the result prefills the address form and is
 *   never saved without the user confirming it.
 * - Tailor distances are measured from the delivery address (`deliveryPoint$`).
 */
@Injectable({
  providedIn: 'root',
})
export class AddressService {
  public static readonly STORAGE_KEY = 'tailor_app_addresses';

  private readonly auth = inject(AuthService);
  private readonly mockData = inject(MockDataService);
  private readonly geolocation = inject(GeolocationService);
  private readonly geocoder = inject(ReverseGeocodingService);
  private readonly addressesPath = 'user/addresses.json';
  private readonly settingsPath = 'settings/location-settings.json';

  /** Saved addresses of `userId` once loaded; null while loading. */
  private readonly server$ = new BehaviorSubject<{ userId: string | null; addresses: Address[] } | null>(null);
  private readonly local$ = new BehaviorSubject<LocalAddressStore>(this.readStorage());
  private readonly detection$ = new BehaviorSubject<LocationDetection>({ status: 'idle' });
  private loadedFor: string | null | undefined;
  private autoDetectChecked = false;

  /** State of "use my current location". */
  public readonly detection = toSignal(this.detection$, { requireSync: true });

  private readonly book$: Observable<AddressBook> = defer(() => {
    this.ensureLoaded();
    return combineLatest([this.server$.pipe(filter((s) => s !== null)), this.local$]);
  }).pipe(
    map(([server, local]) => {
      const addresses = this.merge(server!.addresses, local.addresses, server!.userId);
      const selected =
        addresses.find((a) => a.id === local.selectedId) ?? addresses.find((a) => a.isDefault) ?? addresses[0] ?? null;
      return { addresses, selected };
    })
  );

  /** Saved addresses (emits once loaded, then on every change). */
  public readonly addresses$: Observable<Address[]> = this.book$.pipe(map((b) => b.addresses));

  /** The delivery address; null when the user has none. */
  public readonly selectedAddress$: Observable<Address | null> = this.book$.pipe(
    map((b) => b.selected),
    distinctUntilChanged()
  );

  /** Coordinates of the delivery address: the reference point for tailor distances. */
  public readonly deliveryPoint$: Observable<GeoPoint | null> = this.selectedAddress$.pipe(
    map((a) => (isValidPoint(a?.coordinates) ? a!.coordinates : null)),
    distinctUntilChanged((a, b) => a?.latitude === b?.latitude && a?.longitude === b?.longitude)
  );

  public getAddress(id: string): Observable<Address | null> {
    return this.addresses$.pipe(map((list) => list.find((a) => a.id === id) ?? null));
  }

  /** settings/location-settings.json merged over safe defaults. */
  public getSettings(): Observable<LocationSettings> {
    return this.mockData.load<Partial<LocationSettings>>(this.settingsPath, {}).pipe(
      map((s) => ({
        ...DEFAULT_LOCATION_SETTINGS,
        ...s,
        geolocation: { ...DEFAULT_LOCATION_SETTINGS.geolocation, ...s.geolocation },
        reverseGeocoding: { ...DEFAULT_LOCATION_SETTINGS.reverseGeocoding, ...s.reverseGeocoding },
      }))
    );
  }

  /** Makes `id` the delivery address. */
  public selectAddress(id: string): void {
    this.commit({ ...this.local$.value, selectedId: id });
  }

  /**
   * Saves a new address (no `id`) or changes a saved one, and selects it for delivery.
   * Returns the saved address.
   */
  public saveAddress(input: AddressInput, id?: string): Address {
    this.ensureLoaded();
    const now = new Date().toISOString();
    const clean = normalizeAddressInput(input);
    const existing = id ? this.currentAddresses().find((a) => a.id === id) : undefined;
    const saved: Address = existing
      ? { ...existing, ...clean, updatedAt: now }
      : {
          ...clean,
          // An id not loaded yet is kept, so the edit still replaces that saved address once it loads.
          id: id ?? `addr_${newUuid()}`,
          userId: this.userId(),
          isDefault: this.currentAddresses().length === 0,
          createdAt: now,
          updatedAt: now,
        };
    const others = this.local$.value.addresses.filter((a) => a.id !== saved.id);
    this.commit({ addresses: [...others, saved], selectedId: saved.id });
    if (clean.source === 'current_location') this.detection$.next({ status: 'idle' });
    return saved;
  }

  /**
   * Asks the device for its position and looks up the address there.
   * Emits the final detection state (also kept in `detection`).
   */
  public detectCurrentLocation(): Observable<LocationDetection> {
    return this.getSettings().pipe(
      take(1),
      tap(() => this.detection$.next({ status: 'locating' })),
      switchMap((settings) =>
        this.geolocation.locate(settings.geolocation).pipe(
          switchMap((outcome): Observable<LocationDetection> => {
            if (outcome.status !== 'ok') return of({ status: outcome.status });
            return this.geocoder.reverse(outcome.point, settings.reverseGeocoding).pipe(
              map((suggestion) => ({ status: 'found' as const, point: outcome.point, accuracyM: outcome.accuracyM, suggestion }))
            );
          })
        )
      ),
      tap((result) => this.detection$.next(result))
    );
  }

  /**
   * When the user has no saved address: asks for the current location once per
   * session (if the settings allow it). Does not prompt again after a denial.
   */
  public autoDetectIfNeeded(): void {
    if (this.autoDetectChecked) return;
    this.autoDetectChecked = true;
    combineLatest([this.addresses$.pipe(take(1)), this.getSettings().pipe(take(1))])
      .pipe(
        filter(([addresses, settings]) => !addresses.length && settings.autoDetectWhenNoAddress && this.detection().status === 'idle'),
        switchMap(() => from(this.geolocation.permission())),
        switchMap((permission) => {
          if (permission !== 'denied') return this.detectCurrentLocation();
          this.detection$.next({ status: 'denied' });
          return of(null);
        })
      )
      .subscribe();
  }

  /** Name and phone of the signed-in user, to prefill a new address. */
  public profileDefaults(): Pick<AddressInput, 'recipientName' | 'phoneNumber'> {
    const user = this.auth.currentUser();
    const digits = user?.mobileNumber?.replace(/\D/g, '') ?? '';
    return {
      recipientName: user?.name ?? '',
      phoneNumber: digits.length === 10 ? `${user?.countryCode ?? '+91'}${digits}` : '',
    };
  }

  private userId(): string | null {
    return this.auth.currentUser()?.id ?? null;
  }

  /** Loads the saved addresses of the current user (again after a user change). */
  private ensureLoaded(): void {
    const userId = this.userId();
    if (this.loadedFor === userId && this.server$.value) return;
    this.loadedFor = userId;
    if (!userId) {
      this.server$.next({ userId, addresses: [] });
      return;
    }
    this.server$.next(null);
    this.mockData.load<Address[]>(this.addressesPath, []).subscribe((list) => {
      if (this.loadedFor !== userId) return;
      this.server$.next({ userId, addresses: (Array.isArray(list) ? list : []).filter((a) => a?.userId === userId) });
    });
  }

  /** Saved addresses with local edits applied, then addresses added on this device. */
  private merge(server: Address[], local: Address[], userId: string | null): Address[] {
    const mine = local.filter((a) => a.userId === userId || a.userId === null);
    const edits = new Map(mine.map((a) => [a.id, a]));
    const serverIds = new Set(server.map((a) => a.id));
    return [...server.map((a) => edits.get(a.id) ?? a), ...mine.filter((a) => !serverIds.has(a.id))];
  }

  private currentAddresses(): Address[] {
    const server = this.server$.value;
    return this.merge(server?.addresses ?? [], this.local$.value.addresses, server?.userId ?? this.userId());
  }

  private commit(store: LocalAddressStore): void {
    this.local$.next(store);
    try {
      localStorage.setItem(AddressService.STORAGE_KEY, JSON.stringify(store));
    } catch {
      // Storage unavailable: the address still works for this session.
    }
  }

  private readStorage(): LocalAddressStore {
    try {
      const parsed = JSON.parse(localStorage.getItem(AddressService.STORAGE_KEY) ?? 'null');
      const addresses = Array.isArray(parsed?.addresses)
        ? parsed.addresses.filter((a: Partial<Address> | null): a is Address => !!a && typeof a.id === 'string' && typeof a.line1 === 'string')
        : [];
      return { addresses, selectedId: typeof parsed?.selectedId === 'string' ? parsed.selectedId : null };
    } catch {
      return { addresses: [], selectedId: null };
    }
  }
}
