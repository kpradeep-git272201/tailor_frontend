import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ArticleService } from './article.service';
import {
  Article,
  ArticleCatalog,
  ArticleFabric,
  FabricCategory,
} from '../models/article.models';

describe('ArticleService', () => {
  let service: ArticleService;
  let httpMock: HttpTestingController;

  const articlesUrl = 'assets/mock-data/articles/articles.json';
  const fabricsUrl = 'assets/mock-data/articles/article-fabrics.json';
  const categoriesUrl = 'assets/mock-data/fabric/fabric-categories.json';

  const mockArticles: Article[] = [
    { id: 'art_shirt', name: 'Shirt', image: 'shirt.jpg', category: 'shirts', fabricCategoryIds: ['cotton', 'linen'] },
    { id: 'art_pant', name: 'Pant', image: 'pant.jpg', category: 'pants', fabricCategoryIds: ['wool'] },
  ];
  const mockFabrics: ArticleFabric[] = [
    { id: 'f1', articleId: 'art_shirt', fabricCategoryId: 'cotton', name: 'Cotton Shirt', image: 'a.png' },
    { id: 'f2', articleId: 'art_shirt', fabricCategoryId: 'linen', name: 'Linen Shirt', image: 'b.png' },
    { id: 'f3', articleId: 'art_pant', fabricCategoryId: 'wool', name: 'Wool Pant', image: 'c.png' },
  ];
  const mockCategories: FabricCategory[] = [
    { id: 'cotton', name: 'Cotton', image: 'cotton.png' },
    { id: 'linen', name: 'Linen', image: 'linen.png' },
    { id: 'wool', name: 'Wool', image: 'wool.png' },
  ];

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
    const req = httpMock.expectOne(articlesUrl);
    expect(req.request.method).toBe('GET');
    req.flush(mockArticles);

    service.getArticles().subscribe((a) => (second = a));
    httpMock.expectNone(articlesUrl);
    expect(first).toEqual(mockArticles);
    expect(second).toEqual(mockArticles);
  });

  it('should emit an empty list when articles cannot be loaded', () => {
    let result: Article[] | undefined;
    service.getArticles().subscribe((a) => (result = a));
    httpMock.expectOne(articlesUrl).error(new ProgressEvent('Network error'));
    expect(result).toEqual([]);
  });

  it('should find an article by id, category or name (case-insensitive)', () => {
    const results: (Article | undefined)[] = [];
    service.getArticleById('art_shirt').subscribe((a) => results.push(a));
    httpMock.expectOne(articlesUrl).flush(mockArticles);
    service.getArticleById('PANTS').subscribe((a) => results.push(a));
    service.getArticleById('pant').subscribe((a) => results.push(a));
    expect(results.map((a) => a?.id)).toEqual(['art_shirt', 'art_pant', 'art_pant']);
  });

  it('should fall back to the first article for an unknown or empty id', () => {
    const results: (Article | undefined)[] = [];
    service.getArticleById('unknown_xyz').subscribe((a) => results.push(a));
    httpMock.expectOne(articlesUrl).flush(mockArticles);
    service.getArticleById('').subscribe((a) => results.push(a));
    expect(results.map((a) => a?.id)).toEqual(['art_shirt', 'art_shirt']);
  });

  it('should return only the fabrics of the requested article', () => {
    let shirt: ArticleFabric[] | undefined;
    service.getFabricsByArticleId('art_shirt').subscribe((f) => (shirt = f));
    httpMock.expectOne(fabricsUrl).flush(mockFabrics);
    expect(shirt?.map((f) => f.id)).toEqual(['f1', 'f2']);
  });

  it('should return an empty list for an empty or unknown article id', () => {
    let empty: ArticleFabric[] | undefined;
    service.getFabricsByArticleId('').subscribe((f) => (empty = f));
    httpMock.expectNone(fabricsUrl);
    expect(empty).toEqual([]);

    let unknown: ArticleFabric[] | undefined;
    service.getFabricsByArticleId('art_unknown').subscribe((f) => (unknown = f));
    httpMock.expectOne(fabricsUrl).flush(mockFabrics);
    expect(unknown).toEqual([]);
  });

  it('should return a fabric only when it belongs to the article', () => {
    let match: ArticleFabric | undefined;
    let mismatch: ArticleFabric | undefined = mockFabrics[0];
    service.getArticleFabric('art_shirt', 'f2').subscribe((f) => (match = f));
    httpMock.expectOne(fabricsUrl).flush(mockFabrics);
    service.getArticleFabric('art_pant', 'f2').subscribe((f) => (mismatch = f));
    expect(match?.name).toBe('Linen Shirt');
    expect(mismatch).toBeUndefined();
  });

  it('should build the article catalog from the three mock files', () => {
    let catalog: ArticleCatalog | undefined;
    service.getArticleCatalog('art_shirt').subscribe((c) => (catalog = c));
    httpMock.expectOne(articlesUrl).flush(mockArticles);
    httpMock.expectOne(categoriesUrl).flush(mockCategories);
    httpMock.expectOne(fabricsUrl).flush(mockFabrics);

    expect(catalog?.article.id).toBe('art_shirt');
    expect(catalog?.fabricCategories.map((c) => c.id)).toEqual(['cotton', 'linen']);
    expect(catalog?.fabrics.map((f) => f.id)).toEqual(['f1', 'f2']);
  });

  it('should emit undefined for the catalog when there are no articles', () => {
    let catalog: ArticleCatalog | undefined = {} as ArticleCatalog;
    service.getArticleCatalog('art_shirt').subscribe((c) => (catalog = c));
    httpMock.expectOne(articlesUrl).flush([]);
    expect(catalog).toBeUndefined();
  });

  it('should reset the cache on refreshArticles', () => {
    service.getArticles().subscribe();
    httpMock.expectOne(articlesUrl).flush(mockArticles);
    service.refreshArticles().subscribe();
    httpMock.expectOne(articlesUrl).flush(mockArticles);
  });
});
