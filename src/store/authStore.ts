import { create } from 'zustand';
import { adminApi } from '../services/api';
import { getApiErrorMessage } from '../lib/format';

export interface AdminUser {
  id: string;
  email: string;
  role: string;
}

interface AuthState {
  user: AdminUser | null;
  token: string | null;
  isAuthenticated: boolean;
  authLoading: boolean;
  error: string | null;
  login: (email: string, password: string) => Promise<boolean>;
  logout: () => void;
  setSession: (user: AdminUser | null, token?: string | null) => void;
}

const TOKEN_KEY = 'djorgbaye_admin_token';
const USER_KEY = 'djorgbaye_admin_user';

function readStorage(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string | null): void {
  try {
    if (value === null) {
      localStorage.removeItem(key);
    } else {
      localStorage.setItem(key, value);
    }
  } catch {
    // storage indisponible
  }
}

function readStoredUser(): AdminUser | null {
  const raw = readStorage(USER_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as AdminUser;
  } catch {
    return null;
  }
}

const initialToken = readStorage(TOKEN_KEY);
const initialUser = initialToken ? readStoredUser() : null;

export const useAuthStore = create<AuthState>((set, get) => ({
  user: initialUser,
  token: initialToken,
  isAuthenticated: Boolean(initialToken),
  authLoading: false,
  error: null,

  setSession: (user, token) => {
    const nextToken =
      token === undefined ? get().token : token ? token.trim() : null;

    if (user && nextToken) {
      writeStorage(TOKEN_KEY, nextToken);
      writeStorage(USER_KEY, JSON.stringify(user));
      set({
        user,
        token: nextToken,
        isAuthenticated: true,
        error: null,
      });
      return;
    }

    writeStorage(TOKEN_KEY, null);
    writeStorage(USER_KEY, null);
    set({
      user: null,
      token: null,
      isAuthenticated: false,
      error: null,
    });
  },

  login: async (email, password) => {
    set({ authLoading: true, error: null });
    try {
      const { data } = await adminApi.login({ email, password });
      const rawToken = data.token ?? data.accessToken ?? null;
      const token = rawToken ? rawToken.trim() : null;

      if (!token) {
        writeStorage(TOKEN_KEY, null);
        writeStorage(USER_KEY, null);
        set({
          user: null,
          token: null,
          isAuthenticated: false,
          authLoading: false,
          error: 'Jeton d’authentification absent de la réponse serveur.',
        });
        return false;
      }

      writeStorage(TOKEN_KEY, token);
      writeStorage(USER_KEY, JSON.stringify(data.user));

      set({
        user: data.user,
        token,
        isAuthenticated: true,
        authLoading: false,
        error: null,
      });
      return true;
    } catch (err) {
      set({
        authLoading: false,
        error: getApiErrorMessage(err, 'Connexion administrateur impossible.'),
      });
      return false;
    }
  },

  logout: () => {
    writeStorage(TOKEN_KEY, null);
    writeStorage(USER_KEY, null);
    set({
      user: null,
      token: null,
      isAuthenticated: false,
      error: null,
    });
  },
}));