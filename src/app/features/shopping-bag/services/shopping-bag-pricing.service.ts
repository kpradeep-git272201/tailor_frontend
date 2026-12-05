import { Injectable, inject } from '@angular/core';
import { Observable, combineLatest, map } from 'rxjs';
import { BagBillBreakdown, BagItemPricing, ResolvedStitchingPrice, TailorPricing } from '../models/bag-pricing.models';
import { ArticleStitchingStandard } from '../../booking/models/stitching-schedule.models';
import { BagCharges, BagLine } from '../models/bag.models';
import { TailorAssignment } from '../../booking/models/tailor-assignment.models';
import {
  buildBillBreakdown,
  calculateFabricTotal,
  calculateGrandTotal,
  calculateItemTotal,
  calculateStitchingTotal,
  priceBagItem,
  resolveStitchingPrice,
} from '../utils/bag-pricing.utils';
import { StitchingMasterService } from '../../booking/services/stitching-master.service';
import { TailorService } from '../../booking/services/tailor.service';
import { ShoppingBagService } from './shopping-bag.service';
import { TailorAssignmentService } from '../../booking/services/tailor-assignment.service';

/**
 * ShoppingBagPricingService — the bag bill: fabric cost plus the assigned
 * tailor's article-wise stitching charges.
 *
 * - Fabric Total    = fabric unit price × quantity
 * - Stitching Total = stitching price for the line's article × quantity, where the
 *   price is the assigned tailor's own active price; when the tailor has no price
 *   record for the article, the article's standard price (stitching master).
 *   A tailor whose record is inactive does not stitch the article: no charge.
 * - Item Total      = Fabric Total + Stitching Total
 * - Grand Total     = item totals + delivery + handling (bag/bag-charges.json)
 *
 * Only confirmed lines are billed. A line without a tailor, or without a
 * resolvable price (see resolveStitchingPrice), gets no stitching charge. Prices are looked up
 * live through TailorService (tailors/tailor-pricing.json, like fabric prices from the catalog), so
 * a change of quantity, article, colour or tailor is reflected at once.
 * The formulas live in bag-pricing.utils; components only display the result.
 *
 * Future API: TailorService.getTailorPricing() becomes GET /api/v1/tailors/pricing;
 * the public methods stay the same.
 */
@Injectable({
  providedIn: 'root',
})
export class ShoppingBagPricingService {
  private readonly tailors = inject(TailorService);
  private readonly bag = inject(ShoppingBagService);
  private readonly assignment = inject(TailorAssignmentService);
  private readonly master = inject(StitchingMasterService);

  /** All stitching price records (active and inactive), in rupees. */
  public getTailorPricing(): Observable<TailorPricing[]> {
    return this.tailors.getTailorPricing();
  }

  /** Standard (master) stitching prices and hours per article. */
  public getStitchingStandards(): Observable<ArticleStitchingStandard[]> {
    return this.master.getStandards();
  }

  /**
   * Stitching price of one piece for a tailor + article, with its source
   * (tailor or standard); null when the tailor does not stitch the article.
   */
  public getStitchingPrice(tailorId: string, articleId: string): Observable<ResolvedStitchingPrice | null> {
    return combineLatest([this.getTailorPricing(), this.getStitchingStandards()]).pipe(
      map(([pricing, standards]) => resolveStitchingPrice(pricing, standards, tailorId, articleId))
    );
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
    pricing: readonly TailorPricing[],
    standards: readonly ArticleStitchingStandard[]
  ): BagItemPricing {
    return priceBagItem(line, assignment, pricing, standards);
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
      this.getStitchingStandards(),
      this.bag.getCharges(),
    ]).pipe(
      map(([view, assignments, pricing, standards, charges]) =>
        buildBillBreakdown(view.lines, assignments, pricing, standards, charges)
      )
    );
  }
}
