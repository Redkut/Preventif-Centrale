import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Download,
  FileCode2,
  Plus,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { CriticalCycleBar } from '../components/CriticalCycleBar';
import {
  PreventiveChartRow,
  PreventiveSvgCharts,
  SpecEquipmentState,
} from '../components/PreventiveSvgCharts';
import { WeeklyReadingModal } from '../components/WeeklyReadingModal';
import {
  compareMilestonesByCriticality,
  computeCriticalEquipmentCycle,
  computeMilestones,
  CYCLE_LABELS_ORDER,
  EquipmentMilestone,
  formatDaysLabel,
  formatHours,
  formatMarginLabel,
  formatRemainingHoursLabel,
  getCriticalCycleStatusText,
  getUrgencyBadgeClass,
  getUrgencyDotClass,
  GlobalPreavisJours,
  loadStoredPreavisDefaults,
  MilestoneUrgency,
  PREAVIS_JOURS_DEFAUT,
  resolveEquipmentTypeKey,
  saveStoredPreavisDefaults,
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
  onMarkReadingVerified?: () => void;
}

type SortKey = 'nom' | 'type' | 'compteur' | 'cycle' | 'pct' | 'marge' | 'echeance';
type SortDir = 'asc' | 'desc';

interface EnrichedRow extends PreventiveChartRow {
  milestone: EquipmentMilestone;
  criticalInfo: ReturnType<typeof computeCriticalEquipmentCycle>;
  missingFields: number;
  consoUnknown: boolean;
  displayUrgency: MilestoneUrgency;
  displayUrgencyLabel: string;
  displayRemaining: number;
  displayTarget: number;
  displayDate: string;
}

const SHORT_CYCLE_LABELS: Record<string, string> = {
  Mineur: 'Min',
  Intermédiaire: 'Int',
  Majeur: 'Maj',
  Overhaul: 'OH',
};

const STATE_BUTTONS: readonly { key: SpecEquipmentState; label: string; icon: string }[] = [
  { key: 'depasse', label: 'Critique', icon: '🔴' },
  { key: 'imminent', label: 'Imminent', icon: '⚠️' },
  { key: 'proche', label: 'Proche', icon: '🟠' },
  { key: 'nominal', label: 'Nominal', icon: '✅' },
  { key: 'hs', label: 'HS', icon: '⚫' },
];

function truncateText(text: string, max: number): string {
  const s = text.trim();
  if (s.length <= max) return s;
  return `${s.slice(0, max - 1).trimEnd()}…`;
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
  ) {
    return null;
  }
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

function classifySpecState(
  isOutOfService: boolean,
  pct: number | null,
  marge: number | null
): SpecEquipmentState {
  if (isOutOfService) return 'hs';
  if (pct === null) return 'nominal';
  if (pct >= 100 || (marge !== null && marge < 0)) return 'depasse';
  if (marge !== null) {
    if (marge < 7) return 'imminent';
    if (marge < 30) return 'proche';
    return 'nominal';
  }
  if (pct >= 90) return 'imminent';
  if (pct >= 80) return 'proche';
  return 'nominal';
}

function compareDefaultRows(a: EnrichedRow, b: EnrichedRow): number {
  const group = (r: EnrichedRow): number => {
    if (r.isOutOfService) return 1;
    if (r.consoUnknown || r.marge === null) return 2;
    return 0;
  };
  const ga = group(a);
  const gb = group(b);
  if (ga !== gb) return ga - gb;
  if (ga === 0 && a.marge !== null && b.marge !== null && a.marge !== b.marge) {
    return a.marge - b.marge;
  }
  if (ga === 2) {
    const ap = a.pct ?? -1;
    const bp = b.pct ?? -1;
    if (ap !== bp) return bp - ap;
  }
  return a.code.localeCompare(b.code, 'fr-FR');
}

const VERIFIED_WEEK_STORAGE_KEY = 'nocibe_reading_verified_week';

export const DashboardPage: React.FC<Props> = ({
  data,
  onSubmitWeeklyReading,
  onMarkReadingVerified,
}) => {
  const [showModal, setShowModal] = useState(false);
  const [showPreavisConfig, setShowPreavisConfig] = useState(false);
  const [showStandalone, setShowStandalone] = useState(false);
  const [preavisDefaults, setPreavisDefaults] = useState<GlobalPreavisJours>(() =>
    loadStoredPreavisDefaults()
  );

  // Filtres combinés (ET logique) — les 5 KPI cards restent sur le total non filtré.
  const [searchDraft, setSearchDraft] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTypes, setSelectedTypes] = useState<Set<string>>(() => new Set());
  const [selectedStates, setSelectedStates] = useState<Set<SpecEquipmentState>>(() => new Set());
  const [incompleteOnly, setIncompleteOnly] = useState(false);

  // Tri 3 états (null = tri par défaut marge croissante)
  const [sortCol, setSortCol] = useState<SortKey | null>(null);
  const [sortDir, setSortDir] = useState<SortDir | null>(null);

  const milestonesSectionRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearchQuery(searchDraft);
    }, 200);
    return () => window.clearTimeout(timer);
  }, [searchDraft]);

  const handleUpdatePreavis = (cycle: (typeof CYCLE_LABELS_ORDER)[number], rawValue: string) => {
    const num = Math.max(0, Math.min(365, Math.round(Number(rawValue) || 0)));
    setPreavisDefaults((prev) => {
      const next = { ...prev, [cycle]: num };
      saveStoredPreavisDefaults(next);
      return next;
    });
  };

  const handleResetPreavis = () => {
    const defaults = { ...PREAVIS_JOURS_DEFAUT };
    setPreavisDefaults(defaults);
    saveStoredPreavisDefaults(defaults);
  };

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

  // Agrégation enrichie par équipement (totale, non filtrée)
  const allRows = useMemo<EnrichedRow[]>(() => {
    return milestones.map((m) => {
      const eq = m.equipment;
      const typeKey = resolveEquipmentTypeKey(eq);
      const isOutOfService = m.urgency === 'OUT_OF_SERVICE' || eq.status === 'A';
      const isRevision = m.urgency === 'REVISION';
      const criticalInfo = isOutOfService
        ? null
        : computeCriticalEquipmentCycle(eq, data.profile.lastReadingDate, {
            milestone: m,
            preavisDefaults,
          });
      const crit = criticalInfo?.critical ?? null;
      const consoUnknown =
        !isOutOfService && (!criticalInfo || criticalInfo.consoParJour <= 0);
      const missingCounter =
        eq.hasHourCounter &&
        (typeof eq.currentHours !== 'number' ||
          !Number.isFinite(eq.currentHours) ||
          eq.currentHours < 0);
      const missingLastMaint = eq.hasHourCounter && !(eq.lastMajorHours > 0);
      const missingConso = !isOutOfService && eq.hasHourCounter && consoUnknown;
      const missingFields =
        (missingCounter ? 1 : 0) + (missingLastMaint ? 1 : 0) + (missingConso ? 1 : 0);

      const state = classifySpecState(
        isOutOfService,
        crit ? crit.pct : null,
        crit ? crit.marge : null
      );

      const displayUrgency: MilestoneUrgency = isOutOfService
        ? 'OUT_OF_SERVICE'
        : isRevision
          ? 'REVISION'
          : crit
            ? crit.isOverdue
              ? 'OVERDUE'
              : crit.isInPreavis
                ? 'IMMINENT'
                : crit.level === 'APPROACHING'
                  ? 'SOON'
                  : 'OK'
            : m.urgency;

      const displayUrgencyLabel =
        isOutOfService || isRevision || !crit
          ? URGENCY_LABELS[displayUrgency]
          : getCriticalCycleStatusText(crit);

      return {
        id: eq.id,
        code: eq.code,
        name: eq.name,
        typeKey,
        state,
        isOutOfService,
        isComplete: missingFields === 0,
        criticalLabel: crit ? crit.label : null,
        criticalShort: crit ? SHORT_CYCLE_LABELS[crit.label] ?? crit.label.slice(0, 3) : null,
        restantHours: crit ? crit.restant : m.remainingHours,
        jours: crit ? crit.jours : null,
        marge: crit ? crit.marge : null,
        pct: crit ? crit.pct : null,
        milestone: m,
        criticalInfo,
        missingFields,
        consoUnknown,
        displayUrgency,
        displayUrgencyLabel,
        displayRemaining: crit ? crit.restant : m.remainingHours,
        displayTarget: crit ? crit.targetCounterHours : m.targetCounterHours,
        displayDate: crit ? crit.estimatedDate : m.estimatedMonthLabel,
      };
    });
  }, [milestones, data.profile.lastReadingDate, preavisDefaults]);

  // Types dynamiques présents dans le parc réel
  const typeOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of allRows) {
      counts.set(r.typeKey, (counts.get(r.typeKey) ?? 0) + 1);
    }
    return Array.from(counts.entries()).map(([key, count]) => ({ key, count }));
  }, [allRows]);

  const stateCounts = useMemo(() => {
    const counts: Record<SpecEquipmentState, number> = {
      depasse: 0,
      imminent: 0,
      proche: 0,
      nominal: 0,
      hs: 0,
    };
    for (const r of allRows) {
      counts[r.state] += 1;
    }
    return counts;
  }, [allRows]);

  // 5 KPI cards — reflètent TOUJOURS le total du parc (non filtré)
  const kpis = useMemo(() => {
    const total = allRows.length;
    const hsCount = allRows.filter((r) => r.isOutOfService).length;
    const nominalCount = allRows.filter((r) => r.state === 'nominal').length;
    const nominalPct = total > 0 ? Math.round((nominalCount / total) * 100) : 0;
    const criticalCount = allRows.filter((r) => {
      if (r.isOutOfService) return false;
      const hasOverdueCycle =
        r.criticalInfo?.allCycles.some((c) => c.pct >= 100) ?? false;
      return hasOverdueCycle || (r.marge !== null && r.marge < 0);
    }).length;

    let minJours: number | null = null;
    let nextCode = 'Aucune';
    for (const r of allRows) {
      if (r.isOutOfService || !r.criticalInfo) continue;
      for (const c of r.criticalInfo.allCycles) {
        if (c.jours === null) continue;
        if (minJours === null || c.jours < minJours) {
          minJours = c.jours;
          nextCode = r.code;
        }
      }
    }

    let nextLabel = '—';
    let nextTone = '';
    if (minJours !== null) {
      const j = Math.round(minJours);
      if (j < 0) {
        nextLabel = 'en retard';
        nextTone = 'spec-val-red';
      } else if (j === 0) {
        nextLabel = "aujourd'hui";
        nextTone = 'spec-val-red';
      } else if (j === 1) {
        nextLabel = 'demain';
        nextTone = 'spec-val-orange';
      } else {
        nextLabel = `dans ${j} j`;
        if (j < 7) nextTone = 'spec-val-orange';
        else if (j < 30) nextTone = 'spec-val-yellow';
      }
    }

    const completeCount = allRows.filter((r) => r.isComplete).length;
    const completionPct = total > 0 ? Math.round((completeCount / total) * 100) : 0;
    const totalMissingFields = allRows.reduce((s, r) => s + r.missingFields, 0);

    return {
      total,
      hsCount,
      nominalCount,
      nominalPct,
      criticalCount,
      nextLabel,
      nextCode: truncateText(nextCode, 18),
      nextFullCode: nextCode,
      nextTone,
      completionPct,
      totalMissingFields,
      incompleteCount: total - completeCount,
    };
  }, [allRows]);

  // Filtrage combiné (ET logique)
  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLocaleLowerCase('fr-FR');
    return allRows.filter((r) => {
      if (selectedTypes.size > 0 && !selectedTypes.has(r.typeKey)) return false;
      if (selectedStates.size > 0 && !selectedStates.has(r.state)) return false;
      if (incompleteOnly && r.isComplete) return false;
      if (q) {
        const haystack = `${r.code} ${r.name}`.toLocaleLowerCase('fr-FR');
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [allRows, searchQuery, selectedTypes, selectedStates, incompleteOnly]);

  // Tri multi-colonnes à 3 états (sans réinitialiser les filtres)
  const sortedRows = useMemo(() => {
    if (!sortCol || !sortDir) {
      return [...filteredRows].sort(compareDefaultRows);
    }
    const dir = sortDir === 'desc' ? -1 : 1;
    return [...filteredRows].sort((a, b) => {
      const cmpNull = (va: number | null, vb: number | null): number => {
        if (va === null && vb === null) return a.code.localeCompare(b.code, 'fr-FR');
        if (va === null) return 1;
        if (vb === null) return -1;
        if (va === vb) return a.code.localeCompare(b.code, 'fr-FR');
        return (va < vb ? -1 : 1) * dir;
      };
      switch (sortCol) {
        case 'nom':
          return a.code.localeCompare(b.code, 'fr-FR') * dir;
        case 'type':
          return (
            (a.typeKey.localeCompare(b.typeKey, 'fr-FR') ||
              a.code.localeCompare(b.code, 'fr-FR')) * dir
          );
        case 'compteur':
          return cmpNull(
            a.milestone.equipment.hasHourCounter ? a.milestone.equipment.currentHours : null,
            b.milestone.equipment.hasHourCounter ? b.milestone.equipment.currentHours : null
          );
        case 'cycle': {
          const ca = a.criticalLabel;
          const cb = b.criticalLabel;
          if (!ca && !cb) return 0;
          if (!ca) return 1;
          if (!cb) return -1;
          return ca.localeCompare(cb, 'fr-FR') * dir;
        }
        case 'pct':
          return cmpNull(a.isOutOfService ? null : a.pct, b.isOutOfService ? null : b.pct);
        case 'marge':
          return cmpNull(a.isOutOfService ? null : a.marge, b.isOutOfService ? null : b.marge);
        case 'echeance':
          return cmpNull(a.isOutOfService ? null : a.jours, b.isOutOfService ? null : b.jours);
        default:
          return compareDefaultRows(a, b);
      }
    });
  }, [filteredRows, sortCol, sortDir]);

  const hasActiveFilter =
    searchDraft.trim().length > 0 ||
    selectedTypes.size > 0 ||
    selectedStates.size > 0 ||
    incompleteOnly;

  const toggleType = (key: string) => {
    setSelectedTypes((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const toggleState = (key: SpecEquipmentState) => {
    setSelectedStates((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const resetFilters = () => {
    setSearchDraft('');
    setSearchQuery('');
    setSelectedTypes(new Set());
    setSelectedStates(new Set());
    setIncompleteOnly(false);
  };

  const handleSortClick = (col: SortKey) => {
    if (sortCol !== col) {
      setSortCol(col);
      setSortDir('asc');
    } else if (sortDir === 'asc') {
      setSortDir('desc');
    } else {
      setSortCol(null);
      setSortDir(null);
    }
  };

  const renderSortIndicator = (col: SortKey) => {
    const isDefault = !sortCol && col === 'marge';
    const isSorted = sortCol === col || isDefault;
    const arrow =
      sortCol === col ? (sortDir === 'desc' ? '▼' : '▲') : isDefault ? '▲' : '';
    return {
      isSorted,
      arrow,
      ariaSort:
        sortCol === col
          ? sortDir === 'desc'
            ? ('descending' as const)
            : ('ascending' as const)
          : isDefault
            ? ('ascending' as const)
            : ('none' as const),
    };
  };

  const overdueMilestones = useMemo(
    () =>
      milestones
        .filter((m) => m.remainingHours <= 0 && m.urgency === 'OVERDUE')
        .sort(compareMilestonesByCriticality),
    [milestones]
  );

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

  const priorityMilestones = useMemo(
    () =>
      milestones
        .filter(
          (m) =>
            m.urgency === 'OUT_OF_SERVICE' ||
            m.urgency === 'OVERDUE' ||
            m.urgency === 'IMMINENT'
        )
        .sort(compareMilestonesByCriticality)
        .slice(0, 5),
    [milestones]
  );

  const remainingValueClass = (urgency: MilestoneUrgency) => {
    if (urgency === 'OVERDUE') return 'remaining-value-overdue';
    if (urgency === 'IMMINENT') return 'remaining-value-imminent';
    if (urgency === 'SOON' || urgency === 'APPROACHING') return 'remaining-value-soon';
    return 'remaining-value-ok';
  };

  const standaloneUrl = `${import.meta.env.BASE_URL}preventif.html`;

  if (showStandalone) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div className="page-header" style={{ marginBottom: 0 }}>
          <div>
            <h2>Tableau de bord autonome (index.html)</h2>
            <p>
              Version HTML + CSS + JS inline sans dépendance externe (graphiques SVG, tri, filtres et tooltips).
            </p>
          </div>
          <div className="row-gap-8-wrap">
            <button
              type="button"
              className="btn"
              onClick={() => setShowStandalone(false)}
            >
              <ArrowLeft size={16} /> Retour
            </button>
            <a
              href={standaloneUrl}
              download="index.html"
              className="btn btn-accent"
              style={{ textDecoration: 'none' }}
            >
              <Download size={16} /> Télécharger index.html
            </a>
          </div>
        </div>
        <iframe
          title="Tableau de bord maintenance préventive autonome"
          src={standaloneUrl}
          style={{
            width: '100%',
            height: 'calc(100vh - 165px)',
            minHeight: 720,
            border: '1px solid var(--border, #253349)',
            borderRadius: 10,
            background: '#0b111b',
          }}
        />
      </div>
    );
  }

  const nominalTone =
    kpis.nominalPct >= 70
      ? 'spec-val-green'
      : kpis.nominalPct >= 50
        ? 'spec-val-yellow'
        : 'spec-val-red';
  const completionTone =
    kpis.completionPct >= 90
      ? 'spec-val-green'
      : kpis.completionPct >= 70
        ? 'spec-val-yellow'
        : 'spec-val-red';

  const scrollToList = () => {
    milestonesSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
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
            type="button"
            className="btn"
            onClick={() => setShowStandalone(true)}
            title="Afficher ou télécharger le tableau de bord autonome (index.html sans dépendance)"
          >
            <FileCode2 size={16} /> Vue autonome (HTML)
          </button>
          <button
            type="button"
            className="btn"
            onClick={async () => {
              const { exportNocibeToExcel } = await import('../domain/excelExport');
              await exportNocibeToExcel(data);
            }}
          >
            <Download size={16} /> Exporter Excel
          </button>
          <button type="button" className="btn btn-accent" onClick={() => setShowModal(true)}>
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

      {/* 5 KPI cards (toujours sur le total non filtré du parc) */}
      <section className="spec-kpi-grid" aria-label="Indicateurs clés du parc">
        <article className="spec-kpi-card">
          <div className="spec-kpi-top">
            <span className="spec-kpi-icon" aria-hidden="true">🏭</span>
            <span className="spec-kpi-label">Équipements</span>
          </div>
          <div className="spec-kpi-value">{kpis.total}</div>
          <div className="spec-kpi-sub">
            {kpis.hsCount > 0
              ? `dont ${kpis.hsCount} hors service`
              : 'tous en service'}
          </div>
        </article>

        <article className="spec-kpi-card">
          <div className="spec-kpi-top">
            <span className="spec-kpi-icon" aria-hidden="true">✅</span>
            <span className="spec-kpi-label">Nominal</span>
          </div>
          <div className={`spec-kpi-value ${nominalTone}`}>{kpis.nominalPct} %</div>
          <div className="spec-kpi-sub">
            {kpis.nominalCount} équipement{kpis.nominalCount > 1 ? 's' : ''} sur {kpis.total}
          </div>
        </article>

        <article className="spec-kpi-card">
          <div className="spec-kpi-top">
            <span className="spec-kpi-icon" aria-hidden="true">🔴</span>
            <span className="spec-kpi-label">Critiques</span>
          </div>
          <div
            className={`spec-kpi-value ${kpis.criticalCount > 0 ? 'spec-val-red' : 'spec-val-green'}`}
          >
            {kpis.criticalCount}
          </div>
          <div className="spec-kpi-sub">
            {kpis.criticalCount > 0 ? 'à traiter immédiatement' : 'aucun'}
          </div>
        </article>

        <article className="spec-kpi-card" title={`Équipement : ${kpis.nextFullCode}`}>
          <div className="spec-kpi-top">
            <span className="spec-kpi-icon" aria-hidden="true">⏱️</span>
            <span className="spec-kpi-label">Prochaine échéance</span>
          </div>
          <div className={`spec-kpi-value ${kpis.nextTone}`}>{kpis.nextLabel}</div>
          <div className="spec-kpi-sub">{kpis.nextCode}</div>
        </article>

        <button
          type="button"
          className={`spec-kpi-card spec-kpi-interactive${incompleteOnly ? ' is-active' : ''}`}
          aria-pressed={incompleteOnly}
          onClick={() => {
            setIncompleteOnly((prev) => {
              const next = !prev;
              if (next) scrollToList();
              return next;
            });
          }}
        >
          <div className="spec-kpi-top">
            <span className="spec-kpi-icon" aria-hidden="true">📋</span>
            <span className="spec-kpi-label">Données complètes</span>
          </div>
          <div className={`spec-kpi-value ${completionTone}`}>{kpis.completionPct} %</div>
          <div className="spec-kpi-sub">
            {kpis.totalMissingFields > 0
              ? `${kpis.totalMissingFields} champ${kpis.totalMissingFields > 1 ? 's' : ''} à compléter`
              : 'aucun champ manquant'}
            {incompleteOnly ? ' · filtre actif' : kpis.incompleteCount > 0 ? ' · filtrer' : ''}
          </div>
        </button>
      </section>

      {/* 3 graphiques SVG natifs mis à jour selon les filtres actifs */}
      <PreventiveSvgCharts rows={filteredRows} />

      <div className="card grid-auto-260">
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
              <p className="text-danger-mt0">{dataIssues.length} point(s) à vérifier</p>
              <ul className="list-compact">
                {dataIssues.slice(0, 6).map((issue, index) => (
                  <li key={index}>{issue}</li>
                ))}
              </ul>
              {dataIssues.length > 6 && (
                <p className="text-muted-12">Et {dataIssues.length - 6} autre(s) anomalie(s).</p>
              )}
            </>
          )}
        </section>
        <section>
          <h3 className="mt-0">Équipements prioritaires</h3>
          {priorityMilestones.length === 0 ? (
            <p className="mb-0">
              Aucun équipement hors service, en dépassement ou avec entretien imminent détecté.
            </p>
          ) : (
            <ul className="list-compact">
              {priorityMilestones.map((m) => (
                <li key={m.equipment.id} className="mb-6">
                  <span className={getUrgencyBadgeClass(m.urgency)} style={{ marginRight: 6 }}>
                    <span className={getUrgencyDotClass(m.urgency)} aria-hidden="true" />
                    {URGENCY_LABELS[m.urgency]}
                  </span>
                  <strong>{m.equipment.code}</strong>
                  {' · '}
                  {m.urgency === 'OUT_OF_SERVICE'
                    ? 'En attente de réparation'
                    : formatRemainingHoursLabel(m.remainingHours)}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Barre de filtres (recherche + type dynamique + état) juste au-dessus de la liste */}
      <div className="spec-filter-bar" ref={milestonesSectionRef} style={{ scrollMarginTop: 16 }}>
        <div className="spec-search-wrap">
          <Search size={15} className="spec-search-icon" aria-hidden="true" />
          <input
            type="search"
            className="spec-search-input"
            value={searchDraft}
            onChange={(e) => setSearchDraft(e.target.value)}
            placeholder="Rechercher un équipement…"
            aria-label="Rechercher un équipement"
          />
          {searchDraft.length > 0 && (
            <button
              type="button"
              className="spec-search-clear"
              aria-label="Effacer la recherche"
              onClick={() => {
                setSearchDraft('');
                setSearchQuery('');
              }}
            >
              <X size={14} />
            </button>
          )}
        </div>

        <div className="spec-filter-group" role="group" aria-label="Filtrer par type">
          {typeOptions.map((opt) => {
            const active = selectedTypes.has(opt.key);
            return (
              <button
                key={opt.key}
                type="button"
                className={`spec-filter-pill${active ? ' is-active' : ''}`}
                aria-pressed={active}
                onClick={() => toggleType(opt.key)}
              >
                {opt.key} ({opt.count})
              </button>
            );
          })}
        </div>

        <div className="spec-filter-group" role="group" aria-label="Filtrer par état">
          {STATE_BUTTONS.map((st) => {
            const active = selectedStates.has(st.key);
            return (
              <button
                key={st.key}
                type="button"
                className={`spec-filter-pill state-${st.key}${active ? ' is-active' : ''}`}
                aria-pressed={active}
                onClick={() => toggleState(st.key)}
              >
                <span aria-hidden="true">{st.icon}</span>
                {st.label} ({stateCounts[st.key]})
              </button>
            );
          })}
        </div>

        <div className="spec-filter-meta">
          {hasActiveFilter && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={resetFilters}>
              Réinitialiser
            </button>
          )}
          <span className="spec-result-count" aria-live="polite">
            {filteredRows.length} équipement{filteredRows.length > 1 ? 's' : ''} affiché
            {filteredRows.length > 1 ? 's' : ''} sur {allRows.length}
          </span>
        </div>
      </div>

      <div className="card">
        <div className="row-between-mb-14">
          <h3 className="mb-0">Prochains jalons de maintenance</h3>
          <button
            type="button"
            className="preavis-toggle-btn"
            aria-expanded={showPreavisConfig}
            onClick={() => setShowPreavisConfig((prev) => !prev)}
            title="Paramétrer les délais de préavis en jours utilisés pour sélectionner le cycle critique"
          >
            <SlidersHorizontal size={13} aria-hidden="true" />
            Préavis : {preavisDefaults.Mineur} / {preavisDefaults['Intermédiaire']} / {preavisDefaults.Majeur} / {preavisDefaults.Overhaul} j
          </button>
        </div>

        {showPreavisConfig && (
          <div className="preavis-config-bar" role="region" aria-label="Paramètres de préavis par cycle">
            <div className="preavis-config-fields">
              {CYCLE_LABELS_ORDER.map((cycleLabel) => (
                <label key={cycleLabel} className="preavis-field">
                  <span>{cycleLabel}</span>
                  <input
                    type="number"
                    min={0}
                    max={365}
                    step={1}
                    value={preavisDefaults[cycleLabel]}
                    onChange={(e) => handleUpdatePreavis(cycleLabel, e.target.value)}
                    aria-label={`Préavis ${cycleLabel} en jours`}
                  />
                  <span className="text-muted-xs">j</span>
                </label>
              ))}
            </div>
            <div className="row-gap-8-wrap">
              <span className="text-muted-xs">
                Sélection : dépassement (&ge; 100 %) &gt; marge la plus faible &gt; % le plus élevé
              </span>
              <button type="button" className="btn btn-ghost btn-sm" onClick={handleResetPreavis}>
                Réinitialiser
              </button>
            </div>
          </div>
        )}

        <div className="table-wrap">
          {overdueMilestones.length > 0 && (
            <div role="alert" className="dashboard-alert-banner">
              <div>
                <strong className="text-danger-strong">
                  {overdueMilestones.length} équipement(s) en dépassement :
                </strong>{' '}
                <span>
                  {overdueMilestones
                    .map(
                      (m) =>
                        `${m.equipment.code} (${formatRemainingHoursLabel(m.remainingHours).toLowerCase()})`
                    )
                    .join(' • ')}
                </span>
              </div>
              <button
                type="button"
                className="btn"
                style={{ padding: '4px 10px', fontSize: 12 }}
                onClick={() => toggleState('depasse')}
              >
                {selectedStates.has('depasse') ? 'Tout afficher' : 'Filtrer les critiques'}
              </button>
            </div>
          )}

          <table>
            <caption className="sr-only">
              Tableau des prochains jalons de maintenance par équipement
            </caption>
            <thead>
              <tr>
                {(
                  [
                    { key: 'nom', label: 'Équipement' },
                    { key: 'type', label: 'Type' },
                    { key: 'compteur', label: 'Compteur' },
                    { key: 'cycle', label: 'Cycle' },
                    { key: 'pct', label: '%' },
                    { key: 'marge', label: 'Marge' },
                    { key: 'echeance', label: 'Échéance' },
                  ] as const
                ).map((col) => {
                  const s = renderSortIndicator(col.key);
                  return (
                    <th key={col.key} aria-sort={s.ariaSort}>
                      <button
                        type="button"
                        className={`spec-sort-btn${s.isSorted ? ' is-sorted' : ''}`}
                        onClick={() => handleSortClick(col.key)}
                      >
                        {col.label}
                        <span className="spec-sort-arrow" aria-hidden="true">
                          {s.arrow}
                        </span>
                      </button>
                    </th>
                  );
                })}
                <th>Progression &amp; état</th>
              </tr>
            </thead>
            <tbody>
              {sortedRows.length === 0 ? (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)' }}>
                    Aucun équipement ne correspond aux filtres actifs.
                  </td>
                </tr>
              ) : (
                sortedRows.map((row) => {
                  const m = row.milestone;
                  const crit = row.criticalInfo?.critical ?? null;
                  return (
                    <tr key={row.id}>
                      <td>
                        <strong>{row.code}</strong> — {row.name}
                        {row.consoUnknown && (
                          <div style={{ fontSize: 11.5, color: '#ea580c', fontWeight: 600, marginTop: 2 }}>
                            ⚠ conso inconnue
                          </div>
                        )}
                      </td>
                      <td style={{ whiteSpace: 'nowrap' }}>{row.typeKey}</td>
                      <td style={{ whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
                        <strong>
                          {m.equipment.hasHourCounter ? formatHours(m.equipment.currentHours) : '—'}
                        </strong>
                      </td>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        {row.isOutOfService ? '—' : row.criticalShort ?? '—'}
                      </td>
                      <td style={{ whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
                        {row.isOutOfService || row.pct === null ? '—' : `${Math.round(row.pct)} %`}
                      </td>
                      <td
                        style={{
                          whiteSpace: 'nowrap',
                          fontVariantNumeric: 'tabular-nums',
                          fontWeight: 600,
                          color:
                            !row.isOutOfService && row.marge !== null && row.marge < 0
                              ? 'var(--red)'
                              : undefined,
                        }}
                      >
                        {row.isOutOfService ? '—' : formatMarginLabel(row.marge)}
                      </td>
                      <td>
                        {row.isOutOfService ? (
                          '—'
                        ) : (
                          <div className="remaining-cell">
                            <span>{row.displayDate}</span>
                            {crit && crit.jours !== null && (
                              <span className="remaining-context">
                                {crit.jours <= 0 ? 'Immédiat' : `≈ ${formatDaysLabel(crit.jours)}`}
                              </span>
                            )}
                          </div>
                        )}
                      </td>
                      <td style={{ minWidth: 270 }}>
                        {row.isOutOfService ? (
                          <div>
                            <span className="pill dark">
                              <span className="status-dot dot-dark" aria-hidden="true" />
                              En attente de réparation
                            </span>
                            {m.equipment.defectText && m.equipment.defectText !== 'RAS' && (
                              <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 4 }}>
                                {m.equipment.defectText}
                              </div>
                            )}
                          </div>
                        ) : row.criticalInfo ? (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                            <CriticalCycleBar result={row.criticalInfo} />
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                              <span className={remainingValueClass(row.displayUrgency)} style={{ fontSize: 12, fontVariantNumeric: 'tabular-nums' }}>
                                {formatRemainingHoursLabel(row.displayRemaining)}
                              </span>
                              <span className={getUrgencyBadgeClass(row.displayUrgency)}>
                                <span className={getUrgencyDotClass(row.displayUrgency)} aria-hidden="true" />
                                {row.displayUrgencyLabel}
                              </span>
                            </div>
                          </div>
                        ) : (
                          <span className="text-muted-xs">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })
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
