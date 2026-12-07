import * as XLSX from 'xlsx';
import {
  BaseQtyType,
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
    subtitle: 'Hyundai Himsen 9H32/40 — 9 cylindres (GTG 1 à 4)',
    cylinders: 9,
    fleetUnits: 4,
  },
];

export type EquipmentSparePartStatusFilter =
  | 'ALL'
  | 'LINKED'
  | 'UNMATCHED'
  | 'RUPTURE'
  | 'EN_COMMANDE';

export interface EquipmentSparePartFilters {
  sectionNo: string;
  subsystem: string;
  status: EquipmentSparePartStatusFilter;
}

export const EMPTY_EQUIPMENT_SPARE_PART_FILTERS: EquipmentSparePartFilters = {
  sectionNo: '',
  subsystem: '',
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

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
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

  const variants = Array.from(
    new Set([
      targetCode,
      targetCode.replace(/-/g, ' '),
      targetCode.replace(/-/g, ''),
    ])
  ).filter((v) => v.length >= 4);

  const regexes = variants.map(
    (v) => new RegExp(`(^|[^A-Z0-9])${escapeRegex(v)}([^A-Z0-9]|$)`, 'i')
  );

  const matches = storeParts.filter((s) => {
    const desc = s.description || '';
    return regexes.some((rx) => rx.test(desc));
  });

  if (matches.length === 1) {
    return { code_article: matches[0].code_article, matchSource: 'auto-desc' };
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
      const baseQtyIdx = headers.findIndex(
        (h) => h.includes('qte de base') || h.includes('par cyl')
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
          weightIdx,
          notesIdx,
        },
      };
    }
  }
  return null;
}

export function parseEquipmentNomenclatureWorkbook(
  data: ArrayBuffer,
  familyId: EquipmentNomenclatureFamilyId,
  storeParts: SparePart[]
): ParseEquipmentNomenclatureResult {
  const errors: string[] = [];
  let workbook: XLSX.WorkBook;
  try {
    workbook = XLSX.read(data, { type: 'array' });
  } catch (err) {
    return {
      items: [],
      sheetName: '',
      stats: { total: 0, matchedByCode: 0, matchedByDesc: 0, unmatched: 0 },
      errors: [`Impossible de lire le fichier Excel : ${(err as Error).message}`],
    };
  }

  if (!workbook.SheetNames || workbook.SheetNames.length === 0) {
    return {
      items: [],
      sheetName: '',
      stats: { total: 0, matchedByCode: 0, matchedByDesc: 0, unmatched: 0 },
      errors: ['Le classeur Excel ne contient aucune feuille.'],
    };
  }

  let targetSheetName =
    workbook.SheetNames.find((name) =>
      normalizeHeader(name).includes('nomenclature')
    ) || '';

  let rows: unknown[][] = [];
  let headerMatch: { rowIndex: number; cols: ColumnMap } | null = null;

  if (targetSheetName) {
    const sheet = workbook.Sheets[targetSheetName];
    rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '' });
    headerMatch = detectHeaderRow(rows);
  } else {
    for (const name of workbook.SheetNames) {
      const sheet = workbook.Sheets[name];
      const candidateRows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
        header: 1,
        defval: '',
      });
      const candidateHeader = detectHeaderRow(candidateRows);
      if (candidateHeader) {
        targetSheetName = name;
        rows = candidateRows;
        headerMatch = candidateHeader;
        break;
      }
    }
  }

  if (!headerMatch) {
    return {
      items: [],
      sheetName: targetSheetName || workbook.SheetNames[0],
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
    const baseQtyType: BaseQtyType = rawBaseType.includes('cyl') ? 'Cyl' : 'Eng';
    const baseQty =
      cols.baseQtyIdx >= 0 ? normalizeNumber(row[cols.baseQtyIdx], 1) : 1;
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
  const q = query.trim().toLowerCase();
  return parts.filter((part) => {
    if (filters.sectionNo && part.sectionNo !== filters.sectionNo) {
      return false;
    }
    if (filters.subsystem && part.subsystem !== filters.subsystem) {
      return false;
    }

    const storePart = part.code_article
      ? storeMap.get(normalizeCodeKey(part.code_article))
      : undefined;
    const needed = computeFleetQty(part, cylinders, units);

    if (filters.status === 'LINKED' && !storePart) return false;
    if (filters.status === 'UNMATCHED' && Boolean(part.code_article)) return false;
    if (filters.status === 'RUPTURE' && (!storePart || storePart.qte_dispo >= needed)) {
      return false;
    }
    if (
      filters.status === 'EN_COMMANDE' &&
      (!storePart || (storePart.en_da <= 0 && storePart.en_commande <= 0))
    ) {
      return false;
    }

    if (q) {
      const haystack = `${part.manufacturerRef} ${part.sectionNo} ${part.subsystem} ${part.designation} ${part.code_article} ${part.notes}`.toLowerCase();
      if (!haystack.includes(q)) return false;
    }

    return true;
  });
}
