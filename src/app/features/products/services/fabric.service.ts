import { Injectable, inject } from '@angular/core';
import { Observable, forkJoin, map, of } from 'rxjs';
import { FabricDto, PremiumFabricDto } from '../../../core/api/api.dto';
import {
  Fabric,
  FabricImage,
  FabricListItem,
  FabricVariant,
  FabricVariantView,
  PremiumFabric,
} from '../models/fabric.models';
import { toFabric, toPremiumFabric } from '../../../core/api/api-mappers';
import { filterFabricsByCategories } from '../utils/fabric-filter.utils';
import { MockDataService } from '../../../core/mock/mock-data.service';

/**
 * FabricService — article fabrics/products with their colour variants and images,
 * plus the Premium Fabrics catalog shown on /fabrics.
 *
 * Future API:
 *   GET /api/v1/articles/{articleId}/fabrics?categoryIds=cotton,linen
 *   GET /api/v1/fabrics/{fabricId}            GET /api/v1/fabrics/{fabricId}/variants
 *   GET /api/v1/premium-fabrics
 */
@Injectable({
  providedIn: 'root',
})
export class FabricService {
  private readonly mockData = inject(MockDataService);
  private readonly fabricsPath = 'fabric/fabrics.json';
  private readonly variantsPath = 'fabric/fabric-variants.json';
  private readonly imagesPath = 'fabric/fabric-images.json';
  private readonly premiumFabricsPath = 'fabric/premium-fabrics.json';

  /**
   * Fabrics of one article with their cover image. If `categoryIds` is given
   * and not empty, only fabrics in any of those categories (OR) are returned.
   */
  public getFabricsByArticleId(
    articleId: string,
    categoryIds: ReadonlySet<string> = new Set()
  ): Observable<FabricListItem[]> {
    const key = (articleId ?? '').trim().toLowerCase();
    if (!key) {
      return of([]);
    }
    return forkJoin({
      fabrics: this.getAllFabrics(),
      variants: this.getAllVariants(),
      images: this.getAllImages(),
    }).pipe(
      map(({ fabrics, variants, images }) => {
        const own = fabrics.filter((f) => f.articleId.toLowerCase() === key);
        return this.filterByCategories(own, categoryIds).map((f) =>
          this.toListItem(f, variants, images)
        );
      })
    );
  }

  /** Multi-select category filter (OR). Synchronous, so toggling a filter needs no new request. */
  public filterByCategories<T extends Fabric>(fabrics: readonly T[], categoryIds: ReadonlySet<string>): T[] {
    return filterFabricsByCategories(fabrics, categoryIds);
  }

  /** All fabrics of all articles. */
  public getFabrics(): Observable<Fabric[]> {
    return this.getAllFabrics();
  }

  public getFabricById(fabricId: string): Observable<Fabric | undefined> {
    return this.getAllFabrics().pipe(map((fabrics) => fabrics.find((f) => f.id === fabricId)));
  }

  /** Colour variants of a fabric with their images; the default variant comes first. */
  public getFabricVariants(fabricId: string): Observable<FabricVariantView[]> {
    return this.getVariantsByFabric().pipe(map((byFabric) => byFabric.get(fabricId) ?? []));
  }

  /** Variants (with sorted images, default first) of every fabric, keyed by fabric id. */
  public getVariantsByFabric(): Observable<Map<string, FabricVariantView[]>> {
    return forkJoin({ variants: this.getAllVariants(), images: this.getAllImages() }).pipe(
      map(({ variants, images }) => {
        const byFabric = new Map<string, FabricVariantView[]>();
        for (const v of variants) {
          const list = byFabric.get(v.fabricId) ?? [];
          list.push({ ...v, images: this.imagesOf(v.id, images) });
          byFabric.set(v.fabricId, list);
        }
        byFabric.forEach((list) => list.sort((a, b) => Number(!!b.isDefault) - Number(!!a.isDefault)));
        return byFabric;
      })
    );
  }

  /** Premium Fabrics catalog (/fabrics page). */
  public getPremiumFabrics(): Observable<PremiumFabric[]> {
    return this.mockData
      .load<PremiumFabricDto[]>(this.premiumFabricsPath, [])
      .pipe(map((records) => records.map(toPremiumFabric)));
  }

  public refreshPremiumFabrics(): Observable<PremiumFabric[]> {
    this.mockData.invalidate(this.premiumFabricsPath);
    return this.getPremiumFabrics();
  }

  private toListItem(fabric: Fabric, variants: FabricVariant[], images: FabricImage[]): FabricListItem {
    const own = variants.filter((v) => v.fabricId === fabric.id);
    const variant = own.find((v) => v.isDefault) ?? own[0];
    const cover = variant ? this.imagesOf(variant.id, images)[0] : undefined;
    return { ...fabric, thumbnail: cover?.url ?? '', thumbnailAlt: cover?.alt ?? fabric.name };
  }

  private imagesOf(variantId: string, images: FabricImage[]): FabricImage[] {
    return images.filter((i) => i.variantId === variantId).sort((a, b) => a.sortOrder - b.sortOrder);
  }

  private getAllFabrics(): Observable<Fabric[]> {
    return this.mockData.load<FabricDto[]>(this.fabricsPath, []).pipe(map((records) => records.map(toFabric)));
  }

  private getAllVariants(): Observable<FabricVariant[]> {
    return this.mockData.load<FabricVariant[]>(this.variantsPath, []);
  }

  private getAllImages(): Observable<FabricImage[]> {
    return this.mockData.load<FabricImage[]>(this.imagesPath, []);
  }
}
