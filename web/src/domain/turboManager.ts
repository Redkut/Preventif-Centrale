import { Equipment, TurboUnit } from '../types/nocibe';
import {
  getOverhaulAlertThresholdHours,
  getOverhaulLevel,
  ProgressLevel,
} from './scheduleEngine';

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
