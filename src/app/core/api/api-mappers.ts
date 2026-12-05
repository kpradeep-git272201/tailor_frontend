import {
  ArticleStitchingStandardDto,
  BagChargesDto,
  FabricDto,
  PremiumFabricDto,
  TailorDto,
  TailorPricingDto,
} from './api.dto';
import { TailorPricing } from '../../features/shopping-bag/models/bag-pricing.models';
import { BagCharges } from '../../features/shopping-bag/models/bag.models';
import { Fabric, PremiumFabric } from '../../features/products/models/fabric.models';
import { GeoPoint } from '../../models/location.models';
import { ArticleStitchingStandard } from '../../features/booking/models/stitching-schedule.models';
import { Tailor, TailorAvailabilityStatus } from '../../features/booking/models/tailor.models';
import { findStitchingPrice } from '../../features/shopping-bag/utils/bag-pricing.utils';
import { tailorDistance } from '../../shared/utils/geo.utils';
import { fromMinorUnits } from '../../shared/utils/money.utils';

/**
 * Pure mappers from the JSON/API shapes (api.dto.ts) to the app models.
 * The only place that knows money arrives in paise; everything after this works in rupees.
 */

export function toFabric({ priceMinor, ...fabric }: FabricDto): Fabric {
  return { ...fabric, price: fromMinorUnits(priceMinor) };
}

export function toPremiumFabric({ pricePerMeterMinor, ...fabric }: PremiumFabricDto): PremiumFabric {
  return { ...fabric, pricePerMeter: fromMinorUnits(pricePerMeterMinor) };
}

export function toTailorPricing({ stitchingPriceMinor, ...pricing }: TailorPricingDto): TailorPricing {
  return { ...pricing, stitchingPrice: fromMinorUnits(stitchingPriceMinor) };
}

export function toStitchingStandard({ standardStitchingPriceMinor, ...standard }: ArticleStitchingStandardDto): ArticleStitchingStandard {
  return { ...standard, standardStitchingPrice: fromMinorUnits(standardStitchingPriceMinor) };
}

export function toBagCharges(dto: BagChargesDto): BagCharges {
  return {
    currency: dto.currency,
    deliveryCharge: fromMinorUnits(dto.deliveryChargeMinor),
    handlingCharge: fromMinorUnits(dto.handlingChargeMinor),
  };
}

const AVAILABILITY_LABEL: Record<TailorAvailabilityStatus, string> = {
  available_today: 'Available Today',
  next_day: 'Next Slot: Tomorrow',
  this_week: 'Slots Open This Week',
  unavailable: 'Currently Unavailable',
};

/** "+919000010001" → "+91 90000 10001"; other formats are returned unchanged. */
export function formatIndianPhone(e164: string): string {
  const m = /^\+91(\d{5})(\d{5})$/.exec(e164);
  return m ? `+91 ${m[1]} ${m[2]}` : e164;
}

/** Cheapest active stitching price of a tailor (rupees), or null. */
export function tailorStartingPrice(tailorId: string, pricing: readonly TailorPricing[]): number | null {
  const prices = pricing
    .filter((p) => p.tailorId === tailorId)
    .map((p) => findStitchingPrice(pricing, tailorId, p.articleId))
    .filter((p): p is number => p !== null);
  return prices.length ? Math.min(...prices) : null;
}

/**
 * Tailor record + display text + "From ₹" price from its stitching prices +
 * distance from `deliveryPoint` (the selected delivery address; unknown when null).
 */
export function toTailor(dto: TailorDto, pricing: readonly TailorPricing[], deliveryPoint: GeoPoint | null = null): Tailor {
  return {
    ...dto,
    startingPrice: tailorStartingPrice(dto.id, pricing),
    experienceLabel: `${dto.experienceYears}+ yrs exp`,
    ...tailorDistance(dto, deliveryPoint),
    availabilityLabel: AVAILABILITY_LABEL[dto.availability.status] ?? '',
    contactLabel: formatIndianPhone(dto.contactNumber),
  };
}
