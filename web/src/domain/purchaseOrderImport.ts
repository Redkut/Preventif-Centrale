import type ExcelJS from 'exceljs';
import { OrderStatus, PurchaseOrder } from '../types/nocibe';

export interface ParsePurchaseOrdersResult {
  orders: PurchaseOrder[];
  addedCount: number;
  updatedCount: number;
  skippedCount: number;
  errors: string[];
}

function normalizeHeader(raw: unknown): string {
  return String(raw ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function normalizeText(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value).trim();
}

function normalizeOrderStatus(value: unknown): OrderStatus {
  const norm = normalizeHeader(value);
  if (!norm) return 'EN_ATTENTE';
  if (norm === 'livre' || norm === 'livree' || norm === 'livres' || norm === 'delivered') {
    return 'LIVRE';
  }
  if (norm === 'partiel' || norm === 'partielle' || norm === 'partial') {
    return 'PARTIEL';
  }
  if (norm === 'confirme' || norm === 'confirmee' || norm === 'confirmed') {
    return 'CONFIRME';
  }
  if (norm === 'annule' || norm === 'annulee' || norm === 'canceled' || norm === 'cancelled') {
    return 'ANNULE';
  }
  if (
    norm === 'en attente' ||
    norm === 'attente' ||
    norm === 'en cours' ||
    norm === 'pending'
  ) {
    return 'EN_ATTENTE';
  }
  return 'EN_ATTENTE';
}

type OrderFieldKey =
  | 'orderNumber'
  | 'daNumber'
  | 'lcNumber'
  | 'designation'
  | 'status'
  | 'linkedEquipment'
  | 'observation';

const HEADER_ALIASES: Record<OrderFieldKey, string[]> = {
  orderNumber: ['n', 'no', 'num', 'numero', 'ordre', 'ordernumber', 'order number'],
  daNumber: [
    'da',
    'n da',
    'no da',
    'num da',
    'numero da',
    'danumber',
    'da number',
    'demande achat',
    'demande d achat',
    'ref da',
  ],
  lcNumber: [
    'lc',
    'n lc',
    'no lc',
    'num lc',
    'numero lc',
    'lcnumber',
    'lc number',
    'commande',
    'n commande',
    'no commande',
    'bon commande',
    'bc',
  ],
  designation: ['designation', 'libelle', 'description', 'objet', 'article', 'intitule'],
  status: ['statut', 'status', 'etat', 'state'],
  linkedEquipment: [
    'equipement',
    'equipement concerne',
    'machine',
    'linkedequipment',
    'linked equipment',
    'materiel',
    'unite',
  ],
  observation: [
    'observation',
    'observations',
    'note',
    'notes',
    'commentaire',
    'commentaires',
    'remarque',
    'remarques',
  ],
};

function matchHeaderToField(header: string): OrderFieldKey | null {
  const norm = normalizeHeader(header);
  if (!norm) return null;
  for (const field of Object.keys(HEADER_ALIASES) as OrderFieldKey[]) {
    if (HEADER_ALIASES[field].includes(norm)) {
      return field;
    }
  }
  // Soft fallback matching
  if (norm.includes('da') && !norm.includes('date')) return 'daNumber';
  if (norm.includes('lc') || norm.includes('commande')) return 'lcNumber';
  if (norm.includes('designat') || norm.includes('libell') || norm.includes('descript')) {
    return 'designation';
  }
  if (norm.includes('statut') || norm.includes('status') || norm.includes('etat')) {
    return 'status';
  }
  if (norm.includes('equipement') || norm.includes('machine')) return 'linkedEquipment';
  if (norm.includes('observ') || norm.includes('comment') || norm.includes('remarq')) {
    return 'observation';
  }
  return null;
}

function mergeIncomingOrders(
  existing: PurchaseOrder[],
  incomingRows: Partial<PurchaseOrder>[]
): ParsePurchaseOrdersResult {
  const byDaKey = new Map<string, PurchaseOrder>();
  const result = existing.map((o) => {
    const key = normalizeHeader(o.daNumber);
    if (key) byDaKey.set(key, o);
    return o;
  });

  const indexById = new Map<string, number>();
  result.forEach((o, idx) => indexById.set(o.id, idx));

  let maxOrderNumber = result.reduce(
    (max, o) => (Number.isFinite(o.orderNumber) ? Math.max(max, o.orderNumber) : max),
    0
  );

  let addedCount = 0;
  let updatedCount = 0;
  let skippedCount = 0;
  const now = Date.now();

  incomingRows.forEach((row, idx) => {
    const daNumber = normalizeText(row.daNumber);
    const designation = normalizeText(row.designation);
    if (!daNumber && !designation) {
      skippedCount += 1;
      return;
    }

    const daKey = normalizeHeader(daNumber);
    const existingMatch = daKey ? byDaKey.get(daKey) : undefined;

    if (existingMatch) {
      const merged: PurchaseOrder = {
        ...existingMatch,
        daNumber: daNumber || existingMatch.daNumber,
        lcNumber: row.lcNumber !== undefined ? normalizeText(row.lcNumber) : existingMatch.lcNumber,
        designation: designation || existingMatch.designation,
        status: row.status ?? existingMatch.status,
        observation:
          row.observation !== undefined ? normalizeText(row.observation) : existingMatch.observation,
        linkedEquipment:
          row.linkedEquipment !== undefined
            ? normalizeText(row.linkedEquipment)
            : existingMatch.linkedEquipment,
      };
      const pos = indexById.get(existingMatch.id);
      if (pos !== undefined) {
        result[pos] = merged;
      }
      if (daKey) byDaKey.set(daKey, merged);
      updatedCount += 1;
    } else {
      maxOrderNumber += 1;
      const newOrder: PurchaseOrder = {
        id:
          row.id && normalizeText(row.id) && !indexById.has(normalizeText(row.id))
            ? normalizeText(row.id)
            : `po_${now}_${idx}`,
        orderNumber:
          typeof row.orderNumber === 'number' && Number.isFinite(row.orderNumber) && row.orderNumber > 0
            ? row.orderNumber
            : maxOrderNumber,
        daNumber: daNumber || `DA-IMP-${idx + 1}`,
        lcNumber: normalizeText(row.lcNumber),
        designation: designation || daNumber,
        status: row.status ?? 'EN_ATTENTE',
        observation: normalizeText(row.observation),
        linkedEquipment: normalizeText(row.linkedEquipment),
      };
      indexById.set(newOrder.id, result.length);
      if (daKey) byDaKey.set(daKey, newOrder);
      result.push(newOrder);
      addedCount += 1;
    }
  });

  return {
    orders: result,
    addedCount,
    updatedCount,
    skippedCount,
    errors: [],
  };
}

export function parsePurchaseOrdersJson(
  rawText: string,
  existing: PurchaseOrder[]
): ParsePurchaseOrdersResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch (err) {
    return {
      orders: existing,
      addedCount: 0,
      updatedCount: 0,
      skippedCount: 0,
      errors: [`JSON invalide : ${(err as Error).message}`],
    };
  }

  let rawList: unknown[] | null = null;
  if (Array.isArray(parsed)) {
    rawList = parsed;
  } else if (parsed && typeof parsed === 'object') {
    const obj = parsed as Record<string, unknown>;
    if (Array.isArray(obj.purchaseOrders)) rawList = obj.purchaseOrders;
    else if (Array.isArray(obj.orders)) rawList = obj.orders;
    else if (Array.isArray(obj.items)) rawList = obj.items;
  }

  if (!rawList) {
    return {
      orders: existing,
      addedCount: 0,
      updatedCount: 0,
      skippedCount: 0,
      errors: [
        'Le fichier JSON doit contenir un tableau de DA (ou { "purchaseOrders": [...] } / { "items": [...] }).',
      ],
    };
  }

  const incoming: Partial<PurchaseOrder>[] = rawList.map((entry) => {
    const r = (entry ?? {}) as Record<string, unknown>;
    return {
      id: typeof r.id === 'string' ? r.id : undefined,
      orderNumber: Number(r.orderNumber ?? r.ordre ?? r['N°']) || undefined,
      daNumber: normalizeText(r.daNumber ?? r.da ?? r['N° DA'] ?? r.numeroDa),
      lcNumber:
        r.lcNumber !== undefined || r.lc !== undefined || r['N° LC'] !== undefined
          ? normalizeText(r.lcNumber ?? r.lc ?? r['N° LC'])
          : undefined,
      designation: normalizeText(r.designation ?? r['Désignation'] ?? r.description ?? r.libelle),
      status: normalizeOrderStatus(r.status ?? r.statut ?? r['Statut']),
      linkedEquipment:
        r.linkedEquipment !== undefined ||
        r.equipement !== undefined ||
        r['Équipement'] !== undefined
          ? normalizeText(r.linkedEquipment ?? r.equipement ?? r['Équipement'])
          : undefined,
      observation:
        r.observation !== undefined || r['Observation'] !== undefined || r.note !== undefined
          ? normalizeText(r.observation ?? r['Observation'] ?? r.note)
          : undefined,
    };
  });

  const merged = mergeIncomingOrders(existing, incoming);
  if (merged.addedCount === 0 && merged.updatedCount === 0) {
    return {
      ...merged,
      errors: ['Aucune commande DA valide trouvée dans le fichier JSON.'],
    };
  }
  return merged;
}

function normalizeExcelCellValue(value: ExcelJS.CellValue): unknown {
  if (value === null || value === undefined) return '';
  if (typeof value === 'object') {
    if ('result' in value && value.result !== undefined) return value.result ?? '';
    if ('richText' in value && Array.isArray(value.richText)) {
      return value.richText.map((part) => part.text).join('');
    }
    if ('text' in value && typeof value.text === 'string') return value.text;
    if (value instanceof Date) return value.toISOString().slice(0, 10);
  }
  return value;
}

function parseCsvLine(line: string, delimiter: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function parseMatrixToOrders(
  rows: unknown[][],
  existing: PurchaseOrder[]
): ParsePurchaseOrdersResult {
  if (rows.length === 0) {
    return {
      orders: existing,
      addedCount: 0,
      updatedCount: 0,
      skippedCount: 0,
      errors: ['Le fichier ne contient aucune donnée.'],
    };
  }

  let headerRowIndex = -1;
  let colMap: Partial<Record<OrderFieldKey, number>> = {};

  for (let r = 0; r < Math.min(rows.length, 15); r += 1) {
    const candidateMap: Partial<Record<OrderFieldKey, number>> = {};
    let hits = 0;
    rows[r].forEach((cell, c) => {
      const field = matchHeaderToField(normalizeText(cell));
      if (field && candidateMap[field] === undefined) {
        candidateMap[field] = c;
        hits += 1;
      }
    });
    if (hits >= 2 && (candidateMap.daNumber !== undefined || candidateMap.designation !== undefined)) {
      headerRowIndex = r;
      colMap = candidateMap;
      break;
    }
  }

  if (headerRowIndex === -1) {
    return {
      orders: existing,
      addedCount: 0,
      updatedCount: 0,
      skippedCount: 0,
      errors: [
        'En-têtes non reconnus. Colonnes attendues : N° DA, N° LC, Désignation, Statut, Équipement, Observation.',
      ],
    };
  }

  const incoming: Partial<PurchaseOrder>[] = [];
  for (let r = headerRowIndex + 1; r < rows.length; r += 1) {
    const row = rows[r];
    if (!row || row.every((c) => normalizeText(c) === '')) continue;

    const getCell = (key: OrderFieldKey): string | undefined => {
      const col = colMap[key];
      if (col === undefined) return undefined;
      return normalizeText(row[col]);
    };

    const rawOrderNum = getCell('orderNumber');
    incoming.push({
      orderNumber: rawOrderNum ? Number(rawOrderNum) || undefined : undefined,
      daNumber: getCell('daNumber') ?? '',
      lcNumber: getCell('lcNumber'),
      designation: getCell('designation') ?? '',
      status: colMap.status !== undefined ? normalizeOrderStatus(getCell('status')) : 'EN_ATTENTE',
      linkedEquipment: getCell('linkedEquipment'),
      observation: getCell('observation'),
    });
  }

  const merged = mergeIncomingOrders(existing, incoming);
  if (merged.addedCount === 0 && merged.updatedCount === 0) {
    return {
      ...merged,
      errors: ['Aucune ligne de commande DA valide trouvée dans le fichier.'],
    };
  }
  return merged;
}

export async function parsePurchaseOrdersExcelOrCsv(
  file: File,
  existing: PurchaseOrder[]
): Promise<ParsePurchaseOrdersResult> {
  const lowerName = file.name.toLowerCase();
  if (lowerName.endsWith('.csv')) {
    const text = await file.text();
    const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
    if (lines.length === 0) {
      return {
        orders: existing,
        addedCount: 0,
        updatedCount: 0,
        skippedCount: 0,
        errors: ['Le fichier CSV est vide.'],
      };
    }
    const firstLine = lines[0];
    const delimiter =
      (firstLine.match(/;/g)?.length ?? 0) >= (firstLine.match(/,/g)?.length ?? 0)
        ? ';'
        : ',';
    const rows = lines.map((line) => parseCsvLine(line, delimiter));
    return parseMatrixToOrders(rows, existing);
  }

  const buffer = await file.arrayBuffer();
  const { default: ExcelJS } = await import('exceljs');
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(buffer);
  } catch (err) {
    return {
      orders: existing,
      addedCount: 0,
      updatedCount: 0,
      skippedCount: 0,
      errors: [`Impossible de lire le fichier Excel : ${(err as Error).message}`],
    };
  }

  const sheet = workbook.worksheets[0];
  if (!sheet) {
    return {
      orders: existing,
      addedCount: 0,
      updatedCount: 0,
      skippedCount: 0,
      errors: ['Le classeur Excel ne contient aucune feuille.'],
    };
  }

  const rows: unknown[][] = [];
  for (let r = 1; r <= sheet.rowCount; r += 1) {
    const row = sheet.getRow(r);
    const out: unknown[] = [];
    for (let c = 1; c <= sheet.columnCount; c += 1) {
      out.push(normalizeExcelCellValue(row.getCell(c).value));
    }
    rows.push(out);
  }

  return parseMatrixToOrders(rows, existing);
}
