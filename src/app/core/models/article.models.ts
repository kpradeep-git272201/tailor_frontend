/**
 * Article catalog models.
 *
 * Shapes mirror the mock JSON under `assets/mock-data/` one-to-one so the same
 * interfaces can be reused as DTOs when the real backend API is connected.
 * Relations are by id only (no embedded copies):
 *
 *   Article.fabricCategoryIds[] ──► FabricCategory.id
 *   ArticleFabric.articleId     ──► Article.id
 *   ArticleFabric.fabricCategoryId ──► FabricCategory.id
 */

/** A garment type the user can order, e.g. Shirt, Pant, Kurta (articles.json). */
export interface Article {
  id: string;
  name: string;
  image: string;
  category: string;
  startingPrice?: number;
  /** Fabric categories offered for this article, in display order. */
  fabricCategoryIds: string[];
  banner?: ArticlePromoBanner;
}

export interface ArticlePromoBanner {
  id: string;
  title: string;
  subtext?: string;
  image: string;
}

/** A fabric material such as Cotton, Linen, Silk, Wool (fabric-categories.json). */
export interface FabricCategory {
  id: string;
  name: string;
  image: string;
  description?: string;
  pricePerMeter?: number;
  /** Set to false to hide the category without deleting it. Defaults to visible. */
  isVisible?: boolean;
}

/** A fabric/product listed under one article (article-fabrics.json). */
export interface ArticleFabric {
  id: string;
  articleId: string;
  fabricCategoryId: string;
  name: string;
  image: string;
  price?: number;
  rating?: number;
  tag?: string;
  isTrending?: boolean;
  isFeatured?: boolean;
}

/** Everything the article listing page needs, resolved for one article. */
export interface ArticleCatalog {
  article: Article;
  fabricCategories: FabricCategory[];
  fabrics: ArticleFabric[];
}
