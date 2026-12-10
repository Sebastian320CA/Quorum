import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import type { OrganizerDTO } from '@quorum/shared';
import { useI18n } from '../i18n';
import { api } from './api';

interface AuthState {
  organizer: OrganizerDTO | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (orgName: string, email: string, password: string, acceptTerms: boolean) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [organizer, setOrganizer] = useState<OrganizerDTO | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .me()
      .then(setOrganizer)
      .catch(() => setOrganizer(null))
      .finally(() => setLoading(false));
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    setOrganizer(await api.login(email, password));
  }, []);
  const register = useCallback(async (orgName: string, email: string, password: string, acceptTerms: boolean) => {
    setOrganizer(await api.register(orgName, email, password, acceptTerms));
  }, []);
  const logout = useCallback(async () => {
    await api.logout().catch(() => undefined);
    setOrganizer(null);
  }, []);

  const value = useMemo(
    () => ({ organizer, loading, login, register, logout }),
    [organizer, loading, login, register, logout],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth debe usarse dentro de AuthProvider');
  return ctx;
}

export function RequireAuth({ children }: { children: ReactNode }) {
  const { organizer, loading } = useAuth();
  const location = useLocation();
  const { t } = useI18n();
  if (loading) return <div className="boot-screen" aria-busy="true">{t('app.loading')}</div>;
  if (!organizer) return <Navigate to="/admin/login" replace state={{ from: location.pathname }} />;
  return <>{children}</>;
}
