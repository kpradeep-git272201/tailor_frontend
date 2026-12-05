import { describe, it, expect, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { BehaviorSubject, of } from 'rxjs';
import { NavController } from '@ionic/angular';
import { DeliveryAddressCardComponent } from './delivery-address-card.component';
import { AddressService } from '../../../core/services/address.service';
import { Address, LocationDetection } from '../../../core/models/location.models';
import { makeAddress } from '../../../core/testing/mock-checkout';

describe('DeliveryAddressCardComponent', () => {
  let navCtrl: { navigateForward: ReturnType<typeof vi.fn> };
  let service: {
    selectedAddress$: BehaviorSubject<Address | null>;
    detection: ReturnType<typeof signal<LocationDetection>>;
    autoDetectIfNeeded: ReturnType<typeof vi.fn>;
    detectCurrentLocation: ReturnType<typeof vi.fn>;
  };

  function render(address: Address | null, detection: LocationDetection = { status: 'idle' }, autoDetect = false) {
    TestBed.resetTestingModule();
    navCtrl = { navigateForward: vi.fn() };
    service = {
      selectedAddress$: new BehaviorSubject(address),
      detection: signal(detection),
      autoDetectIfNeeded: vi.fn(),
      detectCurrentLocation: vi.fn(() => of({ status: 'locating' })),
    };
    TestBed.configureTestingModule({
      imports: [DeliveryAddressCardComponent],
      providers: [
        { provide: NavController, useValue: navCtrl },
        { provide: AddressService, useValue: service },
      ],
    });
    const fixture = TestBed.createComponent(DeliveryAddressCardComponent);
    fixture.componentRef.setInput('autoDetect', autoDetect);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    const text = (sel: string) => el.querySelector(sel)?.textContent?.replace(/\s+/g, ' ').trim();
    const click = (sel: string, i = 0) => {
      (el.querySelectorAll(sel)[i] as HTMLElement).click();
      fixture.detectChanges();
    };
    return { fixture, el, text, click };
  }

  it('should show the saved delivery address with Change', () => {
    const { el, text, click } = render(makeAddress());
    expect([text('.address-label'), text('.address-name strong')]).toEqual(['Home', 'Test Customer']);
    expect([...el.querySelectorAll('.address-line')].map((n) => n.textContent?.trim())).toEqual([
      'Flat 302, Shanti Apartments',
      'MG Road, Pratap Pura, Near Collectorate',
      'Agra, Uttar Pradesh 282001',
    ]);
    expect(el.querySelector('.address-alert')).toBeNull();
    click('.address-change');
    expect(navCtrl.navigateForward).toHaveBeenCalledWith(['/addresses']);
  });

  it('should ask to complete an incomplete address, or to set its map location', () => {
    let r = render(makeAddress({ postalCode: '' }));
    expect(r.text('.address-alert')).toBe('Missing: PIN code. Complete address');
    r.click('.address-alert .address-link');
    expect(navCtrl.navigateForward).toHaveBeenCalledWith(['/addresses'], { queryParams: { edit: 'addr_home' } });

    r = render(makeAddress({ coordinates: null }));
    expect(r.text('.address-note')).toContain("distances to tailors can't be shown");
  });

  it('should ask for the current location automatically only where requested', () => {
    render(null, { status: 'idle' }, true);
    expect(service.autoDetectIfNeeded).toHaveBeenCalledTimes(1);
    render(null, { status: 'idle' }, false);
    expect(service.autoDetectIfNeeded).not.toHaveBeenCalled();
  });

  it('should show each location state without an address', () => {
    expect(render(null, { status: 'locating' }).text('.address-status')).toBe('Finding your current location…');

    let r = render(null, { status: 'denied' });
    expect(r.text('.address-alert')).toBe('Location access is turned off. Enter your address to see nearby tailors.');
    r.click('.address-btn.primary');
    expect(navCtrl.navigateForward).toHaveBeenCalledWith(['/addresses'], { queryParams: { form: 'new' } });

    expect(render(null, { status: 'unsupported' }).text('.address-alert')).toContain("Location isn't available");

    r = render(null, { status: 'timeout' });
    expect(r.text('.address-alert')).toContain("We couldn't get your location");
    r.click('.address-btn.primary'); // Try again
    expect(service.detectCurrentLocation).toHaveBeenCalledTimes(1);

    r = render(null, { status: 'idle' });
    expect(r.text('.address-note')).toBe('Add a delivery address to see tailors near you.');
    r.click('.address-btn.primary'); // Use current location
    expect(service.detectCurrentLocation).toHaveBeenCalledTimes(1);
    expect(r.text('.address-privacy')).toContain('used only to fill in your address');
  });

  it('should offer to confirm a detected location', () => {
    const point = { latitude: 27.2, longitude: 78.01 };
    let r = render(null, { status: 'found', point, accuracyM: 20, suggestion: { line1: '', line2: 'Civil Lines', city: 'Agra', state: 'UP', postalCode: '282002', countryCode: 'IN', displayName: 'Civil Lines, Agra' } });
    expect(r.text('.address-detected')).toBe('Current location Civil Lines, Agra');
    r.click('.address-btn.primary');
    expect(navCtrl.navigateForward).toHaveBeenCalledWith(['/addresses'], { queryParams: { form: 'new', from: 'location' } });

    r = render(null, { status: 'found', point, accuracyM: 20, suggestion: null });
    expect(r.text('.address-detected')).toBe('Current location 27.20000, 78.01000');
  });
});
