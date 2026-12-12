import {
  DefectRecord,
  Equipment,
  EquipmentCategory,
  HourReading,
  HourReadingItem,
  PurchaseOrder,
} from '../types/nocibe';

function normalizeToken(value: string): string {
  return value.trim().replace(/\s+/g, ' ').toUpperCase();
}

function splitCodePrefixAndNumber(normalizedCode: string): {
  prefix: string;
  num: number;
} | null {
  const m = /^([A-Z0-9\s]+?)\s*(\d+)$/.exec(normalizedCode);
  if (!m) return null;
  const prefix = m[1].replace(/\s+/g, '');
  const num = Number(m[2]);
  if (!prefix || !Number.isFinite(num)) return null;
  return { prefix, num };
}

/**
 * Vérifie si un équipement correspond à une référence texte (ex: "GTG 2",
 * "GTG 2 / SDMO 4", "SDMO 1..8", "GTG 1-4" ou le nom de l'équipement).
 */
export function matchesEquipmentReference(
  eq: Pick<Equipment, 'id' | 'code' | 'name'>,
  rawRef: string
): boolean {
  if (typeof rawRef !== 'string') return false;
  const cleanRef = normalizeToken(rawRef);
  if (!cleanRef) return false;

  const eqCode = normalizeToken(eq.code);
  const eqCodeCompact = eqCode.replace(/\s+/g, '');
  const eqName = normalizeToken(eq.name);
  const eqParts = splitCodePrefixAndNumber(eqCode);

  if (cleanRef === eqCode || cleanRef === eqName) return true;

  const segments = cleanRef
    .split(/[\/,;&]+/)
    .map((s) => normalizeToken(s))
    .filter(Boolean);

  for (const seg of segments) {
    if (seg === eqCode || seg === eqName) return true;
    const segCompact = seg.replace(/\s+/g, '');
    if (eqCodeCompact && segCompact === eqCodeCompact) return true;

    const rangeMatch = /^([A-Z0-9\s]+?)\s*(\d+)\s*(?:\.\.|-|À|A)\s*(\d+)$/.exec(seg);
    if (rangeMatch && eqParts) {
      const rangePrefix = rangeMatch[1].replace(/\s+/g, '');
      const start = Number(rangeMatch[2]);
      const end = Number(rangeMatch[3]);
      const lo = Math.min(start, end);
      const hi = Math.max(start, end);
      if (rangePrefix === eqParts.prefix && eqParts.num >= lo && eqParts.num <= hi) {
        return true;
      }
    }
  }

  return false;
}

/**
 * Retourne toutes les commandes DA / LC rattachées à un équipement
 * (via po.linkedEquipment ou via eq.linkedOrderRef).
 */
export function getLinkedOrdersForEquipment(
  eq: Pick<Equipment, 'id' | 'code' | 'name' | 'linkedOrderRef'>,
  orders: PurchaseOrder[]
): PurchaseOrder[] {
  const eqOrderTokens = (eq.linkedOrderRef ?? '')
    .split(/[\/,;&]+/)
    .map((s) => normalizeToken(s).replace(/\s+/g, ''))
    .filter(Boolean);

  return orders.filter((po) => {
    if (matchesEquipmentReference(eq, po.linkedEquipment)) {
      return true;
    }
    if (eqOrderTokens.length > 0) {
      const daToken = normalizeToken(po.daNumber ?? '').replace(/\s+/g, '');
      const lcToken = normalizeToken(po.lcNumber ?? '').replace(/\s+/g, '');
      if (
        (daToken && eqOrderTokens.includes(daToken)) ||
        (lcToken && eqOrderTokens.includes(lcToken))
      ) {
        return true;
      }
    }
    return false;
  });
}

/**
 * Retourne tous les défauts rattachés à un équipement.
 */
export function getLinkedDefectsForEquipment(
  eq: Pick<Equipment, 'id' | 'code' | 'name'>,
  defects: DefectRecord[]
): DefectRecord[] {
  return defects.filter((d) => matchesEquipmentReference(eq, d.equipmentName));
}

/**
 * Génère les entrées détaillées (`entries`) d'un relevé hebdomadaire en comparant
 * les compteurs avant et après saisie.
 */
export function buildWeeklyReadingEntries(
  prevEquipments: Equipment[],
  updatedEquipments: Equipment[]
): HourReadingItem[] {
  const prevById = new Map<string, Equipment>();
  for (const p of prevEquipments) {
    prevById.set(p.id, p);
  }

  return updatedEquipments
    .filter((eq) => eq.hasHourCounter)
    .map((eq) => {
      const prev = prevById.get(eq.id);
      const previousHours = prev ? prev.currentHours : eq.previousHours;
      const currentHours = eq.currentHours;
      const deltaHours = Math.round((currentHours - previousHours) * 100) / 100;
      return {
        equipmentId: eq.id,
        code: eq.code,
        name: eq.name,
        category: eq.category,
        status: eq.status,
        previousHours,
        currentHours,
        deltaHours,
      };
    });
}

/**
 * Convertit une date au format DD/MM/YYYY ou YYYY-MM-DD en timestamp UTC (ms).
 */
export function parseFrenchOrIsoDateToMillis(
  dateStr: string,
  fallbackMillis = 0
): number {
  if (typeof dateStr !== 'string') return fallbackMillis;
  const trimmed = dateStr.trim();
  const fr = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(trimmed);
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(trimmed);

  let year: number;
  let month: number;
  let day: number;
  if (fr) {
    day = Number(fr[1]);
    month = Number(fr[2]);
    year = Number(fr[3]);
  } else if (iso) {
    year = Number(iso[1]);
    month = Number(iso[2]);
    day = Number(iso[3]);
  } else {
    return fallbackMillis;
  }

  const dt = new Date(Date.UTC(year, month - 1, day));
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() !== month - 1 ||
    dt.getUTCDate() !== day
  ) {
    return fallbackMillis;
  }
  return dt.getTime();
}

export interface EquipmentHistoryPoint {
  readingId: string;
  readingDate: string;
  timestamp: number;
  previousHours: number;
  currentHours: number;
  deltaHours: number;
  note: string;
}

/**
 * Extrait la série chronologique des relevés d'un équipement (triée du plus ancien au plus récent).
 */
export function buildEquipmentHistorySeries(
  eq: Pick<Equipment, 'id' | 'code'>,
  hourReadings: HourReading[]
): EquipmentHistoryPoint[] {
  const targetCode = normalizeToken(eq.code);
  const points: EquipmentHistoryPoint[] = [];

  for (const r of hourReadings) {
    if (!Array.isArray(r.entries) || r.entries.length === 0) continue;
    const match = r.entries.find(
      (en) =>
        en.equipmentId === eq.id || normalizeToken(en.code) === targetCode
    );
    if (!match) continue;

    const timestamp = parseFrenchOrIsoDateToMillis(
      r.readingDate,
      r.createdAtMillis || 0
    );
    points.push({
      readingId: r.id,
      readingDate: r.readingDate,
      timestamp,
      previousHours: match.previousHours,
      currentHours: match.currentHours,
      deltaHours: match.deltaHours,
      note: r.note,
    });
  }

  points.sort((a, b) => a.timestamp - b.timestamp);
  return points;
}

export interface MonthlyAvgSuggestion {
  equipmentId: string;
  code: string;
  name: string;
  category: EquipmentCategory;
  currentMonthlyAvg: number;
  suggestedMonthlyAvg: number;
  sampleCount: number;
  daysSpan: number;
  totalDeltaHours: number;
}

/**
 * Calcule la cadence mensuelle suggérée (h/mois) pour chaque équipement à compteur non fixe
 * à partir de l'historique réel des relevés.
 */
export function computeSuggestedMonthlyAvgHours(
  equipments: Equipment[],
  hourReadings: HourReading[]
): MonthlyAvgSuggestion[] {
  return equipments
    .filter((eq) => eq.hasHourCounter && !eq.fixedCounter)
    .map((eq) => {
      const series = buildEquipmentHistorySeries(eq, hourReadings);
      if (series.length >= 2) {
        const first = series[0];
        const last = series[series.length - 1];
        const daysSpan = Math.max(0, (last.timestamp - first.timestamp) / 86400000);
        const totalDeltaHours =
          Math.round((last.currentHours - first.currentHours) * 100) / 100;

        if (daysSpan >= 1 && totalDeltaHours >= 0) {
          const suggestedMonthlyAvg = Math.max(
            0,
            Math.round((totalDeltaHours / daysSpan) * 30.4375)
          );
          return {
            equipmentId: eq.id,
            code: eq.code,
            name: eq.name,
            category: eq.category,
            currentMonthlyAvg: eq.monthlyAvgHours,
            suggestedMonthlyAvg,
            sampleCount: series.length,
            daysSpan: Math.round(daysSpan),
            totalDeltaHours,
          };
        }
      }

      const fallbackDelta = Math.max(
        0,
        Math.round((eq.currentHours - eq.previousHours) * 100) / 100
      );
      return {
        equipmentId: eq.id,
        code: eq.code,
        name: eq.name,
        category: eq.category,
        currentMonthlyAvg: eq.monthlyAvgHours,
        suggestedMonthlyAvg: eq.monthlyAvgHours,
        sampleCount: series.length,
        daysSpan: 0,
        totalDeltaHours: fallbackDelta,
      };
    });
}
