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
  imageUrl: string;
  category: string;
  /** Fabric categories offered for this article, in display order. */
  categoryIds: string[];
  banner?: ArticlePromoBanner;
  /** ISO 8601 UTC timestamps. */
  createdAt?: string;
  updatedAt?: string;
}

export interface ArticlePromoBanner {
  id: string;
  title: string;
  subtext?: string;
  imageUrl: string;
}

/** Everything the article listing page needs, resolved for one article. */
export interface ArticleCatalog {
  article: Article;
  categories: FabricCategory[];
  fabrics: FabricListItem[];
}
