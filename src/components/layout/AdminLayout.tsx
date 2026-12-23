import { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  FolderTree,
  LayoutDashboard,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Shirt,
  ShoppingBag,
  Truck,
  X,
} from 'lucide-react';

interface AdminLayoutProps {
  onLogout?: () => void | Promise<void>;
}

const NAV_ITEMS = [
  { to: '/', label: 'Tableau de bord', icon: LayoutDashboard, end: true },
  { to: '/products', label: 'Produits & Stock', icon: Shirt },
  { to: '/categories', label: 'Catégories', icon: FolderTree },
  { to: '/orders', label: 'Commandes', icon: ShoppingBag },
  { to: '/delivery-rates', label: 'Livraison (Abidjan)', icon: Truck },
];

export function AdminLayout({ onLogout }: AdminLayoutProps) {
  const navigate = useNavigate();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  async function handleLogout() {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      if (onLogout) {
        await onLogout();
      } else {
        localStorage.removeItem('admin_token');
        localStorage.removeItem('access_token');
        localStorage.removeItem('auth_token');
        sessionStorage.removeItem('admin_token');
        sessionStorage.removeItem('access_token');
      }
      setMobileOpen(false);
      navigate('/login', { replace: true });
    } finally {
      setLoggingOut(false);
    }
  }

  return (
    <div className="min-h-screen flex bg-orange-50/30 text-gray-900">
      {/* Overlay mobile */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/40 md:hidden"
          onClick={() => setMobileOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside
        className={`fixed md:sticky top-0 left-0 z-50 h-screen shrink-0 bg-white border-r border-orange-100 p-3.5 flex flex-col justify-between transition-all duration-200 ${
          collapsed ? 'w-20' : 'w-64'
        } ${mobileOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'}`}
      >
        {/* En-tête + bouton dépliable */}
        <div className="space-y-4">
          <div
            className={`flex items-center ${
              collapsed ? 'justify-center' : 'justify-between'
            } px-1.5 py-1`}
          >
            {!collapsed && (
              <div className="min-w-0">
                <p className="text-[11px] font-bold uppercase tracking-wider text-orange-600">
                  Back-Office
                </p>
                <h1 className="text-xl font-black text-gray-900 truncate">
                  DJOR-GBAYE
                </h1>
                <p className="text-xs text-gray-500 truncate">Abidjan • XOF (FCFA)</p>
              </div>
            )}

            <button
              type="button"
              onClick={() => setCollapsed((prev) => !prev)}
              aria-label={collapsed ? 'Déplier la barre latérale' : 'Réduire la barre latérale'}
              title={collapsed ? 'Déplier la barre latérale' : 'Réduire la barre latérale'}
              className="hidden md:inline-flex items-center justify-center w-9 h-9 rounded-xl border border-orange-100 bg-orange-50/60 text-orange-700 hover:bg-orange-100 transition shrink-0"
            >
              {collapsed ? (
                <PanelLeftOpen className="w-4 h-4" />
              ) : (
                <PanelLeftClose className="w-4 h-4" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Fermer le menu"
              className="md:hidden inline-flex items-center justify-center w-9 h-9 rounded-xl border border-gray-200 text-gray-600 hover:bg-gray-100 transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Navigation espacée verticalement */}
          <nav
            aria-label="Navigation principale"
            className="flex flex-col gap-2.5 pt-2"
          >
            {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                title={collapsed ? label : undefined}
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) =>
                  `flex items-center ${
                    collapsed ? 'justify-center px-2' : 'gap-3.5 px-3.5'
                  } py-3 rounded-xl text-sm font-semibold transition ${
                    isActive
                      ? 'bg-orange-600 text-white shadow-sm'
                      : 'text-gray-700 hover:bg-orange-50 hover:text-orange-700'
                  }`
                }
              >
                <Icon className="w-4 h-4 shrink-0" />
                {!collapsed && <span className="truncate">{label}</span>}
              </NavLink>
            ))}
          </nav>
        </div>

        {/* Zone basse : séparation + bouton déconnexion */}
        <div className="pt-4 mt-6 border-t border-orange-100">
          <button
            type="button"
            onClick={() => void handleLogout()}
            disabled={loggingOut}
            title={collapsed ? 'Déconnexion' : undefined}
            className={`w-full flex items-center ${
              collapsed ? 'justify-center px-2' : 'gap-3.5 px-3.5'
            } py-3 rounded-xl text-sm font-semibold text-red-700 bg-red-50/70 hover:bg-red-100 border border-red-200/70 transition disabled:opacity-50`}
          >
            <LogOut className="w-4 h-4 shrink-0" />
            {!collapsed && (
              <span className="truncate">
                {loggingOut ? 'Déconnexion…' : 'Déconnexion'}
              </span>
            )}
          </button>
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        {/* Barre supérieure mobile */}
        <header className="md:hidden sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-orange-100 px-4 py-3 flex items-center justify-between">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            aria-label="Ouvrir le menu"
            className="inline-flex items-center justify-center w-9 h-9 rounded-xl border border-orange-100 bg-orange-50 text-orange-700"
          >
            <Menu className="w-4 h-4" />
          </button>
          <span className="text-sm font-black text-gray-900">DJOR-GBAYE</span>
          <button
            type="button"
            onClick={() => void handleLogout()}
            disabled={loggingOut}
            aria-label="Déconnexion"
            className="inline-flex items-center justify-center w-9 h-9 rounded-xl border border-red-200 bg-red-50 text-red-700"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </header>

        <main className="flex-1 p-6 md:p-8 max-w-7xl mx-auto w-full">
          <Outlet />
        </main>
      </div>
    </div>
  );
}