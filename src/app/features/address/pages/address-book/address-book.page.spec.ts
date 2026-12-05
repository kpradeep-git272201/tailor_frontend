import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { of } from 'rxjs';
import { NavController } from '@ionic/angular';
import { AddressBookPage } from './address-book.page';
import { AddressService } from '../../../../core/services/address.service';
import { AuthService } from '../../../../core/services/auth.service';
import { GeolocationService } from '../../../../core/services/geolocation.service';
import { MockDataService } from '../../../../core/services/mock-data.service';
import { ReverseGeocodingService } from '../../../../core/services/reverse-geocoding.service';
import { Address, GeolocationOutcome } from '../../../../core/models/location.models';
import { UserProfile } from '../../../../core/models/auth.models';
import { makeAddress } from '../../../../core/testing/mock-checkout';

describe('AddressBookPage', () => {
  let fixture: ComponentFixture<AddressBookPage>;
  let navCtrl: { navigateBack: ReturnType<typeof vi.fn>; back: ReturnType<typeof vi.fn> };
  let geo: { locate: ReturnType<typeof vi.fn>; permission: ReturnType<typeof vi.fn> };
  let geocoder: { reverse: ReturnType<typeof vi.fn> };
  let addresses: AddressService;

  const user = { id: 'usr_1', name: 'Test Customer', mobileNumber: '9999999999', countryCode: '+91' } as UserProfile;
  const home = makeAddress();
  const work = makeAddress({ id: 'addr_work', label: 'work', isDefault: false, line1: 'Office 4, Sky Tower', coordinates: null });

  async function open(query: Record<string, string> = {}, saved: Address[] = [home, work], before?: (s: AddressService) => void) {
    TestBed.resetTestingModule();
    navCtrl = { navigateBack: vi.fn(), back: vi.fn() };
    geo = geo ?? { locate: vi.fn(), permission: vi.fn().mockResolvedValue('prompt') };
    geocoder = geocoder ?? { reverse: vi.fn(() => of(null)) };
    await TestBed.configureTestingModule({
      imports: [AddressBookPage],
      providers: [
        { provide: NavController, useValue: navCtrl },
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap(query) } } },
        { provide: AuthService, useValue: { currentUser: signal(user) } },
        { provide: MockDataService, useValue: { load: (path: string, empty: unknown) => of(path === 'user/addresses.json' ? saved : empty) } },
        { provide: GeolocationService, useValue: geo },
        { provide: ReverseGeocodingService, useValue: geocoder },
      ],
    }).compileComponents();
    addresses = TestBed.inject(AddressService);
    before?.(addresses);
    fixture = TestBed.createComponent(AddressBookPage);
    fixture.detectChanges();
  }

  const el = () => fixture.nativeElement as HTMLElement;
  const text = (sel: string) => el().querySelector(sel)?.textContent?.replace(/\s+/g, ' ').trim();
  const all = (sel: string) => [...el().querySelectorAll(sel)].map((n) => n.textContent?.replace(/\s+/g, ' ').trim());
  const click = (sel: string, i = 0) => {
    (el().querySelectorAll(sel)[i] as HTMLElement).click();
    fixture.detectChanges();
  };
  const type = (name: string, value: string) => {
    const input = el().querySelector<HTMLInputElement>(`[formControlName="${name}"]`)!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };
  const value = (name: string) => el().querySelector<HTMLInputElement>(`[formControlName="${name}"]`)?.value;
  const selectedId = () => {
    let id: string | undefined;
    addresses.selectedAddress$.subscribe((a) => (id = a?.id));
    return id;
  };

  beforeEach(() => {
    localStorage.clear();
    geo = undefined as unknown as typeof geo;
    geocoder = undefined as unknown as typeof geocoder;
  });
  afterEach(() => localStorage.clear());

  it('should list the saved addresses and deliver to the one tapped', async () => {
    await open();
    expect(all('.saved-label')).toEqual(['Home', 'Work']);
    expect(all('.saved-head strong')).toEqual(['Test Customer', 'Test Customer']);
    expect(el().querySelector('.saved-address.selected .saved-line')?.textContent).toBe('Flat 302, Shanti Apartments');
    expect(all('.saved-hint')).toEqual(["No map location: tailor distances can't be shown"]);
    click('.saved-select', 1);
    expect(selectedId()).toBe('addr_work');
    expect(navCtrl.navigateBack).toHaveBeenCalledWith('/bag');
  });

  it('should validate the form and save a new address as the delivery address', async () => {
    await open({}, []);
    expect(text('.empty-title')).toBe('No saved addresses');
    click('.add-btn');
    expect(text('.topbar-title')).toBe('Add Address');
    expect(value('recipientName')).toBe('Test Customer'); // from the profile
    expect(value('phone')).toBe('9999999999');

    type('phone', '12345');
    click('.form-actions .btn-primary');
    expect(all('.field-error')).toEqual([
      'Enter a 10-digit mobile number',
      'Enter the house / flat number and building',
      'Enter the street or area',
      'Enter the city',
      'Enter a 6-digit PIN code',
      'Enter the state',
    ]);
    expect(navCtrl.navigateBack).not.toHaveBeenCalled();

    type('phone', '9876543210');
    type('line1', '7 Park View');
    type('line2', 'Kamla Nagar');
    type('city', 'Agra');
    type('state', 'Uttar Pradesh');
    type('postalCode', '282005');
    click('.chip', 1); // Work
    click('.form-actions .btn-primary');

    let saved: Address | null = null;
    addresses.selectedAddress$.subscribe((a) => (saved = a));
    expect(saved).toMatchObject({
      label: 'work', phoneNumber: '+919876543210', line1: '7 Park View', postalCode: '282005', countryCode: 'IN', coordinates: null, source: 'manual',
    });
    expect(navCtrl.navigateBack).toHaveBeenCalledWith('/bag');
  });

  it('should open an address for editing from the query and save the change', async () => {
    await open({ edit: 'addr_home' });
    expect(text('.topbar-title')).toBe('Edit Address');
    expect(value('line1')).toBe('Flat 302, Shanti Apartments');
    expect(text('.map-location')).toContain('Map location set');
    type('line1', 'Flat 401, Shanti Apartments');
    click('.form-actions .btn-primary');
    let line1: string | undefined;
    addresses.addresses$.subscribe((list) => (line1 = list[0].line1));
    expect(line1).toBe('Flat 401, Shanti Apartments');
  });

  const civilLines = { line1: '', line2: 'Civil Lines', city: 'Agra', state: 'Uttar Pradesh', postalCode: '282002', countryCode: 'IN', displayName: '' };
  const located = (): GeolocationOutcome => ({ status: 'ok', point: { latitude: 27.2062, longitude: 78.0029 }, accuracyM: 24.6 });

  it('should fill the form from the current location', async () => {
    geo = { locate: vi.fn(() => of(located())), permission: vi.fn() };
    geocoder = { reverse: vi.fn(() => of(civilLines)) };
    await open({}, []);
    click('.locate-btn');
    expect(value('line2')).toBe('Civil Lines');
    expect(value('postalCode')).toBe('282002');
    expect(value('line1')).toBe(''); // the house number is left for the user
    expect(text('.map-location span')).toBe('27.20620, 78.00290 · ±25 m');
    expect(text('.locate-message')).toContain('Please check it');
  });

  it('should prefill from the location detected on the bag (?form=new&from=location)', async () => {
    geo = { locate: vi.fn(() => of(located())), permission: vi.fn() };
    geocoder = { reverse: vi.fn(() => of(civilLines)) };
    await open({ form: 'new', from: 'location' }, [], (s) => s.detectCurrentLocation().subscribe());
    expect(text('.topbar-title')).toBe('Add Address');
    expect([value('line2'), value('city'), value('recipientName')]).toEqual(['Civil Lines', 'Agra', 'Test Customer']);
    expect(text('.map-location')).toContain('Map location set');
  });

  it('should explain a denied location and keep the manual form available', async () => {
    geo = { locate: vi.fn(() => of<GeolocationOutcome>({ status: 'denied' })), permission: vi.fn() };
    await open();
    click('.locate-btn');
    expect(text('.locate-message')).toContain('Location access is turned off');
    expect(el().querySelector('.address-form')).toBeNull(); // still on the list
    click('.add-btn');
    expect(el().querySelector('.address-form')).not.toBeNull();
  });

  it('should close the form on Cancel when opened from the list, and leave when opened directly', async () => {
    await open();
    click('.add-btn');
    click('.form-actions .btn-secondary');
    expect(el().querySelector('.address-form')).toBeNull();
    expect(navCtrl.navigateBack).not.toHaveBeenCalled();

    await open({ form: 'new' });
    click('.form-actions .btn-secondary');
    expect(navCtrl.navigateBack).toHaveBeenCalledWith('/bag');
  });

  describe('manage mode (?manage=1, from the Menu)', () => {
    it('should list the addresses with Default, set default, edit and delete actions instead of selecting', async () => {
      await open({ manage: '1' });
      expect(text('.topbar-title')).toBe('Your Addresses');
      expect(el().querySelector('[data-address="addr_home"] .default-badge')).not.toBeNull();
      expect(el().querySelector('[data-address="addr_home"] .set-default-btn')).toBeNull();
      click('[data-address="addr_work"] .set-default-btn');
      expect(text('.list-message')).toBe('Work address is now your default.');
      expect(el().querySelector('[data-address="addr_work"] .default-badge')).not.toBeNull();
      expect(el().querySelector('[data-address="addr_home"] .default-badge')).toBeNull();
      expect(navCtrl.back).not.toHaveBeenCalled();
      expect(navCtrl.navigateBack).not.toHaveBeenCalled();
    });

    it('should delete an address only after confirming', async () => {
      await open({ manage: '1' });
      click('[data-address="addr_work"] .delete-btn');
      expect(el().querySelector('app-confirm-dialog')).not.toBeNull();
      click('app-confirm-dialog .dialog-btn.cancel');
      expect(el().querySelectorAll('[data-address]')).toHaveLength(2);
      click('[data-address="addr_work"] .delete-btn');
      click('app-confirm-dialog .dialog-btn.confirm');
      expect([...el().querySelectorAll<HTMLElement>('[data-address]')].map((a) => a.dataset['address'])).toEqual(['addr_home']);
      expect(text('.list-message')).toBe('Address deleted.');
    });

    it('should stay on the list after saving an edit, and go back to the Menu', async () => {
      await open({ manage: '1' });
      click('[data-address="addr_work"] .edit-btn');
      type('line1', 'Office 5, Sky Tower');
      click('.form-actions .btn-primary');
      expect(el().querySelector('.address-form')).toBeNull();
      expect(text('.list-message')).toBe('Address saved.');
      expect(all('[data-address="addr_work"] .saved-line')[0]).toContain('Office 5');
      click('.back-btn');
      expect(navCtrl.navigateBack).toHaveBeenCalledWith('/account');
    });
  });
});
