import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { api, setAccessToken, setUnauthorizedHandler } from '../lib/api.js';

const AuthContext = createContext(null);

const LS_REFRESH = 'codeorbit-admin.refreshToken';
const LS_USER = 'codeorbit-admin.user';

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [accessToken, setAccessTokenState] = useState(null);
  const [ready, setReady] = useState(false);

  const applySession = useCallback((data) => {
    setAccessTokenState(data.accessToken);
    setAccessToken(data.accessToken);
    if (data.user) {
      setUser(data.user);
      localStorage.setItem(LS_USER, JSON.stringify(data.user));
    }
    if (data.refreshToken) localStorage.setItem(LS_REFRESH, data.refreshToken);
  }, []);

  const logout = useCallback(() => {
    setUser(null);
    setAccessTokenState(null);
    setAccessToken(null);
    localStorage.removeItem(LS_REFRESH);
    localStorage.removeItem(LS_USER);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(logout);
    (async () => {
      const refreshToken = localStorage.getItem(LS_REFRESH);
      const cachedUser = localStorage.getItem(LS_USER);
      if (refreshToken && cachedUser) {
        try {
          const data = await api.refresh(refreshToken);
          applySession({ accessToken: data.accessToken, user: JSON.parse(cachedUser) });
        } catch {
          logout();
        }
      }
      setReady(true);
    })();
  }, [applySession, logout]);

  // Login reuses the exact same /api/auth/login as the main client (same
  // JWT, same account). The platformRole !== 'super_admin' check below is a
  // client-side UX gate only — every /api/admin/* route is independently
  // re-checked server-side by requireSuperAdmin, which is the real boundary.
  const login = useCallback(async (email, password) => {
    const data = await api.login({ email, password });
    if (data.user?.platformRole !== 'super_admin') {
      const err = new Error('This account is not a super admin.');
      err.code = 'not_super_admin';
      throw err;
    }
    applySession(data);
  }, [applySession]);

  return (
    <AuthContext.Provider value={{ user, accessToken, ready, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
