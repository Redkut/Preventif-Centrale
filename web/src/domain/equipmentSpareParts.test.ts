import { describe, expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import {
  computeFleetQty,
  computeQtyPerUnit,
  computeSurplusQty,
  EMPTY_EQUIPMENT_SPARE_PART_FILTERS,
  EQUIPMENT_NOMENCLATURE_PROFILES,
  filterEquipmentSpareParts,
  matchManufacturerRefToStore,
  mergeEquipmentSpareParts,
  normalizeEquipmentSparePartsBaseQty,
  parseEquipmentNomenclatureWorkbook,
  resolveNomenclatureProfiles,
} from './equipmentSpareParts';
import { Equipment, EquipmentSparePart, SparePart } from '../types/nocibe';

async function buildWorkbookBuffer(sheetName: string, sheetData: unknown[][]): Promise<ArrayBuffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(sheetName);
  sheetData.forEach((row) => ws.addRow(row));
  const raw = await wb.xlsx.writeBuffer();
  if (raw instanceof ArrayBuffer) return raw;
  const view = new Uint8Array(raw as ArrayLike<number>);
  return view.buffer.slice(view.byteOffset, view.byteOffset + view.byteLength);
}

const SAMPLE_STORE: SparePart[] = [
  {
    code_article: 'L15000-120',
    famille: 'MOTEUR',
    emplacement: 'NOCIBE',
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
    emplacement: 'NOCIBE',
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
  it('reconstitue la référence et matche le magasin (exact, description, vide)', async () => {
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
    const buf = await buildWorkbookBuffer('Nomenclature', sheetData);
    const res = await parseEquipmentNomenclatureWorkbook(buf, 'gtg', SAMPLE_STORE);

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

  it('filtre intelligemment par colonne (texte sans accents, base, expressions numériques)', () => {
    const storeMap = new Map(
      SAMPLE_STORE.map((s) => [s.code_article.trim().toUpperCase(), s])
    );
    const parts: EquipmentSparePart[] = [
      {
        id: 'gtg::L15000-120',
        familyId: 'gtg',
        manufacturerRef: 'L15000-120',
        sectionNo: 'L15000',
        subsystem: 'Cylinder Liner',
        itemNo: '120',
        designation: 'Anneau coupe-feu supérieur',
        baseQtyType: 'Cyl',
        baseQty: 1,
        notes: '',
        code_article: 'L15000-120',
      },
      {
        id: 'gtg::L51000-106',
        familyId: 'gtg',
        manufacturerRef: 'L51000-106',
        sectionNo: 'L51000',
        subsystem: 'Fuel Injection',
        itemNo: '106',
        designation: 'Pompe injection complète',
        baseQtyType: 'Eng',
        baseQty: 2,
        notes: '',
        code_article: 'MAG-HYU-510106',
      },
      {
        id: 'gtg::L13250-251',
        familyId: 'gtg',
        manufacturerRef: 'L13250-251',
        sectionNo: 'L13250',
        subsystem: 'Bearings',
        itemNo: '251',
        designation: 'Coussinet principal',
        baseQtyType: 'Eng',
        baseQty: 10,
        notes: '',
        code_article: '',
      },
    ];

    // Texte insensible aux accents sur désignation
    const byDes = filterEquipmentSpareParts(
      parts,
      storeMap,
      '',
      { ...EMPTY_EQUIPMENT_SPARE_PART_FILTERS, designation: 'superieur' },
      9,
      4
    );
    expect(byDes.map((p) => p.manufacturerRef)).toEqual(['L15000-120']);

    // Filtre texte sur code_article et manufacturerRef
    const byCode = filterEquipmentSpareParts(
      parts,
      storeMap,
      '',
      { ...EMPTY_EQUIPMENT_SPARE_PART_FILTERS, code_article: 'hyu' },
      9,
      4
    );
    expect(byCode.map((p) => p.manufacturerRef)).toEqual(['L51000-106']);

    // Filtre Base Cyl vs Eng + sectionNo
    const byBase = filterEquipmentSpareParts(
      parts,
      storeMap,
      '',
      { ...EMPTY_EQUIPMENT_SPARE_PART_FILTERS, baseQtyType: 'Eng', sectionNo: 'L13250' },
      9,
      4
    );
    expect(byBase.map((p) => p.manufacturerRef)).toEqual(['L13250-251']);

    // Filtre numérique intelligent sur qte_totale (>10)
    const byStock = filterEquipmentSpareParts(
      parts,
      storeMap,
      '',
      { ...EMPTY_EQUIPMENT_SPARE_PART_FILTERS, qte_totale: '>10' },
      9,
      4
    );
    expect(byStock.map((p) => p.manufacturerRef)).toEqual(['L15000-120']);

    // Filtre numérique intelligent sur en_da_cmd (>0)
    const byCmd = filterEquipmentSpareParts(
      parts,
      storeMap,
      '',
      { ...EMPTY_EQUIPMENT_SPARE_PART_FILTERS, en_da_cmd: '>0' },
      9,
      4
    );
    expect(byCmd.map((p) => p.manufacturerRef)).toEqual(['L51000-106']);

    // Filtre numérique intelligent sur fleetQty (10-50) -> Eng*2*4=8, Eng*10*4=40, Cyl*1*9*4=36
    const byFleet = filterEquipmentSpareParts(
      parts,
      storeMap,
      '',
      { ...EMPTY_EQUIPMENT_SPARE_PART_FILTERS, fleetQty: '10-50' },
      9,
      4
    );
    expect(byFleet.map((p) => p.manufacturerRef)).toEqual(['L15000-120', 'L13250-251']);

    // Filtre numérique intelligent sur toOrder (=0) -> L51000-106 (needed 8, dispo 6, cmd 3 => toOrder 0)
    const byToOrder = filterEquipmentSpareParts(
      parts,
      storeMap,
      '',
      { ...EMPTY_EQUIPMENT_SPARE_PART_FILTERS, toOrder: '=0' },
      9,
      4
    );
    expect(byToOrder.map((p) => p.manufacturerRef)).toEqual(['L51000-106']);
  });

  it('bascule automatiquement Cyl >= 9 vers Eng et calcule le surplus', () => {
    const raw: EquipmentSparePart[] = [
      {
        id: 'gtg::L13250-251',
        familyId: 'gtg',
        manufacturerRef: 'L13250-251',
        sectionNo: 'L13250',
        subsystem: 'Bearings',
        itemNo: '251',
        designation: 'Boulon palier',
        baseQtyType: 'Cyl',
        baseQty: 20,
        notes: '',
        code_article: 'L15000-120',
      },
      {
        id: 'gtg::L15000-120',
        familyId: 'gtg',
        manufacturerRef: 'L15000-120',
        sectionNo: 'L15000',
        subsystem: 'Liner',
        itemNo: '120',
        designation: 'Flame ring',
        baseQtyType: 'Cyl',
        baseQty: 2,
        notes: '',
        code_article: 'L15000-120',
      },
      {
        id: 'gtg::L15000-130',
        familyId: 'gtg',
        manufacturerRef: 'L15000-130',
        sectionNo: 'L15000',
        subsystem: 'Liner',
        itemNo: '130',
        designation: 'Joint cylindre',
        baseQtyType: 'Cyl',
        baseQty: 9,
        notes: '',
        code_article: 'L15000-120',
      },
    ];

    const normalized = normalizeEquipmentSparePartsBaseQty(raw, 9);
    expect(normalized.changed).toBe(true);
    expect(normalized.items[0].baseQtyType).toBe('Eng');
    expect(normalized.items[1].baseQtyType).toBe('Cyl');
    expect(normalized.items[2].baseQtyType).toBe('Eng');

    const storeMap = new Map(
      SAMPLE_STORE.map((s) => [s.code_article.trim().toUpperCase(), s])
    );
    const surplusPart: EquipmentSparePart = {
      ...normalized.items[1],
      baseQty: 1, // 1 * 9 * 4 = 36 needed, mais testons avec 1 GTG (9 needed, 18 dispo -> +9 surplus)
    };
    expect(computeSurplusQty(surplusPart, SAMPLE_STORE[0], 9, 1)).toBe(9);

    const filteredSurplus = filterEquipmentSpareParts(
      [surplusPart],
      storeMap,
      '',
      { ...EMPTY_EQUIPMENT_SPARE_PART_FILTERS, surplus: '>0' },
      9,
      1
    );
    expect(filteredSurplus).toHaveLength(1);
  });

  it('supporte les colonnes séparées Q\'ty / Cyl et Q\'ty / Engine à l\'import Excel', async () => {
    const sheetData = [
      ['Section No.', 'Section Name', 'Item No.', 'Part No.', 'Description', "Q'ty / Cyl", "Q'ty / Engine"],
      ['L51000', 'Cylinder Head', '106', 'L51000-106', 'Joint de culasse', 1, ''],
      ['L22000', 'Lubricating Oil', '014', 'L22000-014', 'Boulon carter', '', 20],
      ['L51000', 'Cylinder Head', '107', 'L51000-107', 'Bague 9 cyl', 9, ''],
    ];
    const buf = await buildWorkbookBuffer('Nomenclature', sheetData);

    const res = await parseEquipmentNomenclatureWorkbook(buf, 'gtg', SAMPLE_STORE);
    expect(res.errors).toEqual([]);
    expect(res.items[0].baseQtyType).toBe('Cyl');
    expect(res.items[0].baseQty).toBe(1);
    expect(res.items[1].baseQtyType).toBe('Eng');
    expect(res.items[1].baseQty).toBe(20);
    expect(res.items[2].baseQtyType).toBe('Eng');
    expect(res.items[2].baseQty).toBe(9);
  });

  it('matche L13250-251 avec séparateurs variés, multi-candidats et sans faux positif', () => {
    const storeVariants: SparePart[] = [
      {
        code_article: 'MAG-001',
        famille: 'MOTEUR',
        emplacement: 'NOCIBE',
        unite_stockage: 'EA',
        qte_dispo: 0,
        qte_reservee: 0,
        qte_totale: 0,
        en_da: 0,
        en_commande: 0,
        description: 'COUSSINET L13250 - 251 ANCIEN',
      },
      {
        code_article: 'MAG-002',
        famille: 'MOTEUR',
        emplacement: 'NOCIBE',
        unite_stockage: 'EA',
        qte_dispo: 12,
        qte_reservee: 0,
        qte_totale: 12,
        en_da: 0,
        en_commande: 0,
        description: 'COUSSINET PALIER L13250-251',
      },
      {
        code_article: 'MAG-003',
        famille: 'MOTEUR',
        emplacement: 'NOCIBE',
        unite_stockage: 'EA',
        qte_dispo: 5,
        qte_reservee: 0,
        qte_totale: 5,
        en_da: 0,
        en_commande: 0,
        description: 'PIECE L 13250/252',
      },
      {
        code_article: 'MAG-004',
        famille: 'MOTEUR',
        emplacement: 'NOCIBE',
        unite_stockage: 'EA',
        qte_dispo: 3,
        qte_reservee: 0,
        qte_totale: 3,
        en_da: 0,
        en_commande: 0,
        description: 'PIECE L13250253',
      },
      {
        code_article: 'MAG-005',
        famille: 'MOTEUR',
        emplacement: 'NOCIBE',
        unite_stockage: 'EA',
        qte_dispo: 1,
        qte_reservee: 0,
        qte_totale: 1,
        en_da: 0,
        en_commande: 0,
        description: 'FAUX POSITIF L13250-2540',
      },
    ];

    // Multi-candidats -> choisit MAG-002 (exact + meilleur stock)
    expect(matchManufacturerRefToStore('L13250-251', storeVariants)).toEqual({
      code_article: 'MAG-002',
      matchSource: 'auto-desc',
    });

    // Espace après L + slash
    expect(matchManufacturerRefToStore('L13250-252', storeVariants)).toEqual({
      code_article: 'MAG-003',
      matchSource: 'auto-desc',
    });

    // Collé sans séparateur
    expect(matchManufacturerRefToStore('L13250-253', storeVariants)).toEqual({
      code_article: 'MAG-004',
      matchSource: 'auto-desc',
    });

    // Pas de faux positif sur L13250-2540 quand on cherche L13250-254
    expect(matchManufacturerRefToStore('L13250-254', storeVariants)).toEqual({
      code_article: '',
      matchSource: 'unmatched',
    });
  });

  it('expose les familles de nomenclature complètes et calcule fleetUnits dynamiquement', () => {
    expect(EQUIPMENT_NOMENCLATURE_PROFILES.map((p) => p.id)).toEqual([
      'gtg',
      'sdmo',
      'turbo',
      'hfo',
      'lo',
      'fcm',
      'cent',
      'auxiliary',
      'compressor',
      'other',
    ]);

    const mockEquipments = [
      { category: 'GTG', code: 'GTG 1', name: 'HYUNDAI N°1' },
      { category: 'GTG', code: 'GTG 2', name: 'HYUNDAI N°2' },
      { category: 'SDMO', code: 'SDMO 1', name: 'GE SDMO 1' },
      { category: 'SDMO', code: 'SDMO 2', name: 'GE SDMO 2' },
      { category: 'SDMO', code: 'SDMO 3', name: 'GE SDMO 3' },
      { category: 'TURBO', code: 'TURBO GTG 1', name: 'Turbocompresseur GTG 1' },
      { category: 'AUXILIARY', code: 'HFO 1', name: 'HFO Separator 1' },
      { category: 'AUXILIARY', code: 'LO 1', name: 'LO Separator 1' },
      { category: 'AUXILIARY', code: 'LO 2', name: 'LO Separator 2' },
      { category: 'AUXILIARY', code: 'FCM 1', name: 'Module FCM 1' },
      { category: 'AUXILIARY', code: 'CENT 1', name: 'Centrifugeuse 1' },
      { category: 'COMPRESSOR', code: 'COMP 7B', name: 'Compresseur 7 Bar' },
      { category: 'COMPRESSOR', code: 'COMP 30B 1', name: 'Compresseur 30 Bar 1' },
      { category: 'OTHER', code: 'KARCHER', name: 'Karcher' },
    ] as Pick<Equipment, 'category' | 'code' | 'name'>[];

    const resolved = resolveNomenclatureProfiles(mockEquipments as Equipment[]);
    expect(resolved.find((p) => p.id === 'gtg')?.fleetUnits).toBe(2);
    expect(resolved.find((p) => p.id === 'sdmo')?.fleetUnits).toBe(3);
    expect(resolved.find((p) => p.id === 'turbo')?.fleetUnits).toBe(1);
    expect(resolved.find((p) => p.id === 'hfo')?.fleetUnits).toBe(1);
    expect(resolved.find((p) => p.id === 'lo')?.fleetUnits).toBe(2);
    expect(resolved.find((p) => p.id === 'fcm')?.fleetUnits).toBe(1);
    expect(resolved.find((p) => p.id === 'cent')?.fleetUnits).toBe(1);
    expect(resolved.find((p) => p.id === 'auxiliary')?.fleetUnits).toBe(5);
    expect(resolved.find((p) => p.id === 'compressor')?.fleetUnits).toBe(2);
    expect(resolved.find((p) => p.id === 'other')?.fleetUnits).toBe(1);
  });

  it('préserve les pièces Cyl des familles GTG/SDMO lors de la normalisation multi-familles', () => {
    const mixed: EquipmentSparePart[] = [
      {
        id: 'gtg::L15000-120',
        familyId: 'gtg',
        manufacturerRef: 'L15000-120',
        sectionNo: 'L15000',
        subsystem: 'Liner',
        itemNo: '120',
        designation: 'Flame ring',
        baseQtyType: 'Cyl',
        baseQty: 2,
        notes: '',
        code_article: '',
      },
      {
        id: 'sdmo::S37500-1',
        familyId: 'sdmo',
        manufacturerRef: 'S37500-1',
        sectionNo: 'S37500',
        subsystem: 'Culasse',
        itemNo: '1',
        designation: 'Joint culasse',
        baseQtyType: 'Cyl',
        baseQty: 12,
        notes: '',
        code_article: '',
      },
      {
        id: 'auxiliary::AL-1',
        familyId: 'auxiliary',
        manufacturerRef: 'AL-1',
        sectionNo: 'BOL',
        subsystem: 'Bol',
        itemNo: '1',
        designation: 'Joint bol',
        baseQtyType: 'Cyl',
        baseQty: 1,
        notes: '',
        code_article: '',
      },
    ];

    const normalized = normalizeEquipmentSparePartsBaseQty(mixed, 1);
    expect(normalized.changed).toBe(false);
    expect(normalized.items[0].baseQtyType).toBe('Cyl');
    expect(normalized.items[1].baseQtyType).toBe('Cyl');
    expect(normalized.items[2].baseQtyType).toBe('Cyl');
  });
});
