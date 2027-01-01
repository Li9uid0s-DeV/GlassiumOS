/**
 * GlassiumOS 6 — Complete Data Wipe Orchestrator (Step 8-6)
 *
 * Clears localStorage, sessionStorage, Cache Storage, Service Workers,
 * all known Glassium IndexedDB databases (plus dynamic prefix sweep),
 * and optionally deletes signed-in owner-scoped Firestore cloud records.
 */

import {
  auth,
  db,
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  OperationType,
  handleFirestoreError,
} from './firebaseService';

export const KNOWN_GLASSIUM_IDBS = [
  'glassium_os6_assets_db',
  'glassium_music_local_audio_v1',
  'glassium_flash_sharedobjects_v1',
  'glassium_glassblox_keystore_v1',
] as const;

const OWNER_SUBCOLLECTIONS = [
  'favorites',
  'history',
  'saves',
  'notes',
  'fileMeta',
  'syncDomains',
] as const;

export interface WipeProgressInfo {
  labelJa: string;
  labelEn: string;
}

export interface WipeExecutionResult {
  ok: boolean;
  localCleared: boolean;
  deletedDbNames: string[];
  failedDbNames: string[];
  cachesCleared: number;
  cloudAttempted: boolean;
  cloudDeletedDocs: number;
  cloudError?: string;
}

function deleteSingleIndexedDb(name: string, timeoutMs = 2500): Promise<boolean> {
  return new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') {
      resolve(false);
      return;
    }
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      resolve(ok);
    };
    const timer = window.setTimeout(() => finish(false), timeoutMs);
    try {
      const req = indexedDB.deleteDatabase(name);
      req.onsuccess = () => {
        window.clearTimeout(timer);
        finish(true);
      };
      req.onerror = () => {
        window.clearTimeout(timer);
        finish(false);
      };
      req.onblocked = () => {
        window.clearTimeout(timer);
        finish(false);
      };
    } catch {
      window.clearTimeout(timer);
      finish(false);
    }
  });
}

async function discoverIndexedDbNames(): Promise<string[]> {
  const names = new Set<string>(KNOWN_GLASSIUM_IDBS);
  try {
    const idbFactory = indexedDB as IDBFactory & {
      databases?: () => Promise<Array<{ name?: string }>>;
    };
    if (typeof idbFactory.databases === 'function') {
      const list = await idbFactory.databases();
      for (const entry of list) {
        if (entry?.name && /^(glassium|glasis)/i.test(entry.name)) {
          names.add(entry.name);
        }
      }
    }
  } catch {
    // Fallback strictly to KNOWN_GLASSIUM_IDBS
  }
  return Array.from(names);
}

async function wipeOwnerFirestoreData(
  uid: string,
  onProgress?: (info: WipeProgressInfo) => void
): Promise<number> {
  let deleted = 0;

  onProgress?.({
    labelJa: 'クラウド上のユーザーデータを削除中...',
    labelEn: 'Deleting cloud user data...',
  });

  // 1. Delete liveclip single document if present
  const liveClipPath = `users/${uid}/data/liveclip`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'data', 'liveclip'));
    deleted += 1;
  } catch (err) {
    // Ignore not-found; surface real permission errors
    const msg = err instanceof Error ? err.message : String(err);
    if (!/not[- ]found/i.test(msg)) {
      handleFirestoreError(err, OperationType.DELETE, liveClipPath);
    }
  }

  // 2. Delete all owner-scoped subcollections allowed by firestore.rules
  for (const sub of OWNER_SUBCOLLECTIONS) {
    const colPath = `users/${uid}/${sub}`;
    for (let round = 0; round < 5; round++) {
      const snap = await getDocs(query(collection(db, 'users', uid, sub), limit(200)));
      if (snap.empty) break;
      for (const docSnap of snap.docs) {
        try {
          await deleteDoc(docSnap.ref);
          deleted += 1;
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `${colPath}/${docSnap.id}`);
        }
      }
      if (snap.size < 200) break;
    }
  }

  // 3. Delete root user profile/settings document last
  try {
    await deleteDoc(doc(db, 'users', uid));
    deleted += 1;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (!/not[- ]found/i.test(msg)) {
      handleFirestoreError(err, OperationType.DELETE, `users/${uid}`);
    }
  }

  // 4. Sign out so listeners/sync never immediately recreate docs before reload
  try {
    await auth.signOut();
  } catch {
    // ignore sign-out error during wipe
  }

  return deleted;
}

export async function executeCompleteDataWipe(options: {
  includeCloud: boolean;
  onProgress?: (info: WipeProgressInfo) => void;
}): Promise<WipeExecutionResult> {
  const { includeCloud, onProgress } = options;
  const currentUser = auth.currentUser;
  let cloudDeletedDocs = 0;
  let cloudAttempted = false;
  let cloudError: string | undefined;

  // Step 1: Optional Firestore cloud deletion FIRST (if user opted in and signed in)
  if (includeCloud && currentUser) {
    cloudAttempted = true;
    try {
      cloudDeletedDocs = await wipeOwnerFirestoreData(currentUser.uid, onProgress);
    } catch (err) {
      cloudError = err instanceof Error ? err.message : String(err || 'Cloud wipe failed');
      return {
        ok: false,
        localCleared: false,
        deletedDbNames: [],
        failedDbNames: [],
        cachesCleared: 0,
        cloudAttempted,
        cloudDeletedDocs,
        cloudError,
      };
    }
  }

  // Step 2: Delete all known + discovered IndexedDB databases
  onProgress?.({
    labelJa: '端末内の保存ファイル・DBを消去中...',
    labelEn: 'Clearing local databases & assets...',
  });
  const dbNames = await discoverIndexedDbNames();
  const deletedDbNames: string[] = [];
  const failedDbNames: string[] = [];
  for (const name of dbNames) {
    const ok = await deleteSingleIndexedDb(name);
    if (ok) deletedDbNames.push(name);
    else failedDbNames.push(name);
  }

  // Step 3: Clear Cache Storage
  let cachesCleared = 0;
  onProgress?.({
    labelJa: 'キャッシュと一時データを消去中...',
    labelEn: 'Clearing caches & temporary storage...',
  });
  try {
    if (typeof window !== 'undefined' && 'caches' in window) {
      const keys = await window.caches.keys();
      await Promise.all(
        keys.map(async (k) => {
          const ok = await window.caches.delete(k);
          if (ok) cachesCleared += 1;
        })
      );
    }
  } catch {
    // ignore
  }

  // Step 4: Unregister Service Workers if present
  try {
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((r) => r.unregister()));
    }
  } catch {
    // ignore
  }

  // Step 5: Clear localStorage & sessionStorage last
  let localCleared = true;
  try {
    localStorage.clear();
  } catch {
    localCleared = false;
  }
  try {
    sessionStorage.clear();
  } catch {
    // ignore
  }

  return {
    ok: localCleared,
    localCleared,
    deletedDbNames,
    failedDbNames,
    cachesCleared,
    cloudAttempted,
    cloudDeletedDocs,
  };
}
