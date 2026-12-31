export type EquipmentCategory = 'GTG' | 'SDMO' | 'TURBO' | 'AUXILIARY' | 'COMPRESSOR' | 'BOILER' | 'OTHER';

export const EQUIPMENT_CATEGORY_LABELS: Record<EquipmentCategory, string> = {
  GTG: 'Groupes GTG (Hyundai)',
  SDMO: 'Groupes SDMO (Mitsubishi)',
  TURBO: 'Turbocompresseurs GTG',
  AUXILIARY: 'Auxiliaires (Alfa Laval)',
  COMPRESSOR: 'Compresseurs',
  BOILER: 'Chaudières',
  OTHER: 'Autres équipements',
};

export type EquipmentStatus = 'M' | 'A' | 'S';

export const EQUIPMENT_STATUS_LABELS: Record<EquipmentStatus, string> = {
  M: 'En marche',
  A: 'Arrêté / Hors service',
  S: 'Surveillance',
};

export type OrderStatus = 'LIVRE' | 'PARTIEL' | 'CONFIRME' | 'EN_ATTENTE' | 'ANNULE';

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  LIVRE: 'Livré',
  PARTIEL: 'Partiel',
  CONFIRME: 'Confirmé',
  EN_ATTENTE: 'En attente',
  ANNULE: 'Annulé',
};

export type DefectStatus = 'OUVERT' | 'EN_COURS' | 'RESOLU';

export const DEFECT_STATUS_LABELS: Record<DefectStatus, string> = {
  OUVERT: 'Ouvert',
  EN_COURS: 'En cours',
  RESOLU: 'Résolu',
};

export type GanttCellType = 'OVERDUE' | 'MAJOR' | 'DONE' | 'INTERMEDIATE' | 'MINOR' | 'CLEAR';

export const GANTT_CELL_LABELS: Record<GanttCellType, string> = {
  OVERDUE: 'Imminent ou en retard',
  MAJOR: 'Entretien majeur',
  DONE: 'Déjà effectué',
  INTERMEDIATE: 'Maintenance intermédiaire',
  MINOR: 'Maintenance mineure',
  CLEAR: 'Effacé',
};

export type MaintenanceTierType = 'MINOR' | 'INTERMEDIATE' | 'MAJOR';

export interface MaintenanceTierConfig {
  id: string;
  intervalHours: number;
  gammeLabel: string;
  tierType: MaintenanceTierType;
}

export interface PlantProfile {
  id: string;
  plantName: string;
  lastReadingDate: string;
  planningStartYear: number;
  planningEndYear: number;
  signatories: string[];
  diffusionList: string[];
}

export interface Equipment {
  id: string;
  orderNumber: number;
  code: string;
  name: string;
  category: EquipmentCategory;
  status: EquipmentStatus;
  currentHours: number;
  previousHours: number;
  hasHourCounter: boolean;
  fixedCounter: boolean;
  monthlyAvgHours: number;
  lastMajorHours: number;
  lastMaintenanceDate?: string;
  lastMaintenanceGamme?: string;
  lastMaintenanceCounterHours?: number;
  maintenanceTiers?: MaintenanceTierConfig[];
  baseCountBeforeLastMajor?: Record<string, number>;
  defectText: string;
  solutionText: string;
  observationText: string;
  revisionEndMonth: string;
  linkedOrderRef: string;
  includeInPlanning: boolean;
  minorIntervalHours: number;
  intermediateIntervalHours: number;
  majorIntervalHours: number;
}

export interface HourReadingItem {
  equipmentId: string;
  code: string;
  name: string;
  category: EquipmentCategory;
  status: EquipmentStatus;
  previousHours: number;
  currentHours: number;
  deltaHours: number;
}

export interface HourReading {
  id: string;
  readingDate: string;
  note: string;
  updatedCount: number;
  totalGtgHours?: number;
  totalSdmoHours?: number;
  createdAtMillis: number;
  entries?: HourReadingItem[];
}

export interface MaintenanceSnapshot {
  currentHours?: number;
  lastMajorHours: number;
  lastMaintenanceGamme?: string;
  lastMaintenanceCounterHours?: number;
  lastMaintenanceDate?: string;
  baseCountBeforeLastMajor?: Record<string, number>;
  revisionEndMonth: string;
  observationText: string;
}

export interface MaintenanceOverride {
  tierType?: MaintenanceTierType;
  completionCounterHours?: number;
  undo?: { before: MaintenanceSnapshot; after: MaintenanceSnapshot };
  id: string;
  equipmentKey: string;
  year: number;
  month: number;
  label: string;
  cellType: GanttCellType;
  note: string;
  gammeLabel?: string;
  occurrenceNumber?: number;
  occurrenceLabel?: string;
  targetCounterHours?: number;
}

export type AvailabilityFamilyKey =
  | 'GTG'
  | 'SDMO'
  | 'TURBO'
  | 'HFO_LO_FCM_CENT'
  | 'COMPRESSOR'
  | 'OTHER';

export interface FamilyAvailability {
  categoryKey: AvailabilityFamilyKey;
  label: string;
  runningCount: number;
  stoppedCount: number;
  standbyCount: number;
  totalCount: number;
  summaryText: string;
}

export interface PurchaseOrder {
  id: string;
  orderNumber: number;
  daNumber: string;
  lcNumber: string;
  designation: string;
  status: OrderStatus;
  observation: string;
  linkedEquipment: string;
}

export interface DefectRecord {
  id: string;
  orderNumber: number;
  equipmentName: string;
  description: string;
  service: string;
  observation: string;
  status: DefectStatus;
  observedDate: string;
}

export interface PdfExportOptions {
  includeHoursSynthesis: boolean;
  includeEquipmentStatus: boolean;
  includePredictivePlanning: boolean;
  includePurchaseOrders: boolean;
  includeDefectsList: boolean;
  reportDate: string;
  startYear: number;
  endYear: number;
}

export type TurboStatus = 'MONTE' | 'EN_MAINTENANCE' | 'STOCK';

export interface TurboUnit {
  id: string;
  serialNumber: string;
  mountedOnGtgId: string | null;
  mountedAtGtgHours: number;
  hoursSinceOverhaul: number;
  cartridgeHours: number;
  status: TurboStatus;
}

export interface SparePart {
  code_article: string;
  famille: string;
  emplacement: string;
  unite_stockage: string;
  qte_dispo: number;
  qte_reservee: number;
  qte_totale: number;
  en_da: number;
  en_commande: number;
  description: string;
}

export interface SparePartsMeta {
  lastUpdatedAt: string | null;
  lastUpdatedMonth: string | null;
  lastImportFileName?: string;
  browserNotificationsEnabled: boolean;
}

export interface NocibeStoreData {
  profile: PlantProfile;
  equipments: Equipment[];
  hourReadings: HourReading[];
  overrides: MaintenanceOverride[];
  purchaseOrders: PurchaseOrder[];
  defects: DefectRecord[];
  turboUnits?: TurboUnit[];
  spareParts?: SparePart[];
  sparePartsMeta?: SparePartsMeta;
}

export type EquipmentNomenclatureFamilyId =
  | 'gtg'
  | 'sdmo'
  | 'turbo'
  | 'hfo'
  | 'lo'
  | 'fcm'
  | 'cent'
  | 'auxiliary'
  | 'compressor'
  | 'other';

export interface EquipmentNomenclatureProfile {
  id: EquipmentNomenclatureFamilyId;
  label: string;
  subtitle: string;
  cylinders: number;
  fleetUnits: number;
}

export type BaseQtyType = 'Eng' | 'Cyl';

export type EquipmentSparePartMatchSource = 'auto-code' | 'auto-desc' | 'manual' | 'unmatched';

export interface EquipmentSparePart {
  id: string;
  familyId: EquipmentNomenclatureFamilyId;
  manufacturerRef: string;
  sectionNo: string;
  subsystem: string;
  itemNo: string;
  designation: string;
  baseQtyType: BaseQtyType;
  baseQty: number;
  unitWeightKg?: number;
  notes: string;
  code_article: string;
  matchSource?: EquipmentSparePartMatchSource;
  isCritical?: boolean;
}
