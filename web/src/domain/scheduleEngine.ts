import {
  Equipment,
  GanttCellType,
  MaintenanceOverride,
} from '../types/nocibe';

export type MilestoneUrgency =
  | 'OVERDUE'
  | 'IMMINENT'
  | 'APPROACHING'
  | 'REVISION'
  | 'OUT_OF_SERVICE'
  | 'NORMAL';

export const URGENCY_LABELS: Record<MilestoneUrgency, string> = {
  OVERDUE: 'Dépassé / Urgent',
  IMMINENT: 'Imminent (< 500 h)',
  APPROACHING: 'Proche (< 1 000 h)',
  REVISION: 'Révision en cours',
  OUT_OF_SERVICE: 'Hors service',
  NORMAL: 'Nominal',
};

export interface EquipmentMilestone {
  equipment: Equipment;
  nextTargetHours: number;
  intervalHours: number;
  remainingHours: number;
  progressFraction: number;
  milestoneLabel: string;
  urgency: MilestoneUrgency;
  estimatedMonthLabel: string;
}

export interface GanttCell {
  year: number;
  month: number;
  label: string;
  subLabel?: string;
  cellType: GanttCellType;
  isManualOverride: boolean;
  overrideId?: string;
  note: string;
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

export function monthNameShort(month: number): string {
  return FRENCH_MONTHS_SHORT[Math.max(0, Math.min(11, month - 1))] ?? 'Janv';
}

export function formatHours(value: number, includeUnit = true): string {
  const formatted = value.toLocaleString('fr-FR', {
    maximumFractionDigits: 2,
  });
  return includeUnit ? `${formatted} h` : formatted;
}

export function parseReadingYearMonth(readingDate: string): [number, number] {
  const parts = readingDate.trim().split(/[\/\-.]/);
  if (parts.length === 3) {
    const month = Math.max(1, Math.min(12, parseInt(parts[1], 10) || 11));
    const year = Math.max(2024, Math.min(2045, parseInt(parts[2], 10) || 2026));
    return [year, month];
  }
  return [2026, 11];
}

export function computeMilestones(
  equipments: Equipment[],
  readingDate: string
): EquipmentMilestone[] {
  const [baseYear, baseMonth] = parseReadingYearMonth(readingDate);
  const baseIndex = baseYear * 12 + (baseMonth - 1);

  return equipments
    .filter((eq) => eq.hasHourCounter)
    .map((eq) => {
      const minor = Math.max(100, eq.minorIntervalHours || 2000);
      const inter = Math.max(minor, eq.intermediateIntervalHours || 4000);
      const major = Math.max(inter, eq.majorIntervalHours || 8000);
      const nextStep = Math.ceil((eq.currentHours + 1) / minor) * minor;
      const remaining = nextStep - eq.currentHours;
      const progress = Math.max(0, Math.min(1, 1 - remaining / minor));

      const isMajor = nextStep % major === 0;
      const isInter = !isMajor && nextStep % inter === 0;
      const tier = isMajor ? major : isInter ? inter : minor;
      const milestoneLabel = `${formatHours(nextStep)} — Maint. ${formatHours(tier)}`;

      let urgency: MilestoneUrgency = 'NORMAL';
      if (eq.revisionEndMonth) {
        urgency = 'REVISION';
      } else if (eq.status === 'A') {
        urgency = 'OUT_OF_SERVICE';
      } else if (remaining <= 0) {
        urgency = 'OVERDUE';
      } else if (remaining < 500) {
        urgency = 'IMMINENT';
      } else if (remaining < 1000) {
        urgency = 'APPROACHING';
      }

      let estimatedMonthLabel = '—';
      if (eq.monthlyAvgHours > 0 && remaining > 0) {
        const monthsAhead = Math.ceil(remaining / eq.monthlyAvgHours);
        const targetIdx = baseIndex + monthsAhead;
        const y = Math.floor(targetIdx / 12);
        const m = (targetIdx % 12) + 1;
        estimatedMonthLabel = `${monthNameShort(m)} ${y}`;
      } else if (remaining <= 0) {
        estimatedMonthLabel = 'Immédiat';
      }

      return {
        equipment: eq,
        nextTargetHours: nextStep,
        intervalHours: interval,
        remainingHours: remaining,
        progressFraction: progress,
        milestoneLabel,
        urgency,
        estimatedMonthLabel,
      };
    });
}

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

  const baseRows: GanttRow[] = planned.map((eq) => {
    const cells: Record<string, GanttCell> = {};
    const minor = Math.max(100, eq.minorIntervalHours || 2000);
    const inter = Math.max(minor, eq.intermediateIntervalHours || 4000);
    const major = Math.max(inter, eq.majorIntervalHours || 8000);

    for (let y = startYear; y <= endYear; y++) {
      for (let m = 1; m <= 12; m++) {
        const key = `${y}_${m}`;
        const ov = overrideMap.get(`${eq.id}_${y}_${m}`);
        if (ov) {
          cells[key] = {
            year: y,
            month: m,
            label: ov.label,
            cellType: ov.cellType,
            isManualOverride: true,
            overrideId: ov.id,
            note: ov.note,
          };
          continue;
        }

        const idx = y * 12 + (m - 1);
        const deltaMonths = idx - baseIndex;
        let label = '—';
        let subLabel: string | undefined;
        let cellType: GanttCellType = 'MINOR';
        let note = '';

        if (deltaMonths >= 0 && eq.monthlyAvgHours > 0) {
          const projectedStart = eq.currentHours + deltaMonths * eq.monthlyAvgHours;
          const projectedEnd = projectedStart + eq.monthlyAvgHours;
          const nextTarget = Math.ceil((projectedStart + 1) / minor) * minor;
          if (nextTarget <= projectedEnd) {
            const isMajor = nextTarget % major === 0;
            const isInter = !isMajor && nextTarget % inter === 0;
            const tier = isMajor ? major : isInter ? inter : minor;
            label = `${Math.round(tier / 1000)} 000h`;
            subLabel = formatHours(nextTarget);
            note = `Maintenance ${formatHours(tier)} au compteur ${formatHours(nextTarget)}`;
            cellType = isMajor ? 'MAJOR' : isInter ? 'INTERMEDIATE' : 'MINOR';
          }
        }

        cells[key] = {
          year: y,
          month: m,
          label,
          subLabel,
          cellType,
          isManualOverride: false,
          note,
        };
      }
    }

    const sectionTitle =
      eq.category === 'GTG'
        ? 'GROUPE CENTRALE GTG (HYUNDAI H32/40)'
        : eq.category === 'SDMO'
        ? 'GROUPE CENTRALE SDMO (MITSUBISHI)'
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

  // Ajouter les lignes Turbocompresseurs pour chaque GTG
  const turboRows: GanttRow[] = planned
    .filter((eq) => eq.category === 'GTG')
    .map((eq) => {
      const rowKey = `turbo_${eq.id}`;
      const cells: Record<string, GanttCell> = {};
      const inter = 4000;
      const major = 8000;

      for (let y = startYear; y <= endYear; y++) {
        for (let m = 1; m <= 12; m++) {
          const key = `${y}_${m}`;
          const ov = overrideMap.get(`${rowKey}_${y}_${m}`);
          if (ov) {
            cells[key] = {
              year: y,
              month: m,
              label: ov.label,
              cellType: ov.cellType,
              isManualOverride: true,
              overrideId: ov.id,
              note: ov.note,
            };
            continue;
          }

          const idx = y * 12 + (m - 1);
          const deltaMonths = idx - baseIndex;
          let label = '—';
          let subLabel: string | undefined;
          let cellType: GanttCellType = 'MINOR';
          let note = '';

          if (deltaMonths >= 0 && eq.monthlyAvgHours > 0) {
            const projectedStart = eq.currentHours + deltaMonths * eq.monthlyAvgHours;
            const projectedEnd = projectedStart + eq.monthlyAvgHours;
            const nextTarget = Math.ceil((projectedStart + 1) / inter) * inter;
            if (nextTarget <= projectedEnd) {
              const isMajor = nextTarget % major === 0;
              const tier = isMajor ? major : inter;
              label = `${Math.round(tier / 1000)} 000h`;
              subLabel = formatHours(nextTarget);
              note = `Turbo ${formatHours(tier)} au compteur ${formatHours(nextTarget)}`;
              cellType = isMajor ? 'MAJOR' : 'INTERMEDIATE';
            }
          }

          cells[key] = {
            year: y,
            month: m,
            label,
            subLabel,
            cellType,
            isManualOverride: false,
            note,
          };
        }
      }

      return {
        rowKey,
        sectionTitle: 'TURBOCOMPRESSEURS CENTRALE GTG',
        displayName: `Turbo ${eq.code} — ${eq.name}`,
        currentHoursText: formatHours(eq.currentHours),
        referenceHoursText: formatHours(eq.lastMajorHours),
        obsText: eq.observationText,
        cells,
      };
    });

  return [...baseRows, ...turboRows];
}
