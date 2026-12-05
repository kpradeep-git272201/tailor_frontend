import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TailorService } from './tailor.service';
import { Tailor } from '../models/tailor.models';
import { TailorPricing } from '../../shopping-bag/models/bag-pricing.models';
import { makePricingDto, makeTailorDto } from '../../../testing/mock-tailors';

describe('TailorService', () => {
  let service: TailorService;
  let httpMock: HttpTestingController;
  const TAILORS_URL = 'assets/mock-data/tailors/tailors.json';
  const PRICING_URL = 'assets/mock-data/tailors/tailor-pricing.json';

  const dtos = [
    makeTailorDto({
      id: 'tailor_rajesh', name: 'Master Rajesh', experienceYears: 18,
      coordinates: { latitude: 27.1652, longitude: 78.0478 }, serviceRadiusKm: 8,
      availability: { status: 'available_today', nextAvailableAt: null }, contactNumber: '+919000010001',
    }),
    makeTailorDto({ id: 'tailor_new', name: 'New Studio', coordinates: null, availability: { status: 'next_day', nextAvailableAt: null } }),
  ];
  const pricing = [
    makePricingDto('tailor_rajesh', 'art_shirt', 799),
    makePricingDto('tailor_rajesh', 'art_pant', 849),
    makePricingDto('tailor_rajesh', 'art_kurta', 99.5, false), // inactive: ignored for "From ₹"
  ];

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [TailorService, provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(TailorService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  // Delivery address in Agra (MG Road), 4.29 km from Rajesh.
  const HOME = { latitude: 27.187, longitude: 78.012 };

  function load(deliveryPoint?: { latitude: number; longitude: number } | null): Tailor[] | undefined {
    let result: Tailor[] | undefined;
    service.getTailors(deliveryPoint).subscribe((data) => (result = data));
    httpMock.expectOne(TAILORS_URL).flush(dtos);
    httpMock.expectOne(PRICING_URL).flush(pricing);
    return result;
  }

  it('should map the raw records to tailors with display text', () => {
    const [rajesh, fresh] = load(HOME)!;
    expect(rajesh).toMatchObject({
      id: 'tailor_rajesh',
      experienceYears: 18,
      distanceKm: 4.29,
      experienceLabel: '18+ yrs exp',
      distanceLabel: '4.3 km away',
      deliveryArea: 'inside',
      availabilityLabel: 'Available Today',
      contactNumber: '+919000010001',
      contactLabel: '+91 90000 10001',
    });
    // No coordinates: no distance is shown rather than a guessed one.
    expect(fresh).toMatchObject({ distanceKm: null, distanceLabel: '', deliveryArea: 'unknown', availabilityLabel: 'Next Slot: Tomorrow' });
  });

  it('should measure distances from the delivery address, and show none without one', () => {
    // No signed-in user and no saved address: no reference point.
    expect(load()![0]).toMatchObject({ distanceKm: null, distanceLabel: '', deliveryArea: 'unknown' });
  });

  it('should mark a tailor whose service radius does not reach the address', () => {
    const far = { latitude: 27.25, longitude: 78.1 }; // 10.7 km from Rajesh (radius 8 km)
    expect(load(far)![0]).toMatchObject({ deliveryArea: 'outside', distanceLabel: '11 km away' });
  });

  it('should take "From ₹" from the cheapest active stitching price (paise → rupees)', () => {
    const [rajesh, fresh] = load()!;
    expect(rajesh.startingPrice).toBe(799);
    expect(fresh.startingPrice).toBeNull();
  });

  it('should convert stitching prices from paise to rupees', () => {
    let result: TailorPricing[] | undefined;
    service.getTailorPricing().subscribe((data) => (result = data));
    httpMock.expectOne(PRICING_URL).flush(pricing);
    expect(result?.map((p) => p.stitchingPrice)).toEqual([799, 849, 99.5]);
    expect(result?.[0]).not.toHaveProperty('stitchingPriceMinor');
  });

  it('should cache the files', () => {
    load();
    service.getTailors().subscribe();
    httpMock.expectNone(TAILORS_URL);
    httpMock.expectNone(PRICING_URL);
  });

  it('should emit an empty list when the tailors cannot be loaded', () => {
    let result: Tailor[] | undefined;
    service.getTailors().subscribe((data) => (result = data));
    httpMock.expectOne(TAILORS_URL).error(new ProgressEvent('Network error'));
    httpMock.expectOne(PRICING_URL).flush(pricing);
    expect(result).toEqual([]);
  });

  it('should reload on refreshTailors', () => {
    load();
    service.refreshTailors().subscribe();
    httpMock.expectOne(TAILORS_URL).flush(dtos);
    httpMock.expectOne(PRICING_URL).flush(pricing);
  });
});
