import { describe, expect, it } from 'vitest';
import { createSeedData } from '../../data/seedData';
import { Equipment, MaintenanceOverride } from '../../types/nocibe';
import {
  buildCustomTiersFromLegacyIntervals,
  buildPlanningMatrix,
  compareMilestonesByCriticality,
  computeCriticalitySummary,
  computeEquipmentMilestone,
  computeFamilyAvailability,
  computeMilestones,
  computeOverhaulMilestone,
  formatRemainingHoursLabel,
  getDateBadgeClass,
  getDefaultMaintenanceTiers,
  getEffectiveMaintenanceTiers,
  getUrgencyBadgeClass,
  getUrgencyPriorityRank,
  parseReadingYearMonth,
  recordCompletedMaintenance,
  URGENCY_FILTER_OPTIONS,
  URGENCY_LABELS,
} from '../scheduleEngine';

function makeBaseEquipment(overrides: Partial<Equipment> = {}): Equipment {
  return {
    id: 'test_eq',
    orderNumber: 1,
    code: 'TEST 1',
    name: 'Test Equipment',
    category: 'GTG',
    status: 'M',
    currentHours: 0,
    previousHours: 0,
    hasHourCounter: true,
    fixedCounter: false,
    monthlyAvgHours: 750,
    lastMajorHours: 0,
    defectText: 'RAS',
    solutionText: '',
    observationText: 'En marche',
    revisionEndMonth: '',
    linkedOrderRef: '',
    includeInPlanning: true,
    minorIntervalHours: 3000,
    intermediateIntervalHours: 6000,
    majorIntervalHours: 12000,
    ...overrides,
  };
}

describe('scheduleEngine', () => {
  describe('getDefaultMaintenanceTiers & cycles constructeurs', () => {
    it('retourne les 8 paliers officiels GTG (cycle Overhaul 24k : 3k / 6k / 9k / 12k puis reprise 3k..9k et Overhaul 24k)', () => {
      const tiers = getDefaultMaintenanceTiers({
        id: 'gtg_1',
        code: 'GTG 1',
        category: 'GTG',
      });
      expect(tiers.map((t) => [t.intervalHours, t.gammeLabel, t.tierType])).toEqual([
        [3000, 'Entretien 3 000 h (Mineur)', 'MINOR'],
        [6000, 'Entretien 6 000 h (Intermédiaire)', 'INTERMEDIATE'],
        [9000, 'Entretien 9 000 h (Mineur)', 'MINOR'],
        [12000, 'Révision 12 000 h (Majeur)', 'MAJOR'],
        [15000, 'Entretien 3 000 h (Mineur)', 'MINOR'],
        [18000, 'Entretien 6 000 h (Intermédiaire)', 'INTERMEDIATE'],
        [21000, 'Entretien 9 000 h (Mineur)', 'MINOR'],
        [24000, 'Overhaul 24 000 h (Majeur)', 'MAJOR'],
      ]);
    });

    it('retourne les 4 paliers officiels HFO Separator (3k / 6k / 9k / 12k) malgré category AUXILIARY', () => {
      const tiers = getDefaultMaintenanceTiers({
        id: 'hfo_2',
        code: 'HFO 2',
        name: 'HFO Separator 2 (Alfa Laval)',
        category: 'AUXILIARY',
      });
      expect(tiers.map((t) => t.intervalHours)).toEqual([3000, 6000, 9000, 12000]);
      expect(tiers[3].gammeLabel).toBe('Révision 12 000 h (Majeur)');
    });

    it('retourne les 6 paliers officiels SDMO (cycle Overhaul 16k : 2k / 4k / 8k puis reprise 2k / 4k et Overhaul 16k)', () => {
      const tiers = getDefaultMaintenanceTiers({
        id: 'sdmo_1',
        code: 'SDMO 1',
        category: 'SDMO',
      });
      expect(tiers.map((t) => [t.intervalHours, t.gammeLabel, t.tierType])).toEqual([
        [2000, 'Entretien 2 000 h (Mineur)', 'MINOR'],
        [4000, 'Entretien 4 000 h (Intermédiaire)', 'INTERMEDIATE'],
        [8000, 'Révision 8 000 h (Majeur)', 'MAJOR'],
        [10000, 'Entretien 2 000 h (Mineur)', 'MINOR'],
        [12000, 'Entretien 4 000 h (Intermédiaire)', 'INTERMEDIATE'],
        [16000, 'Overhaul 16 000 h (Majeur)', 'MAJOR'],
      ]);
    });

    it('non-régression : seuls GTG (24k) et SDMO (16k) ont un cycle Overhaul, tous les autres équipements sont inchangés', () => {
      const seed = createSeedData();
      const expectedMajor = (e: Equipment): number => {
        if (e.category === 'GTG') return 24000;
        if (e.category === 'SDMO') return 16000;
        if (e.category === 'TURBO') return 48000;
        if (e.id === 'hfo_1' || e.id === 'hfo_2') return 12000;
        return 8000;
      };
      for (const e of seed.equipments) {
        expect(e.majorIntervalHours, e.id).toBe(expectedMajor(e));
        const last = getEffectiveMaintenanceTiers(e).slice(-1)[0].intervalHours;
        expect(last, e.id).toBe(expectedMajor(e));
      }
    });

    it('retourne les 4 paliers officiels Turbos GTG (12k / 24k / 36k / 48k)', () => {
      const tiers = getDefaultMaintenanceTiers({
        id: 'turbo_gtg_1',
        code: 'TURBO GTG 1',
        category: 'TURBO',
      });
      expect(tiers.map((t) => [t.intervalHours, t.gammeLabel, t.tierType])).toEqual([
        [12000, 'Entretien 12 000 h', 'MINOR'],
        [24000, 'Entretien 12 000 h', 'INTERMEDIATE'],
        [36000, 'Entretien 12 000 h', 'INTERMEDIATE'],
        [48000, 'Remplacement cartouche 48 000 h', 'MAJOR'],
      ]);
    });

    it('retourne 2k / 4k / 8k pour LO, Centrifugeuses, Compresseurs et Divers', () => {
      for (const sample of [
        { id: 'lo_3', code: 'LO 3', category: 'AUXILIARY' as const },
        { id: 'cent_2', code: 'CENT 2', category: 'AUXILIARY' as const },
        { id: 'comp_7b', code: 'COMP 7B', category: 'COMPRESSOR' as const },
        { id: 'karcher', code: 'KARCHER', category: 'OTHER' as const },
      ]) {
        const tiers = getDefaultMaintenanceTiers(sample);
        expect(tiers.map((t) => t.intervalHours)).toEqual([2000, 4000, 8000]);
      }
    });
  });

  describe('computeEquipmentMilestone & calcul depuis lastMajorHours', () => {
    it('calcule les paliers successifs GTG depuis lastMajorHours (3k -> 6k -> 9k -> 12k)', () => {
      const base = makeBaseEquipment({
        id: 'gtg_1',
        code: 'GTG 1',
        category: 'GTG',
        lastMajorHours: 76500,
      });

      const m3k = computeEquipmentMilestone({ ...base, currentHours: 78000 }, '26/11/2026');
      expect(m3k.gammeLabel).toBe('Entretien 3 000 h (Mineur)');
      expect(m3k.targetCounterHours).toBe(79500);
      expect(m3k.remainingHours).toBe(1500);
      expect(m3k.occurrenceNumber).toBe(1);
      expect(m3k.occurrenceLabel).toBe('1re Maint.');

      // Sans acquittement à 80 000 h (+500 h après 79 500 h), le palier 3 000 h reste en retard
      const m3kOverdue = computeEquipmentMilestone({ ...base, currentHours: 80000 }, '26/11/2026');
      expect(m3kOverdue.gammeLabel).toBe('Entretien 3 000 h (Mineur)');
      expect(m3kOverdue.urgency).toBe('OVERDUE');

      const m6k = computeEquipmentMilestone(
        {
          ...base,
          currentHours: 80000,
          lastMaintenanceGamme: 'Entretien 3 000 h (Mineur)',
          lastMaintenanceCounterHours: 79500,
        },
        '26/11/2026'
      );
      expect(m6k.gammeLabel).toBe('Entretien 6 000 h (Intermédiaire)');
      expect(m6k.targetCounterHours).toBe(82500);
      expect(m6k.remainingHours).toBe(2500);

      const m9k = computeEquipmentMilestone(
        {
          ...base,
          currentHours: 83000,
          lastMaintenanceGamme: 'Entretien 6 000 h (Intermédiaire)',
          lastMaintenanceCounterHours: 82500,
        },
        '26/11/2026'
      );
      expect(m9k.gammeLabel).toBe('Entretien 9 000 h (Mineur)');
      expect(m9k.targetCounterHours).toBe(85500);

      const m12k = computeEquipmentMilestone(
        {
          ...base,
          currentHours: 86000,
          lastMaintenanceGamme: 'Entretien 9 000 h (Mineur)',
          lastMaintenanceCounterHours: 85500,
        },
        '26/11/2026'
      );
      expect(m12k.gammeLabel).toBe('Révision 12 000 h (Majeur)');
      expect(m12k.targetCounterHours).toBe(88500);
      expect(m12k.tierType).toBe('MAJOR');
    });

    it('détecte le dépassement du cycle majeur (GTG 3 à 81 029 h depuis 68 287 h)', () => {
      const seed = createSeedData();
      const gtg3 = seed.equipments.find((e) => e.id === 'gtg_3')!;
      const m = computeEquipmentMilestone(gtg3, seed.profile.lastReadingDate);

      expect(m.gammeLabel).toBe('Révision 12 000 h (Majeur)');
      expect(m.targetCounterHours).toBe(80287);
      expect(m.remainingHours).toBe(-742);
      expect(m.urgency).toBe('OVERDUE');
      expect(m.estimatedMonthLabel).toBe('Immédiat');
      expect(m.estimatedDate).toBe('Immédiat');
    });

    it('détecte le dépassement récent du palier 12 000 h sur TURBO GTG 3', () => {
      const seed = createSeedData();
      const turbo3 = seed.equipments.find((e) => e.id === 'turbo_gtg_3')!;
      const m = computeEquipmentMilestone(turbo3, seed.profile.lastReadingDate);

      expect(m.gammeLabel).toBe('Entretien 12 000 h');
      expect(m.targetCounterHours).toBe(80287);
      expect(m.remainingHours).toBe(-742);
      expect(m.urgency).toBe('OVERDUE');
      expect(m.occurrenceNumber).toBe(1);
    });

    it('continue de compter le dépassement sur TURBO GTG 2 (78 496 h / 63 026 h) sans sauter à 24 000 h', () => {
      const seed = createSeedData();
      const turbo2 = seed.equipments.find((e) => e.id === 'turbo_gtg_2')!;
      const m = computeEquipmentMilestone(turbo2, seed.profile.lastReadingDate);

      expect(m.gammeLabel).toBe('Entretien 12 000 h');
      expect(m.targetCounterHours).toBe(75026);
      expect(m.remainingHours).toBe(-3470);
      expect(m.urgency).toBe('OVERDUE');
    });

    it('continue de compter le dépassement sur GTG au-delà de 1 000 h sur le palier 12 000 h', () => {
      const gtg = makeBaseEquipment({
        id: 'gtg_test',
        code: 'GTG TEST',
        category: 'GTG',
        currentHours: 75000,
        lastMajorHours: 60000,
        lastMaintenanceCounterHours: 60000,
      });
      const m = computeEquipmentMilestone(gtg, '26/11/2026');

      expect(m.gammeLabel).toBe('Révision 12 000 h (Majeur)');
      expect(m.targetCounterHours).toBe(72000);
      expect(m.remainingHours).toBe(-3000);
      expect(m.urgency).toBe('OVERDUE');
    });

    it('gère les équipements avec lastMajorHours = 0 et compteur multi-cycles (HFO 2)', () => {
      const seed = createSeedData();
      const hfo2 = seed.equipments.find((e) => e.id === 'hfo_2')!;
      const m = computeEquipmentMilestone(hfo2, seed.profile.lastReadingDate);

      expect(m.gammeLabel).toBe('Révision 12 000 h (Majeur)');
      expect(m.targetCounterHours).toBe(36000);
      expect(m.remainingHours).toBe(1068);
      expect(m.occurrenceNumber).toBe(3);
      expect(m.occurrenceLabel).toBe('3e Maint.');
      expect(m.urgency).toBe('OK');
    });

    it('gère hasHourCounter = false (NO_COUNTER), fixedCounter = true et status = A', () => {
      const seed = createSeedData();
      const fcm1 = seed.equipments.find((e) => e.id === 'fcm_1')!;
      const mFcm = computeEquipmentMilestone(fcm1, seed.profile.lastReadingDate);
      expect(mFcm.urgency).toBe('NO_COUNTER');
      expect(mFcm.gammeLabel).toBe('Maintenance périodique (sans compteur)');
      expect(mFcm.estimatedMonthLabel).toBe('—');

      const hfo1 = seed.equipments.find((e) => e.id === 'hfo_1')!;
      const mHfo1 = computeEquipmentMilestone(hfo1, seed.profile.lastReadingDate);
      expect(mHfo1.estimatedMonthLabel).toBe('—');
      expect(mHfo1.estimatedDate).toBe('—');

      const sdmo4 = seed.equipments.find((e) => e.id === 'sdmo_4')!;
      const mSdmo4 = computeEquipmentMilestone(sdmo4, seed.profile.lastReadingDate);
      expect(mSdmo4.urgency).toBe('OUT_OF_SERVICE');

      const gtg1 = seed.equipments.find((e) => e.id === 'gtg_1')!;
      const mGtg1 = computeEquipmentMilestone(gtg1, seed.profile.lastReadingDate);
      expect(mGtg1.urgency).toBe('REVISION');

      // GTG 2 tourne : Overhaul 24k (base 48 000 h → 72 000 h) en retard jusqu'à la révision de mi-janv. 2027
      const gtg2 = seed.equipments.find((e) => e.id === 'gtg_2')!;
      const mGtg2 = computeEquipmentMilestone(gtg2, seed.profile.lastReadingDate);
      expect(mGtg2.urgency).toBe('OVERDUE');
      expect(mGtg2.targetCounterHours).toBe(72000);

      expect(computeMilestones(seed.equipments, seed.profile.lastReadingDate).length).toBe(28);
      expect(
        computeMilestones(seed.equipments, seed.profile.lastReadingDate, {
          includeNoCounter: true,
        }).length
      ).toBe(37);
    });
  });

  describe('Paliers configurables individuellement par équipement', () => {
    it('recalcule uniquement l’équipement modifié sans affecter les autres de la même famille', () => {
      const seed = createSeedData();
      const gtg1 = seed.equipments.find((e) => e.id === 'gtg_1')!;
      const turbo1 = seed.equipments.find((e) => e.id === 'turbo_gtg_1')!;

      const customGtg1: Equipment = {
        ...gtg1,
        currentHours: 78000,
        maintenanceTiers: [
          {
            id: 'custom_2500',
            intervalHours: 2500,
            gammeLabel: 'Entretien spécial 2 500 h (Mineur)',
            tierType: 'MINOR',
          },
          {
            id: 'custom_5000',
            intervalHours: 5000,
            gammeLabel: 'Entretien spécial 5 000 h (Intermédiaire)',
            tierType: 'INTERMEDIATE',
          },
          {
            id: 'custom_10000',
            intervalHours: 10000,
            gammeLabel: 'Révision spéciale 10 000 h (Majeur)',
            tierType: 'MAJOR',
          },
        ],
      };

      const mCustom = computeEquipmentMilestone(customGtg1, seed.profile.lastReadingDate);
      expect(mCustom.gammeLabel).toBe('Entretien spécial 2 500 h (Mineur)');
      expect(mCustom.targetCounterHours).toBe(79192);
      expect(mCustom.remainingHours).toBe(1192);

      // Un autre équipement de la famille GTG garde ses paliers par défaut
      const gtgOther = seed.equipments.find((e) => e.id === 'gtg_3')!;
      expect(getEffectiveMaintenanceTiers(gtgOther).map((t) => t.intervalHours)).toEqual([
        3000,
        6000,
        9000,
        12000,
        15000,
        18000,
        21000,
        24000,
      ]);
      expect(getEffectiveMaintenanceTiers(turbo1).map((t) => t.intervalHours)).toEqual([
        12000,
        24000,
        36000,
        48000,
      ]);
    });
  });

  describe('Compteur d’occurrences & séparation stricte gamme vs cumul', () => {
    it('compte les occurrences par palier/type (1re, 2e, 3e pour Entretien 12 000 h Turbo)', () => {
      const turboBase = makeBaseEquipment({
        id: 'turbo_gtg_1',
        code: 'TURBO GTG 1',
        category: 'TURBO',
        lastMajorHours: 50000,
        minorIntervalHours: 12000,
        intermediateIntervalHours: 24000,
        majorIntervalHours: 48000,
      });

      const occ1 = computeEquipmentMilestone({ ...turboBase, currentHours: 55000 }, '26/11/2026');
      expect(occ1.gammeLabel).toBe('Entretien 12 000 h');
      expect(occ1.occurrenceNumber).toBe(1);
      expect(occ1.occurrenceLabel).toBe('1re Maint.');
      expect(occ1.targetCounterHours).toBe(62000);

      const occ2 = computeEquipmentMilestone(
        { ...turboBase, currentHours: 64000, lastMaintenanceCounterHours: 62000 },
        '26/11/2026'
      );
      expect(occ2.gammeLabel).toBe('Entretien 12 000 h');
      expect(occ2.occurrenceNumber).toBe(2);
      expect(occ2.occurrenceLabel).toBe('2e Maint.');
      expect(occ2.targetCounterHours).toBe(74000);

      const occ3 = computeEquipmentMilestone(
        { ...turboBase, currentHours: 76000, lastMaintenanceCounterHours: 74000 },
        '26/11/2026'
      );
      expect(occ3.gammeLabel).toBe('Entretien 12 000 h');
      expect(occ3.occurrenceNumber).toBe(3);
      expect(occ3.occurrenceLabel).toBe('3e Maint.');
      expect(occ3.targetCounterHours).toBe(86000);

      const occCartouche = computeEquipmentMilestone(
        { ...turboBase, currentHours: 90000, lastMaintenanceCounterHours: 86000 },
        '26/11/2026'
      );
      expect(occCartouche.gammeLabel).toBe('Remplacement cartouche 48 000 h');
      expect(occCartouche.occurrenceNumber).toBe(1);
      expect(occCartouche.occurrenceLabel).toBe('1re Maint.');
      expect(occCartouche.targetCounterHours).toBe(98000);
    });

    it('garantit sur les 37 équipements qu’aucun compteur brut n’est utilisé comme nom de maintenance', () => {
      const seed = createSeedData();
      const allMilestones = computeMilestones(seed.equipments, seed.profile.lastReadingDate, {
        includeNoCounter: true,
      });

      expect(allMilestones).toHaveLength(37);
      for (const m of allMilestones) {
        expect(m.gammeLabel).not.toMatch(/^\d+\s*k$/i);
        expect(m.milestoneLabel.startsWith(m.gammeLabel)).toBe(true);
        if (m.equipment.hasHourCounter) {
          expect(m.milestoneLabel).toContain('Compteur cible :');
          expect(m.gammeLabel).not.toContain(String(m.targetCounterHours));
        }
      }
    });
  });

  describe('buildPlanningMatrix', () => {
    it('projette les échéances futures avec gamme explicite, compteur cible et infobulle détaillée', () => {
      const gtg1 = makeBaseEquipment({
        id: 'gtg_1',
        code: 'GTG 1',
        name: 'HYUNDAI N°1',
        category: 'GTG',
        currentHours: 76692,
        lastMajorHours: 76500,
        monthlyAvgHours: 750,
      });

      const rows = buildPlanningMatrix([gtg1], [], 2026, 2027, '26/11/2026');
      expect(rows).toHaveLength(1);

      const nonEmptyCells = Object.values(rows[0].cells).filter((c) => c.label !== '—');
      expect(nonEmptyCells.length).toBeGreaterThanOrEqual(3);

      const firstCell = nonEmptyCells[0];
      expect(firstCell.gammeLabel).toBe('Entretien 3 000 h (Mineur)');
      expect(firstCell.label).toBe('Entretien 3 000 h (Mineur)');
      expect(firstCell.subLabel).toContain('Compteur cible :');
      expect(firstCell.targetCounterHours).toBe(79500);
      expect(firstCell.occurrenceNumber).toBe(1);
      expect(firstCell.occurrenceLabel).toBe('1re Maint.');
      expect(firstCell.tooltipText).toContain('Entretien 3 000 h (Mineur)');
      expect(firstCell.tooltipText).toContain('Compteur cible :');
      expect(firstCell.isOverride).toBe(false);
      expect(firstCell.isManualOverride).toBe(false);
    });

    it('gère la collision mensuelle avec priorité OVERDUE > MAJOR > INTERMEDIATE > MINOR et mention en infobulle', () => {
      const highRateGtg = makeBaseEquipment({
        id: 'gtg_fast',
        code: 'GTG FAST',
        category: 'GTG',
        currentHours: 0,
        lastMajorHours: 0,
        monthlyAvgHours: 12000, // 3k, 6k, 9k, 12k tombent tous dans le même mois
      });

      const rows = buildPlanningMatrix([highRateGtg], [], 2026, 2026, '26/11/2026');
      const novCell = rows[0].cells['2026_11'];

      expect(novCell.cellType).toBe('MAJOR');
      expect(novCell.gammeLabel).toBe('Révision 12 000 h (Majeur)');
      expect(novCell.tooltipText).toContain('autres paliers');
      expect(novCell.tooltipText).toContain('Entretien 3 000 h (Mineur)');
    });

    it('préserve les overrides et exclut tout libellé opaque (81k) sur les données initiales', () => {
      const seed = createSeedData();
      const rows = buildPlanningMatrix(
        seed.equipments,
        seed.overrides,
        seed.profile.planningStartYear,
        seed.profile.planningEndYear,
        seed.profile.lastReadingDate
      );

      const gtg3Row = rows.find((r) => r.rowKey === 'gtg_3')!;
      expect(gtg3Row.cells['2026_11'].cellType).toBe('OVERDUE');
      expect(gtg3Row.cells['2026_12'].isOverride).toBe(true);
      expect(gtg3Row.cells['2026_12'].isManualOverride).toBe(true);
      expect(gtg3Row.cells['2026_12'].label).toBe('Révision 12 000 h (Majeur)');
      expect(gtg3Row.cells['2026_12'].label).not.toBe('81k');

      for (const row of rows) {
        for (const cell of Object.values(row.cells)) {
          expect(cell.label).not.toMatch(/^\d+k$/i);
        }
      }

      const customOv: MaintenanceOverride = {
        id: 'gtg_1_2027_3',
        equipmentKey: 'gtg_1',
        year: 2027,
        month: 3,
        label: 'Entretien 3 000 h (Mineur)',
        gammeLabel: 'Entretien 3 000 h (Mineur)',
        occurrenceNumber: 2,
        targetCounterHours: 84000,
        cellType: 'DONE',
        note: 'Exécuté',
      };
      const rowsWithOv = buildPlanningMatrix(
        seed.equipments,
        [customOv],
        2026,
        2027,
        seed.profile.lastReadingDate
      );
      const gtg1Mars = rowsWithOv.find((r) => r.rowKey === 'gtg_1')!.cells['2027_3'];
      expect(gtg1Mars.isOverride).toBe(true);
      expect(gtg1Mars.tooltipText).toContain('Entretien 3 000 h (Mineur)');
      expect(gtg1Mars.tooltipText).not.toContain('2e Entretien 3 000 h (Mineur)');
      expect(gtg1Mars.tooltipText).toContain('Compteur cible :');
    });
  });

  describe('computeFamilyAvailability', () => {
    it('agrège la disponibilité des 6 familles sur les 37 équipements sans cumul inter-groupes', () => {
      const seed = createSeedData();
      const summary = computeFamilyAvailability(seed.equipments);

      expect(summary.map((f) => f.categoryKey)).toEqual([
        'GTG',
        'SDMO',
        'TURBO',
        'HFO_LO_FCM_CENT',
        'COMPRESSOR',
        'OTHER',
      ]);

      const totalCount = summary.reduce((acc, f) => acc + f.totalCount, 0);
      expect(totalCount).toBe(37);

      const gtg = summary.find((f) => f.categoryKey === 'GTG')!;
      expect(gtg.summaryText).toBe('3 / 4 GTG en marche');

      const sdmo = summary.find((f) => f.categoryKey === 'SDMO')!;
      expect(sdmo.summaryText).toBe('7 / 8 SDMO en marche');

      const turbo = summary.find((f) => f.categoryKey === 'TURBO')!;
      expect(turbo.summaryText).toBe('3 / 4 Turbos GTG en marche');
    });
  });

  describe('recordCompletedMaintenance', () => {
    it('préserve lastMajorHours sur MINOR/INTERMEDIATE et fait avancer au palier suivant', () => {
      const gtg1 = makeBaseEquipment({
        id: 'gtg_1',
        code: 'GTG 1',
        category: 'GTG',
        currentHours: 79400,
        lastMajorHours: 76500,
      });

      const updated = recordCompletedMaintenance(gtg1, {
        tierType: 'MINOR',
        gammeLabel: 'Entretien 3 000 h (Mineur)',
        maintenanceDate: '05/03/2027',
        counterHours: 79400,
      });

      expect(updated.lastMajorHours).toBe(76500);
      expect(updated.lastMaintenanceGamme).toBe('Entretien 3 000 h (Mineur)');
      expect(updated.lastMaintenanceCounterHours).toBe(79400);
      expect(updated.lastMaintenanceDate).toBe('05/03/2027');

      const nextMilestone = computeEquipmentMilestone(
        { ...updated, currentHours: 79600 },
        '15/03/2027'
      );
      expect(nextMilestone.gammeLabel).toBe('Entretien 6 000 h (Intermédiaire)');
      expect(nextMilestone.targetCounterHours).toBe(82500);
    });

    it('la révision 12k d’un GTG (Majeur intermédiaire) ne réinitialise pas le cycle 24k', () => {
      const gtg3 = makeBaseEquipment({
        id: 'gtg_3',
        code: 'GTG 3',
        category: 'GTG',
        currentHours: 81029,
        lastMajorHours: 68287,
        revisionEndMonth: '2026-12',
      });

      const after12k = recordCompletedMaintenance(gtg3, {
        tierType: 'MAJOR',
        gammeLabel: 'Révision 12 000 h (Majeur)',
        maintenanceDate: '15/12/2026',
        counterHours: 81029,
      });

      expect(after12k.lastMajorHours).toBe(68287);
      expect(after12k.revisionEndMonth).toBe('');
      expect(after12k.lastMaintenanceGamme).toBe('Révision 12 000 h (Majeur)');
      expect(after12k.lastMaintenanceCounterHours).toBe(81029);

      // Reprise à 3k dans le même cycle : cible 68 287 + 15 000, Overhaul toujours à 92 287 h
      const next = computeEquipmentMilestone({ ...after12k, currentHours: 82000 }, '01/02/2027');
      expect(next.gammeLabel).toBe('Entretien 3 000 h (Mineur)');
      expect(next.targetCounterHours).toBe(83287);
      const oh = computeOverhaulMilestone({ ...after12k, currentHours: 82000 }, '01/02/2027');
      expect(oh!.targetCounterHours).toBe(92287);
    });

    it('l’Overhaul 24k (fin de cycle) réinitialise lastMajorHours et repart au palier 3k', () => {
      const gtg3 = makeBaseEquipment({
        id: 'gtg_3',
        code: 'GTG 3',
        category: 'GTG',
        currentHours: 92300,
        lastMajorHours: 68287,
        revisionEndMonth: '2027-06',
      });

      const afterMajor = recordCompletedMaintenance(gtg3, {
        tierType: 'MAJOR',
        gammeLabel: 'Overhaul 24 000 h (Majeur)',
        maintenanceDate: '15/06/2027',
        counterHours: 92300,
      });

      expect(afterMajor.lastMajorHours).toBe(92300);
      expect(afterMajor.revisionEndMonth).toBe('');
      expect(afterMajor.lastMaintenanceGamme).toBe('Overhaul 24 000 h (Majeur)');

      const nextCycle3k = computeEquipmentMilestone(
        { ...afterMajor, currentHours: 93000 },
        '01/07/2027'
      );
      expect(nextCycle3k.gammeLabel).toBe('Entretien 3 000 h (Mineur)');
      expect(nextCycle3k.targetCounterHours).toBe(95300);
    });

    it('SDMO : la révision 8k ne réinitialise pas, l’Overhaul 16k oui', () => {
      const sdmo = makeBaseEquipment({
        id: 'sdmo_1',
        code: 'SDMO 1',
        category: 'SDMO',
        currentHours: 29300,
        lastMajorHours: 21203,
        minorIntervalHours: 2000,
        intermediateIntervalHours: 4000,
        majorIntervalHours: 16000,
      });
      const after8k = recordCompletedMaintenance(sdmo, {
        tierType: 'MAJOR',
        gammeLabel: 'Révision 8 000 h (Majeur)',
        maintenanceDate: '01/03/2027',
        counterHours: 29300,
      });
      expect(after8k.lastMajorHours).toBe(21203);
      const after16k = recordCompletedMaintenance(
        { ...sdmo, currentHours: 37300 },
        {
          tierType: 'MAJOR',
          gammeLabel: 'Overhaul 16 000 h (Majeur)',
          maintenanceDate: '01/03/2028',
          counterHours: 37300,
        }
      );
      expect(after16k.lastMajorHours).toBe(37300);
    });

    it('protège baseCountBeforeLastMajor contre les clés Object.prototype (constructor / toString)', () => {
      const eqWithConstructorTier = makeBaseEquipment({
        id: 'gtg_proto',
        code: 'GTG PROTO',
        category: 'GTG',
        currentHours: 77000,
        lastMajorHours: 76500,
        baseCountBeforeLastMajor: {},
        maintenanceTiers: [
          {
            id: 'w1',
            intervalHours: 3000,
            gammeLabel: 'constructor',
            tierType: 'MINOR',
          },
          {
            id: 'w2',
            intervalHours: 12000,
            gammeLabel: 'Révision 12 000 h (Majeur)',
            tierType: 'MAJOR',
          },
        ],
      });

      const m = computeEquipmentMilestone(eqWithConstructorTier, '26/11/2026');
      expect(typeof m.occurrenceNumber).toBe('number');
      expect(m.occurrenceNumber).toBe(1);
      expect(m.occurrenceLabel).toBe('1re Maint.');

      const afterMajor = recordCompletedMaintenance(
        { ...eqWithConstructorTier, currentHours: 88500 },
        {
          tierType: 'MAJOR',
          gammeLabel: 'Révision 12 000 h (Majeur)',
          maintenanceDate: '10/06/2027',
          counterHours: 88500,
        }
      );
      const nextAfterMajor = computeEquipmentMilestone(
        { ...afterMajor, currentHours: 89000 },
        '01/07/2027'
      );
      expect(nextAfterMajor.occurrenceNumber).toBe(2);
      expect(nextAfterMajor.occurrenceLabel).toBe('2e Maint.');
    });
  });

  describe('Cas limites métier & robustesse', () => {
    it('buildCustomTiersFromLegacyIntervals garantit un palier MAJOR même avec intervalles inversés', () => {
      const tiers = buildCustomTiersFromLegacyIntervals({
        id: 'sdmo_inv',
        code: 'SDMO INV',
        category: 'SDMO',
        minorIntervalHours: 5000,
        intermediateIntervalHours: 4000,
        majorIntervalHours: 3000,
      });
      expect(tiers).toHaveLength(1);
      expect(tiers[0].intervalHours).toBe(5000);
      expect(tiers[0].tierType).toBe('MAJOR');
      expect(tiers[0].gammeLabel).toMatch(/^Révision 5[\s\u202f\u00a0]000 h \(Majeur\)$/);
    });

    it('getEffectiveMaintenanceTiers assainit un tierType invalide en mémoire', () => {
      const eq = makeBaseEquipment({
        maintenanceTiers: [
          {
            id: 't_bad',
            intervalHours: 2500,
            gammeLabel: 'Entretien 2 500 h',
            tierType: 'BOGUS' as never,
          },
        ],
      });
      const tiers = getEffectiveMaintenanceTiers(eq);
      expect(tiers).toHaveLength(1);
      expect(tiers[0].tierType).toBe('MINOR');
    });

    it('ne retourne pas Immédiat sur compteur figé ou arrêt en révision (GTG 1 en Overhaul)', () => {
      const seed = createSeedData();
      const cent1 = seed.equipments.find((e) => e.id === 'cent_1')!;
      const mCent1 = computeEquipmentMilestone(cent1, seed.profile.lastReadingDate);
      expect(mCent1.remainingHours).toBeLessThan(0);
      expect(mCent1.estimatedMonthLabel).toBe('—');
      expect(mCent1.estimatedDate).toBe('—');

      const gtg1 = seed.equipments.find((e) => e.id === 'gtg_1')!;
      const mGtg1 = computeEquipmentMilestone(gtg1, seed.profile.lastReadingDate);
      expect(mGtg1.urgency).toBe('REVISION');
      expect(mGtg1.estimatedMonthLabel).toBe('—');
      expect(mGtg1.estimatedDate).toBe('—');

      const rows = buildPlanningMatrix(
        [gtg1],
        seed.overrides,
        2026,
        2027,
        seed.profile.lastReadingDate
      );
      expect(rows[0].cells['2026_11'].label).toBe('—');
      expect(rows[0].cells['2026_12'].isOverride).toBe(true);
    });

    it('parseReadingYearMonth et computeEquipmentMilestone supportent DD/MM/YYYY et YYYY-MM-DD', () => {
      expect(parseReadingYearMonth('26/11/2026')).toEqual([2026, 11]);
      expect(parseReadingYearMonth('2026-11-26')).toEqual([2026, 11]);

      const eq = makeBaseEquipment({
        currentHours: 77250,
        lastMajorHours: 76500,
        monthlyAvgHours: 750,
      });
      const mFr = computeEquipmentMilestone(eq, '26/11/2026');
      const mIso = computeEquipmentMilestone(eq, '2026-11-26');
      expect(mIso.estimatedMonthLabel).toBe(mFr.estimatedMonthLabel);
      expect(mIso.estimatedDate).toBe(mFr.estimatedDate);
    });

    it('URGENCY_FILTER_OPTIONS ne contient aucun libellé en doublon', () => {
      const labels = URGENCY_FILTER_OPTIONS.map((u) => URGENCY_LABELS[u]);
      expect(new Set(labels).size).toBe(labels.length);
      expect(URGENCY_FILTER_OPTIONS).not.toContain('APPROACHING');
      expect(URGENCY_FILTER_OPTIONS).not.toContain('NORMAL');
    });

    it('getUrgencyPriorityRank place OVERDUE avant IMMINENT avant OUT_OF_SERVICE', () => {
      expect(getUrgencyPriorityRank('OVERDUE')).toBeLessThan(
        getUrgencyPriorityRank('IMMINENT')
      );
      expect(getUrgencyPriorityRank('IMMINENT')).toBeLessThan(
        getUrgencyPriorityRank('OUT_OF_SERVICE')
      );
      expect(getUrgencyPriorityRank('OUT_OF_SERVICE')).toBeLessThan(
        getUrgencyPriorityRank('OK')
      );
    });

    it('getDateBadgeClass associe la classe de couleur cohérente à l urgence et à la présence de date', () => {
      expect(getDateBadgeClass('OVERDUE', 'Immédiat')).toBe('pill red');
      expect(getDateBadgeClass('IMMINENT', 'Mars 2027')).toBe('pill orange');
      expect(getDateBadgeClass('SOON', 'Mars 2027')).toBe('pill yellow');
      expect(getDateBadgeClass('OUT_OF_SERVICE', '—')).toBe('pill neutral');
      expect(getDateBadgeClass('OUT_OF_SERVICE', 'Arrêt')).toBe('pill dark');
      expect(getDateBadgeClass('REVISION', 'Mars 2027')).toBe('pill blue');
      expect(getDateBadgeClass('OK', 'Mars 2027')).toBe('pill green');
      expect(getDateBadgeClass('OK', '—')).toBe('pill neutral');
    });

    it('formatRemainingHoursLabel affiche toujours unité et contexte', () => {
      expect(formatRemainingHoursLabel(-6496)).toMatch(/^Dépassé de 6[\s\u202f\u00a0]496 h$/);
      expect(formatRemainingHoursLabel(0)).toBe('Échéance atteinte (0 h)');
      expect(formatRemainingHoursLabel(311)).toBe('Reste 311 h');
    });

    it('getUrgencyBadgeClass respecte le code couleur unifié à 5 niveaux', () => {
      expect(getUrgencyBadgeClass('OK')).toBe('pill green');
      expect(getUrgencyBadgeClass('SOON')).toBe('pill yellow');
      expect(getUrgencyBadgeClass('IMMINENT')).toBe('pill orange');
      expect(getUrgencyBadgeClass('OVERDUE')).toBe('pill red');
      expect(getUrgencyBadgeClass('OUT_OF_SERVICE')).toBe('pill dark');
    });

    it('compareMilestonesByCriticality trie par criticité décroissante puis retard décroissant', () => {
      const items = [
        { urgency: 'OK' as const, remainingHours: 2000, code: 'SDMO 1' },
        { urgency: 'SOON' as const, remainingHours: 700, code: 'HFO 1' },
        { urgency: 'OVERDUE' as const, remainingHours: -742, code: 'GTG 3' },
        { urgency: 'OUT_OF_SERVICE' as const, remainingHours: 1500, code: 'SDMO 4' },
        { urgency: 'IMMINENT' as const, remainingHours: 311, code: 'SDMO 6' },
        { urgency: 'IMMINENT' as const, remainingHours: 49, code: 'CENT 2' },
        { urgency: 'OVERDUE' as const, remainingHours: -6496, code: 'GTG 2' },
        { urgency: 'REVISION' as const, remainingHours: 3000, code: 'GTG 1' },
      ];
      const sorted = [...items].sort(compareMilestonesByCriticality);
      expect(sorted.map((x) => x.code)).toEqual([
        'GTG 2',
        'GTG 3',
        'CENT 2',
        'SDMO 6',
        'SDMO 4',
        'GTG 1',
        'HFO 1',
        'SDMO 1',
      ]);
    });

    it('computeCriticalitySummary calcule les compteurs exacts sur le seed NOCIBE', () => {
      const seed = createSeedData();
      const milestones = computeMilestones(seed.equipments, seed.profile.lastReadingDate);
      const summary = computeCriticalitySummary(milestones);
      expect(summary).toEqual({
        criticalCount: 8,
        imminentCount: 2,
        soonCount: 2,
        outOfServiceCount: 3,
        revisionCount: 2,
        nominalCount: 11,
      });
    });
  });
});
