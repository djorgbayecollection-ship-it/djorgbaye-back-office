import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Save,
  Plus,
  Trash2,
  Sparkles,
  Package,
  Image as ImageIcon,
  Tag,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Layers,
  Star,
  ChevronUp,
  ChevronDown,
} from 'lucide-react';
import { adminApi } from '../services/api';
import { CloudinaryUploader } from '../components/media/CloudinaryUploader';
import { formatXof, getApiErrorMessage, slugify } from '../lib/format';
import type {
  CategoryDTO,
  ProductDTO,
  ProductImageInput,
  ProductVariantDTO,
} from '../types/admin';

interface VariantDraft {
  id?: string;
  sku: string;
  size: string;
  colorName: string;
  colorHex: string;
  priceXof: string;
  stockQty: string;
  reservedQty: number;
  isActive: boolean;
}

const SIZE_PRESETS = ['S', 'M', 'L', 'XL', 'TU', '39-42', '43-46'];

const COLOR_PRESETS = [
  { name: 'Noir', hex: '#111827' },
  { name: 'Blanc Cassé', hex: '#F4F1EA' },
  { name: 'Orange DJG', hex: '#EA580C' },
  { name: 'Bleu Marine', hex: '#1B2A4A' },
  { name: 'Bordeaux', hex: '#6E1D2B' },
];

const UPLOAD_COMPRESS_THRESHOLD_BYTES = 1_500_000; // ~1.5 Mo
const UPLOAD_MAX_WIDTH = 1800;

export async function compressImageForUpload(
  file: File,
  maxBytes = UPLOAD_COMPRESS_THRESHOLD_BYTES,
  maxWidth = UPLOAD_MAX_WIDTH
): Promise<File> {
  if (file.size <= maxBytes || typeof document === 'undefined') {
    return file;
  }

  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, maxWidth / bitmap.width);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      bitmap.close();
      return file;
    }

    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();

    let quality = 0.82;
    let bestBlob: Blob | null = null;

    while (quality >= 0.45) {
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/webp', quality)
      );
      if (!blob) break;
      bestBlob = blob;
      if (blob.size <= maxBytes) break;
      quality -= 0.1;
    }

    if (!bestBlob || bestBlob.size >= file.size) {
      return file;
    }

    const baseName = file.name.replace(/\.[^.]+$/, '');
    return new File([bestBlob], `${baseName}.webp`, { type: 'image/webp' });
  } catch {
    return file;
  }
}

function createEmptyVariant(brandPrefix = 'DJG', index = 0): VariantDraft {
  return {
    sku: `${brandPrefix}-VAR-${index + 1}`,
    size: 'M',
    colorName: 'Noir',
    colorHex: '#111827',
    priceXof: '',
    stockQty: '10',
    reservedQty: 0,
    isActive: true,
  };
}

function normalizeImagesSelection(
  rawImages: ProductImageInput[],
  preferredPrimaryIndex?: number
): ProductImageInput[] {
  if (rawImages.length === 0) return [];

  const explicitPrimaryIndex =
    typeof preferredPrimaryIndex === 'number' &&
    preferredPrimaryIndex >= 0 &&
    preferredPrimaryIndex < rawImages.length
      ? preferredPrimaryIndex
      : rawImages.findIndex((img) => img.isPrimary);

  const primaryIdx = explicitPrimaryIndex >= 0 ? explicitPrimaryIndex : 0;

  return rawImages.map((img, idx) => ({
    ...img,
    isPrimary: idx === primaryIdx,
    sortOrder: idx,
  }));
}

export function ProductFormPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const isEditMode = Boolean(id);

  const [categories, setCategories] = useState<CategoryDTO[]>([]);
  const [loadingInitial, setLoadingInitial] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Identité & SEO
  const [nameFr, setNameFr] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [nameAr, setNameAr] = useState('');
  const [slug, setSlug] = useState('');
  const [slugManuallyEdited, setSlugManuallyEdited] = useState(false);
  const [categoryId, setCategoryId] = useState('');
  const [brand, setBrand] = useState('DJOR-GBAYE');

  // Descriptions & fiche textile
  const [descriptionFr, setDescriptionFr] = useState('');
  const [descriptionEn, setDescriptionEn] = useState('');
  const [material, setMaterial] = useState('100% Coton peigné 240g/m²');
  const [fit, setFit] = useState('Oversize');
  const [careGuide, setCareGuide] = useState('Lavage à 30°C sur l’envers.');
  const [model3dKey, setModel3dKey] = useState('');

  // Tarification XOF & visibilité
  const [basePriceXof, setBasePriceXof] = useState('12000');
  const [compareAtXof, setCompareAtXof] = useState('');
  const [packQty, setPackQty] = useState('1');
  const [packPriceXof, setPackPriceXof] = useState('');
  const [isFeatured, setIsFeatured] = useState(true);
  const [isActive, setIsActive] = useState(true);

  // Médias Cloudinary & Variantes
  const [images, setImages] = useState<ProductImageInput[]>([]);
  const [variants, setVariants] = useState<VariantDraft[]>([
    createEmptyVariant('DJG', 0),
  ]);

  useEffect(() => {
    let active = true;

    async function loadFormData() {
      setLoadingInitial(true);
      setError(null);
      try {
        const [catsRes, prodsRes] = await Promise.all([
          adminApi.listCategories(),
          isEditMode ? adminApi.listProducts() : Promise.resolve(null),
        ]);

        if (!active) return;

        const cats = catsRes.data.categories ?? [];
        setCategories(cats);

        if (isEditMode && id && prodsRes) {
          const found: ProductDTO | undefined = (prodsRes.data.products ?? []).find(
            (p) => p.id === id
          );
          if (!found) {
            setError('Produit introuvable dans le catalogue.');
          } else {
            setNameFr(found.nameFr ?? '');
            setNameEn(found.nameEn ?? '');
            setNameAr(found.nameAr ?? '');
            setSlug(found.slug ?? '');
            setSlugManuallyEdited(true);
            setCategoryId(found.categoryId ?? cats[0]?.id ?? '');
            setBrand(found.brand ?? 'DJOR-GBAYE');
            setDescriptionFr(found.descriptionFr ?? '');
            setDescriptionEn(found.descriptionEn ?? '');
            setMaterial(found.material ?? '');
            setFit(found.fit ?? '');
            setCareGuide(found.careGuide ?? '');
            setModel3dKey(found.model3dKey ?? '');
            setBasePriceXof(String(found.basePriceXof ?? 0));
            setCompareAtXof(
              found.compareAtXof != null ? String(found.compareAtXof) : ''
            );
            setPackQty(String(found.packQty ?? 1));
            setPackPriceXof(
              found.packPriceXof != null ? String(found.packPriceXof) : ''
            );
            setIsFeatured(Boolean(found.isFeatured));
            setIsActive(Boolean(found.isActive));
            const sorted = [...(found.images ?? [])].sort(
              (a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)
            );
            setImages(normalizeImagesSelection(sorted));
            setVariants(
              (found.variants ?? []).length > 0
                ? found.variants.map((v, idx) => ({
                    id: v.id,
                    sku: v.sku || `DJG-VAR-${idx + 1}`,
                    size: v.size || 'M',
                    colorName: v.colorName || 'Noir',
                    colorHex: v.colorHex || '#111827',
                    priceXof: v.priceXof != null ? String(v.priceXof) : '',
                    stockQty: String(v.stockQty ?? 0),
                    reservedQty: v.reservedQty ?? 0,
                    isActive: v.isActive ?? true,
                  }))
                : [createEmptyVariant('DJG', 0)]
            );
          }
        } else if (cats.length > 0) {
          setCategoryId(cats[0].id);
        }
      } catch (err) {
        if (active) {
          setError(getApiErrorMessage(err, 'Impossible de charger le formulaire.'));
        }
      } finally {
        if (active) setLoadingInitial(false);
      }
    }

    void loadFormData();
    return () => {
      active = false;
    };
  }, [id, isEditMode]);

  function handleImagesChange(nextImages: ProductImageInput[]) {
    setImages(normalizeImagesSelection(nextImages));
  }

  function handleSetPrimaryImage(index: number) {
    setImages((prev) => normalizeImagesSelection(prev, index));
  }

  function handleMoveImage(index: number, direction: -1 | 1) {
    setImages((prev) => {
      const target = index + direction;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const current = copy[index];
      const swap = copy[target];
      if (!current || !swap) return prev;
      copy[index] = swap;
      copy[target] = current;
      return normalizeImagesSelection(copy);
    });
  }

  function handleUpdateImageMeta(
    index: number,
    patch: Partial<Pick<ProductImageInput, 'altText' | 'colorFilter'>>
  ) {
    setImages((prev) =>
      prev.map((img, idx) => (idx === index ? { ...img, ...patch } : img))
    );
  }

  function handleRemoveImage(index: number) {
    setImages((prev) => normalizeImagesSelection(prev.filter((_, idx) => idx !== index)));
  }

  function handleNameFrChange(value: string) {
    setNameFr(value);
    if (!slugManuallyEdited) {
      setSlug(slugify(value));
    }
  }

  function addVariant() {
    setVariants((prev) => [...prev, createEmptyVariant('DJG', prev.length)]);
  }

  function removeVariant(index: number) {
    setVariants((prev) =>
      prev.length <= 1 ? prev : prev.filter((_, idx) => idx !== index)
    );
  }

  function updateVariant(index: number, patch: Partial<VariantDraft>) {
    setVariants((prev) =>
      prev.map((v, idx) => (idx === index ? { ...v, ...patch } : v))
    );
  }

  function autoGenerateSkus() {
    const baseCode = (slug || nameFr || 'PRD')
      .replace(/[^a-zA-Z0-9]+/g, '-')
      .toUpperCase()
      .split('-')
      .filter(Boolean)
      .slice(0, 2)
      .join('-');

    setVariants((prev) =>
      prev.map((v, idx) => {
        const colorCode =
          v.colorName
            .replace(/[^a-zA-Z]+/g, '')
            .slice(0, 3)
            .toUpperCase() || 'CLR';
        const sizeCode =
          v.size.replace(/[^a-zA-Z0-9]+/g, '').toUpperCase() || 'TU';
        return {
          ...v,
          sku: `DJG-${baseCode}-${colorCode}-${sizeCode}-${idx + 1}`,
        };
      })
    );
  }

  const mediaGroups = useMemo(() => {
    const indexed = images.map((img, index) => ({ img, index }));
    const primaryEntry =
      indexed.find((entry) => entry.img.isPrimary) ?? indexed[0] ?? null;
    const secondaryEntries = indexed.filter(
      (entry) => entry.index !== primaryEntry?.index
    );
    return { primaryEntry, secondaryEntries };
  }, [images]);

  const summary = useMemo(() => {
    const base = Math.max(0, Number(basePriceXof) || 0);
    const compare = compareAtXof ? Math.max(0, Number(compareAtXof) || 0) : null;
    const discountPct =
      compare && compare > base
        ? Math.round(((compare - base) / compare) * 100)
        : null;
    const totalStock = variants.reduce(
      (sum, v) => sum + Math.max(0, Number(v.stockQty) || 0),
      0
    );
    const activeVariants = variants.filter((v) => v.isActive).length;
    const primaryImage =
      mediaGroups.primaryEntry?.img.url ?? images[0]?.url ?? null;

    return {
      base,
      compare,
      discountPct,
      totalStock,
      activeVariants,
      primaryImage,
      secondaryCount: mediaGroups.secondaryEntries.length,
    };
  }, [basePriceXof, compareAtXof, variants, images, mediaGroups]);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    const trimmedNameFr = nameFr.trim();
    const finalSlug = (slug.trim() || slugify(trimmedNameFr)).trim();
    const numericBasePrice = Number(basePriceXof);

    if (!trimmedNameFr) {
      setError('Le nom français du produit est obligatoire.');
      return;
    }
    if (!categoryId) {
      setError('Veuillez sélectionner une catégorie.');
      return;
    }
    if (!Number.isFinite(numericBasePrice) || numericBasePrice <= 0) {
      setError('Le prix de base en XOF doit être supérieur à 0.');
      return;
    }

    const orderedSelection = normalizeImagesSelection(images);
    const primaryFirst = [
      ...orderedSelection.filter((img) => img.isPrimary),
      ...orderedSelection.filter((img) => !img.isPrimary),
    ];

    const normalizedImages: ProductImageInput[] = primaryFirst.map((img, idx) => ({
      url: img.url,
      publicId: img.publicId ?? null,
      altText: img.altText?.trim() || trimmedNameFr,
      colorFilter: img.colorFilter?.trim() || null,
      sortOrder: idx,
      isPrimary: idx === 0,
    }));

    const normalizedVariants: ProductVariantDTO[] = variants
      .filter((v) => v.sku.trim() && v.size.trim() && v.colorName.trim())
      .map((v) => ({
        ...(v.id ? { id: v.id } : {}),
        sku: v.sku.trim().toUpperCase(),
        size: v.size.trim(),
        colorName: v.colorName.trim(),
        colorHex: v.colorHex || null,
        priceXof: v.priceXof.trim() ? Math.max(0, Number(v.priceXof) || 0) : null,
        stockQty: Math.max(0, Number(v.stockQty) || 0),
        isActive: v.isActive,
      }));

    if (normalizedVariants.length === 0) {
      setError('Ajoutez au moins une variante valide (SKU, taille, couleur).');
      return;
    }

    const payload: Partial<ProductDTO> = {
      slug: finalSlug,
      categoryId,
      nameFr: trimmedNameFr,
      nameEn: nameEn.trim() || trimmedNameFr,
      nameAr: nameAr.trim() || null,
      descriptionFr:
        descriptionFr.trim() || `${trimmedNameFr} — Collection DJOR-GBAYE.`,
      descriptionEn: descriptionEn.trim() || null,
      brand: brand.trim() || 'DJOR-GBAYE',
      material: material.trim() || null,
      fit: fit.trim() || null,
      careGuide: careGuide.trim() || null,
      model3dKey: model3dKey.trim() || null,
      basePriceXof: Math.round(numericBasePrice),
      compareAtXof: compareAtXof.trim()
        ? Math.max(0, Math.round(Number(compareAtXof) || 0))
        : null,
      packQty: Math.max(1, Math.round(Number(packQty) || 1)),
      packPriceXof: packPriceXof.trim()
        ? Math.max(0, Math.round(Number(packPriceXof) || 0))
        : null,
      isFeatured,
      isActive,
      images: normalizedImages,
      variants: normalizedVariants,
    };

    setSubmitting(true);
    try {
      if (isEditMode && id) {
        const { data } = await adminApi.updateProduct(id, payload);
        const targetProductId = data.product?.id ?? id;
        for (const v of normalizedVariants) {
          if (v.id) {
            await adminApi.updateVariant(v.id, v);
          } else {
            await adminApi.createVariant(targetProductId, v);
          }
        }
        setSuccessMsg('Produit mis à jour avec succès.');
      } else {
        await adminApi.createProduct(payload);
        setSuccessMsg('Produit créé avec succès.');
      }
      navigate('/products', { replace: true });
    } catch (err) {
      setError(getApiErrorMessage(err, 'Enregistrement du produit impossible.'));
    } finally {
      setSubmitting(false);
    }
  }

  if (loadingInitial) {
    return (
      <div className="bg-white border border-orange-100 rounded-3xl p-12 flex flex-col items-center justify-center gap-3 text-gray-600 shadow-sm">
        <Loader2 className="w-7 h-7 text-orange-600 animate-spin" />
        <p className="text-sm font-medium">Chargement de la fiche produit…</p>
      </div>
    );
  }

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-6 pb-10">
      {/* Header sticky */}
      <div className="sticky top-0 z-20 -mx-2 px-2 py-3 bg-orange-50/90 backdrop-blur border-b border-orange-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            to="/products"
            className="p-2.5 rounded-xl bg-white border border-orange-100 text-gray-700 hover:text-orange-600 hover:border-orange-200 transition"
            aria-label="Retour aux produits"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-widest text-orange-600">
              DJOR-GBAYE • Catalogue XOF
            </p>
            <h2 className="text-xl font-black text-gray-900 leading-tight">
              {isEditMode ? 'Modifier le produit' : 'Nouveau produit'}
            </h2>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <Link
            to="/products"
            className="px-4 py-2.5 rounded-xl border border-gray-200 bg-white text-sm font-semibold text-gray-700 hover:bg-gray-50 transition"
          >
            Annuler
          </Link>
          <button
            type="submit"
            disabled={submitting}
            className="px-5 py-2.5 rounded-xl bg-orange-600 text-white text-sm font-bold hover:bg-orange-700 disabled:opacity-60 transition inline-flex items-center gap-2 shadow-sm"
          >
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Enregistrement…
              </>
            ) : (
              <>
                <Save className="w-4 h-4" />
                {isEditMode ? 'Mettre à jour' : 'Publier le produit'}
              </>
            )}
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-2xl border border-red-200 bg-red-50 px-4 py-3.5 text-sm text-red-700"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {successMsg && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3.5 text-sm text-emerald-800">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{successMsg}</span>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 items-start">
        {/* Colonne principale */}
        <div className="xl:col-span-2 space-y-6">
          {/* Identité & SEO */}
          <section className="bg-white border border-orange-100 rounded-3xl p-6 shadow-sm space-y-4">
            <div className="flex items-center gap-2 text-gray-900">
              <Tag className="w-4 h-4 text-orange-600" />
              <h3 className="text-base font-black">Informations générales</h3>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wide text-gray-600 mb-1.5">
                  Nom (FR) *
                </label>
                <input
                  type="text"
                  required
                  value={nameFr}
                  onChange={(e) => handleNameFrChange(e.target.value)}
                  placeholder="T-shirt Oversize DJOR-GBAYE 240g"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-600"
                />
              </div>
              <div>
                <label className="block text-xs font-bold uppercase tracking-wide text-gray-600 mb-1.5">
                  Nom (EN)
                </label>
                <input
                  type="text"
                  value={nameEn}
                  onChange={(e) => setNameEn(e.target.value)}
                  placeholder="DJOR-GBAYE Oversize T-Shirt"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-600"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="md:col-span-2">
                <label className="block text-xs font-bold uppercase tracking-wide text-gray-600 mb-1.5">
                  Slug URL
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={slug}
                    onChange={(e) => {
                      setSlugManuallyEdited(true);
                      setSlug(slugify(e.target.value));
                    }}
                    placeholder="t-shirt-oversize-djor-gbaye-240g"
                    className="flex-1 px-3.5 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm font-mono focus:bg-white focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-600"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setSlugManuallyEdited(false);
                      setSlug(slugify(nameFr));
                    }}
                    className="px-3 py-2 rounded-xl border border-orange-200 bg-orange-50 text-xs font-bold text-orange-700 hover:bg-orange-100 transition"
                    title="Régénérer depuis le nom FR"
                  >
                    Auto
                  </button>
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold uppercase tracking-wide text-gray-600 mb-1.5">
                  Nom (AR)
                </label>
                <input
                  type="text"
                  dir="rtl"
                  value={nameAr}
                  onChange={(e) => setNameAr(e.target.value)}
                  placeholder="تيشيرت"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-600"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wide text-gray-600 mb-1.5">
                  Description (FR)
                </label>
                <textarea
                  rows={3}
                  value={descriptionFr}
                  onChange={(e) => setDescriptionFr(e.target.value)}
                  placeholder="Coton épais, coupe adaptée au climat d'Abidjan…"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-600"
                />
              </div>
              <div>
                <label className="block text-xs font-bold uppercase tracking-wide text-gray-600 mb-1.5">
                  Description (EN)
                </label>
                <textarea
                  rows={3}
                  value={descriptionEn}
                  onChange={(e) => setDescriptionEn(e.target.value)}
                  placeholder="Heavyweight combed cotton, relaxed fit…"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-600"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wide text-gray-600 mb-1.5">
                  Matière
                </label>
                <input
                  type="text"
                  value={material}
                  onChange={(e) => setMaterial(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold uppercase tracking-wide text-gray-600 mb-1.5">
                  Coupe (Fit)
                </label>
                <input
                  type="text"
                  value={fit}
                  onChange={(e) => setFit(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold uppercase tracking-wide text-gray-600 mb-1.5">
                  Entretien
                </label>
                <input
                  type="text"
                  value={careGuide}
                  onChange={(e) => setCareGuide(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm"
                />
              </div>
            </div>
          </section>

          {/* Médias Cloudinary : Image principale + Images secondaires */}
          <section className="bg-white border border-orange-100 rounded-3xl p-6 shadow-sm space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-gray-900">
                <ImageIcon className="w-4 h-4 text-orange-600" />
                <h3 className="text-base font-black">Visuels Cloudinary</h3>
              </div>
              <span className="text-xs font-semibold text-gray-500">
                1 principale • {summary.secondaryCount} secondaire
                {summary.secondaryCount > 1 ? 's' : ''} • Auto-compression &gt; 1,5 Mo
              </span>
            </div>

            <CloudinaryUploader
              images={images}
              onChange={handleImagesChange}
              folder="products"
              maxFileBytes={UPLOAD_COMPRESS_THRESHOLD_BYTES}
              compressFile={compressImageForUpload}
            />

            {images.length > 0 && (
              <div className="space-y-4 pt-2 border-t border-gray-100">
                {/* Image principale */}
                {mediaGroups.primaryEntry && (
                  <div className="rounded-2xl border-2 border-orange-200 bg-orange-50/40 p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-orange-700">
                        <Star className="w-3.5 h-3.5 fill-orange-600 text-orange-600" />
                        Image principale
                      </span>
                      <span className="text-[11px] font-semibold text-orange-700/80">
                        Affichée en couverture
                      </span>
                    </div>

                    <div className="flex flex-col sm:flex-row gap-4 items-start">
                      <img
                        src={mediaGroups.primaryEntry.img.url}
                        alt={mediaGroups.primaryEntry.img.altText || nameFr || 'Image principale'}
                        className="w-28 h-28 rounded-xl object-cover border border-orange-200 bg-white shrink-0"
                      />
                      <div className="flex-1 w-full grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[11px] font-bold uppercase text-gray-600 mb-1">
                            Texte alternatif (alt)
                          </label>
                          <input
                            type="text"
                            value={mediaGroups.primaryEntry.img.altText ?? ''}
                            onChange={(e) =>
                              handleUpdateImageMeta(mediaGroups.primaryEntry!.index, {
                                altText: e.target.value,
                              })
                            }
                            placeholder="Face avant — Noir"
                            className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold uppercase text-gray-600 mb-1">
                            Filtre couleur (optionnel)
                          </label>
                          <input
                            type="text"
                            value={mediaGroups.primaryEntry.img.colorFilter ?? ''}
                            onChange={(e) =>
                              handleUpdateImageMeta(mediaGroups.primaryEntry!.index, {
                                colorFilter: e.target.value,
                              })
                            }
                            placeholder="Noir"
                            className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white text-xs"
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* Images secondaires */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-black uppercase tracking-wider text-gray-600">
                      Images secondaires ({mediaGroups.secondaryEntries.length})
                    </h4>
                    <p className="text-[11px] text-gray-400">
                      Cliquez sur « Définir principale » pour promouvoir une photo
                    </p>
                  </div>

                  {mediaGroups.secondaryEntries.length === 0 ? (
                    <p className="text-xs text-gray-500 rounded-2xl border border-dashed border-gray-200 px-4 py-4 text-center">
                      Aucune image secondaire pour l&apos;instant. Ajoutez d&apos;autres visuels ci-dessus.
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {mediaGroups.secondaryEntries.map(({ img, index }) => (
                        <div
                          key={img.publicId ?? `${img.url}-${index}`}
                          className="rounded-2xl border border-gray-200 bg-gray-50/70 p-3 flex gap-3 items-start"
                        >
                          <img
                            src={img.url}
                            alt={img.altText || `Secondaire ${index + 1}`}
                            className="w-20 h-20 rounded-xl object-cover border border-gray-200 bg-white shrink-0"
                          />
                          <div className="flex-1 min-w-0 space-y-2">
                            <input
                              type="text"
                              value={img.altText ?? ''}
                              onChange={(e) =>
                                handleUpdateImageMeta(index, {
                                  altText: e.target.value,
                                })
                              }
                              placeholder="Légende / angle (ex: Dos, Détail)"
                              className="w-full px-2.5 py-1.5 rounded-lg border border-gray-200 bg-white text-xs"
                            />
                            <input
                              type="text"
                              value={img.colorFilter ?? ''}
                              onChange={(e) =>
                                handleUpdateImageMeta(index, {
                                  colorFilter: e.target.value,
                                })
                              }
                              placeholder="Couleur (optionnel)"
                              className="w-full px-2.5 py-1.5 rounded-lg border border-gray-200 bg-white text-xs"
                            />
                            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                              <button
                                type="button"
                                onClick={() => handleSetPrimaryImage(index)}
                                className="px-2.5 py-1 rounded-lg bg-orange-600 text-white text-[11px] font-bold hover:bg-orange-700 transition inline-flex items-center gap-1"
                              >
                                <Star className="w-3 h-3" />
                                Définir principale
                              </button>
                              <button
                                type="button"
                                onClick={() => handleMoveImage(index, -1)}
                                disabled={index === 0}
                                className="p-1 rounded-lg border border-gray-200 bg-white text-gray-600 hover:text-orange-600 disabled:opacity-35"
                                title="Monter"
                              >
                                <ChevronUp className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleMoveImage(index, 1)}
                                disabled={index === images.length - 1}
                                className="p-1 rounded-lg border border-gray-200 bg-white text-gray-600 hover:text-orange-600 disabled:opacity-35"
                                title="Descendre"
                              >
                                <ChevronDown className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleRemoveImage(index)}
                                className="p-1 rounded-lg border border-gray-200 bg-white text-gray-400 hover:text-red-600 hover:border-red-200 ml-auto"
                                title="Retirer l'image"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </section>

          {/* Variantes & Stock */}
          <section className="bg-white border border-orange-100 rounded-3xl p-6 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-gray-900">
                <Layers className="w-4 h-4 text-orange-600" />
                <h3 className="text-base font-black">Variantes & Stock</h3>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={autoGenerateSkus}
                  className="px-3 py-2 rounded-xl border border-orange-200 bg-orange-50 text-xs font-bold text-orange-700 hover:bg-orange-100 transition inline-flex items-center gap-1.5"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Générer SKUs
                </button>
                <button
                  type="button"
                  onClick={addVariant}
                  className="px-3.5 py-2 rounded-xl bg-gray-900 text-white text-xs font-bold hover:bg-gray-800 transition inline-flex items-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Ajouter variante
                </button>
              </div>
            </div>

            <div className="space-y-3">
              {variants.map((v, idx) => (
                <div
                  key={v.id ?? `variant-${idx}`}
                  className="p-4 rounded-2xl border border-gray-200 bg-gray-50/60 space-y-3"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
                    <div className="lg:col-span-2">
                      <label className="block text-[11px] font-bold uppercase text-gray-500 mb-1">
                        SKU
                      </label>
                      <input
                        type="text"
                        value={v.sku}
                        onChange={(e) =>
                          updateVariant(idx, { sku: e.target.value.toUpperCase() })
                        }
                        className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white text-xs font-mono font-semibold"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold uppercase text-gray-500 mb-1">
                        Taille
                      </label>
                      <input
                        list={`size-presets-${idx}`}
                        type="text"
                        value={v.size}
                        onChange={(e) => updateVariant(idx, { size: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white text-xs font-semibold"
                      />
                      <datalist id={`size-presets-${idx}`}>
                        {SIZE_PRESETS.map((s) => (
                          <option key={s} value={s} />
                        ))}
                      </datalist>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold uppercase text-gray-500 mb-1">
                        Couleur
                      </label>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="color"
                          value={v.colorHex}
                          onChange={(e) =>
                            updateVariant(idx, { colorHex: e.target.value })
                          }
                          className="w-9 h-9 rounded-lg border border-gray-200 bg-white p-0.5 cursor-pointer shrink-0"
                        />
                        <input
                          type="text"
                          value={v.colorName}
                          onChange={(e) =>
                            updateVariant(idx, { colorName: e.target.value })
                          }
                          className="w-full px-2.5 py-2 rounded-xl border border-gray-200 bg-white text-xs"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold uppercase text-gray-500 mb-1">
                        Stock (pcs)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={v.stockQty}
                        onChange={(e) =>
                          updateVariant(idx, { stockQty: e.target.value })
                        }
                        className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white text-xs font-bold"
                      />
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-gray-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={v.isActive}
                          onChange={(e) =>
                            updateVariant(idx, { isActive: e.target.checked })
                          }
                          className="rounded accent-orange-600"
                        />
                        Actif
                      </label>
                      <button
                        type="button"
                        onClick={() => removeVariant(idx)}
                        disabled={variants.length <= 1}
                        className="p-2 rounded-xl text-gray-400 hover:text-red-600 hover:bg-red-50 disabled:opacity-30 transition"
                        title="Supprimer la variante"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-gray-200/70">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {COLOR_PRESETS.map((preset) => (
                        <button
                          key={preset.name}
                          type="button"
                          onClick={() =>
                            updateVariant(idx, {
                              colorName: preset.name,
                              colorHex: preset.hex,
                            })
                          }
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white border border-gray-200 text-[11px] font-medium text-gray-700 hover:border-orange-300 transition"
                        >
                          <span
                            className="w-2.5 h-2.5 rounded-full border border-black/15"
                            style={{ backgroundColor: preset.hex }}
                          />
                          {preset.name}
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center gap-2 text-xs text-gray-500">
                      <span>Prix spécifique (optionnel) :</span>
                      <input
                        type="number"
                        min={0}
                        step={100}
                        value={v.priceXof}
                        onChange={(e) =>
                          updateVariant(idx, { priceXof: e.target.value })
                        }
                        placeholder={String(summary.base)}
                        className="w-28 px-2.5 py-1 rounded-lg border border-gray-200 bg-white text-xs font-semibold text-gray-900"
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>

        {/* Colonne latérale : organisation, prix XOF & aperçu */}
        <aside className="space-y-6 xl:sticky xl:top-20">
          <section className="bg-white border border-orange-100 rounded-3xl p-6 shadow-sm space-y-4">
            <h3 className="text-base font-black text-gray-900">
              Classification & Tarifs (XOF)
            </h3>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wide text-gray-600 mb-1.5">
                Catégorie *
              </label>
              <select
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm font-semibold focus:bg-white focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-600"
              >
                <option value="">Sélectionner…</option>
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.nameFr}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wide text-gray-600 mb-1.5">
                  Prix de base *
                </label>
                <input
                  type="number"
                  min={0}
                  step={100}
                  required
                  value={basePriceXof}
                  onChange={(e) => setBasePriceXof(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm font-bold"
                />
              </div>
              <div>
                <label className="block text-xs font-bold uppercase tracking-wide text-gray-600 mb-1.5">
                  Prix barré
                </label>
                <input
                  type="number"
                  min={0}
                  step={100}
                  value={compareAtXof}
                  onChange={(e) => setCompareAtXof(e.target.value)}
                  placeholder="15000"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wide text-gray-600 mb-1.5">
                  Qté / pack
                </label>
                <input
                  type="number"
                  min={1}
                  value={packQty}
                  onChange={(e) => setPackQty(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold uppercase tracking-wide text-gray-600 mb-1.5">
                  Prix pack XOF
                </label>
                <input
                  type="number"
                  min={0}
                  step={100}
                  value={packPriceXof}
                  onChange={(e) => setPackPriceXof(e.target.value)}
                  placeholder="Optionnel"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wide text-gray-600 mb-1.5">
                Marque
              </label>
              <input
                type="text"
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wide text-gray-600 mb-1.5">
                Clé 3D (optionnel)
              </label>
              <input
                type="text"
                value={model3dKey}
                onChange={(e) => setModel3dKey(e.target.value)}
                placeholder="djorgbaye/tshirt-v1"
                className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 bg-gray-50 text-sm font-mono"
              />
            </div>

            <div className="pt-2 border-t border-gray-100 space-y-2.5">
              <label className="flex items-center justify-between cursor-pointer">
                <span className="text-sm font-semibold text-gray-800">
                  Produit actif en boutique
                </span>
                <input
                  type="checkbox"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                  className="w-4 h-4 accent-orange-600 rounded"
                />
              </label>
              <label className="flex items-center justify-between cursor-pointer">
                <span className="text-sm font-semibold text-gray-800">
                  Mettre en vedette (Accueil)
                </span>
                <input
                  type="checkbox"
                  checked={isFeatured}
                  onChange={(e) => setIsFeatured(e.target.checked)}
                  className="w-4 h-4 accent-orange-600 rounded"
                />
              </label>
            </div>
          </section>

          {/* Aperçu carte produit */}
          <section className="bg-white border border-orange-100 rounded-3xl p-5 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-gray-500">
                Aperçu boutique
              </span>
              {summary.discountPct !== null && (
                <span className="text-[11px] font-black px-2 py-0.5 rounded-full bg-orange-600 text-white">
                  -{summary.discountPct}%
                </span>
              )}
            </div>

            <div className="aspect-square rounded-2xl bg-orange-50/50 border border-orange-100 overflow-hidden flex items-center justify-center">
              {summary.primaryImage ? (
                <img
                  src={summary.primaryImage}
                  alt={nameFr || 'Aperçu produit'}
                  className="w-full h-full object-cover"
                />
              ) : (
                <Package className="w-10 h-10 text-orange-300" />
              )}
            </div>

            {mediaGroups.secondaryEntries.length > 0 && (
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                {mediaGroups.secondaryEntries.map(({ img, index }) => (
                  <img
                    key={`thumb-${img.publicId ?? index}`}
                    src={img.url}
                    alt={img.altText || `Miniature ${index + 1}`}
                    className="w-11 h-11 rounded-lg object-cover border border-gray-200 shrink-0"
                  />
                ))}
              </div>
            )}

            <div>
              <p className="text-sm font-black text-gray-900 truncate">
                {nameFr || 'Nom du produit DJOR-GBAYE'}
              </p>
              <div className="flex items-baseline gap-2 mt-1">
                <span className="text-base font-black text-orange-600">
                  {formatXof(summary.base)}
                </span>
                {summary.compare && summary.compare > summary.base && (
                  <span className="text-xs line-through text-gray-400">
                    {formatXof(summary.compare)}
                  </span>
                )}
              </div>
              <p className="text-xs text-gray-500 mt-1.5">
                {summary.activeVariants} variante{summary.activeVariants > 1 ? 's' : ''} active
                {summary.activeVariants > 1 ? 's' : ''} • {summary.totalStock} pcs en stock
              </p>
            </div>
          </section>
        </aside>
      </div>
    </form>
  );
}