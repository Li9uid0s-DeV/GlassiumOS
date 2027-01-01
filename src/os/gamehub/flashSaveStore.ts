// -------------------------------------------------------------------------
// GlassiumOS Flash / Ruffle SharedObject Parent-Mediated Store (Step 8-5)
// - Persists Ruffle's virtual localStorage map in parent IndexedDB (large quota)
// - Optionally mirrors compact payloads (<= 195,000 chars) to Firestore via
//   syncGameCloudSave without ever granting allow-same-origin to the iframe.
// -------------------------------------------------------------------------

import {
  GAME_SAVE_MAX_CHARS,
  deleteGameCloudSave,
  restoreGameCloudSave,
  syncGameCloudSave,
  isRealGameSaveEnvelope,
  type GameSaveResult,
} from '../cloudSyncService';

const FLASH_SO_DB_NAME = 'glassium_flash_sharedobjects_v1';
const FLASH_SO_STORE = 'saves';
const FLASH_SO_DB_VERSION = 1;
const MAX_FLASH_LOCAL_BYTES = 8 * 1024 * 1024; // 8 MB safety cap per game in IndexedDB

export interface FlashSharedObjectRecord {
  gameId: string;
  entries: Record<string, string>;
  updatedAt: number;
  bytes: number;
}

export interface FlashSaveLoadResult {
  entries: Record<string, string>;
  updatedAt: number | null;
  source: 'indexeddb' | 'cloud' | 'none';
  bytes: number;
}

export interface FlashSavePersistResult extends GameSaveResult {
  oversizedForCloud: boolean;
}

function sanitizeKey(raw: string): string {
  return (raw || 'default').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 96) || 'default';
}

function measureStringBytes(str: string): number {
  try {
    return new Blob([str]).size;
  } catch {
    return str.length;
  }
}

function openFlashDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(FLASH_SO_DB_NAME, FLASH_SO_DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(FLASH_SO_STORE)) {
        db.createObjectStore(FLASH_SO_STORE, { keyPath: 'gameId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open Flash save DB'));
  });
}

function sanitizeEntries(input: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!input || typeof input !== 'object' || Array.isArray(input)) return out;
  for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
    if (typeof k === 'string' && typeof v === 'string') {
      out[k] = v;
    }
  }
  return out;
}

async function readLocalRecord(safeId: string): Promise<FlashSharedObjectRecord | null> {
  try {
    const db = await openFlashDB();
    return await new Promise<FlashSharedObjectRecord | null>((resolve, reject) => {
      const tx = db.transaction(FLASH_SO_STORE, 'readonly');
      const store = tx.objectStore(FLASH_SO_STORE);
      const req = store.get(safeId);
      req.onsuccess = () => {
        const res = req.result as FlashSharedObjectRecord | undefined;
        resolve(res && res.entries ? res : null);
      };
      req.onerror = () => reject(req.error || new Error('Flash DB read error'));
      tx.oncomplete = () => db.close();
    });
  } catch {
    return null;
  }
}

async function writeLocalRecord(record: FlashSharedObjectRecord): Promise<boolean> {
  try {
    const db = await openFlashDB();
    return await new Promise<boolean>((resolve, reject) => {
      const tx = db.transaction(FLASH_SO_STORE, 'readwrite');
      const store = tx.objectStore(FLASH_SO_STORE);
      store.put(record);
      tx.oncomplete = () => {
        db.close();
        resolve(true);
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error || new Error('Flash DB write error'));
      };
      tx.onabort = () => {
        db.close();
        reject(tx.error || new Error('Flash DB write aborted'));
      };
    });
  } catch {
    return false;
  }
}

async function deleteLocalRecord(safeId: string): Promise<boolean> {
  try {
    const db = await openFlashDB();
    return await new Promise<boolean>((resolve) => {
      const tx = db.transaction(FLASH_SO_STORE, 'readwrite');
      tx.objectStore(FLASH_SO_STORE).delete(safeId);
      tx.oncomplete = () => {
        db.close();
        resolve(true);
      };
      tx.onerror = () => {
        db.close();
        resolve(false);
      };
    });
  } catch {
    return false;
  }
}

export async function loadFlashSharedObject(gameId: string): Promise<FlashSaveLoadResult> {
  const safeId = sanitizeKey(gameId);
  const local = await readLocalRecord(safeId);

  let cloudEntries: Record<string, string> | null = null;
  let cloudUpdatedAt = 0;

  try {
    const cloudRaw = await restoreGameCloudSave(safeId);
    if (cloudRaw && isRealGameSaveEnvelope(cloudRaw) && cloudRaw.kind === 'flash-so') {
      cloudEntries = sanitizeEntries(cloudRaw.data);
      cloudUpdatedAt = typeof cloudRaw.updatedAt === 'number' ? cloudRaw.updatedAt : 0;
    }
  } catch {
    // Cloud fallback is optional; local IndexedDB still works offline
  }

  if (cloudEntries && Object.keys(cloudEntries).length > 0 && (!local || cloudUpdatedAt > local.updatedAt)) {
    const serialized = JSON.stringify(cloudEntries);
    const bytes = measureStringBytes(serialized);
    await writeLocalRecord({
      gameId: safeId,
      entries: cloudEntries,
      updatedAt: cloudUpdatedAt || Date.now(),
      bytes,
    });
    return {
      entries: cloudEntries,
      updatedAt: cloudUpdatedAt || Date.now(),
      source: 'cloud',
      bytes,
    };
  }

  if (local) {
    return {
      entries: sanitizeEntries(local.entries),
      updatedAt: local.updatedAt,
      source: 'indexeddb',
      bytes: local.bytes,
    };
  }

  return {
    entries: {},
    updatedAt: null,
    source: 'none',
    bytes: 0,
  };
}

export async function saveFlashSharedObject(
  gameId: string,
  rawEntries: Record<string, string>
): Promise<FlashSavePersistResult> {
  const safeId = sanitizeKey(gameId);
  const entries = sanitizeEntries(rawEntries);
  const serializedEntries = JSON.stringify(entries);
  const bytes = measureStringBytes(serializedEntries);

  if (bytes > MAX_FLASH_LOCAL_BYTES) {
    return {
      ok: false,
      storedLocal: false,
      storedCloud: false,
      oversizedForCloud: true,
      bytes,
      errorCode: 'too-large',
      message: `Flash save exceeds 8 MB device limit (${(bytes / (1024 * 1024)).toFixed(2)} MB).`,
    };
  }

  const now = Date.now();
  const idbOk = await writeLocalRecord({
    gameId: safeId,
    entries,
    updatedAt: now,
    bytes,
  });

  if (!idbOk) {
    return {
      ok: false,
      storedLocal: false,
      storedCloud: false,
      oversizedForCloud: false,
      bytes,
      errorCode: 'storage-failed',
      message: 'Failed to write Flash SharedObject to IndexedDB.',
    };
  }

  // Mirror to Firestore ONLY when within strict 195k character limit (never truncate!)
  const envelope = {
    __glassiumSaveVersion: 1 as const,
    kind: 'flash-so' as const,
    data: entries,
    updatedAt: now,
  };
  const envelopeLen = JSON.stringify(envelope).length;
  if (envelopeLen > GAME_SAVE_MAX_CHARS) {
    return {
      ok: true,
      storedLocal: true,
      storedCloud: false,
      oversizedForCloud: true,
      bytes,
      message: 'Saved to device IndexedDB only (exceeds 195 KB cloud sync limit).',
    };
  }

  const cloudRes = await syncGameCloudSave(safeId, envelope);
  return {
    ...cloudRes,
    ok: idbOk,
    storedLocal: true,
    oversizedForCloud: false,
    bytes,
  };
}

export async function clearFlashSharedObject(gameId: string): Promise<boolean> {
  const safeId = sanitizeKey(gameId);
  const localDeleted = await deleteLocalRecord(safeId);
  await deleteGameCloudSave(safeId);
  return localDeleted;
}

export async function listFlashSharedObjectIds(): Promise<string[]> {
  try {
    const db = await openFlashDB();
    return await new Promise<string[]>((resolve) => {
      const tx = db.transaction(FLASH_SO_STORE, 'readonly');
      const req = tx.objectStore(FLASH_SO_STORE).getAllKeys();
      req.onsuccess = () => {
        const keys = Array.isArray(req.result) ? req.result.map(String) : [];
        resolve(keys);
      };
      req.onerror = () => resolve([]);
      tx.oncomplete = () => db.close();
    });
  } catch {
    return [];
  }
}
