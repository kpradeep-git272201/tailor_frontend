import { describe, it, expect } from 'vitest';
import { formatIndianPhone, tailorStartingPrice, toBagCharges, toFabric, toTailor, toTailorPricing } from './api-mappers';
import { makePricingDto, makeTailorDto } from '../../testing/mock-tailors';

describe('api mappers', () => {
  it('should convert money from paise to rupees', () => {
    expect(toFabric({ id: 'f', articleId: 'a', categoryId: 'c', name: 'F', priceMinor: 49950 })).toEqual({
      id: 'f', articleId: 'a', categoryId: 'c', name: 'F', price: 499.5,
    });
    expect(toBagCharges({ currency: 'INR', deliveryChargeMinor: 4000, handlingChargeMinor: 900 })).toEqual({
      currency: 'INR', deliveryCharge: 40, handlingCharge: 9,
    });
    expect(toTailorPricing(makePricingDto('t', 'art_shirt', 799))).toMatchObject({ stitchingPrice: 799 });
  });

  it('should format Indian E.164 numbers and leave others unchanged', () => {
    expect(formatIndianPhone('+919000010001')).toBe('+91 90000 10001');
    expect(formatIndianPhone('+14155550100')).toBe('+14155550100');
  });

  it('should take the cheapest active stitching price as the tailor’s starting price', () => {
    const pricing = [
      makePricingDto('t', 'art_shirt', 799),
      makePricingDto('t', 'art_pant', 499, false),
      makePricingDto('t', 'art_kurta', 999),
      makePricingDto('other', 'art_shirt', 100),
    ].map(toTailorPricing);
    expect(tailorStartingPrice('t', pricing)).toBe(799);
    expect(tailorStartingPrice('none', pricing)).toBeNull();
  });

  it('should add display text to a tailor record', () => {
    const tailor = toTailor(
      makeTailorDto({
        id: 't', name: 'T', experienceYears: 9, coordinates: { latitude: 27.1563, longitude: 78.0571 }, serviceRadiusKm: 8,
        availability: { status: 'this_week', nextAvailableAt: null },
      }),
      [],
      { latitude: 27.187, longitude: 78.012 }
    );
    expect(tailor).toMatchObject({
      experienceLabel: '9+ yrs exp',
      distanceKm: 5.62,
      distanceLabel: '5.6 km away',
      deliveryArea: 'inside',
      availabilityLabel: 'Slots Open This Week',
      startingPrice: null,
    });
  });
});
