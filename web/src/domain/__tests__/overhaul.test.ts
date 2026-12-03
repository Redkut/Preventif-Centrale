import { describe, expect, it } from 'vitest';
import { Equipment, TurboUnit } from '../../types/nocibe';
import {
  computeEquipmentMilestone,
  computeOverhaulMilestone,
  getNextMaintenanceLevel,
  getOverhaulAlertThresholdHours,
} from '../scheduleEngine';
import { computeTurboProgressBars } from '../turboManager';

function makeEq(overrides: Partial<Equipment> = {}): Equipment {
  return {
    id: 'gtg_1',
    orderNumber: 1,
    code: 'GTG 1',
    name: 'GTG 1',
    category: 'GTG',
    status: 'M',
    currentHours: 76692,
    previousHours: 76500,
    hasHourCounter: true,
    fixedCounter: false,
    monthlyAvgHours: 750,
    lastMajorHours: 76500,
    defectText: 'RAS',
    solutionText: '',
    observationText: '',
    revisionEndMonth: '',
    linkedOrderRef: '',
    includeInPlanning: true,
    minorIntervalHours: 3000,
    intermediateIntervalHours: 6000,
    majorIntervalHours: 12000,
    ...overrides,
  };
}

describe('seuil d’alerte overhaul', () => {
  it('générateurs : 30 jours convertis avec la moyenne', () => {
    const r = getOverhaulAlertThresholdHours('GTG', 750);
    expect(r.alertDays).toBe(30);
    expect(r.thresholdHours).toBe(739);
    expect(r.basedOnAverage).toBe(true);
    expect(getOverhaulAlertThresholdHours('SDMO', 667).thresholdHours).toBe(657);
  });

  it('auxiliaires et compresseurs : 15 jours', () => {
    expect(getOverhaulAlertThresholdHours('AUXILIARY', 500).thresholdHours).toBe(246);
    expect(getOverhaulAlertThresholdHours('COMPRESSOR', 200).thresholdHours).toBe(99);
    expect(getOverhaulAlertThresholdHours('AUXILIARY', 500).alertDays).toBe(15);
  });

  it('sans moyenne : seuils fixes 700 h / 350 h', () => {
    expect(getOverhaulAlertThresholdHours('GTG', 0)).toEqual({
      thresholdHours: 700,
      alertDays: 30,
      basedOnAverage: false,
    });
    expect(getOverhaulAlertThresholdHours('COMPRESSOR', 0).thresholdHours).toBe(350);
  });
});

describe('computeOverhaulMilestone', () => {
  it('GTG 1 : overhaul à 88 500 h, reste 11 808 h, vert', () => {
    const oh = computeOverhaulMilestone(makeEq(), '26/11/2026')!;
    expect(oh.targetCounterHours).toBe(88500);
    expect(oh.remainingHours).toBe(11808);
    expect(oh.progressRatio).toBeCloseTo(192 / 12000, 5);
    expect(oh.level).toBe('OK');
    expect(oh.sameAsNextMaintenance).toBe(false);
    expect(oh.estimatedDate).not.toBe('—');
  });

  it('passe en alerte dans le mois qui précède, en rouge une fois dépassé', () => {
    expect(computeOverhaulMilestone(makeEq({ currentHours: 87800 }), '26/11/2026')!.level).toBe('ALERT');
    expect(computeOverhaulMilestone(makeEq({ currentHours: 87700 }), '26/11/2026')!.level).toBe('OK');
    const late = computeOverhaulMilestone(makeEq({ currentHours: 88600 }), '26/11/2026')!;
    expect(late.level).toBe('OVERDUE');
    expect(late.remainingHours).toBe(-100);
    expect(late.progressRatio).toBe(1);
    expect(late.estimatedDate).toBe('Immédiat');
  });

  it('auxiliaire : alerte 15 jours avant', () => {
    const aux = makeEq({
      id: 'cent_1',
      code: 'CENT 1',
      category: 'AUXILIARY',
      monthlyAvgHours: 500,
      lastMajorHours: 8000,
      currentHours: 15800,
      minorIntervalHours: 2000,
      intermediateIntervalHours: 4000,
      majorIntervalHours: 8000,
    });
    const oh = computeOverhaulMilestone(aux, '26/11/2026')!;
    expect(oh.targetCounterHours).toBe(16000);
    expect(oh.thresholdHours).toBe(246);
    expect(oh.level).toBe('ALERT');
    expect(computeOverhaulMilestone({ ...aux, currentHours: 15700 }, '26/11/2026')!.level).toBe('OK');
  });

  it('une seule barre quand le prochain entretien est l’overhaul', () => {
    const eq = makeEq({ currentHours: 76500 + 10500, lastMaintenanceCounterHours: 76500 + 9000 });
    const next = computeEquipmentMilestone(eq, '26/11/2026');
    expect(next.tierIntervalHours).toBe(12000);
    expect(computeOverhaulMilestone(eq, '26/11/2026', next)!.sameAsNextMaintenance).toBe(true);
  });

  it('sans compteur : pas de barre overhaul', () => {
    expect(computeOverhaulMilestone(makeEq({ hasHourCounter: false }), '26/11/2026')).toBeNull();
  });

  it('équipement à l’arrêt : pas de date estimée', () => {
    expect(computeOverhaulMilestone(makeEq({ status: 'A' }), '26/11/2026')!.estimatedDate).toBe('—');
  });
});

describe('barre du prochain entretien', () => {
  it('garde les seuils 1 000 h / 500 h', () => {
    expect(getNextMaintenanceLevel(2000)).toBe('OK');
    expect(getNextMaintenanceLevel(900)).toBe('APPROACHING');
    expect(getNextMaintenanceLevel(400)).toBe('ALERT');
    expect(getNextMaintenanceLevel(0)).toBe('OVERDUE');
  });
});

describe('barres des turbos', () => {
  const gtg = makeEq({ currentHours: 74000, monthlyAvgHours: 750 });
  const turbo = (o: Partial<TurboUnit> = {}): TurboUnit => ({
    id: 't1',
    serialNumber: 'JJK1234',
    mountedOnGtgId: 'gtg_1',
    mountedAtGtgHours: 63000,
    hoursSinceOverhaul: 500,
    cartridgeHours: 30000,
    status: 'MONTE',
    ...o,
  });

  it('révision 12 000 h en alerte au mois précédent, cartouche en vert', () => {
    const bars = computeTurboProgressBars(turbo(), [gtg]);
    expect(bars.overhaul.hours).toBe(11500);
    expect(bars.overhaul.remainingHours).toBe(500);
    expect(bars.overhaul.thresholdHours).toBe(739);
    expect(bars.overhaul.level).toBe('ALERT');
    expect(bars.cartridge.hours).toBe(41000);
    expect(bars.cartridge.level).toBe('OK');
  });

  it('cartouche dépassée en rouge, turbo en stock avec seuil fixe 700 h', () => {
    const bars = computeTurboProgressBars(turbo({ cartridgeHours: 40000 }), [gtg]);
    expect(bars.cartridge.level).toBe('OVERDUE');
    const stock = computeTurboProgressBars(
      turbo({ status: 'STOCK', mountedOnGtgId: null, hoursSinceOverhaul: 11400 }),
      [gtg]
    );
    expect(stock.overhaul.thresholdHours).toBe(700);
    expect(stock.overhaul.level).toBe('ALERT');
  });
});
