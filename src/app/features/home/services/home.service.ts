import { Injectable, inject } from '@angular/core';
import { Observable, forkJoin, map } from 'rxjs';
import { HomeFeedDto } from '../../../core/api/api.dto';
import { HomeData } from '../models/home.models';
import { FabricService } from '../../products/services/fabric.service';
import { MockDataService } from '../../../core/mock/mock-data.service';
import { TailorService } from '../../booking/services/tailor.service';

/**
 * HomeService
 *
 * Home feed: location, banners, service cards, top-rated fabrics and tailors.
 * (The article list comes from ArticleService, its single source.)
 *
 * The feed references top-rated fabrics and tailors by id; they are resolved
 * from the Premium Fabrics catalog and the tailor directory, so each record
 * has a single source. Unknown ids are skipped.
 *
 * Future API: replace `mockData.load(...)` with
 *   this.http.get<HomeFeedDto>(`${environment.apiUrl}/home/feed`)
 * The page keeps receiving `HomeData`.
 */
@Injectable({
  providedIn: 'root',
})
export class HomeService {
  private readonly mockData = inject(MockDataService);
  private readonly fabricService = inject(FabricService);
  private readonly tailorService = inject(TailorService);
  private readonly homeDataPath = 'home/home-data.json';

  /** Emits `null` if the feed could not be loaded. */
  public getHomeData(): Observable<HomeData | null> {
    return forkJoin({
      feed: this.mockData.load<HomeFeedDto | null>(this.homeDataPath, null),
      fabrics: this.fabricService.getPremiumFabrics(),
      tailors: this.tailorService.getTailors(),
    }).pipe(
      map(({ feed, fabrics, tailors }) => {
        if (!feed) return null;
        const { topRatedFabricIds, topRatedTailorIds, ...rest } = feed;
        return {
          ...rest,
          topRatedFabrics: pick(fabrics, topRatedFabricIds),
          topRatedTailors: pick(tailors, topRatedTailorIds),
        };
      })
    );
  }

  /** Resets the cache for pull-to-refresh or location change. */
  public refreshHomeData(): Observable<HomeData | null> {
    this.mockData.invalidate(this.homeDataPath);
    return this.getHomeData();
  }
}

/** Records with the given ids, in the order of `ids`. */
function pick<T extends { id: string }>(records: readonly T[], ids: readonly string[] = []): T[] {
  const byId = new Map(records.map((r) => [r.id, r]));
  return ids.map((id) => byId.get(id)).filter((r): r is T => r !== undefined);
}
