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
 *
 * These are the app models. Records without money fields are served as-is;
 * the JSON/API shapes with money in paise (`...Minor`) are in api.dto.ts and
 * are mapped to these models (amounts in rupees) by the services.
 */

/** ISO 8601 UTC timestamps every stored record carries (optional in the app). */
export interface Timestamps {
  createdAt?: string;
  updatedAt?: string;
}

/** A material such as Cotton, Linen, Silk, Wool (fabric-categories.json). */
export interface FabricCategory extends Timestamps {
  id: string;
  name: string;
  imageUrl: string;
  description?: string;
  /** Set to false to hide the category without deleting it. Defaults to visible. */
  isVisible?: boolean;
}

/**
 * A fabric/product listed under one article (fabrics.json).
 * It can be stitched into any article that offers its category
 * (Article.categoryIds includes Fabric.categoryId).
 */
export interface Fabric extends Timestamps {
  id: string;
  /** The article whose listing shows this fabric. */
  articleId: string;
  categoryId: string;
  name: string;
  /** Price of the fabric for one piece, in rupees (API: priceMinor, in paise). */
  price: number;
  rating?: number;
  tag?: string;
  isTrending?: boolean;
  isFeatured?: boolean;
}

/** A colour option of a fabric (fabric-variants.json). Exactly one per fabric is the default. */
export interface FabricVariant extends Timestamps {
  id: string;
  fabricId: string;
  colorName: string;
  isDefault: boolean;
}

/** A photo of a variant (fabric-images.json), shown in `sortOrder`. */
export interface FabricImage extends Timestamps {
  id: string;
  variantId: string;
  url: string;
  alt: string;
  sortOrder: number;
}

/** A material in the Premium Fabrics catalog (premium-fabrics.json), sold by the metre. */
export interface PremiumFabric extends Timestamps {
  id: string;
  categoryId: string;
  name: string;
  subtitle: string;
  material: string;
  rating: number;
  reviewCount: number;
  imageUrl: string;
  imageAlt: string;
  /** Rupees per metre (API: pricePerMeterMinor, in paise). */
  pricePerMeter: number;
  isTrending: boolean;
  isFeatured: boolean;
  tag?: string;
  /** Colour names on offer (display only; not linked to variants). */
  colors: string[];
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
