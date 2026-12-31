import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileJson,
  FileSpreadsheet,
  FileText,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  Upload,
  Wrench,
} from 'lucide-react';
import {
  countSeededGtgCriticalParts,
  GTG_CRITICAL_PARTS_SEED,
} from '../../data/gtgCriticalPartsSeed';
import { EquipmentNomenclatureFamilyId } from '../../types/nocibe';
import { EquipmentSparePartsState } from './useEquipmentSparePartsState';
import { EquipmentSparePartsActions } from './useEquipmentSparePartsActions';

interface Props {
  state: EquipmentSparePartsState;
  actions: EquipmentSparePartsActions;
  onLoadGtgCriticalParts?: (options: { adjustExistingStocks: boolean }) => Promise<{
    addedParts: number;
    adjustedStocks: number;
    createdStoreItems: number;
    syncedToCloud: boolean;
  }>;
}

export const EquipmentSparePartsToolbar: React.FC<Props> = ({
  state,
  actions,
  onLoadGtgCriticalParts,
}) => {
  const [showCriticalModal, setShowCriticalModal] = useState(false);
  const [adjustExistingStocks, setAdjustExistingStocks] = useState(false);
  const [loadingCritical, setLoadingCritical] = useState(false);
  const [criticalNotice, setCriticalNotice] = useState<string | null>(null);
  const {
    familyId, setFamilyId,
    query, setQuery,
    setPage,
    jsonInputRef,
    importError,
    profiles,
    profile,
    familyParts,
    kpis,
    storeParts,
    sortedParts,
    filters,
    updateFilter,
    hasActiveFilters,
    resetAllFilters,
  } = state;
  const {
    handleJsonFileChange,
    handleExportJson,
    handleExportFilteredExcel,
    handleExportMissingExcel,
    handleExportMissingPdf,
    handleDownloadImportTemplate,
    handleRelinkAll,
    openNewPartModal,
  } = actions;

  return (
    <>
      <div
        className="card"
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          marginBottom: 0,
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Wrench size={18} color="#2dd4bf" />
            <select
              aria-label="Famille d'équipements pour nomenclature"
              value={familyId}
              onChange={(e) => {
                setFamilyId(e.target.value as EquipmentNomenclatureFamilyId);
                setPage(1);
              }}
              style={{
                minHeight: 38,
                padding: '8px 11px',
                borderRadius: 8,
                border: '1px solid var(--border)',
                background: 'var(--bg)',
                color: 'var(--text)',
                fontSize: 13.5,
                fontWeight: 600,
              }}
            >
              {profiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label} — {p.subtitle} ({p.fleetUnits} u.)
                </option>
              ))}
            </select>
          </div>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
          <input
            ref={jsonInputRef}
            type="file"
            accept=".json,application/json"
            className="hidden-input"
            onChange={handleJsonFileChange}
          />
          <button
            type="button"
            onClick={handleDownloadImportTemplate}
            className="btn btn-ghost"
            style={{ border: '1px solid var(--border)' }}
          >
            <FileJson size={15} />
            Modèle import
          </button>
          <button
            type="button"
            onClick={() => jsonInputRef.current?.click()}
            className="btn btn-primary"
          >
            <Upload size={15} />
            Importer JSON
          </button>
          <button
            type="button"
            onClick={handleExportJson}
            disabled={familyParts.length === 0}
            className="btn btn-ghost"
            style={{
              border: '1px solid var(--border)',
              opacity: familyParts.length === 0 ? 0.5 : 1,
            }}
          >
            <Download size={15} />
            Exporter JSON
          </button>
          <button
            type="button"
            onClick={handleExportMissingExcel}
            disabled={kpis.rupture === 0}
            title={
              kpis.rupture === 0
                ? 'Aucune pièce liée en manque dans le magasin'
                : `Exporter les ${kpis.rupture} pièce(s) en manque au format Excel (.xlsx)`
            }
            className="btn btn-ghost"
            style={{
              border: '1px solid var(--border)',
              opacity: kpis.rupture === 0 ? 0.5 : 1,
            }}
          >
            <FileSpreadsheet size={15} />
            Manquants Excel ({kpis.rupture})
          </button>
          <button
            type="button"
            onClick={handleExportMissingPdf}
            disabled={kpis.rupture === 0}
            title={
              kpis.rupture === 0
                ? 'Aucune pièce liée en manque dans le magasin'
                : `Exporter les ${kpis.rupture} pièce(s) en manque au format PDF`
            }
            className="btn btn-ghost"
            style={{
              border: '1px solid var(--border)',
              opacity: kpis.rupture === 0 ? 0.5 : 1,
            }}
          >
            <FileText size={15} />
            Manquants PDF ({kpis.rupture})
          </button>
          <button
            type="button"
            onClick={handleRelinkAll}
            disabled={familyParts.length === 0 || storeParts.length === 0}
            className="btn btn-ghost"
            style={{
              border: '1px solid var(--border)',
              opacity: familyParts.length === 0 || storeParts.length === 0 ? 0.5 : 1,
            }}
          >
            <RefreshCw size={15} />
            Re-lier au magasin
          </button>
          <button
            type="button"
            onClick={openNewPartModal}
            className="btn btn-ghost"
            style={{ border: '1px solid var(--border)' }}
          >
            <Plus size={15} />
            Ajouter une pièce
          </button>
          {onLoadGtgCriticalParts && familyId === 'gtg' && (() => {
            const loadedCritical = countSeededGtgCriticalParts(familyParts);
            const isComplete = loadedCritical >= GTG_CRITICAL_PARTS_SEED.length;
            return (
              <button
                type="button"
                onClick={() => {
                  setAdjustExistingStocks(!isComplete);
                  setShowCriticalModal(true);
                }}
                className={isComplete ? 'btn btn-ghost' : 'btn btn-primary'}
                style={isComplete ? { border: '1px solid var(--border)' } : undefined}
                title="Charger les 96 pièces critiques GTG (Goltens Req. 331040) et synchroniser avec Firestore"
              >
                <ShieldAlert size={15} />
                Critiques GTG ({loadedCritical}/{GTG_CRITICAL_PARTS_SEED.length})
              </button>
            );
          })()}
        </div>
      </div>

      {criticalNotice && (
        <div
          className="card"
          style={{
            borderColor: 'var(--green)',
            background: 'rgba(16, 185, 129, 0.1)',
            color: 'var(--green)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            marginBottom: 0,
            fontSize: 13,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <CheckCircle2 size={16} />
            <span>{criticalNotice}</span>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => setCriticalNotice(null)}
            aria-label="Fermer la notification"
          >
            ×
          </button>
        </div>
      )}

      {importError && (
        <div
          className="card"
          style={{
            borderColor: 'var(--red)',
            background: 'var(--red-soft)',
            color: 'var(--red)',
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            marginBottom: 0,
            fontSize: 13,
          }}
        >
          <AlertTriangle size={16} />
          <span>{importError}</span>
        </div>
      )}

      {/* Cartes KPI */}
      <div className="kpi-grid mb-0">
        <div className="kpi-card">
          <div className="kpi-label">Références Nomenclature</div>
          <div className="kpi-value">{kpis.total.toLocaleString('fr-FR')}</div>
          <div className="kpi-sub">{profile.label}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Liées au Magasin</div>
          <div className="kpi-value" style={{ color: 'var(--green)' }}>
            {kpis.linked.toLocaleString('fr-FR')}
          </div>
          <div className="kpi-sub">
            {kpis.total > 0
              ? `${Math.round((kpis.linked / kpis.total) * 100)}% du catalogue`
              : 'Stock temps réel'}
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Sans Code Article</div>
          <div className="kpi-value text-accent">
            {kpis.unmatched.toLocaleString('fr-FR')}
          </div>
          <div className="kpi-sub">Code laissé vide (liaison manuelle)</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Rupture / Sous-couverture</div>
          <div className="kpi-value text-red">
            {kpis.rupture.toLocaleString('fr-FR')}
          </div>
          <div className="kpi-sub warn">
            Stock total &lt; besoin (parc {profile.fleetUnits} unité{profile.fleetUnits > 1 ? 's' : ''})
          </div>
        </div>
        <button
          type="button"
          className={`kpi-card kpi-card-interactive${filters.status === 'CRITICAL' ? ' active' : ''}`}
          aria-pressed={filters.status === 'CRITICAL'}
          onClick={() =>
            updateFilter('status', filters.status === 'CRITICAL' ? 'ALL' : 'CRITICAL')
          }
          title="Filtrer uniquement les pièces critiques"
          style={{ textAlign: 'left', cursor: 'pointer' }}
        >
          <div className="kpi-label">Pièces critiques</div>
          <div
            className="kpi-value"
            style={{ color: kpis.criticalShortOneGroup > 0 ? 'var(--red)' : 'var(--text)' }}
          >
            {kpis.criticalCount.toLocaleString('fr-FR')}
          </div>
          <div className={`kpi-sub${kpis.criticalShortOneGroup > 0 ? ' warn' : ''}`}>
            {kpis.criticalShortOneGroup > 0
              ? `${kpis.criticalShortOneGroup} < besoin 1 unité`
              : filters.status === 'CRITICAL'
                ? 'Filtre actif'
                : 'Stock ≥ besoin 1 unité'}
          </div>
        </button>
      </div>

      {/* Filtres et Tableau */}
      <div className="card mb-0">
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            marginBottom: 12,
          }}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, flex: 1 }}>
            <div style={{ position: 'relative', flex: '1 1 240px', maxWidth: 420 }}>
              <Search
                size={15}
                style={{
                  position: 'absolute',
                  left: 10,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: 'var(--text-muted)',
                }}
              />
              <input
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(1);
                }}
                placeholder="Recherche globale (réf. constructeur, désignation, section, code article...)"
                style={{
                  width: '100%',
                  minHeight: 38,
                  padding: '8px 11px 8px 32px',
                  borderRadius: 8,
                  border: '1px solid var(--border)',
                  background: 'var(--bg)',
                  color: 'var(--text)',
                  fontSize: 13,
                }}
              />
            </div>
          </div>

          <div className="row-center-10">
            <span style={{ fontSize: 12.5, color: 'var(--text-muted)', fontWeight: 600 }}>
              {sortedParts.length} / {familyParts.length} pièces
            </span>
            {hasActiveFilters && sortedParts.length > 0 && (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void handleExportFilteredExcel()}
                title={`Exporter les ${sortedParts.length} pièce(s) filtrée(s) au format Excel (.xlsx)`}
              >
                <FileSpreadsheet size={14} /> Exporter filtré ({sortedParts.length})
              </button>
            )}
            {hasActiveFilters && (
              <button type="button" className="btn btn-ghost" onClick={resetAllFilters}>
                <RotateCcw size={14} /> Réinitialiser filtres
              </button>
            )}
          </div>
        </div>
      </div>

      {showCriticalModal && onLoadGtgCriticalParts && (
        <div className="modal-backdrop">
          <div className="modal">
            <div className="modal-header" style={{ padding: '0 0 12px', marginBottom: 12 }}>
              <h3>Charger les 96 pièces critiques GTG</h3>
              <button
                type="button"
                className="btn btn-ghost modal-close-btn"
                onClick={() => !loadingCritical && setShowCriticalModal(false)}
                aria-label="Fermer"
              >
                ×
              </button>
            </div>
            <div style={{ fontSize: 13.5, lineHeight: 1.5, marginBottom: 14 }}>
              <p style={{ marginBottom: 10 }}>
                Source : <strong>Goltens Req. 331040</strong> (JO 26-2065, modèle 32/40).
                Actuellement présentes :{' '}
                <strong>
                  {countSeededGtgCriticalParts(familyParts)} / {GTG_CRITICAL_PARTS_SEED.length}
                </strong>{' '}
                pièces critiques GTG.
              </p>
              <label
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 8,
                  padding: 10,
                  borderRadius: 8,
                  border: '1px solid var(--border)',
                  background: 'var(--bg)',
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={adjustExistingStocks}
                  onChange={(e) => setAdjustExistingStocks(e.target.checked)}
                  style={{ marginTop: 3 }}
                />
                <span>
                  Ajuster aussi les quantités en stock existantes avec les valeurs du PDF
                  (Req. 331040). Laissez décoché pour préserver vos stocks magasin actuels.
                </span>
              </label>
            </div>
            <div className="modal-actions">
              <button
                type="button"
                className="btn btn-ghost"
                disabled={loadingCritical}
                onClick={() => setShowCriticalModal(false)}
              >
                Annuler
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={loadingCritical}
                onClick={() => {
                  setLoadingCritical(true);
                  void onLoadGtgCriticalParts({ adjustExistingStocks })
                    .then((res) => {
                      setShowCriticalModal(false);
                      setPage(1);
                      const cloudMsg = res.syncedToCloud
                        ? 'et synchronisées avec Firestore.'
                        : '(enregistrées en local).';
                      setCriticalNotice(
                        `96 pièces critiques GTG chargées (${res.addedParts} ajoutée(s), ${res.createdStoreItems} article(s) magasin créé(s), ${res.adjustedStocks} stock(s) ajusté(s)) ${cloudMsg}`
                      );
                    })
                    .finally(() => setLoadingCritical(false));
                }}
              >
                {loadingCritical ? 'Chargement...' : 'Charger et synchroniser'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
