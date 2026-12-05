/** Tailor and premium-fabric fixtures for specs (test-only). */
import { TailorDto, TailorPricingDto } from '../core/api/api.dto';
import { PremiumFabric } from '../features/products/models/fabric.models';
import { GeoPoint } from '../models/location.models';
import { Tailor } from '../features/booking/models/tailor.models';
import { toTailor, toTailorPricing } from '../core/api/api-mappers';

/** A tailors.json record with sensible defaults. */
export function makeTailorDto(overrides: Partial<TailorDto> & Pick<TailorDto, 'id' | 'name'>): TailorDto {
  return {
    specialty: 'Shirts',
    experienceYears: 10,
    rating: 4.8,
    reviewCount: 10,
    location: 'Agra',
    coordinates: null,
    serviceRadiusKm: null,
    imageUrl: 'tailor.jpg',
    imageAlt: overrides.name,
    availability: { status: 'available_today', nextAvailableAt: null },
    contactNumber: '+919000010001',
    ...overrides,
  };
}

/** A tailor-pricing.json record (amount given in rupees, stored in paise). */
export function makePricingDto(tailorId: string, articleId: string, rupees: number, isActive = true): TailorPricingDto {
  return { id: `${tailorId}_${articleId}`, tailorId, articleId, stitchingPriceMinor: Math.round(rupees * 100), currency: 'INR', isActive };
}

/** A mapped Tailor, as TailorService emits it. */
export function makeTailor(
  overrides: Partial<TailorDto> & Pick<TailorDto, 'id' | 'name'>,
  pricing: TailorPricingDto[] = [],
  deliveryPoint: GeoPoint | null = null
): Tailor {
  return toTailor(makeTailorDto(overrides), pricing.map(toTailorPricing), deliveryPoint);
}

export function makePremiumFabric(overrides: Partial<PremiumFabric> & Pick<PremiumFabric, 'id' | 'name'>): PremiumFabric {
  return {
    categoryId: 'cotton',
    subtitle: 'Premium Quality',
    material: 'Cotton',
    rating: 4.8,
    reviewCount: 10,
    imageUrl: 'fabric.jpg',
    imageAlt: overrides.name,
    pricePerMeter: 499,
    isTrending: false,
    isFeatured: false,
    colors: [],
    ...overrides,
  };
}
