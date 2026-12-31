import type ExcelJS from 'exceljs';
import { matchNumericExpression } from './spareParts';
import {
  BaseQtyType,
  Equipment,
  EquipmentCategory,
  EquipmentNomenclatureFamilyId,
  EquipmentNomenclatureProfile,
  EquipmentSparePart,
  EquipmentSparePartMatchSource,
  SparePart,
} from '../types/nocibe';

export const EQUIPMENT_NOMENCLATURE_PROFILES: EquipmentNomenclatureProfile[] = [
  {
    id: 'gtg',
    label: 'Générateur GTG',
    subtitle: 'Hyundai Himsen 9H32/40 — 9 cylindres',
    cylinders: 9,
    fleetUnits: 4,
  },
  {
    id: 'sdmo',
    label: 'Groupe SDMO',
    subtitle: 'Mitsubishi S16R — 16 cylindres',
    cylinders: 16,
    fleetUnits: 8,
  },
  {
    id: 'turbo',
    label: 'Turbocompresseurs GTG',
    subtitle: 'Turbocompresseurs des groupes GTG',
    cylinders: 1,
    fleetUnits: 4,
  },
  {
    id: 'hfo',
    label: 'Séparateurs HFO',
    subtitle: 'Séparateurs HFO (Alfa Laval)',
    cylinders: 1,
    fleetUnits: 2,
  },
  {
    id: 'lo',
    label: 'Séparateurs LO',
    subtitle: 'Séparateurs LO (Alfa Laval)',
    cylinders: 1,
    fleetUnits: 4,
  },
  {
    id: 'fcm',
    label: 'Modules FCM',
    subtitle: 'Modules FCM (Alfa Laval)',
    cylinders: 1,
    fleetUnits: 4,
  },
  {
    id: 'cent',
    label: 'Centrifugeuses',
    subtitle: 'Centrifugeuses (Alfa Laval)',
    cylinders: 1,
    fleetUnits: 2,
  },
  {
    id: 'auxiliary',
    label: 'Auxiliaires (Alfa Laval)',
    subtitle: 'Tous les séparateurs HFO/LO, Centrifugeuses & FCM',
    cylinders: 1,
    fleetUnits: 12,
  },
  {
    id: 'compressor',
    label: 'Compresseurs',
    subtitle: 'Compresseurs 7 Bar, 30 Bar & Service',
    cylinders: 1,
    fleetUnits: 6,
  },
  {
    id: 'other',
    label: 'Autres équipements',
    subtitle: 'Karcher, Décanteur & Incinérateur',
    cylinders: 1,
    fleetUnits: 3,
  },
];

export const FAMILY_TO_EQUIPMENT_CATEGORY: Record<
  EquipmentNomenclatureFamilyId,
  EquipmentCategory
> = {
  gtg: 'GTG',
  sdmo: 'SDMO',
  turbo: 'TURBO',
  hfo: 'AUXILIARY',
  lo: 'AUXILIARY',
  fcm: 'AUXILIARY',
  cent: 'AUXILIARY',
  auxiliary: 'AUXILIARY',
  compressor: 'COMPRESSOR',
  other: 'OTHER',
};

function matchesAuxiliaryLot(
  eq: Pick<Equipment, 'category'> & Partial<Pick<Equipment, 'code' | 'name'>>,
  pattern: RegExp
): boolean {
  if (eq.category !== 'AUXILIARY') return false;
  const label = `${eq.code ?? ''} ${eq.name ?? ''}`.trim();
  return label.length > 0 && pattern.test(label);
}

export function resolveNomenclatureProfiles(
  equipments?: (Pick<Equipment, 'category'> & Partial<Pick<Equipment, 'code' | 'name'>>)[]
): EquipmentNomenclatureProfile[] {
  if (!Array.isArray(equipments) || equipments.length === 0) {
    return EQUIPMENT_NOMENCLATURE_PROFILES;
  }

  return EQUIPMENT_NOMENCLATURE_PROFILES.map((profile) => {
    let count = 0;
    if (profile.id === 'hfo') {
      count = equipments.filter((eq) => matchesAuxiliaryLot(eq, /\bHFO\b/i)).length;
    } else if (profile.id === 'lo') {
      count = equipments.filter((eq) => matchesAuxiliaryLot(eq, /\bLO\b/i)).length;
    } else if (profile.id === 'fcm') {
      count = equipments.filter((eq) => matchesAuxiliaryLot(eq, /\bFCM\b/i)).length;
    } else if (profile.id === 'cent') {
      count = equipments.filter((eq) => matchesAuxiliaryLot(eq, /\bCENT/i)).length;
    } else {
      const targetCategory = FAMILY_TO_EQUIPMENT_CATEGORY[profile.id];
      count = equipments.filter((eq) => eq.category === targetCategory).length;
    }
    return {
      ...profile,
      fleetUnits: count > 0 ? count : profile.fleetUnits,
    };
  });
}

export type EquipmentSparePartStatusFilter =
  | 'ALL'
  | 'CRITICAL'
  | 'LINKED'
  | 'UNMATCHED'
  | 'RUPTURE'
  | 'EN_COMMANDE';

export interface EquipmentSparePartFilters {
  manufacturerRef: string;
  sectionNo: string;
  subsystem: string;
  designation: string;
  baseQtyType: '' | BaseQtyType;
  qtyInstalled: string;
  fleetQty: string;
  code_article: string;
  qte_totale: string;
  en_da_cmd: string;
  toOrder: string;
  surplus: string;
  status: EquipmentSparePartStatusFilter;
}

export const EMPTY_EQUIPMENT_SPARE_PART_FILTERS: EquipmentSparePartFilters = {
  manufacturerRef: '',
  sectionNo: '',
  subsystem: '',
  designation: '',
  baseQtyType: '',
  qtyInstalled: '',
  fleetQty: '',
  code_article: '',
  qte_totale: '',
  en_da_cmd: '',
  toOrder: '',
  surplus: '',
  status: 'ALL',
};

export interface ParseEquipmentNomenclatureResult {
  items: EquipmentSparePart[];
  sheetName: string;
  stats: {
    total: number;
    matchedByCode: number;
    matchedByDesc: number;
    unmatched: number;
  };
  errors: string[];
}

function normalizeText(value: unknown): string {
  return typeof value === 'string'
    ? value.trim()
    : value == null
    ? ''
    : String(value).trim();
}

function normalizeNumber(value: unknown, fallback = 0): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const cleaned = value.trim().replace(/\s+/g, '').replace(',', '.');
    if (!cleaned) return fallback;
    const parsed = Number(cleaned);
    return Number.isFinite(parsed) ? parsed : fallback;
  }
  return fallback;
}

function normalizeHeader(value: unknown): string {
  return normalizeText(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function normalizeCodeKey(value: string): string {
  return value.trim().toUpperCase();
}

function normalizeSearchString(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export function computeQtyPerUnit(part: EquipmentSparePart, cylinders: number): number {
  return part.baseQtyType === 'Cyl' ? part.baseQty * cylinders : part.baseQty;
}

export function computeFleetQty(
  part: EquipmentSparePart,
  cylinders: number,
  units: number
): number {
  return computeQtyPerUnit(part, cylinders) * units;
}

export function computeSurplusQty(
  part: EquipmentSparePart,
  storePart: SparePart | undefined,
  cylinders: number,
  units: number
): number {
  if (!storePart) return 0;
  const needed = computeFleetQty(part, cylinders, units);
  return Math.max(0, storePart.qte_totale - needed);
}

export function getFamilyCylinders(familyId: EquipmentNomenclatureFamilyId): number {
  return EQUIPMENT_NOMENCLATURE_PROFILES.find((p) => p.id === familyId)?.cylinders ?? 9;
}

export function normalizeEquipmentSparePartsBaseQty(
  parts: EquipmentSparePart[],
  maxCylQty = 9
): { items: EquipmentSparePart[]; changed: boolean } {
  let changed = false;
  const items = parts.map((part) => {
    const profile = EQUIPMENT_NOMENCLATURE_PROFILES.find((p) => p.id === part.familyId);
    const threshold = profile ? profile.cylinders : maxCylQty;
    if (part.baseQtyType === 'Cyl' && threshold > 1 && part.baseQty >= threshold) {
      changed = true;
      return { ...part, baseQtyType: 'Eng' as BaseQtyType };
    }
    return part;
  });
  return { items, changed };
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildManufacturerRefRegexes(ref: string): RegExp[] {
  const targetCode = normalizeCodeKey(ref);
  if (targetCode.length < 4) return [];

  const structured = targetCode.match(/^([A-Z]+)\s*([0-9]+)[\s\-/_.]+([0-9A-Z]+)$/);
  if (structured) {
    const [, prefix, section, item] = structured;
    return [
      new RegExp(
        `(^|[^A-Z0-9])${escapeRegex(prefix)}\\s*${escapeRegex(section)}[\\s\\-/_.]*${escapeRegex(item)}([^A-Z0-9]|$)`,
        'i'
      ),
    ];
  }

  const variants = Array.from(
    new Set([
      targetCode,
      targetCode.replace(/-/g, ' '),
      targetCode.replace(/-/g, ''),
    ])
  ).filter((v) => v.length >= 4);

  return variants.map(
    (v) => new RegExp(`(^|[^A-Z0-9])${escapeRegex(v)}([^A-Z0-9]|$)`, 'i')
  );
}

export function matchManufacturerRefToStore(
  ref: string,
  storeParts: SparePart[]
): { code_article: string; matchSource: EquipmentSparePartMatchSource } {
  const cleanRef = ref.trim();
  if (!cleanRef || storeParts.length === 0) {
    return { code_article: '', matchSource: 'unmatched' };
  }

  const targetCode = normalizeCodeKey(cleanRef);
  const exactCode = storeParts.find(
    (s) => normalizeCodeKey(s.code_article) === targetCode
  );
  if (exactCode) {
    return { code_article: exactCode.code_article, matchSource: 'auto-code' };
  }

  const regexes = buildManufacturerRefRegexes(cleanRef);
  if (regexes.length === 0) {
    return { code_article: '', matchSource: 'unmatched' };
  }

  const codeMatches = storeParts.filter((s) =>
    regexes.some((rx) => rx.test(s.code_article || ''))
  );
  if (codeMatches.length > 0) {
    const bestCode = [...codeMatches].sort(
      (a, b) => b.qte_totale - a.qte_totale || b.qte_dispo - a.qte_dispo
    )[0];
    return { code_article: bestCode.code_article, matchSource: 'auto-code' };
  }

  const descMatches = storeParts.filter((s) =>
    regexes.some((rx) => rx.test(s.description || ''))
  );

  if (descMatches.length === 1) {
    return { code_article: descMatches[0].code_article, matchSource: 'auto-desc' };
  }

  if (descMatches.length > 1) {
    const sorted = [...descMatches].sort((a, b) => {
      const aExact = normalizeCodeKey(a.description || '').includes(targetCode) ? 1 : 0;
      const bExact = normalizeCodeKey(b.description || '').includes(targetCode) ? 1 : 0;
      if (bExact !== aExact) return bExact - aExact;
      if (b.qte_totale !== a.qte_totale) return b.qte_totale - a.qte_totale;
      return b.qte_dispo - a.qte_dispo;
    });
    return { code_article: sorted[0].code_article, matchSource: 'auto-desc' };
  }

  return { code_article: '', matchSource: 'unmatched' };
}

interface ColumnMap {
  refIdx: number;
  sectionIdx: number;
  subsystemIdx: number;
  itemIdx: number;
  designationIdx: number;
  baseTypeIdx: number;
  baseQtyIdx: number;
  qtyPerCylIdx: number;
  qtyPerEngIdx: number;
  weightIdx: number;
  notesIdx: number;
}

function detectHeaderRow(rows: unknown[][]): { rowIndex: number; cols: ColumnMap } | null {
  for (let i = 0; i < Math.min(rows.length, 40); i++) {
    const row = rows[i];
    if (!Array.isArray(row)) continue;
    const headers = row.map(normalizeHeader);

    const sectionIdx = headers.findIndex(
      (h) =>
        (h.startsWith('section') || h === 'section no.' || h === 'section no') &&
        !h.includes('reference')
    );
    const itemIdx = headers.findIndex(
      (h) => (h.startsWith('item') || h === 'item no.' || h === 'item no') && !h.includes('reference')
    );
    const designationIdx = headers.findIndex(
      (h) => h.includes('designation') || h.includes('description')
    );

    if (sectionIdx !== -1 && (itemIdx !== -1 || designationIdx !== -1)) {
      const refIdx = headers.findIndex(
        (h) => h.includes('reference') && !h.startsWith('section')
      );
      const subsystemIdx = headers.findIndex(
        (h) => h.includes('ensemble') || h.includes('sous-systeme') || h.includes('subsystem')
      );
      const baseTypeIdx = headers.findIndex(
        (h) => h.includes('base qte') || h === 'base'
      );
      const qtyPerCylIdx = headers.findIndex(
        (h) =>
          h.includes("q'ty / cyl") ||
          h.includes('qty / cyl') ||
          h.includes('qte / cyl') ||
          (h.includes('par cyl') && !h.includes('moteur'))
      );
      const qtyPerEngIdx = headers.findIndex(
        (h) =>
          h.includes("q'ty / engine") ||
          h.includes('qty / engine') ||
          h.includes('qte / engine') ||
          h.includes('par moteur')
      );
      const baseQtyIdx = headers.findIndex(
        (h) => h.includes('qte de base') || (h.includes('par cyl') && h.includes('moteur'))
      );
      const weightIdx = headers.findIndex((h) => h.includes('poids'));
      const notesIdx = headers.findIndex(
        (h) => h.includes('remarque') || h.includes('note')
      );

      return {
        rowIndex: i,
        cols: {
          refIdx,
          sectionIdx,
          subsystemIdx,
          itemIdx,
          designationIdx,
          baseTypeIdx,
          baseQtyIdx,
          qtyPerCylIdx,
          qtyPerEngIdx,
          weightIdx,
          notesIdx,
        },
      };
    }
  }
  return null;
}

function normalizeExcelCellValue(value: ExcelJS.CellValue): unknown {
  if (value === null || value === undefined) return '';
  if (typeof value === 'object') {
    if ('result' in value && value.result !== undefined) {
      return value.result ?? '';
    }
    if ('richText' in value && Array.isArray(value.richText)) {
      return value.richText.map((part) => part.text).join('');
    }
    if ('text' in value && typeof value.text === 'string') {
      return value.text;
    }
    if (value instanceof Date) {
      return value.toISOString();
    }
  }
  return value;
}

function worksheetToRows(sheet: ExcelJS.Worksheet): unknown[][] {
  const rows: unknown[][] = [];
  const rowCount = sheet.rowCount;
  const colCount = sheet.columnCount;
  for (let r = 1; r <= rowCount; r += 1) {
    const row = sheet.getRow(r);
    const out: unknown[] = [];
    for (let c = 1; c <= colCount; c += 1) {
      out.push(normalizeExcelCellValue(row.getCell(c).value));
    }
    rows.push(out);
  }
  return rows;
}

export async function parseEquipmentNomenclatureWorkbook(
  data: ArrayBuffer,
  familyId: EquipmentNomenclatureFamilyId,
  storeParts: SparePart[]
): Promise<ParseEquipmentNomenclatureResult> {
  const errors: string[] = [];
  const { default: ExcelJS } = await import('exceljs');
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(data);
  } catch (err) {
    return {
      items: [],
      sheetName: '',
      stats: { total: 0, matchedByCode: 0, matchedByDesc: 0, unmatched: 0 },
      errors: [`Impossible de lire le fichier Excel : ${(err as Error).message}`],
    };
  }

  const worksheets = workbook.worksheets;
  if (!worksheets || worksheets.length === 0) {
    return {
      items: [],
      sheetName: '',
      stats: { total: 0, matchedByCode: 0, matchedByDesc: 0, unmatched: 0 },
      errors: ['Le classeur Excel ne contient aucune feuille.'],
    };
  }

  let targetSheet = worksheets.find((ws) =>
    normalizeHeader(ws.name).includes('nomenclature')
  );
  let targetSheetName = targetSheet?.name ?? '';

  let rows: unknown[][] = [];
  let headerMatch: { rowIndex: number; cols: ColumnMap } | null = null;

  if (targetSheet) {
    rows = worksheetToRows(targetSheet);
    headerMatch = detectHeaderRow(rows);
  } else {
    for (const sheet of worksheets) {
      const candidateRows = worksheetToRows(sheet);
      const candidateHeader = detectHeaderRow(candidateRows);
      if (candidateHeader) {
        targetSheet = sheet;
        targetSheetName = sheet.name;
        rows = candidateRows;
        headerMatch = candidateHeader;
        break;
      }
    }
  }

  if (!headerMatch) {
    return {
      items: [],
      sheetName: targetSheetName || worksheets[0].name,
      stats: { total: 0, matchedByCode: 0, matchedByDesc: 0, unmatched: 0 },
      errors: [
        'En-tête introuvable dans la feuille Nomenclature (colonnes attendues : Section No., Item No., Désignation).',
      ],
    };
  }

  const { rowIndex, cols } = headerMatch;
  const items: EquipmentSparePart[] = [];
  const seenIds = new Set<string>();
  let matchedByCode = 0;
  let matchedByDesc = 0;
  let unmatched = 0;

  for (let r = rowIndex + 1; r < rows.length; r++) {
    const row = rows[r];
    if (!Array.isArray(row)) continue;

    const firstCell = normalizeText(row[0]).toUpperCase();
    const sectionNo = cols.sectionIdx >= 0 ? normalizeText(row[cols.sectionIdx]) : '';
    const itemNo = cols.itemIdx >= 0 ? normalizeText(row[cols.itemIdx]) : '';
    const designation =
      cols.designationIdx >= 0 ? normalizeText(row[cols.designationIdx]) : '';

    if (firstCell === 'TOTAL' || firstCell.startsWith('TOTAL ')) {
      continue;
    }
    if (!sectionNo && !itemNo && !designation) {
      continue;
    }
    if (!designation) {
      continue;
    }

    const rawRef = cols.refIdx >= 0 ? normalizeText(row[cols.refIdx]) : '';
    const manufacturerRef =
      rawRef || (sectionNo && itemNo ? `${sectionNo}-${itemNo}` : sectionNo || itemNo);
    if (!manufacturerRef) continue;

    const subsystem =
      cols.subsystemIdx >= 0 ? normalizeText(row[cols.subsystemIdx]) : '';
    const rawBaseType =
      cols.baseTypeIdx >= 0 ? normalizeText(row[cols.baseTypeIdx]).toLowerCase() : '';
    let baseQtyType: BaseQtyType = rawBaseType.includes('cyl') ? 'Cyl' : 'Eng';
    let baseQty =
      cols.baseQtyIdx >= 0 ? normalizeNumber(row[cols.baseQtyIdx], 1) : 1;

    if (cols.qtyPerCylIdx >= 0 || cols.qtyPerEngIdx >= 0) {
      const qtyCyl = cols.qtyPerCylIdx >= 0 ? normalizeNumber(row[cols.qtyPerCylIdx], 0) : 0;
      const qtyEng = cols.qtyPerEngIdx >= 0 ? normalizeNumber(row[cols.qtyPerEngIdx], 0) : 0;
      if (qtyEng > 0 && qtyCyl <= 0) {
        baseQtyType = 'Eng';
        baseQty = qtyEng;
      } else if (qtyCyl > 0) {
        baseQtyType = 'Cyl';
        baseQty = qtyCyl;
      }
    }

    const famCyl = getFamilyCylinders(familyId);
    if (baseQtyType === 'Cyl' && famCyl > 1 && baseQty >= famCyl) {
      baseQtyType = 'Eng';
    }
    const rawWeight =
      cols.weightIdx >= 0 ? normalizeText(row[cols.weightIdx]) : '';
    const unitWeightKg = rawWeight ? normalizeNumber(rawWeight, 0) : undefined;
    const notes = cols.notesIdx >= 0 ? normalizeText(row[cols.notesIdx]) : '';

    const match = matchManufacturerRefToStore(manufacturerRef, storeParts);
    if (match.matchSource === 'auto-code') matchedByCode++;
    else if (match.matchSource === 'auto-desc') matchedByDesc++;
    else unmatched++;

    let id = `${familyId}::${manufacturerRef}`;
    if (seenIds.has(id)) {
      id = `${id}::${r + 1}`;
    }
    seenIds.add(id);

    items.push({
      id,
      familyId,
      manufacturerRef,
      sectionNo,
      subsystem,
      itemNo,
      designation,
      baseQtyType,
      baseQty: baseQty > 0 ? baseQty : 1,
      unitWeightKg,
      notes,
      code_article: match.code_article,
      matchSource: match.matchSource,
    });
  }

  return {
    items,
    sheetName: targetSheetName,
    stats: {
      total: items.length,
      matchedByCode,
      matchedByDesc,
      unmatched,
    },
    errors,
  };
}

export function mergeEquipmentSpareParts(
  existing: EquipmentSparePart[],
  incoming: EquipmentSparePart[]
): EquipmentSparePart[] {
  const byId = new Map<string, EquipmentSparePart>();
  for (const item of existing) {
    byId.set(item.id, item);
  }
  for (const next of incoming) {
    const prev = byId.get(next.id);
    if (prev && prev.matchSource === 'manual' && prev.code_article) {
      byId.set(next.id, {
        ...next,
        code_article: prev.code_article,
        matchSource: 'manual',
      });
    } else {
      byId.set(next.id, next);
    }
  }
  return Array.from(byId.values());
}

export function replaceEquipmentSpareParts(
  existing: EquipmentSparePart[],
  incoming: EquipmentSparePart[],
  familyId: EquipmentNomenclatureFamilyId
): EquipmentSparePart[] {
  const others = existing.filter((item) => item.familyId !== familyId);
  return [...others, ...incoming];
}

export function relinkEquipmentPartsWithStore(
  parts: EquipmentSparePart[],
  storeParts: SparePart[]
): EquipmentSparePart[] {
  return parts.map((part) => {
    if (part.matchSource === 'manual' && part.code_article) {
      return part;
    }
    const match = matchManufacturerRefToStore(part.manufacturerRef, storeParts);
    return {
      ...part,
      code_article: match.code_article,
      matchSource: match.matchSource,
    };
  });
}

export function filterEquipmentSpareParts(
  parts: EquipmentSparePart[],
  storeMap: Map<string, SparePart>,
  query: string,
  filters: EquipmentSparePartFilters,
  cylinders: number,
  units: number
): EquipmentSparePart[] {
  const q = normalizeSearchString(query.trim());
  const fRef = normalizeSearchString(filters.manufacturerRef.trim());
  const fDes = normalizeSearchString(filters.designation.trim());
  const fCode = normalizeSearchString(filters.code_article.trim());

  return parts.filter((part) => {
    if (fRef && !normalizeSearchString(part.manufacturerRef).includes(fRef)) {
      return false;
    }
    if (
      fDes &&
      !normalizeSearchString(`${part.designation} ${part.notes ?? ''}`).includes(fDes)
    ) {
      return false;
    }
    if (fCode && !normalizeSearchString(part.code_article).includes(fCode)) {
      return false;
    }
    if (filters.sectionNo && part.sectionNo !== filters.sectionNo) {
      return false;
    }
    if (filters.subsystem && part.subsystem !== filters.subsystem) {
      return false;
    }
    if (filters.baseQtyType && part.baseQtyType !== filters.baseQtyType) {
      return false;
    }

    const storePart = part.code_article
      ? storeMap.get(normalizeCodeKey(part.code_article))
      : undefined;
    const qtyInstalled = computeFleetQty(part, cylinders, 1);
    const needed = computeFleetQty(part, cylinders, units);
    const toOrder = storePart
      ? Math.max(0, needed - storePart.qte_totale - storePart.en_commande)
      : needed;
    const surplus = computeSurplusQty(part, storePart, cylinders, units);

    if (!matchNumericExpression(qtyInstalled, filters.qtyInstalled)) return false;
    if (!matchNumericExpression(needed, filters.fleetQty)) return false;
    if (!matchNumericExpression(toOrder, filters.toOrder)) return false;
    if (!matchNumericExpression(surplus, filters.surplus)) return false;

    if (filters.qte_totale.trim()) {
      if (!storePart || !matchNumericExpression(storePart.qte_totale, filters.qte_totale)) {
        return false;
      }
    }
    if (filters.en_da_cmd.trim()) {
      if (
        !storePart ||
        !matchNumericExpression(storePart.en_da + storePart.en_commande, filters.en_da_cmd)
      ) {
        return false;
      }
    }

    if (filters.status === 'CRITICAL' && !part.isCritical) return false;
    if (filters.status === 'LINKED' && !storePart) return false;
    if (filters.status === 'UNMATCHED' && Boolean(part.code_article)) return false;
    if (filters.status === 'RUPTURE' && (!storePart || storePart.qte_totale >= needed)) {
      return false;
    }
    if (
      filters.status === 'EN_COMMANDE' &&
      (!storePart || (storePart.en_da <= 0 && storePart.en_commande <= 0))
    ) {
      return false;
    }

    if (q) {
      const haystack = normalizeSearchString(
        `${part.manufacturerRef} ${part.sectionNo} ${part.subsystem} ${part.designation} ${part.code_article} ${part.notes ?? ''}`
      );
      if (!haystack.includes(q)) return false;
    }

    return true;
  });
}
