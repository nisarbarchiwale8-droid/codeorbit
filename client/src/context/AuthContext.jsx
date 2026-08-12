import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { api, setAccessToken, setUnauthorizedHandler } from '../lib/api.js';

const AuthContext = createContext(null);

const LS_REFRESH = 'codeorbit.refreshToken';
const LS_USER = 'codeorbit.user';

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

  // FR-2: maintain the authenticated session across page reloads without re-prompting.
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

  const login = useCallback(async (email, password) => {
    const data = await api.login({ email, password });
    applySession(data);
  }, [applySession]);

  const register = useCallback(async (email, password, name) => {
    const data = await api.register({ email, password, name });
    applySession(data);
  }, [applySession]);

  return (
    <AuthContext.Provider value={{ user, accessToken, ready, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
