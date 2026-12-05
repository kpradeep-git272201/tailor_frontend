import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { of } from 'rxjs';
import { NavController } from '@ionic/angular';
import { DeliveryAddressPickerComponent } from './delivery-address-picker.component';
import { DeliveryAddressCardComponent } from '../delivery-address-card/delivery-address-card.component';
import { AddressService } from '../../services/address.service';
import { GeolocationService } from '../../services/geolocation.service';
import { ReverseGeocodingService } from '../../services/reverse-geocoding.service';
import { AuthService } from '../../../../core/auth/auth.service';
import { MockDataService } from '../../../../core/mock/mock-data.service';
import { UserProfile } from '../../../../core/auth/auth.models';
import { makeAddress } from '../../../../testing/mock-checkout';

/** Home header picker and Shopping Bag card side by side, sharing one AddressService. */
@Component({
  standalone: true,
  imports: [DeliveryAddressPickerComponent, DeliveryAddressCardComponent],
  template: `<app-delivery-address-picker /><app-delivery-address-card />`,
})
class HostComponent {}

describe('DeliveryAddressPickerComponent', () => {
  const testUser = { id: 'usr_1', name: 'Test Customer', mobileNumber: '9999999999', countryCode: '+91' } as UserProfile;
  const home = makeAddress();
  const work = makeAddress({
    id: 'addr_work',
    label: 'work',
    isDefault: false,
    recipientName: 'Office Desk',
    line1: 'Tower B, 14th Floor, Cyber Greens Business Park Extension Wing',
    line2: 'Sector 24, DLF Phase 3, Near the Very Long Named Metro Station Gate 2',
    landmark: '',
    city: 'Gurugram',
    state: 'Haryana',
    postalCode: '122002',
  });
  const point = { latitude: 27.18, longitude: 78.01 };
  const suggestion = { line1: '', line2: 'Taj Ganj', city: 'Agra', state: 'Uttar Pradesh', postalCode: '282001', countryCode: 'IN', displayName: 'Taj Ganj, Agra, Uttar Pradesh 282001' };

  let navCtrl: { navigateForward: ReturnType<typeof vi.fn> };
  let geo: { locate: ReturnType<typeof vi.fn>; permission: ReturnType<typeof vi.fn> };
  let geocoder: { reverse: ReturnType<typeof vi.fn> };

  async function render(saved: unknown[], permission = 'prompt', locate: unknown = { status: 'ok', point, accuracyM: 20 }) {
    TestBed.resetTestingModule();
    navCtrl = { navigateForward: vi.fn() };
    geo = { locate: vi.fn(() => of(locate)), permission: vi.fn().mockResolvedValue(permission) };
    geocoder = { reverse: vi.fn(() => of(suggestion)) };
    const files: Record<string, unknown> = {
      'user/addresses.json': saved,
      'settings/location-settings.json': { autoDetectWhenNoAddress: true },
    };
    TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: [
        { provide: NavController, useValue: navCtrl },
        { provide: AuthService, useValue: { currentUser: signal(testUser) } },
        { provide: MockDataService, useValue: { load: vi.fn((path: string, empty: unknown) => of(files[path] ?? empty)) } },
        { provide: GeolocationService, useValue: geo },
        { provide: ReverseGeocodingService, useValue: geocoder },
      ],
    });
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    const text = (sel: string) => el.querySelector(sel)?.textContent?.replace(/\s+/g, ' ').trim();
    const click = (sel: string, i = 0) => {
      (el.querySelectorAll(sel)[i] as HTMLElement).click();
      fixture.detectChanges();
    };
    return { fixture, el, text, click, service: TestBed.inject(AddressService) };
  }

  beforeEach(() => localStorage.clear());
  afterEach(() => localStorage.clear());

  it('should show the selected address on one line with its label, and the full address in the panel', async () => {
    const { el, text, click } = await render([home, work]);
    expect(text('.picker-label')).toBe('Home');
    expect(text('.picker-summary')).toBe('Flat 302, Shanti Apartments, MG Road, Pratap Pura, Near Collectorate, Agra, Uttar Pradesh 282001');
    expect(el.querySelector('.picker-panel')).toBeNull();
    expect(geo.locate).not.toHaveBeenCalled();

    click('.picker-trigger');
    expect(el.querySelector('.picker-trigger')?.getAttribute('aria-expanded')).toBe('true');
    const items = el.querySelectorAll('.panel-address');
    expect(items.length).toBe(2);
    expect(items[0].classList).toContain('selected');
    expect([...items[1].querySelectorAll('.panel-line')].map((n) => n.textContent?.trim())).toEqual([
      'Tower B, 14th Floor, Cyber Greens Business Park Extension Wing',
      'Sector 24, DLF Phase 3, Near the Very Long Named Metro Station Gate 2',
      'Gurugram, Haryana 122002',
    ]);
  });

  it('should switch the delivery address and show it on the Shopping Bag card as well', async () => {
    const { el, text, click, service, fixture } = await render([home, work]);
    click('.picker-trigger');
    click('.panel-address[data-address="addr_work"]');
    expect(el.querySelector('.picker-panel')).toBeNull();
    expect(text('.picker-label')).toBe('Work');
    expect(text('.picker-summary')).toContain('Tower B, 14th Floor');
    expect(text('.address-name strong')).toBe('Office Desk');
    expect(JSON.parse(localStorage.getItem(AddressService.STORAGE_KEY)!).selectedId).toBe('addr_work');

    // A change made elsewhere (the address page opened from the Bag) shows in the header too.
    service.selectAddress('addr_home');
    fixture.detectChanges();
    expect(text('.picker-label')).toBe('Home');
    expect(text('.address-name strong')).toBe('Test Customer');
  });

  it('should link to adding and managing addresses', async () => {
    const { click } = await render([home]);
    click('.picker-trigger');
    click('.panel-btn', 0);
    expect(navCtrl.navigateForward).toHaveBeenLastCalledWith(['/addresses'], { queryParams: { form: 'new' } });
    click('.picker-trigger');
    click('.panel-btn', 1);
    expect(navCtrl.navigateForward).toHaveBeenLastCalledWith(['/addresses'], undefined);
  });

  it('should use the current location when there is no saved address', async () => {
    const { text, click } = await render([]);
    expect(geo.locate).toHaveBeenCalledTimes(1);
    expect(geocoder.reverse).toHaveBeenCalledWith(point, expect.anything());
    expect(text('.picker-label')).toBeUndefined();
    expect(text('.picker-summary')).toBe('Taj Ganj, Agra, Uttar Pradesh 282001');
    click('.picker-trigger');
    expect(text('.panel-detected')).toContain('Taj Ganj, Agra');
    click('.panel-btn.primary');
    expect(navCtrl.navigateForward).toHaveBeenCalledWith(['/addresses'], { queryParams: { form: 'new', from: 'location' } });
  });

  it('should not ask for the location after the permission was denied', async () => {
    const { text, click } = await render([], 'denied');
    expect(geo.locate).not.toHaveBeenCalled();
    expect(text('.picker-summary')).toBe('Set delivery address');
    click('.picker-trigger');
    expect(text('.panel-alert')).toContain('Location access is turned off');
    click('.panel-btn.primary');
    expect(navCtrl.navigateForward).toHaveBeenCalledWith(['/addresses'], { queryParams: { form: 'new' } });
  });

  it('should offer a retry when the location is unavailable', async () => {
    const { text, click } = await render([], 'prompt', { status: 'unavailable' });
    expect(text('.picker-summary')).toBe('Set delivery address');
    click('.picker-trigger');
    expect(text('.panel-alert')).toContain("couldn't get your location");
    click('.panel-btn.primary');
    expect(geo.locate).toHaveBeenCalledTimes(2);
  });

  it('should close the panel with Escape or the backdrop', async () => {
    const { el, click, fixture } = await render([home]);
    click('.picker-trigger');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();
    expect(el.querySelector('.picker-panel')).toBeNull();
    click('.picker-trigger');
    click('.picker-backdrop');
    expect(el.querySelector('.picker-panel')).toBeNull();
  });
});
