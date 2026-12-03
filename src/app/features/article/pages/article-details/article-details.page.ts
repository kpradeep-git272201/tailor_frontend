import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { combineLatest, map, switchMap } from 'rxjs';
import { IonContent } from '@ionic/angular';
import { ArticleService } from '../../../../core/services/article.service';
import { Article, ArticleFabric } from '../../../../core/models/article.models';

/**
 * Article Details — placeholder.
 *
 * Route: /articles/:id/fabrics/:fabricId
 * Resolves the selected article and fabric/product through ArticleService.
 * The full details UI (image slider, colours, pricing) is built in a later step.
 */
@Component({
  selector: 'app-article-details',
  templateUrl: './article-details.page.html',
  styleUrls: ['./article-details.page.scss'],
  standalone: true,
  imports: [IonContent],
})
export class ArticleDetailsPage implements OnInit {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly articleService = inject(ArticleService);
  private readonly destroyRef = inject(DestroyRef);

  public readonly articleId = signal<string>('');
  public readonly article = signal<Article | null>(null);
  public readonly fabric = signal<ArticleFabric | null>(null);
  public readonly isLoading = signal<boolean>(true);

  public ngOnInit(): void {
    this.route.paramMap
      .pipe(
        map((params) => ({
          articleId: params.get('id') ?? '',
          fabricId: params.get('fabricId') ?? '',
        })),
        switchMap(({ articleId, fabricId }) => {
          this.isLoading.set(true);
          this.articleId.set(articleId);
          return combineLatest([
            this.articleService.getArticleById(articleId),
            this.articleService.getArticleFabric(articleId, fabricId),
          ]);
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(([article, fabric]) => {
        // Only show the article if the fabric really belongs to it.
        this.article.set(fabric && article?.id === fabric.articleId ? article : null);
        this.fabric.set(fabric ?? null);
        this.isLoading.set(false);
      });
  }

  /** Back to the article listing, keeping its category filter (query params). */
  public onGoBack(): void {
    const articleId = this.fabric()?.articleId ?? this.articleId();
    this.router.navigate(articleId ? ['/articles', articleId] : ['/home'], {
      queryParamsHandling: 'preserve',
    });
  }
}
