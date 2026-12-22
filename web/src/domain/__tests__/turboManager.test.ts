import { describe, expect, it } from 'vitest';
import {
  applyTurboSyncToStore,
  completeTurboMaintenance,
  computeEffectiveTurboHours,
  deleteTurboUnit,
  findTurboEquipmentForGtg,
  getDefaultTurboUnits,
  swapTurboOnGtg,
  updateTurboUnit,
} from '../turboManager';
import { parseAndValidateImportJson } from '../../data/storage';
import { createSeedData } from '../../data/seedData';
import { Equipment, TurboUnit } from '../../types/nocibe';

function makeGtg(id: string, code: string, currentHours: number, lastMajorHours = 60000): Equipment {
  return {
    id,
    orderNumber: 1,
    code,
    name: code,
    category: 'GTG',
    status: 'M',
    currentHours,
    previousHours: currentHours - 100,
    hasHourCounter: true,
    fixedCounter: false,
    monthlyAvgHours: 500,
    lastMajorHours,
    defectText: 'RAS',
    solutionText: '',
    observationText: '',
    revisionEndMonth: '',
    linkedOrderRef: '',
    includeInPlanning: true,
    minorIntervalHours: 3000,
    intermediateIntervalHours: 12000,
    majorIntervalHours: 24000,
  };
}

describe('turboManager', () => {
  it('initialise GY7989 sur GTG 3 et KH 6496 sur GTG 4', () => {
    const equipments = [
      makeGtg('gtg_3', 'GTG 3', 71000, 68287),
      makeGtg('gtg_4', 'GTG 4', 65000, 61910),
    ];
    const units = getDefaultTurboUnits(equipments);
    const gy = units.find((u) => u.serialNumber === 'GY7989')!;
    const kh = units.find((u) => u.serialNumber === 'KH 6496')!;
    expect(gy.mountedOnGtgId).toBe('gtg_3');
    expect(gy.mountedAtGtgHours).toBe(68287);
    expect(kh.mountedOnGtgId).toBe('gtg_4');
    expect(kh.mountedAtGtgHours).toBe(61910);
  });

  it('continue de compter au-delà de 12 000 h et 48 000 h sans RAZ automatique', () => {
    const gtg1 = makeGtg('gtg_1', 'GTG 1', 74500);
    const turbo: TurboUnit = {
      id: 't1',
      serialNumber: 'JJK1234',
      mountedOnGtgId: 'gtg_1',
      mountedAtGtgHours: 62000,
      hoursSinceOverhaul: 0,
      cartridgeHours: 36000,
      status: 'MONTE',
    };
    const eff = computeEffectiveTurboHours(turbo, [gtg1]);
    expect(eff.overhaulHours).toBe(12500);
    expect(eff.overhaulOverdue).toBe(true);
    expect(eff.cartridgeHours).toBe(48500);
    expect(eff.cartridgeOverdue).toBe(true);
  });

  it('gère la permutation JJK1234 -> KLJ1234 sur GTG 1 puis remontage de JJK1234 sur GTG 3', () => {
    let equipments = [makeGtg('gtg_1', 'GTG 1', 74000), makeGtg('gtg_3', 'GTG 3', 71000)];
    let units: TurboUnit[] = [
      {
        id: 't1',
        serialNumber: 'JJK1234',
        mountedOnGtgId: 'gtg_1',
        mountedAtGtgHours: 62000,
        hoursSinceOverhaul: 0,
        cartridgeHours: 24000,
        status: 'MONTE',
      },
    ];

    // 1. Remplacement sur GTG 1 par KLJ1234
    units = swapTurboOnGtg(units, equipments, 'gtg_1', 'KLJ1234');
    const jjkAfterSwap = units.find((u) => u.serialNumber === 'JJK1234')!;
    const klj = units.find((u) => u.serialNumber === 'KLJ1234')!;
    expect(jjkAfterSwap.status).toBe('EN_MAINTENANCE');
    expect(jjkAfterSwap.hoursSinceOverhaul).toBe(12000);
    expect(jjkAfterSwap.cartridgeHours).toBe(36000);
    expect(klj.mountedOnGtgId).toBe('gtg_1');
    expect(klj.mountedAtGtgHours).toBe(74000);

    // 2. Révision de JJK1234 (RAZ révision, cartouche conservée)
    units = completeTurboMaintenance(units, equipments, jjkAfterSwap.id, {
      resetOverhaul: true,
      resetCartridge: false,
    });

    // 3. Remontage de JJK1234 sur GTG 3 à 71 000 h
    units = swapTurboOnGtg(units, equipments, 'gtg_3', 'JJK1234');
    equipments = [makeGtg('gtg_1', 'GTG 1', 75000), makeGtg('gtg_3', 'GTG 3', 72500)];
    const jjkOnGtg3 = units.find((u) => u.serialNumber === 'JJK1234')!;
    const effJjk = computeEffectiveTurboHours(jjkOnGtg3, equipments);
    expect(effJjk.overhaulHours).toBe(1500);
    expect(effJjk.cartridgeHours).toBe(37500);
  });

  it('conserve les turbos après sauvegarde puis rechargement', () => {
    const data = createSeedData();
    data.turboUnits = swapTurboOnGtg(data.turboUnits!, data.equipments, 'gtg_1', 'KLJ1234');
    const result = parseAndValidateImportJson(JSON.stringify(data));
    expect(result.ok && result.data.turboUnits).toEqual(data.turboUnits);
  });

  it('initialise les turbos des anciennes données et refuse un turbo invalide', () => {
    const data = createSeedData();
    delete data.turboUnits;
    const old = parseAndValidateImportJson(JSON.stringify(data));
    expect(old.ok && old.data.turboUnits?.length).toBe(4);
    const bad = parseAndValidateImportJson(JSON.stringify({ ...data, turboUnits: [{ id: 'x' }] }));
    expect(bad.ok).toBe(false);
  });

  it('conserve les heures acquises lors d’un transfert direct entre deux GTG', () => {
    const equipments = [makeGtg('gtg_1', 'GTG 1', 74000), makeGtg('gtg_3', 'GTG 3', 71000)];
    const units: TurboUnit[] = [
      {
        id: 't1', serialNumber: 'JJK1234', mountedOnGtgId: 'gtg_1', mountedAtGtgHours: 72000,
        hoursSinceOverhaul: 100, cartridgeHours: 200, status: 'MONTE',
      },
    ];
    const moved = swapTurboOnGtg(units, equipments, 'gtg_3', 'JJK1234')[0];
    expect(moved.hoursSinceOverhaul).toBe(2100);
    expect(moved.cartridgeHours).toBe(2200);
    expect(swapTurboOnGtg(units, equipments, 'gtg_1', 'jjk1234')).toBe(units);
  });

  it('renomme et modifie les heures effectives d’un turbo en refusant les doublons', () => {
    const equipments = [makeGtg('gtg_2', 'GTG 2', 78496)];
    const units: TurboUnit[] = [
      {
        id: 't2',
        serialNumber: 'TURBO-GTG2',
        mountedOnGtgId: 'gtg_2',
        mountedAtGtgHours: 75000,
        hoursSinceOverhaul: 0,
        cartridgeHours: 0,
        status: 'MONTE',
      },
      {
        id: 't3',
        serialNumber: 'GY7989',
        mountedOnGtgId: null,
        mountedAtGtgHours: 0,
        hoursSinceOverhaul: 1000,
        cartridgeHours: 5000,
        status: 'STOCK',
      },
    ];

    const dup = updateTurboUnit(units, equipments, 't2', { serialNumber: 'gy7989' });
    expect(dup.ok).toBe(false);

    const renamed = updateTurboUnit(units, equipments, 't2', {
      serialNumber: 'ab 1234',
      overhaulHours: 500,
      cartridgeHours: 12500,
    });
    expect(renamed.ok).toBe(true);
    if (renamed.ok) {
      expect(renamed.hoursChanged).toBe(true);
      expect(renamed.updated.serialNumber).toBe('AB 1234');
      expect(renamed.updated.mountedAtGtgHours).toBe(78496);
      const eff = computeEffectiveTurboHours(renamed.updated, equipments);
      expect(eff.overhaulHours).toBe(500);
      expect(eff.cartridgeHours).toBe(12500);
    }

    const afterDelete = deleteTurboUnit(units, 't2');
    expect(afterDelete.map((u) => u.id)).toEqual(['t3']);
  });

  it('synchronise permutation, RAZ cartouche, RAZ révision et édition avec TURBO GTG (Dashboard & Gantt)', () => {
    const seed = createSeedData();
    expect(findTurboEquipmentForGtg(seed.equipments, 'gtg_2')?.id).toBe('turbo_gtg_2');

    // 1. Montage d'un turbo neuf sur GTG 2 -> MAJ lastMajorHours + override DONE majeur
    const swappedUnits = swapTurboOnGtg(seed.turboUnits!, seed.equipments, 'gtg_2', 'NEW-GTG2');
    const swappedStore = applyTurboSyncToStore(seed, swappedUnits, {
      type: 'SWAP',
      gtgId: 'gtg_2',
      serialNumber: 'NEW-GTG2',
    });
    const turboGtg2AfterSwap = swappedStore.data.equipments.find((e) => e.id === 'turbo_gtg_2')!;
    const gtg2 = seed.equipments.find((e) => e.id === 'gtg_2')!;
    expect(swappedStore.syncedEquipmentCode).toBe('TURBO GTG 2');
    expect(turboGtg2AfterSwap.lastMajorHours).toBe(gtg2.currentHours);
    expect(
      swappedStore.data.overrides.some(
        (o) => o.equipmentKey === 'turbo_gtg_2' && o.cellType === 'DONE' && o.tierType === 'MAJOR'
      )
    ).toBe(true);

    // 2. Édition manuelle des heures d'un turbo monté -> recalage virtuel sur TURBO GTG 2
    const mountedNew = swappedStore.data.turboUnits!.find((u) => u.serialNumber === 'NEW-GTG2')!;
    const edited = updateTurboUnit(swappedStore.data.turboUnits!, swappedStore.data.equipments, mountedNew.id, {
      serialNumber: 'NEW-GTG2',
      overhaulHours: 2000,
      cartridgeHours: 14000,
    });
    expect(edited.ok).toBe(true);
    if (edited.ok) {
      const editedStore = applyTurboSyncToStore(swappedStore.data, edited.units, {
        type: 'EDIT',
        turboId: mountedNew.id,
        hoursChanged: edited.hoursChanged,
      });
      const turboEq = editedStore.data.equipments.find((e) => e.id === 'turbo_gtg_2')!;
      expect(turboEq.lastMajorHours).toBe(gtg2.currentHours - 14000);
      expect(turboEq.lastMaintenanceCounterHours).toBe(gtg2.currentHours - 2000);
    }

    // 3. RAZ Révision uniquement sur GY7989 (GTG 3) -> conserve lastMajorHours, MAJ compteur révision
    const gy = seed.turboUnits!.find((u) => u.serialNumber === 'GY7989')!;
    const revUnits = completeTurboMaintenance(seed.turboUnits!, seed.equipments, gy.id, {
      resetOverhaul: true,
      resetCartridge: false,
    });
    const revStore = applyTurboSyncToStore(seed, revUnits, {
      type: 'MAINTENANCE',
      turboId: gy.id,
      resetOverhaul: true,
      resetCartridge: false,
    });
    const gtg3 = seed.equipments.find((e) => e.id === 'gtg_3')!;
    const turboGtg3 = seed.equipments.find((e) => e.id === 'turbo_gtg_3')!;
    const turboGtg3After = revStore.data.equipments.find((e) => e.id === 'turbo_gtg_3')!;
    expect(turboGtg3After.lastMajorHours).toBe(turboGtg3.lastMajorHours);
    expect(turboGtg3After.lastMaintenanceCounterHours).toBe(gtg3.currentHours);
    expect(
      revStore.data.overrides.some(
        (o) => o.equipmentKey === 'turbo_gtg_3' && o.cellType === 'DONE' && o.tierType === 'MINOR'
      )
    ).toBe(true);

    // 4. Suppression d'une ligne -> ne modifie pas la fiche équipement
    const afterDel = applyTurboSyncToStore(revStore.data, deleteTurboUnit(revStore.data.turboUnits!, gy.id), {
      type: 'DELETE',
    });
    expect(afterDel.syncedEquipmentCode).toBeNull();
    expect(afterDel.data.equipments).toEqual(revStore.data.equipments);
  });
});
