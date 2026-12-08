import React, { useEffect, useId, useState } from 'react';
import { Plus, RotateCcw, Trash2 } from 'lucide-react';
import {
  formatHours,
  getDefaultMaintenanceTiers,
  getEffectiveMaintenanceTiers,
} from '../domain/scheduleEngine';
import {
  Equipment,
  MaintenanceTierConfig,
  MaintenanceTierType,
} from '../types/nocibe';

export interface TierConfiguratorProps {
  equipment: Equipment;
  tiers: MaintenanceTierConfig[];
  onChange: (sortedTiers: MaintenanceTierConfig[]) => void;
}

const TIER_TYPE_LABELS: Record<MaintenanceTierType, string> = {
  MINOR: 'Mineur',
  INTERMEDIATE: 'Intermédiaire',
  MAJOR: 'Majeur',
};

export function sortAndSanitizeTiers(
  rawTiers: MaintenanceTierConfig[]
): MaintenanceTierConfig[] {
  return rawTiers
    .filter(
      (t) =>
        t &&
        Number.isFinite(t.intervalHours) &&
        t.intervalHours > 0 &&
        typeof t.gammeLabel === 'string' &&
        t.gammeLabel.trim().length > 0
    )
    .map((t, index) => ({
      id:
        typeof t.id === 'string' && t.id.trim().length > 0
          ? t.id.trim()
          : `t_${t.intervalHours}_${index}`,
      intervalHours: Math.round(t.intervalHours),
      gammeLabel: t.gammeLabel.trim(),
      tierType: t.tierType,
    }))
    .sort((a, b) => a.intervalHours - b.intervalHours);
}

export function syncLegacyIntervalsFromTiers(sortedTiers: MaintenanceTierConfig[]): {
  minorIntervalHours: number;
  intermediateIntervalHours: number;
  majorIntervalHours: number;
} {
  if (sortedTiers.length === 0) {
    return {
      minorIntervalHours: 2000,
      intermediateIntervalHours: 4000,
      majorIntervalHours: 8000,
    };
  }
  const minorTier =
    sortedTiers.find((t) => t.tierType === 'MINOR') ?? sortedTiers[0];
  const interTier =
    sortedTiers.find((t) => t.tierType === 'INTERMEDIATE') ??
    sortedTiers[Math.min(1, sortedTiers.length - 1)] ??
    sortedTiers[0];
  const majorTier =
    [...sortedTiers].reverse().find((t) => t.tierType === 'MAJOR') ??
    sortedTiers[sortedTiers.length - 1];

  return {
    minorIntervalHours: minorTier.intervalHours,
    intermediateIntervalHours: interTier.intervalHours,
    majorIntervalHours: majorTier.intervalHours,
  };
}

export const TierConfigurator: React.FC<TierConfiguratorProps> = ({
  equipment,
  tiers,
  onChange,
}) => {
  const idPrefix = useId();
  const [rows, setRows] = useState<MaintenanceTierConfig[]>(() =>
    tiers.length > 0 ? tiers : getEffectiveMaintenanceTiers(equipment)
  );

  useEffect(() => {
    setRows(tiers.length > 0 ? tiers : getEffectiveMaintenanceTiers(equipment));
  }, [equipment.id, tiers]);

  if (!equipment.hasHourCounter) {
    return (
      <div className="info-banner" role="note">
        <strong>Équipement sans compteur horaire :</strong> les paliers de
        maintenance horaires sont désactivés pour cet équipement (suivi
        calendaire / périodique uniquement).
      </div>
    );
  }

  const commitRows = (nextRows: MaintenanceTierConfig[], shouldSort = false) => {
    const clean = sortAndSanitizeTiers(nextRows);
    setRows(shouldSort ? clean : nextRows);
    if (clean.length > 0) {
      onChange(clean);
    }
  };

  const handleFieldChange = (
    id: string,
    patch: Partial<MaintenanceTierConfig>
  ) => {
    const nextRows = rows.map((row) =>
      row.id === id ? { ...row, ...patch } : row
    );
    commitRows(nextRows, false);
  };

  const handleAddTier = () => {
    const maxInterval = rows.reduce(
      (max, row) =>
        Number.isFinite(row.intervalHours) && row.intervalHours > max
          ? row.intervalHours
          : max,
      0
    );
    const nextInterval = maxInterval > 0 ? maxInterval + 2000 : 2000;
    const newTier: MaintenanceTierConfig = {
      id: `t_custom_${Date.now()}_${rows.length}`,
      intervalHours: nextInterval,
      gammeLabel: `Entretien ${formatHours(nextInterval)} (Mineur)`,
      tierType: 'MINOR',
    };
    commitRows([...rows, newTier], true);
  };

  const handleRemoveTier = (id: string) => {
    if (rows.length <= 1) return;
    commitRows(
      rows.filter((row) => row.id !== id),
      true
    );
  };

  const handleResetDefaults = () => {
    const defaults = getDefaultMaintenanceTiers(equipment).map((t) => ({ ...t }));
    setRows(defaults);
    onChange(defaults);
  };

  const hasInvalidRow = rows.some(
    (r) =>
      !Number.isFinite(r.intervalHours) ||
      r.intervalHours <= 0 ||
      r.gammeLabel.trim().length === 0
  );

  return (
    <div className="tier-editor-box">
      <div className="tier-editor-header">
        <div>
          <strong>Paliers de maintenance individuels</strong>
          <div className="tier-editor-subtitle">
            Seuils relatifs (h) depuis la dernière révision majeure (
            <code>lastMajorHours</code>)
          </div>
        </div>
        <div className="tier-editor-actions">
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={handleResetDefaults}
          >
            <RotateCcw size={13} /> Réinitialiser paliers par défaut (famille)
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={handleAddTier}
          >
            <Plus size={13} /> Ajouter un palier
          </button>
        </div>
      </div>

      <div className="tier-editor-list">
        {rows.map((tier, idx) => {
          const invalidHours =
            !Number.isFinite(tier.intervalHours) || tier.intervalHours <= 0;
          const invalidLabel = tier.gammeLabel.trim().length === 0;
          const rowId = `${idPrefix}-${tier.id || idx}`;
          return (
            <div
              className="tier-row"
              key={tier.id || `tier_${idx}`}
            >
              <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}>
                <div className="tier-field tier-field-gamme">
                  <label htmlFor={`${rowId}-gamme`}>Gamme constructeur / libellé</label>
                  <input
                    id={`${rowId}-gamme`}
                    type="text"
                    aria-label={`Gamme palier ${idx + 1}`}
                    className={invalidLabel ? 'input-invalid' : ''}
                    value={tier.gammeLabel}
                    onChange={(e) =>
                      handleFieldChange(tier.id, { gammeLabel: e.target.value })
                    }
                    placeholder="Ex: Entretien 3 000 h (Mineur)"
                  />
                </div>
                <button
                  type="button"
                  className="btn btn-danger btn-sm tier-delete-btn"
                  disabled={rows.length <= 1}
                  onClick={() => handleRemoveTier(tier.id)}
                  title={
                    rows.length <= 1
                      ? 'Au moins un palier requis'
                      : 'Supprimer ce palier'
                  }
                  aria-label={`Supprimer palier ${idx + 1}`}
                >
                  <Trash2 size={14} />
                </button>
              </div>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 1fr',
                  gap: 8,
                }}
              >
                <div className="tier-field" style={{ minWidth: 0 }}>
                  <label htmlFor={`${rowId}-hours`}>Seuil (h)</label>
                  <input
                    id={`${rowId}-hours`}
                    type="number"
                    min={1}
                    step={100}
                    style={{ width: '100%', boxSizing: 'border-box' }}
                    aria-label={`Seuil horaire palier ${idx + 1}`}
                    className={invalidHours ? 'input-invalid' : ''}
                    value={Number.isFinite(tier.intervalHours) ? tier.intervalHours : ''}
                    onChange={(e) => {
                      const parsed = parseFloat(e.target.value);
                      handleFieldChange(tier.id, {
                        intervalHours: Number.isNaN(parsed) ? 0 : parsed,
                      });
                    }}
                    onBlur={() => commitRows(rows, true)}
                  />
                </div>
                <div className="tier-field" style={{ minWidth: 0 }}>
                  <label htmlFor={`${rowId}-type`}>Type</label>
                  <select
                    id={`${rowId}-type`}
                    style={{ width: '100%', boxSizing: 'border-box' }}
                    aria-label={`Type palier ${idx + 1}`}
                    value={tier.tierType}
                    onChange={(e) =>
                      handleFieldChange(tier.id, {
                        tierType: e.target.value as MaintenanceTierType,
                      })
                    }
                  >
                    {(Object.keys(TIER_TYPE_LABELS) as MaintenanceTierType[]).map(
                      (typeKey) => (
                        <option key={typeKey} value={typeKey}>
                          {TIER_TYPE_LABELS[typeKey]}
                        </option>
                      )
                    )}
                  </select>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {hasInvalidRow && (
        <div className="tier-validation-warn">
          Chaque palier doit avoir un seuil horaire strictement supérieur à 0 et
          un libellé de gamme non vide.
        </div>
      )}
    </div>
  );
};
