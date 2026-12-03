import { Injectable, inject } from '@angular/core';
import { Observable, forkJoin, map, of, switchMap } from 'rxjs';
import {
  Article,
  ArticleCatalog,
  ArticleFabric,
} from '../models/article.models';
import { MockDataService } from './mock-data.service';
import { FabricService } from './fabric.service';

/**
 * ArticleService
 *
 * Garment articles (Shirt, Pant, ...) and the fabrics/products listed under each.
 * Future API: GET /api/v1/articles, GET /api/v1/articles/:id/fabrics.
 */
@Injectable({
  providedIn: 'root',
})
export class ArticleService {
  private readonly mockData = inject(MockDataService);
  private readonly fabricService = inject(FabricService);
  private readonly articlesPath = 'articles/articles.json';
  private readonly articleFabricsPath = 'articles/article-fabrics.json';

  public getArticles(): Observable<Article[]> {
    return this.mockData.load<Article[]>(this.articlesPath, []);
  }

  public refreshArticles(): Observable<Article[]> {
    this.mockData.invalidate(this.articlesPath);
    this.mockData.invalidate(this.articleFabricsPath);
    return this.getArticles();
  }

  /**
   * Finds an article by id, category or name (case-insensitive).
   * An empty or unknown id resolves to the first article, so `/articles`
   * and stale links still open a listing.
   */
  public getArticleById(id: string): Observable<Article | undefined> {
    const key = (id ?? '').trim().toLowerCase();
    return this.getArticles().pipe(
      map((articles) => {
        const found = key
          ? articles.find(
              (a) =>
                a.id.toLowerCase() === key ||
                a.category.toLowerCase() === key ||
                a.name.toLowerCase() === key
            )
          : undefined;
        return found ?? articles[0];
      })
    );
  }

  /** Fabrics/products that belong to one article (exact article id). */
  public getFabricsByArticleId(articleId: string): Observable<ArticleFabric[]> {
    const key = (articleId ?? '').trim().toLowerCase();
    if (!key) {
      return of([]);
    }
    return this.getAllArticleFabrics().pipe(
      map((fabrics) => fabrics.filter((f) => f.articleId.toLowerCase() === key))
    );
  }

  /** One fabric/product, only if it belongs to the given article. */
  public getArticleFabric(
    articleId: string,
    fabricId: string
  ): Observable<ArticleFabric | undefined> {
    return this.getFabricsByArticleId(articleId).pipe(
      map((fabrics) => fabrics.find((f) => f.id === fabricId))
    );
  }

  /**
   * Article + its fabric categories + its fabrics, for the listing page.
   * Emits `undefined` when no article could be resolved.
   */
  public getArticleCatalog(id: string): Observable<ArticleCatalog | undefined> {
    return this.getArticleById(id).pipe(
      switchMap((article) => {
        if (!article) {
          return of(undefined);
        }
        return forkJoin({
          fabricCategories: this.fabricService.getFabricCategoriesByIds(
            article.fabricCategoryIds ?? []
          ),
          fabrics: this.getFabricsByArticleId(article.id),
        }).pipe(map((parts) => ({ article, ...parts })));
      })
    );
  }

  private getAllArticleFabrics(): Observable<ArticleFabric[]> {
    return this.mockData.load<ArticleFabric[]>(this.articleFabricsPath, []);
  }
}
