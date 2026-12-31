import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Calendar,
  CalendarClock,
  FileText,
  LayoutDashboard,
  LogIn,
  LogOut,
  Moon,
  Package,
  Sun,
  Wrench,
} from 'lucide-react';
import {
  loadStoreData,
  normalizeStoreData,
  resetStoreData,
  saveStoreData,
} from './data/storage';
import {
  formatAuthError,
  loadEquipmentSparePartsChunked,
  loadSparePartsChunked,
  pushEquipmentSparePartsChunked,
  pushRemoteStore,
  pushSparePartsChunked,
  signInWithGoogle,
  signOutUser,
  subscribeToAuth,
  subscribeToRemoteStore,
  SyncStatus,
} from './data/firebaseSync';
import {
  loadEquipmentSparePartsFromIdb,
  loadSparePartsFromIdb,
  saveEquipmentSparePartsToIdb,
  saveSparePartsToIdb,
} from './data/sparePartsStorage';
import {
  applyGtgCriticalPartsSeed,
  countSeededGtgCriticalParts,
  GTG_CRITICAL_PARTS_SEED,
  hasAppliedGtgCriticalSeed,
  hasSyncedGtgCriticalSeed,
  markGtgCriticalSeedApplied,
  markGtgCriticalSeedSynced,
} from './data/gtgCriticalPartsSeed';
import { removeOverride, saveOverride } from './domain/completion';
import { buildWeeklyReadingEntries } from './domain/equipmentRelations';
import {
  DEFAULT_SPARE_PARTS_META,
  getCurrentMonthKey,
  isMonthlyUpdateDue,
} from './domain/spareParts';
import { applyTurboSyncToStore } from './domain/turboManager';
import { formatDateFrench } from './components/DatePickerInput';
import { DashboardPage } from './pages/DashboardPage';
import { EquipmentOrdersPage } from './pages/EquipmentOrdersPage';
import { HistoryPage } from './pages/HistoryPage';
import { PdfReportPage } from './pages/PdfReportPage';
import { PlanningPage } from './pages/PlanningPage';
import { SparePartsPage } from './pages/SparePartsPage';
import {
  DefectRecord,
  Equipment,
  EquipmentSparePart,
  MaintenanceOverride,
  NocibeStoreData,
  PlantProfile,
  PurchaseOrder,
  SparePart,
  SparePartsMeta,
} from './types/nocibe';

type Tab = 'dashboard' | 'planning' | 'equipment' | 'spareParts' | 'history' | 'pdf';

export function App() {
  const [data, setData] = useState<NocibeStoreData>(() => loadStoreData());
  const [spareParts, setSpareParts] = useState<SparePart[]>([]);
  const [equipmentSpareParts, setEquipmentSpareParts] = useState<EquipmentSparePart[]>([]);
  const [spareSyncProgress, setSpareSyncProgress] = useState<{
    label: string;
    done: number;
    total: number;
  } | null>(null);
  const [spareSyncError, setSpareSyncError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('dashboard');
  const [authReady, setAuthReady] = useState(false);
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('disabled');
  const skipNextRemotePush = useRef(false);
  const lastPushedSnapshotRef = useRef<string>('');
  const [dark, setDark] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('nocibe_theme');
      if (saved === 'dark') return true;
      if (saved === 'light') return false;
    } catch {
      // Ignore storage errors
    }
    if (typeof window !== 'undefined' && window.matchMedia) {
      return window.matchMedia('(prefers-color-scheme: dark)').matches;
    }
    return false;
  });

  // Autorise l'envoi au cloud seulement après la 1re lecture distante,
  // pour qu'un navigateur neuf n'écrase pas les données du cloud avec les valeurs par défaut.
  const remoteReady = useRef(false);
  const activeUidRef = useRef<string | null>(null);
  const uid = authUser?.uid ?? null;

  useEffect(() => {
    const unsubscribe = subscribeToAuth((user) => {
      // Never carry the previous session's local state into another account.
      activeUidRef.current = user?.uid ?? null;
      setData(loadStoreData(user?.uid));
      setSpareParts([]);
      setEquipmentSpareParts([]);
      setAuthUser(user);
      setAuthReady(true);
      remoteReady.current = false;
      skipNextRemotePush.current = false;
      lastPushedSnapshotRef.current = '';
      if (!user) {
        setSyncStatus('disabled');
      }
    });
    return unsubscribe;
  }, []);

  // Load local catalogues first, then let Firestore override them when a cloud
  // snapshot exists. A late IndexedDB response must never overwrite cloud data.
  useEffect(() => {
    if (!authReady) return;
    let cancelled = false;

    const loadCatalogues = async () => {
      const [localSpare, localEquipment] = await Promise.all([
        loadSparePartsFromIdb(uid ?? undefined),
        loadEquipmentSparePartsFromIdb(uid ?? undefined),
      ]);
      if (cancelled) return;
      let effectiveSpare = localSpare;
      let effectiveEquipment = localEquipment;
      setSpareParts(effectiveSpare);
      setEquipmentSpareParts(effectiveEquipment);

      if (uid) {
        const [remoteSpare, remoteEquipment] = await Promise.all([
          loadSparePartsChunked(uid),
          loadEquipmentSparePartsChunked(uid),
        ]);
        if (cancelled) return;
        if (remoteSpare !== null) {
          effectiveSpare = remoteSpare.items;
          setSpareParts(effectiveSpare);
          await saveSparePartsToIdb(effectiveSpare, uid);
        }
        if (remoteEquipment !== null) {
          effectiveEquipment = remoteEquipment;
          setEquipmentSpareParts(effectiveEquipment);
          await saveEquipmentSparePartsToIdb(effectiveEquipment, uid);
        }
      }

      // Application unique des 96 pièces critiques GTG (Goltens Req. 331040)
      // avec ajustement ponctuel du stock correspondant et synchro Firestore.
      if (!cancelled) {
        const seededCount = countSeededGtgCriticalParts(effectiveEquipment);
        if (seededCount >= GTG_CRITICAL_PARTS_SEED.length) {
          markGtgCriticalSeedApplied(uid ?? undefined);
          if (uid) markGtgCriticalSeedSynced(uid);
        } else if (uid ? !hasSyncedGtgCriticalSeed(uid) : !hasAppliedGtgCriticalSeed(undefined)) {
          const shouldAdjustStock = !hasAppliedGtgCriticalSeed(uid ?? undefined) || seededCount === 0;
          const seeded = applyGtgCriticalPartsSeed(effectiveEquipment, effectiveSpare, {
            adjustExistingStocks: shouldAdjustStock,
          });
          if (cancelled) return;
          setSpareParts(seeded.storeParts);
          setEquipmentSpareParts(seeded.equipmentParts);
          await Promise.all([
            saveSparePartsToIdb(seeded.storeParts, uid ?? undefined),
            saveEquipmentSparePartsToIdb(seeded.equipmentParts, uid ?? undefined),
          ]);
          markGtgCriticalSeedApplied(uid ?? undefined);

          if (uid && !cancelled) {
            const baseMeta = loadStoreData(uid).sparePartsMeta ?? DEFAULT_SPARE_PARTS_META;
            const nextMeta: SparePartsMeta = {
              ...baseMeta,
              lastUpdatedAt: new Date().toISOString(),
              lastUpdatedMonth: getCurrentMonthKey(),
              lastImportFileName: baseMeta.lastImportFileName || 'Goltens Req. 331040 (stocks GTG)',
            };
            try {
              setSpareSyncError(null);
              setSpareSyncProgress({ label: 'Magasin global (critiques GTG)', done: 0, total: 1 });
              await pushSparePartsChunked(uid, seeded.storeParts, nextMeta, (done, total) => {
                setSpareSyncProgress({ label: 'Magasin global (critiques GTG)', done, total });
              });
              setSpareSyncProgress({ label: 'Pièces critiques GTG (96)', done: 0, total: 1 });
              await pushEquipmentSparePartsChunked(uid, seeded.equipmentParts, (done, total) => {
                setSpareSyncProgress({ label: 'Pièces critiques GTG (96)', done, total });
              });
              setData((prev) => ({ ...prev, sparePartsMeta: nextMeta }));
              markGtgCriticalSeedSynced(uid);
            } catch (err) {
              console.error('[sync] échec synchronisation auto des 96 critiques GTG', err);
              setSpareSyncError(
                `Les 96 pièces critiques GTG ont été chargées localement mais la synchro Cloud a échoué : ${(err as Error)?.message || 'erreur Firestore'}`
              );
            } finally {
              setSpareSyncProgress(null);
            }
          }
        }
      }
    };

    void loadCatalogues().catch((err) => {
      console.error('[sync] lecture des catalogues de pièces', err);
    });
    return () => {
      cancelled = true;
    };
  }, [authReady, uid]);

  // Subscribe to real-time Firestore plant state only when authenticated
  useEffect(() => {
    if (!authReady || !uid) return;
    remoteReady.current = false;
    const unsubscribe = subscribeToRemoteStore(
      uid,
      (remoteData) => {
        if (activeUidRef.current !== uid) return;
        skipNextRemotePush.current = true;
        remoteReady.current = true;
        const normalized = normalizeStoreData(remoteData);
        lastPushedSnapshotRef.current = JSON.stringify(normalized);
        setData(normalized);
      },
      setSyncStatus,
      () => {
        if (activeUidRef.current !== uid) return;
        // Initialiser un compte uniquement depuis son propre cache, jamais depuis
        // les données anonymes ou celles d'un compte précédemment connecté.
        const current = loadStoreData(uid);
        setData(current);
        remoteReady.current = true;
        lastPushedSnapshotRef.current = JSON.stringify(current);
        void pushRemoteStore(uid, current, setSyncStatus).catch((err) => {
          console.error('[sync] initialisation Firestore', err);
        });
      }
    );
    return unsubscribe;
  }, [authReady, uid]);

  // Save locally immediately; debounce cloud writes (>= 1.2s) and skip no-op writes for free-tier quota efficiency
  useEffect(() => {
    saveStoreData(data, uid ?? undefined);
    if (!authReady || !uid) return;
    if (skipNextRemotePush.current) {
      skipNextRemotePush.current = false;
      return;
    }
    if (!remoteReady.current) return;

    const serialized = JSON.stringify(data);
    if (serialized === lastPushedSnapshotRef.current) return;

    const timer = window.setTimeout(() => {
      lastPushedSnapshotRef.current = serialized;
      void pushRemoteStore(uid, data, setSyncStatus).catch((err) => {
        console.error('[sync] écriture Firestore', err);
      });
    }, 1200);

    return () => window.clearTimeout(timer);
  }, [data, authReady, uid]);

  useEffect(() => {
    const theme = dark ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', theme);
    try {
      localStorage.setItem('nocibe_theme', theme);
    } catch {
      // Ignore storage errors
    }
  }, [dark]);

  const handleGoogleSignIn = async () => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      console.error('[auth] erreur connexion Google', err);
      setAuthError(formatAuthError(err));
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      await signOutUser();
    } finally {
      setAuthBusy(false);
    }
  };

  const handleWeeklyReading = (
    readingDate: string,
    note: string,
    updatedEquipments: Equipment[]
  ) => {
    const totalGtg = updatedEquipments
      .filter((e) => e.category === 'GTG')
      .reduce((s, e) => s + e.currentHours, 0);
    const totalSdmo = updatedEquipments
      .filter((e) => e.category === 'SDMO')
      .reduce((s, e) => s + e.currentHours, 0);

    setData((prev) => {
      const entries = buildWeeklyReadingEntries(prev.equipments, updatedEquipments);
      const changedCount = entries.filter((item) => item.deltaHours !== 0).length;
      return {
        ...prev,
        profile: { ...prev.profile, lastReadingDate: readingDate },
        equipments: updatedEquipments,
        hourReadings: [
          {
            id: `reading_${Date.now()}`,
            readingDate,
            note,
            updatedCount: changedCount > 0 ? changedCount : entries.length,
            totalGtgHours: totalGtg,
            totalSdmoHours: totalSdmo,
            createdAtMillis: Date.now(),
            entries,
          },
          ...prev.hourReadings,
        ],
      };
    });
  };

  const handleBatchUpdateEquipments = (nextEquipments: Equipment[]) => {
    setData((prev) => ({ ...prev, equipments: nextEquipments }));
  };

  const handleSaveOverride = (ov: MaintenanceOverride) => {
    setData((prev) => saveOverride(prev, ov));
  };

  const handleDeleteOverride = (id: string) => {
    setData((prev) => removeOverride(prev, id));
  };

  const handleMarkReadingVerifiedToday = () => {
    const todayFr = formatDateFrench(new Date());
    setData((prev) => ({
      ...prev,
      profile: { ...prev.profile, lastReadingDate: todayFr },
    }));
  };

  const handleSaveEquipment = (eq: Equipment) => {
    const todayFr = formatDateFrench(new Date());
    setData((prev) => {
      const prevEq = prev.equipments.find((item) => item.id === eq.id);
      const hoursChanged =
        Boolean(prevEq) &&
        eq.hasHourCounter &&
        prevEq!.currentHours !== eq.currentHours;
      return {
        ...prev,
        profile: hoursChanged
          ? { ...prev.profile, lastReadingDate: todayFr }
          : prev.profile,
        equipments: prevEq
          ? prev.equipments.map((item) => (item.id === eq.id ? eq : item))
          : [...prev.equipments, eq],
      };
    });
  };

  const handleDeleteEquipment = (id: string) => {
    setData((prev) => ({
      ...prev,
      equipments: prev.equipments.filter((item) => item.id !== id),
    }));
  };

  const handleSaveOrder = (po: PurchaseOrder) => {
    setData((prev) => ({
      ...prev,
      purchaseOrders: [
        ...prev.purchaseOrders.filter((o) => o.id !== po.id),
        po,
      ],
    }));
  };

  const handleBatchSaveOrders = (orders: PurchaseOrder[]) => {
    setData((prev) => ({
      ...prev,
      purchaseOrders: orders,
    }));
  };

  const handleDeleteOrder = (id: string) => {
    setData((prev) => ({
      ...prev,
      purchaseOrders: prev.purchaseOrders.filter((o) => o.id !== id),
    }));
  };

  const handleSaveDefect = (def: DefectRecord) => {
    setData((prev) => ({
      ...prev,
      defects: [...prev.defects.filter((d) => d.id !== def.id), def],
    }));
  };

  const handleDeleteDefect = (id: string) => {
    setData((prev) => ({
      ...prev,
      defects: prev.defects.filter((d) => d.id !== id),
    }));
  };

  const handleUpdateProfile = (profile: PlantProfile) => {
    setData((prev) => ({ ...prev, profile }));
  };

  const syncSparePartsToCloud = (
    itemsToSync: SparePart[],
    metaToSync: SparePartsMeta
  ) => {
    if (!uid) return;
    setSpareSyncError(null);
    setSpareSyncProgress({ label: 'Magasin global', done: 0, total: 1 });
    void pushSparePartsChunked(uid, itemsToSync, metaToSync, (done, total) => {
      setSpareSyncProgress({ label: 'Magasin global', done, total });
    })
      .catch((err) => {
        console.error('[sync] échec envoi lots spareParts', err);
        setSpareSyncError(
          `Échec de synchronisation Cloud (Magasin global) : ${(err as Error)?.message || 'erreur Firestore'}`
        );
      })
      .finally(() => {
        setSpareSyncProgress(null);
      });
  };

  const syncAllSparePartsToCloud = async () => {
    if (!uid) {
      setSpareSyncError(
        'Connectez-vous avec Google pour synchroniser avec Firestore.'
      );
      return;
    }
    setSpareSyncError(null);
    try {
      setSpareSyncProgress({ label: 'Magasin global', done: 0, total: 1 });
      await pushSparePartsChunked(uid, spareParts, sparePartsMeta, (done, total) => {
        setSpareSyncProgress({ label: 'Magasin global', done, total });
      });
      setSpareSyncProgress({ label: 'Pièces GTG', done: 0, total: 1 });
      await pushEquipmentSparePartsChunked(uid, equipmentSpareParts, (done, total) => {
        setSpareSyncProgress({ label: 'Pièces GTG', done, total });
      });
    } catch (err) {
      console.error('[sync] échec synchronisation Cloud unifiée', err);
      setSpareSyncError(
        `Échec de synchronisation Cloud : ${(err as Error)?.message || 'erreur Firestore'}`
      );
    } finally {
      setSpareSyncProgress(null);
    }
  };

  const handleUpdateSpareParts = (
    nextItems: SparePart[],
    sparePartsMeta: SparePartsMeta
  ) => {
    setSpareParts(nextItems);
    setData((prev) => ({ ...prev, sparePartsMeta }));
    void saveSparePartsToIdb(nextItems, uid ?? undefined);
    syncSparePartsToCloud(nextItems, sparePartsMeta);
  };

  const handleUpdateSparePartsMeta = (sparePartsMeta: SparePartsMeta) => {
    setData((prev) => ({ ...prev, sparePartsMeta }));
  };

  const handleLoadGtgCriticalParts = async (options: { adjustExistingStocks: boolean }) => {
    const seeded = applyGtgCriticalPartsSeed(equipmentSpareParts, spareParts, options);
    setSpareParts(seeded.storeParts);
    setEquipmentSpareParts(seeded.equipmentParts);
    await Promise.all([
      saveSparePartsToIdb(seeded.storeParts, uid ?? undefined),
      saveEquipmentSparePartsToIdb(seeded.equipmentParts, uid ?? undefined),
    ]);
    markGtgCriticalSeedApplied(uid ?? undefined);

    let syncedToCloud = false;
    if (uid) {
      const nextMeta: SparePartsMeta = {
        ...sparePartsMeta,
        lastUpdatedAt: new Date().toISOString(),
        lastUpdatedMonth: getCurrentMonthKey(),
        lastImportFileName: sparePartsMeta.lastImportFileName || 'Goltens Req. 331040 (stocks GTG)',
      };
      setSpareSyncError(null);
      try {
        setSpareSyncProgress({ label: 'Magasin global (critiques GTG)', done: 0, total: 1 });
        await pushSparePartsChunked(uid, seeded.storeParts, nextMeta, (done, total) => {
          setSpareSyncProgress({ label: 'Magasin global (critiques GTG)', done, total });
        });
        setSpareSyncProgress({ label: 'Pièces critiques GTG (96)', done: 0, total: 1 });
        await pushEquipmentSparePartsChunked(uid, seeded.equipmentParts, (done, total) => {
          setSpareSyncProgress({ label: 'Pièces critiques GTG (96)', done, total });
        });
        setData((prev) => ({ ...prev, sparePartsMeta: nextMeta }));
        markGtgCriticalSeedSynced(uid);
        syncedToCloud = true;
      } catch (err) {
        console.error('[sync] échec envoi critiques GTG', err);
        setSpareSyncError(
          `Chargé en local, mais échec de synchronisation Cloud : ${(err as Error)?.message || 'erreur Firestore'}`
        );
      } finally {
        setSpareSyncProgress(null);
      }
    }

    return {
      addedParts: seeded.addedParts,
      adjustedStocks: seeded.adjustedStocks,
      createdStoreItems: seeded.createdStoreItems,
      syncedToCloud,
    };
  };

  const handleUpdateEquipmentSpareParts = useCallback(
    (nextItems: EquipmentSparePart[]) => {
      setEquipmentSpareParts(nextItems);
      void saveEquipmentSparePartsToIdb(nextItems, uid ?? undefined);
      if (uid) {
        void pushEquipmentSparePartsChunked(uid, nextItems).catch((err) => {
          console.error('[sync] échec envoi equipmentSpareParts', err);
        });
      }
    },
    [uid]
  );

  const sparePartsMeta = data.sparePartsMeta ?? DEFAULT_SPARE_PARTS_META;
  const sparePartsUpdateDue = isMonthlyUpdateDue(sparePartsMeta);

  useEffect(() => {
    if (
      !sparePartsUpdateDue ||
      !sparePartsMeta.browserNotificationsEnabled ||
      typeof Notification === 'undefined' ||
      Notification.permission !== 'granted'
    ) {
      return;
    }
    const monthKey = getCurrentMonthKey();
    const storageNotifKey = 'nocibe_spare_parts_notif_month';
    try {
      if (localStorage.getItem(storageNotifKey) === monthKey) return;
      new Notification('NOCIBE Planning — Pièces de rechange', {
        body: `Rappel début de mois (${monthKey}) : pensez à mettre à jour le catalogue JSON des pièces de rechange.`,
      });
      localStorage.setItem(storageNotifKey, monthKey);
    } catch {
      // Ignore notification/storage errors
    }
  }, [sparePartsUpdateDue, sparePartsMeta.browserNotificationsEnabled]);

  const syncStatusTitle =
    syncStatus === 'synced'
      ? 'Données synchronisées avec Firestore (offre gratuite).'
      : syncStatus === 'connecting'
      ? 'Connexion en cours au serveur Firestore.'
      : syncStatus === 'pending'
      ? 'Modifications enregistrées en local, en attente de confirmation Firestore.'
      : syncStatus === 'error'
      ? 'Serveur cloud inaccessible : vos modifications restent sauvegardées localement sur cet appareil.'
      : 'Mode local : connectez-vous avec Google pour activer la synchronisation Firestore gratuite.';

  const syncStatusLabel =
    syncStatus === 'synced'
      ? '☁️ Synchronisé (Firestore)'
      : syncStatus === 'connecting'
      ? '⏳ Connexion Firestore...'
      : syncStatus === 'pending'
      ? '↥ Envoi en cours...'
      : syncStatus === 'error'
      ? '💾 Hors ligne (local)'
      : '💾 Mode local';

  return (
    <div className="app-shell">
      <header className="mobile-topbar">
        <div className="mobile-topbar-brand">
          <div className="mobile-topbar-title">NOCIBE PLANNING</div>
          <div
            className="mobile-topbar-status"
            title={authUser?.email ? `${authUser.email} — ${syncStatusTitle}` : syncStatusTitle}
          >
            {syncStatusLabel}
            {authUser?.email ? ` · ${authUser.email}` : ''}
          </div>
        </div>
        <div className="mobile-topbar-actions">
          {authUser ? (
            <button
              type="button"
              className="btn btn-sm mobile-icon-btn"
              onClick={() => void handleSignOut()}
              disabled={authBusy}
              title={`Déconnexion (${authUser.email ?? 'Google'})`}
              aria-label="Déconnexion Google"
            >
              <LogOut size={15} />
              <span>Quitter</span>
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-primary btn-sm mobile-auth-btn"
              onClick={() => void handleGoogleSignIn()}
              disabled={authBusy || !authReady}
              title="Se connecter avec Google pour synchroniser Firestore"
              aria-label="Connexion Firestore avec Google"
            >
              <LogIn size={14} />
              <span>{authBusy ? 'Connexion...' : 'Sync Google'}</span>
            </button>
          )}
          <button
            type="button"
            className="btn btn-sm mobile-icon-btn"
            onClick={() => setDark((d) => !d)}
            title={dark ? 'Mode clair' : 'Mode sombre'}
            aria-label={dark ? 'Activer le mode clair' : 'Activer le mode sombre'}
          >
            {dark ? <Sun size={15} /> : <Moon size={15} />}
          </button>
        </div>
      </header>
      {authError && (
        <div className="mobile-auth-error" role="alert">
          {authError}
        </div>
      )}

      <aside className="sidebar">
        <div className="brand">
          <h1>NOCIBE PLANNING</h1>
          <span>Centrale Électrique • Web</span>
        </div>

        <button
          className={`nav-btn ${tab === 'dashboard' ? 'active' : ''}`}
          onClick={() => setTab('dashboard')}
          title="Tableau de bord"
        >
          <LayoutDashboard size={18} />
          <span className="nav-label-desktop">Tableau de bord</span>
          <span className="nav-label-mobile">Accueil</span>
        </button>
        <button
          className={`nav-btn ${tab === 'planning' ? 'active' : ''}`}
          onClick={() => setTab('planning')}
          title="Planning Gantt"
        >
          <Calendar size={18} />
          <span className="nav-label-desktop">Planning Gantt</span>
          <span className="nav-label-mobile">Gantt</span>
        </button>
        <button
          className={`nav-btn ${tab === 'equipment' ? 'active' : ''}`}
          onClick={() => setTab('equipment')}
          title="Équipements & DA"
        >
          <Wrench size={18} />
          <span className="nav-label-desktop">Équipements &amp; DA</span>
          <span className="nav-label-mobile">Équip.</span>
        </button>
        <button
          className={`nav-btn ${tab === 'spareParts' ? 'active' : ''}`}
          onClick={() => setTab('spareParts')}
          style={{ justifyContent: 'space-between' }}
          title="Pièces de rechange"
        >
          <span className="nav-btn-inner">
            <Package size={18} />
            <span className="nav-label-desktop">Pièces de rechange</span>
            <span className="nav-label-mobile">Pièces</span>
          </span>
          {sparePartsUpdateDue && (
            <span
              className="nav-badge-maj"
              style={{
                background: '#f59e0b',
                color: '#0f172a',
                fontSize: 10,
                fontWeight: 800,
                padding: '2px 6px',
                borderRadius: 999,
              }}
            >
              MAJ
            </span>
          )}
        </button>
        <button
          className={`nav-btn ${tab === 'history' ? 'active' : ''}`}
          onClick={() => setTab('history')}
          title="Historique"
        >
          <CalendarClock size={18} />
          <span className="nav-label-desktop">Historique</span>
          <span className="nav-label-mobile">Hist.</span>
        </button>
        <button
          className={`nav-btn ${tab === 'pdf' ? 'active' : ''}`}
          onClick={() => setTab('pdf')}
          title="Rapport PDF"
        >
          <FileText size={18} />
          <span className="nav-label-desktop">Rapport PDF</span>
          <span className="nav-label-mobile">PDF</span>
        </button>

        <div className="sidebar-footer">
          {authUser ? (
            <div style={{ marginBottom: 8 }}>
              <div
                style={{
                  fontSize: 11,
                  opacity: 0.85,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                  marginBottom: 4,
                }}
                title={authUser.email ?? undefined}
              >
                {authUser.email}
              </div>
              <button
                className="btn btn-ghost"
                style={{ justifyContent: 'center', padding: '6px 10px', width: '100%' }}
                onClick={() => void handleSignOut()}
                disabled={authBusy}
              >
                <LogOut size={14} />
                Déconnexion
              </button>
            </div>
          ) : (
            <button
              className="btn btn-primary"
              style={{
                justifyContent: 'center',
                padding: '7px 10px',
                width: '100%',
                marginBottom: 8,
              }}
              onClick={() => void handleGoogleSignIn()}
              disabled={authBusy || !authReady}
            >
              <LogIn size={14} />
              {authBusy ? 'Connexion...' : 'Sync Firestore (Google)'}
            </button>
          )}
          {authError && (
            <div
              role="alert"
              style={{
                fontSize: 11,
                lineHeight: 1.4,
                color: '#fca5a5',
                background: 'rgba(239, 68, 68, 0.14)',
                border: '1px solid rgba(239, 68, 68, 0.45)',
                borderRadius: 8,
                padding: '6px 8px',
                marginBottom: 6,
                overflowWrap: 'anywhere',
              }}
            >
              {authError}
            </div>
          )}
          <button
            className="btn btn-ghost"
            style={{ justifyContent: 'center', padding: '7px 10px' }}
            onClick={() => setDark((d) => !d)}
          >
            {dark ? <Sun size={15} /> : <Moon size={15} />}
            {dark ? 'Mode clair' : 'Mode sombre'}
          </button>
          <div>Relevé : {data.profile.lastReadingDate}</div>
          <div
            style={{ marginTop: 4, fontSize: 11, opacity: 0.9, cursor: 'help' }}
            title={syncStatusTitle}
          >
            {syncStatusLabel}
          </div>
        </div>
      </aside>

      <main className="main-content">
        {sparePartsUpdateDue && tab !== 'spareParts' && (
          <div
            className="card"
            style={{
              marginBottom: 14,
              borderColor: '#f59e0b',
              background: 'rgba(245, 158, 11, 0.12)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              flexWrap: 'wrap',
            }}
          >
            <div>
              <strong>🔔 Rappel mensuel ({getCurrentMonthKey()}) — Pièces de rechange</strong>
              <div style={{ fontSize: 12.5, opacity: 0.85 }}>
                La mise à jour JSON des pièces de rechange n&apos;a pas encore été effectuée ce mois-ci.
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button className="btn btn-primary" onClick={() => setTab('spareParts')}>
                Mettre à jour (Importer JSON)
              </button>
              <button
                className="btn btn-ghost"
                onClick={() =>
                  handleUpdateSparePartsMeta({
                    ...sparePartsMeta,
                    lastUpdatedAt: new Date().toISOString(),
                    lastUpdatedMonth: getCurrentMonthKey(),
                  })
                }
              >
                Marquer vérifié ce mois
              </button>
            </div>
          </div>
        )}
        {tab === 'dashboard' && (
          <DashboardPage
            data={data}
            onSubmitWeeklyReading={handleWeeklyReading}
            onMarkReadingVerified={handleMarkReadingVerifiedToday}
          />
        )}
        {tab === 'planning' && (
          <PlanningPage
            data={data}
            onSaveOverride={handleSaveOverride}
            onDeleteOverride={handleDeleteOverride}
          />
        )}
        {tab === 'equipment' && (
          <EquipmentOrdersPage
            data={data}
            onSaveEquipment={handleSaveEquipment}
            onDeleteEquipment={handleDeleteEquipment}
            onSaveOrder={handleSaveOrder}
            onBatchSaveOrders={handleBatchSaveOrders}
            onDeleteOrder={handleDeleteOrder}
            onSaveDefect={handleSaveDefect}
            onDeleteDefect={handleDeleteDefect}
            onSaveTurboUnits={(turboUnits, syncAction) =>
              setData((prev) => applyTurboSyncToStore(prev, turboUnits, syncAction).data)
            }
            onSaveOverride={handleSaveOverride}
          />
        )}
        {tab === 'spareParts' && (
          <SparePartsPage
            spareParts={spareParts}
            equipmentSpareParts={equipmentSpareParts}
            equipments={data.equipments}
            meta={sparePartsMeta}
            syncProgress={spareSyncProgress}
            syncError={spareSyncError}
            onSyncToCloud={() => void syncAllSparePartsToCloud()}
            onLoadGtgCriticalParts={handleLoadGtgCriticalParts}
            onUpdateSpareParts={handleUpdateSpareParts}
            onUpdateEquipmentSpareParts={handleUpdateEquipmentSpareParts}
            onUpdateMeta={handleUpdateSparePartsMeta}
          />
        )}
        {tab === 'history' && (
          <HistoryPage
            data={data}
            onSubmitWeeklyReading={handleWeeklyReading}
            onBatchUpdateEquipments={handleBatchUpdateEquipments}
          />
        )}
        {tab === 'pdf' && (
          <PdfReportPage
            data={data}
            userId={uid ?? undefined}
            onUpdateProfile={handleUpdateProfile}
            onImportData={(imported) => setData(imported)}
            onResetData={() => setData(resetStoreData(uid ?? undefined))}
          />
        )}
      </main>
    </div>
  );
}

export default App;
