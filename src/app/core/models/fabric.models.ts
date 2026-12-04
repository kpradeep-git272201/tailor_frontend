import { Article } from './article.models';

/**
 * Fabric models. Each entity is one independent mock JSON file under
 * `assets/mock-data/fabric/`, linked only by ids:
 *
 *   Fabric.articleId         ──► Article.id
 *   Fabric.categoryId        ──► FabricCategory.id
 *   FabricVariant.fabricId   ──► Fabric.id
 *   FabricImage.variantId    ──► FabricVariant.id
 *
 * Run `npm run validate:mock-data` after editing the JSON.
 */

/** A material such as Cotton, Linen, Silk, Wool (fabric-categories.json). */
export interface FabricCategory {
  id: string;
  name: string;
  image: string;
  description?: string;
  pricePerMeter?: number;
  /** Set to false to hide the category without deleting it. Defaults to visible. */
  isVisible?: boolean;
}

/** A fabric/product listed under one article (fabrics.json). */
export interface Fabric {
  id: string;
  articleId: string;
  categoryId: string;
  name: string;
  price?: number;
  rating?: number;
  tag?: string;
  isTrending?: boolean;
  isFeatured?: boolean;
}

/** A colour option of a fabric (fabric-variants.json). Exactly one per fabric is the default. */
export interface FabricVariant {
  id: string;
  fabricId: string;
  colorName?: string;
  isDefault?: boolean;
}

/** A photo of a variant (fabric-images.json), shown in `sortOrder`. */
export interface FabricImage {
  id: string;
  variantId: string;
  url: string;
  alt: string;
  sortOrder: number;
}

// ---- Joined views built by the services (not stored in JSON) ----

/** Fabric + the cover image of its default variant, for listing cards. */
export interface FabricListItem extends Fabric {
  thumbnail: string;
  thumbnailAlt: string;
}

/** A variant with its images, sorted. */
export interface FabricVariantView extends FabricVariant {
  images: FabricImage[];
}

/** Everything the Article Details page needs for one fabric. */
export interface FabricDetail {
  fabric: Fabric;
  article: Article;
  category?: FabricCategory;
  /** Default variant first. */
  variants: FabricVariantView[];
}
