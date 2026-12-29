import { playScanBeep } from './codeUtils';

export type SoundSlot = 'success' | 'error';

export interface StoredSoundMeta {
  slot: SoundSlot;
  name: string;
  size: number;
  type: string;
  updatedAt: string;
}

interface StoredSoundRecord extends StoredSoundMeta {
  blob: Blob;
}

const DB_NAME = 'hadirgo_sound_db';
const DB_VERSION = 1;
const STORE_NAME = 'custom_sounds';

function openSoundDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB tidak tersedia pada browser ini.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'slot' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Gagal membuka penyimpanan audio.'));
  });
}

export async function saveCustomSound(slot: SoundSlot, file: File): Promise<StoredSoundMeta> {
  const db = await openSoundDb();
  const record: StoredSoundRecord = {
    slot,
    name: file.name,
    size: file.size,
    type: file.type || 'audio/mpeg',
    updatedAt: new Date().toLocaleString('id-ID'),
    blob: file,
  };
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Gagal menyimpan file suara.'));
  });
  db.close();
  return {
    slot: record.slot,
    name: record.name,
    size: record.size,
    type: record.type,
    updatedAt: record.updatedAt,
  };
}

export async function getCustomSoundRecord(slot: SoundSlot): Promise<StoredSoundRecord | null> {
  try {
    const db = await openSoundDb();
    const res = await new Promise<StoredSoundRecord | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(slot);
      req.onsuccess = () => resolve((req.result as StoredSoundRecord) || null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return res;
  } catch {
    return null;
  }
}

export async function getAllCustomSoundMetas(): Promise<Record<SoundSlot, StoredSoundMeta | null>> {
  const [successRec, errorRec] = await Promise.all([
    getCustomSoundRecord('success'),
    getCustomSoundRecord('error'),
  ]);
  const strip = (rec: StoredSoundRecord | null): StoredSoundMeta | null =>
    rec
      ? {
          slot: rec.slot,
          name: rec.name,
          size: rec.size,
          type: rec.type,
          updatedAt: rec.updatedAt,
        }
      : null;
  return {
    success: strip(successRec),
    error: strip(errorRec),
  };
}

export async function deleteCustomSound(slot: SoundSlot): Promise<void> {
  const db = await openSoundDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(slot);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Gagal menghapus file suara.'));
  });
  db.close();
}

export async function playCustomSoundOrBeep(slot: SoundSlot, volumePercent = 70): Promise<void> {
  const clamped = Math.max(0, Math.min(100, volumePercent));
  if (clamped <= 0) return;
  try {
    const rec = await getCustomSoundRecord(slot);
    if (rec?.blob) {
      const url = URL.createObjectURL(rec.blob);
      const audio = new Audio(url);
      audio.volume = clamped / 100;
      const cleanup = () => URL.revokeObjectURL(url);
      audio.addEventListener('ended', cleanup, { once: true });
      audio.addEventListener('error', cleanup, { once: true });
      await audio.play();
      return;
    }
  } catch {
    // Fallback to synthesized beep if playback fails
  }
  playScanBeep(slot === 'success', clamped);
}

export function formatAudioSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
