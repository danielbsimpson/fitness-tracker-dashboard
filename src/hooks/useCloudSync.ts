import { useCallback, useEffect, useRef, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  getRedirectResult,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from 'firebase/auth';
import type { MultiBlockWorkbookState, WellnessSyncConfig } from '../engine/types';
import { auth, googleProvider, isFirebaseConfigured } from '../firebase/config';
import {
  defaultWellnessSyncConfig,
  fetchCloudMultiBlockWorkbook,
  hasUserLoggedMultiBlockData,
  mergeConcurrentMultiBlockStores,
  saveCloudMultiBlockWorkbook,
  saveWellnessSyncConfig,
  subscribeCloudMultiBlockWorkbook,
  subscribeWellnessSyncConfig,
  summarizeMultiBlockState,
  type CloudMultiBlockWorkbookDoc,
  type DataSummary,
} from '../firebase/sync';

export type SyncStatus =
  | 'signed-out'
  | 'connecting'
  | 'synced'
  | 'syncing'
  | 'offline'
  | 'error';

export interface SyncConflict {
  cloudDoc: CloudMultiBlockWorkbookDoc;
  localSummary: DataSummary;
  cloudSummary: DataSummary;
}

function formatAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code ?? '';
  switch (code) {
    case 'auth/unauthorized-domain':
      return `Domain "${window.location.hostname}" is not yet authorized in Firebase Console → Authentication → Settings → Authorized domains.`;
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'Sign-in popup was closed before completing.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Incorrect email or password.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Try signing in instead.';
    case 'auth/weak-password':
      return 'Password must be at least 6 characters.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/operation-not-allowed':
      return 'This sign-in provider is not enabled yet in Firebase Console → Authentication → Sign-in method.';
    case 'auth/network-request-failed':
      return 'Network error. Check your connection and try again.';
    default:
      return err instanceof Error ? err.message : 'Authentication failed.';
  }
}

interface UseCloudSyncOptions {
  store: MultiBlockWorkbookState;
  isDemoMode: boolean;
  onApplyRemoteStore: (next: MultiBlockWorkbookState) => void;
}

export function useCloudSync({
  store,
  isDemoMode,
  onApplyRemoteStore,
}: UseCloudSyncOptions) {
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(isFirebaseConfigured);
  const [authError, setAuthError] = useState<string | null>(null);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('signed-out');
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [pendingConflict, setPendingConflict] = useState<SyncConflict | null>(null);
  const [wellnessSyncConfig, setWellnessSyncConfig] = useState<WellnessSyncConfig | null>(null);
  const [wellnessSyncBusy, setWellnessSyncBusy] = useState(false);
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  const storeRef = useRef(store);
  storeRef.current = store;
  const isDemoRef = useRef(isDemoMode);
  isDemoRef.current = isDemoMode;
  const onApplyRef = useRef(onApplyRemoteStore);
  onApplyRef.current = onApplyRemoteStore;

  const initialSyncDoneRef = useRef(false);
  const skipNextUploadRef = useRef(false);
  const lastRemoteJsonRef = useRef<string>('');
  const lastUploadedBlocksRef = useRef<Map<string, string>>(new Map());
  const pendingWriteRef = useRef<number | null>(null);
  const hasUnsavedChangesRef = useRef(false);

  // Track browser connectivity for offline badge
  useEffect(() => {
    const goOnline = () => setIsOnline(true);
    const goOffline = () => {
      setIsOnline(false);
      setSyncStatus((prev) => (prev === 'signed-out' ? prev : 'offline'));
    };
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, []);

  // Resolve mobile redirect result if returning from Google redirect auth
  useEffect(() => {
    if (!isFirebaseConfigured || !auth) return;
    getRedirectResult(auth).catch((err) => {
      setAuthError(formatAuthError(err));
    });
  }, []);

  const performUpload = useCallback(
    async (
      uid: string,
      snapshotStore: MultiBlockWorkbookState,
      uploadAll = false
    ) => {
      if (isDemoRef.current) return;
      if (!navigator.onLine) {
        setSyncStatus('offline');
      } else {
        setSyncStatus('syncing');
      }
      try {
        const dirtyBlockIds = uploadAll
          ? undefined
          : snapshotStore.blocks
              .filter(
                (b) => lastUploadedBlocksRef.current.get(b.id) !== JSON.stringify(b)
              )
              .map((b) => b.id);
        const updatedAt = await saveCloudMultiBlockWorkbook(
          uid,
          snapshotStore,
          dirtyBlockIds && dirtyBlockIds.length > 0 ? dirtyBlockIds : undefined
        );
        lastRemoteJsonRef.current = JSON.stringify(snapshotStore);
        const nextMap = new Map<string, string>();
        for (const b of snapshotStore.blocks) {
          nextMap.set(b.id, JSON.stringify(b));
        }
        lastUploadedBlocksRef.current = nextMap;
        hasUnsavedChangesRef.current = false;
        setLastSyncedAt(updatedAt);
        setSyncError(null);
        setSyncStatus(navigator.onLine ? 'synced' : 'offline');
      } catch (err) {
        setSyncError(err instanceof Error ? err.message : 'Failed to sync to cloud.');
        setSyncStatus(navigator.onLine ? 'error' : 'offline');
      }
    },
    []
  );

  // Auth listener + initial fetch + real-time snapshot subscription
  useEffect(() => {
    if (!isFirebaseConfigured || !auth) {
      setAuthLoading(false);
      setSyncStatus('signed-out');
      return;
    }

    let unsubSnapshot: (() => void) | null = null;
    let unsubWellness: (() => void) | null = null;
    let active = true;

    const unsubAuth = onAuthStateChanged(auth, async (nextUser) => {
      if (unsubSnapshot) {
        unsubSnapshot();
        unsubSnapshot = null;
      }
      if (unsubWellness) {
        unsubWellness();
        unsubWellness = null;
      }
      if (!active) return;

      setUser(nextUser);
      setAuthLoading(false);
      setPendingConflict(null);
      initialSyncDoneRef.current = false;
      hasUnsavedChangesRef.current = false;

      if (!nextUser) {
        setSyncStatus('signed-out');
        setLastSyncedAt(null);
        setSyncError(null);
        setWellnessSyncConfig(null);
        return;
      }

      setSyncStatus(navigator.onLine ? 'connecting' : 'offline');
      setSyncError(null);

      try {
        const cloudDoc = await fetchCloudMultiBlockWorkbook(nextUser.uid);
        if (!active) return;

        const localStore = storeRef.current;
        const localHasData = hasUserLoggedMultiBlockData(localStore);

        if (cloudDoc) {
          const cloudJson = JSON.stringify(cloudDoc.store);
          const localJson = JSON.stringify(localStore);
          lastRemoteJsonRef.current = cloudJson;
          const nextMap = new Map<string, string>();
          for (const b of cloudDoc.store.blocks) {
            nextMap.set(b.id, JSON.stringify(b));
          }
          lastUploadedBlocksRef.current = nextMap;

          if (!localHasData || cloudJson === localJson) {
            if (!isDemoRef.current && cloudJson !== localJson) {
              skipNextUploadRef.current = true;
              onApplyRef.current(cloudDoc.store);
            }
            setLastSyncedAt(cloudDoc.updatedAt);
            setSyncStatus(navigator.onLine ? 'synced' : 'offline');
            initialSyncDoneRef.current = true;
            // Persist legacy v1 -> v2 or untouched cardio default migration seamlessly
            if ((cloudDoc.migratedFromLegacy || cloudDoc.migratedAssumptions) && !isDemoRef.current) {
              await performUpload(nextUser.uid, cloudDoc.store, true);
            }
          } else {
            // Both device and cloud have different logged data — ask user safely
            setPendingConflict({
              cloudDoc,
              localSummary: summarizeMultiBlockState(localStore),
              cloudSummary: summarizeMultiBlockState(cloudDoc.store),
            });
            setLastSyncedAt(cloudDoc.updatedAt);
            setSyncStatus(navigator.onLine ? 'synced' : 'offline');
          }
        } else {
          // First time signing in — upload existing device state (if not in demo preview)
          initialSyncDoneRef.current = true;
          if (!isDemoRef.current) {
            await performUpload(nextUser.uid, localStore, true);
          } else {
            setSyncStatus(navigator.onLine ? 'synced' : 'offline');
          }
        }

        // Subscribe for real-time updates from other devices
        unsubSnapshot = subscribeCloudMultiBlockWorkbook(
          nextUser.uid,
          (remoteDoc) => {
            if (!active || isDemoRef.current) return;
            const remoteJson = JSON.stringify(remoteDoc.store);
            if (remoteJson === lastRemoteJsonRef.current) return;
            if (hasUnsavedChangesRef.current) {
              const merged = mergeConcurrentMultiBlockStores(storeRef.current, remoteDoc.store);
              lastRemoteJsonRef.current = remoteJson;
              onApplyRef.current(merged);
              return;
            }
            lastRemoteJsonRef.current = remoteJson;
            skipNextUploadRef.current = true;
            onApplyRef.current(remoteDoc.store);
            setLastSyncedAt(remoteDoc.updatedAt);
            setSyncStatus(navigator.onLine ? 'synced' : 'offline');
          },
          (err) => {
            if (!active) return;
            setSyncError(err.message);
            setSyncStatus(navigator.onLine ? 'error' : 'offline');
          }
        );

        unsubWellness = subscribeWellnessSyncConfig(
          nextUser.uid,
          (cfg) => {
            if (!active) return;
            setWellnessSyncConfig(cfg);
          },
          () => {
            // Keep existing config UI state on transient offline listener errors
          }
        );
      } catch (err) {
        if (!active) return;
        setSyncError(err instanceof Error ? err.message : 'Unable to connect to Firestore.');
        setSyncStatus(navigator.onLine ? 'error' : 'offline');
      }
    });

    return () => {
      active = false;
      unsubAuth();
      if (unsubSnapshot) unsubSnapshot();
      if (unsubWellness) unsubWellness();
    };
  }, [performUpload]);

  // Debounced auto-save to Firestore on every state edit
  useEffect(() => {
    if (!user || isDemoMode || !initialSyncDoneRef.current || pendingConflict) return;

    if (skipNextUploadRef.current) {
      skipNextUploadRef.current = false;
      return;
    }

    const currentJson = JSON.stringify(store);
    if (currentJson === lastRemoteJsonRef.current) return;

    hasUnsavedChangesRef.current = true;
    setSyncStatus(navigator.onLine ? 'syncing' : 'offline');

    if (pendingWriteRef.current !== null) {
      window.clearTimeout(pendingWriteRef.current);
    }
    pendingWriteRef.current = window.setTimeout(() => {
      pendingWriteRef.current = null;
      performUpload(user.uid, storeRef.current);
    }, 600);

    return () => {
      if (pendingWriteRef.current !== null) {
        window.clearTimeout(pendingWriteRef.current);
      }
    };
  }, [store, user, isDemoMode, pendingConflict, performUpload]);

  // Flush pending cloud writes immediately when app is backgrounded/closed on mobile
  useEffect(() => {
    const flushNow = () => {
      if (!user || isDemoRef.current || !initialSyncDoneRef.current || pendingConflict) return;
      if (hasUnsavedChangesRef.current) {
        if (pendingWriteRef.current !== null) {
          window.clearTimeout(pendingWriteRef.current);
          pendingWriteRef.current = null;
        }
        performUpload(user.uid, storeRef.current);
      }
    };
    const onVis = () => {
      if (document.visibilityState === 'hidden') flushNow();
    };
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('pagehide', flushNow);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pagehide', flushNow);
    };
  }, [user, pendingConflict, performUpload]);

  // Auto-flush once network returns
  useEffect(() => {
    if (isOnline && user && hasUnsavedChangesRef.current && initialSyncDoneRef.current && !isDemoMode) {
      performUpload(user.uid, storeRef.current);
    }
  }, [isOnline, user, isDemoMode, performUpload]);

  const signInWithGoogle = useCallback(async () => {
    if (!isFirebaseConfigured || !auth || !googleProvider) {
      setAuthError('Cloud sync is not configured for this build.');
      return false;
    }
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
      return true;
    } catch (err) {
      const code = (err as { code?: string })?.code ?? '';
      if (
        code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment'
      ) {
        await signInWithRedirect(auth, googleProvider);
        return true;
      }
      setAuthError(formatAuthError(err));
      return false;
    }
  }, []);

  const signInWithEmail = useCallback(async (email: string, password: string) => {
    if (!isFirebaseConfigured || !auth) {
      setAuthError('Cloud sync is not configured for this build.');
      return false;
    }
    setAuthError(null);
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
      return true;
    } catch (err) {
      setAuthError(formatAuthError(err));
      return false;
    }
  }, []);

  const signUpWithEmail = useCallback(async (email: string, password: string) => {
    if (!isFirebaseConfigured || !auth) {
      setAuthError('Cloud sync is not configured for this build.');
      return false;
    }
    setAuthError(null);
    try {
      await createUserWithEmailAndPassword(auth, email.trim(), password);
      return true;
    } catch (err) {
      setAuthError(formatAuthError(err));
      return false;
    }
  }, []);

  const signOutUser = useCallback(async () => {
    if (pendingWriteRef.current !== null) {
      window.clearTimeout(pendingWriteRef.current);
      pendingWriteRef.current = null;
    }
    setAuthError(null);
    if (!auth) return;
    await signOut(auth);
  }, []);

  const forceSyncNow = useCallback(async () => {
    if (!user || isDemoRef.current) return;
    await performUpload(user.uid, storeRef.current);
  }, [user, performUpload]);

  const resolveConflictUseCloud = useCallback(() => {
    if (!pendingConflict) return;
    const cloudStore = pendingConflict.cloudDoc.store;
    lastRemoteJsonRef.current = JSON.stringify(cloudStore);
    skipNextUploadRef.current = true;
    onApplyRef.current(cloudStore);
    setPendingConflict(null);
    initialSyncDoneRef.current = true;
    setSyncStatus(navigator.onLine ? 'synced' : 'offline');
  }, [pendingConflict]);

  const resolveConflictUseLocal = useCallback(async () => {
    if (!user || !pendingConflict) return;
    setPendingConflict(null);
    initialSyncDoneRef.current = true;
    await performUpload(user.uid, storeRef.current, true);
  }, [user, pendingConflict, performUpload]);

  const updateWellnessSync = useCallback(
    async (patch: Partial<Pick<WellnessSyncConfig, 'enabled' | 'mergeMode'>>) => {
      if (!user || isDemoRef.current || !navigator.onLine) return false;
      setWellnessSyncBusy(true);
      try {
        const base = wellnessSyncConfig ?? defaultWellnessSyncConfig();
        const next: WellnessSyncConfig = {
          ...base,
          ...patch,
          lastStatus:
            patch.enabled === false ? 'disabled' : base.lastStatus,
          lastError:
            patch.enabled === false ? null : base.lastError,
        };
        const saved = await saveWellnessSyncConfig(user.uid, next);
        setWellnessSyncConfig(saved);
        return true;
      } catch (err) {
        setSyncError(err instanceof Error ? err.message : 'Failed to update wellness sync setting.');
        return false;
      } finally {
        setWellnessSyncBusy(false);
      }
    },
    [user, wellnessSyncConfig]
  );

  return {
    isConfigured: isFirebaseConfigured,
    user,
    authLoading,
    authError,
    clearAuthError: () => setAuthError(null),
    syncStatus,
    lastSyncedAt,
    syncError,
    pendingConflict,
    wellnessSyncConfig,
    wellnessSyncBusy,
    updateWellnessSync,
    isOnline,
    signInWithGoogle,
    signInWithEmail,
    signUpWithEmail,
    signOutUser,
    forceSyncNow,
    resolveConflictUseCloud,
    resolveConflictUseLocal,
  };
}
