import React, { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { NocibeStoreData } from '../types/nocibe';

interface FamilyAvailabilityItem {
  categoryKey: string;
  label: string;
  runningCount: number;
  stoppedCount: number;
  standbyCount: number;
  totalCount: number;
}

interface Props {
  data: NocibeStoreData;
  familyAvailability: FamilyAvailabilityItem[];
}

export const DashboardCharts: React.FC<Props> = ({ data, familyAvailability }) => {
  const equipmentHoursData = useMemo(() => {
    return data.equipments
      .filter((eq) => eq.hasHourCounter)
      .map((eq) => ({
        code: eq.code,
        Actuel: Math.round(eq.currentHours ?? 0),
      }));
  }, [data.equipments]);

  const availabilityData = useMemo(() => {
    return familyAvailability
      .filter((f) => ['GTG', 'SDMO', 'TURBO', 'HFO_LO_FCM_CENT'].includes(f.categoryKey))
      .map((f) => ({
        name: f.label.replace('Groupes ', ''),
        EnMarche: f.runningCount,
        Arret: f.stoppedCount,
        Surveillance: f.standbyCount,
      }));
  }, [familyAvailability]);

  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))',
        gap: '16px',
        marginBottom: '16px',
      }}
    >
      <div className="card" style={{ marginBottom: 0 }}>
        <h3 style={{ marginTop: 0, marginBottom: '12px', fontSize: '1rem' }}>
          Tendance des heures de marche par équipement
        </h3>
        {equipmentHoursData.length === 0 ? (
          <p style={{ color: '#64748b', fontSize: '0.9rem' }}>
            Aucun équipement avec compteur horaire.
          </p>
        ) : (
          <div style={{ width: '100%', height: 240 }}>
            <ResponsiveContainer>
              <BarChart data={equipmentHoursData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="code" tick={{ fontSize: 10 }} interval={0} angle={-20} textAnchor="end" height={45} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="Actuel" name="Heures actuelles" fill="#0284c7" barSize={16} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      <div className="card" style={{ marginBottom: 0 }}>
        <h3 style={{ marginTop: 0, marginBottom: '12px', fontSize: '1rem' }}>
          Disponibilité par famille d'équipements
        </h3>
        {availabilityData.length === 0 ? (
          <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>
            Aucune donnée de disponibilité par famille.
          </p>
        ) : (
          <div style={{ width: '100%', height: 240 }}>
            <ResponsiveContainer>
              <BarChart
                data={availabilityData}
                layout="vertical"
                margin={{ top: 8, right: 16, left: 8, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                <YAxis type="category" dataKey="name" width={110} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="EnMarche" name="En marche (M)" stackId="a" fill="#16a34a" barSize={16} />
                <Bar dataKey="Arret" name="Arrêt / Hors service (A)" stackId="a" fill="#dc2626" barSize={16} />
                <Bar dataKey="Surveillance" name="Surveillance (S)" stackId="a" fill="#f59e0b" barSize={16} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </div>
  );
};
