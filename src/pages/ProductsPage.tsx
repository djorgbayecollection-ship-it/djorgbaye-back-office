import { Fragment, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Boxes,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Shirt,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { adminApi } from '../services/api';
import { formatXof, getApiErrorMessage } from '../lib/format';
import type { CategoryDTO, ProductDTO, ProductVariantDTO } from '../types/admin';

function getAvailableQty(v: ProductVariantDTO): number {
  if (typeof v.availableQty === 'number') return Math.max(0, v.availableQty);
  return Math.max(0, (v.stockQty ?? 0) - (v.reservedQty ?? 0));
}

export function ProductsPage() {
  const [products, setProducts] = useState<ProductDTO[]>([]);
  const [categories, setCategories] = useState<CategoryDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [expandedProductId, setExpandedProductId] = useState<string | null>(null);

  const [busyProductId, setBusyProductId] = useState<string | null>(null);
  const [stockDrafts, setStockDrafts] = useState<Record<string, string>>({});
  const [savingVariantId, setSavingVariantId] = useState<string | null>(null);

  async function loadData() {
    setLoading(true);
    setError(null);
    try {
      const [productsRes, categoriesRes] = await Promise.all([
        adminApi.listProducts(),
        adminApi.listCategories(),
      ]);
      const nextProducts = productsRes.data.products ?? [];
      setProducts(nextProducts);
      setCategories(categoriesRes.data.categories ?? []);

      const nextDrafts: Record<string, string> = {};
      for (const p of nextProducts) {
        for (const v of p.variants ?? []) {
          if (v.id) nextDrafts[v.id] = String(v.stockQty ?? 0);
        }
      }
      setStockDrafts(nextDrafts);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Impossible de charger les produits.'));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadData();
  }, []);

  const kpis = useMemo(() => {
    let totalStock = 0;
    let totalReserved = 0;
    let lowStockCount = 0;
    let stockValueXof = 0;

    for (const p of products) {
      for (const v of p.variants ?? []) {
        const qty = v.stockQty ?? 0;
        const available = getAvailableQty(v);
        totalStock += qty;
        totalReserved += v.reservedQty ?? 0;
        stockValueXof += available * (v.priceXof ?? p.basePriceXof);
        if (available <= 5) lowStockCount += 1;
      }
    }

    return {
      total: products.length,
      active: products.filter((p) => p.isActive).length,
      totalStock,
      totalReserved,
      lowStockCount,
      stockValueXof,
    };
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (statusFilter === 'active' && !p.isActive) return false;
      if (statusFilter === 'inactive' && p.isActive) return false;
      if (categoryFilter !== 'all' && p.categoryId !== categoryFilter) return false;
      if (!q) return true;

      const inProduct =
        p.nameFr.toLowerCase().includes(q) ||
        (p.nameEn ?? '').toLowerCase().includes(q) ||
        p.slug.toLowerCase().includes(q) ||
        (p.category?.nameFr ?? '').toLowerCase().includes(q);
      const inVariants = (p.variants ?? []).some(
        (v) =>
          v.sku.toLowerCase().includes(q) ||
          v.colorName.toLowerCase().includes(q) ||
          v.size.toLowerCase().includes(q)
      );
      return inProduct || inVariants;
    });
  }, [products, search, statusFilter, categoryFilter]);

  async function handleToggleField(
    product: ProductDTO,
    field: 'isActive' | 'isFeatured'
  ) {
    setBusyProductId(product.id);
    setError(null);
    setFeedback(null);
    try {
      const nextVal = !product[field];
      const { data } = await adminApi.updateProduct(product.id, {
        [field]: nextVal,
      });
      setProducts((prev) =>
        prev.map((item) =>
          item.id === product.id ? (data.product ?? { ...item, [field]: nextVal }) : item
        )
      );
      setFeedback(
        field === 'isActive'
          ? `« ${product.nameFr} » est maintenant ${nextVal ? 'actif' : 'inactif'}.`
          : `Mise en vedette ${nextVal ? 'activée' : 'retirée'} pour « ${product.nameFr} ».`
      );
    } catch (err) {
      setError(getApiErrorMessage(err, 'Mise à jour impossible.'));
    } finally {
      setBusyProductId(null);
    }
  }

  async function handleDeleteProduct(product: ProductDTO) {
    const confirmed = window.confirm(
      `Supprimer / désactiver « ${product.nameFr} » ?\nSi la route DELETE n'est pas encore active côté API, il sera désactivé et retiré de la boutique.`
    );
    if (!confirmed) return;

    setBusyProductId(product.id);
    setError(null);
    setFeedback(null);
    try {
      const { data } = await adminApi.updateProduct(product.id, {
        isActive: false,
      });
      setProducts((prev) =>
        prev.map((item) =>
          item.id === product.id ? (data.product ?? { ...item, isActive: false }) : item
        )
      );
      if (expandedProductId === product.id) setExpandedProductId(null);
      setFeedback(`« ${product.nameFr} » a été désactivé.`);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Suppression impossible.'));
    } finally {
      setBusyProductId(null);
    }
  }

  async function handleSaveVariantStock(productId: string, variant: ProductVariantDTO) {
    if (!variant.id) return;
    const raw = stockDrafts[variant.id] ?? String(variant.stockQty ?? 0);
    const nextStock = Math.max(0, Math.round(Number(raw) || 0));

    setSavingVariantId(variant.id);
    setError(null);
    setFeedback(null);
    try {
      const { data } = await adminApi.updateVariant(variant.id, {
        stockQty: nextStock,
      });
      const updatedVariant = data.variant ?? { ...variant, stockQty: nextStock };
      setProducts((prev) =>
        prev.map((p) => {
          if (p.id !== productId) return p;
          return {
            ...p,
            variants: (p.variants ?? []).map((v) =>
              v.id === variant.id ? updatedVariant : v
            ),
          };
        })
      );
      setStockDrafts((prev) => ({ ...prev, [variant.id!]: String(nextStock) }));
      setFeedback(`Stock mis à jour pour ${variant.sku} (${nextStock} pcs).`);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Mise à jour du stock impossible.'));
    } finally {
      setSavingVariantId(null);
    }
  }

  return (
    <div className="h-[calc(100vh-5rem)] flex flex-col gap-4 overflow-hidden">
      {/* Zone fixe : En-tête */}
      <div className="shrink-0 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-orange-600">
            DJOR-GBAYE • Catalogue XOF
          </p>
          <h2 className="text-2xl font-black text-gray-900">Produits & Stock</h2>
          <p className="text-sm text-gray-500">
            Gérez vos t-shirts, casquettes, chaussettes, variantes et stocks d&apos;Abidjan.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => void loadData()}
            disabled={loading}
            className="px-3.5 py-2.5 rounded-xl border border-gray-200 bg-white text-sm font-semibold text-gray-700 hover:bg-orange-50 transition inline-flex items-center gap-2 disabled:opacity-60"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            Actualiser
          </button>
          <Link
            to="/products/new"
            className="px-4 py-2.5 rounded-xl bg-orange-600 text-white text-sm font-bold hover:bg-orange-700 transition inline-flex items-center gap-2 shadow-sm"
          >
            <Plus className="w-4 h-4" />
            Nouveau produit
          </Link>
        </div>
      </div>

      {/* Zone fixe : KPI */}
      <div className="shrink-0 grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white border border-orange-100 rounded-2xl p-4 shadow-sm">
          <p className="text-[11px] font-bold uppercase text-gray-500">Catalogue</p>
          <p className="text-xl font-black text-gray-900 mt-1">{kpis.total}</p>
          <p className="text-[11px] text-emerald-700 font-semibold mt-0.5">
            {kpis.active} actifs
          </p>
        </div>
        <div className="bg-white border border-orange-100 rounded-2xl p-4 shadow-sm">
          <p className="text-[11px] font-bold uppercase text-gray-500">Stock physique</p>
          <p className="text-xl font-black text-gray-900 mt-1">{kpis.totalStock} pcs</p>
          <p className="text-[11px] text-gray-500 mt-0.5">
            {kpis.totalReserved} réservées
          </p>
        </div>
        <div className="bg-white border border-orange-100 rounded-2xl p-4 shadow-sm">
          <p className="text-[11px] font-bold uppercase text-gray-500">Valeur stock dispo</p>
          <p className="text-xl font-black text-orange-600 mt-1">
            {formatXof(kpis.stockValueXof)}
          </p>
          <p className="text-[11px] text-gray-500 mt-0.5">Hors livraison</p>
        </div>
        <div className="bg-white border border-orange-100 rounded-2xl p-4 shadow-sm">
          <p className="text-[11px] font-bold uppercase text-gray-500">Alertes ≤ 5 pcs</p>
          <p className="text-xl font-black text-amber-600 mt-1">{kpis.lowStockCount}</p>
          <p className="text-[11px] text-gray-500 mt-0.5">Variantes à réassortir</p>
        </div>
      </div>

      {/* Alertes fixes */}
      {error && (
        <div
          role="alert"
          className="shrink-0 rounded-2xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700 flex items-center gap-2"
        >
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {feedback && (
        <div className="shrink-0 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {/* Conteneur Tableau : barre de filtres fixe + liste scrollable */}
      <div className="flex-1 min-h-0 flex flex-col bg-white border border-orange-100 rounded-3xl shadow-sm overflow-hidden">
        {/* Filtres fixes dans la carte */}
        <div className="shrink-0 p-4 sm:p-5 border-b border-gray-100 flex flex-col md:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher produit, slug, SKU, couleur…"
              className="w-full pl-10 pr-4 py-2 rounded-xl border border-gray-200 bg-gray-50 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-600"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-3.5 py-2 rounded-xl border border-gray-200 bg-gray-50 text-sm font-semibold text-gray-700"
          >
            <option value="all">Toutes catégories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nameFr}
              </option>
            ))}
          </select>

          <div className="inline-flex rounded-xl border border-gray-200 bg-gray-50 p-1">
            {(['all', 'active', 'inactive'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setStatusFilter(mode)}
                className={`px-3 py-1 rounded-lg text-xs font-bold transition ${
                  statusFilter === mode
                    ? 'bg-orange-600 text-white'
                    : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                {mode === 'all' ? 'Tous' : mode === 'active' ? 'Actifs' : 'Inactifs'}
              </button>
            ))}
          </div>
        </div>

        {/* Zone scrollable uniquement pour le corps du tableau */}
        <div className="flex-1 min-h-0 overflow-auto">
          {loading ? (
            <p className="text-sm text-gray-500 py-12 text-center">
              Chargement du catalogue…
            </p>
          ) : filteredProducts.length === 0 ? (
            <p className="text-sm text-gray-500 py-12 text-center">
              Aucun produit ne correspond aux filtres actifs.
            </p>
          ) : (
            <table className="w-full text-left border-collapse text-sm">
              <thead className="sticky top-0 z-10 bg-orange-50/95 backdrop-blur border-b border-orange-100 text-[11px] font-black uppercase tracking-wider text-gray-600">
                <tr>
                  <th className="py-3.5 pl-5 pr-3">Produit</th>
                  <th className="py-3.5 px-3">Catégorie</th>
                  <th className="py-3.5 px-3">Prix</th>
                  <th className="py-3.5 px-3">Stock</th>
                  <th className="py-3.5 px-3">Statut</th>
                  <th className="py-3.5 pl-3 pr-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filteredProducts.map((product) => {
                  const variants = product.variants ?? [];
                  const isExpanded = expandedProductId === product.id;
                  const isBusy = busyProductId === product.id;
                  const thumb =
                    product.images?.find((img) => img.isPrimary)?.url ??
                    product.images?.[0]?.url;

                  const physicalStock = variants.reduce(
                    (acc, v) => acc + (v.stockQty ?? 0),
                    0
                  );
                  const reservedStock = variants.reduce(
                    (acc, v) => acc + (v.reservedQty ?? 0),
                    0
                  );
                  const hasLowStock = variants.some((v) => getAvailableQty(v) <= 5);

                  return (
                    <Fragment key={product.id}>
                      <tr className="hover:bg-orange-50/30 transition">
                        <td className="py-3.5 pl-5 pr-3">
                          <div className="flex items-center gap-3 min-w-[220px]">
                            {thumb ? (
                              <img
                                src={thumb}
                                alt={product.nameFr}
                                className="w-11 h-11 rounded-xl object-cover border border-gray-100 shrink-0"
                              />
                            ) : (
                              <div className="w-11 h-11 rounded-xl bg-orange-50 text-orange-600 flex items-center justify-center shrink-0">
                                <Shirt className="w-5 h-5" />
                              </div>
                            )}
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <p className="font-bold text-gray-900 truncate max-w-[220px]">
                                  {product.nameFr}
                                </p>
                                {product.isFeatured && (
                                  <span className="inline-flex items-center gap-0.5 text-[10px] font-black uppercase px-1.5 py-0.5 rounded-full bg-orange-50 text-orange-700 border border-orange-200">
                                    <Sparkles className="w-2.5 h-2.5" />
                                    Vedette
                                  </span>
                                )}
                              </div>
                              <p className="text-xs text-gray-500 truncate">
                                /{product.slug}
                              </p>
                            </div>
                          </div>
                        </td>

                        <td className="py-3.5 px-3 text-gray-700 whitespace-nowrap">
                          {product.category?.nameFr ?? '—'}
                        </td>

                        <td className="py-3.5 px-3 font-black text-gray-900 whitespace-nowrap">
                          {formatXof(product.basePriceXof)}
                        </td>

                        <td className="py-3.5 px-3 whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <span className="font-bold text-gray-900">
                              {physicalStock} pcs
                            </span>
                            {hasLowStock && (
                              <span className="text-[10px] font-black uppercase px-1.5 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
                                Bas
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-gray-500">
                            {variants.length} var. • {reservedStock} rés.
                          </p>
                        </td>

                        <td className="py-3.5 px-3 whitespace-nowrap">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleToggleField(product, 'isActive')}
                            className={`px-2.5 py-1 rounded-full text-xs font-bold transition ${
                              product.isActive
                                ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                                : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                            }`}
                          >
                            {product.isActive ? 'Actif' : 'Inactif'}
                          </button>
                        </td>

                        <td className="py-3.5 pl-3 pr-5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                void handleToggleField(product, 'isFeatured')
                              }
                              className="px-2.5 py-1.5 rounded-xl border border-gray-200 bg-white text-xs font-semibold text-gray-700 hover:border-orange-300 hover:text-orange-700 transition"
                              title="Mettre en vedette"
                            >
                              Vedette
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                setExpandedProductId(isExpanded ? null : product.id)
                              }
                              className="px-2.5 py-1.5 rounded-xl border border-gray-200 bg-white text-xs font-bold text-gray-700 hover:bg-orange-50 transition inline-flex items-center gap-1"
                            >
                              <Boxes className="w-3.5 h-3.5 text-orange-600" />
                              Stock
                              {isExpanded ? (
                                <ChevronUp className="w-3.5 h-3.5" />
                              ) : (
                                <ChevronDown className="w-3.5 h-3.5" />
                              )}
                            </button>

                            <Link
                              to={`/products/${product.id}/edit`}
                              className="px-2.5 py-1.5 rounded-xl border border-orange-200 bg-orange-50/70 text-xs font-bold text-orange-700 hover:bg-orange-100 transition inline-flex items-center gap-1"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                              Modifier
                            </Link>

                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleDeleteProduct(product)}
                              className="px-2.5 py-1.5 rounded-xl border border-red-200 bg-red-50/70 text-xs font-bold text-red-700 hover:bg-red-100 transition inline-flex items-center gap-1 disabled:opacity-50"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Supprimer
                            </button>
                          </div>
                        </td>
                      </tr>

                      {isExpanded && (
                        <tr className="bg-orange-50/30">
                          <td colSpan={6} className="px-5 py-4">
                            <p className="text-xs font-black uppercase tracking-wider text-gray-600 mb-2.5">
                              Variantes & ajustement rapide du stock
                            </p>
                            {variants.length === 0 ? (
                              <p className="text-xs text-gray-500">Aucune variante.</p>
                            ) : (
                              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
                                {variants.map((v, idx) => {
                                  const key = v.id ?? `${product.id}-${idx}`;
                                  const draftVal =
                                    v.id && stockDrafts[v.id] !== undefined
                                      ? stockDrafts[v.id]
                                      : String(v.stockQty ?? 0);
                                  const available = getAvailableQty(v);

                                  return (
                                    <div
                                      key={key}
                                      className="rounded-xl bg-white border border-gray-200 p-3 flex items-center justify-between gap-3"
                                    >
                                      <div className="min-w-0">
                                        <div className="flex items-center gap-1.5">
                                          <span
                                            className="w-3 h-3 rounded-full border border-black/15 shrink-0"
                                            style={{
                                              backgroundColor: v.colorHex || '#111827',
                                            }}
                                          />
                                          <p className="text-xs font-bold text-gray-900 truncate">
                                            {v.sku} • {v.size} / {v.colorName}
                                          </p>
                                        </div>
                                        <p className="text-[11px] text-gray-500 mt-0.5">
                                          Dispo : <strong>{available}</strong> (rés.{' '}
                                          {v.reservedQty ?? 0})
                                        </p>
                                      </div>

                                      {v.id && (
                                        <div className="flex items-center gap-1.5 shrink-0">
                                          <input
                                            type="number"
                                            min={0}
                                            value={draftVal}
                                            onChange={(e) =>
                                              setStockDrafts((prev) => ({
                                                ...prev,
                                                [v.id!]: e.target.value,
                                              }))
                                            }
                                            className="w-20 px-2.5 py-1.5 rounded-lg border border-gray-200 bg-gray-50 text-xs font-bold"
                                          />
                                          <button
                                            type="button"
                                            disabled={savingVariantId === v.id}
                                            onClick={() =>
                                              void handleSaveVariantStock(product.id, v)
                                            }
                                            className="px-2.5 py-1.5 rounded-lg bg-orange-600 text-white text-xs font-bold hover:bg-orange-700 disabled:opacity-60"
                                          >
                                            {savingVariantId === v.id ? '…' : 'OK'}
                                          </button>
                                        </div>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}