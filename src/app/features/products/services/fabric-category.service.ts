import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { FabricCategory } from '../models/fabric.models';
import { MockDataService } from '../../../core/mock/mock-data.service';

/**
 * FabricCategoryService — Cotton, Linen, Silk, Wool, ...
 * Future API: GET /api/v1/fabric-categories
 */
@Injectable({
  providedIn: 'root',
})
export class FabricCategoryService {
  private readonly mockData = inject(MockDataService);
  private readonly categoriesPath = 'fabric/fabric-categories.json';

  /** All visible categories. */
  public getCategories(): Observable<FabricCategory[]> {
    return this.mockData
      .load<FabricCategory[]>(this.categoriesPath, [])
      .pipe(map((categories) => categories.filter((c) => c.isVisible !== false)));
  }

  /** Visible categories for `ids`, in the order of `ids`; unknown ids and duplicates are skipped. */
  public getCategoriesByIds(ids: readonly string[]): Observable<FabricCategory[]> {
    return this.getCategories().pipe(
      map((categories) => {
        const byId = new Map(categories.map((c) => [c.id, c]));
        return [...new Set(ids)]
          .map((id) => byId.get(id))
          .filter((c): c is FabricCategory => c !== undefined);
      })
    );
  }

  public getCategoryById(id: string): Observable<FabricCategory | undefined> {
    return this.getCategories().pipe(map((categories) => categories.find((c) => c.id === id)));
  }
}
