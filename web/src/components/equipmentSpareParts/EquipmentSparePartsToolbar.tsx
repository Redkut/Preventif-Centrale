import React from 'react';
import {
  AlertTriangle,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Upload,
  Wrench,
} from 'lucide-react';
import { EquipmentNomenclatureFamilyId } from '../../types/nocibe';
import { EquipmentSparePartsState } from './useEquipmentSparePartsState';
import { EquipmentSparePartsActions } from './useEquipmentSparePartsActions';

interface Props {
  state: EquipmentSparePartsState;
  actions: EquipmentSparePartsActions;
}

export const EquipmentSparePartsToolbar: React.FC<Props> = ({ state, actions }) => {
  const {
    familyId, setFamilyId,
    query, setQuery,
    setPage,
    fileInputRef, jsonInputRef,
    importError,
    profiles,
    profile,
    familyParts,
    kpis,
    storeParts,
    sortedParts,
    hasActiveFilters,
    resetAllFilters,
  } = state;
  const {
    handleFileChange,
    handleJsonFileChange,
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
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            className="hidden-input"
            onChange={handleFileChange}
          />
          <input
            ref={jsonInputRef}
            type="file"
            accept=".json,application/json"
            className="hidden-input"
            onChange={handleJsonFileChange}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="btn btn-primary"
          >
            <Upload size={15} />
            Importer Excel (Nomenclature)
          </button>
          <button
            type="button"
            onClick={() => jsonInputRef.current?.click()}
            className="btn btn-ghost"
            style={{ border: '1px solid var(--border)' }}
          >
            <Upload size={15} />
            Importer JSON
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
        </div>
      </div>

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
            Stock dispo &lt; besoin (parc {profile.fleetUnits} unité{profile.fleetUnits > 1 ? 's' : ''})
          </div>
        </div>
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
            {hasActiveFilters && (
              <button type="button" className="btn btn-ghost" onClick={resetAllFilters}>
                <RotateCcw size={14} /> Réinitialiser filtres
              </button>
            )}
          </div>
        </div>
      </div>
    </>
  );
};
