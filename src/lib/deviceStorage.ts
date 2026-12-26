export type DeviceFileKind = 'video' | 'slide-html' | 'slide-zip' | 'script';

export interface DeviceVaultItem {
  id: string;
  title: string;
  filename: string;
  kind: DeviceFileKind;
  mimeType: string;
  sizeBytes: number;
  blob: Blob;
  resolution?: string;
  fps?: number;
  orientation?: '16:9' | '9:16';
  pythonCode?: string;
  createdAt: string;
}

export type DeviceVaultMeta = Omit<DeviceVaultItem, 'blob'>;

export interface DeviceStorageQuota {
  usedBytes: number;
  quotaBytes: number;
  persisted: boolean;
  supported: boolean;
}

const DB_NAME = 'mathmotion_device_vault';
const DB_VERSION = 1;
const STORE_NAME = 'files';
const AUTO_SAVE_KEY = 'mathmotion_auto_save_device_v1';

function isIndexedDbAvailable(): boolean {
  return typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined';
}

function openVaultDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!isIndexedDbAvailable()) {
      reject(new Error('On-device storage (IndexedDB) is not supported in this browser.'));
      return;
    }
    const req = window.indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        store.createIndex('createdAt', 'createdAt', { unique: false });
        store.createIndex('kind', 'kind', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open on-device storage.'));
  });
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(kb >= 100 ? 0 : 1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(mb >= 100 ? 0 : 1)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}

export function getAutoSaveToDevice(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const raw = window.localStorage.getItem(AUTO_SAVE_KEY);
    if (raw === '1' || raw === 'true') return true;
    if (raw === '0' || raw === 'false') return false;
    // Default ON on Android or when running as an installed standalone app
    const ua = window.navigator.userAgent.toLowerCase();
    const isStandalone =
      window.matchMedia?.('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    return /android/.test(ua) || Boolean(isStandalone);
  } catch {
    return false;
  }
}

export function setAutoSaveToDevice(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(AUTO_SAVE_KEY, enabled ? '1' : '0');
  } catch {
    // Ignore storage errors
  }
}

export async function requestPersistentDeviceStorage(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.storage?.persist) return false;
  try {
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}

export async function getDeviceStorageQuota(): Promise<DeviceStorageQuota> {
  if (typeof navigator === 'undefined' || !navigator.storage?.estimate) {
    return { usedBytes: 0, quotaBytes: 0, persisted: false, supported: false };
  }
  try {
    const [est, persisted] = await Promise.all([
      navigator.storage.estimate(),
      navigator.storage.persisted ? navigator.storage.persisted().catch(() => false) : Promise.resolve(false),
    ]);
    return {
      usedBytes: Number(est.usage || 0),
      quotaBytes: Number(est.quota || 0),
      persisted: Boolean(persisted),
      supported: true,
    };
  } catch {
    return { usedBytes: 0, quotaBytes: 0, persisted: false, supported: false };
  }
}

export async function saveBlobToDevice(input: {
  id: string;
  title: string;
  filename: string;
  kind: DeviceFileKind;
  blob: Blob;
  mimeType?: string;
  resolution?: string;
  fps?: number;
  orientation?: '16:9' | '9:16';
  pythonCode?: string;
}): Promise<DeviceVaultMeta> {
  const db = await openVaultDb();
  const safeMime = input.mimeType || input.blob.type || 'application/octet-stream';
  const record: DeviceVaultItem = {
    id: input.id,
    title: (input.title || input.filename || 'Saved File').trim().slice(0, 140),
    filename: (input.filename || 'mathmotion_file').trim().slice(0, 160),
    kind: input.kind,
    mimeType: safeMime,
    sizeBytes: input.blob.size,
    blob: input.blob,
    resolution: input.resolution,
    fps: input.fps,
    orientation: input.orientation,
    pythonCode: input.pythonCode,
    createdAt: new Date().toISOString(),
  };

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Failed to save file on device.'));
  });
  db.close();

  const { blob: _ignored, ...meta } = record;
  return meta;
}

export async function saveVideoFromUrlToDevice(input: {
  id: string;
  title: string;
  videoUrl: string;
  filename: string;
  resolution?: string;
  fps?: number;
  orientation?: '16:9' | '9:16';
  pythonCode?: string;
}): Promise<DeviceVaultMeta> {
  const res = await fetch(input.videoUrl);
  if (!res.ok) {
    throw new Error(`Could not fetch video to save on device (HTTP ${res.status}).`);
  }
  const blob = await res.blob();
  if (blob.size === 0) {
    throw new Error('Video file was empty.');
  }
  void requestPersistentDeviceStorage();
  return saveBlobToDevice({
    id: input.id,
    title: input.title,
    filename: input.filename.endsWith('.mp4') ? input.filename : `${input.filename}.mp4`,
    kind: 'video',
    blob,
    mimeType: blob.type || 'video/mp4',
    resolution: input.resolution,
    fps: input.fps,
    orientation: input.orientation,
    pythonCode: input.pythonCode,
  });
}

export async function saveScriptToDevice(input: {
  id: string;
  title: string;
  filename: string;
  pythonCode: string;
}): Promise<DeviceVaultMeta> {
  const blob = new Blob([input.pythonCode], { type: 'text/x-python;charset=utf-8' });
  const fname = input.filename.endsWith('.py') ? input.filename : `${input.filename}.py`;
  return saveBlobToDevice({
    id: input.id,
    title: input.title,
    filename: fname,
    kind: 'script',
    blob,
    mimeType: 'text/x-python;charset=utf-8',
    pythonCode: input.pythonCode,
  });
}

export async function importLocalFileToDevice(file: File): Promise<DeviceVaultMeta> {
  const lower = file.name.toLowerCase();
  let kind: DeviceFileKind = 'video';
  let pythonCode: string | undefined;
  if (lower.endsWith('.py')) {
    kind = 'script';
    pythonCode = await file.text().catch(() => undefined);
  } else if (lower.endsWith('.html') || lower.endsWith('.htm')) {
    kind = 'slide-html';
  } else if (lower.endsWith('.zip')) {
    kind = 'slide-zip';
  }
  void requestPersistentDeviceStorage();
  return saveBlobToDevice({
    id: `local_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    title: file.name.replace(/\.[^.]+$/, ''),
    filename: file.name,
    kind,
    blob: file,
    mimeType: file.type || (kind === 'video' ? 'video/mp4' : 'application/octet-stream'),
    pythonCode,
  });
}

export async function listDeviceFiles(): Promise<DeviceVaultMeta[]> {
  if (!isIndexedDbAvailable()) return [];
  const db = await openVaultDb();
  const rows = await new Promise<DeviceVaultItem[]>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).getAll();
    req.onsuccess = () => resolve((req.result as DeviceVaultItem[]) || []);
    req.onerror = () => reject(req.error || new Error('Failed to read on-device storage.'));
  });
  db.close();
  return rows
    .map(({ blob: _ignored, ...meta }) => meta)
    .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
}

export async function getDeviceFile(id: string): Promise<DeviceVaultItem | null> {
  if (!isIndexedDbAvailable()) return null;
  const db = await openVaultDb();
  const item = await new Promise<DeviceVaultItem | null>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).get(id);
    req.onsuccess = () => resolve((req.result as DeviceVaultItem) || null);
    req.onerror = () => reject(req.error || new Error('Failed to load file from device.'));
  });
  db.close();
  return item;
}

export async function deleteDeviceFile(id: string): Promise<void> {
  if (!isIndexedDbAvailable()) return;
  const db = await openVaultDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Failed to delete file from device.'));
  });
  db.close();
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 10000);
}
