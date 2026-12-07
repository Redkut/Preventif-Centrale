import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Calendar,
  CalendarClock,
  FileText,
  LayoutDashboard,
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
  loadEquipmentSparePartsChunked,
  loadSparePartsChunked,
  pushEquipmentSparePartsChunked,
  pushRemoteStore,
  pushSparePartsChunked,
  subscribeToRemoteStore,
  SyncStatus,
} from './data/firebaseSync';
import {
  loadEquipmentSparePartsFromIdb,
  loadSparePartsFromIdb,
  saveEquipmentSparePartsToIdb,
  saveSparePartsToIdb,
} from './data/sparePartsStorage';
import { removeOverride, saveOverride } from './domain/completion';
import {
  DEFAULT_SPARE_PARTS_META,
  getCurrentMonthKey,
  isMonthlyUpdateDue,
} from './domain/spareParts';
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
  const [equipmentSpareParts, setEquipmentSpareParts] = useState<EquipmentSparePart[]>(() => {
    try {
      const raw = localStorage.getItem('nocibe_eq_parts_cache');
      return raw ? (JSON.parse(raw) as EquipmentSparePart[]) : [];
    } catch {
      return [];
    }
  });
  const [spareSyncProgress, setSpareSyncProgress] = useState<{
    label: string;
    done: number;
    total: number;
  } | null>(null);
  const [spareSyncError, setSpareSyncError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('dashboard');
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('disabled');
  const skipNextRemotePush = useRef(false);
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

  useEffect(() => {
    let cancelled = false;
    void loadSparePartsFromIdb().then((localItems) => {
      if (!cancelled && localItems.length > 0) {
        setSpareParts(localItems);
      }
    });
    void loadSparePartsChunked().then((remote) => {
      if (!cancelled && remote && remote.items.length > 0) {
        setSpareParts(remote.items);
        void saveSparePartsToIdb(remote.items);
      }
    });
    void loadEquipmentSparePartsFromIdb().then((localEq) => {
      if (!cancelled && localEq.length > 0) {
        setEquipmentSpareParts(localEq);
      }
    });
    void loadEquipmentSparePartsChunked().then((remoteEq) => {
      if (!cancelled && remoteEq && remoteEq.length > 0) {
        setEquipmentSpareParts(remoteEq);
        void saveEquipmentSparePartsToIdb(remoteEq);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const unsubscribe = subscribeToRemoteStore(
      (remoteData) => {
        skipNextRemotePush.current = true;
        remoteReady.current = true;
        setData(normalizeStoreData(remoteData));
      },
      setSyncStatus,
      () => {
        // Aucun document cloud : on initialise avec les données locales.
        remoteReady.current = true;
        void pushRemoteStore(dataRef.current, setSyncStatus);
      }
    );
    return unsubscribe;
  }, []);

  const dataRef = useRef(data);
  dataRef.current = data;

  useEffect(() => {
    saveStoreData(data);
    if (skipNextRemotePush.current) {
      skipNextRemotePush.current = false;
      return;
    }
    if (!remoteReady.current) return;
    void pushRemoteStore(data, setSyncStatus);
  }, [data]);

  useEffect(() => {
    const theme = dark ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', theme);
    try {
      localStorage.setItem('nocibe_theme', theme);
    } catch {
      // Ignore storage errors
    }
  }, [dark]);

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

    setData((prev) => ({
      ...prev,
      profile: { ...prev.profile, lastReadingDate: readingDate },
      equipments: updatedEquipments,
      hourReadings: [
        {
          id: `reading_${Date.now()}`,
          readingDate,
          note,
          updatedCount: updatedEquipments.length,
          totalGtgHours: totalGtg,
          totalSdmoHours: totalSdmo,
          createdAtMillis: Date.now(),
        },
        ...prev.hourReadings,
      ],
    }));
  };

  const handleSaveOverride = (ov: MaintenanceOverride) => {
    setData((prev) => saveOverride(prev, ov));
  };

  const handleDeleteOverride = (id: string) => {
    setData((prev) => removeOverride(prev, id));
  };

  const handleSaveEquipment = (eq: Equipment) => {
    setData((prev) => {
      const exists = prev.equipments.some((item) => item.id === eq.id);
      return {
        ...prev,
        equipments: exists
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
    setSpareSyncError(null);
    setSpareSyncProgress({ label: 'Magasin global', done: 0, total: 1 });
    void pushSparePartsChunked(itemsToSync, metaToSync, (done, total) => {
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
    setSpareSyncError(null);
    try {
      if (spareParts.length > 0) {
        setSpareSyncProgress({ label: 'Magasin global', done: 0, total: 1 });
        await pushSparePartsChunked(spareParts, sparePartsMeta, (done, total) => {
          setSpareSyncProgress({ label: 'Magasin global', done, total });
        });
      }
      if (equipmentSpareParts.length > 0) {
        setSpareSyncProgress({ label: 'Pièces GTG', done: 0, total: 1 });
        await pushEquipmentSparePartsChunked(equipmentSpareParts, (done, total) => {
          setSpareSyncProgress({ label: 'Pièces GTG', done, total });
        });
      }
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
    void saveSparePartsToIdb(nextItems);
    syncSparePartsToCloud(nextItems, sparePartsMeta);
  };

  const handleUpdateSparePartsMeta = (sparePartsMeta: SparePartsMeta) => {
    setData((prev) => ({ ...prev, sparePartsMeta }));
  };

  const handleUpdateEquipmentSpareParts = useCallback((nextItems: EquipmentSparePart[]) => {
    setEquipmentSpareParts(nextItems);
    try {
      localStorage.setItem('nocibe_eq_parts_cache', JSON.stringify(nextItems));
    } catch {
      // Ignorer si quota localStorage dépassé
    }
    void saveEquipmentSparePartsToIdb(nextItems);
    void pushEquipmentSparePartsChunked(nextItems);
  }, []);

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

  return (
    <div className="app-shell">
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
            title={
              syncStatus === 'synced'
                ? 'Données synchronisées avec le cloud Firestore.'
                : syncStatus === 'connecting'
                ? 'Connexion en cours au serveur de synchronisation.'
                : syncStatus === 'pending'
                ? 'Modifications enregistrées en local, en attente de confirmation cloud.'
                : syncStatus === 'error'
                ? 'Serveur cloud inaccessible : vos modifications restent sauvegardées localement sur cet appareil.'
                : 'Mode local uniquement : les données sont enregistrées dans ce navigateur.'
            }
          >
            {syncStatus === 'synced'
              ? '☁️ Synchronisé'
              : syncStatus === 'connecting'
              ? '⏳ Connexion au serveur...'
              : syncStatus === 'pending'
              ? '↥ Envoi en cours...'
              : syncStatus === 'error'
              ? '💾 Hors ligne (local)'
              : '💾 Mode local'}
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
            onDeleteOrder={handleDeleteOrder}
            onSaveDefect={handleSaveDefect}
            onDeleteDefect={handleDeleteDefect}
            onSaveTurboUnits={(turboUnits) => setData((prev) => ({ ...prev, turboUnits }))}
          />
        )}
        {tab === 'spareParts' && (
          <SparePartsPage
            spareParts={spareParts}
            equipmentSpareParts={equipmentSpareParts}
            meta={sparePartsMeta}
            syncProgress={spareSyncProgress}
            syncError={spareSyncError}
            onSyncToCloud={() => void syncAllSparePartsToCloud()}
            onUpdateSpareParts={handleUpdateSpareParts}
            onUpdateEquipmentSpareParts={handleUpdateEquipmentSpareParts}
            onUpdateMeta={handleUpdateSparePartsMeta}
          />
        )}
        {tab === 'history' && (
          <HistoryPage
            data={data}
            onSubmitWeeklyReading={handleWeeklyReading}
          />
        )}
        {tab === 'pdf' && (
          <PdfReportPage
            data={data}
            onUpdateProfile={handleUpdateProfile}
            onImportData={(imported) => setData(imported)}
            onResetData={() => setData(resetStoreData())}
          />
        )}
      </main>
    </div>
  );
}

export default App;
