import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  MapPin,
  Package,
  Phone,
  Plus,
  RefreshCw,
  Save,
  Search,
  Truck,
  User,
  X,
} from 'lucide-react';
import { adminApi, api, clearAdminToken } from '../services/api';
import { formatXof, getApiErrorMessage } from '../lib/format';
import type { DeliveryRateDTO } from '../types/admin';

type PeriodFilter = '1D' | '7D' | '30D' | 'ALL';
type ZoneFilter = 'ALL' | 'ABIDJAN' | 'INTERIOR' | 'PICKUP';
type DeliveryOrderStatus = 'PENDING_DISPATCH' | 'IN_TRANSIT' | 'DELIVERED' | 'CANCELLED';

interface DeliveryOrderSummary {
  id: string;
  reference: string;
  rateCode: string;
  zoneType: 'ABIDJAN' | 'INTERIOR' | 'PICKUP';
  customerName: string;
  customerPhone: string;
  customerEmail?: string | null;
  communeOrCity: string;
  addressDetail: string;
  deliveryFeeXof: number;
  orderTotalXof: number;
  itemsCount: number;
  itemsSummary: string;
  deliveryStatus: DeliveryOrderStatus;
  createdAt: string;
}

const PERIOD_OPTIONS: Array<{ id: PeriodFilter; label: string; days?: number }> = [
  { id: '1D', label: '1 jour', days: 1 },
  { id: '7D', label: '7 jours', days: 7 },
  { id: '30D', label: '1 mois', days: 30 },
  { id: 'ALL', label: 'Tout' },
];

const DELIVERY_STATUS_META: Record<
  DeliveryOrderStatus,
  { label: string; cls: string }
> = {
  PENDING_DISPATCH: {
    label: 'À expédier',
    cls: 'bg-amber-50 text-amber-700 border-amber-200',
  },
  IN_TRANSIT: {
    label: 'En cours',
    cls: 'bg-sky-50 text-sky-700 border-sky-200',
  },
  DELIVERED: {
    label: 'Livrée',
    cls: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  CANCELLED: {
    label: 'Annulée',
    cls: 'bg-red-50 text-red-700 border-red-200',
  },
};

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
}

function pickString(sources: Array<Record<string, unknown>>, keys: string[], fallback = ''): string {
  for (const src of sources) {
    for (const key of keys) {
      const val = src[key];
      if (typeof val === 'string' && val.trim()) return val.trim();
    }
  }
  return fallback;
}

function pickNumber(sources: Array<Record<string, unknown>>, keys: string[], fallback = 0): number {
  for (const src of sources) {
    for (const key of keys) {
      const val = src[key];
      if (typeof val === 'number' && Number.isFinite(val)) return val;
      if (typeof val === 'string' && val.trim()) {
        const parsed = Number(val.replace(/\s+/g, ''));
        if (Number.isFinite(parsed)) return parsed;
      }
    }
  }
  return fallback;
}

function isUnauthorizedError(err: unknown): boolean {
  const rec = asRecord(err);
  const response = asRecord(rec.response);
  if (response.status === 401) return true;
  const data = asRecord(response.data);
  const errObj = asRecord(data.error);
  const msg = String(errObj.message ?? data.message ?? rec.message ?? '').toLowerCase();
  return (
    msg.includes('jeton expiré') ||
    msg.includes('invalide') ||
    msg.includes('unauthorized') ||
    msg.includes('invalid token')
  );
}

function normalizeZoneType(raw: string): 'ABIDJAN' | 'INTERIOR' | 'PICKUP' {
  const upper = raw.toUpperCase();
  if (upper.includes('PICKUP') || upper.includes('RETRAIT')) return 'PICKUP';
  if (upper.includes('INTERIOR') || upper.includes('INTERIEUR')) return 'INTERIOR';
  return 'ABIDJAN';
}

function mapDeliveryStatus(rawStatus: string): DeliveryOrderStatus {
  switch (rawStatus.toUpperCase()) {
    case 'DELIVERED':
      return 'DELIVERED';
    case 'CANCELLED':
      return 'CANCELLED';
    case 'SHIPPED':
    case 'IN_TRANSIT':
      return 'IN_TRANSIT';
    default:
      return 'PENDING_DISPATCH';
  }
}

function extractRates(payload: unknown): DeliveryRateDTO[] {
  const rec = asRecord(payload);
  const rawList = Array.isArray(payload)
    ? payload
    : Array.isArray(rec.rates)
      ? rec.rates
      : Array.isArray(rec.items)
        ? rec.items
        : Array.isArray(rec.data)
          ? rec.data
          : [];

  return rawList
    .map((item, idx) => {
      const r = asRecord(item);
      const code = pickString([r], ['code'], `ZONE_${idx + 1}`);
      const zoneType = normalizeZoneType(pickString([r], ['zoneType'], 'ABIDJAN'));
      return {
        code,
        zoneType,
        labelFr: pickString([r], ['labelFr', 'label', 'name'], code),
        labelEn: pickString([r], ['labelEn', 'labelFr', 'code'], code),
        city: pickString([r], ['city', 'ville'], 'Abidjan'),
        commune: pickString([r], ['commune'], '') || null,
        feeXof: Math.max(0, pickNumber([r], ['feeXof', 'fee'], 0)),
        etaTextFr: pickString([r], ['etaTextFr', 'etaText'], 'Délai standard'),
        isActive: typeof r.isActive === 'boolean' ? r.isActive : true,
      } satisfies DeliveryRateDTO;
    })
    .filter((r) => Boolean(r.code));
}

function extractOrders(payload: unknown): DeliveryOrderSummary[] {
  const rec = asRecord(payload);
  const rawList = Array.isArray(payload)
    ? payload
    : Array.isArray(rec.orders)
      ? rec.orders
      : Array.isArray(rec.items)
        ? rec.items
        : Array.isArray(rec.data)
          ? rec.data
          : [];

  return rawList.map((raw, idx) => {
    const r = asRecord(raw);
    const user = asRecord(r.user);
    const address = asRecord(r.address ?? r.shippingAddress);
    const deliveryRate = asRecord(r.deliveryRate);

    const rawItems = Array.isArray(r.items) ? r.items : [];
    const itemsCount = rawItems.reduce((sum, it) => {
      const ir = asRecord(it);
      return sum + Math.max(1, pickNumber([ir], ['quantity', 'qty'], 1));
    }, 0);

    const itemsSummary =
      rawItems.length > 0
        ? rawItems
            .map((it) => {
              const ir = asRecord(it);
              const prod = asRecord(ir.product);
              const name = pickString([ir, prod], ['productName', 'titleFr', 'name'], 'Article');
              const qty = Math.max(1, pickNumber([ir], ['quantity', 'qty'], 1));
              return `${name} ×${qty}`;
            })
            .join(', ')
        : 'Articles non détaillés';

    const commune = pickString([address, r], ['commune', 'district', 'quartier'], '');
    const city = pickString([address, deliveryRate, r], ['city', 'ville'], '');
    const street = pickString([address, r], ['street', 'line1', 'adresse'], '');

    return {
      id: pickString([r], ['id'], `ord-${idx}`),
      reference: pickString([r], ['orderNumber', 'reference', 'code'], `CMD-${idx + 1}`),
      rateCode: pickString([deliveryRate, r], ['code', 'rateCode'], 'STANDARD'),
      zoneType: normalizeZoneType(
        pickString([deliveryRate, address, r], ['zoneType', 'deliveryZoneType'], 'ABIDJAN')
      ),
      customerName: pickString([user, r], ['fullName', 'customerName', 'name'], 'Client'),
      customerPhone: pickString([user, address, r], ['phone', 'customerPhone'], '—'),
      customerEmail: pickString([user, r], ['email', 'customerEmail'], '') || null,
      communeOrCity: commune || city || 'Zone non précisée',
      addressDetail: street || pickString([r], ['notes'], '') || 'Adresse non précisée',
      deliveryFeeXof: Math.max(0, pickNumber([r], ['deliveryFeeXof', 'shippingFeeXof', 'deliveryFee'], 0)),
      orderTotalXof: Math.max(0, pickNumber([r], ['totalXof', 'total'], 0)),
      itemsCount,
      itemsSummary,
      deliveryStatus: mapDeliveryStatus(pickString([r], ['status'], 'PENDING_DISPATCH')),
      createdAt: pickString([r], ['createdAt'], new Date().toISOString()),
    };
  });
}

function isWithinPeriod(createdAt: string, period: PeriodFilter): boolean {
  if (period === 'ALL') return true;
  const opt = PERIOD_OPTIONS.find((p) => p.id === period);
  if (!opt?.days) return true;
  const ts = Date.parse(createdAt);
  if (Number.isNaN(ts)) return true;
  return ts >= Date.now() - opt.days * 24 * 60 * 60 * 1000;
}

export function DeliveryRatesPage() {
  const [rates, setRates] = useState<DeliveryRateDTO[]>([]);
  const [orders, setOrders] = useState<DeliveryOrderSummary[]>([]);

  const [loading, setLoading] = useState(true);
  const [savingCode, setSavingCode] = useState<string | null>(null);
  const [creatingRate, setCreatingRate] = useState(false);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [authExpired, setAuthExpired] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [newRate, setNewRate] = useState<DeliveryRateDTO>({
    code: '',
    zoneType: 'ABIDJAN',
    labelFr: '',
    labelEn: '',
    city: 'Abidjan',
    commune: '',
    feeXof: 1500,
    etaTextFr: 'Livraison sous 24h',
    isActive: true,
  });

  const [periodFilter, setPeriodFilter] = useState<PeriodFilter>('30D');
  const [zoneFilter, setZoneFilter] = useState<ZoneFilter>('ALL');
  const [search, setSearch] = useState('');
  const [selectedOrder, setSelectedOrder] = useState<DeliveryOrderSummary | null>(null);

  async function loadDeliveryData() {
    setLoading(true);
    setError(null);
    setAuthExpired(false);

    try {
      const [ratesRes, ordersRes] = await Promise.allSettled([
        api.get<unknown>('/admin/delivery-rates'),
        api.get<unknown>('/admin/orders', { params: { limit: 100 } }),
      ]);

      const errors: string[] = [];

      if (ratesRes.status === 'fulfilled') {
        setRates(extractRates(ratesRes.value.data));
      } else {
        setRates([]);
        if (isUnauthorizedError(ratesRes.reason)) {
          clearAdminToken();
          setAuthExpired(true);
          errors.push('Jeton expiré ou invalide sur /admin/delivery-rates.');
        } else {
          errors.push(getApiErrorMessage(ratesRes.reason, 'Impossible de charger les tarifs.'));
        }
      }

      if (ordersRes.status === 'fulfilled') {
        setOrders(extractOrders(ordersRes.value.data));
      } else {
        setOrders([]);
        if (isUnauthorizedError(ordersRes.reason)) {
          clearAdminToken();
          setAuthExpired(true);
          errors.push('Jeton expiré ou invalide sur /admin/orders.');
        } else {
          errors.push(getApiErrorMessage(ordersRes.reason, 'Impossible de charger les commandes.'));
        }
      }

      if (errors.length > 0) {
        setError(errors.join(' '));
      }
    } catch (err) {
      setError(getApiErrorMessage(err, 'Chargement des données logistiques impossible.'));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadDeliveryData();
  }, []);

  const periodOrders = useMemo(
    () => orders.filter((o) => isWithinPeriod(o.createdAt, periodFilter)),
    [orders, periodFilter]
  );

  const filteredRates = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rates.filter((r) => {
      if (zoneFilter !== 'ALL' && r.zoneType !== zoneFilter) return false;
      if (!q) return true;
      return (
        r.code.toLowerCase().includes(q) ||
        r.labelFr.toLowerCase().includes(q) ||
        r.city.toLowerCase().includes(q) ||
        (r.commune ?? '').toLowerCase().includes(q)
      );
    });
  }, [rates, zoneFilter, search]);

  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...periodOrders]
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .filter((o) => {
        if (zoneFilter !== 'ALL' && o.zoneType !== zoneFilter) return false;
        if (!q) return true;
        return (
          o.reference.toLowerCase().includes(q) ||
          o.customerName.toLowerCase().includes(q) ||
          o.customerPhone.toLowerCase().includes(q) ||
          o.communeOrCity.toLowerCase().includes(q) ||
          o.rateCode.toLowerCase().includes(q)
        );
      });
  }, [periodOrders, zoneFilter, search]);

  const kpis = useMemo(() => {
    const activeRates = rates.filter((r) => r.isActive).length;
    const avgFee =
      rates.length > 0
        ? Math.round(rates.reduce((sum, r) => sum + r.feeXof, 0) / rates.length)
        : 0;
    const totalFeesXof = periodOrders
      .filter((o) => o.deliveryStatus !== 'CANCELLED')
      .reduce((sum, o) => sum + o.deliveryFeeXof, 0);
    const inTransit = periodOrders.filter(
      (o) => o.deliveryStatus === 'IN_TRANSIT' || o.deliveryStatus === 'PENDING_DISPATCH'
    ).length;

    return {
      activeRates,
      avgFee,
      ordersCount: periodOrders.length,
      totalFeesXof,
      inTransit,
    };
  }, [rates, periodOrders]);

  async function handleSaveRate(rate: DeliveryRateDTO) {
    setSavingCode(rate.code);
    setError(null);
    setFeedback(null);
    try {
      const { data } = await adminApi.upsertDeliveryRate(rate);
      const saved = data.rate ?? rate;
      setRates((prev) =>
        prev.map((item) => (item.code === rate.code ? saved : item))
      );
      setFeedback(`Tarif ${saved.code} enregistré (${formatXof(saved.feeXof)}).`);
    } catch (err) {
      if (isUnauthorizedError(err)) {
        clearAdminToken();
        setAuthExpired(true);
      }
      setError(getApiErrorMessage(err, 'Enregistrement du tarif impossible.'));
    } finally {
      setSavingCode(null);
    }
  }

  async function handleCreateRate(e: React.FormEvent) {
    e.preventDefault();
    const cleanCode = newRate.code.trim().toUpperCase();
    const cleanLabel = newRate.labelFr.trim();
    if (!cleanCode || !cleanLabel) {
      setError('Le code et le libellé de la zone sont requis.');
      return;
    }

    setCreatingRate(true);
    setError(null);
    setFeedback(null);
    try {
      const payload: DeliveryRateDTO = {
        ...newRate,
        code: cleanCode,
        labelFr: cleanLabel,
        labelEn: (newRate.labelEn || cleanLabel).trim(),
        city: newRate.city.trim() || 'Abidjan',
        commune: newRate.commune?.trim() || null,
        feeXof: Math.max(0, Number(newRate.feeXof) || 0),
        etaTextFr: newRate.etaTextFr.trim() || 'Livraison sous 24h',
      };
      const { data } = await adminApi.upsertDeliveryRate(payload);
      const saved = data.rate ?? payload;
      setRates((prev) => {
        const exists = prev.some((r) => r.code === saved.code);
        return exists ? prev.map((r) => (r.code === saved.code ? saved : r)) : [saved, ...prev];
      });
      setFeedback(`Tarif ${saved.code} ajouté (${formatXof(saved.feeXof)}).`);
      setShowCreateForm(false);
      setNewRate({
        code: '',
        zoneType: 'ABIDJAN',
        labelFr: '',
        labelEn: '',
        city: 'Abidjan',
        commune: '',
        feeXof: 1500,
        etaTextFr: 'Livraison sous 24h',
        isActive: true,
      });
    } catch (err) {
      if (isUnauthorizedError(err)) {
        clearAdminToken();
        setAuthExpired(true);
      }
      setError(getApiErrorMessage(err, 'Création du tarif impossible.'));
    } finally {
      setCreatingRate(false);
    }
  }

  return (
    <div className="h-[calc(100vh-5rem)] flex flex-col gap-4 overflow-hidden">
      <div className="shrink-0 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-orange-600">
            DJOR-GBAYE • Logistique XOF
          </p>
          <h2 className="text-2xl font-black text-gray-900">
            Zones de livraison & expéditions
          </h2>
          <p className="text-sm text-gray-500">
            Tarifs Abidjan / Intérieur / Retrait, tri par période et suivi client.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setShowCreateForm((prev) => !prev)}
            className="px-3.5 py-2.5 rounded-xl bg-orange-600 text-white text-sm font-bold hover:bg-orange-700 transition inline-flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            Nouveau tarif
          </button>
          <button
            type="button"
            onClick={() => void loadDeliveryData()}
            disabled={loading}
            className="px-3.5 py-2.5 rounded-xl border border-gray-200 bg-white text-sm font-semibold text-gray-700 hover:bg-orange-50 transition inline-flex items-center gap-2"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            Actualiser
          </button>
        </div>
      </div>

      {showCreateForm && (
        <form
          onSubmit={(e) => void handleCreateRate(e)}
          className="shrink-0 bg-white border border-orange-200 rounded-2xl p-4 shadow-sm grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end"
        >
          <div>
            <label className="block text-[11px] font-bold uppercase text-gray-500 mb-1">Code</label>
            <input
              type="text"
              required
              value={newRate.code}
              onChange={(e) => setNewRate((p) => ({ ...p, code: e.target.value }))}
              placeholder="ABJ_YOPOUGON"
              className="w-full px-3 py-2 rounded-xl border border-gray-200 text-xs font-semibold"
            />
          </div>
          <div className="lg:col-span-2">
            <label className="block text-[11px] font-bold uppercase text-gray-500 mb-1">Libellé FR</label>
            <input
              type="text"
              required
              value={newRate.labelFr}
              onChange={(e) => setNewRate((p) => ({ ...p, labelFr: e.target.value }))}
              placeholder="Abidjan — Yopougon"
              className="w-full px-3 py-2 rounded-xl border border-gray-200 text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold uppercase text-gray-500 mb-1">Zone</label>
            <select
              value={newRate.zoneType}
              onChange={(e) =>
                setNewRate((p) => ({ ...p, zoneType: e.target.value as DeliveryRateDTO['zoneType'] }))
              }
              className="w-full px-3 py-2 rounded-xl border border-gray-200 text-xs font-semibold"
            >
              <option value="ABIDJAN">ABIDJAN</option>
              <option value="INTERIOR">INTERIOR</option>
              <option value="PICKUP">PICKUP</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-bold uppercase text-gray-500 mb-1">Tarif XOF</label>
            <input
              type="number"
              min={0}
              step={100}
              value={newRate.feeXof}
              onChange={(e) => setNewRate((p) => ({ ...p, feeXof: Math.max(0, Number(e.target.value) || 0) }))}
              className="w-full px-3 py-2 rounded-xl border border-gray-200 text-xs font-bold"
            />
          </div>
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={creatingRate}
              className="flex-1 px-3 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 disabled:opacity-60"
            >
              {creatingRate ? '…' : 'Enregistrer'}
            </button>
            <button
              type="button"
              onClick={() => setShowCreateForm(false)}
              className="px-3 py-2 rounded-xl border border-gray-200 text-xs font-bold text-gray-600"
            >
              Annuler
            </button>
          </div>
        </form>
      )}

      <div className="shrink-0 grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white border border-orange-100 rounded-2xl p-4 shadow-sm">
          <p className="text-[11px] font-bold uppercase text-gray-500">Zones actives</p>
          <p className="text-xl font-black text-gray-900 mt-1">
            {kpis.activeRates} / {rates.length}
          </p>
          <p className="text-[11px] text-gray-500 mt-0.5">Moy. {formatXof(kpis.avgFee)}</p>
        </div>
        <div className="bg-white border border-orange-100 rounded-2xl p-4 shadow-sm">
          <p className="text-[11px] font-bold uppercase text-gray-500">Colis (période)</p>
          <p className="text-xl font-black text-gray-900 mt-1">{kpis.ordersCount}</p>
          <p className="text-[11px] text-orange-600 font-semibold mt-0.5">
            {kpis.inTransit} à traiter / transit
          </p>
        </div>
        <div className="bg-white border border-orange-100 rounded-2xl p-4 shadow-sm">
          <p className="text-[11px] font-bold uppercase text-gray-500">Frais livraison</p>
          <p className="text-xl font-black text-emerald-700 mt-1">{formatXof(kpis.totalFeesXof)}</p>
          <p className="text-[11px] text-gray-500 mt-0.5">Hors annulées</p>
        </div>
        <div className="bg-white border border-orange-100 rounded-2xl p-4 shadow-sm">
          <p className="text-[11px] font-bold uppercase text-gray-500">Source données</p>
          <p className="text-sm font-black text-gray-900 mt-1.5">
            {authExpired ? 'Session expirée' : 'API Live'}
          </p>
          <p className="text-[11px] text-gray-500 mt-0.5">Cliquez sur une commande</p>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="shrink-0 rounded-2xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700 flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
          {authExpired && (
            <button
              type="button"
              onClick={() => window.location.assign('/admin/login')}
              className="px-3 py-1 rounded-lg bg-red-600 text-white text-xs font-bold hover:bg-red-700"
            >
              Reconnecter
            </button>
          )}
        </div>
      )}

      {feedback && (
        <div className="shrink-0 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      <div className="flex-1 min-h-0 flex flex-col bg-white border border-orange-100 rounded-3xl shadow-sm overflow-hidden">
        <div className="shrink-0 p-4 border-b border-gray-100 flex flex-col lg:flex-row lg:items-center gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Zone, commune, référence commande, client, téléphone…"
              className="w-full pl-10 pr-4 py-2 rounded-xl border border-gray-200 bg-gray-50 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-600"
            />
          </div>

          <div className="inline-flex items-center gap-1 flex-wrap">
            <Calendar className="w-3.5 h-3.5 text-orange-600 mr-0.5" />
            {PERIOD_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setPeriodFilter(opt.id)}
                className={`px-2.5 py-1.5 rounded-xl text-xs font-bold transition ${
                  periodFilter === opt.id
                    ? 'bg-orange-600 text-white'
                    : 'bg-gray-50 border border-gray-200 text-gray-700 hover:bg-orange-50'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <select
            value={zoneFilter}
            onChange={(e) => setZoneFilter(e.target.value as ZoneFilter)}
            className="px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 text-xs font-bold text-gray-700"
          >
            <option value="ALL">Toutes zones</option>
            <option value="ABIDJAN">Abidjan</option>
            <option value="INTERIOR">Intérieur</option>
            <option value="PICKUP">Retrait</option>
          </select>
        </div>

        <div className="flex-1 min-h-0 grid grid-cols-1 xl:grid-cols-3">
          <div className="xl:col-span-2 min-h-0 overflow-auto p-4 sm:p-5 space-y-6 border-b xl:border-b-0 xl:border-r border-gray-100">
            <div className="space-y-2.5">
              <h3 className="text-xs font-black uppercase tracking-wider text-gray-600 inline-flex items-center gap-1.5">
                <Truck className="w-3.5 h-3.5 text-orange-600" />
                Grille tarifaire ({filteredRates.length})
              </h3>

              <div className="overflow-x-auto rounded-2xl border border-gray-100">
                <table className="w-full text-left border-collapse text-sm">
                  <thead className="sticky top-0 z-10 bg-orange-50/95 border-b border-orange-100 text-[11px] font-black uppercase text-gray-600">
                    <tr>
                      <th className="py-2.5 px-3">Zone / Libellé</th>
                      <th className="py-2.5 px-3">Type</th>
                      <th className="py-2.5 px-3">Tarif XOF</th>
                      <th className="py-2.5 px-3">Statut</th>
                      <th className="py-2.5 px-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {loading ? (
                      <tr>
                        <td colSpan={5} className="py-6 text-center text-xs text-gray-500">
                          Chargement des tarifs…
                        </td>
                      </tr>
                    ) : filteredRates.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-6 text-center text-xs text-gray-500">
                          Aucun tarif configuré via l&apos;API.
                        </td>
                      </tr>
                    ) : (
                      filteredRates.map((rate) => (
                        <tr key={rate.code} className="hover:bg-orange-50/30">
                          <td className="py-2.5 px-3">
                            <p className="font-bold text-gray-900">{rate.labelFr}</p>
                            <p className="text-[11px] text-gray-500">{rate.etaTextFr}</p>
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-orange-50 text-orange-700">
                              {rate.zoneType}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <input
                              type="number"
                              min={0}
                              step={100}
                              value={rate.feeXof}
                              onChange={(e) => {
                                const nextFee = Math.max(0, Number(e.target.value) || 0);
                                setRates((prev) =>
                                  prev.map((item) =>
                                    item.code === rate.code ? { ...item, feeXof: nextFee } : item
                                  )
                                );
                              }}
                              className="w-28 px-2.5 py-1.5 rounded-lg border border-gray-200 bg-gray-50 text-xs font-bold"
                            />
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() =>
                                setRates((prev) =>
                                  prev.map((item) =>
                                    item.code === rate.code
                                      ? { ...item, isActive: !item.isActive }
                                      : item
                                  )
                                )
                              }
                              className={`text-xs font-bold px-2.5 py-1 rounded-full ${
                                rate.isActive
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : 'bg-gray-100 text-gray-600'
                              }`}
                            >
                              {rate.isActive ? 'Actif' : 'Inactif'}
                            </button>
                          </td>
                          <td className="py-2.5 px-3 text-right whitespace-nowrap">
                            <button
                              type="button"
                              disabled={savingCode === rate.code || authExpired}
                              onClick={() => void handleSaveRate(rate)}
                              className="px-3 py-1.5 rounded-xl bg-orange-600 text-white text-xs font-bold hover:bg-orange-700 disabled:opacity-60 inline-flex items-center gap-1"
                            >
                              <Save className="w-3.5 h-3.5" />
                              {savingCode === rate.code ? '…' : 'Sauver'}
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="space-y-2.5">
              <h3 className="text-xs font-black uppercase tracking-wider text-gray-600 inline-flex items-center gap-1.5">
                <Package className="w-3.5 h-3.5 text-orange-600" />
                Commandes & clients ({filteredOrders.length})
              </h3>

              <div className="overflow-x-auto rounded-2xl border border-gray-100">
                <table className="w-full text-left border-collapse text-sm">
                  <thead className="sticky top-0 z-10 bg-gray-50 border-b border-gray-200 text-[11px] font-black uppercase text-gray-600">
                    <tr>
                      <th className="py-2.5 px-3">Commande</th>
                      <th className="py-2.5 px-3">Client</th>
                      <th className="py-2.5 px-3">Destination</th>
                      <th className="py-2.5 px-3">Frais</th>
                      <th className="py-2.5 px-3">État</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {loading ? (
                      <tr>
                        <td colSpan={5} className="py-6 text-center text-xs text-gray-500">
                          Chargement des commandes…
                        </td>
                      </tr>
                    ) : filteredOrders.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-6 text-center text-xs text-gray-500">
                          Aucune commande sur cette période.
                        </td>
                      </tr>
                    ) : (
                      filteredOrders.map((order) => {
                        const isSelected = selectedOrder?.id === order.id;
                        const statusMeta = DELIVERY_STATUS_META[order.deliveryStatus];

                        return (
                          <tr
                            key={order.id}
                            onClick={() => setSelectedOrder(order)}
                            className={`cursor-pointer transition ${
                              isSelected ? 'bg-orange-50/80' : 'hover:bg-orange-50/30'
                            }`}
                          >
                            <td className="py-2.5 px-3 whitespace-nowrap">
                              <p className="font-black text-gray-900">{order.reference}</p>
                              <p className="text-[11px] text-gray-500">
                                {new Date(order.createdAt).toLocaleDateString('fr-FR')}
                              </p>
                            </td>
                            <td className="py-2.5 px-3">
                              <p className="font-bold text-gray-900">{order.customerName}</p>
                              <p className="text-[11px] text-gray-500">{order.customerPhone}</p>
                            </td>
                            <td className="py-2.5 px-3">
                              <p className="text-xs font-semibold text-gray-800">
                                {order.communeOrCity}
                              </p>
                              <p className="text-[11px] text-gray-500">{order.zoneType}</p>
                            </td>
                            <td className="py-2.5 px-3 font-bold text-gray-900 whitespace-nowrap">
                              {formatXof(order.deliveryFeeXof)}
                            </td>
                            <td className="py-2.5 px-3 whitespace-nowrap">
                              <span
                                className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${statusMeta.cls}`}
                              >
                                {statusMeta.label}
                              </span>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          <aside className="p-5 overflow-y-auto bg-orange-50/20">
            {!selectedOrder ? (
              <div className="h-full min-h-[220px] flex flex-col items-center justify-center text-center text-sm text-gray-500">
                <User className="w-8 h-8 text-orange-300 mb-2" />
                Sélectionnez une commande dans le tableau pour afficher le client et le colis.
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-2 border-b border-gray-200 pb-3">
                  <div>
                    <p className="text-[11px] font-black uppercase text-orange-600">
                      Fiche commande & client
                    </p>
                    <h3 className="text-lg font-black text-gray-900">
                      {selectedOrder.reference}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedOrder(null)}
                    className="p-1.5 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-white"
                    aria-label="Fermer le détail"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="rounded-2xl bg-white border border-orange-100 p-4 space-y-2 text-xs">
                  <p className="font-black uppercase text-gray-500">Client</p>
                  <p className="text-sm font-bold text-gray-900 flex items-center gap-1.5">
                    <User className="w-3.5 h-3.5 text-orange-600" />
                    {selectedOrder.customerName}
                  </p>
                  <p className="text-gray-700 flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5 text-orange-600" />
                    {selectedOrder.customerPhone}
                  </p>
                  {selectedOrder.customerEmail && (
                    <p className="text-gray-500">{selectedOrder.customerEmail}</p>
                  )}
                  <p className="text-gray-700 flex items-start gap-1.5 pt-1">
                    <MapPin className="w-3.5 h-3.5 text-orange-600 shrink-0 mt-0.5" />
                    <span>
                      {selectedOrder.communeOrCity} — {selectedOrder.addressDetail}
                    </span>
                  </p>
                </div>

                <div className="rounded-2xl bg-white border border-orange-100 p-4 space-y-2 text-xs">
                  <p className="font-black uppercase text-gray-500">Colis & montants</p>
                  <p className="text-gray-800 font-medium">{selectedOrder.itemsSummary}</p>
                  <div className="flex justify-between text-gray-600 pt-2 border-t border-gray-100">
                    <span>Articles</span>
                    <span>{selectedOrder.itemsCount} pcs</span>
                  </div>
                  <div className="flex justify-between text-gray-600">
                    <span>Frais livraison</span>
                    <span>{formatXof(selectedOrder.deliveryFeeXof)}</span>
                  </div>
                  <div className="flex justify-between text-sm font-black text-gray-900 pt-1">
                    <span>Total commande</span>
                    <span className="text-orange-600">
                      {formatXof(selectedOrder.orderTotalXof)}
                    </span>
                  </div>
                </div>
              </div>
            )}
          </aside>
        </div>
      </div>
    </div>
  );
}