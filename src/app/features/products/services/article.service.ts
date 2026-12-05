import { Injectable, inject } from '@angular/core';
import { Observable, forkJoin, map, of, switchMap } from 'rxjs';
import { Article, ArticleCatalog } from '../models/article.models';
import { FabricDetail } from '../models/fabric.models';
import { MockDataService } from '../../../core/mock/mock-data.service';
import { FabricService } from './fabric.service';
import { FabricCategoryService } from './fabric-category.service';

/**
 * ArticleService — garment articles (Shirt, Pant, ...) and the screens' combined views.
 *
 * Future API: GET /api/v1/articles, GET /api/v1/articles/{id}.
 * `getArticleCatalog` and `getFabricDetail` only compose other service calls,
 * so they keep working unchanged when those calls hit the real API.
 */
@Injectable({
  providedIn: 'root',
})
export class ArticleService {
  private readonly mockData = inject(MockDataService);
  private readonly fabricService = inject(FabricService);
  private readonly categoryService = inject(FabricCategoryService);
  private readonly articlesPath = 'articles/articles.json';

  public getArticles(): Observable<Article[]> {
    return this.mockData.load<Article[]>(this.articlesPath, []);
  }

  public refreshArticles(): Observable<Article[]> {
    this.mockData.invalidate(this.articlesPath);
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

  /** Article + its fabric categories + its fabrics (with cover images), for the listing page. */
  public getArticleCatalog(id: string): Observable<ArticleCatalog | undefined> {
    return this.getArticleById(id).pipe(
      switchMap((article) => {
        if (!article) {
          return of(undefined);
        }
        return forkJoin({
          categories: this.categoryService.getCategoriesByIds(article.categoryIds ?? []),
          fabrics: this.fabricService.getFabricsByArticleId(article.id),
        }).pipe(map((parts) => ({ article, ...parts })));
      })
    );
  }

  /**
   * One fabric with its article, category and colour variants, for Article Details.
   * Emits `undefined` if the fabric does not exist or belongs to another article.
   */
  public getFabricDetail(articleId: string, fabricId: string): Observable<FabricDetail | undefined> {
    return this.fabricService.getFabricById(fabricId).pipe(
      switchMap((fabric) => {
        if (!fabric || fabric.articleId.toLowerCase() !== (articleId ?? '').trim().toLowerCase()) {
          return of(undefined);
        }
        return forkJoin({
          article: this.getArticles().pipe(map((list) => list.find((a) => a.id === fabric.articleId))),
          category: this.categoryService.getCategoryById(fabric.categoryId),
          variants: this.fabricService.getFabricVariants(fabric.id),
        }).pipe(
          map(({ article, category, variants }) =>
            article ? { fabric, article, category, variants } : undefined
          )
        );
      })
    );
  }
}
