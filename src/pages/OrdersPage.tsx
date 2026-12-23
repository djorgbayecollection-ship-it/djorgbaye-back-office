import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Calendar,
  CheckCircle2,
  Clock,
  LogIn,
  MapPin,
  PackageCheck,
  RefreshCw,
  Repeat,
  RotateCcw,
  Search,
  ShoppingBag,
  Truck,
  XCircle,
} from 'lucide-react';
import { api, clearAdminToken } from '../services/api';
import { formatXof, getApiErrorMessage } from '../lib/format';

export type OrderStatus =
  | 'PENDING_PAYMENT'
  | 'PAID'
  | 'PREPARING'
  | 'SHIPPED'
  | 'DELIVERED'
  | 'CANCELLED'
  | 'EXCHANGE_REQUESTED'
  | 'EXCHANGED';

export type PaymentStatus = 'PENDING' | 'PAID' | 'SUCCEEDED' | 'FAILED' | 'REFUNDED';
type PeriodFilter = '1D' | '7D' | '30D' | 'ALL';
type GroupFilter = 'ALL' | 'IN_PROGRESS' | 'DELIVERED' | 'EXCHANGES' | 'CANCELLED';

export interface AdminOrderItemDTO {
  id: string;
  sku: string;
  titleFr: string;
  size: string;
  colorName: string;
  qty: number;
  unitPriceXof: number;
  variantId?: string;
}

export interface AdminOrderDTO {
  id: string;
  reference: string;
  customerName: string;
  customerPhone: string;
  customerEmail?: string | null;
  communeOrCity: string;
  deliveryAddress?: string | null;
  deliveryZoneType: 'ABIDJAN' | 'INTERIOR' | 'PICKUP';
  deliveryFeeXof: number;
  subtotalXof: number;
  totalXof: number;
  paymentMethod: 'WAVE' | 'ORANGE_MONEY' | 'MTN_MOMO' | 'CASH_ON_DELIVERY';
  paymentStatus: PaymentStatus;
  status: OrderStatus;
  stockReturned?: boolean;
  exchangeNote?: string | null;
  createdAt: string;
  updatedAt?: string;
  items: AdminOrderItemDTO[];
}

interface PatchOrderResponse {
  order?: unknown;
  stockRestocked?: boolean;
  notificationSent?: boolean;
}

const ORDER_STATUS_META: Record<
  OrderStatus,
  { label: string; badgeClass: string }
> = {
  PENDING_PAYMENT: {
    label: 'En attente paiement',
    badgeClass: 'bg-amber-50 text-amber-700 border-amber-200',
  },
  PAID: {
    label: 'Payée',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  PREPARING: {
    label: 'Préparation',
    badgeClass: 'bg-orange-50 text-orange-700 border-orange-200',
  },
  SHIPPED: {
    label: 'En livraison',
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
  },
  DELIVERED: {
    label: 'Livrée',
    badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-300',
  },
  EXCHANGE_REQUESTED: {
    label: 'Échange demandé',
    badgeClass: 'bg-violet-50 text-violet-700 border-violet-200',
  },
  EXCHANGED: {
    label: 'Échangée',
    badgeClass: 'bg-indigo-100 text-indigo-800 border-indigo-300',
  },
  CANCELLED: {
    label: 'Annulée',
    badgeClass: 'bg-red-50 text-red-700 border-red-200',
  },
};

const PERIOD_OPTIONS: Array<{ id: PeriodFilter; label: string; days?: number }> = [
  { id: '1D', label: '1 jour', days: 1 },
  { id: '7D', label: '7 jours', days: 7 },
  { id: '30D', label: '1 mois', days: 30 },
  { id: 'ALL', label: 'Tout' },
];

const GROUP_OPTIONS: Array<{ id: GroupFilter; label: string }> = [
  { id: 'ALL', label: 'Toutes' },
  { id: 'IN_PROGRESS', label: 'En cours' },
  { id: 'DELIVERED', label: 'Livrées' },
  { id: 'EXCHANGES', label: 'Échanges' },
  { id: 'CANCELLED', label: 'Annulées' },
];

const IN_PROGRESS_STATUSES: OrderStatus[] = [
  'PENDING_PAYMENT',
  'PAID',
  'PREPARING',
  'SHIPPED',
];

const EXCHANGE_STATUSES: OrderStatus[] = [
  'EXCHANGE_REQUESTED',
  'EXCHANGED',
];

const FALLBACK_ORDERS: AdminOrderDTO[] = [
  {
    id: 'ord-demo-1',
    reference: 'DJG-2026-0412',
    customerName: 'Awa Koné',
    customerPhone: '+225 07 08 12 34 56',
    communeOrCity: 'Cocody — Riviera 2',
    deliveryZoneType: 'ABIDJAN',
    deliveryFeeXof: 1500,
    subtotalXof: 24000,
    totalXof: 25500,
    paymentMethod: 'WAVE',
    paymentStatus: 'PAID',
    status: 'PREPARING',
    createdAt: '2026-12-18T11:20:00.000Z',
    items: [
      {
        id: 'item-1',
        sku: 'DJG-TSH-NOI-L',
        titleFr: 'T-shirt Oversize DJOR-GBAYE 240g',
        size: 'L',
        colorName: 'Noir',
        qty: 2,
        unitPriceXof: 12000,
      },
    ],
  },
];

function asRecord(val: unknown): Record<string, unknown> {
  return val && typeof val === 'object' ? (val as Record<string, unknown>) : {};
}

function pickString(
  sources: Array<Record<string, unknown>>,
  keys: string[],
  fallback = ''
): string {
  for (const src of sources) {
    for (const key of keys) {
      const val = src[key];
      if (typeof val === 'string' && val.trim()) return val.trim();
    }
  }
  return fallback;
}

function pickNumber(
  sources: Array<Record<string, unknown>>,
  keys: string[],
  fallback = 0
): number {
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
  const msg = String(
    errObj.message ?? data.message ?? rec.message ?? ''
  ).toLowerCase();
  return (
    msg.includes('jeton expiré') ||
    msg.includes('invalide') ||
    msg.includes('unauthorized') ||
    msg.includes('invalid token')
  );
}

function isRouteNotFoundError(err: unknown): boolean {
  const rec = asRecord(err);
  const response = asRecord(rec.response);
  if (response.status === 404) return true;
  const msg = String(rec.message ?? response.data ?? '').toLowerCase();
  return msg.includes('route introuvable') || msg.includes('not found');
}

function isPaidLike(status: PaymentStatus): boolean {
  return status === 'PAID' || status === 'SUCCEEDED';
}

function normalizeOrderItem(raw: unknown, idx: number): AdminOrderItemDTO {
  const r = asRecord(raw);
  const variant = asRecord(r.variant);
  const product = asRecord(r.product);
  const sources = [r, variant, product];

  const qty = Math.max(
    0,
    pickNumber(sources, ['qty', 'quantity', 'count', 'units'], 1)
  );
  const unitPriceXof = pickNumber(
    sources,
    ['unitPriceXof', 'unitPrice', 'priceXof', 'price'],
    0
  );

  return {
    id: pickString([r], ['id', '_id'], `item-${idx}`),
    sku: pickString(sources, ['sku', 'code', 'variantSku'], 'SKU-N/A'),
    titleFr: pickString(
      sources,
      ['titleFr', 'title', 'name', 'productName'],
      'Article DJOR-GBAYE'
    ),
    size: pickString(sources, ['size', 'taille'], 'TU'),
    colorName: pickString(
      sources,
      ['colorName', 'color', 'couleur'],
      'Standard'
    ),
    qty,
    unitPriceXof,
    variantId: pickString([r], ['variantId'], '') || undefined,
  };
}

function normalizeOrder(raw: unknown, idx: number): AdminOrderDTO {
  const r = asRecord(raw);
  const customer = asRecord(r.customer);
  const user = asRecord(r.user);
  const shipping = asRecord(r.shippingAddress ?? r.deliveryAddress ?? r.address);
  const sources = [r, shipping, customer, user];

  const rawItems = Array.isArray(r.items)
    ? r.items
    : Array.isArray(r.orderItems)
      ? r.orderItems
      : Array.isArray(r.lines)
        ? r.lines
        : [];
  const items = rawItems.map((item, i) => normalizeOrderItem(item, i));

  const firstName = pickString([customer, user, r], ['firstName', 'prenom'], '');
  const lastName = pickString([customer, user, r], ['lastName', 'nom'], '');
  const joinedName = `${firstName} ${lastName}`.trim();

  const customerName = pickString(
    sources,
    ['customerName', 'fullName', 'name', 'recipientName', 'clientName'],
    joinedName || 'Client sans nom'
  );
  const customerPhone = pickString(
    sources,
    ['customerPhone', 'phone', 'phoneNumber', 'telephone', 'tel'],
    'Téléphone non renseigné'
  );

  const commune = pickString(sources, ['commune', 'district', 'quartier'], '');
  const city = pickString(sources, ['city', 'ville'], '');
  const street = pickString(
    sources,
    ['street', 'line1', 'adresse', 'landmark', 'repere'],
    ''
  );
  const communeOrCity =
    pickString(sources, ['communeOrCity', 'deliveryZoneLabel'], '') ||
    [commune || city, street].filter(Boolean).join(' — ') ||
    'Zone non précisée';

  const rawZone = pickString(
    sources,
    ['deliveryZoneType', 'zoneType', 'deliveryType'],
    'ABIDJAN'
  ).toUpperCase();
  const deliveryZoneType: AdminOrderDTO['deliveryZoneType'] =
    rawZone.includes('PICKUP') || rawZone.includes('RETRAIT')
      ? 'PICKUP'
      : rawZone.includes('INTERIOR') || rawZone.includes('INTERIEUR')
        ? 'INTERIOR'
        : 'ABIDJAN';

  const computedSubtotal = items.reduce(
    (sum, it) => sum + it.qty * it.unitPriceXof,
    0
  );
  const deliveryFeeXof = pickNumber(
    sources,
    ['deliveryFeeXof', 'deliveryFee', 'shippingFeeXof', 'shippingFee'],
    0
  );
  const subtotalXof = pickNumber(
    sources,
    ['subtotalXof', 'subtotal', 'itemsTotalXof'],
    computedSubtotal
  );
  const totalXof = pickNumber(
    sources,
    ['totalXof', 'total', 'amountXof', 'amount'],
    subtotalXof + deliveryFeeXof
  );

  const rawPayment = pickString(
    sources,
    ['paymentMethod', 'provider', 'channel'],
    'CASH_ON_DELIVERY'
  ).toUpperCase();
  const paymentMethod: AdminOrderDTO['paymentMethod'] =
    rawPayment.includes('WAVE')
      ? 'WAVE'
      : rawPayment.includes('ORANGE')
        ? 'ORANGE_MONEY'
        : rawPayment.includes('MTN') || rawPayment.includes('MOMO')
          ? 'MTN_MOMO'
          : 'CASH_ON_DELIVERY';

  const rawPayStatus = pickString(sources, ['paymentStatus'], 'PENDING').toUpperCase();
  const paymentStatus: PaymentStatus =
    rawPayStatus === 'PAID' ||
    rawPayStatus === 'SUCCEEDED' ||
    rawPayStatus === 'FAILED' ||
    rawPayStatus === 'REFUNDED'
      ? rawPayStatus
      : 'PENDING';

  const rawStatus = pickString(sources, ['status', 'orderStatus'], 'PENDING_PAYMENT').toUpperCase();
  const status: OrderStatus =
    rawStatus in ORDER_STATUS_META ? (rawStatus as OrderStatus) : 'PENDING_PAYMENT';

  const createdAt = pickString([r], ['createdAt', 'created_at', 'date'], new Date().toISOString());

  return {
    id: pickString([r], ['id', '_id'], `ord-${idx}`),
    reference: pickString([r], ['reference', 'orderNumber', 'code', 'ref'], `CMD-${idx + 1}`),
    customerName,
    customerPhone,
    customerEmail: pickString(sources, ['customerEmail', 'email'], '') || null,
    communeOrCity,
    deliveryAddress: street || null,
    deliveryZoneType,
    deliveryFeeXof,
    subtotalXof,
    totalXof,
    paymentMethod,
    paymentStatus,
    status,
    stockReturned: Boolean(r.stockReturned),
    exchangeNote: typeof r.exchangeNote === 'string' ? r.exchangeNote : null,
    createdAt,
    updatedAt: typeof r.updatedAt === 'string' ? r.updatedAt : undefined,
    items,
  };
}

function extractOrdersList(payload: unknown): AdminOrderDTO[] {
  let rawList: unknown[] = [];
  if (Array.isArray(payload)) {
    rawList = payload;
  } else if (payload && typeof payload === 'object') {
    const obj = payload as Record<string, unknown>;
    for (const key of ['orders', 'data', 'items', 'results']) {
      if (Array.isArray(obj[key])) {
        rawList = obj[key] as unknown[];
        break;
      }
    }
  }
  return rawList.map((item, idx) => normalizeOrder(item, idx));
}

function formatSafeDate(iso: string): string {
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return 'Date inconnue';
  return new Date(ts).toLocaleDateString('fr-FR');
}

function isWithinPeriod(createdAt: string, period: PeriodFilter): boolean {
  if (period === 'ALL') return true;
  const opt = PERIOD_OPTIONS.find((p) => p.id === period);
  if (!opt?.days) return true;
  const timestamp = Date.parse(createdAt);
  if (Number.isNaN(timestamp)) return true;
  return timestamp >= Date.now() - opt.days * 24 * 60 * 60 * 1000;
}

function resolvePaymentStatus(
  current: PaymentStatus,
  nextStatus: OrderStatus
): PaymentStatus {
  if (
    nextStatus === 'PAID' ||
    nextStatus === 'DELIVERED' ||
    nextStatus === 'EXCHANGED'
  ) {
    return current === 'SUCCEEDED' ? 'SUCCEEDED' : 'PAID';
  }
  if (nextStatus === 'CANCELLED' && current === 'PENDING') {
    return 'FAILED';
  }
  return current;
}

export function OrdersPage() {
  const [orders, setOrders] = useState<AdminOrderDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [usingFallback, setUsingFallback] = useState(false);
  const [authExpired, setAuthExpired] = useState(false);
  const [autoSync, setAutoSync] = useState(true);
  const [unsyncedIds, setUnsyncedIds] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [periodFilter, setPeriodFilter] = useState<PeriodFilter>('ALL');
  const [groupFilter, setGroupFilter] = useState<GroupFilter>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | OrderStatus>('ALL');
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const [restockOnReturn, setRestockOnReturn] = useState(true);
  const [notifyCustomer, setNotifyCustomer] = useState(true);
  const [exchangeNote, setExchangeNote] = useState('');

  const selectedOrderIdRef = useRef<string | null>(null);
  selectedOrderIdRef.current = selectedOrderId;

  async function loadOrders(options?: { silent?: boolean }) {
    if (!options?.silent) setLoading(true);
    setError(null);
    try {
      const { data } = await api.get<unknown>('/admin/orders');
      const list = extractOrdersList(data);
      setOrders(list);
      setUsingFallback(false);
      setAuthExpired(false);
      setUnsyncedIds({});
      if (list.length > 0 && !selectedOrderIdRef.current) {
        setSelectedOrderId(list[0]?.id ?? null);
      }
    } catch (err) {
      if (isUnauthorizedError(err)) {
        clearAdminToken();
        setAuthExpired(true);
        setUsingFallback(false);
        setError('Jeton expiré ou invalide. Reconnectez-vous pour synchroniser les commandes.');
      } else {
        setError(getApiErrorMessage(err, 'Impossible de charger les commandes depuis l’API.'));
        setOrders(FALLBACK_ORDERS);
        setUsingFallback(true);
        if (!selectedOrderIdRef.current) {
          setSelectedOrderId(FALLBACK_ORDERS[0]?.id ?? null);
        }
      }
    } finally {
      if (!options?.silent) setLoading(false);
    }
  }

  useEffect(() => {
    void loadOrders();
  }, []);

  useEffect(() => {
    if (!autoSync || authExpired || usingFallback) return;
    const timer = window.setInterval(() => {
      void loadOrders({ silent: true });
    }, 30000);
    return () => window.clearInterval(timer);
  }, [autoSync, authExpired, usingFallback]);

  const periodOrders = useMemo(
    () => orders.filter((o) => isWithinPeriod(o.createdAt, periodFilter)),
    [orders, periodFilter]
  );

  const kpis = useMemo(() => {
    const revenueXof = periodOrders
      .filter((o) => o.status !== 'CANCELLED' && isPaidLike(o.paymentStatus))
      .reduce((sum, o) => sum + (o.totalXof || 0), 0);
    const inProgress = periodOrders.filter((o) =>
      IN_PROGRESS_STATUSES.includes(o.status)
    ).length;
    const delivered = periodOrders.filter((o) => o.status === 'DELIVERED').length;
    const exchanges = periodOrders.filter((o) =>
      EXCHANGE_STATUSES.includes(o.status)
    ).length;
    const cancelled = periodOrders.filter((o) => o.status === 'CANCELLED').length;

    return {
      total: periodOrders.length,
      revenueXof,
      inProgress,
      delivered,
      exchanges,
      cancelled,
    };
  }, [periodOrders]);

  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...periodOrders]
      .sort((a, b) => Date.parse(b.createdAt || '') - Date.parse(a.createdAt || ''))
      .filter((o) => {
        if (groupFilter === 'IN_PROGRESS' && !IN_PROGRESS_STATUSES.includes(o.status)) return false;
        if (groupFilter === 'DELIVERED' && o.status !== 'DELIVERED') return false;
        if (groupFilter === 'EXCHANGES' && !EXCHANGE_STATUSES.includes(o.status)) return false;
        if (groupFilter === 'CANCELLED' && o.status !== 'CANCELLED') return false;
        if (statusFilter !== 'ALL' && o.status !== statusFilter) return false;
        if (!q) return true;
        return (
          o.reference.toLowerCase().includes(q) ||
          o.customerName.toLowerCase().includes(q) ||
          o.customerPhone.toLowerCase().includes(q) ||
          o.communeOrCity.toLowerCase().includes(q) ||
          o.items.some((item) => item.sku.toLowerCase().includes(q))
        );
      });
  }, [periodOrders, groupFilter, statusFilter, search]);

  const selectedOrder = useMemo(
    () =>
      filteredOrders.find((o) => o.id === selectedOrderId) ??
      filteredOrders[0] ??
      null,
    [filteredOrders, selectedOrderId]
  );

  useEffect(() => {
    setExchangeNote(selectedOrder?.exchangeNote ?? '');
  }, [selectedOrder?.id, selectedOrder?.exchangeNote]);

  function handleReconnect() {
    clearAdminToken();
    window.location.assign('/admin/login');
  }

  async function handleStatusChange(
    order: AdminOrderDTO,
    nextStatus: OrderStatus,
    options?: { forceRestock?: boolean }
  ) {
    if (authExpired) {
      setError('Jeton expiré ou invalide. Reconnectez-vous avant de modifier une commande.');
      return;
    }

    setUpdatingId(order.id);
    setError(null);
    setFeedback(null);

    const nextPaymentStatus = resolvePaymentStatus(order.paymentStatus, nextStatus);
    const shouldRestock =
      options?.forceRestock ??
      (restockOnReturn &&
        (nextStatus === 'CANCELLED' || nextStatus === 'EXCHANGE_REQUESTED'));
    const shouldNotify = notifyCustomer || nextStatus === 'DELIVERED';

    const payload = {
      status: nextStatus,
      paymentStatus: nextPaymentStatus,
      restockItems: shouldRestock,
      notifyCustomer: shouldNotify,
      exchangeNote: exchangeNote.trim() || undefined,
    };

    try {
      if (usingFallback) {
        setUnsyncedIds((prev) => ({ ...prev, [order.id]: true }));
        setError(
          'Mode démo actif : impossible de synchroniser la commande avec le client tant que l’API n’est pas joignable.'
        );
        return;
      }

      const { data } = await api.patch<PatchOrderResponse>(
        `/admin/orders/${order.id}`,
        payload
      );

      setOrders((prev) =>
        prev.map((item, idx) => {
          if (item.id !== order.id) return item;
          if (data.order) return normalizeOrder(data.order, idx);
          return {
            ...item,
            status: nextStatus,
            paymentStatus: nextPaymentStatus,
            stockReturned:
              data.stockRestocked ?? (shouldRestock ? true : item.stockReturned),
            exchangeNote: exchangeNote.trim() || item.exchangeNote,
            updatedAt: new Date().toISOString(),
          };
        })
      );
      setUnsyncedIds((prev) => {
        const next = { ...prev };
        delete next[order.id];
        return next;
      });

      await loadOrders({ silent: true });

      const extras: string[] = [];
      if (data.stockRestocked || shouldRestock) extras.push('stock mis à jour');
      if (data.notificationSent || shouldNotify) extras.push('client notifié');

      setFeedback(
        `Commande ${order.reference} synchronisée : ${ORDER_STATUS_META[nextStatus].label}${
          extras.length > 0 ? ` (${extras.join(', ')})` : ''
        }.`
      );
    } catch (err) {
      if (isUnauthorizedError(err)) {
        clearAdminToken();
        setAuthExpired(true);
        setError('Jeton expiré ou invalide. Reconnectez-vous pour synchroniser le statut.');
      } else if (isRouteNotFoundError(err)) {
        setUnsyncedIds((prev) => ({ ...prev, [order.id]: true }));
        setError(
          `Route introuvable : PATCH /api/v1/admin/orders/${order.id}. Aucune synchronisation client effectuée.`
        );
      } else {
        setError(getApiErrorMessage(err, 'Mise à jour de commande impossible.'));
      }
    } finally {
      setUpdatingId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-orange-600">
            DJOR-GBAYE • Logistique Abidjan
          </p>
          <h2 className="text-2xl font-black text-gray-900">Suivi des commandes</h2>
          <p className="text-sm text-gray-500">
            Synchronisation temps réel des statuts, du stock et des notifications clients.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-gray-200 bg-white text-xs font-semibold text-gray-700 cursor-pointer">
            <input
              type="checkbox"
              checked={autoSync}
              onChange={(e) => setAutoSync(e.target.checked)}
              className="rounded border-gray-300 text-orange-600 focus:ring-orange-500"
            />
            Auto-sync 30s
          </label>
          <button
            type="button"
            onClick={() => void loadOrders()}
            disabled={loading}
            className="px-3.5 py-2.5 rounded-xl border border-gray-200 bg-white text-sm font-semibold text-gray-700 hover:bg-orange-50 transition inline-flex items-center gap-2"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            Actualiser
          </button>
        </div>
      </div>

      {authExpired && (
        <div
          role="alert"
          className="rounded-2xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 text-red-600" />
            <span>
              <strong>Jeton expiré ou invalide.</strong> Les changements de statut sont bloqués tant que la session admin n&apos;est pas renouvelée.
            </span>
          </div>
          <button
            type="button"
            onClick={handleReconnect}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-red-600 text-white text-xs font-bold hover:bg-red-700 transition"
          >
            <LogIn className="w-3.5 h-3.5" />
            Reconnecter
          </button>
        </div>
      )}

      {usingFallback && !authExpired && (
        <div className="rounded-2xl border border-orange-200 bg-orange-50 px-4 py-3 text-xs text-orange-900 flex items-center gap-2">
          <Clock className="w-4 h-4 shrink-0 text-orange-600" />
          <span>
            Aperçu local actif : l&apos;endpoint <code>/api/v1/admin/orders</code> n&apos;a pas répondu (synchronisation client désactivée).
          </span>
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
        <div className="bg-white border border-orange-100 rounded-2xl p-4 shadow-sm">
          <p className="text-[11px] font-bold uppercase text-gray-500">Commandes</p>
          <p className="text-xl font-black text-gray-900 mt-1">{kpis.total}</p>
          <p className="text-[11px] text-emerald-700 font-semibold mt-0.5">{kpis.delivered} livrées</p>
        </div>
        <div className="bg-white border border-orange-100 rounded-2xl p-4 shadow-sm">
          <p className="text-[11px] font-bold uppercase text-gray-500">Encaissé (payé)</p>
          <p className="text-xl font-black text-emerald-700 mt-1">{formatXof(kpis.revenueXof)}</p>
          <p className="text-[11px] text-gray-500 mt-0.5">Hors annulées</p>
        </div>
        <div className="bg-white border border-orange-100 rounded-2xl p-4 shadow-sm">
          <p className="text-[11px] font-bold uppercase text-gray-500">En cours</p>
          <p className="text-xl font-black text-orange-600 mt-1">{kpis.inProgress}</p>
          <p className="text-[11px] text-gray-500 mt-0.5">Paiement / prépa / transit</p>
        </div>
        <div className="bg-white border border-orange-100 rounded-2xl p-4 shadow-sm">
          <p className="text-[11px] font-bold uppercase text-gray-500">Échanges</p>
          <p className="text-xl font-black text-violet-700 mt-1">{kpis.exchanges}</p>
          <p className="text-[11px] text-gray-500 mt-0.5">Demandés / traités</p>
        </div>
        <div className="bg-white border border-orange-100 rounded-2xl p-4 shadow-sm col-span-2 lg:col-span-1">
          <p className="text-[11px] font-bold uppercase text-gray-500">Annulées</p>
          <p className="text-xl font-black text-red-600 mt-1">{kpis.cancelled}</p>
          <p className="text-[11px] text-gray-500 mt-0.5">Sur la période</p>
        </div>
      </div>

      {error && !authExpired && (
        <div
          role="alert"
          className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 flex items-center gap-2"
        >
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {feedback && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      <div className="bg-white border border-orange-100 rounded-3xl p-4 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="inline-flex items-center gap-1.5 flex-wrap">
            <span className="inline-flex items-center gap-1 text-xs font-bold text-gray-500 mr-1">
              <Calendar className="w-3.5 h-3.5 text-orange-600" />
              Période :
            </span>
            {PERIOD_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setPeriodFilter(opt.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition ${
                  periodFilter === opt.id
                    ? 'bg-orange-600 text-white'
                    : 'bg-gray-50 border border-gray-200 text-gray-700 hover:bg-orange-50'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="inline-flex items-center gap-1.5 flex-wrap">
            {GROUP_OPTIONS.map((grp) => (
              <button
                key={grp.id}
                type="button"
                onClick={() => {
                  setGroupFilter(grp.id);
                  setStatusFilter('ALL');
                }}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition ${
                  groupFilter === grp.id && statusFilter === 'ALL'
                    ? 'bg-gray-900 text-white'
                    : 'bg-gray-50 border border-gray-200 text-gray-700 hover:bg-gray-100'
                }`}
              >
                {grp.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col md:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Référence, SKU, client, téléphone, commune…"
              className="w-full pl-10 pr-4 py-2 rounded-xl border border-gray-200 bg-gray-50 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-600"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as 'ALL' | OrderStatus);
              setGroupFilter('ALL');
            }}
            className="px-3.5 py-2 rounded-xl border border-gray-200 bg-gray-50 text-sm font-semibold text-gray-700"
          >
            <option value="ALL">Tous les statuts précis</option>
            {(Object.keys(ORDER_STATUS_META) as OrderStatus[]).map((status) => (
              <option key={status} value={status}>
                {ORDER_STATUS_META[status].label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 items-start">
        <div className="xl:col-span-2 bg-white border border-orange-100 rounded-3xl shadow-sm overflow-hidden">
          {loading ? (
            <p className="text-sm text-gray-500 py-12 text-center">Chargement des commandes…</p>
          ) : filteredOrders.length === 0 ? (
            <div className="py-12 px-4 text-center space-y-2">
              <p className="text-sm text-gray-500">
                Aucune commande trouvée sur cette période et ce filtre.
              </p>
              {periodFilter !== 'ALL' && (
                <button
                  type="button"
                  onClick={() => {
                    setPeriodFilter('ALL');
                    setGroupFilter('ALL');
                    setStatusFilter('ALL');
                    setSearch('');
                  }}
                  className="text-xs font-bold text-orange-600 hover:underline"
                >
                  Réinitialiser les filtres (afficher tout)
                </button>
              )}
            </div>
          ) : (
            <div className="divide-y divide-gray-100 max-h-[62vh] overflow-y-auto">
              {filteredOrders.map((order) => {
                const meta = ORDER_STATUS_META[order.status];
                const isSelected = selectedOrder?.id === order.id;
                const totalQty = order.items.reduce((s, i) => s + (i.qty || 0), 0);
                const isUnsynced = Boolean(unsyncedIds[order.id]);

                return (
                  <button
                    key={order.id}
                    type="button"
                    onClick={() => setSelectedOrderId(order.id)}
                    className={`w-full text-left p-4 sm:p-5 transition flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                      isSelected ? 'bg-orange-50/70' : 'hover:bg-gray-50/70'
                    }`}
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-black text-gray-900 text-sm">{order.reference}</span>
                        <span
                          className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${meta.badgeClass}`}
                        >
                          {meta.label}
                        </span>
                        {isUnsynced && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-300">
                            Non synchronisé
                          </span>
                        )}
                        {order.stockReturned && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                            Stock retourné
                          </span>
                        )}
                        <span className="text-[11px] font-semibold text-gray-500">
                          {order.paymentMethod} • {order.paymentStatus}
                        </span>
                      </div>
                      <p className="text-sm font-bold text-gray-900 truncate">
                        {order.customerName}{' '}
                        <span className="font-semibold text-gray-600">• {order.customerPhone}</span>
                      </p>
                      <p className="text-xs text-gray-500 inline-flex items-center gap-1 flex-wrap">
                        <MapPin className="w-3.5 h-3.5 text-orange-600 shrink-0" />
                        <span>
                          Livraison : {order.communeOrCity} ({order.deliveryZoneType}) •{' '}
                          {formatSafeDate(order.createdAt)}
                        </span>
                      </p>
                    </div>

                    <div className="text-left sm:text-right shrink-0">
                      <p className="text-base font-black text-gray-900">
                        {formatXof(order.totalXof)}
                      </p>
                      <p className="text-[11px] text-gray-500">
                        {totalQty} article{totalQty > 1 ? 's' : ''}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <aside className="bg-white border border-orange-100 rounded-3xl p-6 shadow-sm space-y-5 xl:sticky xl:top-20">
          {!selectedOrder ? (
            <div className="py-10 text-center text-sm text-gray-500">
              <ShoppingBag className="w-8 h-8 text-orange-300 mx-auto mb-2" />
              Sélectionnez une commande pour voir le détail.
            </div>
          ) : (
            <>
              <div className="flex items-start justify-between gap-3 border-b border-gray-100 pb-4">
                <div className="space-y-0.5">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-orange-600">
                    Détail commande
                  </p>
                  <h3 className="text-lg font-black text-gray-900">{selectedOrder.reference}</h3>
                  <p className="text-xs font-semibold text-gray-800">
                    Client : {selectedOrder.customerName}
                  </p>
                  <p className="text-xs text-gray-500">
                    Tél : {selectedOrder.customerPhone}
                    {selectedOrder.customerEmail ? ` • ${selectedOrder.customerEmail}` : ''}
                  </p>
                  <p className="text-xs text-gray-500">
                    Lieu : {selectedOrder.communeOrCity} ({selectedOrder.deliveryZoneType})
                  </p>
                </div>
                <span
                  className={`text-[11px] font-bold px-2.5 py-1 rounded-full border shrink-0 ${
                    ORDER_STATUS_META[selectedOrder.status].badgeClass
                  }`}
                >
                  {ORDER_STATUS_META[selectedOrder.status].label}
                </span>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-black uppercase tracking-wider text-gray-500">
                  Articles réservés
                </p>
                {selectedOrder.items.length === 0 ? (
                  <p className="text-xs text-gray-400 italic">
                    Aucun article détaillé retourné par l&apos;API.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {selectedOrder.items.map((item) => (
                      <div
                        key={item.id}
                        className="rounded-2xl bg-gray-50 border border-gray-100 p-3 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-gray-900 truncate">{item.titleFr}</p>
                          <p className="text-[11px] text-gray-500">
                            {item.sku} • {item.size} / {item.colorName} × {item.qty}
                          </p>
                        </div>
                        <p className="text-xs font-black text-gray-900 shrink-0">
                          {formatXof(item.unitPriceXof * item.qty)}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="border-t border-gray-100 pt-3 space-y-1.5 text-xs">
                <div className="flex justify-between text-gray-600">
                  <span>Sous-total</span>
                  <span>{formatXof(selectedOrder.subtotalXof)}</span>
                </div>
                <div className="flex justify-between text-gray-600">
                  <span>Livraison ({selectedOrder.communeOrCity})</span>
                  <span>{formatXof(selectedOrder.deliveryFeeXof)}</span>
                </div>
                <div className="flex justify-between text-sm font-black text-gray-900 pt-1">
                  <span>Total</span>
                  <span className="text-orange-600">{formatXof(selectedOrder.totalXof)}</span>
                </div>
              </div>

              <div className="border-t border-gray-100 pt-3 space-y-2.5 text-xs">
                <label className="flex items-center gap-2 text-gray-700 font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={restockOnReturn}
                    onChange={(e) => setRestockOnReturn(e.target.checked)}
                    className="rounded border-gray-300 text-orange-600 focus:ring-orange-500"
                  />
                  <RotateCcw className="w-3.5 h-3.5 text-gray-500" />
                  <span>Retourner le stock lors d&apos;une annulation / demande d&apos;échange</span>
                </label>

                <label className="flex items-center gap-2 text-gray-700 font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={notifyCustomer}
                    onChange={(e) => setNotifyCustomer(e.target.checked)}
                    className="rounded border-gray-300 text-orange-600 focus:ring-orange-500"
                  />
                  <Bell className="w-3.5 h-3.5 text-gray-500" />
                  <span>Notifier le client à chaque changement de statut</span>
                </label>

                <div>
                  <label
                    htmlFor="exchange-note"
                    className="block text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-1"
                  >
                    Note échange / logistique
                  </label>
                  <input
                    id="exchange-note"
                    type="text"
                    value={exchangeNote}
                    onChange={(e) => setExchangeNote(e.target.value)}
                    placeholder="Ex. Taille L → XL, colis récupéré à Cocody…"
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 text-xs focus:bg-white focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-600"
                  />
                </div>
              </div>

              <div className="space-y-2 pt-2 border-t border-gray-100">
                <p className="text-xs font-black uppercase tracking-wider text-gray-500">
                  Actions statut
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={updatingId === selectedOrder.id || authExpired}
                    onClick={() => void handleStatusChange(selectedOrder, 'PREPARING')}
                    className="px-3 py-2 rounded-xl border border-orange-200 bg-orange-50 text-xs font-bold text-orange-700 hover:bg-orange-100 disabled:opacity-50 inline-flex items-center justify-center gap-1.5"
                  >
                    <PackageCheck className="w-3.5 h-3.5" />
                    Préparer
                  </button>
                  <button
                    type="button"
                    disabled={updatingId === selectedOrder.id || authExpired}
                    onClick={() => void handleStatusChange(selectedOrder, 'SHIPPED')}
                    className="px-3 py-2 rounded-xl border border-sky-200 bg-sky-50 text-xs font-bold text-sky-700 hover:bg-sky-100 disabled:opacity-50 inline-flex items-center justify-center gap-1.5"
                  >
                    <Truck className="w-3.5 h-3.5" />
                    Expédier
                  </button>
                  <button
                    type="button"
                    disabled={updatingId === selectedOrder.id || authExpired}
                    onClick={() => void handleStatusChange(selectedOrder, 'DELIVERED')}
                    className="px-3 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 disabled:opacity-50 inline-flex items-center justify-center gap-1.5"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Livrée
                  </button>
                  <button
                    type="button"
                    disabled={updatingId === selectedOrder.id || authExpired}
                    onClick={() => void handleStatusChange(selectedOrder, 'EXCHANGE_REQUESTED')}
                    className="px-3 py-2 rounded-xl border border-violet-200 bg-violet-50 text-xs font-bold text-violet-700 hover:bg-violet-100 disabled:opacity-50 inline-flex items-center justify-center gap-1.5"
                  >
                    <Repeat className="w-3.5 h-3.5" />
                    Échange
                  </button>
                  <button
                    type="button"
                    disabled={updatingId === selectedOrder.id || authExpired}
                    onClick={() =>
                      void handleStatusChange(selectedOrder, 'EXCHANGED', { forceRestock: false })
                    }
                    className="px-3 py-2 rounded-xl border border-indigo-200 bg-indigo-50 text-xs font-bold text-indigo-700 hover:bg-indigo-100 disabled:opacity-50 inline-flex items-center justify-center gap-1.5"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Échangée
                  </button>
                  <button
                    type="button"
                    disabled={updatingId === selectedOrder.id || authExpired}
                    onClick={() => void handleStatusChange(selectedOrder, 'CANCELLED')}
                    className="px-3 py-2 rounded-xl border border-red-200 bg-red-50 text-xs font-bold text-red-700 hover:bg-red-100 disabled:opacity-50 inline-flex items-center justify-center gap-1.5"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    Annuler
                  </button>
                </div>

                <div className="pt-1">
                  <label
                    htmlFor="detail-status-select"
                    className="block text-[11px] font-bold text-gray-500 mb-1"
                  >
                    Statut exact
                  </label>
                  <select
                    id="detail-status-select"
                    disabled={updatingId === selectedOrder.id || authExpired}
                    value={selectedOrder.status}
                    onChange={(e) =>
                      void handleStatusChange(selectedOrder, e.target.value as OrderStatus)
                    }
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white text-xs font-semibold text-gray-800"
                  >
                    {(Object.keys(ORDER_STATUS_META) as OrderStatus[]).map((status) => (
                      <option key={status} value={status}>
                        {ORDER_STATUS_META[status].label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </>
          )}
        </aside>
      </div>
    </div>
  );
}