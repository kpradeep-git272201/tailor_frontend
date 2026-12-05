import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { ArticleStitchingStandardDto } from '../../../core/api/api.dto';
import { ArticleStitchingStandard } from '../models/stitching-schedule.models';
import { toStitchingStandard } from '../../../core/api/api-mappers';
import { MockDataService } from '../../../core/mock/mock-data.service';

/**
 * StitchingMasterService — the article stitching master: standard stitching
 * price (the fallback when a tailor has no price record) and standard stitching
 * hours (used for delivery dates) per article.
 *
 * Future API: GET /api/v1/articles/stitching-standards (prices in paise).
 */
@Injectable({
  providedIn: 'root',
})
export class StitchingMasterService {
  private readonly mockData = inject(MockDataService);
  private readonly path = 'articles/article-stitching-master.json';

  /** All standards (active and inactive), prices in rupees. Empty if the data cannot be loaded. */
  public getStandards(): Observable<ArticleStitchingStandard[]> {
    return this.mockData
      .load<ArticleStitchingStandardDto[]>(this.path, [])
      .pipe(map((records) => records.map(toStitchingStandard)));
  }
}
