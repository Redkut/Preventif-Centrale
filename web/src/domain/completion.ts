import {
  Equipment,
  MaintenanceOverride,
  MaintenanceSnapshot,
  NocibeStoreData,
} from '../types/nocibe';
import { monthNameShort, recordCompletedMaintenance } from './scheduleEngine';

function snapshot(eq: Equipment): MaintenanceSnapshot {
  return {
    currentHours: eq.currentHours,
    lastMajorHours: eq.lastMajorHours,
    lastMaintenanceGamme: eq.lastMaintenanceGamme,
    lastMaintenanceCounterHours: eq.lastMaintenanceCounterHours,
    lastMaintenanceDate: eq.lastMaintenanceDate,
    baseCountBeforeLastMajor: { ...eq.baseCountBeforeLastMajor },
    revisionEndMonth: eq.revisionEndMonth,
    observationText: eq.observationText,
  };
}

/** Empreinte des champs de maintenance (hors observation, librement modifiable). */
function fingerprint(s: MaintenanceSnapshot): string {
  return JSON.stringify([
    s.lastMajorHours,
    s.lastMaintenanceGamme ?? null,
    s.lastMaintenanceCounterHours ?? null,
    s.lastMaintenanceDate ?? null,
    Object.entries(s.baseCountBeforeLastMajor ?? {}).sort(([a], [b]) => a.localeCompare(b)),
    s.revisionEndMonth,
  ]);
}

/** Vrai si aucun changement de maintenance n'a eu lieu depuis cette saisie. */
export function canUndoCompletion(eq: Equipment, ov: MaintenanceOverride): boolean {
  return Boolean(ov.undo) && fingerprint(snapshot(eq)) === fingerprint(ov.undo!.after);
}

function undoCompletion(eq: Equipment, ov: MaintenanceOverride): Equipment {
  const { before, after } = ov.undo!;
  return {
    ...eq,
    ...before,
    currentHours:
      before.currentHours !== undefined && eq.currentHours === after.currentHours
        ? before.currentHours
        : eq.currentHours,
    observationText:
      eq.observationText === after.observationText ? before.observationText : eq.observationText,
  };
}

function replaceEquipment(data: NocibeStoreData, eq: Equipment): NocibeStoreData {
  return { ...data, equipments: data.equipments.map((e) => (e.id === eq.id ? eq : e)) };
}

export function removeOverride(data: NocibeStoreData, id: string): NocibeStoreData {
  const ov = data.overrides.find((o) => o.id === id);
  if (!ov) return data;
  const next = { ...data, overrides: data.overrides.filter((o) => o.id !== id) };
  const eq = data.equipments.find((e) => e.id === ov.equipmentKey);
  return eq && canUndoCompletion(eq, ov) ? replaceEquipment(next, undoCompletion(eq, ov)) : next;
}

export function saveOverride(data: NocibeStoreData, input: MaintenanceOverride): NocibeStoreData {
  const previous = data.overrides.find((o) => o.id === input.id);
  let eq = data.equipments.find((e) => e.id === input.equipmentKey);
  const withOverride = (base: NocibeStoreData, ov: MaintenanceOverride): NocibeStoreData => ({
    ...base,
    overrides: [...base.overrides.filter((o) => o.id !== ov.id), ov],
  });

  if (previous?.cellType === 'DONE' && eq) {
    if (canUndoCompletion(eq, previous)) {
      eq = undoCompletion(eq, previous);
      data = replaceEquipment(data, eq);
    } else if (input.cellType === 'DONE') {
      // Déjà comptabilisé et non annulable : seuls le libellé et la note changent
      return withOverride(data, { ...previous, label: input.label, note: input.note });
    }
  }

  const ov: MaintenanceOverride = { ...input, undo: undefined };
  if (!eq) return withOverride(data, ov);

  if (ov.cellType !== 'DONE') {
    return withOverride(
      ov.note ? replaceEquipment(data, { ...eq, observationText: ov.note }) : data,
      ov
    );
  }

  const tierType = ov.tierType;
  const counter = eq.hasHourCounter ? ov.completionCounterHours ?? eq.currentHours : eq.lastMajorHours;
  if (!tierType || !Number.isFinite(counter) || counter < 0) return data;
  if (eq.hasHourCounter && tierType === 'MAJOR' && counter < eq.lastMajorHours) return data;

  const period = `${monthNameShort(ov.month)} ${ov.year}`;
  const done = recordCompletedMaintenance(eq, {
    tierType,
    gammeLabel: ov.gammeLabel || ov.label,
    maintenanceDate: period,
    counterHours: counter,
    note: ov.note || `Entretien effectué (${period})`,
  });
  return withOverride(replaceEquipment(data, done), {
    ...ov,
    completionCounterHours: counter,
    undo: { before: snapshot(eq), after: snapshot(done) },
  });
}
