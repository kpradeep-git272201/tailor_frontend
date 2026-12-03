import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { HomeData } from '../models/home.models';
import { MockDataService } from './mock-data.service';

/**
 * HomeService
 *
 * Home feed: location, banners, service cards, top-rated fabrics and tailors.
 * (The article list comes from ArticleService, its single source.)
 *
 * Future API: replace `mockData.load(...)` with
 *   this.http.get<HomeData>(`${environment.apiUrl}/home/feed`)
 * The `HomeData` interfaces double as the response DTOs, so the page does not change.
 */
@Injectable({
  providedIn: 'root',
})
export class HomeService {
  private readonly mockData = inject(MockDataService);
  private readonly homeDataPath = 'home/home-data.json';

  /** Emits `null` if the feed could not be loaded. */
  public getHomeData(): Observable<HomeData | null> {
    return this.mockData.load<HomeData | null>(this.homeDataPath, null);
  }

  /** Resets the cache for pull-to-refresh or location change. */
  public refreshHomeData(): Observable<HomeData | null> {
    this.mockData.invalidate(this.homeDataPath);
    return this.getHomeData();
  }
}
