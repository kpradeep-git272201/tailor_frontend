import { Injectable, inject } from '@angular/core';
import { Observable, Subject, combineLatest, map, shareReplay, tap } from 'rxjs';
import { TailorApi } from '../data/tailor.api';
import { Article } from '../../products/models/article.models';
import { Tailor } from '../../booking/models/tailor.models';
import {
  TailorAccountDto,
  TailorAvailabilityDto,
  TailorLookupsDto,
  TailorPricingDto,
  UpdateAvailabilityRequest,
} from '../models/tailor-portal.models';
import { fromMinorUnits, toMinorUnits } from '../../../shared/utils/money.utils';
import { ArticleService } from '../../products/services/article.service';
import { TailorService } from '../../booking/services/tailor.service';

export interface TailorProfileView {
  account: TailorAccountDto;
  /** Public details from the tailor catalog (name, photo, rating); null if not listed. */
  tailor: Tailor | null;
}

export interface PriceRow {
  article: Article;
  /** Rupees; null when the tailor has no price for the article yet. */
  price: number | null;
  isActive: boolean;
  record: TailorPricingDto | null;
}

/**
 * TailorAccountService — the tailor's account, availability (Online/Offline,
 * working days and hours, daily capacity) and stitching prices.
 * Data: TailorApi; public profile from TailorService; articles from ArticleService.
 */
@Injectable({
  providedIn: 'root',
})
export class TailorAccountService {
  private readonly api = inject(TailorApi);
  private readonly tailors = inject(TailorService);
  private readonly articles = inject(ArticleService);
  private readonly changed$ = new Subject<void>();
  private lookups$: Observable<TailorLookupsDto> | null = null;

  /** Emits after availability or prices change. */
  public readonly changes$ = this.changed$.asObservable();

  public getProfile(): Observable<TailorProfileView> {
    return combineLatest([this.api.getAccount(), this.tailors.getTailors(null)]).pipe(
      map(([account, tailors]) => ({ account, tailor: tailors.find((t) => t.id === account.tailorId) ?? null }))
    );
  }

  public getLookups(): Observable<TailorLookupsDto> {
    this.lookups$ ??= this.api.getLookups().pipe(
      tap({ error: () => (this.lookups$ = null) }),
      shareReplay({ bufferSize: 1, refCount: false })
    );
    return this.lookups$;
  }

  public getAvailability(): Observable<TailorAvailabilityDto> {
    return this.api.getAvailability();
  }

  public updateAvailability(request: UpdateAvailabilityRequest): Observable<TailorAvailabilityDto> {
    return this.api.updateAvailability(request).pipe(tap(() => this.changed$.next()));
  }

  /** Online = accepting new orders (customers can book the tailor). */
  public setOnline(online: boolean): Observable<TailorAvailabilityDto> {
    return this.updateAvailability({ isAcceptingOrders: online });
  }

  /** Every article with the tailor's price (or none yet). */
  public getPriceList(): Observable<PriceRow[]> {
    return combineLatest([this.api.getPricing(), this.articles.getArticles()]).pipe(
      map(([pricing, articles]) =>
        articles.map((article) => {
          const record = pricing.find((p) => p.articleId === article.id) ?? null;
          return { article, record, price: record ? fromMinorUnits(record.stitchingPriceMinor) : null, isActive: record?.isActive ?? false };
        })
      )
    );
  }

  /** Saves the price (rupees) of an article. */
  public updatePrice(articleId: string, rupees: number, isActive: boolean): Observable<TailorPricingDto> {
    return this.api.updatePricing(articleId, { stitchingPriceMinor: toMinorUnits(rupees), isActive }).pipe(tap(() => this.changed$.next()));
  }
}
