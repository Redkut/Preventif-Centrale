import { describe, expect, it } from 'vitest';
import {
  buildEquipmentHistorySeries,
  buildWeeklyReadingEntries,
  computeSuggestedMonthlyAvgHours,
  getLinkedDefectsForEquipment,
  getLinkedOrdersForEquipment,
  matchesEquipmentReference,
} from '../equipmentRelations';
import {
  DefectRecord,
  Equipment,
  HourReading,
  PurchaseOrder,
} from '../../types/nocibe';

const SAMPLE_EQUIPMENTS: Equipment[] = [
  {
    id: 'gtg_2',
    orderNumber: 2,
    code: 'GTG 2',
    name: 'HYUNDAI N°2 (H32/40)',
    category: 'GTG',
    status: 'M',
    currentHours: 78496,
    previousHours: 75064,
    hasHourCounter: true,
    fixedCounter: false,
    monthlyAvgHours: 750,
    lastMajorHours: 48000,
    defectText: 'RAS',
    solutionText: '',
    observationText: 'En marche',
    revisionEndMonth: '',
    linkedOrderRef: 'LC317',
    includeInPlanning: true,
    minorIntervalHours: 3000,
    intermediateIntervalHours: 6000,
    majorIntervalHours: 24000,
  },
  {
    id: 'sdmo_4',
    orderNumber: 8,
    code: 'SDMO 4',
    name: 'GE SDMO 4 — Mitsubishi [HS]',
    category: 'SDMO',
    status: 'A',
    currentHours: 21660,
    previousHours: 21660,
    hasHourCounter: true,
    fixedCounter: true,
    monthlyAvgHours: 0,
    lastMajorHours: 21160,
    defectText: 'Bloc moteur cassé',
    solutionText: 'Attente DA 3905',
    observationText: 'HS',
    revisionEndMonth: '',
    linkedOrderRef: 'DA 3905',
    includeInPlanning: true,
    minorIntervalHours: 2000,
    intermediateIntervalHours: 4000,
    majorIntervalHours: 16000,
  },
  {
    id: 'sdmo_6',
    orderNumber: 10,
    code: 'SDMO 6',
    name: 'GE SDMO 6 — Mitsubishi',
    category: 'SDMO',
    status: 'M',
    currentHours: 25658,
    previousHours: 22196,
    hasHourCounter: true,
    fixedCounter: false,
    monthlyAvgHours: 667,
    lastMajorHours: 17969,
    defectText: 'RAS',
    solutionText: '',
    observationText: 'En service',
    revisionEndMonth: '',
    linkedOrderRef: '',
    includeInPlanning: true,
    minorIntervalHours: 2000,
    intermediateIntervalHours: 4000,
    majorIntervalHours: 16000,
  },
];

const SAMPLE_ORDERS: PurchaseOrder[] = [
  {
    id: 'po_1',
    orderNumber: 1,
    daNumber: 'DA 3905',
    lcNumber: 'LC317',
    designation: 'Kit pièces révision générale',
    status: 'CONFIRME',
    observation: '',
    linkedEquipment: 'GTG 2 / SDMO 4',
  },
  {
    id: 'po_2',
    orderNumber: 2,
    daNumber: 'DA 4012',
    lcNumber: '',
    designation: 'Filtres huile & gasoil',
    status: 'LIVRE',
    observation: '',
    linkedEquipment: 'SDMO 1..8',
  },
];

const SAMPLE_DEFECTS: DefectRecord[] = [
  {
    id: 'def_1',
    orderNumber: 1,
    equipmentName: 'GTG 2',
    description: 'Pompe injection',
    service: 'Service Mécanique',
    observation: '',
    status: 'EN_COURS',
    observedDate: '26/11/2026',
  },
];

describe('equipmentRelations', () => {
  it('matche les codes directs, les listes multi-équipements et les plages (SDMO 1..8)', () => {
    const gtg2 = SAMPLE_EQUIPMENTS[0];
    const sdmo4 = SAMPLE_EQUIPMENTS[1];
    const sdmo6 = SAMPLE_EQUIPMENTS[2];

    expect(matchesEquipmentReference(gtg2, 'GTG 2')).toBe(true);
    expect(matchesEquipmentReference(gtg2, 'GTG2')).toBe(true);
    expect(matchesEquipmentReference(gtg2, 'GTG 2 / SDMO 4')).toBe(true);
    expect(matchesEquipmentReference(sdmo4, 'GTG 2 / SDMO 4')).toBe(true);
    expect(matchesEquipmentReference(sdmo6, 'SDMO 1..8')).toBe(true);
    expect(matchesEquipmentReference(gtg2, 'SDMO 1..8')).toBe(false);
  });

  it('retourne les commandes DA/LC et les défauts liés à un équipement', () => {
    const gtg2 = SAMPLE_EQUIPMENTS[0];
    const sdmo6 = SAMPLE_EQUIPMENTS[2];

    const gtg2Orders = getLinkedOrdersForEquipment(gtg2, SAMPLE_ORDERS);
    expect(gtg2Orders.map((o) => o.id)).toEqual(['po_1']);

    const sdmo6Orders = getLinkedOrdersForEquipment(sdmo6, SAMPLE_ORDERS);
    expect(sdmo6Orders.map((o) => o.id)).toEqual(['po_2']);

    const gtg2Defects = getLinkedDefectsForEquipment(gtg2, SAMPLE_DEFECTS);
    expect(gtg2Defects).toHaveLength(1);
    expect(getLinkedDefectsForEquipment(sdmo6, SAMPLE_DEFECTS)).toHaveLength(0);
  });

  it('construit les entries de relevé hebdomadaire avec calcul du delta', () => {
    const prev = SAMPLE_EQUIPMENTS;
    const next = SAMPLE_EQUIPMENTS.map((eq) =>
      eq.id === 'gtg_2' ? { ...eq, previousHours: 78496, currentHours: 78676 } : eq
    );

    const entries = buildWeeklyReadingEntries(prev, next);
    expect(entries).toHaveLength(3);
    const gtg2Entry = entries.find((e) => e.equipmentId === 'gtg_2')!;
    expect(gtg2Entry.previousHours).toBe(78496);
    expect(gtg2Entry.currentHours).toBe(78676);
    expect(gtg2Entry.deltaHours).toBe(180);
  });

  it('extrait la série chronologique et recalcule la moyenne mensuelle (h/mois)', () => {
    const readings: HourReading[] = [
      {
        id: 'r_recent',
        readingDate: '26/11/2026',
        note: 'S48',
        updatedCount: 1,
        createdAtMillis: 2000,
        entries: [
          {
            equipmentId: 'gtg_2',
            code: 'GTG 2',
            name: 'HYUNDAI N°2',
            category: 'GTG',
            status: 'M',
            previousHours: 78146,
            currentHours: 78496,
            deltaHours: 350,
          },
        ],
      },
      {
        id: 'r_old',
        readingDate: '12/11/2026',
        note: 'S46',
        updatedCount: 1,
        createdAtMillis: 1000,
        entries: [
          {
            equipmentId: 'gtg_2',
            code: 'GTG 2',
            name: 'HYUNDAI N°2',
            category: 'GTG',
            status: 'M',
            previousHours: 77800,
            currentHours: 78146,
            deltaHours: 346,
          },
        ],
      },
    ];

    const series = buildEquipmentHistorySeries(SAMPLE_EQUIPMENTS[0], readings);
    expect(series.map((s) => s.readingId)).toEqual(['r_old', 'r_recent']);

    const suggestions = computeSuggestedMonthlyAvgHours(SAMPLE_EQUIPMENTS, readings);
    expect(suggestions).toHaveLength(2);
    const gtg2Sug = suggestions.find((s) => s.equipmentId === 'gtg_2')!;
    expect(gtg2Sug.daysSpan).toBe(14);
    expect(gtg2Sug.totalDeltaHours).toBe(350);
    expect(gtg2Sug.suggestedMonthlyAvg).toBe(761);
  });
});
