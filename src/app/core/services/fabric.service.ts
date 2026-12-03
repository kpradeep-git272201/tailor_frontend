import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { TopRatedFabric } from '../models/home.models';
import { FabricCategory } from '../models/article.models';
import { MockDataService } from './mock-data.service';

/**
 * FabricService
 *
 * Fabric catalog (Fabrics page) and fabric categories (Cotton, Linen, ...).
 * Future API: GET /api/v1/fabrics and GET /api/v1/fabric-categories.
 */
@Injectable({
  providedIn: 'root',
})
export class FabricService {
  private readonly mockData = inject(MockDataService);
  private readonly fabricsPath = 'fabric/fabrics.json';
  private readonly categoriesPath = 'fabric/fabric-categories.json';

  public getFabrics(): Observable<TopRatedFabric[]> {
    return this.mockData.load<TopRatedFabric[]>(this.fabricsPath, []);
  }

  public refreshFabrics(): Observable<TopRatedFabric[]> {
    this.mockData.invalidate(this.fabricsPath);
    return this.getFabrics();
  }

  /** All visible fabric categories. */
  public getFabricCategories(): Observable<FabricCategory[]> {
    return this.mockData
      .load<FabricCategory[]>(this.categoriesPath, [])
      .pipe(map((categories) => categories.filter((c) => c.isVisible !== false)));
  }

  /**
   * Visible categories for the given ids, in the order of `ids`.
   * Unknown ids and duplicates are skipped.
   */
  public getFabricCategoriesByIds(ids: readonly string[]): Observable<FabricCategory[]> {
    return this.getFabricCategories().pipe(
      map((categories) => {
        const byId = new Map(categories.map((c) => [c.id, c]));
        const uniqueIds = [...new Set(ids)];
        return uniqueIds
          .map((id) => byId.get(id))
          .filter((c): c is FabricCategory => c !== undefined);
      })
    );
  }
}
