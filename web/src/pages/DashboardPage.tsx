import React, { Suspense, useMemo, useState } from 'react';
import { Download, Plus } from 'lucide-react';
import { MaintenanceProgressBar } from '../components/MaintenanceProgressBar';
import { WeeklyReadingModal } from '../components/WeeklyReadingModal';

const DashboardCharts = React.lazy(() =>
  import('../components/DashboardCharts').then((m) => ({
    default: m.DashboardCharts,
  }))
);
import {
  computeFamilyAvailability,
  computeMilestones,
  computeOverhaulMilestone,
  formatHours,
  getNextMaintenanceLevel,
  getUrgencyPriorityRank,
  MilestoneUrgency,
  URGENCY_FILTER_OPTIONS,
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

function parseReadingDate(value: string): Date | null {
  const trimmed = value.trim();
  const french = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(trimmed);
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(trimmed);
  let year: number;
  let month: number;
  let day: number;
  if (french) {
    day = Number(french[1]);
    month = Number(french[2]);
    year = Number(french[3]);
  } else if (iso) {
    year = Number(iso[1]);
    month = Number(iso[2]);
    day = Number(iso[3]);
  } else {
    return null;
  }
  const date = new Date(year, month - 1, day);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) return null;
  date.setHours(0, 0, 0, 0);
  return date;
}

function getCurrentWeekKey(date = new Date()): string {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

const VERIFIED_WEEK_STORAGE_KEY = 'nocibe_reading_verified_week';

export const DashboardPage: React.FC<Props> = ({
  data,
  onSubmitWeeklyReading,
}) => {
  const [showModal, setShowModal] = useState(false);
  const [familyFilter, setFamilyFilter] = useState<'ALL' | EquipmentCategory>('ALL');
  const [urgencyFilter, setUrgencyFilter] = useState<'ALL' | MilestoneUrgency>('ALL');
  const currentWeekKey = getCurrentWeekKey();
  const [verifiedWeek, setVerifiedWeek] = useState<string>(() => {
    try {
      return localStorage.getItem(VERIFIED_WEEK_STORAGE_KEY) ?? '';
    } catch {
      return '';
    }
  });

  const handleMarkWeekVerified = () => {
    setVerifiedWeek(currentWeekKey);
    try {
      localStorage.setItem(VERIFIED_WEEK_STORAGE_KEY, currentWeekKey);
    } catch {
      // Ignore storage errors
    }
  };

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

  const readingDate = parseReadingDate(data.profile.lastReadingDate);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const readingAgeDays = readingDate
    ? Math.floor((today.getTime() - readingDate.getTime()) / 86400000)
    : null;

  const dataIssues = useMemo(() => {
    const issues: string[] = [];
    if (readingAgeDays === null || readingAgeDays < 0) {
      issues.push('La date du dernier relevé est invalide ou située dans le futur.');
    }
    const seenCodes = new Set<string>();
    for (const eq of data.equipments) {
      const code = typeof eq.code === 'string' ? eq.code.trim() : '';
      if (!code) issues.push('Un équipement ne possède pas de code.');
      else {
        const key = code.toLocaleUpperCase('fr-FR');
        if (seenCodes.has(key)) issues.push(`Code équipement en doublon : ${code}.`);
        seenCodes.add(key);
      }
      if (typeof eq.name !== 'string' || !eq.name.trim()) {
        issues.push(`Nom manquant pour l'équipement ${code || eq.id}.`);
      }
      if (!['M', 'A', 'S'].includes(eq.status)) {
        issues.push(`Statut non reconnu pour ${code || eq.id}.`);
      }
      if (
        eq.hasHourCounter &&
        (typeof eq.currentHours !== 'number' ||
          !Number.isFinite(eq.currentHours) ||
          eq.currentHours < 0)
      ) {
        issues.push(`Compteur horaire invalide pour ${code || eq.id}.`);
      }
    }
    return issues;
  }, [data.equipments, readingAgeDays]);

  const missingLastMaintenanceCount = useMemo(
    () => data.equipments.filter((eq) => eq.hasHourCounter && !(eq.lastMajorHours > 0)).length,
    [data.equipments]
  );

  const priorityMilestones = useMemo(
    () =>
      milestones
        .filter(
          (m) =>
            m.urgency === 'OUT_OF_SERVICE' ||
            m.urgency === 'OVERDUE' ||
            m.urgency === 'IMMINENT'
        )
        .sort((a, b) => {
          const difference =
            getUrgencyPriorityRank(a.urgency) - getUrgencyPriorityRank(b.urgency);
          if (difference !== 0) return difference;
          return a.remainingHours - b.remainingHours;
        })
        .slice(0, 5),
    [milestones]
  );

  const urgencyBadgeClass = (u: string) => {
    if (u === 'OVERDUE' || u === 'OUT_OF_SERVICE') return 'pill red';
    if (u === 'IMMINENT' || u === 'REVISION') return 'pill amber';
    if (u === 'SOON' || u === 'APPROACHING') return 'pill blue';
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
          <button
            className="btn"
            onClick={async () => {
              const { exportNocibeToExcel } = await import('../domain/excelExport');
              await exportNocibeToExcel(data);
            }}
          >
            <Download size={16} /> Exporter Excel
          </button>
          <button className="btn btn-accent" onClick={() => setShowModal(true)}>
            <Plus size={16} /> Relevé hebdomadaire
          </button>
        </div>
      </div>

      {(readingAgeDays === null || readingAgeDays > 7) && verifiedWeek !== currentWeekKey && (
        <div className="alert-banner-danger" role="alert">
          <div>
            <strong>
              ⚠️{' '}
              {readingAgeDays === null
                ? 'Date du dernier relevé invalide ou manquante.'
                : `Données obsolètes (${readingAgeDays} jours).`}
            </strong>{' '}
            <span>Veuillez saisir ou importer le relevé hebdomadaire.</span>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-accent"
              style={{ padding: '6px 12px', fontSize: 12.5 }}
              onClick={() => setShowModal(true)}
            >
              <Plus size={14} /> Saisir le relevé
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              style={{ padding: '6px 12px', fontSize: 12.5 }}
              onClick={handleMarkWeekVerified}
            >
              Marquer vérifié cette semaine
            </button>
          </div>
        </div>
      )}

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
                Arrêt : {fam.stoppedCount} · Surveillance : {fam.standbyCount}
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

      <Suspense
        fallback={
          <div className="card" style={{ textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>
            Chargement des graphiques...
          </div>
        }
      >
        <DashboardCharts data={data} familyAvailability={familyAvailability} />
      </Suspense>

      <div
        className="card"
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
          gap: 16,
          marginBottom: 16,
        }}
      >
        <section>
          <h3 style={{ marginTop: 0 }}>Contrôle de cohérence des données</h3>
          {dataIssues.length === 0 ? (
            overdueMilestones.length > 0 ? (
              <p style={{ color: 'var(--accent, #d97706)', fontWeight: 600, marginBottom: 0 }}>
                Format des données valide, mais ⚠️ {overdueMilestones.length} équipement(s) en dépassement critique.
              </p>
            ) : (
              <p style={{ color: 'var(--success, #16a34a)', marginBottom: 0 }}>
                Format des données valide et aucun dépassement critique détecté.
              </p>
            )
          ) : (
            <>
              <p style={{ color: 'var(--danger, #dc2626)', marginTop: 0 }}>
                {dataIssues.length} point(s) à vérifier
              </p>
              <ul style={{ margin: 0, paddingLeft: 20, fontSize: 13 }}>
                {dataIssues.slice(0, 6).map((issue, index) => (
                  <li key={index}>{issue}</li>
                ))}
              </ul>
              {dataIssues.length > 6 && (
                <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  Et {dataIssues.length - 6} autre(s) anomalie(s).
                </p>
              )}
            </>
          )}
          {missingLastMaintenanceCount > 0 && (
            <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 8, marginBottom: 0 }}>
              Qualité des données : {missingLastMaintenanceCount} équipement(s) avec compteur sans « Dernière maint. » renseignée.
            </p>
          )}
        </section>
        <section>
          <h3 style={{ marginTop: 0 }}>Équipements prioritaires</h3>
          {priorityMilestones.length === 0 ? (
            <p style={{ marginBottom: 0 }}>Aucun équipement hors service, en dépassement ou avec entretien imminent détecté.</p>
          ) : (
            <ul style={{ margin: 0, paddingLeft: 20, fontSize: 13 }}>
              {priorityMilestones.map((m) => (
                <li key={m.equipment.id} style={{ marginBottom: 6 }}>
                  <strong>{m.equipment.code}</strong> — {URGENCY_LABELS[m.urgency]}
                  {' · '}
                  {m.urgency === 'OUT_OF_SERVICE'
                    ? 'En attente de réparation'
                    : formatHours(m.remainingHours)}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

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
              aria-label="Filtrer par famille d'équipements"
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
              aria-label="Filtrer par niveau d'urgence"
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
              {URGENCY_FILTER_OPTIONS.map((u) => (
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
            <caption className="sr-only">
              Tableau des prochains jalons de maintenance par équipement
            </caption>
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
              {filteredMilestones.map((m) => {
                const isOutOfService = m.urgency === 'OUT_OF_SERVICE';
                return (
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
                      {isOutOfService ? (
                        <div>
                          <span className="pill amber">En attente de réparation</span>
                          {m.equipment.defectText && m.equipment.defectText !== 'RAS' && (
                            <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 4 }}>
                              {m.equipment.defectText}
                            </div>
                          )}
                        </div>
                      ) : (
                        <>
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
                        </>
                      )}
                    </td>
                    <td
                      style={
                        !isOutOfService && m.remainingHours <= 0
                          ? { color: 'var(--danger, #dc2626)', fontWeight: 700, whiteSpace: 'nowrap' }
                          : { whiteSpace: 'nowrap' }
                      }
                    >
                      {isOutOfService ? (
                        <span style={{ color: 'var(--text-muted)' }}>—</span>
                      ) : (
                        <>
                          {m.remainingHours <= 0 && <span aria-hidden="true">⚠️ </span>}
                          {formatHours(m.remainingHours)}
                        </>
                      )}
                    </td>
                    <td>{isOutOfService ? '—' : m.estimatedMonthLabel}</td>
                    <td>
                      <span className={urgencyBadgeClass(m.urgency)}>
                        {URGENCY_LABELS[m.urgency]}
                      </span>
                    </td>
                  </tr>
                );
              })}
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
