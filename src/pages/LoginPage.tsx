import { useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Lock, Mail, Loader2, ShieldCheck, AlertCircle, Eye, EyeOff } from 'lucide-react';
import { useAuthStore } from '../store/authStore';

interface LocationState {
  from?: { pathname?: string };
}

export function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { login, authLoading, error } = useAuthStore();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const state = location.state as LocationState | null;
  const redirectTo =
    state?.from?.pathname && state.from.pathname !== '/login'
      ? state.from.pathname
      : '/';

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLocalError(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setLocalError('Veuillez renseigner votre adresse e-mail et votre mot de passe.');
      return;
    }

    const success = await login(trimmedEmail, password);
    if (success) {
      navigate(redirectTo, { replace: true });
    }
  }

  const displayedError = localError || error;

  return (
    <div className="min-h-screen flex items-center justify-center bg-orange-50/40 px-4 py-12">
      <div className="w-full max-w-md bg-white border border-orange-100 rounded-3xl p-8 shadow-sm">
        <div className="flex flex-col items-center text-center mb-8">
          <div className="w-14 h-14 rounded-2xl bg-orange-600 text-white flex items-center justify-center shadow-sm mb-4">
            <ShieldCheck className="w-7 h-7" aria-hidden="true" />
          </div>
          <p className="text-xs font-bold uppercase tracking-widest text-orange-600">
            Back-Office • Abidjan
          </p>
          <h1 className="text-2xl font-black text-gray-900 mt-1">DJOR-GBAYE</h1>
          <p className="text-sm text-gray-500 mt-1">
            Connectez-vous pour gérer le catalogue, les stocks (XOF) et les commandes.
          </p>
        </div>

        {displayedError && (
          <div
            role="alert"
            className="mb-5 flex items-start gap-2.5 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{displayedError}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-5" noValidate>
          <div>
            <label
              htmlFor="admin-email"
              className="block text-xs font-bold uppercase tracking-wide text-gray-600 mb-2"
            >
              Adresse e-mail
            </label>
            <div className="relative">
              <Mail
                className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                id="admin-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@djor-gbaye.ci"
                disabled={authLoading}
                className="w-full pl-10 pr-4 py-3 rounded-xl border border-gray-200 bg-gray-50 text-sm text-gray-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-600 transition"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="admin-password"
              className="block text-xs font-bold uppercase tracking-wide text-gray-600 mb-2"
            >
              Mot de passe
            </label>
            <div className="relative">
              <Lock
                className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                id="admin-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                disabled={authLoading}
                className="w-full pl-10 pr-11 py-3 rounded-xl border border-gray-200 bg-gray-50 text-sm text-gray-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-600 transition"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                disabled={authLoading}
                aria-label={
                  showPassword
                    ? 'Masquer le mot de passe'
                    : 'Afficher le mot de passe'
                }
                title={
                  showPassword
                    ? 'Masquer le mot de passe'
                    : 'Afficher le mot de passe'
                }
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-gray-400 hover:text-orange-600 hover:bg-orange-50 transition disabled:opacity-50"
              >
                {showPassword ? (
                  <EyeOff className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Eye className="w-4 h-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>
 
          <button
            type="submit"
            disabled={authLoading}
            className="w-full bg-orange-600 text-white py-3.5 rounded-xl font-bold hover:bg-orange-700 disabled:opacity-60 transition flex items-center justify-center gap-2 shadow-sm"
          >
            {authLoading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                Connexion en cours…
              </>
            ) : (
              'Accéder au back-office'
            )}
          </button>
        </form>
      </div>
    </div>
  );
}