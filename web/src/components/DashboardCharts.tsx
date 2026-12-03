import React, { useMemo } from 'react';
import {
  Area,
  AreaChart,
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
  totalCount: number;
}

interface Props {
  data: NocibeStoreData;
  familyAvailability: FamilyAvailabilityItem[];
}

export const DashboardCharts: React.FC<Props> = ({ data, familyAvailability }) => {
  const readingTrend = useMemo(() => {
    return [...data.hourReadings]
      .slice(-12)
      .map((r) => ({
        date: r.readingDate,
        GTG: Math.round(r.totalGtgHours ?? 0),
        SDMO: Math.round(r.totalSdmoHours ?? 0),
      }));
  }, [data.hourReadings]);

  const availabilityData = useMemo(() => {
    return familyAvailability
      .filter((f) => ['GTG', 'SDMO', 'TURBO', 'HFO_LO_FCM_CENT'].includes(f.categoryKey))
      .map((f) => ({
        name: f.label.replace('Groupes ', ''),
        EnMarche: f.runningCount,
        Arret: f.stoppedCount,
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
          Tendance des heures de marche (GTG vs SDMO)
        </h3>
        {readingTrend.length === 0 ? (
          <p style={{ color: '#64748b', fontSize: '0.9rem' }}>
            Aucun relevé hebdomadaire enregistré pour le moment.
          </p>
        ) : (
          <div style={{ width: '100%', height: 240 }}>
            <ResponsiveContainer>
              <AreaChart data={readingTrend} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Area
                  type="monotone"
                  dataKey="GTG"
                  name="Total GTG (h)"
                  stroke="#0284c7"
                  fill="#bae6fd"
                  strokeWidth={2}
                />
                <Area
                  type="monotone"
                  dataKey="SDMO"
                  name="Total SDMO (h)"
                  stroke="#0d9488"
                  fill="#99f6e4"
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      <div className="card" style={{ marginBottom: 0 }}>
        <h3 style={{ marginTop: 0, marginBottom: '12px', fontSize: '1rem' }}>
          Disponibilité par famille d'équipements
        </h3>
        <div style={{ width: '100%', height: 240 }}>
          <ResponsiveContainer>
            <BarChart data={availabilityData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="name" tick={{ fontSize: 11 }} />
              <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
              <Tooltip />
              <Legend />
              <Bar dataKey="EnMarche" name="En marche (M)" stackId="a" fill="#16a34a" />
              <Bar dataKey="Arret" name="Arrêt / Hors service" stackId="a" fill="#dc2626" />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
};
