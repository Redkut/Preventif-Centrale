import React, { useId, useMemo, useState } from 'react';
import { CheckCircle2, Pencil, RefreshCw, Trash2 } from 'lucide-react';
import {
  completeTurboMaintenance,
  computeEffectiveTurboHours,
  computeTurboProgressBars,
  deleteTurboUnit,
  findTurboEquipmentForGtg,
  getDefaultTurboUnits,
  swapTurboOnGtg,
  TURBO_CARTRIDGE_INTERVAL,
  TURBO_OVERHAUL_INTERVAL,
  TurboSyncAction,
  UnmountedTurboStatus,
  updateTurboUnit,
} from '../domain/turboManager';
import { formatHours } from '../domain/scheduleEngine';
import { MaintenanceProgressBar } from './MaintenanceProgressBar';
import { Equipment, TurboUnit } from '../types/nocibe';

interface Props {
  equipments: Equipment[];
  turboUnits?: TurboUnit[];
  onSaveTurboUnits: (units: TurboUnit[], syncAction?: TurboSyncAction) => void;
}

export const TurboUnitsPanel: React.FC<Props> = ({
  equipments,
  turboUnits,
  onSaveTurboUnits,
}) => {
  const idPrefix = useId();
  const units = useMemo(
    () => (turboUnits && turboUnits.length > 0 ? turboUnits : getDefaultTurboUnits(equipments)),
    [turboUnits, equipments]
  );

  const gtgList = useMemo(
    () => equipments.filter((e) => e.category === 'GTG'),
    [equipments]
  );

  const [selectedGtgId, setSelectedGtgId] = useState<string>(gtgList[0]?.id ?? 'gtg_1');
  const [newSerial, setNewSerial] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  const [editingUnit, setEditingUnit] = useState<TurboUnit | null>(null);
  const [editSerial, setEditSerial] = useState('');
  const [editOverhaul, setEditOverhaul] = useState('0');
  const [editCartridge, setEditCartridge] = useState('0');
  const [editStatus, setEditStatus] = useState<UnmountedTurboStatus>('EN_MAINTENANCE');
  const [editError, setEditError] = useState<string | null>(null);

  const [pendingDelete, setPendingDelete] = useState<TurboUnit | null>(null);

  const handleSwap = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newSerial.trim().toUpperCase();
    if (!trimmed) return;
    const next = swapTurboOnGtg(units, equipments, selectedGtgId, trimmed);
    if (next === units) {
      setFeedback(`Le turbo « ${trimmed} » est déjà monté sur ce GTG.`);
      return;
    }
    const turboEq = findTurboEquipmentForGtg(equipments, selectedGtgId);
    onSaveTurboUnits(next, { type: 'SWAP', gtgId: selectedGtgId, serialNumber: trimmed });
    setNewSerial('');
    setFeedback(
      turboEq
        ? `Turbo ${trimmed} monté et synchronisé avec ${turboEq.code} (Tableau de bord & Planning Gantt).`
        : `Turbo ${trimmed} monté.`
    );
  };

  const handleValidateMaintenance = (
    unit: TurboUnit,
    resetOverhaul: boolean,
    resetCartridge: boolean
  ) => {
    const next = completeTurboMaintenance(units, equipments, unit.id, {
      resetOverhaul,
      resetCartridge,
    });
    const turboEq =
      unit.status === 'MONTE' && unit.mountedOnGtgId
        ? findTurboEquipmentForGtg(equipments, unit.mountedOnGtgId)
        : undefined;
    onSaveTurboUnits(next, {
      type: 'MAINTENANCE',
      turboId: unit.id,
      resetOverhaul,
      resetCartridge,
    });
    const label = resetCartridge ? 'Remplacement cartouche' : 'Révision 12 000 h';
    setFeedback(
      turboEq
        ? `${label} validé pour ${unit.serialNumber} et synchronisé avec ${turboEq.code} (Tableau de bord & Planning Gantt).`
        : `${label} validé pour ${unit.serialNumber} (passé en stock).`
    );
  };

  const openEditModal = (unit: TurboUnit) => {
    const eff = computeEffectiveTurboHours(unit, equipments);
    setEditingUnit(unit);
    setEditSerial(unit.serialNumber);
    setEditOverhaul(String(Math.round(eff.overhaulHours * 100) / 100));
    setEditCartridge(String(Math.round(eff.cartridgeHours * 100) / 100));
    setEditStatus(unit.status === 'STOCK' ? 'STOCK' : 'EN_MAINTENANCE');
    setEditError(null);
  };

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUnit) return;
    const overhaulVal = Number(editOverhaul);
    const cartridgeVal = Number(editCartridge);
    if (!Number.isFinite(overhaulVal) || overhaulVal < 0) {
      setEditError('Les heures de révision doivent être un nombre positif ou nul.');
      return;
    }
    if (!Number.isFinite(cartridgeVal) || cartridgeVal < 0) {
      setEditError('Les heures de cartouche doivent être un nombre positif ou nul.');
      return;
    }

    const result = updateTurboUnit(units, equipments, editingUnit.id, {
      serialNumber: editSerial,
      overhaulHours: overhaulVal,
      cartridgeHours: cartridgeVal,
      status: editingUnit.status === 'MONTE' ? undefined : editStatus,
    });

    if (!result.ok) {
      setEditError(result.error);
      return;
    }

    const turboEq =
      result.updated.status === 'MONTE' && result.updated.mountedOnGtgId
        ? findTurboEquipmentForGtg(equipments, result.updated.mountedOnGtgId)
        : undefined;

    onSaveTurboUnits(result.units, {
      type: 'EDIT',
      turboId: editingUnit.id,
      hoursChanged: result.hoursChanged,
    });

    setFeedback(
      turboEq && result.hoursChanged
        ? `Turbo ${result.updated.serialNumber} mis à jour et synchronisé avec ${turboEq.code} (Tableau de bord & Planning Gantt).`
        : `Turbo ${result.updated.serialNumber} mis à jour.`
    );
    setEditingUnit(null);
    setEditError(null);
  };

  const handleConfirmDelete = () => {
    if (!pendingDelete) return;
    const next = deleteTurboUnit(units, pendingDelete.id);
    onSaveTurboUnits(next, { type: 'DELETE' });
    setFeedback(
      `Ligne « ${pendingDelete.serialNumber} » supprimée. L'historique du Tableau de bord et du Planning Gantt est conservé.`
    );
    setPendingDelete(null);
  };

  return (
    <div>
      {feedback && (
        <div
          role="status"
          className="info-banner mb-14"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <span>{feedback}</span>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => setFeedback(null)}
          >
            Fermer
          </button>
        </div>
      )}

      <div className="card">
        <h3 style={{ marginTop: 0, marginBottom: '12px' }}>
          Permuter / Monter un Turbo sur un GTG
        </h3>
        <form
          onSubmit={handleSwap}
          style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'flex-end' }}
        >
          <div>
            <label
              htmlFor={`${idPrefix}-gtg`}
              style={{ display: 'block', fontSize: '0.8rem', marginBottom: '4px' }}
            >
              Générateur cible
            </label>
            <select
              id={`${idPrefix}-gtg`}
              value={selectedGtgId}
              onChange={(e) => setSelectedGtgId(e.target.value)}
              style={{
                minHeight: 38,
                padding: '8px 11px',
                borderRadius: 8,
                border: '1px solid var(--border)',
                background: 'var(--bg)',
                color: 'var(--text)',
                fontSize: 13.5,
              }}
            >
              {gtgList.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.code} ({formatHours(g.currentHours)})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label
              htmlFor={`${idPrefix}-serial`}
              style={{ display: 'block', fontSize: '0.8rem', marginBottom: '4px' }}
            >
              N° de série du turbo à monter (ex. KLJ1234, GY7989)
            </label>
            <input
              id={`${idPrefix}-serial`}
              type="text"
              placeholder="Ex: KLJ1234"
              value={newSerial}
              onChange={(e) => setNewSerial(e.target.value)}
              list="turbo-serial-suggestions"
              style={{
                minHeight: 38,
                padding: '8px 11px',
                borderRadius: 8,
                border: '1px solid var(--border)',
                background: 'var(--bg)',
                color: 'var(--text)',
                fontSize: 13.5,
              }}
            />
            <datalist id="turbo-serial-suggestions">
              {units
                .filter((u) => u.status !== 'MONTE')
                .map((u) => (
                  <option key={u.id} value={u.serialNumber} />
                ))}
            </datalist>
          </div>
          <button type="submit" className="btn btn-accent">
            <RefreshCw size={15} /> Exécuter la permutation
          </button>
        </form>
        <p className="text-muted-12-mt">
          Toute permutation ou validation sur un turbo monté est automatiquement synchronisée avec la fiche{' '}
          <strong>TURBO GTG</strong> correspondante (Tableau de bord &amp; Planning Gantt).
        </p>
      </div>

      <div className="card">
        <h3 style={{ marginTop: 0, marginBottom: '12px' }}>
          Suivi des Turbos &amp; Cartouches (12 000 h / 48 000 h)
        </h3>
        <div style={{ overflowX: 'auto' }}>
          <table>
            <thead>
              <tr>
                <th>N° Série</th>
                <th>Statut / Affectation</th>
                <th>Révision (12 000 h)</th>
                <th>Cartouche (48 000 h)</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {[...units]
                .map((u) => ({
                  u,
                  eff: computeEffectiveTurboHours(u, equipments),
                  bars: computeTurboProgressBars(u, equipments),
                }))
                .sort((a, b) => {
                  const minA = Math.min(a.bars.overhaul.remainingHours, a.bars.cartridge.remainingHours);
                  const minB = Math.min(b.bars.overhaul.remainingHours, b.bars.cartridge.remainingHours);
                  if (Math.abs(minA - minB) > 0.001) return minA - minB;
                  return a.u.serialNumber.localeCompare(b.u.serialNumber, 'fr', { numeric: true });
                })
                .map(({ u, eff, bars }) => {
                  const gtg = u.mountedOnGtgId
                    ? gtgList.find((g) => g.id === u.mountedOnGtgId)
                    : undefined;

                return (
                  <tr key={u.id}>
                    <td>
                      <strong>{u.serialNumber}</strong>
                    </td>
                    <td>
                      {u.status === 'MONTE' && gtg ? (
                        <span className="pill green">Monté sur {gtg.code}</span>
                      ) : u.status === 'EN_MAINTENANCE' ? (
                        <span className="pill amber">En maintenance</span>
                      ) : (
                        <span className="pill blue">En stock</span>
                      )}
                    </td>
                    <td>
                      <MaintenanceProgressBar
                        title={`${formatHours(eff.overhaulHours)} / ${formatHours(TURBO_OVERHAUL_INTERVAL)}`}
                        progressRatio={bars.overhaul.progressRatio}
                        remainingHours={bars.overhaul.remainingHours}
                        level={bars.overhaul.level}
                      />
                    </td>
                    <td>
                      <MaintenanceProgressBar
                        title={`${formatHours(eff.cartridgeHours)} / ${formatHours(TURBO_CARTRIDGE_INTERVAL)}`}
                        progressRatio={bars.cartridge.progressRatio}
                        remainingHours={bars.cartridge.remainingHours}
                        level={bars.cartridge.level}
                      />
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          style={{ border: '1px solid var(--border)' }}
                          onClick={() => handleValidateMaintenance(u, true, false)}
                          title="Valider la révision 12 000 h (remet à zéro la révision, conserve la cartouche)"
                        >
                          <CheckCircle2 size={14} /> RAZ Révision
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          style={{ border: '1px solid var(--border)' }}
                          onClick={() => handleValidateMaintenance(u, true, true)}
                          title="Valider le remplacement de la cartouche 48 000 h"
                        >
                          <CheckCircle2 size={14} /> RAZ Cartouche
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          style={{ border: '1px solid var(--border)' }}
                          onClick={() => openEditModal(u)}
                          title="Modifier ou renommer ce turbo"
                        >
                          <Pencil size={14} /> Modifier
                        </button>
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          onClick={() => setPendingDelete(u)}
                          title="Supprimer cette ligne"
                        >
                          <Trash2 size={14} /> Supprimer
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {units.length === 0 && (
                <tr>
                  <td colSpan={5} className="empty-state-compact">
                    Aucun turbo enregistré. Utilisez le formulaire ci-dessus pour monter un turbo sur un GTG.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {editingUnit && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby={`${idPrefix}-edit-title`}
        >
          <div className="modal">
            <div className="row-between-mb-14">
              <h3 id={`${idPrefix}-edit-title`} className="mb-0">
                Modifier / Renommer le turbo
              </h3>
              <button
                type="button"
                className="btn btn-ghost modal-close-btn"
                onClick={() => {
                  setEditingUnit(null);
                  setEditError(null);
                }}
                aria-label="Fermer"
              >
                ×
              </button>
            </div>
            <form onSubmit={handleSaveEdit}>
              <div className="field">
                <label htmlFor={`${idPrefix}-edit-serial`}>N° de série</label>
                <input
                  id={`${idPrefix}-edit-serial`}
                  type="text"
                  value={editSerial}
                  onChange={(e) => {
                    setEditSerial(e.target.value);
                    setEditError(null);
                  }}
                  required
                />
              </div>
              <div className="modal-grid-2">
                <div className="field">
                  <label htmlFor={`${idPrefix}-edit-overhaul`}>
                    Heures révision (12 000 h)
                  </label>
                  <input
                    id={`${idPrefix}-edit-overhaul`}
                    type="number"
                    min="0"
                    step="0.01"
                    value={editOverhaul}
                    onChange={(e) => setEditOverhaul(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor={`${idPrefix}-edit-cartridge`}>
                    Heures cartouche (48 000 h)
                  </label>
                  <input
                    id={`${idPrefix}-edit-cartridge`}
                    type="number"
                    min="0"
                    step="0.01"
                    value={editCartridge}
                    onChange={(e) => setEditCartridge(e.target.value)}
                  />
                </div>
              </div>
              {editingUnit.status === 'MONTE' ? (
                <p className="text-muted-12">
                  Ce turbo est actuellement monté : si vous modifiez ses heures, la fiche{' '}
                  <strong>TURBO GTG</strong> correspondante (Tableau de bord &amp; Planning Gantt)
                  sera recalée automatiquement.
                </p>
              ) : (
                <div className="field">
                  <label htmlFor={`${idPrefix}-edit-status`}>Statut</label>
                  <select
                    id={`${idPrefix}-edit-status`}
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value as UnmountedTurboStatus)}
                  >
                    <option value="STOCK">En stock</option>
                    <option value="EN_MAINTENANCE">En maintenance</option>
                  </select>
                </div>
              )}
              {editError && (
                <p role="alert" className="text-red text-muted-12">
                  {editError}
                </p>
              )}
              <div className="modal-actions">
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => {
                    setEditingUnit(null);
                    setEditError(null);
                  }}
                >
                  Annuler
                </button>
                <button type="submit" className="btn btn-primary">
                  Enregistrer
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {pendingDelete && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby={`${idPrefix}-del-title`}
        >
          <div className="modal">
            <h3 id={`${idPrefix}-del-title`} className="mt-0">
              Supprimer le turbo « {pendingDelete.serialNumber} » ?
            </h3>
            <p className="text-muted-sm">
              {pendingDelete.status === 'MONTE'
                ? 'Attention : ce turbo est actuellement monté sur un GTG. Sa ligne sera retirée du suivi des turbos, mais la fiche équipement TURBO GTG et l’historique du Planning Gantt resteront intacts.'
                : 'Cette ligne sera retirée du suivi des turbos et cartouches. L’historique du Tableau de bord et du Planning Gantt restera intact.'}
            </p>
            <div className="modal-actions">
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setPendingDelete(null)}
              >
                Annuler
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={handleConfirmDelete}
              >
                Confirmer la suppression
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
