import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { FabricService } from './fabric.service';
import { PremiumFabricDto } from '../../../core/api/api.dto';
import { PremiumFabric } from '../models/fabric.models';
import { Fabric, FabricListItem, FabricVariantView } from '../models/fabric.models';
import { FABRIC_DTOS, MOCK, URLS } from '../../../testing/mock-catalog';

describe('FabricService', () => {
  let service: FabricService;
  let httpMock: HttpTestingController;

  const premiumUrl = 'assets/mock-data/fabric/premium-fabrics.json';
  const premium: PremiumFabricDto[] = [
    { id: 'pf_cotton', categoryId: 'cotton', name: 'Cotton', subtitle: 'Premium Quality', material: 'Cotton', rating: 4.9, reviewCount: 3,
      imageUrl: 'c.jpg', imageAlt: 'Cotton', pricePerMeterMinor: 49950, isTrending: true, isFeatured: false, colors: ['Blue'] },
  ];
  const flushFabricData = () => {
    httpMock.expectOne(URLS.fabrics).flush(FABRIC_DTOS);
    httpMock.expectOne(URLS.variants).flush(MOCK.variants);
    httpMock.expectOne(URLS.images).flush(MOCK.images);
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [FabricService, provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(FabricService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('should return the fabrics of one article with the cover of the default variant', () => {
    let result: FabricListItem[] | undefined;
    service.getFabricsByArticleId('art_shirt').subscribe((f) => (result = f));
    flushFabricData();
    expect(result?.map((f) => [f.id, f.thumbnail, f.thumbnailAlt])).toEqual([
      ['f1', 'f1-front.png', 'front'],
      ['f2', 'f2.png', 'linen'],
    ]);
  });

  it('should filter an article by several categories with OR logic', () => {
    let result: FabricListItem[] | undefined;
    service.getFabricsByArticleId('art_shirt', new Set(['linen', 'wool'])).subscribe((f) => (result = f));
    flushFabricData();
    expect(result?.map((f) => f.id)).toEqual(['f2']);
  });

  it('should return an empty list for an empty article id without a request', () => {
    let result: FabricListItem[] | undefined;
    service.getFabricsByArticleId('').subscribe((f) => (result = f));
    expect(result).toEqual([]);
  });

  it('should filter synchronously by categories (OR), all when none selected', () => {
    const list: Fabric[] = MOCK.fabrics;
    expect(service.filterByCategories(list, new Set()).length).toBe(3);
    expect(service.filterByCategories(list, new Set(['cotton', 'wool'])).map((f) => f.id)).toEqual(['f1', 'f3']);
  });

  it('should get a fabric by id', () => {
    let result: Fabric | undefined;
    service.getFabricById('f3').subscribe((f) => (result = f));
    httpMock.expectOne(URLS.fabrics).flush(FABRIC_DTOS);
    expect(result?.name).toBe('Wool Pant');
  });

  it('should return variants with sorted images, default first', () => {
    let result: FabricVariantView[] | undefined;
    service.getFabricVariants('f1').subscribe((v) => (result = v));
    httpMock.expectOne(URLS.variants).flush([...MOCK.variants].reverse());
    httpMock.expectOne(URLS.images).flush(MOCK.images);
    expect(result?.map((v) => v.id)).toEqual(['v1', 'v1b']);
    expect(result?.[0].images.map((i) => i.id)).toEqual(['i1a', 'i1b']);
  });

  it('should load and cache the premium fabrics catalog, and refresh it', () => {
    let result: PremiumFabric[] | undefined;
    service.getPremiumFabrics().subscribe((f) => (result = f));
    httpMock.expectOne(premiumUrl).flush(premium);
    service.getPremiumFabrics().subscribe();
    httpMock.expectNone(premiumUrl);
    const { pricePerMeterMinor, ...rest } = premium[0];
    expect(result).toEqual([{ ...rest, pricePerMeter: pricePerMeterMinor / 100 }]); // paise → rupees (499.5)

    service.refreshPremiumFabrics().subscribe();
    httpMock.expectOne(premiumUrl).flush(premium);
  });

  it('should emit an empty catalog on HTTP failure', () => {
    let result: PremiumFabric[] | undefined;
    service.getPremiumFabrics().subscribe((f) => (result = f));
    httpMock.expectOne(premiumUrl).error(new ProgressEvent('Network error'));
    expect(result).toEqual([]);
  });
});
