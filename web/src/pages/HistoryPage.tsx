import React, { useState } from 'react';
import { CalendarClock, Plus } from 'lucide-react';
import { WeeklyReadingModal } from '../components/WeeklyReadingModal';
import { formatHours } from '../domain/scheduleEngine';
import { Equipment, NocibeStoreData } from '../types/nocibe';

interface Props {
  data: NocibeStoreData;
  onSubmitWeeklyReading: (
    readingDate: string,
    note: string,
    updatedEquipments: Equipment[]
  ) => void;
}

export const HistoryPage: React.FC<Props> = ({
  data,
  onSubmitWeeklyReading,
}) => {
  const [showModal, setShowModal] = useState(false);

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>Historique des relevés hebdomadaires</h2>
          <p>
            Journal des relevés horaires enregistrés manuellement ({data.hourReadings.length} entrée{data.hourReadings.length > 1 ? 's' : ''})
          </p>
        </div>
        <button className="btn btn-accent" onClick={() => setShowModal(true)}>
          <Plus size={16} /> Nouveau relevé hebdomadaire
        </button>
      </div>

      <div className="card">
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Date du relevé</th>
                <th>Équipements mis à jour</th>
                <th>Note / Observation</th>
                <th>Enregistré le</th>
              </tr>
            </thead>
            <tbody>
              {data.hourReadings.length === 0 ? (
                <tr>
                  <td colSpan={4} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                    Aucun relevé enregistré pour le moment.
                  </td>
                </tr>
              ) : (
                data.hourReadings.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <CalendarClock size={15} />
                        <strong>{r.readingDate}</strong>
                      </div>
                    </td>
                    <td>{r.updatedCount} équipement{r.updatedCount > 1 ? 's' : ''}</td>
                    <td>{r.note || '—'}</td>
                    <td style={{ color: 'var(--text-muted)', fontSize: 12 }}>
                      {new Date(r.createdAtMillis).toLocaleString('fr-FR')}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <WeeklyReadingModal
        isOpen={showModal}
        equipments={data.equipments}
        defaultReadingDate={data.profile.lastReadingDate}
        onClose={() => setShowModal(false)}
        onSubmit={(readingDate, note, updatedEquipments) => {
          onSubmitWeeklyReading(readingDate, note, updatedEquipments);
          setShowModal(false);
        }}
      />
    </div>
  );
};
