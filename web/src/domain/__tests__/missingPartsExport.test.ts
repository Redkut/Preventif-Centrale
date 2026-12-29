import { describe, expect, it } from 'vitest';
import {
  EquipmentNomenclatureProfile,
  EquipmentSparePart,
  SparePart,
} from '../../types/nocibe';
import { buildMissingPartsReport } from '../missingPartsExport';

const profile: EquipmentNomenclatureProfile = {
  id: 'gtg',
  label: 'GTG',
  subtitle: 'Turbines à gaz',
  cylinders: 9,
  fleetUnits: 3,
};

function makePart(overrides: Partial<EquipmentSparePart>): EquipmentSparePart {
  return {
    id: 'p_1',
    familyId: 'gtg',
    manufacturerRef: 'REF-1',
    sectionNo: 'L51000',
    subsystem: 'Filtration',
    itemNo: '10',
    designation: 'Pièce test',
    baseQtyType: 'Eng',
    baseQty: 2,
    notes: '',
    code_article: 'ART-1',
    matchSource: 'auto-code',
    ...overrides,
  };
}

function makeStorePart(overrides: Partial<SparePart>): SparePart {
  return {
    code_article: 'ART-1',
    famille: 'GTG',
    emplacement: 'MAG-A1',
    unite_stockage: 'PCS',
    qte_dispo: 0,
    qte_reservee: 0,
    qte_totale: 0,
    en_da: 0,
    en_commande: 0,
    description: 'Article magasin',
    ...overrides,
  };
}

describe('buildMissingPartsReport', () => {
  it('exclut les pièces sans code article ou absentes du magasin', () => {
    const parts: EquipmentSparePart[] = [
      makePart({ id: 'unlinked', code_article: '', manufacturerRef: 'REF-UNLINKED' }),
      makePart({ id: 'orphan', code_article: 'ART-INCONNU', manufacturerRef: 'REF-ORPHAN' }),
      makePart({ id: 'ok', code_article: 'ART-MISSING', manufacturerRef: 'REF-MISSING', baseQty: 2 }),
    ];
    const storeMap = new Map<string, SparePart>([
      ['ART-MISSING', makeStorePart({ code_article: 'ART-MISSING', qte_totale: 1 })],
    ]);

    const report = buildMissingPartsReport(parts, storeMap, profile, new Date('2026-12-23T12:00:00Z'));

    expect(report.rows).toHaveLength(1);
    expect(report.rows[0].manufacturerRef).toBe('REF-MISSING');
    expect(report.rows[0].neededQty).toBe(6); // 2 * 3 unités
    expect(report.rows[0].missingQty).toBe(5); // 6 - 1
    expect(report.exportDateIso).toBe('2026-12-23');
    expect(report.exportDateFr).toBe('23/12/2026');
  });

  it('exclut les pièces couvertes (stock total >= besoin parc)', () => {
    const parts: EquipmentSparePart[] = [
      makePart({ id: 'exact', code_article: 'ART-EXACT', baseQty: 2 }), // besoin 6
      makePart({ id: 'surplus', code_article: 'ART-SURPLUS', baseQty: 1 }), // besoin 3
    ];
    const storeMap = new Map<string, SparePart>([
      ['ART-EXACT', makeStorePart({ code_article: 'ART-EXACT', qte_totale: 6 })],
      ['ART-SURPLUS', makeStorePart({ code_article: 'ART-SURPLUS', qte_totale: 10 })],
    ]);

    const report = buildMissingPartsReport(parts, storeMap, profile);
    expect(report.rows).toHaveLength(0);
    expect(report.summary).toEqual({
      totalMissingRefs: 0,
      totalStockouts: 0,
      totalToOrder: 0,
    });
  });

  it('ne déduit pas les quantités en DA ni en commande du calcul du manque', () => {
    const parts: EquipmentSparePart[] = [
      makePart({ id: 'cyl', code_article: 'ART-DA', baseQtyType: 'Cyl', baseQty: 1 }), // 1 * 9 * 3 = 27
    ];
    const storeMap = new Map<string, SparePart>([
      [
        'ART-DA',
        makeStorePart({
          code_article: 'ART-DA',
          qte_totale: 10,
          en_da: 12,
          en_commande: 5,
        }),
      ],
    ]);

    const report = buildMissingPartsReport(parts, storeMap, profile);
    expect(report.rows).toHaveLength(1);
    expect(report.rows[0].neededQty).toBe(27);
    expect(report.rows[0].availableQty).toBe(10);
    expect(report.rows[0].missingQty).toBe(17); // 27 - 10, sans déduire 12 DA + 5 Cmd
    expect(report.rows[0].enDa).toBe(12);
    expect(report.rows[0].enCommande).toBe(5);
    expect(report.rows[0].daCmdLabel).toBe('12 DA / 5 Cmd');
  });

  it('trie les ruptures totales (stock = 0) en premier puis par manque décroissant', () => {
    const parts: EquipmentSparePart[] = [
      makePart({ id: 'p1', manufacturerRef: 'LOW-PARTIAL', code_article: 'A1', baseQty: 2 }), // besoin 6, dispo 4 -> manque 2
      makePart({ id: 'p2', manufacturerRef: 'HIGH-PARTIAL', code_article: 'A2', baseQty: 5 }), // besoin 15, dispo 1 -> manque 14
      makePart({ id: 'p3', manufacturerRef: 'SMALL-ZERO', code_article: 'A3', baseQty: 1 }), // besoin 3, dispo 0 -> manque 3 (rupture)
      makePart({ id: 'p4', manufacturerRef: 'BIG-ZERO', code_article: 'A4', baseQty: 4 }), // besoin 12, dispo 0 -> manque 12 (rupture)
    ];
    const storeMap = new Map<string, SparePart>([
      ['A1', makeStorePart({ code_article: 'A1', qte_totale: 4 })],
      ['A2', makeStorePart({ code_article: 'A2', qte_totale: 1 })],
      ['A3', makeStorePart({ code_article: 'A3', qte_totale: 0 })],
      ['A4', makeStorePart({ code_article: 'A4', qte_totale: 0 })],
    ]);

    const report = buildMissingPartsReport(parts, storeMap, profile);
    expect(report.rows.map((r) => r.manufacturerRef)).toEqual([
      'BIG-ZERO',
      'SMALL-ZERO',
      'HIGH-PARTIAL',
      'LOW-PARTIAL',
    ]);
    expect(report.summary).toEqual({
      totalMissingRefs: 4,
      totalStockouts: 2,
      totalToOrder: 31, // 12 + 3 + 14 + 2
    });
  });
});
