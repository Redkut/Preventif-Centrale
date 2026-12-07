import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import {
  computeFleetQty,
  computeQtyPerUnit,
  matchManufacturerRefToStore,
  mergeEquipmentSpareParts,
  parseEquipmentNomenclatureWorkbook,
} from './equipmentSpareParts';
import { EquipmentSparePart, SparePart } from '../types/nocibe';

const SAMPLE_STORE: SparePart[] = [
  {
    code_article: 'L15000-120',
    famille: 'MOTEUR',
    entite: 'NOCIBE',
    unite_stockage: 'EA',
    qte_dispo: 18,
    qte_reservee: 0,
    qte_totale: 18,
    en_da: 0,
    en_commande: 0,
    description: 'FLAME RING ANNEAU COUPE-FEU',
  },
  {
    code_article: 'MAG-HYU-510106',
    famille: 'INJECTION',
    entite: 'NOCIBE',
    unite_stockage: 'EA',
    qte_dispo: 6,
    qte_reservee: 0,
    qte_totale: 6,
    en_da: 0,
    en_commande: 3,
    description: 'PLUNGER ASSY L51000-106 POMPE INJECTION',
  },
];

describe('equipmentSpareParts', () => {
  it('reconstitue la référence et matche le magasin (exact, description, vide)', () => {
    const wb = XLSX.utils.book_new();
    const sheetData = [
      ['VOL. 1 - NOMENCLATURES COMPLÈTES MOTEUR 9H32/40'],
      [],
      [
        'Référence (Section n° - Item n°)',
        'Section No.',
        'Ensemble / Sous-système',
        'Item No.',
        'Désignation (Description)',
        'Base Qté',
        'Qté de base (Par Cyl. ou Moteur)',
        'Qté Calculée (9 Cyl.)',
        'Poids unitaire (kg)',
        'Remarques / Notes',
      ],
      ['', 'L15000', 'Cylinder Liner & Water Jacket', '120', 'Flame ring', 'Cyl', 1, '', 5.2, ''],
      ['', 'L51000', 'Fuel Injection Pump (Details)', '106', "Plunger ass'y", 'Cyl', 1, '', 6.5, '1 ST / cyl'],
      ['', 'L13250', 'Main/Thrust Bearings', '251', 'Main bearing', 'Eng', 10, '', 7.5, ''],
      ['TOTAL', '', '', '', 'Total pièces montées', '', '', '', '', ''],
    ];
    const ws = XLSX.utils.aoa_to_sheet(sheetData);
    XLSX.utils.book_append_sheet(wb, ws, 'Nomenclature');

    const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
    const res = parseEquipmentNomenclatureWorkbook(buf, 'gtg', SAMPLE_STORE);

    expect(res.errors).toEqual([]);
    expect(res.sheetName).toBe('Nomenclature');
    expect(res.items).toHaveLength(3);

    expect(res.items[0].manufacturerRef).toBe('L15000-120');
    expect(res.items[0].code_article).toBe('L15000-120');
    expect(res.items[0].matchSource).toBe('auto-code');

    expect(res.items[1].manufacturerRef).toBe('L51000-106');
    expect(res.items[1].code_article).toBe('MAG-HYU-510106');
    expect(res.items[1].matchSource).toBe('auto-desc');

    expect(res.items[2].manufacturerRef).toBe('L13250-251');
    expect(res.items[2].code_article).toBe('');
    expect(res.items[2].matchSource).toBe('unmatched');
  });

  it('calcule les quantités pour 1 GTG (9 cyl.) et le parc de 4 GTG', () => {
    const cylPart: EquipmentSparePart = {
      id: 'gtg::L15000-120',
      familyId: 'gtg',
      manufacturerRef: 'L15000-120',
      sectionNo: 'L15000',
      subsystem: 'Cylinder Liner',
      itemNo: '120',
      designation: 'Flame ring',
      baseQtyType: 'Cyl',
      baseQty: 2,
      notes: '',
      code_article: '',
    };
    const engPart: EquipmentSparePart = {
      ...cylPart,
      id: 'gtg::L13250-251',
      baseQtyType: 'Eng',
      baseQty: 10,
    };

    expect(computeQtyPerUnit(cylPart, 9)).toBe(18);
    expect(computeFleetQty(cylPart, 9, 4)).toBe(72);

    expect(computeQtyPerUnit(engPart, 9)).toBe(10);
    expect(computeFleetQty(engPart, 9, 4)).toBe(40);
  });

  it('préserve les liaisons manuelles lors de la fusion', () => {
    const existing: EquipmentSparePart[] = [
      {
        id: 'gtg::L13250-251',
        familyId: 'gtg',
        manufacturerRef: 'L13250-251',
        sectionNo: 'L13250',
        subsystem: 'Main Bearings',
        itemNo: '251',
        designation: 'Main bearing',
        baseQtyType: 'Eng',
        baseQty: 10,
        notes: '',
        code_article: 'CUSTOM-MAG-999',
        matchSource: 'manual',
      },
    ];
    const incoming: EquipmentSparePart[] = [
      {
        ...existing[0],
        code_article: '',
        matchSource: 'unmatched',
      },
    ];

    const merged = mergeEquipmentSpareParts(existing, incoming);
    expect(merged[0].code_article).toBe('CUSTOM-MAG-999');
    expect(merged[0].matchSource).toBe('manual');
  });

  it('laisse code_article vide si aucune correspondance magasin', () => {
    const res = matchManufacturerRefToStore('L99999-999', SAMPLE_STORE);
    expect(res.code_article).toBe('');
    expect(res.matchSource).toBe('unmatched');
  });
});
