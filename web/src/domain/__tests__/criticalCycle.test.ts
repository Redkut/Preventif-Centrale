import { describe, expect, it } from 'vitest';
import { createSeedData } from '../../data/seedData';
import {
  computeCriticalEquipmentCycle,
  evaluateCycle,
  formatDaysLabel,
  formatMarginLabel,
  getCriticalCycleStatusText,
  getPreavisJours,
  MaintenanceCycleInput,
  PREAVIS_JOURS_DEFAUT,
  resolveEquipmentTypeKey,
  selectCriticalCycle,
} from '../scheduleEngine';

function makeCycle(
  label: MaintenanceCycleInput['label'],
  intervalle: number,
  derniere: number,
  gammeLabel?: string
): MaintenanceCycleInput {
  return {
    label,
    gammeLabel: gammeLabel ?? label,
    intervalle,
    derniere,
    targetCounterHours: derniere + intervalle,
    estimatedDate: '—',
  };
}

describe('logique de préavis & barre unique prochaine échéance', () => {
  it('définit la table de préavis par défaut attendue (Mineur 3 j, Intermédiaire 7 j, Majeur 14 j, Overhaul 45 j)', () => {
    expect(PREAVIS_JOURS_DEFAUT).toEqual({
      Mineur: 3,
      Intermédiaire: 7,
      Majeur: 14,
      Overhaul: 45,
    });
    expect(getPreavisJours('GTG', 'Mineur')).toBe(3);
    expect(getPreavisJours('GTG', 'Intermédiaire')).toBe(7);
    expect(getPreavisJours('SDMO', 'Majeur')).toBe(14);
    expect(getPreavisJours('COMP', 'Overhaul')).toBe(45);
  });

  it('applique les overrides de préavis par type d’équipement si fournis', () => {
    const overrides = { GTG: { Overhaul: 60 }, COMP: { Mineur: 7 } };
    expect(getPreavisJours('GTG', 'Overhaul', overrides)).toBe(60);
    expect(getPreavisJours('GTG', 'Mineur', overrides)).toBe(3);
    expect(getPreavisJours('COMP', 'Mineur', overrides)).toBe(7);
    expect(getPreavisJours('LO', 'Overhaul', overrides)).toBe(45);
  });

  it('sélectionne Overhaul plutôt que Mineur lorsque la marge de préavis est plus faible malgré un % inférieur', () => {
    // Cas clé : consoParJour = 20 h/j, compteur = 23 300 h
    // - Mineur (3 000 h, dernière 20 500 h) : ecoule 2 800, restant 200 h (93,3 %), 10 j, préavis 3 j => marge +7 j
    // - Overhaul (24 000 h, dernière 0 h)   : ecoule 23 300, restant 700 h (97,1 %) -> ajustons pour que % Overhaul < % Mineur !
    // Avec compteur = 23 100 h, Mineur dernière 20 200 h :
    // - Mineur (3 000 h, dernière 20 200 h) : ecoule 2 900, restant 100 h (96,67 %), 5 j, préavis 3 j => marge +2 j
    // - Overhaul (24 000 h, dernière 0 h)   : ecoule 23 100, restant 900 h (96,25 %), 45 j, préavis 45 j => marge 0 j
    // Overhaul a un % STRICTEMENT INFÉRIEUR (96,25 % < 96,67 %), mais une marge STRICTEMENT PLUS FAIBLE (0 j < +2 j) !
    const cycles: MaintenanceCycleInput[] = [
      makeCycle('Mineur', 3000, 20200, 'Entretien 3 000 h (Mineur)'),
      makeCycle('Majeur', 12000, 12000, 'Révision 12 000 h (Majeur)'),
      makeCycle('Overhaul', 24000, 0, 'Overhaul 24 000 h (Majeur)'),
    ];

    const res = selectCriticalCycle(cycles, 23100, 20, 'GTG')!;
    const mineur = res.allCycles.find((c) => c.label === 'Mineur')!;
    const overhaul = res.allCycles.find((c) => c.label === 'Overhaul')!;

    expect(overhaul.pct).toBeLessThan(mineur.pct);
    expect(overhaul.marge).toBe(0);
    expect(mineur.marge).toBe(2);
    expect(res.critical.label).toBe('Overhaul');
    expect(res.critical.isInPreavis).toBe(true);
    expect(res.critical.level).toBe('ALERT');
    expect(getCriticalCycleStatusText(res.critical)).toBe('Préavis dépassé');
  });

  it('Priorité 1 : un dépassement (pct >= 100) gagne toujours même si un autre cycle a une marge négative', () => {
    const cycles: MaintenanceCycleInput[] = [
      makeCycle('Mineur', 3000, 0, 'Mineur'),
      makeCycle('Overhaul', 24000, 0, 'Overhaul'),
    ];
    // À compteur = 23 500 h? Non, testons Mineur dépassé à 3 050 h (101,67 %) et Overhaul à 98 % en préavis (-30 j)
    const testCycles: MaintenanceCycleInput[] = [
      makeCycle('Mineur', 3000, 20500, 'Mineur'),   // 23 550 - 20 500 = 3 050 h => 101,67 % (dépassé)
      makeCycle('Overhaul', 24000, 0, 'Overhaul'),  // 23 550 h => restant 450 h => 22,5 j - 45 j = -22,5 j
    ];

    const res = selectCriticalCycle(testCycles, 23550, 20, 'GTG')!;
    expect(res.critical.label).toBe('Mineur');
    expect(res.critical.isOverdue).toBe(true);
    expect(res.critical.level).toBe('OVERDUE');
    expect(cycles.length).toBe(2);
  });

  it('Priorité 2 : marge négative (préavis dépassé) l’emporte sur marge positive', () => {
    const cycles: MaintenanceCycleInput[] = [
      makeCycle('Mineur', 3000, 11000, 'Mineur'),     // compteur 13 400 -> ecoule 2 400, restant 600 (80 %), 30 j, marge +27 j
      makeCycle('Majeur', 12000, 0, 'Majeur'),        // compteur 13 400? Ajustons intervalle 14 000 : restant 600 (95,7 %)
      makeCycle('Overhaul', 24000, 0, 'Overhaul'),    // restant 10 600 (55,8 %)
    ];
    const customCycles: MaintenanceCycleInput[] = [
      makeCycle('Mineur', 3000, 10800, 'Mineur'),     // restant 400 h (86,7 %), 20 j, marge +17 j
      makeCycle('Majeur', 14000, 0, 'Majeur'),        // restant 600 h (95,7 %), 30 j, marge +16 j
      makeCycle('Overhaul', 14100, 0, 'Overhaul'),    // restant 700 h (95,0 %), 35 j, marge -10 j
    ];
    const res = selectCriticalCycle(customCycles, 13400, 20, 'GTG')!;
    expect(res.critical.label).toBe('Overhaul');
    expect(res.critical.marge).toBe(-10);
    expect(cycles.length).toBe(3);
  });

  it('Priorité 3 : quand consoParJour = 0, jours et marge sont null et le % le plus élevé départage', () => {
    const cycles: MaintenanceCycleInput[] = [
      makeCycle('Mineur', 3000, 10000, 'Mineur'),   // compteur 12 400 -> 2 400 / 3 000 = 80 %
      makeCycle('Majeur', 12000, 0, 'Majeur'),      // 12 400? prenons intervalle 16 000 -> 77,5 %
      makeCycle('Overhaul', 24000, 0, 'Overhaul'),  // 51,7 %
    ];
    const res = selectCriticalCycle(
      [
        makeCycle('Mineur', 3000, 10000, 'Mineur'),
        makeCycle('Majeur', 16000, 0, 'Majeur'),
        makeCycle('Overhaul', 24000, 0, 'Overhaul'),
      ],
      12400,
      0,
      'GTG'
    )!;
    expect(res.critical.jours).toBeNull();
    expect(res.critical.marge).toBeNull();
    expect(res.critical.label).toBe('Mineur');
    expect(res.critical.pct).toBeCloseTo(80, 2);
  });

  it('calcule correctement le repère de début de préavis (preavisStartPct)', () => {
    // intervalle 24 000 h, conso 20 h/j, préavis 45 j = 900 h -> début préavis à (24000 - 900)/24000 = 96,25 %
    const ev = evaluateCycle(makeCycle('Overhaul', 24000, 0), 20000, 20, 'GTG');
    expect(ev.preavisStartPct).toBeCloseTo(96.25, 2);
    // consoParJour = 0 -> pas de repère
    const evNoConso = evaluateCycle(makeCycle('Overhaul', 24000, 0), 20000, 0, 'GTG');
    expect(evNoConso.preavisStartPct).toBeNull();
  });

  it('s’intègre avec les équipements réels du seed NOCIBE (GTG, SDMO, LO, CENT, COMP)', () => {
    const seed = createSeedData();

    // GTG 2 : Overhaul 24k dépassé (78 496 / base 48 000 => cible 72 000 => 127 %)
    const gtg2 = seed.equipments.find((e) => e.id === 'gtg_2')!;
    const cGtg2 = computeCriticalEquipmentCycle(gtg2, seed.profile.lastReadingDate)!;
    expect(cGtg2.equipType).toBe('GTG');
    expect(cGtg2.critical.label).toBe('Overhaul');
    expect(cGtg2.critical.isOverdue).toBe(true);
    expect(cGtg2.critical.restant).toBe(-6496);

    // GTG 3 : Révision 12k (Majeur) dépassée (81 029 / base 68 287 => cible 80 287 => -742 h)
    const gtg3 = seed.equipments.find((e) => e.id === 'gtg_3')!;
    const cGtg3 = computeCriticalEquipmentCycle(gtg3, seed.profile.lastReadingDate)!;
    expect(cGtg3.critical.label).toBe('Majeur');
    expect(cGtg3.critical.isOverdue).toBe(true);
    expect(cGtg3.critical.restant).toBe(-742);

    // SDMO 2 : Révision 8k (Majeur) à 87 %, Overhaul 16k à 44 % -> Majeur retenu
    const sdmo2 = seed.equipments.find((e) => e.id === 'sdmo_2')!;
    const cSdmo2 = computeCriticalEquipmentCycle(sdmo2, seed.profile.lastReadingDate)!;
    expect(cSdmo2.equipType).toBe('SDMO');
    expect(cSdmo2.critical.label).toBe('Majeur');
    expect(cSdmo2.critical.restant).toBe(1033);
    expect(cSdmo2.allCycles.length).toBeGreaterThanOrEqual(2);

    // Résolution des types métiers demandés
    expect(resolveEquipmentTypeKey(seed.equipments.find((e) => e.id === 'hfo_2')!)).toBe('HFO');
    expect(resolveEquipmentTypeKey(seed.equipments.find((e) => e.id === 'lo_3')!)).toBe('LO');
    expect(resolveEquipmentTypeKey(seed.equipments.find((e) => e.id === 'cent_2')!)).toBe('CENT');
    expect(resolveEquipmentTypeKey(seed.equipments.find((e) => e.id === 'comp_7b')!)).toBe('COMP');

    // Équipement sans compteur : null
    const fcm1 = seed.equipments.find((e) => e.id === 'fcm_1')!;
    expect(computeCriticalEquipmentCycle(fcm1, seed.profile.lastReadingDate)).toBeNull();
  });

  it('GTG : inclut les cycles intermédiaires 6 000 h et 18 000 h avec préavis dédié (7 j) et ancrage exact', () => {
    const seed = createSeedData();
    const gtgBase = seed.equipments.find((e) => e.id === 'gtg_1')!;

    // Zone 3 000–6 000 h : base 76 500, dernier Mineur fait à 79 500, compteur à 80 500
    const gtgAt4k = {
      ...gtgBase,
      status: 'M' as const,
      revisionEndMonth: '',
      lastMajorHours: 76500,
      lastMaintenanceCounterHours: 79500,
      lastMaintenanceGamme: 'Entretien 3 000 h (Mineur)',
      currentHours: 80500,
    };
    const res4k = computeCriticalEquipmentCycle(gtgAt4k, seed.profile.lastReadingDate)!;
    expect(res4k.allCycles.map((c) => [c.label, c.intervalle, c.targetCounterHours, c.preavisJours])).toEqual([
      ['Intermédiaire', 6000, 82500, 7],
      ['Majeur', 12000, 88500, 14],
      ['Overhaul', 24000, 100500, 45],
    ]);
    expect(res4k.critical.label).toBe('Intermédiaire');

    // Zone 15 000–18 000 h (après Révision 12k acquittée) : 18k mesuré depuis 88 500 => intervalle 6 000 h
    const gtgAt16k = {
      ...gtgBase,
      status: 'M' as const,
      revisionEndMonth: '',
      lastMajorHours: 76500,
      lastMaintenanceCounterHours: 91500,
      lastMaintenanceGamme: 'Entretien 3 000 h (Mineur)',
      currentHours: 92500,
    };
    const res16k = computeCriticalEquipmentCycle(gtgAt16k, seed.profile.lastReadingDate)!;
    expect(res16k.allCycles.map((c) => [c.label, c.intervalle, c.targetCounterHours, c.derniere])).toEqual([
      ['Intermédiaire', 6000, 94500, 88500],
      ['Overhaul', 24000, 100500, 76500],
    ]);
    expect(res16k.critical.label).toBe('Intermédiaire');
  });

  it('formate proprement les jours et marges de préavis', () => {
    expect(formatDaysLabel(null)).toBe('—');
    expect(formatDaysLabel(0)).toBe('Immédiat');
    expect(formatDaysLabel(-5)).toBe('Immédiat');
    expect(formatDaysLabel(0.4)).toBe('< 1 j');
    expect(formatDaysLabel(12.3)).toBe('12 j');

    expect(formatMarginLabel(null)).toBe('—');
    expect(formatMarginLabel(14.2)).toBe('+14 j');
    expect(formatMarginLabel(0)).toBe('0 j');
    expect(formatMarginLabel(-6.4)).toBe('-6 j');
  });
});
