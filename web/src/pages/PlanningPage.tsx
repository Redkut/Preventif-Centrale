import React, { useMemo, useState } from 'react';
import {
  buildPlanningMatrix,
  GanttCell,
  monthNameShort,
} from '../domain/scheduleEngine';
import {
  GANTT_CELL_LABELS,
  GanttCellType,
  MaintenanceOverride,
  NocibeStoreData,
} from '../types/nocibe';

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
  const [selectedYear, setSelectedYear] = useState(data.profile.planningStartYear);
  const [editing, setEditing] = useState<{
    equipmentKey: string;
    equipmentName: string;
    cell: GanttCell;
  } | null>(null);
  const [label, setLabel] = useState('');
  const [cellType, setCellType] = useState<GanttCellType>('DONE');
  const [note, setNote] = useState('');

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
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    const id = `${editing.equipmentKey}_${editing.cell.year}_${editing.cell.month}`;
    if (cellType === 'CLEAR') {
      onDeleteOverride(id);
    } else {
      onSaveOverride({
        id,
        equipmentKey: editing.equipmentKey,
        year: editing.cell.year,
        month: editing.cell.month,
        label: label.trim() || GANTT_CELL_LABELS[cellType].slice(0, 6),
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
          <p>Cliquez sur une cellule pour modifier ou marquer un entretien</p>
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
        <div className="legend">
          <span>
            <i className="swatch cell-OVERDUE" /> En retard / Urgent
          </span>
          <span>
            <i className="swatch cell-MAJOR" /> Entretien majeur
          </span>
          <span>
            <i className="swatch cell-INTERMEDIATE" /> Intermédiaire
          </span>
          <span>
            <i className="swatch cell-DONE" /> Déjà effectué
          </span>
          <span>
            <i className="swatch cell-MINOR" /> Mineur / Nominal
          </span>
        </div>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Équipement</th>
                <th>Heures</th>
                {months.map((m) => (
                  <th key={m} style={{ textAlign: 'center' }}>
                    {monthNameShort(m)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.rowKey}>
                  <td>
                    <strong>{row.displayName}</strong>
                  </td>
                  <td>{row.currentHoursText}</td>
                  {months.map((m) => {
                    const cell = row.cells[`${selectedYear}_${m}`];
                    return (
                      <td
                        key={m}
                        className={`gantt-cell cell-${cell?.cellType ?? 'MINOR'}`}
                        title={cell?.note || GANTT_CELL_LABELS[cell?.cellType ?? 'MINOR']}
                        onClick={() =>
                          cell && openEditor(row.rowKey, row.displayName, cell)
                        }
                      >
                        <div>{cell?.label ?? '—'}</div>
                        {cell?.subLabel && (
                          <div style={{ fontSize: 9.5, fontWeight: 500, opacity: 0.85 }}>
                            {cell.subLabel}
                          </div>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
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
            <div className="field">
              <label>Type de cellule</label>
              <select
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
            {cellType !== 'CLEAR' && (
              <>
                <div className="field">
                  <label>Libellé court (ex: 78k, OK, Rév.)</label>
                  <input
                    type="text"
                    value={label}
                    onChange={(e) => setLabel(e.target.value)}
                    maxLength={12}
                  />
                </div>
                <div className="field">
                  <label>Note / Observation</label>
                  <input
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
