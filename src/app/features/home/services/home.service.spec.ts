import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { HomeService } from './home.service';
import { HomeData } from '../models/home.models';
import { HomeFeedDto, PremiumFabricDto } from '../../../core/api/api.dto';
import { makePricingDto, makeTailorDto } from '../../../testing/mock-tailors';

describe('HomeService', () => {
  let service: HomeService;
  let httpMock: HttpTestingController;
  const FEED_URL = 'assets/mock-data/home/home-data.json';

  const feed: HomeFeedDto = {
    location: { city: 'Agra', state: 'Uttar Pradesh', country: 'India' },
    searchPlaceholder: 'Search for Shirts, Kurta, etc.',
    banners: [
      {
        id: 'banner_linen_lux',
        title: 'Linen Lux - Up to 50% OFF!',
        subtext: 'Festival Special',
        imageUrl: 'assets/images/home/hero_banner_linen.jpg',
        actionRoute: '/fabrics',
        accentColor: '#c59a3f',
      },
    ],
    services: [
      {
        id: 'service_with_fabric',
        badge: 'We provide fabric',
        actionLabel: 'Book now',
        imageUrl: 'assets/images/home/service_with_fabric.jpg',
        theme: 'teal',
        route: '/book-tailor',
      },
    ],
    topRatedFabricIds: ['pf_silk', 'pf_missing', 'pf_cotton'],
    topRatedTailorIds: ['tailor_rajesh'],
  };
  const premium: PremiumFabricDto[] = [
    { id: 'pf_cotton', categoryId: 'cotton', name: 'Cotton', subtitle: 'Premium Quality', material: 'Cotton', rating: 4.9, reviewCount: 1,
      imageUrl: 'c.jpg', imageAlt: 'Cotton', pricePerMeterMinor: 49900, isTrending: true, isFeatured: true, colors: [] },
    { id: 'pf_silk', categoryId: 'silk', name: 'Silk', subtitle: 'Premium Quality', material: 'Silk', rating: 4.8, reviewCount: 1,
      imageUrl: 's.jpg', imageAlt: 'Silk', pricePerMeterMinor: 129900, isTrending: false, isFeatured: true, colors: [] },
  ];

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [HomeService, provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(HomeService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  function flushAll(feedBody: HomeFeedDto | 'error' = feed): void {
    const feedReq = httpMock.expectOne(FEED_URL);
    if (feedBody === 'error') feedReq.error(new ProgressEvent('Network error'));
    else feedReq.flush(feedBody);
    httpMock.expectOne('assets/mock-data/fabric/premium-fabrics.json').flush(premium);
    httpMock.expectOne('assets/mock-data/tailors/tailors.json').flush([makeTailorDto({ id: 'tailor_rajesh', name: 'Master Rajesh' })]);
    httpMock.expectOne('assets/mock-data/tailors/tailor-pricing.json').flush([makePricingDto('tailor_rajesh', 'art_shirt', 799)]);
  }

  it('should resolve the feed’s fabric and tailor ids to records, in feed order', () => {
    let result: HomeData | null | undefined;
    service.getHomeData().subscribe((data) => (result = data));
    flushAll();

    expect(result?.banners[0].title).toBe('Linen Lux - Up to 50% OFF!');
    expect(result?.topRatedFabrics.map((f) => [f.id, f.pricePerMeter])).toEqual([['pf_silk', 1299], ['pf_cotton', 499]]);
    expect(result?.topRatedTailors.map((t) => [t.name, t.startingPrice])).toEqual([['Master Rajesh', 799]]);
    expect(result).not.toHaveProperty('topRatedFabricIds');
  });

  it('should cache the feed', () => {
    service.getHomeData().subscribe();
    flushAll();
    let cached: HomeData | null | undefined;
    service.getHomeData().subscribe((data) => (cached = data));
    httpMock.expectNone(FEED_URL);
    expect(cached?.topRatedTailors.length).toBe(1);
  });

  it('should emit null if the feed request fails', () => {
    let result: HomeData | null | undefined;
    service.getHomeData().subscribe((data) => (result = data));
    flushAll('error');
    expect(result).toBeNull();
  });

  it('should reload the feed on refreshHomeData', () => {
    service.getHomeData().subscribe();
    flushAll();
    service.refreshHomeData().subscribe();
    httpMock.expectOne(FEED_URL).flush(feed);
  });
});
