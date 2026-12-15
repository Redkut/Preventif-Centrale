import {
  Equipment,
  GanttCellType,
  MaintenanceOverride,
  MaintenanceTierConfig,
} from '../../types/nocibe';
import {
  formatHours,
  formatOccurrenceLabel,
  formatTooltipText,
  GanttCell,
  GanttRow,
  getEffectiveMaintenanceTiers,
  normalizeGammeKey,
  parseReadingYearMonth,
  computeEquipmentMilestone,
  EARLY_COMPLETION_TOLERANCE_HOURS,
  getSafeBaseCount,
  isTierCompletedInCurrentCycle,
  ProjectedEvent,
  RecordCompletedMaintenanceInput,
  resolveCycleAnchor,
  setSafeCount,
} from './milestones';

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

export function recordCompletedMaintenance(
  equipment: Equipment,
  input: RecordCompletedMaintenanceInput
): Equipment {
  const counter = equipment.hasHourCounter
    ? input.counterHours ?? equipment.currentHours
    : equipment.lastMajorHours;
  const nextCurrentHours =
    equipment.hasHourCounter && counter > equipment.currentHours
      ? counter
      : equipment.currentHours;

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
      currentHours: nextCurrentHours,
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
      currentHours: nextCurrentHours,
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
    currentHours: nextCurrentHours,
    lastMaintenanceGamme: input.gammeLabel,
    lastMaintenanceCounterHours: equipment.hasHourCounter ? counter : undefined,
    lastMaintenanceDate: input.maintenanceDate,
    observationText: nextObservation,
  };
}

