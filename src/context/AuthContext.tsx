import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  auth,
  getCachedConnectionState,
  testConnection,
  type ConnectionState,
} from '../firebase/firebase';
import {
  bootstrapAdminWorkspace,
  logoutUser,
  verifyAdminAccess,
  type AdminAccessSource,
} from '../firebase/auth';
import {
  ensureBusinessStructureBootstrapped,
  LOCAL_OWNER_ID,
} from '../services/dataStore';
import type { StorageMode } from '../types/models';

export type AuthErrorType = 'unauthorized' | 'workspace' | null;

const LOCAL_MODE_STORAGE_KEY = 'seller_accounting_local_mode_v2';

interface AuthContextValue {
  user: User | null;
  isAdmin: boolean;
  storageMode: StorageMode;
  ownerId: string;
  adminSource: AdminAccessSource | 'local-indexeddb' | null;
  loading: boolean;
  authError: string | null;
  authErrorType: AuthErrorType;
  connectionState: ConnectionState;
  logout: () => Promise<void>;
  refreshConnection: () => Promise<void>;
  retryAuth: () => Promise<void>;
  enterLocalMode: () => Promise<void>;
  exitLocalMode: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [storageMode, setStorageMode] = useState<StorageMode>(() => {
    if (typeof window === 'undefined') return 'firebase';
    return window.localStorage.getItem(LOCAL_MODE_STORAGE_KEY) === 'true' ? 'local' : 'firebase';
  });
  const [adminSource, setAdminSource] = useState<AdminAccessSource | 'local-indexeddb' | null>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authErrorType, setAuthErrorType] = useState<AuthErrorType>(null);
  const [connectionState, setConnectionState] = useState<ConnectionState>(
    getCachedConnectionState()
  );

  const refreshConnection = useCallback(async () => {
    setConnectionState('checking');
    const state = await testConnection();
    setConnectionState(state);
  }, []);

  const enterLocalMode = useCallback(async () => {
    setLoading(true);
    setAuthError(null);
    setAuthErrorType(null);
    try {
      await ensureBusinessStructureBootstrapped(
        { mode: 'local', ownerId: LOCAL_OWNER_ID },
        { displayName: 'Local Business Owner', email: 'local@device' }
      );
      window.localStorage.setItem(LOCAL_MODE_STORAGE_KEY, 'true');
      setStorageMode('local');
      setIsAdmin(true);
      setAdminSource('local-indexeddb');
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Failed to initialize local IndexedDB database.'
      );
      setAuthErrorType('workspace');
    } finally {
      setLoading(false);
    }
  }, []);

  const exitLocalMode = useCallback(() => {
    window.localStorage.removeItem(LOCAL_MODE_STORAGE_KEY);
    setStorageMode('firebase');
    setIsAdmin(false);
    setAdminSource(null);
    setAuthError(null);
    setAuthErrorType(null);
  }, []);

  const authorizeAndBootstrap = useCallback(async (firebaseUser: User | null) => {
    if (window.localStorage.getItem(LOCAL_MODE_STORAGE_KEY) === 'true') {
      await enterLocalMode();
      return;
    }

    setAuthError(null);
    setAuthErrorType(null);

    if (!firebaseUser) {
      setUser(null);
      setIsAdmin(false);
      setAdminSource(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const access = await verifyAdminAccess(firebaseUser);
      if (!access.authorized) {
        setUser(firebaseUser);
        setIsAdmin(false);
        setAdminSource(null);
        setAuthError(
          access.reason || 'This account is not authorized as an admin for this Seller Dashboard.'
        );
        setAuthErrorType('unauthorized');
        setLoading(false);
        return;
      }

      await bootstrapAdminWorkspace(firebaseUser);
      setUser(firebaseUser);
      setStorageMode('firebase');
      setIsAdmin(true);
      setAdminSource(access.source ?? null);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Failed to initialize admin workspace.');
      setAuthErrorType('workspace');
      setUser(firebaseUser);
      setIsAdmin(false);
      setAdminSource(null);
    } finally {
      setLoading(false);
    }
  }, [enterLocalMode]);

  useEffect(() => {
    void refreshConnection();

    if (window.localStorage.getItem(LOCAL_MODE_STORAGE_KEY) === 'true') {
      void enterLocalMode();
      return;
    }

    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      void authorizeAndBootstrap(firebaseUser);
    });

    return () => unsubscribe();
  }, [authorizeAndBootstrap, enterLocalMode, refreshConnection]);

  const retryAuth = useCallback(async () => {
    if (storageMode === 'local') {
      await enterLocalMode();
      return;
    }
    await authorizeAndBootstrap(auth.currentUser);
  }, [authorizeAndBootstrap, enterLocalMode, storageMode]);

  const logout = async () => {
    if (storageMode === 'local') {
      exitLocalMode();
      return;
    }
    await logoutUser();
    setUser(null);
    setIsAdmin(false);
    setAdminSource(null);
    setAuthError(null);
    setAuthErrorType(null);
  };

  const ownerId = storageMode === 'local' ? LOCAL_OWNER_ID : user?.uid ?? '';

  return (
    <AuthContext.Provider
      value={{
        user,
        isAdmin,
        storageMode,
        ownerId,
        adminSource,
        loading,
        authError,
        authErrorType,
        connectionState,
        logout,
        refreshConnection,
        retryAuth,
        enterLocalMode,
        exitLocalMode,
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
