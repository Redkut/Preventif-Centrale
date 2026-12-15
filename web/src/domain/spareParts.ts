import { SparePart, SparePartsMeta } from '../types/nocibe';

export const DEFAULT_SPARE_PARTS_META: SparePartsMeta = {
  lastUpdatedAt: null,
  lastUpdatedMonth: null,
  browserNotificationsEnabled: false,
};

export interface SparePartColumnFilters {
  code_article: string;
  description: string;
  famille: string;
  emplacement: string;
  unite_stockage: string;
  qte_dispo: string;
  qte_reservee: string;
  qte_totale: string;
  en_da: string;
  en_commande: string;
}

export const EMPTY_SPARE_PART_FILTERS: SparePartColumnFilters = {
  code_article: '',
  description: '',
  famille: '',
  emplacement: '',
  unite_stockage: '',
  qte_dispo: '',
  qte_reservee: '',
  qte_totale: '',
  en_da: '',
  en_commande: '',
};

export interface ParseSparePartsResult {
  items: SparePart[];
  errors: string[];
  duplicateCodes: string[];
}

export interface ImportPreviewSummary {
  totalIncoming: number;
  addedCount: number;
  updatedCount: number;
  unchangedCount: number;
  removedIfReplaceCount: number;
}

export function getCurrentMonthKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

export function isMonthlyUpdateDue(
  meta: SparePartsMeta | undefined,
  now: Date = new Date()
): boolean {
  const currentMonth = getCurrentMonthKey(now);
  return (meta?.lastUpdatedMonth ?? null) !== currentMonth;
}

function normalizeText(value: unknown): string {
  return typeof value === 'string'
    ? value.trim()
    : value == null
    ? ''
    : String(value).trim();
}

function normalizeNumber(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const cleaned = value.trim().replace(/\s+/g, '').replace(',', '.');
    if (!cleaned) return 0;
    const parsed = Number(cleaned);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

function normalizeSearchString(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export function parseSparePartsJson(rawText: string): ParseSparePartsResult {
  const errors: string[] = [];
  const duplicateCodes: string[] = [];

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch (err) {
    return {
      items: [],
      errors: [`JSON invalide : ${(err as Error).message}`],
      duplicateCodes: [],
    };
  }

  let rawArray: unknown[] | null = null;
  if (Array.isArray(parsed)) {
    rawArray = parsed;
  } else if (parsed && typeof parsed === 'object') {
    const obj = parsed as Record<string, unknown>;
    if (Array.isArray(obj.items)) rawArray = obj.items;
    else if (Array.isArray(obj.spareParts)) rawArray = obj.spareParts;
  }

  if (!rawArray) {
    return {
      items: [],
      errors: ['Le fichier JSON doit contenir un tableau d\'articles (ou { "items": [...] }).'],
      duplicateCodes: [],
    };
  }

  const byCode = new Map<string, SparePart>();
  const seenDuplicates = new Set<string>();

  rawArray.forEach((entry, index) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      errors.push(`Ligne ${index + 1} : objet invalide ignoré.`);
      return;
    }

    const row = entry as Record<string, unknown>;
    const code = normalizeText(row.code_article);
    if (!code) {
      errors.push(`Ligne ${index + 1} : "code_article" manquant ou vide.`);
      return;
    }

    const item: SparePart = {
      code_article: code,
      famille: normalizeText(row.famille),
      emplacement: normalizeText(row.emplacement ?? row.entite),
      unite_stockage: normalizeText(row.unite_stockage),
      qte_dispo: normalizeNumber(row.qte_dispo),
      qte_reservee: normalizeNumber(row.qte_reservee),
      qte_totale: normalizeNumber(row.qte_totale),
      en_da: normalizeNumber(row.en_da),
      en_commande: normalizeNumber(row.en_commande),
      description: normalizeText(row.description),
    };

    if (byCode.has(code) && !seenDuplicates.has(code)) {
      seenDuplicates.add(code);
      duplicateCodes.push(code);
    }
    byCode.set(code, item);
  });

  return {
    items: Array.from(byCode.values()),
    errors,
    duplicateCodes,
  };
}

function areSparePartsEqual(a: SparePart, b: SparePart): boolean {
  return (
    a.code_article === b.code_article &&
    a.famille === b.famille &&
    a.emplacement === b.emplacement &&
    a.unite_stockage === b.unite_stockage &&
    a.qte_dispo === b.qte_dispo &&
    a.qte_reservee === b.qte_reservee &&
    a.qte_totale === b.qte_totale &&
    a.en_da === b.en_da &&
    a.en_commande === b.en_commande &&
    a.description === b.description
  );
}

export function computeImportPreview(
  existing: SparePart[],
  incoming: SparePart[]
): ImportPreviewSummary {
  const existingMap = new Map(existing.map((item) => [item.code_article, item]));
  const incomingCodes = new Set(incoming.map((item) => item.code_article));

  let addedCount = 0;
  let updatedCount = 0;
  let unchangedCount = 0;

  for (const item of incoming) {
    const prev = existingMap.get(item.code_article);
    if (!prev) {
      addedCount += 1;
    } else if (areSparePartsEqual(prev, item)) {
      unchangedCount += 1;
    } else {
      updatedCount += 1;
    }
  }

  let removedIfReplaceCount = 0;
  for (const item of existing) {
    if (!incomingCodes.has(item.code_article)) {
      removedIfReplaceCount += 1;
    }
  }

  return {
    totalIncoming: incoming.length,
    addedCount,
    updatedCount,
    unchangedCount,
    removedIfReplaceCount,
  };
}

export function mergeSpareParts(
  existing: SparePart[],
  incoming: SparePart[]
): SparePart[] {
  const map = new Map<string, SparePart>();
  for (const item of existing) {
    map.set(item.code_article, item);
  }
  for (const item of incoming) {
    map.set(item.code_article, item);
  }
  return Array.from(map.values());
}

export function replaceSpareParts(incoming: SparePart[]): SparePart[] {
  return [...incoming];
}

export function matchNumericExpression(value: number, expression: string): boolean {
  const s = expression.trim().replace(',', '.');
  if (!s) return true;

  const rangeMatch = s.match(/^(-?\d+(?:\.\d+)?)\s*-\s*(-?\d+(?:\.\d+)?)$/);
  if (rangeMatch) {
    const min = Number(rangeMatch[1]);
    const max = Number(rangeMatch[2]);
    return value >= Math.min(min, max) && value <= Math.max(min, max);
  }

  const opMatch = s.match(/^(>=|<=|>|<|=)\s*(-?\d+(?:\.\d+)?)$/);
  if (opMatch) {
    const target = Number(opMatch[2]);
    switch (opMatch[1]) {
      case '>=':
        return value >= target;
      case '<=':
        return value <= target;
      case '>':
        return value > target;
      case '<':
        return value < target;
      case '=':
        return value === target;
    }
  }

  const exact = Number(s);
  if (!Number.isNaN(exact)) {
    return value === exact;
  }

  return true;
}

export function filterSpareParts(
  items: SparePart[],
  globalQuery: string,
  filters: SparePartColumnFilters
): SparePart[] {
  const q = normalizeSearchString(globalQuery.trim());
  const fCode = normalizeSearchString(filters.code_article.trim());
  const fDesc = normalizeSearchString(filters.description.trim());

  return items.filter((item) => {
    if (q) {
      const haystack = normalizeSearchString(
        `${item.code_article} ${item.description} ${item.famille} ${item.emplacement} ${item.unite_stockage}`
      );
      if (!haystack.includes(q)) return false;
    }

    if (fCode && !normalizeSearchString(item.code_article).includes(fCode)) {
      return false;
    }
    if (fDesc && !normalizeSearchString(item.description).includes(fDesc)) {
      return false;
    }
    if (filters.famille && item.famille !== filters.famille) {
      return false;
    }
    if (filters.emplacement && item.emplacement !== filters.emplacement) {
      return false;
    }
    if (filters.unite_stockage && item.unite_stockage !== filters.unite_stockage) {
      return false;
    }

    if (!matchNumericExpression(item.qte_dispo, filters.qte_dispo)) return false;
    if (!matchNumericExpression(item.qte_reservee, filters.qte_reservee)) return false;
    if (!matchNumericExpression(item.qte_totale, filters.qte_totale)) return false;
    if (!matchNumericExpression(item.en_da, filters.en_da)) return false;
    if (!matchNumericExpression(item.en_commande, filters.en_commande)) return false;

    return true;
  });
}

export function serializeSparePartsJson(items: SparePart[]): string {
  const clean = items.map((item) => ({
    code_article: item.code_article,
    famille: item.famille,
    emplacement: item.emplacement,
    unite_stockage: item.unite_stockage,
    qte_dispo: item.qte_dispo,
    qte_reservee: item.qte_reservee,
    qte_totale: item.qte_totale,
    en_da: item.en_da,
    en_commande: item.en_commande,
    description: item.description,
  }));
  return JSON.stringify(clean, null, 2);
}

export function estimateSparePartsByteSize(items: SparePart[]): number {
  const json = JSON.stringify(items);
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(json).length;
  }
  return json.length;
}

export function chunkSpareParts(
  items: SparePart[],
  maxBytesPerChunk: number = 450_000
): SparePart[][] {
  if (items.length === 0) return [];
  const encoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;
  const byteLen = (str: string) => (encoder ? encoder.encode(str).length : str.length);

  const chunks: SparePart[][] = [];
  let current: SparePart[] = [];
  let currentBytes = 2; // "[]"

  for (const item of items) {
    const itemBytes = byteLen(JSON.stringify(item)) + 1; // + ","
    if (current.length > 0 && currentBytes + itemBytes > maxBytesPerChunk) {
      chunks.push(current);
      current = [item];
      currentBytes = 2 + itemBytes;
    } else {
      current.push(item);
      currentBytes += itemBytes;
    }
  }

  if (current.length > 0) {
    chunks.push(current);
  }
  return chunks;
}
