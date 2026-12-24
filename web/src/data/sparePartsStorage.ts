import { EquipmentSparePart, SparePart } from '../types/nocibe';

const DB_NAME = 'nocibe_spare_parts_db';
const DB_VERSION = 2;
const STORE_NAME = 'catalog';
const EQUIPMENT_STORE_NAME = 'equipment_parts';
function catalogKey(userId?: string): string {
  return userId ? `items:${encodeURIComponent(userId)}` : 'items:local';
}

function openSparePartsDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB indisponible'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
      if (!db.objectStoreNames.contains(EQUIPMENT_STORE_NAME)) {
        db.createObjectStore(EQUIPMENT_STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Erreur ouverture IndexedDB'));
  });
}

export async function loadSparePartsFromIdb(userId?: string): Promise<SparePart[]> {
  try {
    const db = await openSparePartsDb();
    return await new Promise<SparePart[]>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(catalogKey(userId));
      req.onsuccess = () => {
        const res = req.result;
        resolve(Array.isArray(res) ? (res as SparePart[]) : []);
      };
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

export async function saveSparePartsToIdb(items: SparePart[], userId?: string): Promise<void> {
  try {
    const db = await openSparePartsDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(items, catalogKey(userId));
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Fallback silencieux si IndexedDB indisponible
  }
}

export async function loadEquipmentSparePartsFromIdb(userId?: string): Promise<EquipmentSparePart[]> {
  try {
    const db = await openSparePartsDb();
    return await new Promise<EquipmentSparePart[]>((resolve) => {
      const tx = db.transaction(EQUIPMENT_STORE_NAME, 'readonly');
      const store = tx.objectStore(EQUIPMENT_STORE_NAME);
      const req = store.get(catalogKey(userId));
      req.onsuccess = () => {
        const res = req.result;
        resolve(Array.isArray(res) ? (res as EquipmentSparePart[]) : []);
      };
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

export async function saveEquipmentSparePartsToIdb(
  items: EquipmentSparePart[],
  userId?: string
): Promise<void> {
  try {
    const db = await openSparePartsDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(EQUIPMENT_STORE_NAME, 'readwrite');
      const store = tx.objectStore(EQUIPMENT_STORE_NAME);
      store.put(items, catalogKey(userId));
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Fallback silencieux si IndexedDB indisponible
  }
}
