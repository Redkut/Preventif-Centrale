import {
  buildCustomTiersFromLegacyIntervals,
  getDefaultMaintenanceTiers,
} from '../domain/scheduleEngine';
import { getDefaultTurboUnits } from '../domain/turboManager';
import { DEFAULT_SPARE_PARTS_META } from '../domain/spareParts';
import {
  DefectStatus,
  Equipment,
  EquipmentCategory,
  EquipmentStatus,
  GanttCellType,
  MaintenanceOverride,
  MaintenanceTierConfig,
  MaintenanceTierType,
  NocibeStoreData,
  OrderStatus,
  TurboStatus,
  TurboUnit,
} from '../types/nocibe';
import { createSeedData } from './seedData';

export const STORAGE_KEY = 'nocibe_planning_web_v9';

const VALID_CATEGORIES = new Set<EquipmentCategory>([
  'GTG',
  'SDMO',
  'TURBO',
  'AUXILIARY',
  'COMPRESSOR',
  'BOILER',
  'OTHER',
]);

const VALID_STATUSES = new Set<EquipmentStatus>(['M', 'A', 'S']);

const VALID_CELL_TYPES = new Set<GanttCellType>([
  'OVERDUE',
  'MAJOR',
  'DONE',
  'INTERMEDIATE',
  'MINOR',
  'CLEAR',
]);

const VALID_ORDER_STATUSES = new Set<OrderStatus>([
  'LIVRE',
  'PARTIEL',
  'CONFIRME',
  'EN_ATTENTE',
  'ANNULE',
]);

const VALID_DEFECT_STATUSES = new Set<DefectStatus>([
  'OUVERT',
  'EN_COURS',
  'RESOLU',
]);

const VALID_TIER_TYPES = new Set<MaintenanceTierType>([
  'MINOR',
  'INTERMEDIATE',
  'MAJOR',
]);

const VALID_TURBO_STATUSES = new Set<TurboStatus>(['MONTE', 'EN_MAINTENANCE', 'STOCK']);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isNonNegativeFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function isPositiveFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

function isValidUndo(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return [value.before, value.after].every(
    (s) =>
      isRecord(s) &&
      (s.currentHours === undefined || isNonNegativeFiniteNumber(s.currentHours)) &&
      isNonNegativeFiniteNumber(s.lastMajorHours) &&
      typeof s.revisionEndMonth === 'string' &&
      typeof s.observationText === 'string'
  );
}

function normalizeBaseCountMap(raw: unknown): Record<string, number> | undefined {
  if (!isRecord(raw)) return undefined;
  const clean: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (Object.prototype.hasOwnProperty.call(raw, k) && isNonNegativeFiniteNumber(v)) {
      Object.defineProperty(clean, k, {
        value: v,
        writable: true,
        enumerable: true,
        configurable: true,
      });
    }
  }
  return clean;
}

function isLegacyTurboTiers(tiers: MaintenanceTierConfig[]): boolean {
  const intervals = tiers.map((t) => t.intervalHours).sort((a, b) => a - b);
  return (
    intervals.length === 3 &&
    intervals[0] === 4000 &&
    intervals[1] === 8000 &&
    intervals[2] === 16000
  );
}

function isLegacyGtgTiers(tiers: MaintenanceTierConfig[]): boolean {
  if (tiers.length !== 4) return false;
  const intervals = tiers.map((t) => t.intervalHours).sort((a, b) => a - b);
  return (
    intervals[0] === 3000 &&
    intervals[1] === 6000 &&
    intervals[2] === 9000 &&
    intervals[3] === 12000
  );
}

function isLegacySdmoTiers(tiers: MaintenanceTierConfig[]): boolean {
  if (tiers.length !== 3) return false;
  const intervals = tiers.map((t) => t.intervalHours).sort((a, b) => a - b);
  return intervals[0] === 2000 && intervals[1] === 4000 && intervals[2] === 8000;
}

function normalizeEquipment(eq: Equipment): Equipment {
  let tiers: MaintenanceTierConfig[];

  const isValidTier = (t: MaintenanceTierConfig | null | undefined): t is MaintenanceTierConfig =>
    Boolean(
      t &&
        isNonEmptyString(t.id) &&
        isPositiveFiniteNumber(t.intervalHours) &&
        isNonEmptyString(t.gammeLabel) &&
        VALID_TIER_TYPES.has(t.tierType)
    );

  if (eq.category === 'TURBO') {
    const validExisting = Array.isArray(eq.maintenanceTiers)
      ? eq.maintenanceTiers.filter(isValidTier)
      : [];

    if (validExisting.length === 0 || isLegacyTurboTiers(validExisting)) {
      tiers = getDefaultMaintenanceTiers(eq);
    } else {
      tiers = validExisting
        .map((t) => ({ ...t }))
        .sort((a, b) => a.intervalHours - b.intervalHours);
    }
  } else if (eq.category === 'GTG') {
    const validExisting = Array.isArray(eq.maintenanceTiers)
      ? eq.maintenanceTiers.filter(isValidTier)
      : [];

    if (validExisting.length === 0 || isLegacyGtgTiers(validExisting)) {
      tiers = getDefaultMaintenanceTiers(eq);
    } else {
      tiers = validExisting
        .map((t) => ({ ...t }))
        .sort((a, b) => a.intervalHours - b.intervalHours);
    }
  } else if (eq.category === 'SDMO') {
    const validExisting = Array.isArray(eq.maintenanceTiers)
      ? eq.maintenanceTiers.filter(isValidTier)
      : [];

    if (validExisting.length === 0 || isLegacySdmoTiers(validExisting)) {
      tiers = getDefaultMaintenanceTiers(eq);
    } else {
      tiers = validExisting
        .map((t) => ({ ...t }))
        .sort((a, b) => a.intervalHours - b.intervalHours);
    }
  } else if (Array.isArray(eq.maintenanceTiers) && eq.maintenanceTiers.length > 0) {
    const validExisting = eq.maintenanceTiers
      .filter(isValidTier)
      .map((t) => ({ ...t }))
      .sort((a, b) => a.intervalHours - b.intervalHours);

    tiers =
      validExisting.length > 0
        ? validExisting
        : buildCustomTiersFromLegacyIntervals(eq);
  } else {
    tiers = buildCustomTiersFromLegacyIntervals(eq);
  }

  const firstTier = tiers[0];
  const interTier =
    tiers.find((t) => t.tierType === 'INTERMEDIATE') ??
    tiers[Math.min(1, tiers.length - 1)] ??
    firstTier;
  const lastTier = tiers[tiers.length - 1] ?? firstTier;

  const safeBaseCounts = normalizeBaseCountMap(eq.baseCountBeforeLastMajor);

  return {
    ...eq,
    name: typeof eq.name === 'string' ? eq.name : '',
    previousHours: isNonNegativeFiniteNumber(eq.previousHours) ? eq.previousHours : eq.currentHours,
    monthlyAvgHours: isNonNegativeFiniteNumber(eq.monthlyAvgHours) ? eq.monthlyAvgHours : 0,
    lastMajorHours: isNonNegativeFiniteNumber(eq.lastMajorHours) ? eq.lastMajorHours : 0,
    lastMaintenanceCounterHours: isNonNegativeFiniteNumber(eq.lastMaintenanceCounterHours)
      ? eq.lastMaintenanceCounterHours
      : undefined,
    baseCountBeforeLastMajor: safeBaseCounts,
    hasHourCounter: typeof eq.hasHourCounter === 'boolean' ? eq.hasHourCounter : true,
    fixedCounter: typeof eq.fixedCounter === 'boolean' ? eq.fixedCounter : false,
    includeInPlanning: typeof eq.includeInPlanning === 'boolean' ? eq.includeInPlanning : true,
    defectText: typeof eq.defectText === 'string' ? eq.defectText : 'RAS',
    solutionText: typeof eq.solutionText === 'string' ? eq.solutionText : '',
    observationText: typeof eq.observationText === 'string' ? eq.observationText : '',
    revisionEndMonth: typeof eq.revisionEndMonth === 'string' ? eq.revisionEndMonth : '',
    linkedOrderRef: typeof eq.linkedOrderRef === 'string' ? eq.linkedOrderRef : '',
    maintenanceTiers: tiers,
    minorIntervalHours: firstTier.intervalHours,
    intermediateIntervalHours: interTier.intervalHours,
    majorIntervalHours: lastTier.intervalHours,
  };
}

function normalizeOverride(ov: MaintenanceOverride): MaintenanceOverride {
  const safeLabel = typeof ov.label === 'string' ? ov.label : '';
  const safeNote = typeof ov.note === 'string' ? ov.note : '';

  if (ov.id === 'gtg_3_2026_12' && safeLabel.trim() === '81k') {
    return {
      ...ov,
      label: 'Révision 12 000 h (Majeur)',
      gammeLabel: 'Révision 12 000 h (Majeur)',
      occurrenceNumber: ov.occurrenceNumber ?? 1,
      occurrenceLabel: ov.occurrenceLabel ?? '1re Maint.',
      targetCounterHours: ov.targetCounterHours ?? 80287,
      note:
        'Révision 12 000 h (Majeur) à planifier — Compteur actuel : 81 029 h (cible : 80 287 h)',
    };
  }
  return {
    ...ov,
    label: safeLabel,
    note: safeNote,
  };
}

export function normalizeStoreData(raw: NocibeStoreData): NocibeStoreData {
  const seed = createSeedData();
  const equipments = raw.equipments.map(normalizeEquipment);

  const profile = {
    id: isNonEmptyString(raw.profile.id) ? raw.profile.id : seed.profile.id,
    plantName: raw.profile.plantName.trim(),
    lastReadingDate: raw.profile.lastReadingDate.trim(),
    planningStartYear: Number.isFinite(raw.profile.planningStartYear)
      ? raw.profile.planningStartYear
      : seed.profile.planningStartYear,
    planningEndYear: Number.isFinite(raw.profile.planningEndYear)
      ? Math.max(seed.profile.planningEndYear, raw.profile.planningEndYear)
      : seed.profile.planningEndYear,
    signatories: Array.isArray(raw.profile.signatories)
      ? raw.profile.signatories.filter((s): s is string => typeof s === 'string')
      : [...seed.profile.signatories],
    diffusionList: Array.isArray(raw.profile.diffusionList)
      ? raw.profile.diffusionList.filter((s): s is string => typeof s === 'string')
      : [...seed.profile.diffusionList],
  };

  const hourReadings = raw.hourReadings.map((hr) => ({
    ...hr,
    note: typeof hr.note === 'string' ? hr.note : '',
    updatedCount: Number.isFinite(hr.updatedCount) ? hr.updatedCount : 0,
    createdAtMillis: Number.isFinite(hr.createdAtMillis) ? hr.createdAtMillis : Date.now(),
    entries: Array.isArray(hr.entries) ? hr.entries : undefined,
  }));

  return {
    profile,
    equipments,
    hourReadings,
    overrides: raw.overrides.map(normalizeOverride),
    purchaseOrders: raw.purchaseOrders.map((po) => ({ ...po })),
    defects: raw.defects.map((d) => ({ ...d })),
    turboUnits: raw.turboUnits?.length
      ? raw.turboUnits.map((t) => ({ ...t }))
      : getDefaultTurboUnits(equipments),
    spareParts: Array.isArray(raw.spareParts)
      ? raw.spareParts
          .filter((sp) => sp && typeof sp.code_article === 'string' && sp.code_article.trim().length > 0)
          .map((sp) => ({
            code_article: String(sp.code_article).trim(),
            famille: typeof sp.famille === 'string' ? sp.famille : '',
            emplacement:
              typeof sp.emplacement === 'string'
                ? sp.emplacement
                : typeof (sp as { entite?: unknown }).entite === 'string'
                  ? String((sp as { entite?: unknown }).entite)
                  : '',
            unite_stockage: typeof sp.unite_stockage === 'string' ? sp.unite_stockage : '',
            qte_dispo: Number.isFinite(Number(sp.qte_dispo)) ? Number(sp.qte_dispo) : 0,
            qte_reservee: Number.isFinite(Number(sp.qte_reservee)) ? Number(sp.qte_reservee) : 0,
            qte_totale: Number.isFinite(Number(sp.qte_totale)) ? Number(sp.qte_totale) : 0,
            en_da: Number.isFinite(Number(sp.en_da)) ? Number(sp.en_da) : 0,
            en_commande: Number.isFinite(Number(sp.en_commande)) ? Number(sp.en_commande) : 0,
            description: typeof sp.description === 'string' ? sp.description : '',
          }))
      : [],
    sparePartsMeta: raw.sparePartsMeta
      ? {
          lastUpdatedAt:
            typeof raw.sparePartsMeta.lastUpdatedAt === 'string'
              ? raw.sparePartsMeta.lastUpdatedAt
              : null,
          lastUpdatedMonth:
            typeof raw.sparePartsMeta.lastUpdatedMonth === 'string'
              ? raw.sparePartsMeta.lastUpdatedMonth
              : null,
          lastImportFileName:
            typeof raw.sparePartsMeta.lastImportFileName === 'string'
              ? raw.sparePartsMeta.lastImportFileName
              : undefined,
          browserNotificationsEnabled: Boolean(raw.sparePartsMeta.browserNotificationsEnabled),
        }
      : { ...DEFAULT_SPARE_PARTS_META },
  };
}

export type ParseImportResult =
  | { ok: true; data: NocibeStoreData }
  | { ok: false; error: string };

export function parseAndValidateImportJson(rawText: string): ParseImportResult {
  if (typeof rawText !== 'string' || rawText.trim().length === 0) {
    return { ok: false, error: 'Le fichier JSON est vide.' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { ok: false, error: 'Syntaxe JSON invalide.' };
  }

  if (!isRecord(parsed)) {
    return { ok: false, error: 'La racine du JSON doit être un objet.' };
  }

  if (!isRecord(parsed.profile)) {
    return { ok: false, error: 'Section "profile" manquante ou invalide.' };
  }
  if (!isNonEmptyString(parsed.profile.plantName)) {
    return { ok: false, error: 'Champ "profile.plantName" manquant ou vide.' };
  }
  if (!isNonEmptyString(parsed.profile.lastReadingDate)) {
    return { ok: false, error: 'Champ "profile.lastReadingDate" manquant ou vide.' };
  }
  if (
    parsed.profile.planningStartYear !== undefined &&
    !Number.isFinite(parsed.profile.planningStartYear)
  ) {
    return { ok: false, error: 'Champ "profile.planningStartYear" invalide.' };
  }
  if (
    parsed.profile.planningEndYear !== undefined &&
    !Number.isFinite(parsed.profile.planningEndYear)
  ) {
    return { ok: false, error: 'Champ "profile.planningEndYear" invalide.' };
  }

  if (!Array.isArray(parsed.equipments) || parsed.equipments.length === 0) {
    return { ok: false, error: 'La liste "equipments" est manquante ou vide.' };
  }

  for (let i = 0; i < parsed.equipments.length; i++) {
    const eq = parsed.equipments[i];
    if (!isRecord(eq)) {
      return { ok: false, error: `Équipement #${i + 1} invalide.` };
    }
    if (!isNonEmptyString(eq.id) || !isNonEmptyString(eq.code)) {
      return { ok: false, error: `Équipement #${i + 1} sans identifiant ou code.` };
    }
    if (typeof eq.name !== 'string') {
      return { ok: false, error: `Nom invalide sur l'équipement "${eq.code}".` };
    }
    if (!VALID_CATEGORIES.has(eq.category as EquipmentCategory)) {
      return { ok: false, error: `Catégorie invalide sur l'équipement "${eq.code}".` };
    }
    if (!VALID_STATUSES.has(eq.status as EquipmentStatus)) {
      return { ok: false, error: `Statut invalide sur l'équipement "${eq.code}".` };
    }
    if (!isNonNegativeFiniteNumber(eq.currentHours)) {
      return { ok: false, error: `Compteur horaire invalide sur "${eq.code}".` };
    }
    if (eq.previousHours !== undefined && !isNonNegativeFiniteNumber(eq.previousHours)) {
      return { ok: false, error: `Compteur précédent invalide sur "${eq.code}".` };
    }
    if (eq.monthlyAvgHours !== undefined && !isNonNegativeFiniteNumber(eq.monthlyAvgHours)) {
      return { ok: false, error: `Moyenne mensuelle invalide sur "${eq.code}".` };
    }
    if (eq.lastMajorHours !== undefined && !isNonNegativeFiniteNumber(eq.lastMajorHours)) {
      return { ok: false, error: `Compteur dernière révision majeure invalide sur "${eq.code}".` };
    }
    if (
      eq.lastMaintenanceCounterHours !== undefined &&
      !isNonNegativeFiniteNumber(eq.lastMaintenanceCounterHours)
    ) {
      return { ok: false, error: `Compteur dernière maintenance invalide sur "${eq.code}".` };
    }
    if (eq.minorIntervalHours !== undefined && !isNonNegativeFiniteNumber(eq.minorIntervalHours)) {
      return { ok: false, error: `Palier mineur invalide sur "${eq.code}".` };
    }
    if (
      eq.intermediateIntervalHours !== undefined &&
      !isNonNegativeFiniteNumber(eq.intermediateIntervalHours)
    ) {
      return { ok: false, error: `Palier intermédiaire invalide sur "${eq.code}".` };
    }
    if (eq.majorIntervalHours !== undefined && !isNonNegativeFiniteNumber(eq.majorIntervalHours)) {
      return { ok: false, error: `Palier majeur invalide sur "${eq.code}".` };
    }
    if (eq.maintenanceTiers !== undefined) {
      if (!Array.isArray(eq.maintenanceTiers)) {
        return { ok: false, error: `Liste "maintenanceTiers" invalide sur "${eq.code}".` };
      }
      for (let tIdx = 0; tIdx < eq.maintenanceTiers.length; tIdx++) {
        const tier = eq.maintenanceTiers[tIdx];
        if (
          !isRecord(tier) ||
          !isNonEmptyString(tier.id) ||
          !isNonEmptyString(tier.gammeLabel) ||
          !isPositiveFiniteNumber(tier.intervalHours) ||
          !VALID_TIER_TYPES.has(tier.tierType as MaintenanceTierType)
        ) {
          return {
            ok: false,
            error: `Palier de maintenance #${tIdx + 1} invalide sur "${eq.code}".`,
          };
        }
      }
    }
    if (eq.baseCountBeforeLastMajor !== undefined) {
      if (!isRecord(eq.baseCountBeforeLastMajor)) {
        return {
          ok: false,
          error: `Historique "baseCountBeforeLastMajor" invalide sur "${eq.code}".`,
        };
      }
      for (const [k, v] of Object.entries(eq.baseCountBeforeLastMajor)) {
        if (
          !Object.prototype.hasOwnProperty.call(eq.baseCountBeforeLastMajor, k) ||
          !isNonNegativeFiniteNumber(v)
        ) {
          return {
            ok: false,
            error: `Compteur d'occurrences "${k}" invalide sur "${eq.code}".`,
          };
        }
      }
    }
  }

  if (!Array.isArray(parsed.hourReadings)) {
    return { ok: false, error: 'La collection "hourReadings" est manquante ou invalide.' };
  }
  for (let i = 0; i < parsed.hourReadings.length; i++) {
    const hr = parsed.hourReadings[i];
    if (!isRecord(hr) || !isNonEmptyString(hr.id) || !isNonEmptyString(hr.readingDate)) {
      return { ok: false, error: `Relevé horaire #${i + 1} invalide.` };
    }
    if (hr.note !== undefined && typeof hr.note !== 'string') {
      return { ok: false, error: `Note invalide sur le relevé horaire #${i + 1}.` };
    }
    if (hr.updatedCount !== undefined && !isNonNegativeFiniteNumber(hr.updatedCount)) {
      return { ok: false, error: `Compteur de mises à jour invalide sur le relevé #${i + 1}.` };
    }
    if (hr.createdAtMillis !== undefined && !isNonNegativeFiniteNumber(hr.createdAtMillis)) {
      return { ok: false, error: `Horodatage invalide sur le relevé #${i + 1}.` };
    }
  }

  if (!Array.isArray(parsed.overrides)) {
    return { ok: false, error: 'La collection "overrides" est manquante ou invalide.' };
  }
  for (let i = 0; i < parsed.overrides.length; i++) {
    const ov = parsed.overrides[i];
    if (
      !isRecord(ov) ||
      !isNonEmptyString(ov.id) ||
      !isNonEmptyString(ov.equipmentKey) ||
      typeof ov.year !== 'number' ||
      !Number.isInteger(ov.year) ||
      typeof ov.month !== 'number' ||
      !Number.isInteger(ov.month) ||
      ov.month < 1 ||
      ov.month > 12 ||
      typeof ov.label !== 'string' ||
      !VALID_CELL_TYPES.has(ov.cellType as GanttCellType) ||
      (ov.note !== undefined && typeof ov.note !== 'string') ||
      (ov.gammeLabel !== undefined && typeof ov.gammeLabel !== 'string') ||
      (ov.occurrenceLabel !== undefined && typeof ov.occurrenceLabel !== 'string') ||
      (ov.occurrenceNumber !== undefined && !isNonNegativeFiniteNumber(ov.occurrenceNumber)) ||
      (ov.targetCounterHours !== undefined && !isNonNegativeFiniteNumber(ov.targetCounterHours)) ||
      (ov.tierType !== undefined && !VALID_TIER_TYPES.has(ov.tierType as MaintenanceTierType)) ||
      (ov.completionCounterHours !== undefined &&
        !isNonNegativeFiniteNumber(ov.completionCounterHours)) ||
      (ov.undo !== undefined && !isValidUndo(ov.undo))
    ) {
      return { ok: false, error: `Entrée de planning #${i + 1} invalide.` };
    }
  }

  if (!Array.isArray(parsed.purchaseOrders)) {
    return { ok: false, error: 'La collection "purchaseOrders" est manquante ou invalide.' };
  }
  for (let i = 0; i < parsed.purchaseOrders.length; i++) {
    const po = parsed.purchaseOrders[i];
    if (
      !isRecord(po) ||
      !isNonEmptyString(po.id) ||
      typeof po.designation !== 'string' ||
      !VALID_ORDER_STATUSES.has(po.status as OrderStatus)
    ) {
      return { ok: false, error: `Commande DA #${i + 1} invalide.` };
    }
  }

  if (!Array.isArray(parsed.defects)) {
    return { ok: false, error: 'La collection "defects" est manquante ou invalide.' };
  }
  for (let i = 0; i < parsed.defects.length; i++) {
    const def = parsed.defects[i];
    if (
      !isRecord(def) ||
      !isNonEmptyString(def.id) ||
      !isNonEmptyString(def.equipmentName) ||
      typeof def.description !== 'string' ||
      !VALID_DEFECT_STATUSES.has(def.status as DefectStatus)
    ) {
      return { ok: false, error: `Défaut #${i + 1} invalide.` };
    }
  }

  if (parsed.turboUnits !== undefined) {
    if (!Array.isArray(parsed.turboUnits)) {
      return { ok: false, error: 'La collection "turboUnits" est invalide.' };
    }
    for (let i = 0; i < parsed.turboUnits.length; i++) {
      const t = parsed.turboUnits[i];
      if (
        !isRecord(t) ||
        !isNonEmptyString(t.id) ||
        !isNonEmptyString(t.serialNumber) ||
        !(t.mountedOnGtgId === null || isNonEmptyString(t.mountedOnGtgId)) ||
        !isNonNegativeFiniteNumber(t.mountedAtGtgHours) ||
        !isNonNegativeFiniteNumber(t.hoursSinceOverhaul) ||
        !isNonNegativeFiniteNumber(t.cartridgeHours) ||
        !VALID_TURBO_STATUSES.has(t.status as TurboUnit['status'])
      ) {
        return { ok: false, error: `Turbo #${i + 1} invalide.` };
      }
    }
  }

  return {
    ok: true,
    data: normalizeStoreData(parsed as unknown as NocibeStoreData),
  };
}

export function importStoreJson(rawText: string, userId?: string): ParseImportResult {
  const result = parseAndValidateImportJson(rawText);
  if (result.ok) {
    saveStoreData(result.data, userId);
  }
  return result;
}

function getStorageKey(userId?: string): string {
  return userId ? `${STORAGE_KEY}_${encodeURIComponent(userId)}` : STORAGE_KEY;
}

export function loadStoreData(userId?: string): NocibeStoreData {
  const key = getStorageKey(userId);
  try {
    const raw = localStorage.getItem(key);
    if (!raw) {
      const seed = createSeedData();
      saveStoreData(seed, userId);
      return seed;
    }
    const parsed = parseAndValidateImportJson(raw);
    if (!parsed.ok) {
      const seed = createSeedData();
      saveStoreData(seed, userId);
      return seed;
    }
    return parsed.data;
  } catch {
    const seed = createSeedData();
    saveStoreData(seed, userId);
    return seed;
  }
}

export function saveStoreData(data: NocibeStoreData, userId?: string): void {
  try {
    localStorage.setItem(getStorageKey(userId), JSON.stringify(data));
  } catch {
    // Ignore quota errors
  }
}

export function resetStoreData(userId?: string): NocibeStoreData {
  const seed = createSeedData();
  saveStoreData(seed, userId);
  return seed;
}

export function exportStoreJson(data: NocibeStoreData): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `nocibe-planning-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}
