import React, { useId, useMemo, useState } from 'react';
import { RefreshCw, CheckCircle2 } from 'lucide-react';
import {
  completeTurboMaintenance,
  computeEffectiveTurboHours,
  computeTurboProgressBars,
  getDefaultTurboUnits,
  swapTurboOnGtg,
  TURBO_CARTRIDGE_INTERVAL,
  TURBO_OVERHAUL_INTERVAL,
} from '../domain/turboManager';
import { formatHours } from '../domain/scheduleEngine';
import { MaintenanceProgressBar } from './MaintenanceProgressBar';
import { Equipment, TurboUnit } from '../types/nocibe';

interface Props {
  equipments: Equipment[];
  turboUnits?: TurboUnit[];
  onSaveTurboUnits: (units: TurboUnit[]) => void;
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

  const handleSwap = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSerial.trim()) return;
    const next = swapTurboOnGtg(units, equipments, selectedGtgId, newSerial);
    onSaveTurboUnits(next);
    setNewSerial('');
  };

  const handleValidateMaintenance = (
    turboId: string,
    resetOverhaul: boolean,
    resetCartridge: boolean
  ) => {
    const next = completeTurboMaintenance(units, equipments, turboId, {
      resetOverhaul,
      resetCartridge,
    });
    onSaveTurboUnits(next);
  };

  return (
    <div>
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
      </div>

      <div className="card">
        <h3 style={{ marginTop: 0, marginBottom: '12px' }}>
          Suivi des Turbos & Cartouches (12 000 h / 48 000 h)
        </h3>
        <div style={{ overflowX: 'auto' }}>
          <table>
            <thead>
              <tr>
                <th>N° Série</th>
                <th>Statut / Affectation</th>
                <th>Révision (12 000 h)</th>
                <th>Cartouche (48 000 h)</th>
                <th>Actions de validation</th>
              </tr>
            </thead>
            <tbody>
              {units.map((u) => {
                const eff = computeEffectiveTurboHours(u, equipments);
                const bars = computeTurboProgressBars(u, equipments);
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
                          className="btn btn-ghost"
                          style={{ padding: '6px 10px', fontSize: 12, border: '1px solid var(--border)' }}
                          onClick={() => handleValidateMaintenance(u.id, true, false)}
                          title="Valider la révision 12 000 h (remet à zéro la révision, conserve la cartouche)"
                        >
                          <CheckCircle2 size={14} /> RAZ Révision
                        </button>
                        <button
                          className="btn btn-ghost"
                          style={{ padding: '6px 10px', fontSize: 12, border: '1px solid var(--border)' }}
                          onClick={() => handleValidateMaintenance(u.id, true, true)}
                          title="Valider le remplacement de la cartouche 48 000 h"
                        >
                          <CheckCircle2 size={14} /> RAZ Cartouche
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
