export type DeliveryZoneType = 'ABIDJAN' | 'INTERIOR' | 'PICKUP';

export interface CategoryDTO {
  id: string;
  slug: string;
  nameFr: string;
  nameEn: string;
  nameAr?: string | null;
  description?: string | null;
  imageUrl?: string | null;
  parentId?: string | null;
  sortOrder: number;
  isActive: boolean;
}

export interface ProductImageInput {
  url: string;
  publicId?: string | null;
  altText?: string | null;
  colorFilter?: string | null;
  sortOrder: number;
  isPrimary: boolean;
}

export interface ProductVariantDTO {
  id?: string;
  sku: string;
  size: string;
  colorName: string;
  colorHex?: string | null;
  priceXof?: number | null;
  stockQty: number;
  reservedQty?: number;
  availableQty?: number;
  isActive: boolean;
}

export interface ProductDTO {
  id: string;
  slug: string;
  categoryId: string;
  category?: { id: string; slug: string; nameFr: string };
  nameFr: string;
  nameEn: string;
  nameAr?: string | null;
  descriptionFr: string;
  descriptionEn?: string | null;
  descriptionAr?: string | null;
  brand: string;
  material?: string | null;
  fit?: string | null;
  careGuide?: string | null;
  basePriceXof: number;
  compareAtXof?: number | null;
  packQty: number;
  packPriceXof?: number | null;
  model3dKey?: string | null;
  isFeatured: boolean;
  isActive: boolean;
  images: ProductImageInput[];
  variants: ProductVariantDTO[];
}

export interface DeliveryRateDTO {
  id?: string;
  code: string;
  zoneType: DeliveryZoneType;
  labelFr: string;
  labelEn: string;
  city: string;
  commune?: string | null;
  feeXof: number;
  etaTextFr: string;
  etaTextEn?: string | null;
  isActive: boolean;
}

export interface UploadResponse {
  url: string;
  publicId: string;
}