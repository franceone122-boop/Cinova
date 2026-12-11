import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { ID, Models } from 'appwrite';
import {
  apiFetch,
  clearMemoryJwt,
  getAppwriteServices,
  loadRuntimeConfig,
} from '../lib/appwrite';
import { RuntimeConfig, UserProfile } from '../types/vidora';

interface AuthContextValue {
  config: RuntimeConfig | null;
  authUser: Models.User<Models.Preferences> | null;
  profile: UserProfile | null;
  loading: boolean;
  refreshConfig: () => Promise<RuntimeConfig>;
  refreshProfile: () => Promise<void>;
  login: (email: string, password: string) => Promise<UserProfile>;
  register: (name: string, email: string, password: string) => Promise<UserProfile>;
  logout: () => Promise<void>;
  sendVerificationEmail: () => Promise<void>;
  sendPasswordRecovery: (email: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [config, setConfig] = useState<RuntimeConfig | null>(null);
  const [authUser, setAuthUser] = useState<Models.User<Models.Preferences> | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);

  const syncSession = useCallback(async (cfg: RuntimeConfig) => {
    if (!cfg.configured) {
      setAuthUser(null);
      setProfile(null);
      return;
    }

    const { account } = getAppwriteServices();
    if (!account) {
      setAuthUser(null);
      setProfile(null);
      return;
    }

    try {
      const user = await account.get();
      setAuthUser(user);
      if (cfg.schemaReady) {
        const res = await apiFetch<{ profile: UserProfile }>('/api/auth/sync', {
          method: 'POST',
        });
        setProfile(res.profile);
      } else {
        setProfile(null);
      }
    } catch {
      setAuthUser(null);
      setProfile(null);
    }
  }, []);

  const refreshConfig = useCallback(async () => {
    const cfg = await loadRuntimeConfig(true);
    setConfig(cfg);
    await syncSession(cfg);
    return cfg;
  }, [syncSession]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const cfg = await loadRuntimeConfig(true);
        if (!active) return;
        setConfig(cfg);
        await syncSession(cfg);
      } catch {
        if (active) {
          setConfig(null);
          setAuthUser(null);
          setProfile(null);
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [syncSession]);

  const refreshProfile = useCallback(async () => {
    const { account, config: currentCfg } = getAppwriteServices();
    if (!account || !currentCfg?.configured) return;
    const user = await account.get();
    setAuthUser(user);
    if (currentCfg.schemaReady) {
      const res = await apiFetch<{ profile: UserProfile }>('/api/auth/sync', { method: 'POST' });
      setProfile(res.profile);
    }
  }, []);

  const login = useCallback(async (email: string, password: string): Promise<UserProfile> => {
    const { account } = getAppwriteServices();
    if (!account) {
      throw new Error('VIDORA backend service is unreachable from this domain. Open the live full-stack server URL to sign in.');
    }
    clearMemoryJwt();
    try {
      await account.deleteSession({ sessionId: 'current' });
    } catch {
      // no active session
    }
    await account.createEmailPasswordSession({ email, password });
    const user = await account.get();
    setAuthUser(user);
    const res = await apiFetch<{ profile: UserProfile }>('/api/auth/sync', { method: 'POST' });
    setProfile(res.profile);
    return res.profile;
  }, []);

  const register = useCallback(
    async (name: string, email: string, password: string): Promise<UserProfile> => {
      const { account } = getAppwriteServices();
      if (!account) {
        throw new Error('VIDORA backend service is unreachable from this domain. Open the live full-stack server URL to register.');
      }
      clearMemoryJwt();
      await account.create({ userId: ID.unique(), email, password, name });
      await account.createEmailPasswordSession({ email, password });
      const user = await account.get();
      setAuthUser(user);
      // Send verification link automatically
      try {
        await account.createVerification({ url: `${window.location.origin}/verify-email` });
      } catch {
        // non-fatal if SMTP isn't configured in Appwrite yet
      }
      const res = await apiFetch<{ profile: UserProfile }>('/api/auth/sync', { method: 'POST' });
      setProfile(res.profile);
      return res.profile;
    },
    []
  );

  const logout = useCallback(async () => {
    const { account } = getAppwriteServices();
    clearMemoryJwt();
    if (account) {
      try {
        await account.deleteSession({ sessionId: 'current' });
      } catch {
        // ignore
      }
    }
    setAuthUser(null);
    setProfile(null);
  }, []);

  const sendVerificationEmail = useCallback(async () => {
    const { account } = getAppwriteServices();
    if (!account) throw new Error('Authentication service is unavailable.');
    await account.createVerification({ url: `${window.location.origin}/verify-email` });
  }, []);

  const sendPasswordRecovery = useCallback(async (email: string) => {
    const { account } = getAppwriteServices();
    if (!account) throw new Error('Authentication service is unavailable.');
    await account.createRecovery({ email, url: `${window.location.origin}/forgot-password` });
  }, []);

  return (
    <AuthContext.Provider
      value={{
        config,
        authUser,
        profile,
        loading,
        refreshConfig,
        refreshProfile,
        login,
        register,
        logout,
        sendVerificationEmail,
        sendPasswordRecovery,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
