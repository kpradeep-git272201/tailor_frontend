import { PremiumFabric } from '../../products/models/fabric.models';
import { Tailor } from '../../booking/models/tailor.models';

export interface HomeLocation {
  city: string;
  state?: string;
  country?: string;
}

export interface HomeBanner {
  id: string;
  title: string;
  subtext: string;
  imageUrl: string;
  actionRoute: string;
  accentColor?: string;
}

export interface HomeServiceCard {
  id: string;
  badge: string;
  actionLabel: string;
  imageUrl: string;
  imageAlt?: string;
  theme: 'teal' | 'navy';
  route: string;
}

export interface HomeData {
  location: HomeLocation;
  searchPlaceholder: string;
  banners: HomeBanner[];
  services: HomeServiceCard[];
  /** Resolved by HomeService from the feed's topRatedFabricIds. */
  topRatedFabrics: PremiumFabric[];
  /** Resolved by HomeService from the feed's topRatedTailorIds. */
  topRatedTailors: Tailor[];
}
