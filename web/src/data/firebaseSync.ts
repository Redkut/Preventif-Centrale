/// <reference types="vite/client" />
import { initializeApp, getApps, FirebaseApp } from 'firebase/app';
import {
  getFirestore,
  doc,
  onSnapshot,
  setDoc,
  Firestore,
  Unsubscribe,
} from 'firebase/firestore';
import { NocibeStoreData } from '../types/nocibe';

export type SyncStatus = 'disabled' | 'connecting' | 'synced' | 'error';

const COLLECTION_NAME = 'plant_state';
const DOCUMENT_ID = 'nocibe_main';

function getFirebaseConfig() {
  const apiKey = import.meta.env.VITE_FIREBASE_API_KEY as string | undefined;
  const authDomain = import.meta.env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined;
  const projectId = import.meta.env.VITE_FIREBASE_PROJECT_ID as string | undefined;
  const storageBucket = import.meta.env.VITE_FIREBASE_STORAGE_BUCKET as string | undefined;
  const messagingSenderId = import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID as string | undefined;
  const appId = import.meta.env.VITE_FIREBASE_APP_ID as string | undefined;

  if (!apiKey || !projectId) {
    return null;
  }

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
  const databaseId = import.meta.env.VITE_FIREBASE_DATABASE_ID as string | undefined;
  cachedDb = databaseId ? getFirestore(app, databaseId) : getFirestore(app);
  return cachedDb;
}

export function isFirebaseConfigured(): boolean {
  return getFirebaseConfig() !== null;
}

export function subscribeToRemoteStore(
  onRemoteData: (data: NocibeStoreData) => void,
  onStatusChange?: (status: SyncStatus) => void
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
    (snapshot) => {
      onStatusChange?.('synced');
      if (!snapshot.exists() || snapshot.metadata.hasPendingWrites) {
        return;
      }
      const remote = snapshot.data() as Partial<NocibeStoreData> | undefined;
      if (remote && Array.isArray(remote.equipments)) {
        onRemoteData(remote as NocibeStoreData);
      }
    },
    () => {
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
    const ref = doc(db, COLLECTION_NAME, DOCUMENT_ID);
    await setDoc(ref, data, { merge: true });
    onStatusChange?.('synced');
  } catch {
    onStatusChange?.('error');
  }
}
