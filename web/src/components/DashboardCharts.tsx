import React, { useEffect, useMemo, useState } from 'react';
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
import {
  EQUIPMENT_CATEGORY_LABELS,
  EquipmentCategory,
  NocibeStoreData,
} from '../types/nocibe';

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
const HIDDEN_LOTS_STORAGE_KEY = 'nocibe_dashboard_hidden_lots';

function loadHiddenLots(): Set<EquipmentCategory> {
  try {
    const raw = localStorage.getItem(HIDDEN_LOTS_STORAGE_KEY);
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
  const [hiddenLots, setHiddenLots] = useState<Set<EquipmentCategory>>(loadHiddenLots);

  useEffect(() => {
    try {
      localStorage.setItem(
        HIDDEN_LOTS_STORAGE_KEY,
        JSON.stringify(Array.from(hiddenLots))
      );
    } catch {
      // Ignore storage errors
    }
  }, [hiddenLots]);

  const meteredEquipments = useMemo(
    () => data.equipments.filter((eq) => eq.hasHourCounter),
    [data.equipments]
  );

  const availableLots = useMemo(() => {
    const counts = new Map<EquipmentCategory, number>();
    for (const eq of meteredEquipments) {
      counts.set(eq.category, (counts.get(eq.category) ?? 0) + 1);
    }
    return LOT_ORDER.filter((cat) => counts.has(cat)).map((cat) => ({
      category: cat,
      label: LOT_SHORT_LABELS[cat],
      fullLabel: EQUIPMENT_CATEGORY_LABELS[cat],
      count: counts.get(cat) ?? 0,
    }));
  }, [meteredEquipments]);

  const allSelected = hiddenLots.size === 0;
  const noneSelected =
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
    if (allSelected) {
      setHiddenLots(new Set(availableLots.map((lot) => lot.category)));
    } else {
      setHiddenLots(new Set());
    }
  };

  const equipmentHoursData = useMemo(() => {
    return meteredEquipments
      .filter((eq) => !hiddenLots.has(eq.category))
      .map((eq) => ({
        code: eq.code,
        Actuel: Math.round(eq.currentHours ?? 0),
      }));
  }, [meteredEquipments, hiddenLots]);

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
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '8px',
            marginBottom: '10px',
          }}
        >
          <h3 style={{ margin: 0, fontSize: '1rem' }}>
            Tendance des heures de marche par équipement
          </h3>
          {availableLots.length > 1 && (
            <button
              type="button"
              className="btn btn-ghost"
              onClick={toggleAllLots}
              style={{ padding: '3px 8px', fontSize: '0.75rem' }}
            >
              {allSelected ? 'Tout décocher' : 'Tout cocher'}
            </button>
          )}
        </div>

        {availableLots.length > 0 && (
          <div
            role="group"
            aria-label="Filtrer par lot d'équipements"
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: '6px 12px',
              marginBottom: '12px',
              paddingBottom: '10px',
              borderBottom: '1px solid var(--border)',
            }}
          >
            {availableLots.map((lot) => {
              const checked = !hiddenLots.has(lot.category);
              return (
                <label
                  key={lot.category}
                  title={lot.fullLabel}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                    fontSize: '0.78rem',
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
                      width: '14px',
                      height: '14px',
                      margin: 0,
                      accentColor: '#0284c7',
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
        )}

        {meteredEquipments.length === 0 ? (
          <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>
            Aucun équipement avec compteur horaire.
          </p>
        ) : noneSelected || equipmentHoursData.length === 0 ? (
          <div
            style={{
              height: 240,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--text-muted)',
              fontSize: '0.9rem',
            }}
          >
            Cochez au moins un lot d&apos;équipements pour afficher le graphique.
          </div>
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
