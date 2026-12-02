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

export interface HourReading {
  id: string;
  readingDate: string;
  note: string;
  updatedCount: number;
  totalGtgHours: number;
  totalSdmoHours: number;
  createdAtMillis: number;
}

export interface MaintenanceOverride {
  id: string;
  equipmentKey: string;
  year: number;
  month: number;
  label: string;
  cellType: GanttCellType;
  note: string;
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

export interface NocibeStoreData {
  profile: PlantProfile;
  equipments: Equipment[];
  hourReadings: HourReading[];
  overrides: MaintenanceOverride[];
  purchaseOrders: PurchaseOrder[];
  defects: DefectRecord[];
}
