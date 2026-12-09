import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { AuthResponse, AuthUser, LoginInput } from '@lab/shared';
import { useQueryClient } from '@tanstack/react-query';
import { api, refreshSession, tokenStore } from '../api/client';

type Status = 'loading' | 'authenticated' | 'anonymous';

interface AuthContextValue {
  status: Status;
  user: AuthUser | null;
  login: (input: LoginInput) => Promise<AuthUser>;
  logout: () => Promise<void>;
  /** Store a session returned by accept-invite. */
  setSession: (session: AuthResponse) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>('loading');
  const [user, setUser] = useState<AuthUser | null>(null);
  const queryClient = useQueryClient();

  const setSession = useCallback((session: AuthResponse) => {
    tokenStore.set(session.accessToken);
    setUser(session.user);
    setStatus('authenticated');
  }, []);

  const clear = useCallback(() => {
    tokenStore.set(null);
    setUser(null);
    setStatus('anonymous');
    queryClient.clear();
  }, [queryClient]);

  // On load, try to restore the session from the refresh cookie.
  useEffect(() => {
    tokenStore.onSessionLost(clear);
    void refreshSession().then((s) => (s ? setSession(s) : clear()));
  }, [clear, setSession]);

  const login = useCallback(
    async (input: LoginInput) => {
      const session = await api<AuthResponse>('/auth/login', { method: 'POST', json: input });
      setSession(session);
      return session.user;
    },
    [setSession],
  );

  const logout = useCallback(async () => {
    await api('/auth/logout', { method: 'POST' }).catch(() => {});
    clear();
  }, [clear]);

  const value = useMemo(
    () => ({ status, user, login, logout, setSession }),
    [status, user, login, logout, setSession],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
