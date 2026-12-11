import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api } from '../lib/api';

const AuthContext = createContext(null);

const TOKEN_KEY = 'paypulse-session-token';
const USER_KEY = 'paypulse-session-user';
const ORG_KEY = 'paypulse-session-org';

function clearLegacyLocalAuth() {
  localStorage.removeItem('paypulse-token');
  localStorage.removeItem('paypulse-user');
  localStorage.removeItem('paypulse-org');
}

export function AuthProvider({ children }) {
  clearLegacyLocalAuth();

  const [token, setToken] = useState(() => sessionStorage.getItem(TOKEN_KEY));
  const [user, setUser] = useState(() => {
    try {
      const raw = sessionStorage.getItem(USER_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });
  const [organization, setOrganization] = useState(() => {
    try {
      const raw = sessionStorage.getItem(ORG_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });
  const [workspaceStats, setWorkspaceStats] = useState(null);
  const [workspaces, setWorkspaces] = useState([]);
  const [customRoles, setCustomRoles] = useState([]);
  const [sessionVerified, setSessionVerified] = useState(false);
  const [loadingSession, setLoadingSession] = useState(
    Boolean(sessionStorage.getItem(TOKEN_KEY))
  );

  const persistSession = useCallback((authData) => {
    sessionStorage.setItem(TOKEN_KEY, authData.access_token);
    sessionStorage.setItem(USER_KEY, JSON.stringify(authData.user));
    sessionStorage.setItem(ORG_KEY, JSON.stringify(authData.organization));
    setToken(authData.access_token);
    setUser(authData.user);
    setOrganization(authData.organization);
    setSessionVerified(true);
    setLoadingSession(false);
  }, []);

  const logout = useCallback(() => {
    sessionStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(USER_KEY);
    sessionStorage.removeItem(ORG_KEY);
    clearLegacyLocalAuth();
    setToken(null);
    setUser(null);
    setOrganization(null);
    setWorkspaceStats(null);
    setWorkspaces([]);
    setCustomRoles([]);
    setSessionVerified(false);
    setLoadingSession(false);
  }, []);

  const refreshCustomRoles = useCallback(async () => {
    if (!sessionStorage.getItem(TOKEN_KEY)) {
      setCustomRoles([]);
      return [];
    }
    try {
      const rolesList = await api.getTeamRoles();
      setCustomRoles(rolesList);
      return rolesList;
    } catch {
      return [];
    }
  }, []);

  const refreshWorkspaces = useCallback(async () => {
    if (!sessionStorage.getItem(TOKEN_KEY)) {
      setWorkspaces([]);
      return [];
    }
    try {
      const list = await api.getWorkspaces();
      setWorkspaces(list);
      return list;
    } catch {
      return [];
    }
  }, []);

  const refreshWorkspace = useCallback(async () => {
    if (!sessionStorage.getItem(TOKEN_KEY)) {
      setSessionVerified(false);
      setLoadingSession(false);
      return null;
    }
    try {
      const [data, list, rolesList] = await Promise.all([
        api.getWorkspace(),
        api.getWorkspaces().catch(() => []),
        api.getTeamRoles().catch(() => []),
      ]);
      setWorkspaceStats(data);
      setWorkspaces(list);
      setCustomRoles(rolesList);
      if (data?.organization) {
        setOrganization(data.organization);
        sessionStorage.setItem(ORG_KEY, JSON.stringify(data.organization));
      }
      setSessionVerified(true);
      return data;
    } catch (err) {
      if (err.status === 401 || err.status === 403 || err.status === 404) {
        logout();
      } else {
        setSessionVerified(false);
      }
      return null;
    } finally {
      setLoadingSession(false);
    }
  }, [logout]);

  useEffect(() => {
    if (token) {
      refreshWorkspace();
    } else {
      setSessionVerified(false);
      setLoadingSession(false);
    }
  }, [token, refreshWorkspace]);

  const register = async (payload) => {
    const authData = await api.register(payload);
    persistSession(authData);
    await refreshWorkspaces();
    return authData;
  };

  const registerMember = async (payload) => {
    const authData = await api.registerMember(payload);
    persistSession(authData);
    await refreshWorkspaces();
    return authData;
  };

  const login = async (payload) => {
    const authData = await api.login(payload);
    persistSession(authData);
    await refreshWorkspaces();
    return authData;
  };

  const createNewWorkspace = async (companyName) => {
    const authData = await api.createWorkspace(companyName);
    persistSession(authData);
    await refreshWorkspace();
    return authData;
  };

  const switchWorkspace = async (orgId) => {
    const authData = await api.switchWorkspace(orgId);
    persistSession(authData);
    await refreshWorkspace();
    return authData;
  };

  const updateOrganization = useCallback((nextOrg) => {
    setOrganization(nextOrg);
    sessionStorage.setItem(ORG_KEY, JSON.stringify(nextOrg));
  }, []);

  return (
    <AuthContext.Provider
      value={{
        token,
        user,
        organization,
        workspaceStats,
        workspaces,
        customRoles,
        loadingSession,
        isAuthenticated: Boolean(token && user && sessionVerified),
        register,
        registerMember,
        login,
        logout,
        persistSession,
        refreshWorkspace,
        refreshWorkspaces,
        refreshCustomRoles,
        createNewWorkspace,
        switchWorkspace,
        updateOrganization,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
