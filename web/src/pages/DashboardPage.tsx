import React, { useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import {
  computeMilestones,
  formatHours,
  URGENCY_LABELS,
} from '../domain/scheduleEngine';
import { Equipment, NocibeStoreData } from '../types/nocibe';

interface Props {
  data: NocibeStoreData;
  onSubmitWeeklyReading: (
    readingDate: string,
    note: string,
    updatedEquipments: Equipment[]
  ) => void;
}

export const DashboardPage: React.FC<Props> = ({
  data,
  onSubmitWeeklyReading,
}) => {
  const [showModal, setShowModal] = useState(false);
  const [readingDate, setReadingDate] = useState(data.profile.lastReadingDate);
  const [note, setNote] = useState('');
  const [hoursDraft, setHoursDraft] = useState<Record<string, string>>({});

  const milestones = useMemo(
    () => computeMilestones(data.equipments, data.profile.lastReadingDate),
    [data.equipments, data.profile.lastReadingDate]
  );

  const gtgList = data.equipments.filter((e) => e.category === 'GTG');
  const gtgRunning = gtgList.filter((e) => e.status === 'M').length;
  const gtgStopped = gtgList.filter((e) => e.status === 'A').map((e) => e.code);

  const sdmoList = data.equipments.filter((e) => e.category === 'SDMO');
  const sdmoRunning = sdmoList.filter((e) => e.status === 'M').length;
  const sdmoStopped = sdmoList.filter((e) => e.status === 'A').map((e) => e.code);

  const urgentCount = milestones.filter(
    (m) => m.urgency === 'OVERDUE' || m.urgency === 'IMMINENT'
  ).length;

  const openOrdersCount = data.purchaseOrders.filter(
    (o) => o.status !== 'LIVRE' && o.status !== 'ANNULE'
  ).length;

  const openModal = () => {
    const draft: Record<string, string> = {};
    data.equipments
      .filter((e) => e.hasHourCounter && !e.fixedCounter)
      .forEach((e) => {
        draft[e.id] = String(e.currentHours);
      });
    setHoursDraft(draft);
    setReadingDate(data.profile.lastReadingDate);
    setNote('');
    setShowModal(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const updated = data.equipments.map((eq) => {
      const raw = hoursDraft[eq.id];
      if (raw === undefined) return eq;
      const val = parseFloat(raw);
      if (Number.isNaN(val)) return eq;
      return {
        ...eq,
        previousHours: eq.currentHours,
        currentHours: Math.max(0, val),
      };
    });
    onSubmitWeeklyReading(readingDate, note, updated);
    setShowModal(false);
  };

  const urgencyBadgeClass = (u: string) => {
    if (u === 'OVERDUE' || u === 'OUT_OF_SERVICE') return 'pill red';
    if (u === 'IMMINENT' || u === 'REVISION') return 'pill amber';
    if (u === 'APPROACHING') return 'pill blue';
    return 'pill green';
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>Tableau de bord — {data.profile.plantName}</h2>
          <p>
            Dernier relevé : <strong>{data.profile.lastReadingDate}</strong>
          </p>
        </div>
        <button className="btn btn-accent" onClick={openModal}>
          <Plus size={16} /> Relevé hebdomadaire
        </button>
      </div>

      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-label">Groupes GTG (Hyundai)</div>
          <div className="kpi-value">
            {gtgRunning} / {gtgList.length} en marche
          </div>
          <div className={`kpi-sub ${gtgStopped.length > 0 ? 'warn' : ''}`}>
            {gtgStopped.length > 0
              ? `Arrêt : ${gtgStopped.join(', ')}`
              : 'Tous en service'}
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Groupes SDMO (Mitsubishi)</div>
          <div className="kpi-value">
            {sdmoRunning} / {sdmoList.length} en marche
          </div>
          <div className={`kpi-sub ${sdmoStopped.length > 0 ? 'warn' : ''}`}>
            {sdmoStopped.length > 0
              ? `Arrêt : ${sdmoStopped.join(', ')}`
              : 'Tous en service'}
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Échéances urgentes</div>
          <div className="kpi-value">{urgentCount}</div>
          <div className={`kpi-sub ${urgentCount > 0 ? 'warn' : ''}`}>
            Action &lt; 500 h
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Commandes DA ouvertes</div>
          <div className="kpi-value">{openOrdersCount}</div>
          <div className="kpi-sub">Suivi approvisionnement</div>
        </div>
      </div>

      <div className="card">
        <h3>Prochains jalons de maintenance</h3>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Équipement</th>
                <th>Heures actuelles</th>
                <th>Dernière maint.</th>
                <th>Prochain jalon</th>
                <th>Restant</th>
                <th>Estimation</th>
                <th>Urgence</th>
              </tr>
            </thead>
            <tbody>
              {milestones.map((m) => (
                <tr key={m.equipment.id}>
                  <td>
                    <strong>{m.equipment.code}</strong> — {m.equipment.name}
                  </td>
                  <td>{formatHours(m.equipment.currentHours)}</td>
                  <td>
                    <div>
                      {m.equipment.lastMajorHours > 0
                        ? formatHours(m.equipment.lastMajorHours)
                        : '—'}
                    </div>
                    {m.equipment.lastMaintenanceDate && (
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                        {m.equipment.lastMaintenanceDate}
                      </div>
                    )}
                  </td>
                  <td>
                    {m.milestoneLabel}
                    <div className="progress-track">
                      <div
                        className="progress-fill"
                        style={{ width: `${Math.round(m.progressFraction * 100)}%` }}
                      />
                    </div>
                  </td>
                  <td>{formatHours(m.remainingHours)}</td>
                  <td>{m.estimatedMonthLabel}</td>
                  <td>
                    <span className={urgencyBadgeClass(m.urgency)}>
                      {URGENCY_LABELS[m.urgency]}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {showModal && (
        <div className="modal-backdrop">
          <form className="modal" onSubmit={handleSave}>
            <h3>Saisie du relevé hebdomadaire</h3>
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
              <label>Note (optionnelle)</label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Ex: Relevé hebdomadaire semaine 48"
              />
            </div>
            {data.equipments
              .filter((e) => e.hasHourCounter && !e.fixedCounter)
              .map((eq) => (
                <div className="field" key={eq.id}>
                  <label>
                    {eq.code} — {eq.name} (actuel : {formatHours(eq.currentHours)})
                  </label>
                  <input
                    type="number"
                    step="1"
                    value={hoursDraft[eq.id] ?? ''}
                    onChange={(e) =>
                      setHoursDraft((prev) => ({ ...prev, [eq.id]: e.target.value }))
                    }
                  />
                </div>
              ))}
            <div className="modal-actions">
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setShowModal(false)}
              >
                Annuler
              </button>
              <button type="submit" className="btn btn-primary">
                Enregistrer
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
