import { Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { ShieldAlert, Loader2, LogOut } from 'lucide-react';
import { useAuthStore } from '../../store/authStore';

interface ProtectedRouteProps {
  /** Rôles autorisés (par défaut : admin / super_admin). */
  allowedRoles?: string[];
  /** Si true, rend les enfants passés en prop ; sinon utilise <Outlet />. */
  children?: React.ReactNode;
}

const ADMIN_ROLES = ['ADMIN', 'SUPER_ADMIN', 'admin', 'super_admin'];

export function ProtectedRoute({
  allowedRoles = ADMIN_ROLES,
  children,
}: ProtectedRouteProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, token, isAuthenticated, authLoading, logout } = useAuthStore();

  const storedToken = token ?? localStorage.getItem('djorgbaye_admin_token');
  const hasSession = Boolean(isAuthenticated || storedToken || user);

  if (authLoading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-orange-50/30 text-gray-700 gap-3">
        <Loader2 className="w-8 h-8 text-orange-600 animate-spin" aria-hidden="true" />
        <p className="text-sm font-medium">Vérification de la session DJOR-GBAYE…</p>
      </div>
    );
  }

  if (!hasSession) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  const normalizedRole = user?.role?.trim().toLowerCase();
  const allowedNormalized = allowedRoles.map((r) => r.trim().toLowerCase());
  const isAuthorized = !normalizedRole || allowedNormalized.includes(normalizedRole);

  if (!isAuthorized) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-orange-50/30 p-6">
        <div className="max-w-md w-full bg-white border border-orange-100 rounded-3xl p-8 text-center shadow-sm">
          <div className="w-14 h-14 mx-auto mb-4 rounded-2xl bg-orange-50 flex items-center justify-center text-orange-600">
            <ShieldAlert className="w-7 h-7" aria-hidden="true" />
          </div>
          <h1 className="text-xl font-black text-gray-900 mb-2">Accès réservé</h1>
          <p className="text-sm text-gray-600 mb-6">
            Ce compte ne dispose pas des droits administrateur nécessaires pour accéder au back-office DJOR-GBAYE.
          </p>
          <button
            type="button"
            onClick={() => {
              logout();
              navigate('/login', { replace: true, state: { from: location } });
            }}
            className="w-full bg-orange-600 text-white py-3 px-4 rounded-xl font-bold hover:bg-orange-700 transition inline-flex items-center justify-center gap-2"
          >
            <LogOut className="w-4 h-4" aria-hidden="true" />
            Se déconnecter et changer de compte
          </button>
        </div>
      </div>
    );
  }

  return children ? <>{children}</> : <Outlet />;
}