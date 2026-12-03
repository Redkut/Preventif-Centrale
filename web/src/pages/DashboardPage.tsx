import React, { useMemo, useState } from 'react';
import { Download, Plus } from 'lucide-react';
import { DashboardCharts } from '../components/DashboardCharts';
import { MaintenanceProgressBar } from '../components/MaintenanceProgressBar';
import { WeeklyReadingModal } from '../components/WeeklyReadingModal';
import { exportNocibeToExcel } from '../domain/excelExport';
import {
  computeFamilyAvailability,
  computeMilestones,
  computeOverhaulMilestone,
  formatHours,
  getNextMaintenanceLevel,
  MilestoneUrgency,
  URGENCY_LABELS,
} from '../domain/scheduleEngine';
import {
  Equipment,
  EQUIPMENT_CATEGORY_LABELS,
  EquipmentCategory,
  NocibeStoreData,
} from '../types/nocibe';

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
  const [familyFilter, setFamilyFilter] = useState<'ALL' | EquipmentCategory>('ALL');
  const [urgencyFilter, setUrgencyFilter] = useState<'ALL' | MilestoneUrgency>('ALL');

  const milestones = useMemo(
    () => computeMilestones(data.equipments, data.profile.lastReadingDate),
    [data.equipments, data.profile.lastReadingDate]
  );

  const familyAvailability = useMemo(
    () => computeFamilyAvailability(data.equipments),
    [data.equipments]
  );

  const filteredMilestones = useMemo(
    () =>
      milestones.filter((m) => {
        if (familyFilter !== 'ALL' && m.equipment.category !== familyFilter) {
          return false;
        }
        if (urgencyFilter !== 'ALL' && m.urgency !== urgencyFilter) {
          return false;
        }
        return true;
      }),
    [milestones, familyFilter, urgencyFilter]
  );

  const urgentCount = milestones.filter(
    (m) => m.urgency === 'OVERDUE' || m.urgency === 'IMMINENT'
  ).length;

  const overdueMilestones = useMemo(
    () => milestones.filter((m) => m.remainingHours <= 0 && m.urgency === 'OVERDUE'),
    [milestones]
  );

  const openOrdersCount = data.purchaseOrders.filter(
    (o) => o.status !== 'LIVRE' && o.status !== 'ANNULE'
  ).length;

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
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button className="btn" onClick={() => exportNocibeToExcel(data)}>
            <Download size={16} /> Exporter Excel
          </button>
          <button className="btn btn-accent" onClick={() => setShowModal(true)}>
            <Plus size={16} /> Relevé hebdomadaire
          </button>
        </div>
      </div>

      <div className="kpi-grid">
        {familyAvailability
          .filter((f) => ['GTG', 'SDMO', 'TURBO', 'HFO_LO_FCM_CENT'].includes(f.categoryKey))
          .map((fam) => (
            <div className="kpi-card" key={fam.categoryKey}>
              <div className="kpi-label">{fam.label}</div>
              <div className="kpi-value">
                {fam.runningCount} / {fam.totalCount} en marche
              </div>
              <div className={`kpi-sub ${fam.stoppedCount > 0 ? 'warn' : ''}`}>
                {fam.summaryText}
              </div>
            </div>
          ))}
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

      <DashboardCharts data={data} familyAvailability={familyAvailability} />

      <div className="card">
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 10,
            marginBottom: 14,
          }}
        >
          <h3 style={{ marginBottom: 0 }}>Prochains jalons de maintenance</h3>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <select
              value={familyFilter}
              onChange={(e) =>
                setFamilyFilter(e.target.value as 'ALL' | EquipmentCategory)
              }
              style={{
                padding: '6px 10px',
                borderRadius: 8,
                border: '1px solid var(--border)',
                background: 'var(--bg)',
                color: 'var(--text)',
                fontSize: 12.5,
              }}
            >
              <option value="ALL">Toutes les familles</option>
              {(Object.keys(EQUIPMENT_CATEGORY_LABELS) as EquipmentCategory[]).map(
                (cat) => (
                  <option key={cat} value={cat}>
                    {EQUIPMENT_CATEGORY_LABELS[cat]}
                  </option>
                )
              )}
            </select>
            <select
              value={urgencyFilter}
              onChange={(e) =>
                setUrgencyFilter(e.target.value as 'ALL' | MilestoneUrgency)
              }
              style={{
                padding: '6px 10px',
                borderRadius: 8,
                border: '1px solid var(--border)',
                background: 'var(--bg)',
                color: 'var(--text)',
                fontSize: 12.5,
              }}
            >
              <option value="ALL">Toutes urgences</option>
              {(Object.keys(URGENCY_LABELS) as MilestoneUrgency[]).map((u) => (
                <option key={u} value={u}>
                  {URGENCY_LABELS[u]}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="table-wrap">
          {overdueMilestones.length > 0 && (
            <div
              role="alert"
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
                padding: '10px 14px',
                marginBottom: 12,
                borderRadius: 10,
                border: '1px solid #ef4444',
                background: 'rgba(239, 68, 68, 0.1)',
                fontSize: 13,
              }}
            >
              <div>
                <strong style={{ color: '#dc2626' }}>
                  ⚠ {overdueMilestones.length} équipement(s) en dépassement :
                </strong>{' '}
                <span>
                  {overdueMilestones
                    .map((m) => `${m.equipment.code} (${formatHours(m.remainingHours)})`)
                    .join(' • ')}
                </span>
              </div>
              <button
                type="button"
                className="btn"
                style={{ padding: '4px 10px', fontSize: 12 }}
                onClick={() =>
                  setUrgencyFilter((prev) => (prev === 'OVERDUE' ? 'ALL' : 'OVERDUE'))
                }
              >
                {urgencyFilter === 'OVERDUE' ? 'Tout afficher' : 'Filtrer les dépassements'}
              </button>
            </div>
          )}
          <table>
            <thead>
              <tr>
                <th>Équipement</th>
                <th>Cumul compteur</th>
                <th>Dernière maint.</th>
                <th>Prochain entretien &amp; overhaul</th>
                <th>Restant</th>
                <th>Estimation</th>
                <th>Urgence</th>
              </tr>
            </thead>
            <tbody>
              {filteredMilestones.map((m) => (
                <tr key={m.equipment.id}>
                  <td>
                    <strong>{m.equipment.code}</strong> — {m.equipment.name}
                  </td>
                  <td>
                    <strong>Cumul : {formatHours(m.equipment.currentHours)}</strong>
                  </td>
                  <td>
                    <div>
                      {m.equipment.lastMajorHours > 0
                        ? `Cumul : ${formatHours(m.equipment.lastMajorHours)}`
                        : '—'}
                    </div>
                    {m.equipment.lastMaintenanceDate && (
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                        {m.equipment.lastMaintenanceDate}
                      </div>
                    )}
                  </td>
                  <td>
                    <div>
                      <strong>{m.gammeLabel}</strong>{' '}
                      <span className="pill blue">{m.occurrenceLabel}</span>
                    </div>
                    <div style={{ marginTop: 6 }}>
                      {(() => {
                        const oh = computeOverhaulMilestone(
                          m.equipment,
                          data.profile.lastReadingDate,
                          m
                        );
                        const showNext = !oh || !oh.sameAsNextMaintenance;
                        return (
                          <>
                            {showNext && (
                              <MaintenanceProgressBar
                                title="Prochain entretien"
                                progressRatio={m.progressFraction}
                                remainingHours={m.remainingHours}
                                targetText={`cible ${formatHours(m.nextTargetHours)}`}
                                dateText={m.estimatedDate}
                                level={getNextMaintenanceLevel(m.remainingHours)}
                              />
                            )}
                            {oh && (
                              <div
                                title={`Alerte overhaul à ${formatHours(oh.thresholdHours)} de l'échéance`}
                              >
                                <MaintenanceProgressBar
                                  title={`Overhaul ${formatHours(oh.intervalHours)}`}
                                  progressRatio={oh.progressRatio}
                                  remainingHours={oh.remainingHours}
                                  targetText={`cible ${formatHours(oh.targetCounterHours)}`}
                                  dateText={oh.estimatedDate}
                                  level={oh.level}
                                />
                              </div>
                            )}
                          </>
                        );
                      })()}
                    </div>
                  </td>
                  <td
                    style={
                      m.remainingHours <= 0
                        ? { color: 'var(--danger, #dc2626)', fontWeight: 700 }
                        : undefined
                    }
                  >
                    {formatHours(m.remainingHours)}
                  </td>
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
