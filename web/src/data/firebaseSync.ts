/// <reference types="vite/client" />
import { initializeApp, getApps, FirebaseApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  User,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
  Firestore,
  Unsubscribe,
} from 'firebase/firestore';
import firebaseConfig from '../../../firebase-applet-config.json';
import { chunkSpareParts } from '../domain/spareParts';
import {
  EquipmentSparePart,
  NocibeStoreData,
  SparePart,
  SparePartsMeta,
} from '../types/nocibe';

export type SyncStatus = 'disabled' | 'connecting' | 'pending' | 'synced' | 'error';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

const app: FirebaseApp =
  getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);

export const db: Firestore = getFirestore(
  app,
  firebaseConfig.firestoreDatabaseId
);
export const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export function formatAuthError(error: unknown): string {
  const errObj = error as { code?: string; message?: string } | null;
  const code = errObj?.code ?? '';
  const hostname =
    typeof window !== 'undefined' && window.location?.hostname
      ? window.location.hostname
      : 'ce domaine';

  switch (code) {
    case 'auth/unauthorized-domain':
      return `Domaine non autorisé (${hostname}). Ajoutez-le dans Firebase Console → Authentication → Paramètres → Domaines autorisés.`;
    case 'auth/popup-blocked':
      return 'Fenêtre de connexion bloquée par le navigateur. Autorisez les pop-ups pour ce site puis réessayez.';
    case 'auth/popup-closed-by-user':
      return 'Fenêtre de connexion fermée avant la fin. Réessayez.';
    case 'auth/cancelled-popup-request':
      return 'Demande de connexion interrompue. Cliquez une seule fois et terminez la fenêtre ouverte.';
    case 'auth/operation-not-supported-in-this-environment':
    case 'auth/web-storage-unsupported':
      return 'Stockage ou cookies bloqués par ce navigateur (navigation privée ou navigateur intégré). Ouvrez le site dans Chrome/Firefox/Edge normal.';
    case 'auth/network-request-failed':
      return 'Erreur réseau lors de la connexion Google. Vérifiez votre connexion ou bloqueur de pub.';
    case 'auth/operation-not-allowed':
      return 'La connexion Google n’est pas activée dans Firebase Console.';
    case 'auth/internal-error':
      return 'Erreur interne Firebase Auth. Vérifiez les cookies tiers, le domaine autorisé ou rechargez la page.';
    default:
      return errObj?.message || 'Connexion Google annulée.';
  }
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

export function isFirebaseConfigured(): boolean {
  return Boolean(firebaseConfig.projectId && firebaseConfig.firestoreDatabaseId);
}

export function subscribeToAuth(
  callback: (user: User | null) => void
): Unsubscribe {
  return onAuthStateChanged(auth, callback);
}

export async function signInWithGoogle(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

const PLANT_STATE_DOC_ID = 'nocibe_main';
const META_DOC_ID = 'global';

function plantStatePath(uid: string): string {
  return `users/${uid}/plantState/${PLANT_STATE_DOC_ID}`;
}

function sanitizePlantStatePayload(data: NocibeStoreData) {
  const { spareParts: _ignored, ...rest } = data;
  const clean = JSON.parse(JSON.stringify(rest)) as Omit<NocibeStoreData, 'spareParts'>;

  const payload: Record<string, unknown> = {
    profile: clean.profile ?? {},
    equipments: Array.isArray(clean.equipments) ? clean.equipments.slice(0, 300) : [],
    hourReadings: Array.isArray(clean.hourReadings) ? clean.hourReadings.slice(0, 500) : [],
    overrides: Array.isArray(clean.overrides) ? clean.overrides.slice(0, 1000) : [],
    purchaseOrders: Array.isArray(clean.purchaseOrders)
      ? clean.purchaseOrders.slice(0, 500)
      : [],
    defects: Array.isArray(clean.defects) ? clean.defects.slice(0, 500) : [],
  };

  if (Array.isArray(clean.turboUnits)) {
    payload.turboUnits = clean.turboUnits.slice(0, 100);
  }
  if (clean.sparePartsMeta && typeof clean.sparePartsMeta === 'object') {
    payload.sparePartsMeta = clean.sparePartsMeta;
  }

  return payload;
}

// Track whether each doc exists so we use setDoc on create and updateDoc on update
const existingDocPaths = new Set<string>();

export function subscribeToRemoteStore(
  uid: string,
  onRemoteData: (data: NocibeStoreData) => void,
  onStatusChange?: (status: SyncStatus) => void,
  onRemoteMissing?: () => void
): Unsubscribe {
  if (!uid) {
    onStatusChange?.('disabled');
    return () => {};
  }

  onStatusChange?.('connecting');
  const path = plantStatePath(uid);
  const ref = doc(db, 'users', uid, 'plantState', PLANT_STATE_DOC_ID);

  return onSnapshot(
    ref,
    { includeMetadataChanges: true },
    (snapshot) => {
      if (snapshot.metadata.hasPendingWrites) {
        onStatusChange?.('pending');
        return;
      }
      if (snapshot.metadata.fromCache) {
        onStatusChange?.('connecting');
        return;
      }
      onStatusChange?.('synced');
      if (!snapshot.exists()) {
        existingDocPaths.delete(path);
        onRemoteMissing?.();
        return;
      }
      existingDocPaths.add(path);
      const remote = snapshot.data() as Partial<NocibeStoreData> | undefined;
      if (remote && Array.isArray(remote.equipments)) {
        onRemoteData(remote as NocibeStoreData);
      }
    },
    (err) => {
      onStatusChange?.('error');
      handleFirestoreError(err, OperationType.GET, path);
    }
  );
}

export async function pushRemoteStore(
  uid: string,
  data: NocibeStoreData,
  onStatusChange?: (status: SyncStatus) => void
): Promise<void> {
  if (!uid) return;

  const path = plantStatePath(uid);
  const ref = doc(db, 'users', uid, 'plantState', PLANT_STATE_DOC_ID);
  const sanitized = sanitizePlantStatePayload(data);

  try {
    onStatusChange?.('pending');
    let exists = existingDocPaths.has(path);
    if (!exists) {
      const snap = await getDoc(ref);
      exists = snap.exists();
      if (exists) existingDocPaths.add(path);
    }

    if (exists) {
      await updateDoc(ref, {
        ...sanitized,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        userId: uid,
        ...sanitized,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      existingDocPaths.add(path);
    }
    onStatusChange?.('synced');
  } catch (err) {
    onStatusChange?.('error');
    handleFirestoreError(
      err,
      existingDocPaths.has(path) ? OperationType.UPDATE : OperationType.CREATE,
      path
    );
  }
}

async function upsertUserDoc(
  uid: string,
  collectionName: string,
  docId: string,
  fields: Record<string, unknown>
): Promise<void> {
  const path = `users/${uid}/${collectionName}/${docId}`;
  const ref = doc(db, 'users', uid, collectionName, docId);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        ...fields,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        userId: uid,
        ...fields,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function pushSparePartsChunked(
  uid: string,
  items: SparePart[],
  meta: SparePartsMeta,
  onProgress?: (done: number, total: number) => void
): Promise<void> {
  if (!uid) return;

  const chunks = chunkSpareParts(items, 450_000).slice(0, 100);
  const total = chunks.length;

  for (let i = 0; i < total; i++) {
    await upsertUserDoc(uid, 'sparePartsChunks', `chunk_${i}`, {
      index: i,
      items: chunks[i].slice(0, 5000),
    });
    onProgress?.(i + 1, total);
  }

  await upsertUserDoc(uid, 'sparePartsMeta', META_DOC_ID, {
    chunkCount: total,
    totalItems: Math.min(items.length, 200000),
    lastUpdatedAt: meta.lastUpdatedAt ? String(meta.lastUpdatedAt).slice(0, 64) : null,
    lastUpdatedMonth: meta.lastUpdatedMonth
      ? String(meta.lastUpdatedMonth).slice(0, 20)
      : null,
    lastImportFileName: meta.lastImportFileName
      ? String(meta.lastImportFileName).slice(0, 255)
      : null,
  });

  if (typeof localStorage !== 'undefined') {
    const remoteTs = meta.lastUpdatedAt ? String(meta.lastUpdatedAt).slice(0, 64) : '';
    try {
      if (remoteTs) {
        localStorage.setItem(`nocibe_spare_meta_ts_${uid}`, remoteTs);
        localStorage.setItem(`nocibe_spare_cache_${uid}`, JSON.stringify(items));
      } else {
        localStorage.removeItem(`nocibe_spare_meta_ts_${uid}`);
        localStorage.removeItem(`nocibe_spare_cache_${uid}`);
      }
    } catch {
      // Quota localStorage éventuel : ignorer sans bloquer
    }
  }
}

export async function loadSparePartsChunked(uid: string): Promise<{
  items: SparePart[];
  lastUpdatedAt: string | null;
} | null> {
  if (!uid) return null;

  const metaPath = `users/${uid}/sparePartsMeta/${META_DOC_ID}`;
  try {
    const metaSnap = await getDoc(doc(db, 'users', uid, 'sparePartsMeta', META_DOC_ID));
    if (!metaSnap.exists()) return null;

    const metaData = metaSnap.data() as {
      chunkCount?: number;
      lastUpdatedAt?: string | null;
    };
    const remoteTs = metaData.lastUpdatedAt ?? '';
    const cacheTsKey = `nocibe_spare_meta_ts_${uid}`;
    const cacheDataKey = `nocibe_spare_cache_${uid}`;

    if (remoteTs && typeof localStorage !== 'undefined') {
      try {
        if (localStorage.getItem(cacheTsKey) === remoteTs) {
          const cached = localStorage.getItem(cacheDataKey);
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
      const chunkPath = `users/${uid}/sparePartsChunks/chunk_${i}`;
      try {
        const chunkSnap = await getDoc(
          doc(db, 'users', uid, 'sparePartsChunks', `chunk_${i}`)
        );
        if (chunkSnap.exists()) {
          const chunkData = chunkSnap.data() as { items?: SparePart[] };
          if (Array.isArray(chunkData.items)) {
            allItems.push(...chunkData.items);
          }
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, chunkPath);
      }
    }

    if (remoteTs && typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(cacheTsKey, remoteTs);
        localStorage.setItem(cacheDataKey, JSON.stringify(allItems));
      } catch {
        // Quota localStorage éventuel : ignorer sans bloquer
      }
    }

    return {
      items: allItems,
      lastUpdatedAt: metaData.lastUpdatedAt ?? null,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, metaPath);
  }
}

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
  uid: string,
  items: EquipmentSparePart[],
  onProgress?: (done: number, total: number) => void
): Promise<void> {
  if (!uid) return;

  const cleanItems = JSON.parse(JSON.stringify(items)) as EquipmentSparePart[];
  const chunks = chunkEquipmentSpareParts(cleanItems, 300_000).slice(0, 100);
  const total = chunks.length;

  for (let i = 0; i < total; i++) {
    await upsertUserDoc(uid, 'equipmentSparePartsChunks', `chunk_${i}`, {
      index: i,
      items: chunks[i].slice(0, 5000),
    });
    onProgress?.(i + 1, total);
  }

  const clientUpdatedAt = new Date().toISOString().slice(0, 64);
  await upsertUserDoc(uid, 'equipmentSparePartsMeta', META_DOC_ID, {
    chunkCount: total,
    totalItems: Math.min(cleanItems.length, 100000),
    clientUpdatedAt,
  });

  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(`nocibe_eq_parts_meta_ts_${uid}`, clientUpdatedAt);
      localStorage.setItem(`nocibe_eq_parts_cache_${uid}`, JSON.stringify(cleanItems));
    } catch {
      // Quota localStorage éventuel : ignorer sans bloquer
    }
  }
}

export async function loadEquipmentSparePartsChunked(
  uid: string
): Promise<EquipmentSparePart[] | null> {
  if (!uid) return null;

  const metaPath = `users/${uid}/equipmentSparePartsMeta/${META_DOC_ID}`;
  try {
    const metaSnap = await getDoc(
      doc(db, 'users', uid, 'equipmentSparePartsMeta', META_DOC_ID)
    );
    if (!metaSnap.exists()) return null;

    const metaData = metaSnap.data() as {
      chunkCount?: number;
      clientUpdatedAt?: string;
    };
    const remoteTs = metaData.clientUpdatedAt ?? '';
    const cacheTsKey = `nocibe_eq_parts_meta_ts_${uid}`;
    const cacheDataKey = `nocibe_eq_parts_cache_${uid}`;

    if (remoteTs && typeof localStorage !== 'undefined') {
      try {
        if (localStorage.getItem(cacheTsKey) === remoteTs) {
          const cached = localStorage.getItem(cacheDataKey);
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
        getDoc(doc(db, 'users', uid, 'equipmentSparePartsChunks', `chunk_${i}`))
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
        localStorage.setItem(cacheTsKey, remoteTs);
        localStorage.setItem(cacheDataKey, JSON.stringify(allItems));
      } catch {
        // Quota localStorage éventuel : ignorer sans bloquer
      }
    }
    return allItems;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, metaPath);
  }
}
