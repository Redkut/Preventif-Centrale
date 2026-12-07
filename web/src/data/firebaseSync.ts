/// <reference types="vite/client" />
import { initializeApp, getApps, FirebaseApp } from 'firebase/app';
import {
  getFirestore,
  doc,
  getDoc,
  onSnapshot,
  setDoc,
  Firestore,
  Unsubscribe,
} from 'firebase/firestore';
import { chunkSpareParts } from '../domain/spareParts';
import {
  EquipmentSparePart,
  NocibeStoreData,
  SparePart,
  SparePartsMeta,
} from '../types/nocibe';

export type SyncStatus = 'disabled' | 'connecting' | 'pending' | 'synced' | 'error';

const COLLECTION_NAME = 'plant_state';
const DOCUMENT_ID = 'nocibe_main';

function getFirebaseConfig() {
  const apiKey =
    (import.meta.env.VITE_FIREBASE_API_KEY as string | undefined) ||
    'AIzaSyBzlfDbI0Rqy-TXLDxL6mZiBbNt1AMzLRA';
  const authDomain =
    (import.meta.env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined) ||
    'gen-lang-client-0611306700.firebaseapp.com';
  const projectId =
    (import.meta.env.VITE_FIREBASE_PROJECT_ID as string | undefined) ||
    'gen-lang-client-0611306700';
  const storageBucket =
    (import.meta.env.VITE_FIREBASE_STORAGE_BUCKET as string | undefined) ||
    'gen-lang-client-0611306700.firebasestorage.app';
  const messagingSenderId =
    (import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID as string | undefined) ||
    '687368167588';
  const appId =
    (import.meta.env.VITE_FIREBASE_APP_ID as string | undefined) ||
    '1:687368167588:web:11a5916115b2fc542d0631';

  return {
    apiKey,
    authDomain,
    projectId,
    storageBucket,
    messagingSenderId,
    appId,
  };
}

let cachedDb: Firestore | null = null;

function getDb(): Firestore | null {
  if (cachedDb) return cachedDb;
  const config = getFirebaseConfig();
  if (!config) return null;

  const app: FirebaseApp =
    getApps().length > 0 ? getApps()[0] : initializeApp(config);
  const databaseId =
    (import.meta.env.VITE_FIREBASE_DATABASE_ID as string | undefined) ||
    'ai-studio-android-nocibepl-c080b5a2-bf68-432a-87da-5f6cad4e6543';
  cachedDb = databaseId ? getFirestore(app, databaseId) : getFirestore(app);
  return cachedDb;
}

export function isFirebaseConfigured(): boolean {
  return getFirebaseConfig() !== null;
}

export function subscribeToRemoteStore(
  onRemoteData: (data: NocibeStoreData) => void,
  onStatusChange?: (status: SyncStatus) => void,
  onRemoteMissing?: () => void
): Unsubscribe {
  const db = getDb();
  if (!db) {
    onStatusChange?.('disabled');
    return () => {};
  }

  onStatusChange?.('connecting');
  const ref = doc(db, COLLECTION_NAME, DOCUMENT_ID);

  return onSnapshot(
    ref,
    { includeMetadataChanges: true },
    (snapshot) => {
      if (snapshot.metadata.hasPendingWrites) {
        onStatusChange?.('pending');
        return;
      }
      if (snapshot.metadata.fromCache) {
        // Le cache local ne permet ni de confirmer les données ni de conclure que le document distant manque.
        onStatusChange?.('connecting');
        return;
      }
      onStatusChange?.('synced');
      if (!snapshot.exists()) {
        onRemoteMissing?.();
        return;
      }
      const remote = snapshot.data() as Partial<NocibeStoreData> | undefined;
      if (remote && Array.isArray(remote.equipments)) {
        onRemoteData(remote as NocibeStoreData);
      }
    },
    (err) => {
      console.error('[sync] échec lecture Firestore', err);
      onStatusChange?.('error');
    }
  );
}

export async function pushRemoteStore(
  data: NocibeStoreData,
  onStatusChange?: (status: SyncStatus) => void
): Promise<void> {
  const db = getDb();
  if (!db) return;

  try {
    onStatusChange?.('pending');
    const ref = doc(db, COLLECTION_NAME, DOCUMENT_ID);
    // Exclure spareParts (stocké en lots séparés pour supporter 10 Mo+)
    const { spareParts: _ignored, ...rest } = data;
    // Firestore refuse les valeurs `undefined` : on les retire (aller-retour JSON).
    const clean = JSON.parse(JSON.stringify(rest)) as NocibeStoreData;
    // Pas de merge : les suppressions (équipements, DA, overrides) doivent se propager.
    await setDoc(ref, clean);
    onStatusChange?.('synced');
  } catch (err) {
    console.error('[sync] échec écriture Firestore', err);
    onStatusChange?.('error');
  }
}

const SPARE_META_DOC_ID = 'spare_parts_meta';

export async function pushSparePartsChunked(
  items: SparePart[],
  meta: SparePartsMeta,
  onProgress?: (done: number, total: number) => void
): Promise<void> {
  const db = getDb();
  if (!db) return;

  const chunks = chunkSpareParts(items, 450_000);
  const total = chunks.length;

  for (let i = 0; i < total; i++) {
    const chunkRef = doc(db, COLLECTION_NAME, `spare_parts_chunk_${i}`);
    await setDoc(chunkRef, {
      index: i,
      items: chunks[i],
    });
    onProgress?.(i + 1, total);
  }

  const metaRef = doc(db, COLLECTION_NAME, SPARE_META_DOC_ID);
  await setDoc(metaRef, {
    chunkCount: total,
    totalItems: items.length,
    lastUpdatedAt: meta.lastUpdatedAt,
    lastUpdatedMonth: meta.lastUpdatedMonth,
    lastImportFileName: meta.lastImportFileName ?? null,
  });
}

export async function loadSparePartsChunked(): Promise<{
  items: SparePart[];
  lastUpdatedAt: string | null;
} | null> {
  const db = getDb();
  if (!db) return null;

  try {
    const metaSnap = await getDoc(doc(db, COLLECTION_NAME, SPARE_META_DOC_ID));
    if (!metaSnap.exists()) return null;

    const metaData = metaSnap.data() as {
      chunkCount?: number;
      lastUpdatedAt?: string | null;
    };
    const remoteTs = metaData.lastUpdatedAt ?? '';
    if (remoteTs && typeof localStorage !== 'undefined') {
      try {
        if (localStorage.getItem('nocibe_spare_meta_ts') === remoteTs) {
          const cached = localStorage.getItem('nocibe_spare_cache');
          if (cached) {
            return {
              items: JSON.parse(cached) as SparePart[],
              lastUpdatedAt: metaData.lastUpdatedAt ?? null,
            };
          }
        }
      } catch {
        // Ignorer les erreurs de lecture cache localStorage
      }
    }
    const chunkCount = typeof metaData.chunkCount === 'number' ? metaData.chunkCount : 0;
    if (chunkCount <= 0) {
      return { items: [], lastUpdatedAt: metaData.lastUpdatedAt ?? null };
    }

    const allItems: SparePart[] = [];
    for (let i = 0; i < chunkCount; i++) {
      const chunkSnap = await getDoc(doc(db, COLLECTION_NAME, `spare_parts_chunk_${i}`));
      if (chunkSnap.exists()) {
        const chunkData = chunkSnap.data() as { items?: SparePart[] };
        if (Array.isArray(chunkData.items)) {
          allItems.push(...chunkData.items);
        }
      }
    }

    if (remoteTs && typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem('nocibe_spare_meta_ts', remoteTs);
        localStorage.setItem('nocibe_spare_cache', JSON.stringify(allItems));
      } catch {
        // Quota localStorage éventuel : ignorer sans bloquer
      }
    }

    return {
      items: allItems,
      lastUpdatedAt: metaData.lastUpdatedAt ?? null,
    };
  } catch (err) {
    console.error('[sync] échec lecture lots spareParts Firestore', err);
    return null;
  }
}

const EQ_PARTS_META_DOC_ID = 'nocibe_eq_parts_meta';

function chunkEquipmentSpareParts(
  items: EquipmentSparePart[],
  maxBytesPerChunk = 300_000
): EquipmentSparePart[][] {
  if (items.length === 0) return [];
  const chunks: EquipmentSparePart[][] = [];
  let current: EquipmentSparePart[] = [];
  let currentBytes = 2;

  for (const item of items) {
    const itemBytes = JSON.stringify(item).length + 1;
    if (current.length > 0 && currentBytes + itemBytes > maxBytesPerChunk) {
      chunks.push(current);
      current = [item];
      currentBytes = 2 + itemBytes;
    } else {
      current.push(item);
      currentBytes += itemBytes;
    }
  }
  if (current.length > 0) chunks.push(current);
  return chunks;
}

export async function pushEquipmentSparePartsChunked(
  items: EquipmentSparePart[],
  onProgress?: (done: number, total: number) => void
): Promise<void> {
  const db = getDb();
  if (!db) return;

  const cleanItems = JSON.parse(JSON.stringify(items)) as EquipmentSparePart[];
  const chunks = chunkEquipmentSpareParts(cleanItems, 300_000);
  const total = chunks.length;

  for (let i = 0; i < total; i++) {
    const chunkRef = doc(db, COLLECTION_NAME, `nocibe_eq_parts_chunk_${i}`);
    await setDoc(chunkRef, {
      index: i,
      items: chunks[i],
    });
    onProgress?.(i + 1, total);
  }

  const metaRef = doc(db, COLLECTION_NAME, EQ_PARTS_META_DOC_ID);
  await setDoc(metaRef, {
    chunkCount: total,
    totalItems: cleanItems.length,
    updatedAt: new Date().toISOString(),
  });
}

export async function loadEquipmentSparePartsChunked(): Promise<EquipmentSparePart[] | null> {
  const db = getDb();
  if (!db) return null;

  try {
    const metaSnap = await getDoc(doc(db, COLLECTION_NAME, EQ_PARTS_META_DOC_ID));
    if (!metaSnap.exists()) return null;

    const metaData = metaSnap.data() as { chunkCount?: number; updatedAt?: string };
    const remoteTs = metaData.updatedAt ?? '';
    if (remoteTs && typeof localStorage !== 'undefined') {
      try {
        if (localStorage.getItem('nocibe_eq_parts_meta_ts') === remoteTs) {
          const cached = localStorage.getItem('nocibe_eq_parts_cache');
          if (cached) {
            return JSON.parse(cached) as EquipmentSparePart[];
          }
        }
      } catch {
        // Ignorer les erreurs de lecture cache localStorage
      }
    }
    const chunkCount = typeof metaData.chunkCount === 'number' ? metaData.chunkCount : 0;
    if (chunkCount <= 0) return [];

    const chunkSnaps = await Promise.all(
      Array.from({ length: chunkCount }, (_, i) =>
        getDoc(doc(db, COLLECTION_NAME, `nocibe_eq_parts_chunk_${i}`))
      )
    );
    const allItems: EquipmentSparePart[] = [];
    for (const chunkSnap of chunkSnaps) {
      if (chunkSnap.exists()) {
        const chunkData = chunkSnap.data() as { items?: EquipmentSparePart[] };
        if (Array.isArray(chunkData.items)) {
          allItems.push(...chunkData.items);
        }
      }
    }
    if (remoteTs && typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem('nocibe_eq_parts_meta_ts', remoteTs);
        localStorage.setItem('nocibe_eq_parts_cache', JSON.stringify(allItems));
      } catch {
        // Quota localStorage éventuel : ignorer sans bloquer
      }
    }
    return allItems;
  } catch (err) {
    console.error('[sync] échec lecture lots equipmentSpareParts Firestore', err);
    return null;
  }
}
