import { initializeApp, FirebaseApp } from 'firebase/app';
import {
  getFirestore,
  Firestore,
  doc,
  onSnapshot,
  setDoc,
  deleteField,
  collection,
  deleteDoc,
} from 'firebase/firestore';
import {
  DeviceTelemetry,
  FirmwareManifest,
  LightboxConfig,
  LightboxPreset,
  OtaRequest,
} from '../types/lightbox';

const LOCAL_CONFIG_KEY = 'lightbox_config_v1';
const LOCAL_PRESETS_KEY = 'lightbox_custom_presets_v1';
const DEVICE_ID = import.meta.env.VITE_LIGHTBOX_DEVICE_ID || 'living-room-lightbox';

let app: FirebaseApp | null = null;
let db: Firestore | null = null;

export function isFirebaseConfigured(): boolean {
  return Boolean(
    import.meta.env.VITE_FIREBASE_API_KEY && import.meta.env.VITE_FIREBASE_PROJECT_ID
  );
}

function getDb(): Firestore | null {
  if (!isFirebaseConfigured()) return null;
  if (!app) {
    app = initializeApp({
      apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
      authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
      projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
      storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
      messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
      appId: import.meta.env.VITE_FIREBASE_APP_ID,
    });
    db = getFirestore(app);
  }
  return db;
}

export function loadLocalConfig(fallback: LightboxConfig): LightboxConfig {
  try {
    const raw = localStorage.getItem(LOCAL_CONFIG_KEY);
    if (!raw) return fallback;
    return { ...fallback, ...JSON.parse(raw) };
  } catch {
    return fallback;
  }
}

export function saveLocalConfig(config: LightboxConfig): void {
  try {
    localStorage.setItem(LOCAL_CONFIG_KEY, JSON.stringify(config));
  } catch {
    // Ignore quota errors
  }
}

export function loadLocalCustomPresets(): LightboxPreset[] {
  try {
    const raw = localStorage.getItem(LOCAL_PRESETS_KEY);
    return raw ? (JSON.parse(raw) as LightboxPreset[]) : [];
  } catch {
    return [];
  }
}

export function saveLocalCustomPresets(presets: LightboxPreset[]): void {
  try {
    localStorage.setItem(LOCAL_PRESETS_KEY, JSON.stringify(presets));
  } catch {
    // Ignore quota errors
  }
}

export function subscribeToDeviceConfig(
  onUpdate: (
    config: Partial<LightboxConfig>,
    meta?: { deviceStatus?: DeviceTelemetry; otaRequest?: OtaRequest | null }
  ) => void
): () => void {
  const firestore = getDb();
  if (!firestore) return () => {};

  const ref = doc(firestore, 'devices', DEVICE_ID);
  return onSnapshot(ref, (snap) => {
    if (snap.exists()) {
      const data = snap.data() as Partial<LightboxConfig> & {
        deviceStatus?: DeviceTelemetry;
        otaRequest?: OtaRequest;
      };
      onUpdate(data, {
        deviceStatus: data.deviceStatus,
        otaRequest: data.otaRequest ?? null,
      });
    }
  });
}

export async function requestCloudOtaUpdate(manifest: FirmwareManifest): Promise<void> {
  const firestore = getDb();
  if (!firestore) throw new Error('Firebase is not configured');

  const ref = doc(firestore, 'devices', DEVICE_ID);
  await setDoc(
    ref,
    {
      otaRequest: {
        targetVersion: manifest.version,
        url: manifest.url,
        sha256: manifest.sha256,
        requestedAt: Date.now(),
      },
    },
    { merge: true }
  );
}

export async function cancelCloudOtaUpdate(): Promise<void> {
  const firestore = getDb();
  if (!firestore) return;

  const ref = doc(firestore, 'devices', DEVICE_ID);
  await setDoc(ref, { otaRequest: deleteField() }, { merge: true });
}

export async function pushDeviceConfig(config: LightboxConfig): Promise<void> {
  saveLocalConfig(config);
  const firestore = getDb();
  if (!firestore) return;

  const ref = doc(firestore, 'devices', DEVICE_ID);
  await setDoc(ref, config, { merge: true });
}

export async function saveCloudPreset(preset: LightboxPreset): Promise<void> {
  const firestore = getDb();
  if (!firestore) return;

  const ref = doc(collection(firestore, 'devices', DEVICE_ID, 'presets'), preset.id);
  await setDoc(ref, preset);
}

export async function deleteCloudPreset(presetId: string): Promise<void> {
  const firestore = getDb();
  if (!firestore) return;

  const ref = doc(collection(firestore, 'devices', DEVICE_ID, 'presets'), presetId);
  await deleteDoc(ref);
}
