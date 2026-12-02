import { NocibeStoreData } from '../types/nocibe';
import { createSeedData } from './seedData';

const STORAGE_KEY = 'nocibe_planning_web_v7';

export function loadStoreData(): NocibeStoreData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const seed = createSeedData();
      saveStoreData(seed);
      return seed;
    }
    const parsed = JSON.parse(raw) as NocibeStoreData;
    if (!parsed || !parsed.profile || !Array.isArray(parsed.equipments)) {
      const seed = createSeedData();
      saveStoreData(seed);
      return seed;
    }
    return parsed;
  } catch {
    return createSeedData();
  }
}

export function saveStoreData(data: NocibeStoreData): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore quota errors
  }
}

export function resetStoreData(): NocibeStoreData {
  const seed = createSeedData();
  saveStoreData(seed);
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
