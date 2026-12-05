/** Shared mock catalog for service specs (test-only). */
import { Article } from '../features/products/models/article.models';
import { FabricDto } from '../core/api/api.dto';
import { Fabric, FabricCategory, FabricImage, FabricVariant } from '../features/products/models/fabric.models';

export const MOCK = {
  articles: [
    { id: 'art_shirt', name: 'Shirt', imageUrl: 'shirt.jpg', category: 'shirts', categoryIds: ['cotton', 'linen'] },
    { id: 'art_pant', name: 'Pant', imageUrl: 'pant.jpg', category: 'pants', categoryIds: ['wool'] },
  ] as Article[],
  categories: [
    { id: 'cotton', name: 'Cotton', imageUrl: 'cotton.png', description: 'Organic cotton' },
    { id: 'linen', name: 'Linen', imageUrl: 'linen.png' },
    { id: 'wool', name: 'Wool', imageUrl: 'wool.png' },
  ] as FabricCategory[],
  fabrics: [
    { id: 'f1', articleId: 'art_shirt', categoryId: 'cotton', name: 'Cotton Shirt', price: 499 },
    { id: 'f2', articleId: 'art_shirt', categoryId: 'linen', name: 'Linen Shirt', price: 0 },
    { id: 'f3', articleId: 'art_pant', categoryId: 'wool', name: 'Wool Pant', price: 0 },
  ] as Fabric[],
  variants: [
    { id: 'v1', fabricId: 'f1', colorName: 'Mint', isDefault: true },
    { id: 'v1b', fabricId: 'f1', colorName: 'Sky' },
    { id: 'v2', fabricId: 'f2', isDefault: true },
    { id: 'v3', fabricId: 'f3', isDefault: true },
  ] as FabricVariant[],
  images: [
    { id: 'i1b', variantId: 'v1', url: 'f1-back.png', alt: 'back', sortOrder: 2 },
    { id: 'i1a', variantId: 'v1', url: 'f1-front.png', alt: 'front', sortOrder: 1 },
    { id: 'i1s', variantId: 'v1b', url: 'f1-sky.png', alt: 'sky', sortOrder: 1 },
    { id: 'i2', variantId: 'v2', url: 'f2.png', alt: 'linen', sortOrder: 1 },
    { id: 'i3', variantId: 'v3', url: 'f3.png', alt: 'wool', sortOrder: 1 },
  ] as FabricImage[],
};

/** MOCK.fabrics as the JSON/API sends them (price in paise). */
export const FABRIC_DTOS: FabricDto[] = MOCK.fabrics.map(({ price, ...f }) => ({ ...f, priceMinor: Math.round(price * 100) }));

export const URLS = {
  articles: 'assets/mock-data/articles/articles.json',
  categories: 'assets/mock-data/fabric/fabric-categories.json',
  fabrics: 'assets/mock-data/fabric/fabrics.json',
  variants: 'assets/mock-data/fabric/fabric-variants.json',
  images: 'assets/mock-data/fabric/fabric-images.json',
};
