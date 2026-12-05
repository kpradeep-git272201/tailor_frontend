import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { of } from 'rxjs';
import { AddressService } from './address.service';
import { AuthService } from '../../../core/auth/auth.service';
import { GeolocationService } from './geolocation.service';
import { MockDataService } from '../../../core/mock/mock-data.service';
import { ReverseGeocodingService } from './reverse-geocoding.service';
import { Address, GeolocationOutcome, GeoPoint } from '../../../models/location.models';
import { UserProfile } from '../../../core/auth/auth.models';
import { makeAddress } from '../../../testing/mock-checkout';
import { emptyAddressInput } from '../utils/address.utils';

describe('AddressService', () => {
  let service: AddressService;
  let user: ReturnType<typeof signal<UserProfile | null>>;
  let geo: { locate: ReturnType<typeof vi.fn>; permission: ReturnType<typeof vi.fn> };
  let geocoder: { reverse: ReturnType<typeof vi.fn> };
  let load: ReturnType<typeof vi.fn>;

  const testUser = { id: 'usr_1', name: 'Test Customer', mobileNumber: '9999999999', countryCode: '+91' } as UserProfile;
  const home = makeAddress();
  const work = makeAddress({ id: 'addr_work', label: 'work', isDefault: false, coordinates: null, line1: 'Office 4' });
  const someoneElse = makeAddress({ id: 'addr_other', userId: 'usr_2' });
  const settings = {
    autoDetectWhenNoAddress: true,
    reverseGeocoding: { provider: 'nominatim', endpoint: 'https://geo.example/reverse', language: 'en' },
  };
  const files: Record<string, unknown> = {
    'user/addresses.json': [home, work, someoneElse],
    'settings/location-settings.json': settings,
  };

  function create(signedIn: UserProfile | null = testUser) {
    TestBed.resetTestingModule();
    user = signal(signedIn);
    geo = { locate: vi.fn(), permission: vi.fn().mockResolvedValue('prompt') };
    geocoder = { reverse: vi.fn() };
    load = vi.fn((path: string, empty: unknown) => of(files[path] ?? empty));
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: { currentUser: user } },
        { provide: MockDataService, useValue: { load } },
        { provide: GeolocationService, useValue: geo },
        { provide: ReverseGeocodingService, useValue: geocoder },
      ],
    });
    service = TestBed.inject(AddressService);
  }

  function latest<T>(source: { subscribe: (fn: (v: T) => void) => unknown }): T {
    let value!: T;
    source.subscribe((v: T) => (value = v));
    return value;
  }

  beforeEach(() => {
    localStorage.clear();
    create();
  });
  afterEach(() => localStorage.clear());

  it('should load the signed-in user’s saved addresses and deliver to the default one', () => {
    expect(latest<Address[]>(service.addresses$).map((a) => a.id)).toEqual(['addr_home', 'addr_work']);
    expect(latest<Address | null>(service.selectedAddress$)?.id).toBe('addr_home');
    expect(latest<GeoPoint | null>(service.deliveryPoint$)).toEqual({ latitude: 27.187, longitude: 78.012 });
  });

  it('should have no address (and load nothing) without a signed-in user', () => {
    create(null);
    expect(latest<Address[]>(service.addresses$)).toEqual([]);
    expect(latest<Address | null>(service.selectedAddress$)).toBeNull();
    expect(latest<GeoPoint | null>(service.deliveryPoint$)).toBeNull();
    expect(load).not.toHaveBeenCalledWith('user/addresses.json', expect.anything());
  });

  it('should switch the delivery address, with no distance reference for an address without coordinates', () => {
    service.selectAddress('addr_work');
    expect(latest<Address | null>(service.selectedAddress$)?.id).toBe('addr_work');
    expect(latest<GeoPoint | null>(service.deliveryPoint$)).toBeNull();
    expect(JSON.parse(localStorage.getItem(AddressService.STORAGE_KEY)!).selectedId).toBe('addr_work');
  });

  it('should save a new address, select it and keep it after a restart', () => {
    const saved = service.saveAddress({
      ...emptyAddressInput('IN'),
      label: 'other', recipientName: ' Asha ', phoneNumber: '+919876543210', line1: '7 Park View', line2: 'Kamla Nagar',
      city: 'Agra', state: 'Uttar Pradesh', postalCode: '282005', coordinates: { latitude: 27.2185, longitude: 78.02 },
    });
    expect(saved).toMatchObject({ id: expect.stringMatching(/^addr_/), userId: 'usr_1', recipientName: 'Asha', isDefault: false });
    expect(latest<Address | null>(service.selectedAddress$)?.id).toBe(saved.id);

    create();
    expect(latest<Address[]>(service.addresses$).map((a) => a.id)).toEqual(['addr_home', 'addr_work', saved.id]);
    expect(latest<Address | null>(service.selectedAddress$)?.id).toBe(saved.id);
  });

  it('should keep an edited saved address in place, with the changes', () => {
    service.saveAddress({ ...home, line1: 'Flat 401, Shanti Apartments' }, 'addr_home');
    const list = latest<Address[]>(service.addresses$);
    expect(list.map((a) => a.id)).toEqual(['addr_home', 'addr_work']);
    expect(list[0]).toMatchObject({ line1: 'Flat 401, Shanti Apartments', createdAt: home.createdAt });
    expect(list[0].updatedAt).not.toBe(home.updatedAt);
  });

  it('should find the current location and the address there', () => {
    const point = { latitude: 27.2, longitude: 78.01 };
    const suggestion = { line1: '', line2: 'Civil Lines', city: 'Agra', state: 'Uttar Pradesh', postalCode: '282002', countryCode: 'IN', displayName: 'Civil Lines, Agra' };
    geo.locate.mockReturnValue(of<GeolocationOutcome>({ status: 'ok', point, accuracyM: 25 }));
    geocoder.reverse.mockReturnValue(of(suggestion));
    let result: unknown;
    service.detectCurrentLocation().subscribe((d) => (result = d));
    expect(result).toEqual({ status: 'found', point, accuracyM: 25, suggestion });
    expect(service.detection()).toEqual(result);
    expect(geocoder.reverse).toHaveBeenCalledWith(point, expect.objectContaining({ provider: 'nominatim', endpoint: 'https://geo.example/reverse' }));
    expect(geo.locate).toHaveBeenCalledWith(expect.objectContaining({ timeoutMs: 15000 })); // default merged in
  });

  it('should report a denied or unavailable location without looking anything up', () => {
    geo.locate.mockReturnValue(of<GeolocationOutcome>({ status: 'denied' }));
    service.detectCurrentLocation().subscribe();
    expect(service.detection()).toEqual({ status: 'denied' });
    geo.locate.mockReturnValue(of<GeolocationOutcome>({ status: 'unavailable' }));
    service.detectCurrentLocation().subscribe();
    expect(service.detection()).toEqual({ status: 'unavailable' });
    expect(geocoder.reverse).not.toHaveBeenCalled();
  });

  it('should ask for the location automatically only when there is no saved address, once', async () => {
    service.autoDetectIfNeeded(); // has addresses
    await Promise.resolve();
    expect(geo.permission).not.toHaveBeenCalled();

    create(null);
    geo.locate.mockReturnValue(of<GeolocationOutcome>({ status: 'unavailable' }));
    service.autoDetectIfNeeded();
    service.autoDetectIfNeeded();
    await vi.waitFor(() => expect(geo.locate).toHaveBeenCalledTimes(1));
    expect(service.detection()).toEqual({ status: 'unavailable' });
  });

  it('should not prompt again when location access was already denied', async () => {
    create(null);
    geo.permission.mockResolvedValue('denied');
    service.autoDetectIfNeeded();
    await vi.waitFor(() => expect(service.detection()).toEqual({ status: 'denied' }));
    expect(geo.locate).not.toHaveBeenCalled();
  });

  it('should prefill a new address with the user’s name and phone', () => {
    expect(service.profileDefaults()).toEqual({ recipientName: 'Test Customer', phoneNumber: '+919999999999' });
    create(null);
    expect(service.profileDefaults()).toEqual({ recipientName: '', phoneNumber: '' });
  });

  describe('managing the list (Menu > Your Addresses)', () => {
    const ids = () => latest<Address[]>(service.addresses$).map((a) => a.id);
    const defaults = () => latest<Address[]>(service.addresses$).filter((a) => a.isDefault).map((a) => a.id);

    it('should make another address the only default, and keep it after reload', () => {
      expect(service.setDefaultAddress('addr_work')).toBe(true);
      expect(defaults()).toEqual(['addr_work']);
      create();
      expect(defaults()).toEqual(['addr_work']);
      expect(service.setDefaultAddress('addr_missing')).toBe(false);
    });

    it('should delete a server address for good and pass the default on', () => {
      service.selectAddress('addr_home');
      expect(service.deleteAddress('addr_home')).toBe(true);
      expect(ids()).toEqual(['addr_work']);
      expect(defaults()).toEqual(['addr_work']);
      expect(latest<Address | null>(service.selectedAddress$)?.id).toBe('addr_work');
      create(); // the server still returns addr_home: it stays deleted
      expect(ids()).toEqual(['addr_work']);
      expect(service.deleteAddress('addr_home')).toBe(false);
    });

    it('should delete an address added on this device', () => {
      const added = service.saveAddress({ ...emptyAddressInput('IN'), recipientName: 'A', phoneNumber: '+919999999999', line1: 'x', line2: 'y', city: 'c', state: 's', postalCode: '282001' });
      expect(service.deleteAddress(added.id)).toBe(true);
      expect(ids()).toEqual(['addr_home', 'addr_work']);
    });

    it('should forget local changes of a user on account deletion', () => {
      service.deleteAddress('addr_work');
      service.clearForUser('usr_1');
      expect(ids()).toEqual(['addr_home', 'addr_work']);
    });
  });
});
