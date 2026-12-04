import { FabricCategory, FabricListItem } from './fabric.models';

/**
 * Article models. Shapes mirror `assets/mock-data/articles/articles.json`
 * one-to-one, so they double as API DTOs later.
 *
 *   Article.categoryIds[] ──► FabricCategory.id
 */

/** A garment type the user can order, e.g. Shirt, Pant, Kurta. */
export interface Article {
  id: string;
  name: string;
  image: string;
  category: string;
  startingPrice?: number;
  /** Fabric categories offered for this article, in display order. */
  categoryIds: string[];
  banner?: ArticlePromoBanner;
}

export interface ArticlePromoBanner {
  id: string;
  title: string;
  subtext?: string;
  image: string;
}

/** Everything the article listing page needs, resolved for one article. */
export interface ArticleCatalog {
  article: Article;
  categories: FabricCategory[];
  fabrics: FabricListItem[];
}
