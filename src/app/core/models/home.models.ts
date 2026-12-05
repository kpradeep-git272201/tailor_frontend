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

export interface TopRatedFabric {
  id: string;
  name: string;
  subtitle: string;
  rating: number;
  imageUrl: string;
  imageAlt?: string;
  startingPrice?: number;
  material?: string;
  reviewCount?: number;
  tag?: string;
  colors?: string[];
}

export interface TopRatedTailor {
  id: string;
  name: string;
  specialty: string;
  experience: string;
  rating: number;
  distance: string;
  imageUrl: string;
  imageAlt?: string;
  availability?: string;
  location?: string;
  reviewCount?: number;
  startingPrice?: number;
  /** Phone shown on assigned bag cards. */
  contactNumber?: string;
  badge?: string;
}

export interface HomeData {
  location: HomeLocation;
  searchPlaceholder: string;
  banners: HomeBanner[];
  services: HomeServiceCard[];
  topRatedFabrics: TopRatedFabric[];
  topRatedTailors: TopRatedTailor[];
}
