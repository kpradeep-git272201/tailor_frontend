import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { FabricCategoryService } from './fabric-category.service';
import { FabricCategory } from '../models/fabric.models';

describe('FabricCategoryService', () => {
  let service: FabricCategoryService;
  let httpMock: HttpTestingController;
  const url = 'assets/mock-data/fabric/fabric-categories.json';
  const categories: FabricCategory[] = [
    { id: 'cotton', name: 'Cotton', imageUrl: 'c.png', isVisible: true },
    { id: 'linen', name: 'Linen', imageUrl: 'l.png' },
    { id: 'silk', name: 'Silk', imageUrl: 's.png', isVisible: false },
    { id: 'wool', name: 'Wool', imageUrl: 'w.png' },
  ];

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(FabricCategoryService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('should return only visible categories, from one cached request', () => {
    let result: FabricCategory[] | undefined;
    service.getCategories().subscribe((c) => (result = c));
    httpMock.expectOne(url).flush(categories);
    service.getCategories().subscribe();
    httpMock.expectNone(url);
    expect(result?.map((c) => c.id)).toEqual(['cotton', 'linen', 'wool']);
  });

  it('should resolve ids in the given order, skipping unknown, hidden and duplicate ids', () => {
    let result: FabricCategory[] | undefined;
    service.getCategoriesByIds(['wool', 'cotton', 'unknown', 'silk', 'wool']).subscribe((c) => (result = c));
    httpMock.expectOne(url).flush(categories);
    expect(result?.map((c) => c.id)).toEqual(['wool', 'cotton']);
  });

  it('should get one category by id', () => {
    let result: FabricCategory | undefined;
    service.getCategoryById('linen').subscribe((c) => (result = c));
    httpMock.expectOne(url).flush(categories);
    expect(result?.name).toBe('Linen');
  });
});
