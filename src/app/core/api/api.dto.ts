import { Timestamps } from '../../models/common.models';
import { Fabric, PremiumFabric } from '../../features/products/models/fabric.models';
import { HomeBanner, HomeLocation, HomeServiceCard } from '../../features/home/models/home.models';
import { ArticleStitchingStandard } from '../../features/booking/models/stitching-schedule.models';
import { Tailor } from '../../features/booking/models/tailor.models';

/**
 * Raw JSON / API response shapes that differ from the app models.
 *
 * Conventions (shared with the future backend):
 * - Ids are opaque strings issued by the server; the app never parses them.
 * - Money is an integer in minor units (paise) in fields ending in `Minor`,
 *   together with an ISO 4217 `currency` where the record has one. Services
 *   convert to rupees with `fromMinorUnits` (shared/utils/money.utils).
 * - Timestamps are ISO 8601 UTC strings (`createdAt`, `updatedAt`, ...);
 *   calendar dates are `yyyy-MM-dd`.
 * - Booleans are always sent explicitly (true/false).
 * - Related records are referenced by id, never copied.
 *
 * Records whose JSON already equals the app model (Article, FabricCategory,
 * FabricVariant, FabricImage, AutoAssignRules, TailorCapacity, TailorWorkload,
 * WorkingCalendar, WorkflowSettings, Address, LocationSettings, PaymentSettings) use the model directly.
 */

/** fabric/fabrics.json */
export type FabricDto = Omit<Fabric, 'price'> & { priceMinor: number };

/** fabric/premium-fabrics.json */
export type PremiumFabricDto = Omit<PremiumFabric, 'pricePerMeter'> & { pricePerMeterMinor: number };

/** tailors/tailors.json */
export type TailorDto = Omit<
  Tailor,
  'startingPrice' | 'experienceLabel' | 'distanceKm' | 'distanceLabel' | 'deliveryArea' | 'availabilityLabel' | 'contactLabel'
>;

/** tailors/tailor-pricing.json */
export interface TailorPricingDto extends Timestamps {
  id: string;
  tailorId: string;
  articleId: string;
  stitchingPriceMinor: number;
  currency: string;
  isActive: boolean;
}

/** articles/article-stitching-master.json */
export type ArticleStitchingStandardDto = Omit<ArticleStitchingStandard, 'standardStitchingPrice'> & {
  standardStitchingPriceMinor: number;
};

/** bag/bag-charges.json */
export interface BagChargesDto {
  currency: string;
  deliveryChargeMinor: number;
  handlingChargeMinor: number;
}

/** home/home-data.json: the feed references top-rated fabrics and tailors by id. */
export interface HomeFeedDto {
  location: HomeLocation;
  searchPlaceholder: string;
  banners: HomeBanner[];
  services: HomeServiceCard[];
  topRatedFabricIds: string[];
  topRatedTailorIds: string[];
}
