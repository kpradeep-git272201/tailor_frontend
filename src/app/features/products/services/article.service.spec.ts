import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ArticleService } from './article.service';
import { Article, ArticleCatalog } from '../models/article.models';
import { FabricDetail } from '../models/fabric.models';
import { MOCK, URLS } from '../../../testing/mock-catalog';

describe('ArticleService', () => {
  let service: ArticleService;
  let httpMock: HttpTestingController;

  const flush = (...keys: (keyof typeof URLS)[]) =>
    keys.forEach((k) => httpMock.expectOne(URLS[k]).flush(MOCK[k]));

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [ArticleService, provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(ArticleService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('should fetch articles once and serve later calls from cache', () => {
    let first: Article[] | undefined;
    let second: Article[] | undefined;
    service.getArticles().subscribe((a) => (first = a));
    flush('articles');
    service.getArticles().subscribe((a) => (second = a));
    httpMock.expectNone(URLS.articles);
    expect(first).toEqual(MOCK.articles);
    expect(second).toEqual(MOCK.articles);
  });

  it('should emit an empty list when articles cannot be loaded', () => {
    let result: Article[] | undefined;
    service.getArticles().subscribe((a) => (result = a));
    httpMock.expectOne(URLS.articles).error(new ProgressEvent('Network error'));
    expect(result).toEqual([]);
  });

  it('should find an article by id, category or name, falling back to the first one', () => {
    const results: (Article | undefined)[] = [];
    service.getArticleById('art_shirt').subscribe((a) => results.push(a));
    flush('articles');
    service.getArticleById('PANTS').subscribe((a) => results.push(a));
    service.getArticleById('pant').subscribe((a) => results.push(a));
    service.getArticleById('unknown').subscribe((a) => results.push(a));
    service.getArticleById('').subscribe((a) => results.push(a));
    expect(results.map((a) => a?.id)).toEqual(['art_shirt', 'art_pant', 'art_pant', 'art_shirt', 'art_shirt']);
  });

  it('should build the article catalog (categories in article order, fabrics with cover image)', () => {
    let catalog: ArticleCatalog | undefined;
    service.getArticleCatalog('art_shirt').subscribe((c) => (catalog = c));
    flush('articles', 'categories', 'fabrics', 'variants', 'images');

    expect(catalog?.article.id).toBe('art_shirt');
    expect(catalog?.categories.map((c) => c.id)).toEqual(['cotton', 'linen']);
    expect(catalog?.fabrics.map((f) => [f.id, f.thumbnail])).toEqual([
      ['f1', 'f1-front.png'],
      ['f2', 'f2.png'],
    ]);
  });

  it('should emit undefined for the catalog when there are no articles', () => {
    let catalog: ArticleCatalog | undefined = {} as ArticleCatalog;
    service.getArticleCatalog('art_shirt').subscribe((c) => (catalog = c));
    httpMock.expectOne(URLS.articles).flush([]);
    expect(catalog).toBeUndefined();
  });

  it('should combine fabric, article, category and variants for the details page', () => {
    let detail: FabricDetail | undefined;
    service.getFabricDetail('art_shirt', 'f1').subscribe((d) => (detail = d));
    flush('fabrics', 'articles', 'categories', 'variants', 'images');

    expect(detail?.fabric.name).toBe('Cotton Shirt');
    expect(detail?.article.name).toBe('Shirt');
    expect(detail?.category?.description).toBe('Organic cotton');
    expect(detail?.variants.map((v) => v.id)).toEqual(['v1', 'v1b']);
    expect(detail?.variants[0].images.map((i) => i.url)).toEqual(['f1-front.png', 'f1-back.png']);
  });

  it('should not return a fabric under the wrong article, or an unknown fabric', () => {
    const results: (FabricDetail | undefined)[] = [MOCK as unknown as FabricDetail, MOCK as unknown as FabricDetail];
    service.getFabricDetail('art_pant', 'f1').subscribe((d) => (results[0] = d));
    flush('fabrics');
    service.getFabricDetail('art_shirt', 'nope').subscribe((d) => (results[1] = d));
    expect(results).toEqual([undefined, undefined]);
  });

  it('should reset the cache on refreshArticles', () => {
    service.getArticles().subscribe();
    flush('articles');
    service.refreshArticles().subscribe();
    flush('articles');
  });
});
