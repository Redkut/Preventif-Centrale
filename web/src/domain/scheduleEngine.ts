import {
  AvailabilityFamilyKey,
  Equipment,
  EquipmentCategory,
  EquipmentStatus,
  FamilyAvailability,
  GanttCellType,
  MaintenanceOverride,
  MaintenanceTierConfig,
  MaintenanceTierType,
} from '../types/nocibe';

export type MilestoneUrgency =
  | 'OVERDUE'
  | 'IMMINENT'
  | 'APPROACHING'
  | 'SOON'
  | 'REVISION'
  | 'OUT_OF_SERVICE'
  | 'NORMAL'
  | 'OK'
  | 'NO_COUNTER';

export const URGENCY_LABELS: Record<MilestoneUrgency, string> = {
  OVERDUE: 'Dépassé / Urgent',
  IMMINENT: 'Imminent (< 500 h)',
  APPROACHING: 'Proche (< 1 000 h)',
  SOON: 'Proche (< 1 000 h)',
  REVISION: 'Révision en cours',
  OUT_OF_SERVICE: 'Hors service',
  NORMAL: 'Nominal',
  OK: 'Nominal',
  NO_COUNTER: 'Sans compteur',
};

/** Options uniques pour les filtres d'urgence (sans les alias rétrocompatibles APPROACHING / NORMAL). */
export const URGENCY_FILTER_OPTIONS: readonly MilestoneUrgency[] = [
  'OVERDUE',
  'IMMINENT',
  'SOON',
  'REVISION',
  'OUT_OF_SERVICE',
  'OK',
];

/** Rang de priorité pour la section "Équipements prioritaires" : 1. Dépassé, 2. Imminent, 3. Hors service. */
export function getUrgencyPriorityRank(urgency: MilestoneUrgency): number {
  if (urgency === 'OVERDUE') return 0;
  if (urgency === 'IMMINENT') return 1;
  if (urgency === 'OUT_OF_SERVICE') return 2;
  return 3;
}

export interface EquipmentMilestone {
  // Champs rétrocompatibles (DashboardPage / composants existants)
  equipment: Equipment;
  nextTargetHours: number;
  intervalHours: number;
  remainingHours: number;
  progressFraction: number;
  milestoneLabel: string;
  urgency: MilestoneUrgency;
  estimatedMonthLabel: string;
  // Champs explicites M1+
  equipmentId: string;
  code: string;
  name: string;
  category: EquipmentCategory;
  status: EquipmentStatus;
  currentHours: number;
  lastMajorHours: number;
  lastMaintenanceDate?: string;
  lastMaintenanceGamme?: string;
  lastMaintenanceCounterHours?: number;
  gammeLabel: string;
  occurrenceNumber: number;
  occurrenceLabel: string;
  tierType: MaintenanceTierType;
  tierIntervalHours: number;
  targetCounterHours: number;
  progressRatio: number;
  estimatedDate: string;
}

export interface GanttCell {
  year: number;
  month: number;
  label: string;
  subLabel?: string;
  cellType: GanttCellType;
  isManualOverride: boolean;
  isOverride: boolean;
  overrideId?: string;
  note: string;
  gammeLabel: string;
  occurrenceNumber?: number;
  occurrenceLabel?: string;
  targetCounterHours?: number;
  tooltipText: string;
}

export interface GanttRow {
  rowKey: string;
  sectionTitle: string;
  displayName: string;
  currentHoursText: string;
  referenceHoursText: string;
  obsText: string;
  cells: Record<string, GanttCell>;
}

export interface RecordCompletedMaintenanceInput {
  tierType: MaintenanceTierType;
  gammeLabel: string;
  maintenanceDate: string;
  counterHours?: number;
  note?: string;
}

const FRENCH_MONTHS_SHORT = [
  'Janv',
  'Fév',
  'Mars',
  'Avril',
  'Mai',
  'Juin',
  'Juil',
  'Août',
  'Sept',
  'Oct',
  'Nov',
  'Déc',
];

const OVERDUE_LOOKBACK_HOURS = 1000;
const EARLY_COMPLETION_TOLERANCE_HOURS = 500;
const VALID_TIER_TYPES = new Set<MaintenanceTierType>(['MINOR', 'INTERMEDIATE', 'MAJOR']);

function sanitizeTierType(tierType: unknown): MaintenanceTierType {
  return VALID_TIER_TYPES.has(tierType as MaintenanceTierType)
    ? (tierType as MaintenanceTierType)
    : 'MINOR';
}

function getSafeBaseCount(
  map: Record<string, number> | undefined,
  key: string
): number {
  if (!map || !Object.prototype.hasOwnProperty.call(map, key)) {
    return 0;
  }
  const value = map[key];
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : 0;
}

function setSafeCount(target: Record<string, number>, key: string, value: number): void {
  Object.defineProperty(target, key, {
    value,
    writable: true,
    enumerable: true,
    configurable: true,
  });
}

export function monthNameShort(month: number): string {
  return FRENCH_MONTHS_SHORT[Math.max(0, Math.min(11, month - 1))] ?? 'Janv';
}

export function formatHours(value: number, includeUnit = true): string {
  const formatted = value.toLocaleString('fr-FR', {
    maximumFractionDigits: 2,
  });
  return includeUnit ? `${formatted} h` : formatted;
}

export function normalizeGammeKey(gammeLabel: string): string {
  return gammeLabel.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function formatOccurrenceLabel(occurrenceNumber: number): string {
  const n = Math.max(1, Math.floor(occurrenceNumber));
  return n === 1 ? '1re Maint.' : `${n}e Maint.`;
}

function formatOrdinalPrefix(occurrenceNumber: number, gammeLabel: string): string {
  const n = Math.max(1, Math.floor(occurrenceNumber));
  if (n === 1) {
    return /^(révision|maintenance)/i.test(gammeLabel.trim()) ? '1re' : '1er';
  }
  return `${n}e`;
}

export function formatTooltipText(
  occurrenceNumber: number,
  gammeLabel: string,
  targetCounterHours: number,
  extraNote?: string
): string {
  const base = `${formatOrdinalPrefix(occurrenceNumber, gammeLabel)} ${gammeLabel} — Compteur cible : ${formatHours(targetCounterHours)}`;
  return extraNote ? `${base} (${extraNote})` : base;
}

export function parseReadingYearMonth(readingDate: string): [number, number] {
  const trimmed = readingDate.trim();
  const isoMatch = /^(\d{4})[\/\-.](\d{1,2})[\/\-.](\d{1,2})$/.exec(trimmed);
  if (isoMatch) {
    const year = Math.max(2024, Math.min(2045, parseInt(isoMatch[1], 10) || 2026));
    const month = Math.max(1, Math.min(12, parseInt(isoMatch[2], 10) || 11));
    return [year, month];
  }
  const parts = trimmed.split(/[\/\-.]/);
  if (parts.length === 3) {
    const month = Math.max(1, Math.min(12, parseInt(parts[1], 10) || 11));
    const year = Math.max(2024, Math.min(2045, parseInt(parts[2], 10) || 2026));
    return [year, month];
  }
  return [2026, 11];
}

function parseReadingDateParts(readingDate: string): [number, number, number] {
  const trimmed = readingDate.trim();
  const isoMatch = /^(\d{4})[\/\-.](\d{1,2})[\/\-.](\d{1,2})$/.exec(trimmed);
  if (isoMatch) {
    const year = Math.max(2024, Math.min(2045, parseInt(isoMatch[1], 10) || 2026));
    const month = Math.max(1, Math.min(12, parseInt(isoMatch[2], 10) || 11));
    const day = Math.max(1, Math.min(31, parseInt(isoMatch[3], 10) || 26));
    return [year, month, day];
  }
  const parts = trimmed.split(/[\/\-.]/);
  if (parts.length === 3) {
    const day = Math.max(1, Math.min(31, parseInt(parts[0], 10) || 26));
    const month = Math.max(1, Math.min(12, parseInt(parts[1], 10) || 11));
    const year = Math.max(2024, Math.min(2045, parseInt(parts[2], 10) || 2026));
    return [year, month, day];
  }
  return [2026, 11, 26];
}

function formatEstimatedDate(readingDate: string, monthsExact: number): string {
  const [year, month, day] = parseReadingDateParts(readingDate);
  const daysToAdd = Math.max(0, Math.round(monthsExact * 30.4375));
  const dt = new Date(Date.UTC(year, month - 1, day + daysToAdd));
  const d = String(dt.getUTCDate()).padStart(2, '0');
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const y = dt.getUTCFullYear();
  return `${d}/${m}/${y}`;
}

export function isHfoSeparator(
  eq: Pick<Equipment, 'id' | 'code'> & { name?: string }
): boolean {
  return (
    /^hfo/i.test(eq.id.trim()) ||
    /^hfo/i.test(eq.code.trim()) ||
    (typeof eq.name === 'string' && /\bhfo\b/i.test(eq.name))
  );
}

export function getDefaultMaintenanceTiers(
  eq: Pick<Equipment, 'id' | 'code' | 'category'> & { name?: string }
): MaintenanceTierConfig[] {
  if (eq.category === 'GTG') {
    return [
      {
        id: 't_3000',
        intervalHours: 3000,
        gammeLabel: 'Entretien 3 000 h (Mineur)',
        tierType: 'MINOR',
      },
      {
        id: 't_6000',
        intervalHours: 6000,
        gammeLabel: 'Entretien 6 000 h (Intermédiaire)',
        tierType: 'INTERMEDIATE',
      },
      {
        id: 't_9000',
        intervalHours: 9000,
        gammeLabel: 'Entretien 9 000 h (Mineur)',
        tierType: 'MINOR',
      },
      {
        id: 't_12000',
        intervalHours: 12000,
        gammeLabel: 'Révision 12 000 h (Majeur)',
        tierType: 'MAJOR',
      },
      {
        id: 't_15000',
        intervalHours: 15000,
        gammeLabel: 'Entretien 3 000 h (Mineur)',
        tierType: 'MINOR',
      },
      {
        id: 't_18000',
        intervalHours: 18000,
        gammeLabel: 'Entretien 6 000 h (Intermédiaire)',
        tierType: 'INTERMEDIATE',
      },
      {
        id: 't_21000',
        intervalHours: 21000,
        gammeLabel: 'Entretien 9 000 h (Mineur)',
        tierType: 'MINOR',
      },
      {
        id: 't_24000',
        intervalHours: 24000,
        gammeLabel: 'Overhaul 24 000 h (Majeur)',
        tierType: 'MAJOR',
      },
    ];
  }

  if (isHfoSeparator(eq)) {
    return [
      {
        id: 't_3000',
        intervalHours: 3000,
        gammeLabel: 'Entretien 3 000 h (Mineur)',
        tierType: 'MINOR',
      },
      {
        id: 't_6000',
        intervalHours: 6000,
        gammeLabel: 'Entretien 6 000 h (Intermédiaire)',
        tierType: 'INTERMEDIATE',
      },
      {
        id: 't_9000',
        intervalHours: 9000,
        gammeLabel: 'Entretien 9 000 h (Mineur)',
        tierType: 'MINOR',
      },
      {
        id: 't_12000',
        intervalHours: 12000,
        gammeLabel: 'Révision 12 000 h (Majeur)',
        tierType: 'MAJOR',
      },
    ];
  }

  if (eq.category === 'TURBO') {
    return [
      {
        id: 't_12000',
        intervalHours: 12000,
        gammeLabel: 'Entretien 12 000 h',
        tierType: 'MINOR',
      },
      {
        id: 't_24000',
        intervalHours: 24000,
        gammeLabel: 'Entretien 12 000 h',
        tierType: 'INTERMEDIATE',
      },
      {
        id: 't_36000',
        intervalHours: 36000,
        gammeLabel: 'Entretien 12 000 h',
        tierType: 'INTERMEDIATE',
      },
      {
        id: 't_48000',
        intervalHours: 48000,
        gammeLabel: 'Remplacement cartouche 48 000 h',
        tierType: 'MAJOR',
      },
    ];
  }

  if (eq.category === 'SDMO') {
    return [
      {
        id: 't_2000',
        intervalHours: 2000,
        gammeLabel: 'Entretien 2 000 h (Mineur)',
        tierType: 'MINOR',
      },
      {
        id: 't_4000',
        intervalHours: 4000,
        gammeLabel: 'Entretien 4 000 h (Intermédiaire)',
        tierType: 'INTERMEDIATE',
      },
      {
        id: 't_8000',
        intervalHours: 8000,
        gammeLabel: 'Révision 8 000 h (Majeur)',
        tierType: 'MAJOR',
      },
      {
        id: 't_10000',
        intervalHours: 10000,
        gammeLabel: 'Entretien 2 000 h (Mineur)',
        tierType: 'MINOR',
      },
      {
        id: 't_12000',
        intervalHours: 12000,
        gammeLabel: 'Entretien 4 000 h (Intermédiaire)',
        tierType: 'INTERMEDIATE',
      },
      {
        id: 't_16000',
        intervalHours: 16000,
        gammeLabel: 'Overhaul 16 000 h (Majeur)',
        tierType: 'MAJOR',
      },
    ];
  }

  return [
    {
      id: 't_2000',
      intervalHours: 2000,
      gammeLabel: 'Entretien 2 000 h (Mineur)',
      tierType: 'MINOR',
    },
    {
      id: 't_4000',
      intervalHours: 4000,
      gammeLabel: 'Entretien 4 000 h (Intermédiaire)',
      tierType: 'INTERMEDIATE',
    },
    {
      id: 't_8000',
      intervalHours: 8000,
      gammeLabel: 'Révision 8 000 h (Majeur)',
      tierType: 'MAJOR',
    },
  ];
}

export function buildCustomTiersFromLegacyIntervals(
  eq: Pick<
    Equipment,
    'id' | 'code' | 'category' | 'minorIntervalHours' | 'intermediateIntervalHours' | 'majorIntervalHours'
  > & { name?: string }
): MaintenanceTierConfig[] {
  const defaults = getDefaultMaintenanceTiers(eq);
  if (eq.category === 'TURBO') {
    return defaults;
  }

  const is3kFamily = eq.category === 'GTG' || isHfoSeparator(eq);
  const stdMinor = is3kFamily ? 3000 : 2000;
  const stdInter = is3kFamily ? 6000 : 4000;
  const stdMajor = defaults[defaults.length - 1]?.intervalHours ?? (is3kFamily ? 12000 : 8000);
  // Anciens cycles « majeur » équivalents aux nouveaux cycles Overhaul (GTG 12k→24k, SDMO 8k→16k)
  const equivalentMajors =
    eq.category === 'GTG' ? [12000, 24000] : eq.category === 'SDMO' ? [8000, 16000] : [stdMajor];

  const minor = Number.isFinite(eq.minorIntervalHours) && eq.minorIntervalHours > 0 ? eq.minorIntervalHours : stdMinor;
  const inter =
    Number.isFinite(eq.intermediateIntervalHours) && eq.intermediateIntervalHours > 0
      ? Math.max(minor, eq.intermediateIntervalHours)
      : stdInter;
  const major =
    Number.isFinite(eq.majorIntervalHours) && eq.majorIntervalHours > 0
      ? Math.max(inter, eq.majorIntervalHours)
      : stdMajor;

  if (minor === stdMinor && inter === stdInter && equivalentMajors.includes(major)) {
    return defaults;
  }

  const raw: MaintenanceTierConfig[] = [
    {
      id: `t_${minor}`,
      intervalHours: minor,
      gammeLabel: `Entretien ${formatHours(minor)} (Mineur)`,
      tierType: 'MINOR',
    },
  ];
  if (inter > minor) {
    raw.push({
      id: `t_${inter}`,
      intervalHours: inter,
      gammeLabel: `Entretien ${formatHours(inter)} (Intermédiaire)`,
      tierType: 'INTERMEDIATE',
    });
  }
  if (major > inter) {
    raw.push({
      id: `t_${major}`,
      intervalHours: major,
      gammeLabel: `Révision ${formatHours(major)} (Majeur)`,
      tierType: 'MAJOR',
    });
  }
  if (raw.length > 0 && !raw.some((t) => t.tierType === 'MAJOR')) {
    const lastIdx = raw.length - 1;
    const lastTier = raw[lastIdx];
    raw[lastIdx] = {
      ...lastTier,
      gammeLabel: `Révision ${formatHours(lastTier.intervalHours)} (Majeur)`,
      tierType: 'MAJOR',
    };
  }
  return raw;
}

export function getEffectiveMaintenanceTiers(eq: Equipment): MaintenanceTierConfig[] {
  if (Array.isArray(eq.maintenanceTiers) && eq.maintenanceTiers.length > 0) {
    const valid = eq.maintenanceTiers
      .filter(
        (t) =>
          t &&
          Number.isFinite(t.intervalHours) &&
          t.intervalHours > 0 &&
          typeof t.gammeLabel === 'string' &&
          t.gammeLabel.trim().length > 0
      )
      .map((t) => ({
        ...t,
        id: typeof t.id === 'string' && t.id.trim().length > 0 ? t.id : `t_${t.intervalHours}`,
        tierType: sanitizeTierType(t.tierType),
      }))
      .sort((a, b) => a.intervalHours - b.intervalHours);
    if (valid.length > 0) {
      return valid;
    }
  }
  return buildCustomTiersFromLegacyIntervals(eq);
}

interface CycleAnchor {
  tiers: MaintenanceTierConfig[];
  majorCycle: number;
  cycleBaseHours: number;
  priorCompletedCycles: number;
  hoursInCycle: number;
}

function resolveCycleAnchor(eq: Equipment): CycleAnchor {
  const tiers = getEffectiveMaintenanceTiers(eq);
  const majorCycle = tiers[tiers.length - 1]?.intervalHours ?? 8000;

  let cycleBaseHours = 0;
  let priorCompletedCycles = 0;

  if (eq.lastMajorHours > 0) {
    cycleBaseHours = eq.lastMajorHours;
    priorCompletedCycles = 0;
  } else if (eq.currentHours >= majorCycle && majorCycle > 0) {
    priorCompletedCycles = Math.floor(eq.currentHours / majorCycle);
    cycleBaseHours = priorCompletedCycles * majorCycle;
  }

  const hoursInCycle = Math.max(0, eq.currentHours - cycleBaseHours);

  return {
    tiers,
    majorCycle,
    cycleBaseHours,
    priorCompletedCycles,
    hoursInCycle,
  };
}

function isTierCompletedInCurrentCycle(
  eq: Equipment,
  tier: MaintenanceTierConfig,
  cycleBaseHours: number
): boolean {
  if (
    eq.lastMaintenanceCounterHours === undefined ||
    !Number.isFinite(eq.lastMaintenanceCounterHours) ||
    eq.lastMaintenanceCounterHours < cycleBaseHours
  ) {
    return false;
  }
  const targetCounter = cycleBaseHours + tier.intervalHours;
  if (targetCounter <= eq.lastMaintenanceCounterHours) {
    return true;
  }
  if (
    eq.lastMaintenanceGamme &&
    normalizeGammeKey(eq.lastMaintenanceGamme) === normalizeGammeKey(tier.gammeLabel) &&
    Math.abs(targetCounter - eq.lastMaintenanceCounterHours) <= EARLY_COMPLETION_TOLERANCE_HOURS
  ) {
    return true;
  }
  return false;
}

function computeTierOccurrenceNumber(
  eq: Equipment,
  tiers: MaintenanceTierConfig[],
  tierIndex: number,
  priorCompletedCycles: number,
  extraCycles = 0
): number {
  const tier = tiers[tierIndex];
  const key = normalizeGammeKey(tier.gammeLabel);
  const countPerCycle = tiers.filter((t) => normalizeGammeKey(t.gammeLabel) === key).length;
  const indexInCycle = tiers
    .slice(0, tierIndex + 1)
    .filter((t) => normalizeGammeKey(t.gammeLabel) === key).length;
  const baseBefore = getSafeBaseCount(eq.baseCountBeforeLastMajor, key);
  return baseBefore + (priorCompletedCycles + extraCycles) * countPerCycle + indexInCycle;
}

export function computeEquipmentMilestone(
  eq: Equipment,
  readingDate: string
): EquipmentMilestone {
  if (!eq.hasHourCounter) {
    return {
      equipment: eq,
      nextTargetHours: 0,
      intervalHours: 0,
      remainingHours: 0,
      progressFraction: 0,
      milestoneLabel: 'Maintenance périodique (sans compteur)',
      urgency: 'NO_COUNTER',
      estimatedMonthLabel: '—',
      equipmentId: eq.id,
      code: eq.code,
      name: eq.name,
      category: eq.category,
      status: eq.status,
      currentHours: eq.currentHours,
      lastMajorHours: eq.lastMajorHours,
      lastMaintenanceDate: eq.lastMaintenanceDate,
      lastMaintenanceGamme: eq.lastMaintenanceGamme,
      lastMaintenanceCounterHours: eq.lastMaintenanceCounterHours,
      gammeLabel: 'Maintenance périodique (sans compteur)',
      occurrenceNumber: 1,
      occurrenceLabel: '1re Maint.',
      tierType: 'MINOR',
      tierIntervalHours: 0,
      targetCounterHours: 0,
      progressRatio: 0,
      estimatedDate: '—',
    };
  }

  const [baseYear, baseMonth] = parseReadingYearMonth(readingDate);
  const baseIndex = baseYear * 12 + (baseMonth - 1);
  const anchor = resolveCycleAnchor(eq);
  const { tiers, majorCycle, cycleBaseHours, priorCompletedCycles, hoursInCycle } = anchor;

  let activeTierIndex = tiers.length - 1;

  if (hoursInCycle < majorCycle) {
    const noLookbackCap = eq.category === 'TURBO';
    const recentOverdueIdx = tiers.findIndex(
      (t) =>
        hoursInCycle >= t.intervalHours &&
        (noLookbackCap ||
          t.tierType === 'MAJOR' ||
          t.intervalHours >= 12000 ||
          hoursInCycle - t.intervalHours <= OVERDUE_LOOKBACK_HOURS) &&
        !isTierCompletedInCurrentCycle(eq, t, cycleBaseHours)
    );

    if (recentOverdueIdx >= 0) {
      activeTierIndex = recentOverdueIdx;
    } else {
      const nextIdx = tiers.findIndex(
        (t) =>
          t.intervalHours > hoursInCycle &&
          !isTierCompletedInCurrentCycle(eq, t, cycleBaseHours)
      );
      activeTierIndex = nextIdx >= 0 ? nextIdx : tiers.length - 1;
    }
  }

  const activeTier = tiers[activeTierIndex];
  const targetCounterHours = Math.round((cycleBaseHours + activeTier.intervalHours) * 100) / 100;
  const remainingHours = Math.round((targetCounterHours - eq.currentHours) * 100) / 100;

  const prevInterval = activeTierIndex > 0 ? tiers[activeTierIndex - 1].intervalHours : 0;
  const span = Math.max(1, activeTier.intervalHours - prevInterval);
  const progressRatio =
    remainingHours <= 0
      ? 1
      : Math.max(0, Math.min(1, (hoursInCycle - prevInterval) / span));

  const occurrenceNumber = computeTierOccurrenceNumber(
    eq,
    tiers,
    activeTierIndex,
    priorCompletedCycles,
    0
  );
  const occurrenceLabel = formatOccurrenceLabel(occurrenceNumber);

  let urgency: MilestoneUrgency = 'OK';
  if (eq.revisionEndMonth) {
    urgency = 'REVISION';
  } else if (eq.status === 'A') {
    urgency = 'OUT_OF_SERVICE';
  } else if (remainingHours <= 0) {
    urgency = 'OVERDUE';
  } else if (remainingHours < 500) {
    urgency = 'IMMINENT';
  } else if (remainingHours < 1000) {
    urgency = 'SOON';
  }

  let estimatedMonthLabel = '—';
  let estimatedDate = '—';

  if (eq.monthlyAvgHours > 0 && !eq.fixedCounter && eq.status !== 'A') {
    if (remainingHours <= 0) {
      estimatedMonthLabel = 'Immédiat';
      estimatedDate = 'Immédiat';
    } else {
      const monthsExact = remainingHours / eq.monthlyAvgHours;
      const deltaMonths = Math.floor(Math.max(0, remainingHours - 1e-6) / eq.monthlyAvgHours);
      const targetIdx = baseIndex + deltaMonths;
      const y = Math.floor(targetIdx / 12);
      const m = (targetIdx % 12) + 1;
      estimatedMonthLabel = `${monthNameShort(m)} ${y}`;
      estimatedDate = formatEstimatedDate(readingDate, monthsExact);
    }
  }

  const milestoneLabel = `${activeTier.gammeLabel} (${occurrenceLabel}) — Compteur cible : ${formatHours(targetCounterHours)}`;

  return {
    equipment: eq,
    nextTargetHours: targetCounterHours,
    intervalHours: activeTier.intervalHours,
    remainingHours,
    progressFraction: progressRatio,
    milestoneLabel,
    urgency,
    estimatedMonthLabel,
    equipmentId: eq.id,
    code: eq.code,
    name: eq.name,
    category: eq.category,
    status: eq.status,
    currentHours: eq.currentHours,
    lastMajorHours: eq.lastMajorHours,
    lastMaintenanceDate: eq.lastMaintenanceDate,
    lastMaintenanceGamme: eq.lastMaintenanceGamme,
    lastMaintenanceCounterHours: eq.lastMaintenanceCounterHours,
    gammeLabel: activeTier.gammeLabel,
    occurrenceNumber,
    occurrenceLabel,
    tierType: activeTier.tierType,
    tierIntervalHours: activeTier.intervalHours,
    targetCounterHours,
    progressRatio,
    estimatedDate,
  };
}

export function computeMilestones(
  equipments: Equipment[],
  readingDate: string,
  options?: { includeNoCounter?: boolean }
): EquipmentMilestone[] {
  const includeNoCounter = options?.includeNoCounter ?? false;
  return equipments
    .filter((eq) => includeNoCounter || eq.hasHourCounter)
    .map((eq) => computeEquipmentMilestone(eq, readingDate));
}

// ---------------------------------------------------------------------------
// Overhaul (révision générale) : seconde barre d'évolution
// ---------------------------------------------------------------------------

/**
 * Seuils d'alerte overhaul en heures fixes :
 * 700 h (≈ 1 mois) pour les générateurs, 350 h (≈ 2 semaines) pour les auxiliaires.
 */
export const OVERHAUL_ALERT_HOURS_GENERATOR = 700;
export const OVERHAUL_ALERT_HOURS_AUXILIARY = 350;

export type ProgressLevel = 'OK' | 'APPROACHING' | 'ALERT' | 'OVERDUE';

export const PROGRESS_LEVEL_LABELS: Record<ProgressLevel, string> = {
  OK: 'Nominal',
  APPROACHING: 'Proche',
  ALERT: 'Alerte',
  OVERDUE: 'Dépassé',
};

export function isGeneratorCategory(category: EquipmentCategory): boolean {
  return category === 'GTG' || category === 'SDMO' || category === 'TURBO';
}

/** Seuil d'alerte overhaul : 700 h pour GTG / SDMO / turbos, 350 h pour les autres. */
export function getOverhaulAlertThresholdHours(category: EquipmentCategory): number {
  return isGeneratorCategory(category)
    ? OVERHAUL_ALERT_HOURS_GENERATOR
    : OVERHAUL_ALERT_HOURS_AUXILIARY;
}

/** Niveau de la barre du prochain entretien (seuils existants : 1 000 h / 500 h). */
export function getNextMaintenanceLevel(remainingHours: number): ProgressLevel {
  if (remainingHours <= 0) return 'OVERDUE';
  if (remainingHours < 500) return 'ALERT';
  if (remainingHours < 1000) return 'APPROACHING';
  return 'OK';
}

/** Niveau de la barre overhaul : orange au seuil de préavis, rouge en dépassement. */
export function getOverhaulLevel(remainingHours: number, thresholdHours: number): ProgressLevel {
  if (remainingHours <= 0) return 'OVERDUE';
  if (remainingHours <= thresholdHours) return 'ALERT';
  return 'OK';
}

export interface OverhaulMilestone {
  gammeLabel: string;
  intervalHours: number;
  cycleBaseHours: number;
  targetCounterHours: number;
  remainingHours: number;
  progressRatio: number;
  thresholdHours: number;
  level: ProgressLevel;
  estimatedDate: string;
  /** Vrai quand le prochain entretien est déjà l'overhaul : une seule barre suffit. */
  sameAsNextMaintenance: boolean;
}

export function computeOverhaulMilestone(
  eq: Equipment,
  readingDate: string,
  nextMilestone?: EquipmentMilestone
): OverhaulMilestone | null {
  if (!eq.hasHourCounter) return null;
  const { tiers, majorCycle, cycleBaseHours, hoursInCycle } = resolveCycleAnchor(eq);
  const majorTier = tiers[tiers.length - 1];
  if (!majorTier || majorCycle <= 0) return null;

  const targetCounterHours = Math.round((cycleBaseHours + majorCycle) * 100) / 100;
  const remainingHours = Math.round((targetCounterHours - eq.currentHours) * 100) / 100;
  const progressRatio = remainingHours <= 0 ? 1 : Math.max(0, Math.min(1, hoursInCycle / majorCycle));

  const thresholdHours = getOverhaulAlertThresholdHours(eq.category);

  let estimatedDate = '—';
  if (remainingHours <= 0) {
    estimatedDate = 'Immédiat';
  } else if (eq.monthlyAvgHours > 0 && !eq.fixedCounter && eq.status !== 'A') {
    estimatedDate = formatEstimatedDate(readingDate, remainingHours / eq.monthlyAvgHours);
  }

  const next = nextMilestone ?? computeEquipmentMilestone(eq, readingDate);
  const sameAsNextMaintenance =
    Math.abs(next.targetCounterHours - targetCounterHours) < 0.01 &&
    next.tierIntervalHours === majorTier.intervalHours;

  return {
    gammeLabel: majorTier.gammeLabel,
    intervalHours: majorCycle,
    cycleBaseHours,
    targetCounterHours,
    remainingHours,
    progressRatio,
    thresholdHours,
    level: getOverhaulLevel(remainingHours, thresholdHours),
    estimatedDate,
    sameAsNextMaintenance,
  };
}

interface ProjectedEvent {
  cellType: GanttCellType;
  gammeLabel: string;
  occurrenceNumber: number;
  targetCounterHours: number;
}

const CELL_PRIORITY: Record<GanttCellType, number> = {
  OVERDUE: 5,
  MAJOR: 4,
  INTERMEDIATE: 3,
  MINOR: 2,
  DONE: 1,
  CLEAR: 0,
};

export function buildPlanningMatrix(
  equipments: Equipment[],
  overrides: MaintenanceOverride[],
  startYear: number,
  endYear: number,
  readingDate: string
): GanttRow[] {
  const [baseYear, baseMonth] = parseReadingYearMonth(readingDate);
  const baseIndex = baseYear * 12 + (baseMonth - 1);

  const overrideMap = new Map<string, MaintenanceOverride>();
  for (const ov of overrides) {
    overrideMap.set(`${ov.equipmentKey}_${ov.year}_${ov.month}`, ov);
  }

  const planned = equipments.filter((eq) => eq.includeInPlanning && eq.hasHourCounter);

  return planned.map((eq) => {
    const anchor = resolveCycleAnchor(eq);
    const { tiers, majorCycle, cycleBaseHours, priorCompletedCycles } = anchor;
    const milestone = computeEquipmentMilestone(eq, readingDate);

    const eventsByCell = new Map<string, ProjectedEvent[]>();
    const pushEvent = (year: number, month: number, ev: ProjectedEvent) => {
      if (year < startYear || year > endYear) return;
      const key = `${year}_${month}`;
      const list = eventsByCell.get(key) ?? [];
      list.push(ev);
      eventsByCell.set(key, list);
    };

    // 1. Retard actif au mois de relevé courant (hors équipement déjà à l'arrêt en révision)
    if (milestone.remainingHours <= 0 && !(eq.status === 'A' && eq.revisionEndMonth)) {
      pushEvent(baseYear, baseMonth, {
        cellType: 'OVERDUE',
        gammeLabel: milestone.gammeLabel,
        occurrenceNumber: milestone.occurrenceNumber,
        targetCounterHours: milestone.targetCounterHours,
      });
    }

    // 2. Projections futures unifiées jusqu'à endYear
    if (eq.monthlyAvgHours > 0 && !eq.fixedCounter && eq.status !== 'A') {
      const maxEndIdx = endYear * 12 + 11;
      const maxHorizonMonths = Math.max(1, maxEndIdx - baseIndex + 1);
      const maxProjectedHours = eq.currentHours + maxHorizonMonths * eq.monthlyAvgHours;

      const runningCounts = new Map<string, number>();
      for (const t of tiers) {
        const key = normalizeGammeKey(t.gammeLabel);
        if (!runningCounts.has(key)) {
          const countPerCycle = tiers.filter((x) => normalizeGammeKey(x.gammeLabel) === key).length;
          const baseBefore = getSafeBaseCount(eq.baseCountBeforeLastMajor, key);
          runningCounts.set(key, baseBefore + priorCompletedCycles * countPerCycle);
        }
      }

      for (let cycleIdx = 0; cycleIdx < 50; cycleIdx++) {
        const cycleOffset = cycleBaseHours + cycleIdx * majorCycle;
        if (cycleOffset > maxProjectedHours) break;

        for (const tier of tiers) {
          const key = normalizeGammeKey(tier.gammeLabel);
          const occNum = (runningCounts.get(key) ?? 0) + 1;
          runningCounts.set(key, occNum);

          const targetCounter = Math.round((cycleOffset + tier.intervalHours) * 100) / 100;
          if (targetCounter <= eq.currentHours) continue;
          if (cycleIdx === 0 && isTierCompletedInCurrentCycle(eq, tier, cycleBaseHours)) continue;
          if (targetCounter > maxProjectedHours) continue;

          const deltaMonths = Math.floor(
            Math.max(0, targetCounter - eq.currentHours - 1e-6) / eq.monthlyAvgHours
          );
          const targetIdx = baseIndex + deltaMonths;
          const y = Math.floor(targetIdx / 12);
          const m = (targetIdx % 12) + 1;

          pushEvent(y, m, {
            cellType: tier.tierType,
            gammeLabel: tier.gammeLabel,
            occurrenceNumber: occNum,
            targetCounterHours: targetCounter,
          });
        }
      }
    }

    const cells: Record<string, GanttCell> = {};

    for (let y = startYear; y <= endYear; y++) {
      for (let m = 1; m <= 12; m++) {
        const key = `${y}_${m}`;
        const ov = overrideMap.get(`${eq.id}_${y}_${m}`);

        if (ov) {
          const effectiveGamme = ov.gammeLabel || ov.label;
          const occLabel =
            ov.occurrenceLabel ??
            (ov.occurrenceNumber !== undefined
              ? formatOccurrenceLabel(ov.occurrenceNumber)
              : undefined);
          const subLabel =
            ov.targetCounterHours !== undefined
              ? `Compteur cible : ${formatHours(ov.targetCounterHours)}`
              : undefined;
          const tooltipText =
            ov.occurrenceNumber !== undefined && ov.targetCounterHours !== undefined
              ? formatTooltipText(
                  ov.occurrenceNumber,
                  effectiveGamme,
                  ov.targetCounterHours,
                  ov.note || undefined
                )
              : ov.note
              ? `${effectiveGamme} — ${ov.note}`
              : effectiveGamme;

          cells[key] = {
            year: y,
            month: m,
            label: ov.label,
            subLabel,
            cellType: ov.cellType,
            isManualOverride: true,
            isOverride: true,
            overrideId: ov.id,
            note: ov.note,
            gammeLabel: effectiveGamme,
            occurrenceNumber: ov.occurrenceNumber,
            occurrenceLabel: occLabel,
            targetCounterHours: ov.targetCounterHours,
            tooltipText,
          };
          continue;
        }

        const events = eventsByCell.get(key);
        if (events && events.length > 0) {
          const sorted = [...events].sort((a, b) => {
            const pDiff = CELL_PRIORITY[b.cellType] - CELL_PRIORITY[a.cellType];
            if (pDiff !== 0) return pDiff;
            return a.targetCounterHours - b.targetCounterHours;
          });

          const primary = sorted[0];
          const others = sorted.slice(1);
          const occLabel = formatOccurrenceLabel(primary.occurrenceNumber);
          const extraNote =
            others.length > 0
              ? `+ ${others.length} autre${others.length > 1 ? 's' : ''} palier${others.length > 1 ? 's' : ''} : ${others
                  .map(
                    (o) =>
                      `${formatOccurrenceLabel(o.occurrenceNumber)} ${o.gammeLabel} (${formatHours(o.targetCounterHours)})`
                  )
                  .join(', ')}`
              : undefined;
          const tooltipText = formatTooltipText(
            primary.occurrenceNumber,
            primary.gammeLabel,
            primary.targetCounterHours,
            extraNote
          );

          cells[key] = {
            year: y,
            month: m,
            label: primary.gammeLabel,
            subLabel: `Compteur cible : ${formatHours(primary.targetCounterHours)}`,
            cellType: primary.cellType,
            isManualOverride: false,
            isOverride: false,
            note: tooltipText,
            gammeLabel: primary.gammeLabel,
            occurrenceNumber: primary.occurrenceNumber,
            occurrenceLabel: occLabel,
            targetCounterHours: primary.targetCounterHours,
            tooltipText,
          };
          continue;
        }

        cells[key] = {
          year: y,
          month: m,
          label: '—',
          subLabel: undefined,
          cellType: 'CLEAR',
          isManualOverride: false,
          isOverride: false,
          note: '',
          gammeLabel: '',
          tooltipText: '',
        };
      }
    }

    const sectionTitle =
      eq.category === 'GTG'
        ? 'GROUPE CENTRALE GTG (HYUNDAI H32/40)'
        : eq.category === 'SDMO'
        ? 'GROUPE CENTRALE SDMO (MITSUBISHI)'
        : eq.category === 'TURBO'
        ? 'TURBOCOMPRESSEURS CENTRALE GTG'
        : 'AUXILIAIRES & COMPRESSEURS';

    return {
      rowKey: eq.id,
      sectionTitle,
      displayName: `${eq.code} — ${eq.name}`,
      currentHoursText: formatHours(eq.currentHours),
      referenceHoursText: formatHours(eq.lastMajorHours),
      obsText: eq.observationText,
      cells,
    };
  });
}

function getAvailabilityFamilyKey(eq: Equipment): AvailabilityFamilyKey {
  switch (eq.category) {
    case 'GTG':
      return 'GTG';
    case 'SDMO':
      return 'SDMO';
    case 'TURBO':
      return 'TURBO';
    case 'AUXILIARY':
      return 'HFO_LO_FCM_CENT';
    case 'COMPRESSOR':
      return 'COMPRESSOR';
    default:
      return 'OTHER';
  }
}

const AVAILABILITY_FAMILY_DEFS: Array<{
  categoryKey: AvailabilityFamilyKey;
  label: string;
  unitLabel: string;
}> = [
  { categoryKey: 'GTG', label: 'Groupes GTG', unitLabel: 'GTG' },
  { categoryKey: 'SDMO', label: 'Groupes SDMO', unitLabel: 'SDMO' },
  { categoryKey: 'TURBO', label: 'Turbos GTG', unitLabel: 'Turbos GTG' },
  {
    categoryKey: 'HFO_LO_FCM_CENT',
    label: 'HFO / LO / FCM / Centrifugeuses',
    unitLabel: 'Auxiliaires',
  },
  { categoryKey: 'COMPRESSOR', label: 'Compresseurs', unitLabel: 'Compresseurs' },
  { categoryKey: 'OTHER', label: 'Autres', unitLabel: 'Autres' },
];

export function computeFamilyAvailability(equipments: Equipment[]): FamilyAvailability[] {
  const buckets = new Map<AvailabilityFamilyKey, Equipment[]>();
  for (const def of AVAILABILITY_FAMILY_DEFS) {
    buckets.set(def.categoryKey, []);
  }
  for (const eq of equipments) {
    const fam = getAvailabilityFamilyKey(eq);
    buckets.get(fam)?.push(eq);
  }

  return AVAILABILITY_FAMILY_DEFS.map((def) => {
    const items = buckets.get(def.categoryKey) ?? [];
    const runningCount = items.filter((e) => e.status === 'M').length;
    const stoppedCount = items.filter((e) => e.status === 'A').length;
    const standbyCount = items.filter((e) => e.status === 'S').length;
    const totalCount = items.length;
    return {
      categoryKey: def.categoryKey,
      label: def.label,
      runningCount,
      stoppedCount,
      standbyCount,
      totalCount,
      summaryText: `${runningCount} / ${totalCount} ${def.unitLabel} en marche`,
    };
  });
}

export function recordCompletedMaintenance(
  equipment: Equipment,
  input: RecordCompletedMaintenanceInput
): Equipment {
  const counter = equipment.hasHourCounter
    ? input.counterHours ?? equipment.currentHours
    : equipment.lastMajorHours;

  const trimmedNote = input.note?.trim();
  const nextObservation =
    trimmedNote && trimmedNote.length > 0
      ? trimmedNote
      : `${input.gammeLabel} effectuée (${input.maintenanceDate})`;

  const closesCycle = (() => {
    if (input.tierType !== 'MAJOR') return false;
    const allTiers = getEffectiveMaintenanceTiers(equipment);
    const lastInterval = allTiers[allTiers.length - 1]?.intervalHours ?? 0;
    const key = normalizeGammeKey(input.gammeLabel);
    const matched = allTiers.find(
      (t) => t.tierType === 'MAJOR' && normalizeGammeKey(t.gammeLabel) === key
    );
    // Palier « Majeur » intermédiaire (ex. révision 12k d'un cycle Overhaul 24k) : le cycle continue
    return !(matched && matched.intervalHours < lastInterval);
  })();

  if (input.tierType === 'MAJOR' && !closesCycle) {
    return {
      ...equipment,
      lastMaintenanceGamme: input.gammeLabel,
      lastMaintenanceCounterHours: equipment.hasHourCounter ? counter : undefined,
      lastMaintenanceDate: input.maintenanceDate,
      revisionEndMonth: '',
      observationText: nextObservation,
    };
  }

  if (input.tierType === 'MAJOR') {
    const tiers = getEffectiveMaintenanceTiers(equipment);
    const majorCycle = tiers[tiers.length - 1]?.intervalHours ?? 8000;
    const priorCompletedCycles =
      equipment.lastMajorHours <= 0 && counter >= majorCycle && majorCycle > 0
        ? Math.floor(Math.max(0, counter - 1) / majorCycle)
        : 0;
    const cycleBase =
      equipment.lastMajorHours > 0
        ? equipment.lastMajorHours
        : priorCompletedCycles * majorCycle;

    const nextBaseCounts: Record<string, number> = {};
    if (equipment.baseCountBeforeLastMajor) {
      for (const [k, v] of Object.entries(equipment.baseCountBeforeLastMajor)) {
        if (
          Object.prototype.hasOwnProperty.call(equipment.baseCountBeforeLastMajor, k) &&
          typeof v === 'number' &&
          Number.isFinite(v) &&
          v >= 0
        ) {
          setSafeCount(nextBaseCounts, k, v);
        }
      }
    }

    const grouped = new Map<string, MaintenanceTierConfig[]>();
    for (const t of tiers) {
      const k = normalizeGammeKey(t.gammeLabel);
      const list = grouped.get(k) ?? [];
      list.push(t);
      grouped.set(k, list);
    }

    const inputGammeKey = normalizeGammeKey(input.gammeLabel);

    for (const [key, list] of grouped.entries()) {
      const prev = getSafeBaseCount(nextBaseCounts, key);
      const fromPriorCycles = priorCompletedCycles * list.length;
      if (key === inputGammeKey) {
        const completedInCurrent = list.filter(
          (t) =>
            t.tierType === 'MAJOR' ||
            cycleBase + t.intervalHours <= counter + EARLY_COMPLETION_TOLERANCE_HOURS
        ).length;
        setSafeCount(nextBaseCounts, key, prev + fromPriorCycles + Math.max(1, completedInCurrent));
      } else {
        const completedInCurrent = list.filter(
          (t) => cycleBase + t.intervalHours <= counter + EARLY_COMPLETION_TOLERANCE_HOURS
        ).length;
        setSafeCount(nextBaseCounts, key, prev + fromPriorCycles + completedInCurrent);
      }
    }

    if (!grouped.has(inputGammeKey)) {
      const prev = getSafeBaseCount(nextBaseCounts, inputGammeKey);
      setSafeCount(nextBaseCounts, inputGammeKey, prev + 1);
    }

    return {
      ...equipment,
      lastMaintenanceGamme: input.gammeLabel,
      lastMaintenanceCounterHours: equipment.hasHourCounter ? counter : undefined,
      lastMaintenanceDate: input.maintenanceDate,
      lastMajorHours: equipment.hasHourCounter ? counter : equipment.lastMajorHours,
      baseCountBeforeLastMajor: nextBaseCounts,
      revisionEndMonth: '',
      observationText: nextObservation,
    };
  }

  return {
    ...equipment,
    lastMaintenanceGamme: input.gammeLabel,
    lastMaintenanceCounterHours: equipment.hasHourCounter ? counter : undefined,
    lastMaintenanceDate: input.maintenanceDate,
    observationText: nextObservation,
  };
}
