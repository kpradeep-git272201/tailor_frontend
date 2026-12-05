import { Injectable, inject } from '@angular/core';
import { Observable, forkJoin, map, of, take } from 'rxjs';
import { TailorDto, TailorPricingDto } from '../../../core/api/api.dto';
import { TailorPricing } from '../../shopping-bag/models/bag-pricing.models';
import { GeoPoint } from '../../../models/location.models';
import { Tailor } from '../models/tailor.models';
import { toTailor, toTailorPricing } from '../../../core/api/api-mappers';
import { AddressService } from '../../customer/services/address.service';
import { MockDataService } from '../../../core/mock/mock-data.service';

/**
 * TailorService — the tailor directory and the tailors' article-wise stitching prices.
 *
 * Future API: GET /api/v1/tailors and GET /api/v1/tailors/pricing. The JSON/API
 * records (TailorDto, TailorPricingDto) are mapped to the app models here, so
 * pages keep working unchanged when the mock loads become HTTP calls.
 *
 * Distances are not stored: each tailor's distance and delivery area are worked
 * out from their coordinates and the selected delivery address (AddressService).
 */
@Injectable({
  providedIn: 'root',
})
export class TailorService {
  private readonly mockData = inject(MockDataService);
  private readonly address = inject(AddressService);
  private readonly tailorsPath = 'tailors/tailors.json';
  private readonly pricingPath = 'tailors/tailor-pricing.json';

  /**
   * All tailors, with display text, their "From ₹" price and the distance from
   * `deliveryPoint` (default: the current delivery address). Empty if the data cannot be loaded.
   */
  public getTailors(deliveryPoint?: GeoPoint | null): Observable<Tailor[]> {
    return forkJoin({
      tailors: this.mockData.load<TailorDto[]>(this.tailorsPath, []),
      pricing: this.getTailorPricing(),
      from: deliveryPoint === undefined ? this.address.deliveryPoint$.pipe(take(1)) : of(deliveryPoint),
    }).pipe(map(({ tailors, pricing, from }) => tailors.map((t) => toTailor(t, pricing, from))));
  }

  public refreshTailors(): Observable<Tailor[]> {
    this.mockData.invalidate(this.tailorsPath);
    this.mockData.invalidate(this.pricingPath);
    return this.getTailors();
  }

  /** All stitching price records (active and inactive), in rupees. */
  public getTailorPricing(): Observable<TailorPricing[]> {
    return this.mockData
      .load<TailorPricingDto[]>(this.pricingPath, [])
      .pipe(map((records) => records.map(toTailorPricing)));
  }
}
