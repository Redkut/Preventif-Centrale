import React, { useDeferredValue, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownUp,
  Bell,
  BellOff,
  CheckCircle2,
  CloudUpload,
  Download,
  FileJson,
  Package,
  RotateCcw,
  Search,
  Upload,
} from 'lucide-react';
import {
  computeImportPreview,
  DEFAULT_SPARE_PARTS_META,
  EMPTY_SPARE_PART_FILTERS,
  estimateSparePartsByteSize,
  filterSpareParts,
  getCurrentMonthKey,
  isMonthlyUpdateDue,
  mergeSpareParts,
  parseSparePartsJson,
  replaceSpareParts,
  serializeSparePartsJson,
  SparePartColumnFilters,
} from '../domain/spareParts';
import { EquipmentSparePartsView } from '../components/EquipmentSparePartsView';
import { Equipment, EquipmentSparePart, SparePart, SparePartsMeta } from '../types/nocibe';

interface Props {
  spareParts: SparePart[];
  equipmentSpareParts?: EquipmentSparePart[];
  equipments?: Equipment[];
  meta?: SparePartsMeta;
  syncProgress?: { label?: string; done: number; total: number } | null;
  syncError?: string | null;
  onSyncToCloud?: () => void;
  onUpdateSpareParts: (items: SparePart[], nextMeta: SparePartsMeta) => void;
  onUpdateEquipmentSpareParts?: (items: EquipmentSparePart[]) => void;
  onUpdateMeta: (nextMeta: SparePartsMeta) => void;
}

type SortKey = keyof SparePart;

const PAGE_SIZE = 100;

export function SparePartsPage({
  spareParts,
  equipmentSpareParts = [],
  equipments = [],
  meta = DEFAULT_SPARE_PARTS_META,
  syncProgress = null,
  syncError = null,
  onSyncToCloud,
  onUpdateSpareParts,
  onUpdateEquipmentSpareParts,
  onUpdateMeta,
}: Props) {
  const [subTab, setSubTab] = useState<'global' | 'equipment'>('global');
  const [globalQuery, setGlobalQuery] = useState('');
  const [filters, setFilters] = useState<SparePartColumnFilters>(EMPTY_SPARE_PART_FILTERS);
  const deferredGlobalQuery = useDeferredValue(globalQuery);
  const deferredFilters = useDeferredValue(filters);
  const [sortKey, setSortKey] = useState<SortKey>('code_article');
  const [sortAsc, setSortAsc] = useState(true);
  const [page, setPage] = useState(1);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [pendingImport, setPendingImport] = useState<{
    fileName: string;
    items: SparePart[];
    errors: string[];
    duplicateCodes: string[];
  } | null>(null);
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge');
  const [importError, setImportError] = useState<string | null>(null);

  const updateDue = useMemo(() => isMonthlyUpdateDue(meta), [meta]);

  const distinctOptions = useMemo(() => {
    const familles = Array.from(new Set(spareParts.map((s) => s.famille).filter(Boolean))).sort();
    const emplacements = Array.from(
      new Set(spareParts.map((s) => s.emplacement).filter(Boolean))
    ).sort();
    const unites = Array.from(
      new Set(spareParts.map((s) => s.unite_stockage).filter(Boolean))
    ).sort();
    return { familles, emplacements, unites };
  }, [spareParts]);

  const filteredItems = useMemo(
    () => filterSpareParts(spareParts, deferredGlobalQuery, deferredFilters),
    [spareParts, deferredGlobalQuery, deferredFilters]
  );

  const sortedItems = useMemo(() => {
    const copy = [...filteredItems];
    copy.sort((a, b) => {
      const av = a[sortKey];
      const bv = b[sortKey];
      const cmp =
        typeof av === 'number' && typeof bv === 'number'
          ? av - bv
          : String(av).localeCompare(String(bv), 'fr', { numeric: true });
      return sortAsc ? cmp : -cmp;
    });
    return copy;
  }, [filteredItems, sortKey, sortAsc]);

  const totalPages = Math.max(1, Math.ceil(sortedItems.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pagedItems = useMemo(() => {
    const start = (currentPage - 1) * PAGE_SIZE;
    return sortedItems.slice(start, start + PAGE_SIZE);
  }, [sortedItems, currentPage]);

  const kpis = useMemo(() => {
    const total = spareParts.length;
    const ruptures = spareParts.filter((s) => s.qte_dispo <= 0).length;
    const enDa = spareParts.filter((s) => s.en_da > 0).length;
    const enCommande = spareParts.filter((s) => s.en_commande > 0).length;
    return { total, ruptures, enDa, enCommande };
  }, [spareParts]);

  const hasActiveFilters =
    globalQuery.trim().length > 0 ||
    Object.values(filters).some((v) => v.trim().length > 0);

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortAsc((prev) => !prev);
    } else {
      setSortKey(key);
      setSortAsc(true);
    }
  };

  const updateFilter = (key: keyof SparePartColumnFilters, value: string) => {
    setFilters((prev) => ({ ...prev, [key]: value }));
    setPage(1);
  };

  const resetAllFilters = () => {
    setGlobalQuery('');
    setFilters(EMPTY_SPARE_PART_FILTERS);
    setPage(1);
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setImportError(null);
    try {
      const text = await file.text();
      const parsed = parseSparePartsJson(text);
      if (parsed.items.length === 0 && parsed.errors.length > 0) {
        setImportError(parsed.errors[0]);
        return;
      }
      setPendingImport({
        fileName: file.name,
        items: parsed.items,
        errors: parsed.errors,
        duplicateCodes: parsed.duplicateCodes,
      });
      setImportMode('merge');
    } catch (err) {
      setImportError(`Impossible de lire le fichier : ${(err as Error).message}`);
    }
  };

  const confirmImport = () => {
    if (!pendingImport) return;
    const nextItems =
      importMode === 'replace'
        ? replaceSpareParts(pendingImport.items)
        : mergeSpareParts(spareParts, pendingImport.items);

    const now = new Date();
    onUpdateSpareParts(nextItems, {
      ...meta,
      lastUpdatedAt: now.toISOString(),
      lastUpdatedMonth: getCurrentMonthKey(now),
      lastImportFileName: pendingImport.fileName,
    });
    setPendingImport(null);
    setPage(1);
  };

  const handleExportJson = (onlyFiltered: boolean) => {
    const target = onlyFiltered ? sortedItems : spareParts;
    const json = serializeSparePartsJson(target);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const suffix = onlyFiltered ? '_filtre' : '';
    a.download = `pieces_rechange${suffix}_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadImportTemplate = () => {
    const template: SparePart[] = [
      {
        code_article: '00001',
        description: 'Filtre à huile (exemple)',
        famille: 'FILTRATION',
        emplacement: 'MAG-A1',
        unite_stockage: 'PCS',
        qte_dispo: 10,
        qte_reservee: 2,
        qte_totale: 12,
        en_da: 0,
        en_commande: 5,
      },
      {
        code_article: '00002',
        description: 'Joint de culasse (exemple)',
        famille: 'MOTEUR',
        emplacement: 'MAG-B3',
        unite_stockage: 'PCS',
        qte_dispo: 4,
        qte_reservee: 0,
        qte_totale: 4,
        en_da: 2,
        en_commande: 0,
      },
    ];
    const json = serializeSparePartsJson(template);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'modele_import_magasin.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleToggleBrowserNotifications = async () => {
    if (!meta.browserNotificationsEnabled) {
      if (typeof Notification === 'undefined') {
        setImportError('Les notifications navigateur ne sont pas supportées sur cet appareil.');
        return;
      }
      const permission =
        Notification.permission === 'granted'
          ? 'granted'
          : await Notification.requestPermission();
      if (permission !== 'granted') {
        setImportError('Permission de notification refusée par le navigateur.');
        return;
      }
      onUpdateMeta({ ...meta, browserNotificationsEnabled: true });
    } else {
      onUpdateMeta({ ...meta, browserNotificationsEnabled: false });
    }
  };

  const handleMarkVerifiedThisMonth = () => {
    const now = new Date();
    onUpdateMeta({
      ...meta,
      lastUpdatedAt: now.toISOString(),
      lastUpdatedMonth: getCurrentMonthKey(now),
    });
  };

  const importPreview = useMemo(() => {
    if (!pendingImport) return null;
    return computeImportPreview(spareParts, pendingImport.items);
  }, [pendingImport, spareParts]);

  const catalogSizeLabel = useMemo(() => {
    const bytes = estimateSparePartsByteSize(spareParts);
    if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} Mo`;
    return `${Math.round(bytes / 1024)} Ko`;
  }, [spareParts]);

  const lastUpdateFormatted = meta.lastUpdatedAt
    ? new Date(meta.lastUpdatedAt).toLocaleString('fr-FR', {
        dateStyle: 'short',
        timeStyle: 'short',
      })
    : 'Jamais';

  return (
    <div className="stack-16">
      {/* Sous-onglets Magasin global / Par Équipement */}
      <div
        style={{
          display: 'flex',
          gap: 8,
          borderBottom: '2px solid rgba(148,163,184,0.25)',
          paddingBottom: 0,
        }}
      >
        <button
          type="button"
          onClick={() => setSubTab('global')}
          style={{
            padding: '10px 16px',
            border: 'none',
            background: 'transparent',
            fontWeight: 600,
            fontSize: 14,
            cursor: 'pointer',
            borderBottom: subTab === 'global' ? '3px solid #0d9488' : '3px solid transparent',
            color: subTab === 'global' ? '#0d9488' : 'inherit',
            opacity: subTab === 'global' ? 1 : 0.7,
            marginBottom: -2,
          }}
        >
          Magasin global ({spareParts.length})
        </button>
        <button
          type="button"
          onClick={() => setSubTab('equipment')}
          style={{
            padding: '10px 16px',
            border: 'none',
            background: 'transparent',
            fontWeight: 600,
            fontSize: 14,
            cursor: 'pointer',
            borderBottom: subTab === 'equipment' ? '3px solid #0d9488' : '3px solid transparent',
            color: subTab === 'equipment' ? '#0d9488' : 'inherit',
            opacity: subTab === 'equipment' ? 1 : 0.7,
            marginBottom: -2,
          }}
        >
          Par Équipement ({equipmentSpareParts.length})
        </button>
      </div>

      {syncError && (
        <div
          className="card"
          style={{
            borderColor: '#ef4444',
            background: 'rgba(239, 68, 68, 0.08)',
            color: '#dc2626',
            fontSize: 13,
            marginBottom: 0,
          }}
        >
          ⚠️ {syncError}
        </div>
      )}

      {syncProgress && (
        <div
          className="card"
          style={{
            borderColor: '#2563eb',
            background: 'rgba(37, 99, 235, 0.1)',
            fontSize: 13,
            marginBottom: 0,
          }}
        >
          ☁️ Synchronisation Cloud{syncProgress.label ? ` (${syncProgress.label})` : ''} par lots en cours :{' '}
          {syncProgress.done} / {syncProgress.total} lot(s)...
        </div>
      )}

      {subTab === 'equipment' ? (
        <EquipmentSparePartsView
          equipmentSpareParts={equipmentSpareParts}
          storeParts={spareParts}
          equipments={equipments}
          onUpdateEquipmentSpareParts={onUpdateEquipmentSpareParts ?? (() => {})}
        />
      ) : (
        <>
      {/* En-tête */}
      <div
        className="row-between-wrap"
      >
        <div>
          <h2 className="title-row-8">
            <Package size={22} /> Pièces de rechange
          </h2>
          <div className="subtitle-dim-mt4">
            Dernière mise à jour : <strong>{lastUpdateFormatted}</strong>
            {meta.lastImportFileName ? ` • Fichier : ${meta.lastImportFileName}` : ''}
            {spareParts.length > 0 ? ` • Taille : ${catalogSizeLabel}` : ''}
          </div>
        </div>

        <div className="row-center-wrap-8">
          <button
            className="btn btn-ghost"
            onClick={handleToggleBrowserNotifications}
            title="Activer/désactiver le rappel mensuel via notification navigateur"
          >
            {meta.browserNotificationsEnabled ? <Bell size={16} /> : <BellOff size={16} />}
            {meta.browserNotificationsEnabled ? 'Notifs : ON' : 'Notifs : OFF'}
          </button>

          <button
            className="btn btn-ghost"
            onClick={() => handleExportJson(false)}
            disabled={spareParts.length === 0}
          >
            <Download size={16} /> Exporter JSON
          </button>

          {hasActiveFilters && sortedItems.length > 0 && (
            <button className="btn btn-ghost" onClick={() => handleExportJson(true)}>
              <Download size={16} /> Exporter filtré ({sortedItems.length})
            </button>
          )}

          {(spareParts.length > 0 || equipmentSpareParts.length > 0) && onSyncToCloud && (
            <button
              className="btn btn-ghost"
              onClick={onSyncToCloud}
              disabled={Boolean(syncProgress)}
              title="Pousser le Magasin global et les Pièces GTG vers le Cloud pour les autres navigateurs"
            >
              <CloudUpload size={16} /> Synchro Cloud
            </button>
          )}

          <button
            className="btn btn-ghost"
            onClick={handleDownloadImportTemplate}
            title="Télécharger un fichier JSON modèle prêt à remplir"
          >
            <FileJson size={16} /> Modèle import
          </button>

          <button
            className="btn btn-primary"
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload size={16} /> Importer JSON
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            className="hidden-input"
            onChange={handleFileSelected}
          />
        </div>
      </div>

      {importError && (
        <div
          className="card"
          style={{
            borderColor: '#ef4444',
            background: 'rgba(239, 68, 68, 0.08)',
            color: '#dc2626',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <span>⚠️ {importError}</span>
          <button className="btn btn-ghost" onClick={() => setImportError(null)}>
            Fermer
          </button>
        </div>
      )}

      {updateDue && (
        <div
          className="card"
          style={{
            borderColor: '#f59e0b',
            background: 'rgba(245, 158, 11, 0.12)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            flexWrap: 'wrap',
          }}
        >
          <div className="row-center-10">
            <AlertTriangle size={20} color="#d97706" />
            <div>
              <strong>Mise à jour mensuelle requise ({getCurrentMonthKey()})</strong>
              <div className="text-dim-85">
                Importez le fichier JSON du mois ou confirmez que le stock est à jour.
              </div>
            </div>
          </div>
          <div className="row-gap-8">
            <button className="btn btn-primary" onClick={() => fileInputRef.current?.click()}>
              <Upload size={15} /> Importer JSON
            </button>
            <button className="btn btn-ghost" onClick={handleMarkVerifiedThisMonth}>
              <CheckCircle2 size={15} /> Marquer vérifié ce mois
            </button>
          </div>
        </div>
      )}

      {/* Cartes KPI */}
      <div className="kpi-grid mb-14">
        <div className="kpi-card">
          <div className="kpi-label">Total références</div>
          <div className="kpi-value">{kpis.total.toLocaleString('fr-FR')}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Ruptures (Qté dispo = 0)</div>
          <div className="kpi-value text-red">
            {kpis.ruptures.toLocaleString('fr-FR')}
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Articles en DA</div>
          <div className="kpi-value text-accent">
            {kpis.enDa.toLocaleString('fr-FR')}
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">En commande</div>
          <div className="kpi-value" style={{ color: '#60a5fa' }}>
            {kpis.enCommande.toLocaleString('fr-FR')}
          </div>
        </div>
      </div>

      {/* Barre de recherche globale */}
      <div
        className="card row-between-wrap"
      >
        <div
          style={{
            flex: 1,
            minWidth: 240,
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '6px 10px',
            borderRadius: 8,
            border: '1px solid var(--border-color, #cbd5e1)',
          }}
        >
          <Search size={16} style={{ opacity: 0.6 }} />
          <input
            type="text"
            value={globalQuery}
            onChange={(e) => {
              setGlobalQuery(e.target.value);
              setPage(1);
            }}
            placeholder="Recherche globale (code article, description, famille, emplacement...)"
            style={{
              border: 'none',
              background: 'transparent',
              outline: 'none',
              width: '100%',
              color: 'inherit',
              fontSize: 13.5,
            }}
          />
        </div>

        <div className="row-center-10">
          <span style={{ fontSize: 12.5, opacity: 0.75, fontWeight: 600 }}>
            {sortedItems.length} / {spareParts.length} articles
          </span>
          {hasActiveFilters && (
            <button className="btn btn-ghost" onClick={resetAllFilters}>
              <RotateCcw size={14} /> Réinitialiser filtres
            </button>
          )}
        </div>
      </div>

      {/* Tableau avec filtres intelligents par colonne */}
      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
            <thead>
              <tr>
                {(
                  [
                    ['code_article', 'Code article', false],
                    ['description', 'Description', false],
                    ['famille', 'Famille', false],
                    ['emplacement', 'Emplacement', false],
                    ['unite_stockage', 'Unité', false],
                    ['qte_dispo', 'Qté dispo', true],
                    ['qte_reservee', 'Qté réservée', true],
                    ['qte_totale', 'Qté totale', true],
                    ['en_da', 'En DA', true],
                    ['en_commande', 'En cmd', true],
                  ] as [SortKey, string, boolean][]
                ).map(([key, label, isNum]) => (
                  <th
                    key={key}
                    onClick={() => handleSort(key)}
                    style={{
                      padding: '10px 10px',
                      textAlign: isNum ? 'right' : 'left',
                      cursor: 'pointer',
                      whiteSpace: 'nowrap',
                      userSelect: 'none',
                      borderBottom: '1px solid var(--border-color, #e2e8f0)',
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      {label}
                      <ArrowDownUp size={12} style={{ opacity: sortKey === key ? 1 : 0.35 }} />
                    </span>
                  </th>
                ))}
              </tr>
              <tr>
                <th className="cell-pad-sm">
                  <input
                    type="text"
                    value={filters.code_article}
                    onChange={(e) => updateFilter('code_article', e.target.value)}
                    placeholder="Ex: 00001"
                    style={filterInputStyle}
                  />
                </th>
                <th className="cell-pad-sm">
                  <input
                    type="text"
                    value={filters.description}
                    onChange={(e) => updateFilter('description', e.target.value)}
                    placeholder="Filtrer texte..."
                    style={{ ...filterInputStyle, minWidth: 160 }}
                  />
                </th>
                <th className="cell-pad-sm">
                  <select
                    value={filters.famille}
                    onChange={(e) => updateFilter('famille', e.target.value)}
                    style={filterInputStyle}
                  >
                    <option value="">Toutes ({distinctOptions.familles.length})</option>
                    {distinctOptions.familles.map((f) => (
                      <option key={f} value={f}>
                        {f}
                      </option>
                    ))}
                  </select>
                </th>
                <th className="cell-pad-sm">
                  <select
                    value={filters.emplacement}
                    onChange={(e) => updateFilter('emplacement', e.target.value)}
                    style={filterInputStyle}
                  >
                    <option value="">Tous ({distinctOptions.emplacements.length})</option>
                    {distinctOptions.emplacements.map((emp) => (
                      <option key={emp} value={emp}>
                        {emp}
                      </option>
                    ))}
                  </select>
                </th>
                <th className="cell-pad-sm">
                  <select
                    value={filters.unite_stockage}
                    onChange={(e) => updateFilter('unite_stockage', e.target.value)}
                    style={filterInputStyle}
                  >
                    <option value="">Toutes ({distinctOptions.unites.length})</option>
                    {distinctOptions.unites.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </th>
                {(
                  ['qte_dispo', 'qte_reservee', 'qte_totale', 'en_da', 'en_commande'] as const
                ).map((numKey) => (
                  <th key={numKey} className="cell-pad-sm">
                    <input
                      type="text"
                      value={filters[numKey]}
                      onChange={(e) => updateFilter(numKey, e.target.value)}
                      placeholder=">0, =0, 5-50"
                      title="Filtre numérique intelligent : =0, >0, >=10, <5, ou intervalle 10-50"
                      style={{ ...filterInputStyle, textAlign: 'right', minWidth: 74 }}
                    />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {pagedItems.length === 0 ? (
                <tr>
                  <td colSpan={10} style={{ textAlign: 'center', padding: 32, opacity: 0.7 }}>
                    {spareParts.length === 0
                      ? 'Aucune pièce de rechange enregistrée. Cliquez sur « Importer JSON » pour charger votre fichier.'
                      : 'Aucun article ne correspond aux filtres actifs.'}
                  </td>
                </tr>
              ) : (
                pagedItems.map((item) => (
                  <tr
                    key={item.code_article}
                    style={{ borderTop: '1px solid var(--border-color, #e2e8f0)' }}
                  >
                    <td style={{ padding: '8px 10px', fontWeight: 700 }}>{item.code_article}</td>
                    <td className="cell-pad-md">{item.description}</td>
                    <td className="cell-pad-md">{item.famille}</td>
                    <td className="cell-pad-md">{item.emplacement}</td>
                    <td className="cell-pad-md">{item.unite_stockage}</td>
                    <td
                      style={{
                        padding: '8px 10px',
                        textAlign: 'right',
                        fontWeight: 700,
                        color: item.qte_dispo <= 0 ? '#dc2626' : undefined,
                      }}
                    >
                      {item.qte_dispo}
                    </td>
                    <td className="cell-pad-md-right">
                      {item.qte_reservee}
                    </td>
                    <td style={{ padding: '8px 10px', textAlign: 'right', fontWeight: 600 }}>
                      {item.qte_totale}
                    </td>
                    <td className="cell-pad-md-right">{item.en_da}</td>
                    <td className="cell-pad-md-right">{item.en_commande}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {totalPages > 1 && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '10px 14px',
              borderTop: '1px solid var(--border-color, #e2e8f0)',
              fontSize: 12.5,
            }}
          >
            <span>
              Page {currentPage} / {totalPages}
            </span>
            <div className="row-gap-8">
              <button
                className="btn btn-ghost"
                disabled={currentPage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Précédent
              </button>
              <button
                className="btn btn-ghost"
                disabled={currentPage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                Suivant
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Modale d'import JSON */}
      {pendingImport && importPreview && (
        <div className="modal-backdrop">
          <div className="modal" style={{ maxWidth: 540 }}>
            <h3 className="mt-0">Importer JSON — {pendingImport.fileName}</h3>
            <p style={{ fontSize: 13, opacity: 0.8 }}>
              {importPreview.totalIncoming} article(s) valide(s) détecté(s).
            </p>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(3, 1fr)',
                gap: 8,
                textAlign: 'center',
                marginBottom: 12,
              }}
            >
              <div className="card cell-pad-10">
                <div style={{ fontSize: 18, fontWeight: 700, color: '#16a34a' }}>
                  +{importPreview.addedCount}
                </div>
                <div className="text-dim-xs">Nouveaux</div>
              </div>
              <div className="card cell-pad-10">
                <div style={{ fontSize: 18, fontWeight: 700, color: '#2563eb' }}>
                  {importPreview.updatedCount}
                </div>
                <div className="text-dim-xs">Mis à jour</div>
              </div>
              <div className="card cell-pad-10">
                <div style={{ fontSize: 18, fontWeight: 700 }}>{importPreview.unchangedCount}</div>
                <div className="text-dim-xs">Inchangés</div>
              </div>
            </div>

            {pendingImport.duplicateCodes.length > 0 && (
              <div style={{ fontSize: 12, color: '#d97706', marginBottom: 8 }}>
                ⚠️ {pendingImport.duplicateCodes.length} code(s) en doublon dans le fichier (dernière occurrence conservée).
              </div>
            )}

            {pendingImport.errors.length > 0 && (
              <div style={{ fontSize: 12, color: '#dc2626', marginBottom: 8 }}>
                ⚠️ {pendingImport.errors.length} ligne(s) ignorée(s) ({pendingImport.errors[0]}).
              </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 16 }}>
              <label
                className="card"
                style={{
                  padding: 10,
                  cursor: 'pointer',
                  display: 'flex',
                  gap: 10,
                  alignItems: 'flex-start',
                  borderColor: importMode === 'merge' ? '#2563eb' : undefined,
                }}
              >
                <input
                  type="radio"
                  name="spareImportMode"
                  checked={importMode === 'merge'}
                  onChange={() => setImportMode('merge')}
                />
                <div>
                  <strong>Fusionner par code_article (Recommandé)</strong>
                  <div className="text-dim-sm">
                    Met à jour les références existantes et ajoute les nouvelles sans supprimer les autres.
                  </div>
                </div>
              </label>

              <label
                className="card"
                style={{
                  padding: 10,
                  cursor: 'pointer',
                  display: 'flex',
                  gap: 10,
                  alignItems: 'flex-start',
                  borderColor: importMode === 'replace' ? '#2563eb' : undefined,
                }}
              >
                <input
                  type="radio"
                  name="spareImportMode"
                  checked={importMode === 'replace'}
                  onChange={() => setImportMode('replace')}
                />
                <div>
                  <strong>Remplacer toute la liste</strong>
                  <div className="text-dim-sm">
                    Remplace intégralement le catalogue ({importPreview.removedIfReplaceCount} référence(s) non présente(s) seront retirées).
                  </div>
                </div>
              </label>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button className="btn btn-ghost" onClick={() => setPendingImport(null)}>
                Annuler
              </button>
              <button className="btn btn-primary" onClick={confirmImport}>
                Valider l'import
              </button>
            </div>
          </div>
        </div>
      )}
        </>
      )}
    </div>
  );
}

const filterInputStyle: React.CSSProperties = {
  width: '100%',
  minWidth: 72,
  padding: '4px 6px',
  fontSize: 11.5,
  borderRadius: 6,
  border: '1px solid var(--border-color, #cbd5e1)',
  background: 'transparent',
  color: 'inherit',
  outline: 'none',
};
