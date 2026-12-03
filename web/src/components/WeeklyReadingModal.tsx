import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Search } from 'lucide-react';
import { formatHours } from '../domain/scheduleEngine';
import { Equipment, EQUIPMENT_CATEGORY_LABELS } from '../types/nocibe';

export interface WeeklyReadingModalProps {
  isOpen: boolean;
  equipments: Equipment[];
  defaultReadingDate: string;
  onClose: () => void;
  onSubmit: (
    readingDate: string,
    note: string,
    updatedEquipments: Equipment[]
  ) => void;
}

export const WeeklyReadingModal: React.FC<WeeklyReadingModalProps> = ({
  isOpen,
  equipments,
  defaultReadingDate,
  onClose,
  onSubmit,
}) => {
  const [readingDate, setReadingDate] = useState(defaultReadingDate);
  const [note, setNote] = useState('');
  const [search, setSearch] = useState('');
  const [hoursDraft, setHoursDraft] = useState<Record<string, string>>({});

  const editableEquipments = useMemo(
    () =>
      [...equipments]
        .filter((e) => e.hasHourCounter && !e.fixedCounter && e.category !== 'TURBO')
        .sort((a, b) => a.orderNumber - b.orderNumber),
    [equipments]
  );

  useEffect(() => {
    if (!isOpen) return;
    const draft: Record<string, string> = {};
    editableEquipments.forEach((eq) => {
      draft[eq.id] = String(eq.currentHours);
    });
    setHoursDraft(draft);
    setReadingDate(defaultReadingDate);
    setNote('');
    setSearch('');
  }, [isOpen, defaultReadingDate, editableEquipments]);

  if (!isOpen) return null;

  const q = search.trim().toLowerCase();
  const filtered = editableEquipments.filter(
    (eq) =>
      !q ||
      eq.code.toLowerCase().includes(q) ||
      eq.name.toLowerCase().includes(q) ||
      EQUIPMENT_CATEGORY_LABELS[eq.category].toLowerCase().includes(q)
  );

  const modifiedCount = editableEquipments.filter((eq) => {
    const raw = hoursDraft[eq.id];
    if (raw === undefined) return false;
    const val = parseFloat(raw);
    return Number.isFinite(val) && Math.max(0, val) !== eq.currentHours;
  }).length;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const step1 = equipments.map((eq) => {
      if (eq.category === 'TURBO') return eq;
      const raw = hoursDraft[eq.id];
      if (raw === undefined || !eq.hasHourCounter || eq.fixedCounter) return eq;
      const val = parseFloat(raw);
      if (!Number.isFinite(val)) return eq;
      const nextHours = Math.round(Math.max(0, val) * 100) / 100;
      return {
        ...eq,
        previousHours: eq.currentHours,
        currentHours: nextHours,
      };
    });

    const gtgById = new Map(
      step1.filter((eq) => eq.category === 'GTG').map((eq) => [eq.id, eq])
    );
    const updatedEquipments = step1.map((eq) => {
      if (eq.category !== 'TURBO') return eq;
      const match =
        eq.id.match(/^turbo_(gtg_\d+)$/) || eq.code.match(/GTG\s*(\d+)/i);
      const gtgId = match
        ? match[1].startsWith('gtg_')
          ? match[1]
          : `gtg_${match[1]}`
        : null;
      const gtg = gtgId ? gtgById.get(gtgId) : undefined;
      if (!gtg || gtg.currentHours === eq.currentHours) return eq;
      return {
        ...eq,
        previousHours: eq.currentHours,
        currentHours: gtg.currentHours,
      };
    });

    onSubmit(
      readingDate.trim() || defaultReadingDate,
      note.trim(),
      updatedEquipments
    );
    onClose();
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <form
        className="modal modal-wide"
        role="dialog"
        aria-modal="true"
        aria-label="Saisie du relevé hebdomadaire"
        onSubmit={handleSave}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header-row">
          <div>
            <h3>Saisie du relevé hebdomadaire</h3>
            <p className="modal-subtitle">
              {editableEquipments.length} compteurs relevables •{' '}
              <strong>{modifiedCount}</strong> modifié(s)
            </p>
          </div>
        </div>

        <div className="modal-grid-2">
          <div className="field">
            <label>Date du relevé (JJ/MM/AAAA)</label>
            <input
              type="text"
              value={readingDate}
              onChange={(e) => setReadingDate(e.target.value)}
              required
            />
          </div>
          <div className="field">
            <label>Note / Semaine (optionnelle)</label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Ex: Relevé hebdomadaire semaine 49"
            />
          </div>
        </div>

        <div className="field search-input-wrap">
          <Search size={15} className="search-icon" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filtrer un compteur par code, nom ou famille..."
          />
        </div>

        <div className="reading-list-scroll">
          {filtered.map((eq) => {
            const raw = hoursDraft[eq.id] ?? String(eq.currentHours);
            const parsed = parseFloat(raw);
            const isValid = Number.isFinite(parsed) && parsed >= 0;
            const delta = isValid
              ? Math.round((parsed - eq.currentHours) * 100) / 100
              : 0;
            const isDecrease = isValid && delta < 0;

            return (
              <div className="reading-item-row" key={eq.id}>
                <div className="reading-item-meta">
                  <div className="reading-item-title">
                    <strong>{eq.code}</strong> — {eq.name}
                  </div>
                  <div className="reading-item-sub">
                    Compteur actuel : <strong>{formatHours(eq.currentHours)}</strong>
                  </div>
                </div>
                <div className="reading-item-input">
                  <input
                    type="number"
                    min={0}
                    step="any"
                    aria-label={`Nouveau compteur ${eq.code}`}
                    value={raw}
                    onChange={(e) =>
                      setHoursDraft((prev) => ({
                        ...prev,
                        [eq.id]: e.target.value,
                      }))
                    }
                  />
                  <div className="reading-delta-slot">
                    {isDecrease ? (
                      <span className="pill red" title="Le compteur saisi est inférieur à la valeur actuelle">
                        <AlertTriangle size={11} /> {formatHours(delta)}
                      </span>
                    ) : delta > 0 ? (
                      <span className="pill green">+{formatHours(delta)}</span>
                    ) : (
                      <span className="pill neutral">0 h</span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
          {filtered.length === 0 && (
            <div className="empty-state-compact">
              Aucun équipement avec compteur modifiable ne correspond à « {search} ».
            </div>
          )}
        </div>

        <div className="modal-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Annuler
          </button>
          <button type="submit" className="btn btn-primary">
            Enregistrer le relevé ({modifiedCount} modifié{modifiedCount > 1 ? 's' : ''})
          </button>
        </div>
      </form>
    </div>
  );
};
