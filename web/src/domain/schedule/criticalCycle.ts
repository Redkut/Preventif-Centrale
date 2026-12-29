import { Equipment, MaintenanceTierType } from '../../types/nocibe';
import {
  computeEquipmentMilestone,
  EquipmentMilestone,
  getEffectiveMaintenanceTiers,
  isHfoSeparator,
  isTierCompletedInCurrentCycle,
  ProgressLevel,
  resolveCycleAnchor,
} from './milestones';

export type CycleLabel = 'Mineur' | 'Intermédiaire' | 'Majeur' | 'Overhaul';

/** Table de préavis en jours par défaut, par cycle de maintenance. */
export const PREAVIS_JOURS_DEFAUT: Record<CycleLabel, number> = {
  Mineur: 3,
  Intermédiaire: 7,
  Majeur: 14,
  Overhaul: 45,
};

export const CYCLE_LABELS_ORDER: readonly CycleLabel[] = [
  'Mineur',
  'Intermédiaire',
  'Majeur',
  'Overhaul',
];

/** Overrides de préavis optionnels, par type d'équipement puis par cycle. */
export type PreavisConfig = Partial<Record<string, Partial<Record<CycleLabel, number>>>>;

/** Overrides globaux par cycle (utilisés par le panneau de paramétrage rapide du dashboard). */
export type GlobalPreavisJours = Record<CycleLabel, number>;

export const DAYS_PER_MONTH = 30.4375;

export const PREAVIS_STORAGE_KEY = 'nocibe_preavis_jours_v1';

/** Déduit le type métier normalisé (GTG, SDMO, HFO, LO, CENT, COMP, TURBO, OTHER) pour le préavis. */
export function resolveEquipmentTypeKey(
  eq: Pick<Equipment, 'id' | 'code' | 'name' | 'category'>
): string {
  if (eq.category === 'GTG') return 'GTG';
  if (eq.category === 'SDMO') return 'SDMO';
  if (eq.category === 'TURBO') return 'TURBO';
  if (eq.category === 'COMPRESSOR') return 'COMP';
  if (isHfoSeparator(eq)) return 'HFO';
  const codeUpper = eq.code.trim().toUpperCase();
  if (/^LO\b/.test(codeUpper)) return 'LO';
  if (/^CENT\b/.test(codeUpper)) return 'CENT';
  if (/^FCM\b/.test(codeUpper)) return 'FCM';
  return eq.category;
}

/** Retourne le préavis en jours pour un type d'équipement et un cycle donnés. */
export function getPreavisJours(
  equipType: string | undefined,
  cycleLabel: CycleLabel,
  overrides?: PreavisConfig,
  defaults: GlobalPreavisJours = PREAVIS_JOURS_DEFAUT
): number {
  if (equipType && overrides) {
    const byType = overrides[equipType] ?? overrides[equipType.toUpperCase()];
    const custom = byType?.[cycleLabel];
    if (typeof custom === 'number' && Number.isFinite(custom) && custom >= 0) {
      return custom;
    }
  }
  const base = defaults[cycleLabel];
  return typeof base === 'number' && Number.isFinite(base) && base >= 0
    ? base
    : PREAVIS_JOURS_DEFAUT[cycleLabel];
}

/** Calcule la consommation moyenne journalière (heures/jour) d'un équipement. */
export function computeDailyConsumption(eq: Pick<Equipment, 'monthlyAvgHours' | 'fixedCounter' | 'status'>): number {
  if (eq.fixedCounter || eq.status === 'A') return 0;
  if (!Number.isFinite(eq.monthlyAvgHours) || eq.monthlyAvgHours <= 0) return 0;
  return eq.monthlyAvgHours / DAYS_PER_MONTH;
}

export interface MaintenanceCycleInput {
  label: CycleLabel;
  gammeLabel: string;
  intervalle: number;
  derniere: number;
  targetCounterHours: number;
  estimatedDate: string;
  tierType?: MaintenanceTierType;
  occurrenceLabel?: string;
}

export interface EvaluatedCycle extends MaintenanceCycleInput {
  ecoule: number;
  restant: number;
  pct: number;
  jours: number | null;
  preavisJours: number;
  marge: number | null;
  /** Position (%) du repère de début de préavis sur la barre (0–100), null si consoParJour = 0. */
  preavisStartPct: number | null;
  isOverdue: boolean;
  isInPreavis: boolean;
  level: ProgressLevel;
}

export interface CriticalCycleResult {
  critical: EvaluatedCycle;
  allCycles: EvaluatedCycle[];
  consoParJour: number;
  equipType: string;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function computeEstimatedDateFromDays(readingDate: string, days: number | null): string {
  if (days === null || !Number.isFinite(days)) return '—';
  if (days <= 0) return 'Immédiat';
  const trimmed = readingDate.trim();
  let year = 2026;
  let month = 11;
  let day = 26;
  const isoMatch = /^(\d{4})[\/\-.](\d{1,2})[\/\-.](\d{1,2})$/.exec(trimmed);
  if (isoMatch) {
    year = Math.max(2024, Math.min(2045, parseInt(isoMatch[1], 10) || 2026));
    month = Math.max(1, Math.min(12, parseInt(isoMatch[2], 10) || 11));
    day = Math.max(1, Math.min(31, parseInt(isoMatch[3], 10) || 26));
  } else {
    const parts = trimmed.split(/[\/\-.]/);
    if (parts.length === 3) {
      day = Math.max(1, Math.min(31, parseInt(parts[0], 10) || 26));
      month = Math.max(1, Math.min(12, parseInt(parts[1], 10) || 11));
      year = Math.max(2024, Math.min(2045, parseInt(parts[2], 10) || 2026));
    }
  }
  const dt = new Date(Date.UTC(year, month - 1, day + Math.max(0, Math.round(days))));
  const d = String(dt.getUTCDate()).padStart(2, '0');
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const y = dt.getUTCFullYear();
  return `${d}/${m}/${y}`;
}

export function getCycleLevel(
  pct: number,
  marge: number | null,
  preavisJours: number
): ProgressLevel {
  if (pct >= 100) return 'OVERDUE';
  if (marge !== null && marge <= 0) return 'ALERT';
  if (marge !== null && marge <= Math.max(preavisJours, 7)) return 'APPROACHING';
  if (marge === null && pct >= 85) return 'APPROACHING';
  return 'OK';
}

export function evaluateCycle(
  cycle: MaintenanceCycleInput,
  compteur: number,
  consoParJour: number,
  equipType?: string,
  preavisOverrides?: PreavisConfig,
  preavisDefaults: GlobalPreavisJours = PREAVIS_JOURS_DEFAUT
): EvaluatedCycle {
  const safeInterval = Math.max(1, cycle.intervalle);
  const ecoule = round2(compteur - cycle.derniere);
  const restant = round2(safeInterval - ecoule);
  const pct = (ecoule / safeInterval) * 100;
  const jours = consoParJour > 0 ? restant / consoParJour : null;
  const preavisJours = getPreavisJours(equipType, cycle.label, preavisOverrides, preavisDefaults);
  const marge = jours !== null ? jours - preavisJours : null;
  const preavisHours = consoParJour > 0 ? preavisJours * consoParJour : null;
  const preavisStartPct =
    preavisHours !== null
      ? Math.max(0, Math.min(100, ((safeInterval - preavisHours) / safeInterval) * 100))
      : null;
  const isOverdue = pct >= 100;
  const isInPreavis = !isOverdue && marge !== null && marge <= 0;

  return {
    ...cycle,
    ecoule,
    restant,
    pct,
    jours,
    preavisJours,
    marge,
    preavisStartPct,
    isOverdue,
    isInPreavis,
    level: getCycleLevel(pct, marge, preavisJours),
  };
}

/**
 * Compare deux cycles selon la règle stricte de marge de préavis (jamais par max %) :
 * 1. Priorité 1 : pct >= 100 (dépassement)
 * 2. Priorité 2 : marge la plus faible (négative = préavis dépassé)
 * 3. Priorité 3 : pct le plus élevé (départage)
 */
export function compareCyclesByPreavis(a: EvaluatedCycle, b: EvaluatedCycle): number {
  // Priorité 1 : dépassement
  if (a.isOverdue !== b.isOverdue) {
    return a.isOverdue ? -1 : 1;
  }

  // Si les deux sont en dépassement, le % le plus élevé prime (puis la marge la plus faible)
  if (a.isOverdue && b.isOverdue) {
    if (Math.abs(a.pct - b.pct) > 1e-6) {
      return b.pct - a.pct;
    }
    if (a.marge !== null && b.marge !== null && Math.abs(a.marge - b.marge) > 1e-6) {
      return a.marge - b.marge;
    }
    return a.restant - b.restant;
  }

  // Priorité 2 : marge la plus faible (négative = préavis dépassé)
  if (a.marge !== null && b.marge !== null) {
    if (Math.abs(a.marge - b.marge) > 1e-6) {
      return a.marge - b.marge;
    }
  } else if (a.marge !== null || b.marge !== null) {
    return a.marge !== null ? -1 : 1;
  }

  // Priorité 3 : pct le plus élevé (départage)
  if (Math.abs(a.pct - b.pct) > 1e-6) {
    return b.pct - a.pct;
  }

  return a.restant - b.restant;
}

/** Sélectionne le cycle critique parmi une liste de cycles pour un équipement donné. */
export function selectCriticalCycle(
  cycles: MaintenanceCycleInput[],
  compteur: number,
  consoParJour: number,
  equipType?: string,
  preavisOverrides?: PreavisConfig,
  preavisDefaults: GlobalPreavisJours = PREAVIS_JOURS_DEFAUT
): { critical: EvaluatedCycle; allCycles: EvaluatedCycle[] } | null {
  if (cycles.length === 0) return null;
  const evaluated = cycles.map((c) =>
    evaluateCycle(c, compteur, consoParJour, equipType, preavisOverrides, preavisDefaults)
  );
  const sorted = [...evaluated].sort(compareCyclesByPreavis);
  return {
    critical: sorted[0],
    allCycles: evaluated,
  };
}

/**
 * Construit les cycles Mineur / Majeur / Overhaul actifs d'un équipement NOCIBE
 * à partir de ses paliers effectifs et de son ancre de cycle courante.
 */
export function buildEquipmentCycles(
  eq: Equipment,
  readingDate: string,
  milestone?: EquipmentMilestone
): MaintenanceCycleInput[] {
  if (!eq.hasHourCounter) return [];

  const tiers = getEffectiveMaintenanceTiers(eq);
  if (tiers.length === 0) return [];

  const { majorCycle, cycleBaseHours } = resolveCycleAnchor(eq);
  const majorTier = tiers[tiers.length - 1];
  if (!majorTier || majorCycle <= 0) return [];

  const consoParJour = computeDailyConsumption(eq);
  const active = milestone ?? computeEquipmentMilestone(eq, readingDate);
  const overhaulTarget = round2(cycleBaseHours + majorCycle);

  const cycles: MaintenanceCycleInput[] = [];
  const seenTargets = new Set<number>();

  const pushCycle = (input: MaintenanceCycleInput) => {
    const key = Math.round(input.targetCounterHours * 100);
    if (seenTargets.has(key)) return;
    seenTargets.add(key);
    cycles.push(input);
  };

  // Ancrage local d'un palier Intermédiaire (ex. 18 000 h GTG mesuré depuis 12 000 h => intervalle 6 000 h ;
  // 12 000 h SDMO mesuré depuis 8 000 h => intervalle 4 000 h).
  const getIntermediateAnchor = (intervalHours: number): number => {
    const priorMidMajor = [...tiers.slice(0, -1)]
      .reverse()
      .find((t) => t.tierType === 'MAJOR' && t.intervalHours < intervalHours);
    return priorMidMajor ? round2(cycleBaseHours + priorMidMajor.intervalHours) : cycleBaseHours;
  };

  // 1) Cycle actif (Mineur, Intermédiaire ou Majeur) s'il est distinct de l'Overhaul
  if (Math.abs(active.targetCounterHours - overhaulTarget) > 0.5) {
    const activeIdx = tiers.findIndex((t) => t.intervalHours === active.tierIntervalHours);
    const cycleLabel: CycleLabel =
      active.tierType === 'MAJOR'
        ? 'Majeur'
        : active.tierType === 'INTERMEDIATE'
          ? 'Intermédiaire'
          : 'Mineur';

    const derniere =
      active.tierType === 'MAJOR'
        ? cycleBaseHours
        : active.tierType === 'INTERMEDIATE'
          ? getIntermediateAnchor(active.tierIntervalHours)
          : round2(cycleBaseHours + (activeIdx > 0 ? tiers[activeIdx - 1].intervalHours : 0));
    const intervalle = Math.max(1, round2(active.targetCounterHours - derniere));
    const estDays =
      consoParJour > 0 ? round2((active.targetCounterHours - eq.currentHours) / consoParJour) : null;

    pushCycle({
      label: cycleLabel,
      gammeLabel: active.gammeLabel,
      intervalle,
      derniere,
      targetCounterHours: active.targetCounterHours,
      estimatedDate:
        active.estimatedDate !== '—'
          ? active.estimatedDate
          : computeEstimatedDateFromDays(readingDate, estDays),
      tierType: active.tierType,
      occurrenceLabel: active.occurrenceLabel,
    });
  }

  // 2) Si le cycle actif est Mineur, inclure le prochain palier Intermédiaire du même sous-cycle avant le Majeur/Overhaul
  const nextIntermediateTier =
    active.tierType === 'MINOR'
      ? tiers
          .slice(0, -1)
          .find(
            (t) =>
              t.tierType === 'INTERMEDIATE' &&
              round2(cycleBaseHours + t.intervalHours) > active.targetCounterHours + 0.5 &&
              !isTierCompletedInCurrentCycle(eq, t, cycleBaseHours)
          )
      : undefined;
  if (nextIntermediateTier) {
    const target = round2(cycleBaseHours + nextIntermediateTier.intervalHours);
    const derniere = getIntermediateAnchor(nextIntermediateTier.intervalHours);
    const intervalle = Math.max(1, round2(target - derniere));
    const estDays = consoParJour > 0 ? (target - eq.currentHours) / consoParJour : null;
    pushCycle({
      label: 'Intermédiaire',
      gammeLabel: nextIntermediateTier.gammeLabel,
      intervalle,
      derniere,
      targetCounterHours: target,
      estimatedDate: computeEstimatedDateFromDays(readingDate, estDays),
      tierType: nextIntermediateTier.tierType,
    });
  }

  // 3) Prochain palier Majeur intermédiaire non acquitté avant l'Overhaul (ex. 12 000 h GTG, 8 000 h SDMO)
  const midMajorTier = tiers
    .slice(0, -1)
    .find(
      (t) =>
        t.tierType === 'MAJOR' &&
        round2(cycleBaseHours + t.intervalHours) > active.targetCounterHours + 0.5 &&
        !isTierCompletedInCurrentCycle(eq, t, cycleBaseHours)
    );
  if (midMajorTier) {
    const target = round2(cycleBaseHours + midMajorTier.intervalHours);
    const estDays = consoParJour > 0 ? (target - eq.currentHours) / consoParJour : null;
    pushCycle({
      label: 'Majeur',
      gammeLabel: midMajorTier.gammeLabel,
      intervalle: midMajorTier.intervalHours,
      derniere: cycleBaseHours,
      targetCounterHours: target,
      estimatedDate: computeEstimatedDateFromDays(readingDate, estDays),
      tierType: midMajorTier.tierType,
    });
  }

  // 4) Cycle Overhaul (fin de cycle majeur)
  const overhaulDays = consoParJour > 0 ? (overhaulTarget - eq.currentHours) / consoParJour : null;
  pushCycle({
    label: 'Overhaul',
    gammeLabel: majorTier.gammeLabel,
    intervalle: majorCycle,
    derniere: cycleBaseHours,
    targetCounterHours: overhaulTarget,
    estimatedDate: computeEstimatedDateFromDays(readingDate, overhaulDays),
    tierType: 'MAJOR',
  });

  return cycles;
}

/** Point d'entrée principal : calcule tous les cycles et sélectionne le cycle critique d'un équipement. */
export function computeCriticalEquipmentCycle(
  eq: Equipment,
  readingDate: string,
  options?: {
    milestone?: EquipmentMilestone;
    preavisOverrides?: PreavisConfig;
    preavisDefaults?: GlobalPreavisJours;
  }
): CriticalCycleResult | null {
  if (!eq.hasHourCounter) return null;
  const cycles = buildEquipmentCycles(eq, readingDate, options?.milestone);
  if (cycles.length === 0) return null;
  const consoParJour = computeDailyConsumption(eq);
  const equipType = resolveEquipmentTypeKey(eq);
  const selected = selectCriticalCycle(
    cycles,
    eq.currentHours,
    consoParJour,
    equipType,
    options?.preavisOverrides,
    options?.preavisDefaults
  );
  if (!selected) return null;

  return {
    critical: selected.critical,
    allCycles: selected.allCycles,
    consoParJour,
    equipType,
  };
}

/** Formate un nombre de jours de façon lisible (ex. "12 j", "< 1 j", "Immédiat"). */
export function formatDaysLabel(jours: number | null): string {
  if (jours === null || !Number.isFinite(jours)) return '—';
  if (jours <= 0) return 'Immédiat';
  if (jours < 1) return '< 1 j';
  return `${Math.round(jours).toLocaleString('fr-FR')} j`;
}

/** Formate une marge de préavis en jours (ex. "+14 j", "-6 j", "0 j"). */
export function formatMarginLabel(marge: number | null): string {
  if (marge === null || !Number.isFinite(marge)) return '—';
  const rounded = Math.round(marge);
  if (rounded > 0) return `+${rounded.toLocaleString('fr-FR')} j`;
  if (rounded === 0) return '0 j';
  return `${rounded.toLocaleString('fr-FR')} j`;
}

/** Libellé d'état explicite pour le cycle critique (accessibilité : jamais la couleur seule). */
export function getCriticalCycleStatusText(cycle: EvaluatedCycle): string {
  if (cycle.isOverdue) {
    return 'Dépassé';
  }
  if (cycle.isInPreavis) {
    return 'Préavis dépassé';
  }
  if (cycle.level === 'APPROACHING') {
    return 'Préavis proche';
  }
  return 'Nominal';
}

export function loadStoredPreavisDefaults(): GlobalPreavisJours {
  try {
    const raw = localStorage.getItem(PREAVIS_STORAGE_KEY);
    if (!raw) return { ...PREAVIS_JOURS_DEFAUT };
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return { ...PREAVIS_JOURS_DEFAUT };
    const obj = parsed as Record<string, unknown>;
    const sanitize = (key: CycleLabel): number => {
      const val = Number(obj[key]);
      return Number.isFinite(val) && val >= 0 && val <= 365
        ? Math.round(val)
        : PREAVIS_JOURS_DEFAUT[key];
    };
    return {
      Mineur: sanitize('Mineur'),
      Intermédiaire: sanitize('Intermédiaire'),
      Majeur: sanitize('Majeur'),
      Overhaul: sanitize('Overhaul'),
    };
  } catch {
    return { ...PREAVIS_JOURS_DEFAUT };
  }
}

export function saveStoredPreavisDefaults(values: GlobalPreavisJours): void {
  try {
    localStorage.setItem(PREAVIS_STORAGE_KEY, JSON.stringify(values));
  } catch {
    // Ignore storage errors
  }
}
