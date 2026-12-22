import { Equipment, MaintenanceOverride, NocibeStoreData, TurboUnit } from '../types/nocibe';
import {
  formatHours,
  getOverhaulAlertThresholdHours,
  getOverhaulLevel,
  monthNameShort,
  parseReadingYearMonth,
  ProgressLevel,
} from './scheduleEngine';
import { saveOverride } from './completion';

export interface TurboProgressBar {
  label: string;
  hours: number;
  intervalHours: number;
  remainingHours: number;
  progressRatio: number;
  thresholdHours: number;
  level: ProgressLevel;
}

export const TURBO_OVERHAUL_INTERVAL = 12000;
export const TURBO_CARTRIDGE_INTERVAL = 48000;

/**
 * Initialise la liste des turbos à partir des équipements GTG existants
 * avec les références cartouche connues (GY7989 sur GTG 3, KH 6496 sur GTG 4).
 */
export function getDefaultTurboUnits(equipments: Equipment[]): TurboUnit[] {
  const gtgMap = new Map(equipments.filter((e) => e.category === 'GTG').map((e) => [e.id, e]));
  const gtg1 = gtgMap.get('gtg_1');
  const gtg2 = gtgMap.get('gtg_2');
  const gtg3 = gtgMap.get('gtg_3');
  const gtg4 = gtgMap.get('gtg_4');

  const units: TurboUnit[] = [];
  if (gtg1) {
    units.push({
      id: 'turbo_unit_gtg1',
      serialNumber: 'TURBO-GTG1',
      mountedOnGtgId: 'gtg_1',
      mountedAtGtgHours: gtg1.currentHours,
      hoursSinceOverhaul: 0,
      cartridgeHours: 0,
      status: 'MONTE',
    });
  }
  if (gtg2) {
    units.push({
      id: 'turbo_unit_gtg2',
      serialNumber: 'TURBO-GTG2',
      mountedOnGtgId: 'gtg_2',
      mountedAtGtgHours: gtg2.currentHours,
      hoursSinceOverhaul: 0,
      cartridgeHours: 0,
      status: 'MONTE',
    });
  }
  if (gtg3) {
    units.push({
      id: 'turbo_unit_gy7989',
      serialNumber: 'GY7989',
      mountedOnGtgId: 'gtg_3',
      mountedAtGtgHours: gtg3.lastMajorHours || gtg3.currentHours,
      hoursSinceOverhaul: 0,
      cartridgeHours: 0,
      status: 'MONTE',
    });
  }
  if (gtg4) {
    units.push({
      id: 'turbo_unit_kh6496',
      serialNumber: 'KH 6496',
      mountedOnGtgId: 'gtg_4',
      mountedAtGtgHours: gtg4.lastMajorHours || gtg4.currentHours,
      hoursSinceOverhaul: 0,
      cartridgeHours: 0,
      status: 'MONTE',
    });
  }
  return units;
}

/**
 * Calcule les heures effectives d'un turbo (révision 12 000 h et cartouche 48 000 h).
 * Ne remet jamais à zéro automatiquement : continue de compter en dépassement tant que non validé.
 */
export function computeEffectiveTurboHours(
  turbo: TurboUnit,
  equipments: Equipment[]
): { overhaulHours: number; cartridgeHours: number; overhaulOverdue: boolean; cartridgeOverdue: boolean } {
  let delta = 0;
  if (turbo.status === 'MONTE' && turbo.mountedOnGtgId) {
    const gtg = equipments.find((e) => e.id === turbo.mountedOnGtgId);
    if (gtg) {
      delta = Math.max(0, gtg.currentHours - turbo.mountedAtGtgHours);
    }
  }
  const overhaulHours = turbo.hoursSinceOverhaul + delta;
  const cartridgeHours = turbo.cartridgeHours + delta;
  return {
    overhaulHours,
    cartridgeHours,
    overhaulOverdue: overhaulHours >= TURBO_OVERHAUL_INTERVAL,
    cartridgeOverdue: cartridgeHours >= TURBO_CARTRIDGE_INTERVAL,
  };
}

/**
 * Deux barres par turbo : révision 12 000 h et cartouche 48 000 h,
 * avec le seuil d'alerte des générateurs (700 h).
 */
export function computeTurboProgressBars(
  turbo: TurboUnit,
  equipments: Equipment[]
): { overhaul: TurboProgressBar; cartridge: TurboProgressBar } {
  const eff = computeEffectiveTurboHours(turbo, equipments);
  const thresholdHours = getOverhaulAlertThresholdHours('TURBO');

  const build = (label: string, hours: number, intervalHours: number): TurboProgressBar => {
    const remainingHours = Math.round((intervalHours - hours) * 100) / 100;
    return {
      label,
      hours,
      intervalHours,
      remainingHours,
      progressRatio: Math.max(0, Math.min(1, hours / intervalHours)),
      thresholdHours,
      level: getOverhaulLevel(remainingHours, thresholdHours),
    };
  };

  return {
    overhaul: build('Révision 12 000 h', eff.overhaulHours, TURBO_OVERHAUL_INTERVAL),
    cartridge: build('Cartouche 48 000 h', eff.cartridgeHours, TURBO_CARTRIDGE_INTERVAL),
  };
}

/**
 * Permute ou remplace le turbo monté sur un GTG donné.
 * L'ancien turbo est déposé en atelier/stock avec ses heures figées ;
 * le nouveau turbo démarre son comptage à partir de l'index actuel du GTG.
 */
export function swapTurboOnGtg(
  turboUnits: TurboUnit[],
  equipments: Equipment[],
  gtgId: string,
  newSerialNumber: string
): TurboUnit[] {
  const gtg = equipments.find((e) => e.id === gtgId);
  const gtgCurrentHours = gtg?.currentHours ?? 0;
  const trimmedSerial = newSerialNumber.trim().toUpperCase();
  if (!trimmedSerial) return turboUnits;
  const alreadyMounted = turboUnits.some(
    (t) =>
      t.status === 'MONTE' &&
      t.mountedOnGtgId === gtgId &&
      t.serialNumber.trim().toUpperCase() === trimmedSerial
  );
  if (alreadyMounted) return turboUnits;

  const updated = turboUnits.map((t) => {
    if (t.mountedOnGtgId === gtgId && t.status === 'MONTE') {
      const eff = computeEffectiveTurboHours(t, equipments);
      return {
        ...t,
        mountedOnGtgId: null,
        hoursSinceOverhaul: eff.overhaulHours,
        cartridgeHours: eff.cartridgeHours,
        status: 'EN_MAINTENANCE' as const,
      };
    }
    return t;
  });

  const existingIndex = updated.findIndex(
    (t) => t.serialNumber.trim().toUpperCase() === trimmedSerial
  );

  if (existingIndex >= 0) {
    const existing = updated[existingIndex];
    // Fige les heures acquises si le turbo vient d'un autre GTG
    const eff = computeEffectiveTurboHours(existing, equipments);
    updated[existingIndex] = {
      ...existing,
      hoursSinceOverhaul: eff.overhaulHours,
      cartridgeHours: eff.cartridgeHours,
      mountedOnGtgId: gtgId,
      mountedAtGtgHours: gtgCurrentHours,
      status: 'MONTE',
    };
    return updated;
  }

  return [
    ...updated,
    {
      id: `turbo_unit_${Date.now()}`,
      serialNumber: trimmedSerial,
      mountedOnGtgId: gtgId,
      mountedAtGtgHours: gtgCurrentHours,
      hoursSinceOverhaul: 0,
      cartridgeHours: 0,
      status: 'MONTE',
    },
  ];
}

/**
 * Valide une tâche de maintenance sur un turbo (remise à zéro explicite uniquement).
 */
export function completeTurboMaintenance(
  turboUnits: TurboUnit[],
  equipments: Equipment[],
  turboId: string,
  options: { resetOverhaul: boolean; resetCartridge: boolean }
): TurboUnit[] {
  return turboUnits.map((t) => {
    if (t.id !== turboId) return t;
    const eff = computeEffectiveTurboHours(t, equipments);
    const gtg = t.mountedOnGtgId ? equipments.find((e) => e.id === t.mountedOnGtgId) : undefined;
    return {
      ...t,
      mountedAtGtgHours: gtg ? gtg.currentHours : t.mountedAtGtgHours,
      hoursSinceOverhaul: options.resetOverhaul ? 0 : eff.overhaulHours,
      cartridgeHours: options.resetCartridge ? 0 : eff.cartridgeHours,
      status: t.mountedOnGtgId ? 'MONTE' : 'STOCK',
    };
  });
}

export type UnmountedTurboStatus = 'STOCK' | 'EN_MAINTENANCE';

/** Ajoute un turbo (et sa cartouche) sans le monter sur un GTG. */
export function addTurboUnit(
  turboUnits: TurboUnit[],
  input: {
    serialNumber: string;
    hoursSinceOverhaul?: number;
    cartridgeHours?: number;
    status: UnmountedTurboStatus;
  }
): TurboUnit[] {
  const serial = input.serialNumber.trim().toUpperCase();
  if (!serial) return turboUnits;
  if (turboUnits.some((t) => t.serialNumber.trim().toUpperCase() === serial)) {
    return turboUnits; // doublon refusé
  }
  return [
    ...turboUnits,
    {
      id: `turbo_unit_${Date.now()}`,
      serialNumber: serial,
      mountedOnGtgId: null,
      mountedAtGtgHours: 0,
      hoursSinceOverhaul: Math.max(0, input.hoursSinceOverhaul ?? 0),
      cartridgeHours: Math.max(0, input.cartridgeHours ?? 0),
      status: input.status,
    },
  ];
}

/** Bascule un turbo non monté entre « En stock » et « En maintenance ». */
export function setUnmountedTurboStatus(
  turboUnits: TurboUnit[],
  turboId: string,
  status: UnmountedTurboStatus
): TurboUnit[] {
  return turboUnits.map((t) =>
    t.id === turboId && t.status !== 'MONTE' ? { ...t, status } : t
  );
}

export interface UpdateTurboUnitInput {
  serialNumber: string;
  overhaulHours?: number;
  cartridgeHours?: number;
  status?: UnmountedTurboStatus;
}

export type UpdateTurboUnitResult =
  | { ok: true; units: TurboUnit[]; hoursChanged: boolean; updated: TurboUnit }
  | { ok: false; error: string };

/**
 * Modifie/renomme un turbo existant.
 * Pour un turbo monté sur un GTG, les heures saisies correspondent aux heures effectives
 * (l'index de montage est recalé sur le compteur actuel du GTG pour conserver la valeur exacte).
 */
export function updateTurboUnit(
  turboUnits: TurboUnit[],
  equipments: Equipment[],
  turboId: string,
  input: UpdateTurboUnitInput
): UpdateTurboUnitResult {
  const target = turboUnits.find((t) => t.id === turboId);
  if (!target) {
    return { ok: false, error: 'Turbo introuvable.' };
  }

  const serial = input.serialNumber.trim().toUpperCase();
  if (!serial) {
    return { ok: false, error: 'Le numéro de série est obligatoire.' };
  }

  const duplicate = turboUnits.some(
    (t) => t.id !== turboId && t.serialNumber.trim().toUpperCase() === serial
  );
  if (duplicate) {
    return { ok: false, error: `Le numéro de série « ${serial} » existe déjà.` };
  }

  const currentEff = computeEffectiveTurboHours(target, equipments);
  const nextOverhaul =
    input.overhaulHours !== undefined && Number.isFinite(input.overhaulHours)
      ? Math.max(0, Math.round(input.overhaulHours * 100) / 100)
      : currentEff.overhaulHours;
  const nextCartridge =
    input.cartridgeHours !== undefined && Number.isFinite(input.cartridgeHours)
      ? Math.max(0, Math.round(input.cartridgeHours * 100) / 100)
      : currentEff.cartridgeHours;

  const hoursChanged =
    Math.abs(nextOverhaul - currentEff.overhaulHours) > 0.001 ||
    Math.abs(nextCartridge - currentEff.cartridgeHours) > 0.001;

  const gtg =
    target.status === 'MONTE' && target.mountedOnGtgId
      ? equipments.find((e) => e.id === target.mountedOnGtgId)
      : undefined;

  const updated: TurboUnit = {
    ...target,
    serialNumber: serial,
    mountedAtGtgHours:
      target.status === 'MONTE' && gtg && hoursChanged
        ? gtg.currentHours
        : target.mountedAtGtgHours,
    hoursSinceOverhaul: hoursChanged ? nextOverhaul : target.hoursSinceOverhaul,
    cartridgeHours: hoursChanged ? nextCartridge : target.cartridgeHours,
    status:
      target.status === 'MONTE'
        ? 'MONTE'
        : input.status ?? target.status,
  };

  return {
    ok: true,
    hoursChanged,
    updated,
    units: turboUnits.map((t) => (t.id === turboId ? updated : t)),
  };
}

/** Supprime une ligne de turbo (sans effacer l'historique des équipements GTG/TURBO). */
export function deleteTurboUnit(turboUnits: TurboUnit[], turboId: string): TurboUnit[] {
  return turboUnits.filter((t) => t.id !== turboId);
}

/** Retrouve la fiche équipement TURBO GTG associée à un identifiant GTG (ex. gtg_2 -> turbo_gtg_2). */
export function findTurboEquipmentForGtg(
  equipments: Equipment[],
  gtgId: string
): Equipment | undefined {
  const numMatch = gtgId.match(/(\d+)$/);
  const gtgNum = numMatch ? numMatch[1] : null;
  return equipments.find((eq) => {
    if (eq.category !== 'TURBO') return false;
    if (eq.id === `turbo_${gtgId}`) return true;
    if (gtgNum) {
      const codeMatch = eq.code.match(/GTG\s*(\d+)/i);
      if (codeMatch && codeMatch[1] === gtgNum) return true;
    }
    return false;
  });
}

export type TurboSyncAction =
  | { type: 'SWAP'; gtgId: string; serialNumber: string }
  | {
      type: 'MAINTENANCE';
      turboId: string;
      resetOverhaul: boolean;
      resetCartridge: boolean;
    }
  | { type: 'EDIT'; turboId: string; hoursChanged: boolean }
  | { type: 'DELETE' };

function buildDoneTurboOverride(
  turboEq: Equipment,
  readingDate: string,
  tierType: 'MINOR' | 'MAJOR',
  gammeLabel: string,
  counterHours: number,
  note: string
): MaintenanceOverride {
  const [year, month] = parseReadingYearMonth(readingDate);
  return {
    id: `${turboEq.id}_${year}_${String(month).padStart(2, '0')}`,
    equipmentKey: turboEq.id,
    year,
    month,
    label: gammeLabel,
    gammeLabel,
    cellType: 'DONE',
    tierType,
    completionCounterHours: counterHours,
    note,
  };
}

/**
 * Applique de façon atomique la mise à jour de `turboUnits` et synchronise
 * l'équipement `TURBO GTG x` correspondant (Tableau de bord + Planning Gantt).
 */
export function applyTurboSyncToStore(
  data: NocibeStoreData,
  nextUnits: TurboUnit[],
  action?: TurboSyncAction
): { data: NocibeStoreData; syncedEquipmentCode: string | null } {
  let nextData: NocibeStoreData = { ...data, turboUnits: nextUnits };
  if (!action || action.type === 'DELETE') {
    return { data: nextData, syncedEquipmentCode: null };
  }

  const readingDate = data.profile.lastReadingDate;
  const [year, month] = parseReadingYearMonth(readingDate);
  const periodLabel = `${monthNameShort(month)} ${year}`;

  if (action.type === 'SWAP') {
    const gtg = data.equipments.find((e) => e.id === action.gtgId);
    const turboEq = findTurboEquipmentForGtg(data.equipments, action.gtgId);
    const mounted = nextUnits.find(
      (u) =>
        u.status === 'MONTE' &&
        u.mountedOnGtgId === action.gtgId &&
        u.serialNumber.trim().toUpperCase() === action.serialNumber.trim().toUpperCase()
    );
    if (!gtg || !turboEq || !mounted) {
      return { data: nextData, syncedEquipmentCode: null };
    }

    const eff = computeEffectiveTurboHours(mounted, data.equipments);
    const alignedEq: Equipment = { ...turboEq, currentHours: gtg.currentHours };
    nextData = {
      ...nextData,
      equipments: nextData.equipments.map((e) => (e.id === turboEq.id ? alignedEq : e)),
    };

    if (eff.cartridgeHours === 0 && eff.overhaulHours === 0) {
      const counter = Math.max(gtg.currentHours, alignedEq.lastMajorHours);
      const ov = buildDoneTurboOverride(
        alignedEq,
        readingDate,
        'MAJOR',
        'Remplacement cartouche 48 000 h',
        counter,
        `Turbo / cartouche ${mounted.serialNumber} monté(e) sur ${gtg.code} à ${formatHours(gtg.currentHours)} (${readingDate})`
      );
      nextData = saveOverride(nextData, ov);
    } else {
      const virtualMajorBase = Math.max(
        0,
        Math.round((gtg.currentHours - eff.cartridgeHours) * 100) / 100
      );
      const virtualLastCounter = Math.max(
        0,
        Math.round((gtg.currentHours - eff.overhaulHours) * 100) / 100
      );
      const syncedEq: Equipment = {
        ...alignedEq,
        lastMajorHours: virtualMajorBase,
        lastMaintenanceCounterHours: virtualLastCounter,
        lastMaintenanceDate: readingDate,
        lastMaintenanceGamme: `Montage turbo ${mounted.serialNumber}`,
        revisionEndMonth: '',
        observationText: `Turbo ${mounted.serialNumber} monté sur ${gtg.code} (${periodLabel}) — Cartouche : ${formatHours(eff.cartridgeHours)}, Révision : ${formatHours(eff.overhaulHours)}`,
      };
      nextData = {
        ...nextData,
        equipments: nextData.equipments.map((e) => (e.id === turboEq.id ? syncedEq : e)),
      };
    }

    return { data: nextData, syncedEquipmentCode: turboEq.code };
  }

  if (action.type === 'MAINTENANCE') {
    const turbo = nextUnits.find((u) => u.id === action.turboId);
    if (!turbo || turbo.status !== 'MONTE' || !turbo.mountedOnGtgId) {
      return { data: nextData, syncedEquipmentCode: null };
    }
    const gtg = data.equipments.find((e) => e.id === turbo.mountedOnGtgId);
    const turboEq = findTurboEquipmentForGtg(data.equipments, turbo.mountedOnGtgId);
    if (!gtg || !turboEq) {
      return { data: nextData, syncedEquipmentCode: null };
    }

    const alignedEq: Equipment = { ...turboEq, currentHours: gtg.currentHours };
    nextData = {
      ...nextData,
      equipments: nextData.equipments.map((e) => (e.id === turboEq.id ? alignedEq : e)),
    };

    if (action.resetCartridge) {
      const counter = Math.max(gtg.currentHours, alignedEq.lastMajorHours);
      const ov = buildDoneTurboOverride(
        alignedEq,
        readingDate,
        'MAJOR',
        'Remplacement cartouche 48 000 h',
        counter,
        `Cartouche turbo ${turbo.serialNumber} remplacée sur ${gtg.code} à ${formatHours(gtg.currentHours)} (${readingDate})`
      );
      nextData = saveOverride(nextData, ov);
    } else if (action.resetOverhaul) {
      const ov = buildDoneTurboOverride(
        alignedEq,
        readingDate,
        'MINOR',
        'Entretien 12 000 h',
        gtg.currentHours,
        `Révision 12 000 h turbo ${turbo.serialNumber} effectuée sur ${gtg.code} à ${formatHours(gtg.currentHours)} (${readingDate})`
      );
      nextData = saveOverride(nextData, ov);
    }

    return { data: nextData, syncedEquipmentCode: turboEq.code };
  }

  if (action.type === 'EDIT' && action.hoursChanged) {
    const turbo = nextUnits.find((u) => u.id === action.turboId);
    if (!turbo || turbo.status !== 'MONTE' || !turbo.mountedOnGtgId) {
      return { data: nextData, syncedEquipmentCode: null };
    }
    const gtg = data.equipments.find((e) => e.id === turbo.mountedOnGtgId);
    const turboEq = findTurboEquipmentForGtg(data.equipments, turbo.mountedOnGtgId);
    if (!gtg || !turboEq) {
      return { data: nextData, syncedEquipmentCode: null };
    }

    const eff = computeEffectiveTurboHours(turbo, data.equipments);
    const virtualMajorBase = Math.max(
      0,
      Math.round((gtg.currentHours - eff.cartridgeHours) * 100) / 100
    );
    const virtualLastCounter = Math.max(
      0,
      Math.round((gtg.currentHours - eff.overhaulHours) * 100) / 100
    );
    const syncedEq: Equipment = {
      ...turboEq,
      currentHours: gtg.currentHours,
      lastMajorHours: virtualMajorBase,
      lastMaintenanceCounterHours: virtualLastCounter,
      observationText: `Turbo ${turbo.serialNumber} ajusté sur ${gtg.code} (${readingDate}) — Cartouche : ${formatHours(eff.cartridgeHours)}, Révision : ${formatHours(eff.overhaulHours)}`,
    };
    nextData = {
      ...nextData,
      equipments: nextData.equipments.map((e) => (e.id === turboEq.id ? syncedEq : e)),
    };
    return { data: nextData, syncedEquipmentCode: turboEq.code };
  }

  return { data: nextData, syncedEquipmentCode: null };
}
