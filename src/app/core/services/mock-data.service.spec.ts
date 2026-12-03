import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { MockDataService } from './mock-data.service';

describe('MockDataService', () => {
  let service: MockDataService;
  let httpMock: HttpTestingController;
  const url = 'assets/mock-data/test/items.json';

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(MockDataService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('should load a file once and replay it from cache', () => {
    const results: number[][] = [];
    service.load<number[]>('test/items.json', []).subscribe((v) => results.push(v));
    httpMock.expectOne(url).flush([1, 2]);
    service.load<number[]>('test/items.json', []).subscribe((v) => results.push(v));
    httpMock.expectNone(url);
    expect(results).toEqual([[1, 2], [1, 2]]);
  });

  it('should emit the empty value on error and retry on the next call', () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    let result: number[] | undefined;
    service.load<number[]>('test/items.json', []).subscribe((v) => (result = v));
    httpMock.expectOne(url).error(new ProgressEvent('Network error'));
    expect(result).toEqual([]);
    expect(consoleSpy).toHaveBeenCalled();

    service.load<number[]>('test/items.json', []).subscribe((v) => (result = v));
    httpMock.expectOne(url).flush([3]);
    expect(result).toEqual([3]);
    consoleSpy.mockRestore();
  });

  it('should re-read a file after invalidate', () => {
    service.load('test/items.json', []).subscribe();
    httpMock.expectOne(url).flush([]);
    service.invalidate('test/items.json');
    service.load('test/items.json', []).subscribe();
    httpMock.expectOne(url).flush([]);
  });
});
