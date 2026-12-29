import React, { useEffect, useId, useMemo, useState } from 'react';
import {
  buildPlanningMatrix,
  getEffectiveMaintenanceTiers,
  normalizeGammeKey,
  GanttCell,
  GanttRow,
  monthNameShort,
} from '../domain/scheduleEngine';
import {
  DEFECT_STATUS_LABELS,
  EQUIPMENT_CATEGORY_LABELS,
  EquipmentCategory,
  GANTT_CELL_LABELS,
  GanttCellType,
  MaintenanceOverride,
  NocibeStoreData,
  ORDER_STATUS_LABELS,
} from '../types/nocibe';
import { canUndoCompletion } from '../domain/completion';
import {
  getLinkedDefectsForEquipment,
  getLinkedOrdersForEquipment,
} from '../domain/equipmentRelations';

const LOT_SHORT_LABELS: Record<EquipmentCategory, string> = {
  GTG: 'GTG',
  SDMO: 'SDMO',
  TURBO: 'Turbos',
  AUXILIARY: 'Auxiliaires',
  COMPRESSOR: 'Compresseurs',
  BOILER: 'Chaudières',
  OTHER: 'Autres',
};

const LOT_ORDER: EquipmentCategory[] = [
  'GTG',
  'SDMO',
  'TURBO',
  'AUXILIARY',
  'COMPRESSOR',
  'BOILER',
  'OTHER',
];

const VALID_LOT_SET = new Set<string>(LOT_ORDER);
const PLANNING_HIDDEN_LOTS_KEY = 'nocibe_planning_hidden_lots';

function loadHiddenLots(): Set<EquipmentCategory> {
  try {
    const raw = localStorage.getItem(PLANNING_HIDDEN_LOTS_KEY);
    if (!raw) return new Set();
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(
      parsed.filter(
        (item): item is EquipmentCategory =>
          typeof item === 'string' && VALID_LOT_SET.has(item)
      )
    );
  } catch {
    return new Set();
  }
}

const GANTT_CELL_SYMBOLS: Record<GanttCellType, string> = {
  DONE: '✓',
  OVERDUE: '!',
  MAJOR: '★',
  INTERMEDIATE: '◆',
  MINOR: '•',
  CLEAR: '',
};

interface Props {
  data: NocibeStoreData;
  onSaveOverride: (ov: MaintenanceOverride) => void;
  onDeleteOverride: (id: string) => void;
}

export const PlanningPage: React.FC<Props> = ({
  data,
  onSaveOverride,
  onDeleteOverride,
}) => {
  const idPrefix = useId();
  const [selectedYear, setSelectedYear] = useState(data.profile.planningStartYear);
  const [hiddenLots, setHiddenLots] = useState<Set<EquipmentCategory>>(loadHiddenLots);

  useEffect(() => {
    try {
      localStorage.setItem(
        PLANNING_HIDDEN_LOTS_KEY,
        JSON.stringify(Array.from(hiddenLots))
      );
    } catch {
      // Ignore storage errors
    }
  }, [hiddenLots]);
  const [editing, setEditing] = useState<{
    equipmentKey: string;
    equipmentName: string;
    cell: GanttCell;
  } | null>(null);
  const [label, setLabel] = useState('');
  const [cellType, setCellType] = useState<GanttCellType>('DONE');
  const [note, setNote] = useState('');

  const [tierId, setTierId] = useState('');
  const [counter, setCounter] = useState('');

  const editedEq = data.equipments.find((e) => e.id === editing?.equipmentKey);
  const editedOv = data.overrides.find((o) => o.id === editing?.cell.overrideId);
  const tiers = editedEq ? getEffectiveMaintenanceTiers(editedEq) : [];
  const undoable = Boolean(editedEq && editedOv && canUndoCompletion(editedEq, editedOv));
  // Saisie déjà comptabilisée qui ne peut plus être annulée
  const locked = editedOv?.cellType === 'DONE' && !undoable;
  const linkedOrders = useMemo(
    () => (editedEq ? getLinkedOrdersForEquipment(editedEq, data.purchaseOrders) : []),
    [editedEq, data.purchaseOrders]
  );
  const linkedDefects = useMemo(
    () => (editedEq ? getLinkedDefectsForEquipment(editedEq, data.defects) : []),
    [editedEq, data.defects]
  );

  const rows = useMemo(
    () =>
      buildPlanningMatrix(
        data.equipments,
        data.overrides,
        data.profile.planningStartYear,
        data.profile.planningEndYear,
        data.profile.lastReadingDate
      ),
    [data]
  );

  const equipmentCategoryById = useMemo(
    () => new Map(data.equipments.map((eq) => [eq.id, eq.category])),
    [data.equipments]
  );

  const availableLots = useMemo(() => {
    const counts = new Map<EquipmentCategory, number>();
    for (const r of rows) {
      const cat = equipmentCategoryById.get(r.rowKey);
      if (cat) counts.set(cat, (counts.get(cat) ?? 0) + 1);
    }
    return LOT_ORDER.filter((cat) => counts.has(cat)).map((cat) => ({
      category: cat,
      label: LOT_SHORT_LABELS[cat],
      fullLabel: EQUIPMENT_CATEGORY_LABELS[cat],
      count: counts.get(cat) ?? 0,
    }));
  }, [rows, equipmentCategoryById]);

  const allLotsSelected = hiddenLots.size === 0;
  const noLotsSelected =
    availableLots.length > 0 &&
    availableLots.every((lot) => hiddenLots.has(lot.category));

  const toggleLot = (category: EquipmentCategory) => {
    setHiddenLots((prev) => {
      const next = new Set(prev);
      if (next.has(category)) {
        next.delete(category);
      } else {
        next.add(category);
      }
      return next;
    });
  };

  const toggleAllLots = () => {
    if (allLotsSelected) {
      setHiddenLots(new Set(availableLots.map((lot) => lot.category)));
    } else {
      setHiddenLots(new Set());
    }
  };

  const groupedSections = useMemo(() => {
    const order = [
      'GROUPE CENTRALE GTG (HYUNDAI H32/40)',
      'GROUPE CENTRALE SDMO (MITSUBISHI)',
      'TURBOCOMPRESSEURS CENTRALE GTG',
      'AUXILIAIRES & COMPRESSEURS',
    ];
    const map = new Map<string, GanttRow[]>();
    for (const s of order) map.set(s, []);
    for (const r of rows) {
      const cat = equipmentCategoryById.get(r.rowKey);
      if (cat && hiddenLots.has(cat)) continue;
      const list = map.get(r.sectionTitle) ?? [];
      list.push(r);
      map.set(r.sectionTitle, list);
    }
    return Array.from(map.entries()).filter(([, list]) => list.length > 0);
  }, [rows, hiddenLots, equipmentCategoryById]);

  const years = useMemo(() => {
    const list: number[] = [];
    for (
      let y = data.profile.planningStartYear;
      y <= data.profile.planningEndYear;
      y++
    ) {
      list.push(y);
    }
    return list;
  }, [data.profile.planningStartYear, data.profile.planningEndYear]);

  const months = Array.from({ length: 12 }, (_, i) => i + 1);

  const openEditor = (
    equipmentKey: string,
    equipmentName: string,
    cell: GanttCell
  ) => {
    setEditing({ equipmentKey, equipmentName, cell });
    setLabel(cell.label === '—' ? '' : cell.label);
    setCellType(cell.cellType);
    setNote(cell.note);
    const eq = data.equipments.find((e) => e.id === equipmentKey);
    const ov = data.overrides.find((o) => o.id === cell.overrideId);
    const match = eq
      ? getEffectiveMaintenanceTiers(eq).find(
          (t) =>
            normalizeGammeKey(t.gammeLabel) === normalizeGammeKey(cell.gammeLabel) &&
            (!ov?.tierType || t.tierType === ov.tierType)
        )
      : undefined;
    setTierId(match?.id ?? '');
    setCounter(String(ov?.completionCounterHours ?? eq?.currentHours ?? 0));
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    const id = `${editing.equipmentKey}_${editing.cell.year}_${editing.cell.month}`;
    if (cellType === 'CLEAR') {
      onDeleteOverride(id);
    } else {
      const tier = tiers.find((t) => t.id === tierId);
      const sameTier =
        tier && normalizeGammeKey(tier.gammeLabel) === normalizeGammeKey(editing.cell.gammeLabel);
      onSaveOverride({
        ...(cellType === 'DONE' && tier
          ? {
              tierType: tier.tierType,
              gammeLabel: tier.gammeLabel,
              completionCounterHours: editedEq?.hasHourCounter ? Number(counter) : undefined,
              occurrenceNumber: sameTier ? editing.cell.occurrenceNumber : undefined,
              targetCounterHours: sameTier ? editing.cell.targetCounterHours : undefined,
            }
          : {}),
        id,
        equipmentKey: editing.equipmentKey,
        year: editing.cell.year,
        month: editing.cell.month,
        label: label.trim() || GANTT_CELL_LABELS[cellType].slice(0, 10),
        cellType,
        note: note.trim(),
      });
    }
    setEditing(null);
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>Planning Prévisionnel Gantt</h2>
          <p>
            Gamme de maintenance du cycle + occurrence explicite + compteur cible séparé (cliquez sur une cellule pour modifier)
          </p>
        </div>
        <div className="tabs-bar" style={{ marginBottom: 0 }}>
          {years.map((y) => (
            <button
              key={y}
              className={`tab-chip ${selectedYear === y ? 'active' : ''}`}
              onClick={() => setSelectedYear(y)}
            >
              Année {y}
            </button>
          ))}
        </div>
      </div>

      <div className="card">
        {availableLots.length > 0 && (
          <div
            role="group"
            aria-label="Filtrer le planning par lot d'équipements"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '8px 14px',
              marginBottom: '12px',
              paddingBottom: '10px',
              borderBottom: '1px solid var(--border)',
            }}
          >
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px 14px', alignItems: 'center' }}>
              <span
                style={{
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  color: 'var(--text-muted)',
                  textTransform: 'uppercase',
                  letterSpacing: '0.03em',
                }}
              >
                Lots :
              </span>
              {availableLots.map((lot) => {
                const checked = !hiddenLots.has(lot.category);
                return (
                  <label
                    key={lot.category}
                    title={lot.fullLabel}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      fontSize: '0.82rem',
                      fontWeight: checked ? 600 : 400,
                      color: checked ? 'var(--text)' : 'var(--text-muted)',
                      cursor: 'pointer',
                      userSelect: 'none',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleLot(lot.category)}
                      style={{
                        width: '15px',
                        height: '15px',
                        margin: 0,
                        accentColor: 'var(--accent)',
                        cursor: 'pointer',
                      }}
                    />
                    <span>
                      {lot.label} ({lot.count})
                    </span>
                  </label>
                );
              })}
            </div>
            {availableLots.length > 1 && (
              <button
                type="button"
                className="btn btn-ghost"
                onClick={toggleAllLots}
                style={{ padding: '4px 10px', fontSize: '0.76rem' }}
              >
                {allLotsSelected ? 'Tout décocher' : 'Tout cocher'}
              </button>
            )}
          </div>
        )}

        <div className="legend">
          <span>
            <i className="swatch cell-OVERDUE" aria-hidden="true" /> ! Imminent / En retard
          </span>
          <span>
            <i className="swatch cell-MAJOR" aria-hidden="true" /> ★ Révision majeure (ex. 12 000 h / 8 000 h)
          </span>
          <span>
            <i className="swatch cell-INTERMEDIATE" aria-hidden="true" /> ◆ Entretien intermédiaire (ex. 6 000 h / 4 000 h)
          </span>
          <span>
            <i className="swatch cell-DONE" aria-hidden="true" /> ✓ Déjà effectué
          </span>
          <span>
            <i className="swatch cell-MINOR" aria-hidden="true" /> • Entretien mineur (ex. 3 000 h / 2 000 h)
          </span>
        </div>

        <div className="table-wrap">
          <table className="gantt-table">
            <thead>
              <tr>
                <th className="gantt-sticky-col">Équipement</th>
                <th>Cumul compteur</th>
                {months.map((m) => (
                  <th key={m} style={{ textAlign: 'center' }}>
                    {monthNameShort(m)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {noLotsSelected || groupedSections.length === 0 ? (
                <tr>
                  <td
                    colSpan={14}
                    style={{
                      textAlign: 'center',
                      padding: '28px 16px',
                      color: 'var(--text-muted)',
                      fontSize: '0.9rem',
                    }}
                  >
                    Cochez au moins un lot d&apos;équipements pour afficher le planning.
                  </td>
                </tr>
              ) : (
                groupedSections.map(([sectionTitle, sectionRows]) => (
                <React.Fragment key={sectionTitle}>
                  <tr className="gantt-section-row">
                    <td colSpan={14}>{sectionTitle}</td>
                  </tr>
                  {sectionRows.map((row) => (
                    <tr key={row.rowKey}>
                      <td className="gantt-sticky-col">
                        <strong>{row.displayName}</strong>
                      </td>
                      <td style={{ whiteSpace: 'nowrap' }}>{row.currentHoursText}</td>
                      {months.map((m) => {
                        const cell = row.cells[`${selectedYear}_${m}`];
                        const hasMaintenance = cell && cell.label !== '—';
                        const symbol = cell ? GANTT_CELL_SYMBOLS[cell.cellType] : '';
                        return (
                          <td
                            key={m}
                            className={`gantt-cell cell-${cell?.cellType ?? 'CLEAR'}`}
                            title={
                              cell?.tooltipText ||
                              cell?.note ||
                              GANTT_CELL_LABELS[cell?.cellType ?? 'CLEAR']
                            }
                            onClick={() =>
                              cell && openEditor(row.rowKey, row.displayName, cell)
                            }
                          >
                            {hasMaintenance ? (
                              <div>
                                <div>
                                  {symbol && (
                                    <span aria-hidden="true" style={{ marginRight: 3 }}>
                                      {symbol}
                                    </span>
                                  )}
                                  {cell.gammeLabel || cell.label}
                                </div>
                                {cell.occurrenceLabel && (
                                  <div style={{ fontSize: 9.5, fontWeight: 700, opacity: 0.95 }}>
                                    {cell.occurrenceLabel}
                                  </div>
                                )}
                                {cell.targetCounterHours !== undefined && (
                                  <div style={{ fontSize: 9, fontWeight: 500, opacity: 0.85 }}>
                                    {cell.subLabel || `Compteur : ${cell.targetCounterHours.toLocaleString('fr-FR')} h`}
                                  </div>
                                )}
                              </div>
                            ) : (
                              <span>—</span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </React.Fragment>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {editing && (
        <div className="modal-backdrop">
          <form className="modal" onSubmit={handleSave}>
            <h3>
              {editing.equipmentName} — {monthNameShort(editing.cell.month)}{' '}
              {editing.cell.year}
            </h3>
            {editing.cell.tooltipText && (
              <p style={{ fontSize: 12.5, color: 'var(--text-muted)', marginBottom: 12 }}>
                {editing.cell.tooltipText}
              </p>
            )}
            {editedEq && (
              <div className="linked-entity-box">
                <div className="linked-entity-title">
                  Commandes DA / LC &amp; Défauts liés à {editedEq.code}
                </div>
                {linkedOrders.length === 0 && linkedDefects.length === 0 ? (
                  <div className="text-muted-12">
                    Aucune commande DA ni défaut actif rattaché à cet équipement.
                  </div>
                ) : (
                  <div className="linked-entity-list">
                    {linkedOrders.map((po) => (
                      <div key={po.id} className="linked-entity-row">
                        <span>
                          <strong>{po.daNumber || po.lcNumber}</strong>
                          {po.daNumber && po.lcNumber ? ` / ${po.lcNumber}` : ''} — {po.designation}
                        </span>
                        <span
                          className={`pill ${
                            po.status === 'LIVRE'
                              ? 'green'
                              : po.status === 'ANNULE'
                              ? 'neutral'
                              : po.status === 'CONFIRME'
                              ? 'blue'
                              : 'amber'
                          }`}
                        >
                          {ORDER_STATUS_LABELS[po.status]}
                        </span>
                      </div>
                    ))}
                    {linkedDefects.map((def) => (
                      <div key={def.id} className="linked-entity-row">
                        <span>
                          <strong>Défaut</strong> — {def.description}
                        </span>
                        <span
                          className={`pill ${
                            def.status === 'RESOLU'
                              ? 'green'
                              : def.status === 'EN_COURS'
                              ? 'amber'
                              : 'red'
                          }`}
                        >
                          {DEFECT_STATUS_LABELS[def.status]}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
            <div className="field">
              <label htmlFor={`${idPrefix}-cell-type`}>Type de cellule</label>
              <select
                id={`${idPrefix}-cell-type`}
                value={cellType}
                onChange={(e) => setCellType(e.target.value as GanttCellType)}
              >
                {(Object.keys(GANTT_CELL_LABELS) as GanttCellType[]).map((t) => (
                  <option key={t} value={t}>
                    {GANTT_CELL_LABELS[t]}
                  </option>
                ))}
              </select>
            </div>
            {cellType === 'DONE' && !locked && (
              <>
                <div className="field">
                  <label htmlFor={`${idPrefix}-tier-id`}>Palier réalisé</label>
                  <select id={`${idPrefix}-tier-id`} value={tierId} onChange={(e) => setTierId(e.target.value)} required>
                    <option value="">Choisir…</option>
                    {tiers.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.gammeLabel} (palier {t.intervalHours.toLocaleString('fr-FR')} h)
                      </option>
                    ))}
                  </select>
                </div>
                {editedEq?.hasHourCounter && (
                  <div className="field">
                    <label htmlFor={`${idPrefix}-counter`}>Compteur au moment de l’entretien (h)</label>
                    <input
                      id={`${idPrefix}-counter`}
                      type="number"
                      step="any"
                      required
                      min={
                        tiers.find((t) => t.id === tierId)?.tierType === 'MAJOR'
                          ? undoable
                            ? editedOv!.undo!.before.lastMajorHours
                            : editedEq.lastMajorHours
                          : 0
                      }
                      value={counter}
                      onChange={(e) => setCounter(e.target.value)}
                    />
                  </div>
                )}
              </>
            )}
            {locked && (
              <p style={{ fontSize: 12.5, color: 'var(--text-muted)', marginBottom: 12 }}>
                Entretien déjà comptabilisé et non annulable (saisie ancienne ou entretien plus
                récent). Modifier ou effacer la case ne change pas les compteurs de l’équipement.
              </p>
            )}
            {cellType !== 'CLEAR' && (
              <>
                <div className="field">
                  <label htmlFor={`${idPrefix}-label`}>Libellé court (ex: Entretien 3 000 h, OK)</label>
                  <input
                    id={`${idPrefix}-label`}
                    type="text"
                    value={label}
                    onChange={(e) => setLabel(e.target.value)}
                    maxLength={24}
                  />
                </div>
                <div className="field">
                  <label htmlFor={`${idPrefix}-note`}>Note / Observation</label>
                  <input
                    id={`${idPrefix}-note`}
                    type="text"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                  />
                </div>
              </>
            )}
            <div className="modal-actions">
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setEditing(null)}
              >
                Annuler
              </button>
              <button type="submit" className="btn btn-primary">
                Appliquer
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
