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
} from '../../../models/location.models';
import { normalizeAddressInput } from '../utils/address.utils';
import { isValidPoint } from '../../../shared/utils/geo.utils';
import { newUuid } from '../../../shared/utils/id.utils';
import { AuthService } from '../../../core/auth/auth.service';
import { GeolocationService } from './geolocation.service';
import { MockDataService } from '../../../core/mock/mock-data.service';
import { ReverseGeocodingService } from './reverse-geocoding.service';

/** What is kept on the device. */
interface LocalAddressStore {
  /** Addresses added on this device, and edited copies of saved (server) ones. */
  addresses: Address[];
  /** The address the user chose for delivery. */
  selectedId: string | null;
  /** Saved (server) addresses the user deleted on this device. */
  deletedIds: string[];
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
 * - Tailor distances are measured from the delivery address (`deliveryPointimport { Injectable, inject } from '@angular/core';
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
} from '../../../models/location.models';
import { normalizeAddressInput } from '../utils/address.utils';
import { isValidPoint } from '../../../shared/utils/geo.utils';
import { newUuid } from '../../../shared/utils/id.utils';
import { AuthService } from '../../../core/auth/auth.service';
import { GeolocationService } from './geolocation.service';
import { MockDataService } from '../../../core/mock/mock-data.service';
import { ReverseGeocodingService } from './reverse-geocoding.service';

/** What is kept on the device. */
interface LocalAddressStore {
  /** Addresses added on this device, and edited copies of saved (server) ones. */
  addresses: Address[];
  /** The address the user chose for delivery. */
  selectedId: string | null;
  /** Saved (server) addresses the user deleted on this device. */
  deletedIds: string[];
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
).
 * - `deleteAddress()` / `setDefaultAddress()` manage the list (Menu > Your Addresses);
 *   future DELETE /api/v1/me/addresses/{id} and PUT /api/v1/me/addresses/{id}/default.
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
    this.commit({ ...this.local$.value, addresses: [...others, saved], selectedId: saved.id });
    if (clean.source === 'current_location') this.detection$.next({ status: 'idle' });
    return saved;
  }

  /**
   * Deletes an address. When it was the default, the first remaining address
   * becomes the default; when it was selected for delivery, the default is used.
   * Returns false when there is no such address.
   */
  public deleteAddress(id: string): boolean {
    this.ensureLoaded();
    const current = this.currentAddresses();
    const target = current.find((a) => a.id === id);
    if (!target) return false;
    const local = this.local$.value;
    const isServer = !!this.server$.value?.addresses.some((a) => a.id === id);
    let addresses = local.addresses.filter((a) => a.id !== id);
    const remaining = current.filter((a) => a.id !== id);
    if (target.isDefault && remaining.length && !remaining.some((a) => a.isDefault)) {
      const next = { ...remaining[0], isDefault: true, updatedAt: new Date().toISOString() };
      addresses = [...addresses.filter((a) => a.id !== next.id), next];
    }
    this.commit({
      addresses,
      selectedId: local.selectedId === id ? null : local.selectedId,
      deletedIds: isServer ? [...new Set([...local.deletedIds, id])] : local.deletedIds,
    });
    return true;
  }

  /** Makes `id` the default address (and no other). Returns false when there is no such address. */
  public setDefaultAddress(id: string): boolean {
    this.ensureLoaded();
    const current = this.currentAddresses();
    if (!current.some((a) => a.id === id)) return false;
    const now = new Date().toISOString();
    const changed = current.filter((a) => a.isDefault !== (a.id === id)).map((a) => ({ ...a, isDefault: a.id === id, updatedAt: now }));
    const ids = new Set(changed.map((a) => a.id));
    this.commit({ ...this.local$.value, addresses: [...this.local$.value.addresses.filter((a) => !ids.has(a.id)), ...changed] });
    return true;
  }

  /** Removes the addresses `userId` added or edited on this device (account deletion). */
  public clearForUser(userId: string): void {
    this.commit({ addresses: this.local$.value.addresses.filter((a) => a.userId !== userId), selectedId: null, deletedIds: [] });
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
    const deleted = new Set(this.local$.value.deletedIds);
    const serverIds = new Set(server.map((a) => a.id));
    return [
      ...server.filter((a) => !deleted.has(a.id)).map((a) => edits.get(a.id) ?? a),
      ...mine.filter((a) => !serverIds.has(a.id)),
    ];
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
      return {
        addresses,
        selectedId: typeof parsed?.selectedId === 'string' ? parsed.selectedId : null,
        deletedIds: Array.isArray(parsed?.deletedIds) ? parsed.deletedIds.filter((id: unknown) => typeof id === 'string') : [],
      };
    } catch {
      return { addresses: [], selectedId: null, deletedIds: [] };
    }
  }
}
