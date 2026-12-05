import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ReverseGeocodingService } from './reverse-geocoding.service';
import { AddressSuggestion } from '../../../models/location.models';

describe('ReverseGeocodingService', () => {
  let service: ReverseGeocodingService;
  let httpMock: HttpTestingController;
  const point = { latitude: 27.1870004, longitude: 78.012 };
  const nominatim = { provider: 'nominatim' as const, endpoint: 'https://geo.example/reverse', language: 'en' };

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(ReverseGeocodingService);
    httpMock = TestBed.inject(HttpTestingController);
  });
  afterEach(() => httpMock.verify());

  it('should ask Nominatim for the address at the position (coordinates only)', () => {
    let result: AddressSuggestion | null | undefined;
    service.reverse(point, nominatim).subscribe((r) => (result = r));
    const req = httpMock.expectOne((r) => r.url === 'https://geo.example/reverse');
    expect(req.request.method).toBe('GET');
    expect(req.request.params.keys().sort()).toEqual(['accept-language', 'addressdetails', 'format', 'lat', 'lon']);
    expect([req.request.params.get('lat'), req.request.params.get('lon'), req.request.params.get('format')]).toEqual(['27.187000', '78.012000', 'jsonv2']);
    req.flush({ display_name: 'MG Road, Agra', address: { road: 'MG Road', city: 'Agra', state: 'Uttar Pradesh', postcode: '282001', country_code: 'in' } });
    expect(result).toMatchObject({ line2: 'MG Road', city: 'Agra', postalCode: '282001', countryCode: 'IN' });
  });

  it('should emit null when the lookup fails, so the user types the address', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    let result: AddressSuggestion | null | undefined;
    service.reverse(point, nominatim).subscribe((r) => (result = r));
    httpMock.expectOne(() => true).error(new ProgressEvent('offline'));
    expect(result).toBeNull();
    warn.mockRestore();
  });

  it('should not call anything when no provider is configured', () => {
    let result: AddressSuggestion | null | undefined;
    service.reverse(point, { provider: 'none', endpoint: '', language: 'en' }).subscribe((r) => (result = r));
    httpMock.expectNone(() => true);
    expect(result).toBeNull();
  });
});
