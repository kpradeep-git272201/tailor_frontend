import { Injectable, inject } from '@angular/core';
import { Observable, combineLatest, map } from 'rxjs';
import { BagBillBreakdown, BagItemPricing, TailorPricing } from '../models/bag-pricing.models';
import { BagCharges, BagLine } from '../models/bag.models';
import { TailorAssignment } from '../models/tailor-assignment.models';
import {
  buildBillBreakdown,
  calculateFabricTotal,
  calculateGrandTotal,
  calculateItemTotal,
  calculateStitchingTotal,
  findStitchingPrice,
  priceBagItem,
} from '../utils/bag-pricing.utils';
import { MockDataService } from './mock-data.service';
import { ShoppingBagService } from './shopping-bag.service';
import { TailorAssignmentService } from './tailor-assignment.service';

/**
 * ShoppingBagPricingService — the bag bill: fabric cost plus the assigned
 * tailor's article-wise stitching charges.
 *
 * - Fabric Total    = fabric unit price × quantity
 * - Stitching Total = assigned tailor's price for the line's article × quantity
 * - Item Total      = Fabric Total + Stitching Total
 * - Grand Total     = item totals + delivery + handling (bag/bag-charges.json)
 *
 * Only confirmed lines are billed. A line without a tailor, or whose tailor has
 * no active price for its article, gets no stitching charge. Prices are looked up
 * live from tailors/tailor-pricing.json (like fabric prices from the catalog), so
 * a change of quantity, article, colour or tailor is reflected at once.
 * The formulas live in bag-pricing.utils; components only display the result.
 *
 * Future API: replace `getTailorPricing()` with an HttpClient call
 * (GET /api/v1/tailors/pricing); the public methods stay the same.
 */
@Injectable({
  providedIn: 'root',
})
export class ShoppingBagPricingService {
  private readonly mockData = inject(MockDataService);
  private readonly bag = inject(ShoppingBagService);
  private readonly assignment = inject(TailorAssignmentService);
  private readonly pricingPath = 'tailors/tailor-pricing.json';

  /** All stitching price records (active and inactive). */
  public getTailorPricing(): Observable<TailorPricing[]> {
    return this.mockData.load<TailorPricing[]>(this.pricingPath, []);
  }

  /** Stitching price of one piece for a tailor + article; null when the tailor has no active price. */
  public getStitchingPrice(tailorId: string, articleId: string): Observable<number | null> {
    return this.getTailorPricing().pipe(map((pricing) => findStitchingPrice(pricing, tailorId, articleId)));
  }

  public calculateFabricTotal(fabricUnitPrice: number, quantity: number): number {
    return calculateFabricTotal(fabricUnitPrice, quantity);
  }

  public calculateStitchingTotal(stitchingUnitPrice: number | null, quantity: number): number {
    return calculateStitchingTotal(stitchingUnitPrice, quantity);
  }

  public calculateItemTotal(fabricTotal: number, stitchingTotal: number): number {
    return calculateItemTotal(fabricTotal, stitchingTotal);
  }

  public calculateGrandTotal(itemTotals: readonly number[], charges: BagCharges): number {
    return calculateGrandTotal(itemTotals, charges);
  }

  /** Price breakdown of one confirmed line with its assignment (if any). */
  public priceItem(
    line: BagLine & { articleId: string },
    assignment: Pick<TailorAssignment, 'tailorId'> | undefined,
    pricing: readonly TailorPricing[]
  ): BagItemPricing {
    return priceBagItem(line, assignment, pricing);
  }

  /**
   * The full bill; re-emits whenever the bag (quantity, article, colour,
   * add/remove) or an assignment changes.
   */
  public getBillBreakdown(): Observable<BagBillBreakdown> {
    return combineLatest([
      this.bag.getBagView(),
      this.assignment.assignments$,
      this.getTailorPricing(),
      this.bag.getCharges(),
    ]).pipe(map(([view, assignments, pricing, charges]) => buildBillBreakdown(view.lines, assignments, pricing, charges)));
  }
}
