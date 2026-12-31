import { matchManufacturerRefToStore } from '../domain/equipmentSpareParts';
import { EquipmentSparePart, SparePart } from '../types/nocibe';

export interface GtgCriticalSeedRow {
  sectionNo: string;
  subsystem: string;
  itemNo: string;
  designation: string;
  required: number;
  stock: number;
}

export const GTG_CRITICAL_SEED_SOURCE = 'Goltens Req. 331040 (JO 26-2065, 30/12/2026)';
export const GTG_CRITICAL_SEED_VERSION = 'nocibe_gtg_critical_seed_331040_v1';
export const GTG_CRITICAL_SEED_SYNC_VERSION = 'nocibe_gtg_critical_seed_331040_synced_v2';

/**
 * Liste complète des 96 pièces critiques GTG (Hyundai 32/40) issue du PDF
 * Goltens Co. Ltd. — Spare Parts Requisition 331040 (NOCIBE, 30 DEC. 2026).
 * `required` = quantité requise pour 1 groupe GTG ; `stock` = stock initial saisi.
 */
export const GTG_CRITICAL_PARTS_SEED: readonly GtgCriticalSeedRow[] = [
  // L13250 — MAIN/THRUST BEARING
  { sectionNo: 'L13250', subsystem: 'MAIN/THRUST BEARING', itemNo: '251', designation: 'Main bearing', required: 10, stock: 17 },
  { sectionNo: 'L13250', subsystem: 'MAIN/THRUST BEARING', itemNo: '252', designation: 'Thrust bearing', required: 2, stock: 16 },

  // L15000 — CYLINDER LINERS and COOLING JACKET
  { sectionNo: 'L15000', subsystem: 'CYLINDER LINERS and COOLING JACKET', itemNo: '120', designation: 'Flame ring', required: 9, stock: 4 },
  { sectionNo: 'L15000', subsystem: 'CYLINDER LINERS and COOLING JACKET', itemNo: '191', designation: 'Sealing ring', required: 9, stock: 49 },
  { sectionNo: 'L15000', subsystem: 'CYLINDER LINERS and COOLING JACKET', itemNo: '192', designation: 'O-ring', required: 9, stock: 51 },
  { sectionNo: 'L15000', subsystem: 'CYLINDER LINERS and COOLING JACKET', itemNo: '193', designation: 'O-ring', required: 18, stock: 162 },
  { sectionNo: 'L15000', subsystem: 'CYLINDER LINERS and COOLING JACKET', itemNo: '901', designation: 'O-ring', required: 9, stock: 67 },
  { sectionNo: 'L15000', subsystem: 'CYLINDER LINERS and COOLING JACKET', itemNo: '902', designation: 'O-ring', required: 9, stock: 183 },
  { sectionNo: 'L15000', subsystem: 'CYLINDER LINERS and COOLING JACKET', itemNo: '111', designation: 'Cylinder liner', required: 9, stock: 43 },

  // L21100 — CYLINDER HEADS
  { sectionNo: 'L21100', subsystem: 'CYLINDER HEADS', itemNo: '111', designation: 'Valve seat ring - Inlet', required: 18, stock: 22 },
  { sectionNo: 'L21100', subsystem: 'CYLINDER HEADS', itemNo: '112', designation: 'Valve seat ring - Exhaust', required: 18, stock: 20 },
  { sectionNo: 'L21100', subsystem: 'CYLINDER HEADS', itemNo: '113', designation: 'Valve guide', required: 36, stock: 96 },
  { sectionNo: 'L21100', subsystem: 'CYLINDER HEADS', itemNo: '114', designation: 'Bush for fuel pump', required: 9, stock: 35 },
  { sectionNo: 'L21100', subsystem: 'CYLINDER HEADS', itemNo: '118', designation: 'O-ring', required: 18, stock: 170 },
  { sectionNo: 'L21100', subsystem: 'CYLINDER HEADS', itemNo: '119', designation: 'O-ring', required: 18, stock: 378 },
  { sectionNo: 'L21100', subsystem: 'CYLINDER HEADS', itemNo: '121', designation: 'Retaining ring', required: 9, stock: 18 },
  { sectionNo: 'L21100', subsystem: 'CYLINDER HEADS', itemNo: '134', designation: 'Gasket', required: 9, stock: 63 },
  { sectionNo: 'L21100', subsystem: 'CYLINDER HEADS', itemNo: '140', designation: 'Gasket', required: 9, stock: 63 },
  { sectionNo: 'L21100', subsystem: 'CYLINDER HEADS', itemNo: '142', designation: 'Gasket', required: 18, stock: 54 },
  { sectionNo: 'L21100', subsystem: 'CYLINDER HEADS', itemNo: '291', designation: 'O-ring', required: 36, stock: 340 },
  { sectionNo: 'L21100', subsystem: 'CYLINDER HEADS', itemNo: '901', designation: 'O-ring', required: 9, stock: 113 },
  { sectionNo: 'L21100', subsystem: 'CYLINDER HEADS', itemNo: '903', designation: 'Gasket', required: 2, stock: 165 },
  { sectionNo: 'L21100', subsystem: 'CYLINDER HEADS', itemNo: '805', designation: 'O-ring', required: 9, stock: 100 },

  // L21200 — ROCKER ARM
  { sectionNo: 'L21200', subsystem: 'ROCKER ARM', itemNo: '201', designation: 'Inlet valve spindles', required: 18, stock: 28 },
  { sectionNo: 'L21200', subsystem: 'ROCKER ARM', itemNo: '202', designation: 'Exhaust valve spindles', required: 18, stock: 0 },
  { sectionNo: 'L21200', subsystem: 'ROCKER ARM', itemNo: '204', designation: 'Rotocap', required: 36, stock: 58 },
  { sectionNo: 'L21200', subsystem: 'ROCKER ARM', itemNo: '207', designation: 'Outer spring', required: 36, stock: 22 },
  { sectionNo: 'L21200', subsystem: 'ROCKER ARM', itemNo: '208', designation: 'Inner spring', required: 36, stock: 22 },
  { sectionNo: 'L21200', subsystem: 'ROCKER ARM', itemNo: '312', designation: 'Adjusting screw', required: 18, stock: 35 },

  // L23000 — VALVE TRAIN ASSY
  { sectionNo: 'L23000', subsystem: 'VALVE TRAIN ASSY', itemNo: '405', designation: 'O-ring', required: 36, stock: 303 },
  { sectionNo: 'L23000', subsystem: 'VALVE TRAIN ASSY', itemNo: '406', designation: 'O-ring', required: 18, stock: 196 },

  // L31100 — PISTON ASSEMBLY
  { sectionNo: 'L31100', subsystem: 'PISTON ASSEMBLY', itemNo: '151', designation: 'Piston ring (top)', required: 9, stock: 35 },
  { sectionNo: 'L31100', subsystem: 'PISTON ASSEMBLY', itemNo: '152', designation: 'Piston ring (2nd)', required: 9, stock: 34 },
  { sectionNo: 'L31100', subsystem: 'PISTON ASSEMBLY', itemNo: '153', designation: 'Piston ring (3rd)', required: 9, stock: 36 },

  // L32000 — CONNECTING ROD ASSEMBLY
  { sectionNo: 'L32000', subsystem: 'CONNECTING ROD ASSEMBLY', itemNo: '113', designation: 'Big end bearing (Upper & Lower)', required: 9, stock: 8 },
  { sectionNo: 'L32000', subsystem: 'CONNECTING ROD ASSEMBLY', itemNo: '196', designation: 'Shim plate for conrod', required: 9, stock: 53 },

  // L51000 — FUEL INJECTION PUMP ASSEMBLY
  { sectionNo: 'L51000', subsystem: 'FUEL INJECTION PUMP ASSEMBLY', itemNo: '301', designation: 'O-ring', required: 9, stock: 89 },
  { sectionNo: 'L51000', subsystem: 'FUEL INJECTION PUMP ASSEMBLY', itemNo: '302', designation: 'O-ring', required: 9, stock: 161 },
  { sectionNo: 'L51000', subsystem: 'FUEL INJECTION PUMP ASSEMBLY', itemNo: '303', designation: 'O-ring', required: 9, stock: 151 },
  { sectionNo: 'L51000', subsystem: 'FUEL INJECTION PUMP ASSEMBLY', itemNo: '315', designation: 'O-ring', required: 9, stock: 227 },
  { sectionNo: 'L51000', subsystem: 'FUEL INJECTION PUMP ASSEMBLY', itemNo: '107', designation: 'Seal ring', required: 18, stock: 0 },
  { sectionNo: 'L51000', subsystem: 'FUEL INJECTION PUMP ASSEMBLY', itemNo: '109', designation: 'O-ring', required: 9, stock: 70 },
  { sectionNo: 'L51000', subsystem: 'FUEL INJECTION PUMP ASSEMBLY', itemNo: '110', designation: 'O-ring', required: 9, stock: 59 },
  { sectionNo: 'L51000', subsystem: 'FUEL INJECTION PUMP ASSEMBLY', itemNo: '121', designation: 'Gasket', required: 9, stock: 90 },
  { sectionNo: 'L51000', subsystem: 'FUEL INJECTION PUMP ASSEMBLY', itemNo: '123', designation: 'Gasket', required: 18, stock: 240 },
  { sectionNo: 'L51000', subsystem: 'FUEL INJECTION PUMP ASSEMBLY', itemNo: '131', designation: 'Gasket', required: 9, stock: 54 },
  { sectionNo: 'L51000', subsystem: 'FUEL INJECTION PUMP ASSEMBLY', itemNo: '106', designation: 'Plunger assembly', required: 9, stock: 0 },
  { sectionNo: 'L51000', subsystem: 'FUEL INJECTION PUMP ASSEMBLY', itemNo: '111', designation: 'Delivery valve assembly', required: 9, stock: 0 },
  { sectionNo: 'L51000', subsystem: 'FUEL INJECTION PUMP ASSEMBLY', itemNo: '214', designation: 'Gasket', required: 18, stock: 18 },
  { sectionNo: 'L51000', subsystem: 'FUEL INJECTION PUMP ASSEMBLY', itemNo: '119', designation: 'Seal ring', required: 9, stock: 63 },
  { sectionNo: 'L51000', subsystem: 'FUEL INJECTION PUMP ASSEMBLY', itemNo: '104', designation: 'Gasket', required: 9, stock: 101 },

  // L52000 — Fuel injection valve
  { sectionNo: 'L52000', subsystem: 'Fuel injection valve', itemNo: '196', designation: 'Gasket', required: 9, stock: 53 },
  { sectionNo: 'L52000', subsystem: 'Fuel injection valve', itemNo: '111', designation: 'Atomizer', required: 9, stock: 73 },
  { sectionNo: 'L52000', subsystem: 'Fuel injection valve', itemNo: '105', designation: 'Spring', required: 9, stock: 48 },
  { sectionNo: 'L52000', subsystem: 'Fuel injection valve', itemNo: '110', designation: 'O-ring', required: 9, stock: 270 },
  { sectionNo: 'L52000', subsystem: 'Fuel injection valve', itemNo: '104', designation: 'Spindle', required: 9, stock: 39 },
  { sectionNo: 'L52000', subsystem: 'Fuel injection valve', itemNo: '108', designation: 'O-ring', required: 9, stock: 91 },
  { sectionNo: 'L52000', subsystem: 'Fuel injection valve', itemNo: '109', designation: 'O-ring', required: 9, stock: 122 },

  // L52300 — FUEL INJECTION PIPE BLOCK
  { sectionNo: 'L52300', subsystem: 'FUEL INJECTION PIPE BLOCK', itemNo: '107', designation: 'Washer', required: 18, stock: 9 },
  { sectionNo: 'L52300', subsystem: 'FUEL INJECTION PIPE BLOCK', itemNo: '108', designation: 'Washer', required: 18, stock: 44 },
  { sectionNo: 'L52300', subsystem: 'FUEL INJECTION PIPE BLOCK', itemNo: '116', designation: 'O-ring', required: 9, stock: 96 },
  { sectionNo: 'L52300', subsystem: 'FUEL INJECTION PIPE BLOCK', itemNo: '117', designation: 'O-ring', required: 9, stock: 51 },

  // L53000 — FUEL FEED PIPE ARRANGEMENT
  { sectionNo: 'L53000', subsystem: 'FUEL FEED PIPE ARRANGEMENT', itemNo: '024', designation: 'O-ring', required: 18, stock: 130 },
  { sectionNo: 'L53000', subsystem: 'FUEL FEED PIPE ARRANGEMENT', itemNo: '025', designation: 'O-ring', required: 38, stock: 152 },
  { sectionNo: 'L53000', subsystem: 'FUEL FEED PIPE ARRANGEMENT', itemNo: '026', designation: 'O-ring', required: 36, stock: 141 },
  { sectionNo: 'L53000', subsystem: 'FUEL FEED PIPE ARRANGEMENT', itemNo: '037', designation: 'Gasket', required: 18, stock: 126 },
  { sectionNo: 'L53000', subsystem: 'FUEL FEED PIPE ARRANGEMENT', itemNo: '038', designation: 'Gasket', required: 18, stock: 126 },
  { sectionNo: 'L53000', subsystem: 'FUEL FEED PIPE ARRANGEMENT', itemNo: '039', designation: 'Gasket', required: 9, stock: 63 },
  { sectionNo: 'L53000', subsystem: 'FUEL FEED PIPE ARRANGEMENT', itemNo: '040', designation: 'Gasket', required: 18, stock: 126 },
  { sectionNo: 'L53000', subsystem: 'FUEL FEED PIPE ARRANGEMENT', itemNo: '042', designation: 'Gasket', required: 18, stock: 33 },

  // L61000 — L.O PUMP
  { sectionNo: 'L61000', subsystem: 'L.O PUMP', itemNo: '217', designation: "O'RING", required: 1, stock: 26 },
  { sectionNo: 'L61000', subsystem: 'L.O PUMP', itemNo: '213', designation: "O'RING", required: 1, stock: 27 },
  { sectionNo: 'L61000', subsystem: 'L.O PUMP', itemNo: '205', designation: 'BUSH', required: 3, stock: 18 },
  { sectionNo: 'L61000', subsystem: 'L.O PUMP', itemNo: '206', designation: 'BUSH', required: 1, stock: 11 },
  { sectionNo: 'L61000', subsystem: 'L.O PUMP', itemNo: '207', designation: 'BUSH', required: 1, stock: 11 },

  // L64000 — L.O THERMOSTATIC VALVE ASSEMBLY
  { sectionNo: 'L64000', subsystem: 'L.O THERMOSTATIC VALVE ASSEMBLY', itemNo: '105', designation: 'O-ring', required: 5, stock: 93 },
  { sectionNo: 'L64000', subsystem: 'L.O THERMOSTATIC VALVE ASSEMBLY', itemNo: '804', designation: 'Packing', required: 1, stock: 14 },
  { sectionNo: 'L64000', subsystem: 'L.O THERMOSTATIC VALVE ASSEMBLY', itemNo: '102', designation: 'Thermostatic element (60-69 Deg)', required: 5, stock: 25 },

  // L71000 — C.W PUMP
  { sectionNo: 'L71000', subsystem: 'C.W PUMP', itemNo: '206', designation: 'BEARING', required: 2, stock: 17 },
  { sectionNo: 'L71000', subsystem: 'C.W PUMP', itemNo: '207', designation: 'BEARING', required: 2, stock: 18 },
  { sectionNo: 'L71000', subsystem: 'C.W PUMP', itemNo: '208', designation: 'OIL SEAL', required: 2, stock: 6 },
  { sectionNo: 'L71000', subsystem: 'C.W PUMP', itemNo: '209', designation: 'MECH. SEAL', required: 2, stock: 10 },
  { sectionNo: 'L71000', subsystem: 'C.W PUMP', itemNo: '215', designation: "O'RING", required: 6, stock: 16 },
  { sectionNo: 'L71000', subsystem: 'C.W PUMP', itemNo: '216', designation: "O'RING", required: 4, stock: 10 },
  { sectionNo: 'L71000', subsystem: 'C.W PUMP', itemNo: '219', designation: "O'RING", required: 2, stock: 15 },

  // L78000 — COOLING WATER CONNECTION
  { sectionNo: 'L78000', subsystem: 'COOLING WATER CONNECTION', itemNo: '715', designation: 'O-ring', required: 2, stock: 60 },
  { sectionNo: 'L78000', subsystem: 'COOLING WATER CONNECTION', itemNo: '733', designation: 'Packing', required: 1, stock: 9 },
  { sectionNo: 'L78000', subsystem: 'COOLING WATER CONNECTION', itemNo: '945', designation: 'O-ring', required: 34, stock: 170 },

  // L82000 — EXHAUST SYSTEM ASSEMBLY
  { sectionNo: 'L82000', subsystem: 'EXHAUST SYSTEM ASSEMBLY', itemNo: '284', designation: 'Square gasket', required: 9, stock: 51 },

  // L84000 — CHARGE AIR COOLER MOUNTING
  { sectionNo: 'L84000', subsystem: 'CHARGE AIR COOLER MOUNTING', itemNo: '131', designation: 'Gasket for air cooler cover', required: 1, stock: 8 },
  { sectionNo: 'L84000', subsystem: 'CHARGE AIR COOLER MOUNTING', itemNo: '111', designation: 'Gasket for air cooler', required: 1, stock: 9 },
  { sectionNo: 'L84000', subsystem: 'CHARGE AIR COOLER MOUNTING', itemNo: '139', designation: 'O-ring', required: 8, stock: 40 },
  { sectionNo: 'L84000', subsystem: 'CHARGE AIR COOLER MOUNTING', itemNo: '300', designation: 'Gasket for charge air cooler cover', required: 1, stock: 10 },
  { sectionNo: 'L84000', subsystem: 'CHARGE AIR COOLER MOUNTING', itemNo: '198', designation: 'Gasket', required: 1, stock: 2 },
  { sectionNo: 'L84000', subsystem: 'CHARGE AIR COOLER MOUNTING', itemNo: '192', designation: 'Gasket', required: 1, stock: 8 },
  { sectionNo: 'L84000', subsystem: 'CHARGE AIR COOLER MOUNTING', itemNo: '194', designation: 'Gasket', required: 4, stock: 28 },
];

export function getGtgCriticalSeedStorageKey(userId?: string): string {
  return userId
    ? `${GTG_CRITICAL_SEED_VERSION}:${encodeURIComponent(userId)}`
    : `${GTG_CRITICAL_SEED_VERSION}:local`;
}

export function getGtgCriticalSeedSyncStorageKey(userId?: string): string {
  return userId
    ? `${GTG_CRITICAL_SEED_SYNC_VERSION}:${encodeURIComponent(userId)}`
    : `${GTG_CRITICAL_SEED_SYNC_VERSION}:local`;
}

export function hasAppliedGtgCriticalSeed(userId?: string): boolean {
  try {
    return localStorage.getItem(getGtgCriticalSeedStorageKey(userId)) === 'applied';
  } catch {
    return false;
  }
}

export function markGtgCriticalSeedApplied(userId?: string): void {
  try {
    localStorage.setItem(getGtgCriticalSeedStorageKey(userId), 'applied');
  } catch {
    // Ignore storage errors
  }
}

export function hasSyncedGtgCriticalSeed(userId?: string): boolean {
  try {
    return localStorage.getItem(getGtgCriticalSeedSyncStorageKey(userId)) === 'synced';
  } catch {
    return false;
  }
}

export function markGtgCriticalSeedSynced(userId?: string): void {
  try {
    localStorage.setItem(getGtgCriticalSeedSyncStorageKey(userId), 'synced');
  } catch {
    // Ignore storage errors
  }
}

/**
 * Compte combien des 96 références critiques GTG (Goltens Req. 331040)
 * sont déjà présentes et marquées `isCritical: true` dans la nomenclature GTG.
 */
export function countSeededGtgCriticalParts(
  equipmentParts: EquipmentSparePart[]
): number {
  const presentCriticalRefs = new Set<string>();
  for (const part of equipmentParts) {
    if (part.familyId === 'gtg' && part.isCritical) {
      presentCriticalRefs.add(part.manufacturerRef.trim().toUpperCase());
    }
  }
  let count = 0;
  for (const row of GTG_CRITICAL_PARTS_SEED) {
    if (presentCriticalRefs.has(`${row.sectionNo}-${row.itemNo}`.toUpperCase())) {
      count++;
    }
  }
  return count;
}

export interface ApplyGtgCriticalSeedOptions {
  /** Si true (défaut), ajuste aussi la quantité en stock des articles déjà existants. */
  adjustExistingStocks?: boolean;
}

/**
 * Applique ponctuellement la liste des 96 pièces critiques GTG et ajuste
 * optionnellement les quantités en stock correspondantes dans le magasin.
 * Les lignes existantes hors de ce lot sont intégralement préservées.
 */
export function applyGtgCriticalPartsSeed(
  existingEquipmentParts: EquipmentSparePart[],
  existingStoreParts: SparePart[],
  options: ApplyGtgCriticalSeedOptions = {}
): {
  equipmentParts: EquipmentSparePart[];
  storeParts: SparePart[];
  addedParts: number;
  adjustedStocks: number;
  createdStoreItems: number;
} {
  const adjustExistingStocks = options.adjustExistingStocks ?? true;
  const nextStore = existingStoreParts.map((item) => ({ ...item }));
  const storeIndexByCode = new Map<string, number>();
  nextStore.forEach((item, idx) => {
    storeIndexByCode.set(item.code_article.trim().toUpperCase(), idx);
  });

  const nextEquip = existingEquipmentParts.map((item) => ({ ...item }));
  const equipIndexByKey = new Map<string, number>();
  nextEquip.forEach((item, idx) => {
    if (item.familyId === 'gtg') {
      equipIndexByKey.set(item.manufacturerRef.trim().toUpperCase(), idx);
    }
  });

  let addedParts = 0;
  let adjustedStocks = 0;
  let createdStoreItems = 0;

  for (const row of GTG_CRITICAL_PARTS_SEED) {
    const manufacturerRef = `${row.sectionNo}-${row.itemNo}`;
    const refKey = manufacturerRef.toUpperCase();
    const existingIdx = equipIndexByKey.get(refKey);
    const existingPart = existingIdx !== undefined ? nextEquip[existingIdx] : undefined;

    // 1. Résoudre le code article magasin existant (lien déjà présent ou matching automatique)
    let linkedCode = existingPart?.code_article?.trim() ?? '';
    let matchSource = existingPart?.matchSource ?? 'unmatched';

    if (!linkedCode || !storeIndexByCode.has(linkedCode.toUpperCase())) {
      const auto = matchManufacturerRefToStore(manufacturerRef, nextStore);
      if (auto.code_article && storeIndexByCode.has(auto.code_article.trim().toUpperCase())) {
        linkedCode = auto.code_article;
        matchSource = auto.matchSource;
      } else {
        linkedCode = manufacturerRef;
        matchSource = 'manual';
      }
    }

    // 2. Ajuster exceptionnellement la quantité en stock (ou créer l'article s'il manque encore)
    const codeKey = linkedCode.trim().toUpperCase();
    const storeIdx = storeIndexByCode.get(codeKey);
    if (storeIdx !== undefined) {
      if (adjustExistingStocks) {
        const prev = nextStore[storeIdx];
        if (prev.qte_totale !== row.stock || prev.qte_dispo !== Math.max(0, row.stock - prev.qte_reservee)) {
          nextStore[storeIdx] = {
            ...prev,
            qte_totale: row.stock,
            qte_dispo: Math.max(0, row.stock - prev.qte_reservee),
          };
          adjustedStocks++;
        }
      }
    } else {
      const newStoreItem: SparePart = {
        code_article: linkedCode,
        famille: 'GTG CRITIQUE',
        emplacement: row.sectionNo,
        unite_stockage: 'PCE',
        qte_dispo: row.stock,
        qte_reservee: 0,
        qte_totale: row.stock,
        en_da: 0,
        en_commande: 0,
        description: `${row.designation} (${manufacturerRef} — ${row.subsystem})`,
      };
      storeIndexByCode.set(codeKey, nextStore.length);
      nextStore.push(newStoreItem);
      createdStoreItems++;
    }

    // 3. Créer ou marquer comme critique la ligne nomenclature GTG
    const noteText = existingPart?.notes?.includes('331040')
      ? existingPart.notes
      : existingPart?.notes
        ? `${existingPart.notes} · Pièce critique — ${GTG_CRITICAL_SEED_SOURCE}`
        : `Pièce critique — ${GTG_CRITICAL_SEED_SOURCE}`;

    if (existingIdx !== undefined) {
      nextEquip[existingIdx] = {
        ...nextEquip[existingIdx],
        isCritical: true,
        code_article: linkedCode,
        matchSource,
        baseQtyType: 'Eng',
        baseQty: row.required,
        notes: noteText,
      };
    } else {
      const created: EquipmentSparePart = {
        id: `gtg::${manufacturerRef}`,
        familyId: 'gtg',
        manufacturerRef,
        sectionNo: row.sectionNo,
        subsystem: row.subsystem,
        itemNo: row.itemNo,
        designation: row.designation,
        baseQtyType: 'Eng',
        baseQty: row.required,
        notes: `Pièce critique — ${GTG_CRITICAL_SEED_SOURCE}`,
        code_article: linkedCode,
        matchSource,
        isCritical: true,
      };
      equipIndexByKey.set(refKey, nextEquip.length);
      nextEquip.push(created);
      addedParts++;
    }
  }

  return {
    equipmentParts: nextEquip,
    storeParts: nextStore,
    addedParts,
    adjustedStocks,
    createdStoreItems,
  };
}
