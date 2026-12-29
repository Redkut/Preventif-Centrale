import React, { Suspense, useMemo, useRef, useState } from 'react';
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
  getDateBadgeClass,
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
  onMarkReadingVerified?: () => void;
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
  onMarkReadingVerified,
}) => {
  const [showModal, setShowModal] = useState(false);
  const [familyFilter, setFamilyFilter] = useState<'ALL' | EquipmentCategory>('ALL');
  const [urgencyFilter, setUrgencyFilter] = useState<'ALL' | 'URGENT' | MilestoneUrgency>('ALL');
  const milestonesSectionRef = useRef<HTMLDivElement | null>(null);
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
    onMarkReadingVerified?.();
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
        if (urgencyFilter === 'URGENT') {
          return m.urgency === 'OVERDUE' || m.urgency === 'IMMINENT';
        }
        if (urgencyFilter !== 'ALL' && m.urgency !== urgencyFilter) {
          return false;
        }
        return true;
      }),
    [milestones, familyFilter, urgencyFilter]
  );

  const scrollToMilestones = () => {
    milestonesSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleToggleFamilyKpi = (categoryKey: string) => {
    const map: Record<string, EquipmentCategory> = {
      GTG: 'GTG',
      SDMO: 'SDMO',
      TURBO: 'TURBO',
      HFO_LO_FCM_CENT: 'AUXILIARY',
    };
    const target = map[categoryKey];
    if (!target) return;
    setFamilyFilter((prev) => {
      const next = prev === target ? 'ALL' : target;
      if (next !== 'ALL') scrollToMilestones();
      return next;
    });
  };

  const handleToggleUrgentKpi = () => {
    setUrgencyFilter((prev) => {
      const next = prev === 'URGENT' ? 'ALL' : 'URGENT';
      if (next !== 'ALL') scrollToMilestones();
      return next;
    });
  };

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
        <div className="row-gap-8-wrap">
          {(readingAgeDays === null || readingAgeDays > 7) && verifiedWeek !== currentWeekKey && (
            <button
              type="button"
              className="btn btn-ghost btn-compact"
              onClick={handleMarkWeekVerified}
            >
              Marquer vérifié cette semaine
            </button>
          )}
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
        </div>
      )}

      <div className="kpi-grid">
        {familyAvailability
          .filter((f) => ['GTG', 'SDMO', 'TURBO', 'HFO_LO_FCM_CENT'].includes(f.categoryKey))
          .map((fam) => {
            const targetCategory: EquipmentCategory =
              fam.categoryKey === 'HFO_LO_FCM_CENT'
                ? 'AUXILIARY'
                : (fam.categoryKey as EquipmentCategory);
            const isActive = familyFilter === targetCategory;
            return (
              <button
                type="button"
                className={`kpi-card kpi-card-interactive${isActive ? ' active' : ''}`}
                key={fam.categoryKey}
                onClick={() => handleToggleFamilyKpi(fam.categoryKey)}
                aria-pressed={isActive}
                title={
                  isActive
                    ? `Retirer le filtre ${fam.label}`
                    : `Filtrer les jalons sur ${fam.label}`
                }
              >
                <div className="kpi-label">{fam.label}</div>
                <div className="kpi-value">
                  {fam.runningCount} / {fam.totalCount} en marche
                </div>
                <div className={`kpi-sub ${fam.stoppedCount > 0 ? 'warn' : ''}`}>
                  Arrêt : {fam.stoppedCount} · Surveillance : {fam.standbyCount}
                </div>
              </button>
            );
          })}
        <button
          type="button"
          className={`kpi-card kpi-card-interactive${urgencyFilter === 'URGENT' ? ' active' : ''}`}
          onClick={handleToggleUrgentKpi}
          aria-pressed={urgencyFilter === 'URGENT'}
          title={
            urgencyFilter === 'URGENT'
              ? 'Retirer le filtre des échéances urgentes'
              : 'Filtrer les jalons sur les échéances urgentes (retard et imminent)'
          }
        >
          <div className="kpi-label">Échéances urgentes</div>
          <div className="kpi-value">{urgentCount}</div>
          <div className={`kpi-sub ${urgentCount > 0 ? 'warn' : ''}`}>
            Action &lt; 500 h
          </div>
        </button>
        <div className="kpi-card">
          <div className="kpi-label">Commandes DA ouvertes</div>
          <div className="kpi-value">{openOrdersCount}</div>
          <div className="kpi-sub">Suivi approvisionnement</div>
        </div>
      </div>

      <Suspense
        fallback={
          <div className="card text-center-muted">
            Chargement des graphiques...
          </div>
        }
      >
        <DashboardCharts data={data} familyAvailability={familyAvailability} />
      </Suspense>

      <div
        className="card grid-auto-260"
      >
        <section>
          <h3 className="mt-0">Contrôle de cohérence des données</h3>
          {dataIssues.length === 0 ? (
            overdueMilestones.length > 0 ? (
              <p className="text-accent-bold-mb0">
                Format des données valide, mais ⚠️ {overdueMilestones.length} équipement(s) en dépassement critique.
              </p>
            ) : (
              <p className="text-success-mb0">
                Format des données valide et aucun dépassement critique détecté.
              </p>
            )
          ) : (
            <>
              <p className="text-danger-mt0">
                {dataIssues.length} point(s) à vérifier
              </p>
              <ul className="list-compact">
                {dataIssues.slice(0, 6).map((issue, index) => (
                  <li key={index}>{issue}</li>
                ))}
              </ul>
              {dataIssues.length > 6 && (
                <p className="text-muted-12">
                  Et {dataIssues.length - 6} autre(s) anomalie(s).
                </p>
              )}
            </>
          )}
          {missingLastMaintenanceCount > 0 && (
            <p className="text-muted-12-mt">
              Qualité des données : {missingLastMaintenanceCount} équipement(s) avec compteur sans « Dernière maint. » renseignée.
            </p>
          )}
        </section>
        <section>
          <h3 className="mt-0">Équipements prioritaires</h3>
          {priorityMilestones.length === 0 ? (
            <p className="mb-0">Aucun équipement hors service, en dépassement ou avec entretien imminent détecté.</p>
          ) : (
            <ul className="list-compact">
              {priorityMilestones.map((m) => (
                <li key={m.equipment.id} className="mb-6">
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

      <div className="card" ref={milestonesSectionRef} style={{ scrollMarginTop: 16 }}>
        <div
          className="row-between-mb-14"
        >
          <h3 className="mb-0">Prochains jalons de maintenance</h3>
          <div className="row-gap-8-wrap">
            <select
              aria-label="Filtrer par famille d'équipements"
              value={familyFilter}
              onChange={(e) =>
                setFamilyFilter(e.target.value as 'ALL' | EquipmentCategory)
              }
              className="input-compact"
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
                setUrgencyFilter(e.target.value as 'ALL' | 'URGENT' | MilestoneUrgency)
              }
              className="input-compact"
            >
              <option value="ALL">Toutes urgences</option>
              <option value="URGENT">Urgentes (retard + imminent)</option>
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
              className="dashboard-alert-banner"
            >
              <div>
                <strong className="text-danger-strong">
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
                        <div className="text-muted-xs">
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
                            <span className={getDateBadgeClass(m.urgency, m.estimatedMonthLabel)}>
                              {m.estimatedMonthLabel}
                            </span>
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
