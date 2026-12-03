import { describe, it, expect, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, ActivatedRoute, convertToParamMap } from '@angular/router';
import { of } from 'rxjs';
import { ArticleDetailsPage } from './article-details.page';
import { ArticleService } from '../../../../core/services/article.service';
import { Article, ArticleFabric } from '../../../../core/models/article.models';

describe('ArticleDetailsPage', () => {
  const shirt: Article = { id: 'art_shirt', name: 'Shirt', image: 'shirt.jpg', category: 'shirts', fabricCategoryIds: ['cotton'] };
  const mint: ArticleFabric = { id: 'fab_1', articleId: 'art_shirt', fabricCategoryId: 'cotton', name: 'Mint Shirt', image: 'mint.png', price: 499 };

  async function setup(params: Record<string, string>, fabric: ArticleFabric | undefined) {
    const articleService = {
      getArticleById: vi.fn().mockReturnValue(of(shirt)),
      getArticleFabric: vi.fn().mockReturnValue(of(fabric)),
    };
    await TestBed.configureTestingModule({
      imports: [ArticleDetailsPage],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { paramMap: of(convertToParamMap(params)) } },
        { provide: ArticleService, useValue: articleService },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(ArticleDetailsPage);
    const router = TestBed.inject(Router);
    vi.spyOn(router, 'navigate').mockResolvedValue(true);
    fixture.detectChanges();
    return { fixture, component: fixture.componentInstance, router, articleService };
  }

  it('should load the selected fabric for the article from the route params', async () => {
    const { fixture, component, articleService } = await setup({ id: 'art_shirt', fabricId: 'fab_1' }, mint);
    expect(articleService.getArticleFabric).toHaveBeenCalledWith('art_shirt', 'fab_1');
    expect(component.fabric()?.id).toBe('fab_1');
    expect(component.article()?.name).toBe('Shirt');
    expect(fixture.nativeElement.querySelector('[data-fabric-id]').getAttribute('data-fabric-id')).toBe('fab_1');
  });

  it('should show a not-found message for an unknown fabric', async () => {
    const { fixture, component } = await setup({ id: 'art_shirt', fabricId: 'nope' }, undefined);
    expect(component.fabric()).toBeNull();
    expect(component.article()).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('This item could not be found.');
  });

  it('should go back to the article listing, preserving its filter', async () => {
    const { component, router } = await setup({ id: 'art_shirt', fabricId: 'fab_1' }, mint);
    component.onGoBack();
    expect(router.navigate).toHaveBeenCalledWith(['/articles', 'art_shirt'], { queryParamsHandling: 'preserve' });
  });
});
