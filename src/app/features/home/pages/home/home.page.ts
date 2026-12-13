import { MediaUrlPipe } from '../../../../core/media/media-url.pipe';
import { AsyncPipe } from '@angular/common';
import { Component, OnInit, OnDestroy, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { IonContent } from '@ionic/angular';
import { AuthService } from '../../../../core/auth/auth.service';
import { HomeService } from '../../services/home.service';
import { ArticleService } from '../../../products/services/article.service';
import { ShoppingBagService } from '../../../shopping-bag/services/shopping-bag.service';
import { Article } from '../../../products/models/article.models';
import {
  HomeBanner,
  HomeData,
  HomeServiceCard,
} from '../../models/home.models';
import { PremiumFabric } from '../../../products/models/fabric.models';
import { Tailor } from '../../../booking/models/tailor.models';
import { DeliveryAddressPickerComponent } from '../../../customer/components/delivery-address-picker/delivery-address-picker.component';

@Component({
  selector: 'app-home',
  templateUrl: 'home.page.html',
  styleUrls: ['home.page.scss'],
  standalone: true,
  imports: [AsyncPipe, IonContent, DeliveryAddressPickerComponent, MediaUrlPipe],
})
export class HomePage implements OnInit, OnDestroy {
  private readonly router = inject(Router);
  public readonly authService = inject(AuthService);
  private readonly homeService = inject(HomeService);
  private readonly articleService = inject(ArticleService);

  public readonly currentUser = this.authService.currentUser;
  public readonly bagCount = inject(ShoppingBagService).itemCount;

  public readonly homeData = signal<HomeData | null>(null);
  public readonly articles = signal<Article[]>([]);
  public readonly selectedArticle = signal<string | null>(null);
  public readonly isLoading = signal<boolean>(true);
  public readonly activeBannerIndex = signal<number>(0);
  public readonly activeTab = signal<string>('home');
  public readonly searchQuery = signal<string>('');
  public readonly isProfileMenuOpen = signal<boolean>(false);

  // Swipe & Autoplay state
  private touchStartX = 0;
  private touchDeltaX = 0;
  private autoplayTimer?: ReturnType<typeof setInterval>;
  private readonly AUTOPLAY_INTERVAL_MS = 4500;

  public ngOnInit(): void {
    this.loadHomeData();
  }

  public ngOnDestroy(): void {
    this.stopAutoplay();
  }

  public loadHomeData(): void {
    this.isLoading.set(true);
    this.homeService.getHomeData().subscribe({
      next: (data) => {
        this.homeData.set(data);
        this.isLoading.set(false);
        this.startAutoplay();
      },
      error: () => {
        this.isLoading.set(false);
      },
    });

    // Articles have a single source: articles.json via ArticleService.
    this.articleService.getArticles().subscribe((articles) => {
      this.articles.set(articles);
    });
  }

  public onSelectArticle(article: Article): void {
    this.selectedArticle.set(article.id);
    this.router.navigate(['/articles', article.id]);
  }

  // Banner slider & swipe handlers
  public startAutoplay(): void {
    this.stopAutoplay();
    this.autoplayTimer = setInterval(() => {
      this.nextBanner();
    }, this.AUTOPLAY_INTERVAL_MS);
  }

  public stopAutoplay(): void {
    if (this.autoplayTimer) {
      clearInterval(this.autoplayTimer);
      this.autoplayTimer = undefined;
    }
  }

  public nextBanner(): void {
    const banners = this.homeData()?.banners;
    if (!banners || banners.length <= 1) return;
    const nextIdx = (this.activeBannerIndex() + 1) % banners.length;
    this.activeBannerIndex.set(nextIdx);
  }

  public prevBanner(): void {
    const banners = this.homeData()?.banners;
    if (!banners || banners.length <= 1) return;
    const prevIdx =
      (this.activeBannerIndex() - 1 + banners.length) % banners.length;
    this.activeBannerIndex.set(prevIdx);
  }

  public setActiveBanner(index: number): void {
    this.activeBannerIndex.set(index);
    this.startAutoplay(); // Reset autoplay timer on manual dot click
  }

  public onTouchStart(event: TouchEvent): void {
    this.stopAutoplay();
    this.touchStartX = event.touches[0].clientX;
    this.touchDeltaX = 0;
  }

  public onTouchMove(event: TouchEvent): void {
    const currentX = event.touches[0].clientX;
    this.touchDeltaX = currentX - this.touchStartX;
  }

  public onTouchEnd(): void {
    const threshold = 40; // min swipe distance in px
    if (this.touchDeltaX < -threshold) {
      this.nextBanner();
    } else if (this.touchDeltaX > threshold) {
      this.prevBanner();
    }
    this.startAutoplay();
  }

  public onBannerMouseEnter(): void {
    this.stopAutoplay();
  }

  public onBannerMouseLeave(): void {
    this.startAutoplay();
  }

  // Navigation handlers
  public onViewMoreFabrics(): void {
    this.router.navigate(['/fabrics']);
  }

  public onViewMoreTailors(): void {
    this.router.navigate(['/tailors']);
  }

  public onSelectTab(tabId: string): void {
    this.activeTab.set(tabId);
    if (tabId === 'tailors') {
      this.router.navigate(['/tailors']);
    } else if (tabId === 'fabric') {
      this.router.navigate(['/fabrics']);
    } else if (tabId === 'cart') {
      this.router.navigate(['/bag']);
    } else if (tabId === 'menu') {
      this.router.navigate(['/account']);
    }
  }

  public onSearchInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.searchQuery.set(input.value);
  }

  public onClearSearch(): void {
    this.searchQuery.set('');
  }

  public onSelectBanner(banner: HomeBanner): void {
    if (banner.actionRoute) {
      this.router.navigate([banner.actionRoute]).catch(() => {
        // Fallback for mock routes
      });
    }
  }

  public onSelectService(service: HomeServiceCard): void {
    if (service.route) {
      this.router.navigate([service.route]).catch(() => {
        // Fallback for mock routes
      });
    }
  }

  public onSelectFabric(fabric: PremiumFabric): void {
    this.router.navigate(['/fabrics']);
  }

  public onSelectTailor(tailor: Tailor): void {
    this.router.navigate(['/tailors']);
  }

  public toggleProfileMenu(): void {
    this.isProfileMenuOpen.update((v) => !v);
  }

  public closeProfileMenu(): void {
    this.isProfileMenuOpen.set(false);
  }

  public onSignOut(): void {
    this.closeProfileMenu();
    this.authService.logout();
    this.router.navigate(['/login']);
  }

  public onGoToLogin(): void {
    this.closeProfileMenu();
    this.router.navigate(['/login']);
  }
}
