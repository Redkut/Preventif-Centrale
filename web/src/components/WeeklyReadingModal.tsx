import React, { useEffect, useMemo, useRef, useState } from 'react';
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

function frenchDateToIso(value: string): string {
  const trimmed = value.trim();
  const fr = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(trimmed);
  if (fr) return `${fr[3]}-${fr[2]}-${fr[1]}`;
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function isoDateToFrench(iso: string, fallback: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!m) return fallback;
  return `${m[3]}/${m[2]}/${m[1]}`;
}

export const WeeklyReadingModal: React.FC<WeeklyReadingModalProps> = ({
  isOpen,
  equipments,
  defaultReadingDate,
  onClose,
  onSubmit,
}) => {
  const [readingDateIso, setReadingDateIso] = useState(() =>
    frenchDateToIso(defaultReadingDate)
  );
  const [note, setNote] = useState('');
  const [search, setSearch] = useState('');
  const [hoursDraft, setHoursDraft] = useState<Record<string, string>>({});
  const [confirmDecreasePending, setConfirmDecreasePending] = useState(false);

  const dialogRef = useRef<HTMLFormElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const editableEquipments = useMemo(
    () =>
      [...equipments]
        .filter((e) => e.hasHourCounter && !e.fixedCounter && e.category !== 'TURBO')
        .sort((a, b) => a.orderNumber - b.orderNumber),
    [equipments]
  );

  useEffect(() => {
    if (!isOpen) return;
    previousFocusRef.current = document.activeElement as HTMLElement | null;
    const draft: Record<string, string> = {};
    editableEquipments.forEach((eq) => {
      draft[eq.id] = String(eq.currentHours);
    });
    setHoursDraft(draft);
    setReadingDateIso(frenchDateToIso(defaultReadingDate));
    setNote('');
    setSearch('');
    setConfirmDecreasePending(false);

    const timer = window.setTimeout(() => {
      const firstInput = dialogRef.current?.querySelector<HTMLElement>(
        'input, button, select, textarea'
      );
      firstInput?.focus();
    }, 0);

    return () => {
      window.clearTimeout(timer);
      previousFocusRef.current?.focus();
    };
  }, [isOpen, defaultReadingDate, editableEquipments]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key === 'Tab' && dialogRef.current) {
        const focusables = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(
            'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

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

  const decreasedEquipments = editableEquipments.filter((eq) => {
    const raw = hoursDraft[eq.id];
    if (raw === undefined) return false;
    const val = parseFloat(raw);
    return Number.isFinite(val) && val >= 0 && val < eq.currentHours;
  });

  const commitReading = () => {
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
      isoDateToFrench(readingDateIso, defaultReadingDate),
      note.trim(),
      updatedEquipments
    );
    onClose();
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (decreasedEquipments.length > 0 && !confirmDecreasePending) {
      setConfirmDecreasePending(true);
      return;
    }
    commitReading();
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <form
        ref={dialogRef}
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
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={onClose}
            aria-label="Fermer la modale"
          >
            ×
          </button>
        </div>

        <div className="modal-grid-2">
          <div className="field">
            <label htmlFor="weekly-reading-date">Date du relevé</label>
            <input
              id="weekly-reading-date"
              type="date"
              value={readingDateIso}
              onChange={(e) => setReadingDateIso(e.target.value)}
              required
            />
          </div>
          <div className="field">
            <label htmlFor="weekly-reading-note">Note / Semaine (optionnelle)</label>
            <input
              id="weekly-reading-note"
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Ex: Relevé hebdomadaire semaine 49"
            />
          </div>
        </div>

        <div className="field search-input-wrap">
          <Search size={15} className="search-icon" aria-hidden="true" />
          <input
            type="text"
            aria-label="Filtrer un compteur par code, nom ou famille"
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
                    onChange={(e) => {
                      setConfirmDecreasePending(false);
                      setHoursDraft((prev) => ({
                        ...prev,
                        [eq.id]: e.target.value,
                      }));
                    }}
                  />
                  <div className="reading-delta-slot">
                    {isDecrease ? (
                      <span
                        className="pill red"
                        title="Le compteur saisi est inférieur à la valeur actuelle"
                      >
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

        {confirmDecreasePending && decreasedEquipments.length > 0 && (
          <div
            role="alert"
            className="tier-validation-warn"
            style={{ margin: '0 22px 8px', flexShrink: 0 }}
          >
            <AlertTriangle size={14} style={{ verticalAlign: 'middle', marginRight: 6 }} />
            Attention : {decreasedEquipments.length} compteur(s) en baisse (
            {decreasedEquipments.map((eq) => eq.code).join(', ')}). Cliquez à nouveau sur
            « Confirmer la baisse et enregistrer » pour valider.
          </div>
        )}

        <div className="modal-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Annuler
          </button>
          <button
            type="submit"
            className={`btn ${confirmDecreasePending ? 'btn-danger' : 'btn-primary'}`}
          >
            {confirmDecreasePending
              ? 'Confirmer la baisse et enregistrer'
              : `Enregistrer le relevé (${modifiedCount} modifié${modifiedCount > 1 ? 's' : ''})`}
          </button>
        </div>
      </form>
    </div>
  );
};
