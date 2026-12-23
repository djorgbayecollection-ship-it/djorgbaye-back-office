import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Shirt,
  FolderTree,
  Boxes,
  AlertTriangle,
  Plus,
  ArrowRight,
  RefreshCw,
  LogOut,
} from 'lucide-react';
import { adminApi } from '../services/api';
import { formatXof, getApiErrorMessage } from '../lib/format';
import { useAuthStore } from '../store/authStore';
import type { CategoryDTO, ProductDTO } from '../types/admin';

export function DashboardPage() {
  const { user, logout } = useAuthStore();

  const [products, setProducts] = useState<ProductDTO[]>([]);
  const [categories, setCategories] = useState<CategoryDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function loadOverview() {
    setLoading(true);
    setError(null);
    try {
      const [productsRes, categoriesRes] = await Promise.all([
        adminApi.listProducts(),
        adminApi.listCategories(),
      ]);
      setProducts(productsRes.data.products ?? []);
      setCategories(categoriesRes.data.categories ?? []);
    } catch (err) {
      setError(
        getApiErrorMessage(err, 'Impossible de charger les indicateurs du tableau de bord.')
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadOverview();
  }, []);

  const stats = useMemo(() => {
    let totalPhysicalStock = 0;
    let totalReservedStock = 0;
    let lowStockVariants = 0;
    let catalogValueXof = 0;

    for (const product of products) {
      const productVariants = product.variants ?? [];
      if (productVariants.length === 0) {
        catalogValueXof += product.basePriceXof;
      }
      for (const v of productVariants) {
        const stock = v.stockQty ?? 0;
        const reserved = v.reservedQty ?? 0;
        const available =
          typeof v.availableQty === 'number'
            ? v.availableQty
            : Math.max(0, stock - reserved);
        const unitPrice = v.priceXof ?? product.basePriceXof;

        totalPhysicalStock += stock;
        totalReservedStock += reserved;
        catalogValueXof += available * unitPrice;
        if (available <= 5) {
          lowStockVariants += 1;
        }
      }
    }

    const activeProductsCount = products.filter((p) => p.isActive).length;

    return {
      totalProducts: products.length,
      activeProductsCount,
      totalCategories: categories.length,
      totalPhysicalStock,
      totalReservedStock,
      lowStockVariants,
      catalogValueXof,
    };
  }, [products, categories]);

  const recentProducts = useMemo(() => products.slice(0, 5), [products]);

  return (
    <div className="space-y-8">
      {/* En-tête */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-orange-600">
            DJOR-GBAYE • Abidjan
          </p>
          <h2 className="text-2xl font-black text-gray-900 mt-0.5">
            Tableau de bord
          </h2>
          <p className="text-sm text-gray-500 mt-0.5">
            {user?.email ? `Connecté en tant que ${user.email}` : 'Vue stock, catalogue et valeur XOF'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => void loadOverview()}
            disabled={loading}
            className="px-3.5 py-2.5 rounded-xl border border-gray-200 bg-white text-sm font-semibold text-gray-700 hover:bg-orange-50 hover:border-orange-200 transition inline-flex items-center gap-2 disabled:opacity-60"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            Actualiser
          </button>

          <Link
            to="/products"
            className="px-4 py-2.5 rounded-xl bg-orange-600 text-white text-sm font-bold hover:bg-orange-700 transition inline-flex items-center gap-2 shadow-sm"
          >
            <Plus className="w-4 h-4" />
            Nouveau produit
          </Link>

          <button
            type="button"
            onClick={logout}
            className="px-3.5 py-2.5 rounded-xl border border-orange-200 bg-orange-50/60 text-sm font-semibold text-orange-700 hover:bg-orange-100 transition inline-flex items-center gap-2"
          >
            <LogOut className="w-4 h-4" />
            Déconnexion
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          {error}
        </div>
      )}

      {/* Cartes KPI */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-orange-100 rounded-2xl p-5 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-bold uppercase tracking-wider text-gray-500">
              Produits actifs
            </span>
            <Shirt className="w-5 h-5 text-orange-600" />
          </div>
          <p className="text-2xl font-black text-gray-900">
            {loading ? '—' : `${stats.activeProductsCount} / ${stats.totalProducts}`}
          </p>
          <p className="text-xs text-gray-500 mt-1">
            {stats.totalCategories} catégories configurées
          </p>
        </div>

        <div className="bg-white border border-orange-100 rounded-2xl p-5 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-bold uppercase tracking-wider text-gray-500">
              Stock physique
            </span>
            <Boxes className="w-5 h-5 text-orange-600" />
          </div>
          <p className="text-2xl font-black text-gray-900">
            {loading ? '—' : `${stats.totalPhysicalStock} pcs`}
          </p>
          <p className="text-xs text-gray-500 mt-1">
            {stats.totalReservedStock} pcs réservées en commande
          </p>
        </div>

        <div className="bg-white border border-orange-100 rounded-2xl p-5 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-bold uppercase tracking-wider text-gray-500">
              Valeur stock dispo
            </span>
            <FolderTree className="w-5 h-5 text-orange-600" />
          </div>
          <p className="text-2xl font-black text-gray-900">
            {loading ? '—' : formatXof(stats.catalogValueXof)}
          </p>
          <p className="text-xs text-gray-500 mt-1">Estimation hors livraison</p>
        </div>

        <div className="bg-white border border-orange-100 rounded-2xl p-5 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-bold uppercase tracking-wider text-gray-500">
              Alertes stock bas
            </span>
            <AlertTriangle className="w-5 h-5 text-amber-600" />
          </div>
          <p className="text-2xl font-black text-gray-900">
            {loading ? '—' : stats.lowStockVariants}
          </p>
          <p className="text-xs text-gray-500 mt-1">Variantes ≤ 5 unités disponibles</p>
        </div>
      </div>

      {/* Derniers produits & raccourcis */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white border border-orange-100 rounded-3xl p-6 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-base font-black text-gray-900">Derniers produits</h3>
            <Link
              to="/products"
              className="text-xs font-bold text-orange-600 hover:text-orange-700 inline-flex items-center gap-1"
            >
              Tout voir
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {loading ? (
            <p className="text-sm text-gray-500 py-8 text-center">Chargement…</p>
          ) : recentProducts.length === 0 ? (
            <p className="text-sm text-gray-500 py-8 text-center">
              Aucun produit enregistré pour le moment.
            </p>
          ) : (
            <div className="divide-y divide-gray-100">
              {recentProducts.map((product) => {
                const primaryImage =
                  product.images?.find((i) => i.isPrimary)?.url ??
                  product.images?.[0]?.url;
                const totalAvailable = (product.variants ?? []).reduce(
                  (acc, v) =>
                    acc +
                    (typeof v.availableQty === 'number'
                      ? v.availableQty
                      : Math.max(0, (v.stockQty ?? 0) - (v.reservedQty ?? 0))),
                  0
                );

                return (
                  <div
                    key={product.id}
                    className="py-3.5 flex items-center justify-between gap-4"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {primaryImage ? (
                        <img
                          src={primaryImage}
                          alt={product.nameFr}
                          className="w-11 h-11 rounded-xl object-cover border border-gray-100 shrink-0"
                        />
                      ) : (
                        <div className="w-11 h-11 rounded-xl bg-orange-50 text-orange-600 flex items-center justify-center shrink-0">
                          <Shirt className="w-5 h-5" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-gray-900 truncate">
                          {product.nameFr}
                        </p>
                        <p className="text-xs text-gray-500 truncate">
                          {product.category?.nameFr ?? 'Sans catégorie'} • {totalAvailable} dispo
                        </p>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <p className="text-sm font-black text-gray-900">
                        {formatXof(product.basePriceXof)}
                      </p>
                      <span
                        className={`inline-block text-[11px] font-bold px-2 py-0.5 rounded-full ${
                          product.isActive
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-gray-100 text-gray-600'
                        }`}
                      >
                        {product.isActive ? 'Actif' : 'Brouillon'}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="bg-white border border-orange-100 rounded-3xl p-6 shadow-sm flex flex-col justify-between">
          <div>
            <h3 className="text-base font-black text-gray-900 mb-2">Actions rapides</h3>
            <p className="text-xs text-gray-500 mb-5">
              Opérations fréquentes pour la boutique d&apos;Abidjan.
            </p>
            <div className="space-y-2.5">
              <Link
                to="/products"
                className="flex items-center justify-between px-4 py-3 rounded-2xl bg-orange-50/70 hover:bg-orange-100/80 text-sm font-bold text-gray-900 transition"
              >
                <span>Gérer produits & variantes</span>
                <ArrowRight className="w-4 h-4 text-orange-600" />
              </Link>
              <Link
                to="/categories"
                className="flex items-center justify-between px-4 py-3 rounded-2xl bg-gray-50 hover:bg-orange-50/60 text-sm font-semibold text-gray-800 transition"
              >
                <span>Catégories (FR / EN / AR)</span>
                <ArrowRight className="w-4 h-4 text-gray-400" />
              </Link>
              <Link
                to="/delivery-rates"
                className="flex items-center justify-between px-4 py-3 rounded-2xl bg-gray-50 hover:bg-orange-50/60 text-sm font-semibold text-gray-800 transition"
              >
                <span>Tarifs livraison Abidjan</span>
                <ArrowRight className="w-4 h-4 text-gray-400" />
              </Link>
              <Link
                to="/orders"
                className="flex items-center justify-between px-4 py-3 rounded-2xl bg-gray-50 hover:bg-orange-50/60 text-sm font-semibold text-gray-800 transition"
              >
                <span>Suivi des commandes</span>
                <ArrowRight className="w-4 h-4 text-gray-400" />
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}