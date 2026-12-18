import {
  auth,
  db,
  storage,
  storageRef,
  uploadBytes,
  getDownloadURL,
  doc,
  getDoc,
  getDocs,
  setDoc,
  deleteDoc,
  collection,
  onSnapshot,
  query,
  limit,
  OperationType,
  handleFirestoreError,
} from './firebaseService';

// =========================================================================
// 1. IndexedDB Local Asset Store (Automatic Fallback for Large Blobs)
// =========================================================================
const IDB_NAME = 'glassium_os6_assets_db';
const IDB_STORE = 'assets';
const IDB_VERSION = 1;

interface StoredAssetRecord {
  id: string;
  name: string;
  mimeType: string;
  blob: Blob;
  updatedAt: number;
}

function openAssetDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(IDB_NAME, IDB_VERSION);
    req.onupgradeneeded = () => {
      const idb = req.result;
      if (!idb.objectStoreNames.contains(IDB_STORE)) {
        idb.createObjectStore(IDB_STORE, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB'));
  });
}

export async function saveLocalAssetBlob(id: string, name: string, blob: Blob): Promise<void> {
  try {
    const idb = await openAssetDB();
    await new Promise<void>((resolve, reject) => {
      const tx = idb.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put({
        id,
        name,
        mimeType: blob.type || 'application/octet-stream',
        blob,
        updatedAt: Date.now(),
      } satisfies StoredAssetRecord);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    idb.close();
  } catch (err) {
    console.warn('IndexedDB save fallback warning:', err);
  }
}

export async function loadLocalAssetBlob(id: string): Promise<StoredAssetRecord | null> {
  try {
    const idb = await openAssetDB();
    const record = await new Promise<StoredAssetRecord | null>((resolve, reject) => {
      const tx = idb.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(id);
      req.onsuccess = () => resolve((req.result as StoredAssetRecord | undefined) || null);
      req.onerror = () => reject(req.error);
    });
    idb.close();
    return record;
  } catch {
    return null;
  }
}

export async function deleteLocalAssetBlob(id: string): Promise<void> {
  try {
    const idb = await openAssetDB();
    await new Promise<void>((resolve, reject) => {
      const tx = idb.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    idb.close();
  } catch {
    // ignore
  }
}

/**
 * Hybrid Media Upload:
 * Attempts Firebase Storage upload (when authenticated & Storage enabled)
 * and ALWAYS stores/falls back to IndexedDB so PDFs, images, voice memos,
 * and uploaded files work seamlessly offline or without Storage bucket rules.
 */
export async function uploadHybridAsset(
  scope: 'note_assets' | 'files',
  assetId: string,
  fileName: string,
  blob: Blob
): Promise<{
  localAssetId: string;
  storageUrl?: string;
  syncStatus: 'synced' | 'local';
  objectUrl: string;
}> {
  const safeId = sanitizeDocId(assetId);
  await saveLocalAssetBlob(safeId, fileName, blob);
  const objectUrl = URL.createObjectURL(blob);
  const uid = auth.currentUser?.uid;

  if (uid && storage) {
    try {
      const path = `users/${uid}/${scope}/${safeId}_${fileName.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
      const ref = storageRef(storage, path);
      await Promise.race([
        uploadBytes(ref, blob, { contentType: blob.type || 'application/octet-stream' }),
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Storage timeout')), 4500)),
      ]);
      const storageUrl = await getDownloadURL(ref);
      return { localAssetId: safeId, storageUrl, syncStatus: 'synced', objectUrl };
    } catch {
      // Automatic fallback to IndexedDB
      return { localAssetId: safeId, syncStatus: 'local', objectUrl };
    }
  }
  return { localAssetId: safeId, syncStatus: 'local', objectUrl };
}

export function sanitizeDocId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 110);
  return cleaned || `id_${Date.now()}`;
}

// =========================================================================
// 2. Game Hub Cloud Sync (Ratings, Favorites, History, Cloud Saves)
// =========================================================================
export interface GameRatingSummary {
  average: number;
  count: number;
  userScore?: number;
}

export interface GameHistoryRecord {
  gameId: string;
  title: string;
  lastPlayedAt: number;
  totalPlaySec: number;
  playCount: number;
}

const LS_GAME_RATINGS_CACHE = 'glassium_game_ratings_v1';
const LS_GAME_FAVS_CACHE = 'glassium_game_favorites_v1';
const LS_GAME_HISTORY_CACHE = 'glassium_game_history_v1';

export function getLocalGameFavorites(): string[] {
  try {
    const raw = localStorage.getItem(LS_GAME_FAVS_CACHE);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function setLocalGameFavorites(ids: string[]): void {
  try {
    localStorage.setItem(LS_GAME_FAVS_CACHE, JSON.stringify(ids));
  } catch {
    // ignore
  }
}

export function subscribeUserGameFavorites(
  uid: string | null,
  onChange: (favIds: string[]) => void
): () => void {
  onChange(getLocalGameFavorites());
  if (!uid) return () => {};
  const colPath = `users/${uid}/favorites`;
  const q = query(collection(db, 'users', uid, 'favorites'), limit(200));
  return onSnapshot(
    q,
    (snap) => {
      const ids: string[] = [];
      snap.forEach((d) => ids.push(d.id));
      setLocalGameFavorites(ids);
      onChange(ids);
    },
    (err) => {
      console.warn('Favorites sync warning:', err);
      handleFirestoreError(err, OperationType.LIST, colPath);
    }
  );
}

export async function toggleCloudGameFavorite(gameId: string, currentlyFav: boolean): Promise<boolean> {
  const safeId = sanitizeDocId(gameId);
  const next = !currentlyFav;
  const local = new Set(getLocalGameFavorites());
  if (next) local.add(safeId);
  else local.delete(safeId);
  setLocalGameFavorites(Array.from(local));

  const uid = auth.currentUser?.uid;
  if (!uid) return next;

  const docPath = `users/${uid}/favorites/${safeId}`;
  try {
    if (next) {
      await setDoc(doc(db, 'users', uid, 'favorites', safeId), {
        gameId: safeId,
        addedAt: Date.now(),
      });
    } else {
      await deleteDoc(doc(db, 'users', uid, 'favorites', safeId));
    }
  } catch (err) {
    handleFirestoreError(err, next ? OperationType.WRITE : OperationType.DELETE, docPath);
  }
  return next;
}

export async function fetchGameRatingSummary(gameId: string): Promise<GameRatingSummary> {
  const safeId = sanitizeDocId(gameId);
  try {
    const snap = await getDocs(query(collection(db, 'ratings', safeId, 'votes'), limit(200)));
    let sum = 0;
    let count = 0;
    let userScore: number | undefined;
    const uid = auth.currentUser?.uid;
    snap.forEach((d) => {
      const data = d.data() as { score?: number; uid?: string };
      if (typeof data.score === 'number' && data.score >= 1 && data.score <= 5) {
        sum += data.score;
        count += 1;
        if (uid && (d.id === uid || data.uid === uid)) {
          userScore = data.score;
        }
      }
    });
    const summary: GameRatingSummary = {
      average: count > 0 ? Math.round((sum / count) * 10) / 10 : 0,
      count,
      userScore,
    };
    cacheGameRating(safeId, summary);
    return summary;
  } catch {
    return getCachedGameRatings()[safeId] || { average: 0, count: 0 };
  }
}

export function getCachedGameRatings(): Record<string, GameRatingSummary> {
  try {
    const raw = localStorage.getItem(LS_GAME_RATINGS_CACHE);
    return raw ? (JSON.parse(raw) as Record<string, GameRatingSummary>) : {};
  } catch {
    return {};
  }
}

function cacheGameRating(gameId: string, summary: GameRatingSummary) {
  try {
    const map = getCachedGameRatings();
    map[gameId] = summary;
    localStorage.setItem(LS_GAME_RATINGS_CACHE, JSON.stringify(map));
  } catch {
    // ignore
  }
}

export async function submitGameVote(gameId: string, score: number): Promise<GameRatingSummary> {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    throw new Error('AUTH_REQUIRED');
  }
  const safeId = sanitizeDocId(gameId);
  const clamped = Math.max(1, Math.min(5, Math.round(score)));
  const docPath = `ratings/${safeId}/votes/${uid}`;
  try {
    await setDoc(doc(db, 'ratings', safeId, 'votes', uid), {
      uid,
      gameId: safeId,
      score: clamped,
      updatedAt: Date.now(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, docPath);
  }
  return fetchGameRatingSummary(safeId);
}

export function getLocalGameHistory(): Record<string, GameHistoryRecord> {
  try {
    const raw = localStorage.getItem(LS_GAME_HISTORY_CACHE);
    return raw ? (JSON.parse(raw) as Record<string, GameHistoryRecord>) : {};
  } catch {
    return {};
  }
}

export async function recordGameHistory(
  gameId: string,
  title: string,
  addedPlaySec = 0,
  incrementLaunch = false
): Promise<void> {
  const safeId = sanitizeDocId(gameId);
  const map = getLocalGameHistory();
  const prev = map[safeId] || {
    gameId: safeId,
    title: title.slice(0, 120),
    lastPlayedAt: Date.now(),
    totalPlaySec: 0,
    playCount: 0,
  };
  const next: GameHistoryRecord = {
    gameId: safeId,
    title: title.slice(0, 120),
    lastPlayedAt: Date.now(),
    totalPlaySec: Math.max(0, prev.totalPlaySec + Math.round(addedPlaySec)),
    playCount: prev.playCount + (incrementLaunch ? 1 : 0),
  };
  map[safeId] = next;
  try {
    localStorage.setItem(LS_GAME_HISTORY_CACHE, JSON.stringify(map));
  } catch {
    // ignore
  }

  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const docPath = `users/${uid}/history/${safeId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'history', safeId), next);
  } catch (err) {
    console.warn('Game history sync warning:', err);
    handleFirestoreError(err, OperationType.WRITE, docPath);
  }
}

export async function syncGameCloudSave(gameId: string, payloadObj: Record<string, unknown>): Promise<void> {
  const safeId = sanitizeDocId(gameId);
  const serialized = JSON.stringify(payloadObj).slice(0, 195000);
  try {
    localStorage.setItem(`glassium_gamesave_${safeId}`, serialized);
  } catch {
    // ignore
  }
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const docPath = `users/${uid}/saves/${safeId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'saves', safeId), {
      gameId: safeId,
      payload: serialized,
      updatedAt: Date.now(),
    });
  } catch (err) {
    console.warn('Game cloud save warning:', err);
    handleFirestoreError(err, OperationType.WRITE, docPath);
  }
}

export async function restoreGameCloudSave(gameId: string): Promise<Record<string, unknown> | null> {
  const safeId = sanitizeDocId(gameId);
  const uid = auth.currentUser?.uid;
  if (uid) {
    const docPath = `users/${uid}/saves/${safeId}`;
    try {
      const snap = await getDoc(doc(db, 'users', uid, 'saves', safeId));
      if (snap.exists()) {
        const data = snap.data() as { payload?: string };
        if (data.payload) {
          localStorage.setItem(`glassium_gamesave_${safeId}`, data.payload);
          return JSON.parse(data.payload) as Record<string, unknown>;
        }
      }
    } catch (err) {
      console.warn('Game cloud restore warning:', err);
      handleFirestoreError(err, OperationType.GET, docPath);
    }
  }
  try {
    const raw = localStorage.getItem(`glassium_gamesave_${safeId}`);
    return raw ? (JSON.parse(raw) as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

// =========================================================================
// 3. Shared Sticky Notes Bus (Desktop ⇔ GlassiumOS Note ⇔ Game Overlay)
// =========================================================================
export interface SharedStickyNote {
  id: string;
  noteId?: string;
  title: string;
  text: string;
  color: 'cyan' | 'violet' | 'amber' | 'emerald' | 'rose';
  x: number;
  y: number;
  pinnedToGame?: boolean;
  sketchThumb?: string;
  checklist?: Array<{ id: string; text: string; done: boolean }>;
  updatedAt: number;
}

const LS_SHARED_STICKIES = 'glassium_shared_stickies_v2';
const STICKY_CHANNEL_NAME = 'glassium_os6_sticky_bus';
const stickyListeners = new Set<(notes: SharedStickyNote[]) => void>();
let stickyBroadcast: BroadcastChannel | null = null;

function getStickyBroadcast(): BroadcastChannel | null {
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') return null;
  if (!stickyBroadcast) {
    stickyBroadcast = new BroadcastChannel(STICKY_CHANNEL_NAME);
    stickyBroadcast.onmessage = (ev) => {
      if (ev.data?.type === 'STICKY_UPDATE' && Array.isArray(ev.data.notes)) {
        stickyListeners.forEach((fn) => fn(ev.data.notes as SharedStickyNote[]));
      }
    };
  }
  return stickyBroadcast;
}

export function loadSharedStickyNotes(): SharedStickyNote[] {
  try {
    const raw = localStorage.getItem(LS_SHARED_STICKIES);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed as SharedStickyNote[];
    }
    // Migrate legacy DeskStickyNote entries if present
    const legacyRaw = localStorage.getItem('glassium_sticky_notes_v1');
    if (legacyRaw) {
      const legacy = JSON.parse(legacyRaw) as Array<{
        id: string;
        text: string;
        color?: SharedStickyNote['color'];
        x?: number;
        y?: number;
      }>;
      if (Array.isArray(legacy)) {
        return legacy.map((item) => ({
          id: item.id,
          title: item.text.split('\n')[0]?.slice(0, 32) || 'Sticky Note',
          text: item.text,
          color: item.color || 'cyan',
          x: item.x ?? 80,
          y: item.y ?? 100,
          pinnedToGame: false,
          updatedAt: Date.now(),
        }));
      }
    }
  } catch {
    // ignore
  }
  return [];
}

export function saveSharedStickyNotes(notes: SharedStickyNote[]): void {
  try {
    localStorage.setItem(LS_SHARED_STICKIES, JSON.stringify(notes));
  } catch {
    // ignore
  }
  stickyListeners.forEach((fn) => fn(notes));
  try {
    getStickyBroadcast()?.postMessage({ type: 'STICKY_UPDATE', notes });
  } catch {
    // ignore
  }
}

export function upsertSharedStickyNote(sticky: SharedStickyNote): SharedStickyNote[] {
  const list = loadSharedStickyNotes();
  const idx = list.findIndex((n) => n.id === sticky.id || (sticky.noteId && n.noteId === sticky.noteId));
  const next =
    idx >= 0
      ? list.map((n, i) => (i === idx ? { ...n, ...sticky, updatedAt: Date.now() } : n))
      : [{ ...sticky, updatedAt: Date.now() }, ...list];
  saveSharedStickyNotes(next);
  return next;
}

export function removeSharedStickyNote(id: string): SharedStickyNote[] {
  const next = loadSharedStickyNotes().filter((n) => n.id !== id && n.noteId !== id);
  saveSharedStickyNotes(next);
  return next;
}

export function subscribeSharedStickyNotes(listener: (notes: SharedStickyNote[]) => void): () => void {
  getStickyBroadcast();
  stickyListeners.add(listener);
  listener(loadSharedStickyNotes());
  const onStorage = (ev: StorageEvent) => {
    if (ev.key === LS_SHARED_STICKIES) {
      listener(loadSharedStickyNotes());
    }
  };
  window.addEventListener('storage', onStorage);
  return () => {
    stickyListeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

// =========================================================================
// 4. GlassiumOS Note Cloud Sync + Note⇔Sticky Transfer Bridge
// =========================================================================
export interface CloudNoteRecord {
  id: string;
  title: string;
  content: string;
  category: 'General' | 'Meeting' | 'Journal' | 'Ideas' | 'Project' | 'TechSpec';
  folder: string;
  bgColor: 'dark' | 'white' | 'amber' | 'slate' | 'mint' | 'violet';
  colorLabel: 'none' | 'cyan' | 'emerald' | 'amber' | 'rose' | 'violet';
  paperStyle: 'plain' | 'lined' | 'grid' | 'dot';
  tags: string[];
  pinned: boolean;
  trashed?: boolean;
  isLocked?: boolean;
  encryptedPayload?: string;
  lockSalt?: string;
  inkData?: string; // JSON string of strokes & smart shapes
  sketchThumb?: string; // Compact JPEG data URL preview
  checklist?: Array<{ id: string; text: string; done: boolean }>;
  attachments?: Array<{
    id: string;
    kind: 'image' | 'pdf' | 'audio';
    name: string;
    localAssetId: string;
    storageUrl?: string;
    syncStatus: 'local' | 'synced';
    durationSec?: number;
  }>;
  reminderAt?: number;
  reminderRepeat?: 'none' | 'daily' | 'weekly';
  isStickyActive?: boolean;
  createdAt: number;
  updatedAt: number;
}

const LS_NOTES_V2 = 'glassium_os6_notes_v2';
const noteListeners = new Set<(notes: CloudNoteRecord[]) => void>();

export function loadLocalNotesV2(): CloudNoteRecord[] {
  try {
    const raw = localStorage.getItem(LS_NOTES_V2);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed as CloudNoteRecord[];
    }
  } catch {
    // ignore
  }
  return [];
}

export function saveLocalNotesV2(notes: CloudNoteRecord[]): void {
  try {
    localStorage.setItem(LS_NOTES_V2, JSON.stringify(notes));
  } catch {
    // ignore
  }
  noteListeners.forEach((fn) => fn(notes));
}

export function subscribeLocalNotesV2(listener: (notes: CloudNoteRecord[]) => void): () => void {
  noteListeners.add(listener);
  return () => {
    noteListeners.delete(listener);
  };
}

export function subscribeCloudNotes(
  uid: string | null,
  onSync: (notes: CloudNoteRecord[]) => void
): () => void {
  if (!uid) return () => {};
  const colPath = `users/${uid}/notes`;
  const q = query(collection(db, 'users', uid, 'notes'), limit(120));
  return onSnapshot(
    q,
    (snap) => {
      const remote: CloudNoteRecord[] = [];
      snap.forEach((d) => {
        remote.push(d.data() as CloudNoteRecord);
      });
      onSync(remote);
    },
    (err) => {
      console.warn('Cloud notes sync warning:', err);
      handleFirestoreError(err, OperationType.LIST, colPath);
    }
  );
}

export async function syncNoteToCloud(note: CloudNoteRecord): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const safeId = sanitizeDocId(note.id);
  const docPath = `users/${uid}/notes/${safeId}`;
  const payload: Record<string, unknown> = {
    id: safeId,
    title: (note.title || '').slice(0, 180),
    content: (note.content || '').slice(0, 240000),
    category: (note.category || 'General').slice(0, 48),
    folder: (note.folder || 'Inbox').slice(0, 80),
    bgColor: (note.bgColor || 'dark').slice(0, 32),
    colorLabel: (note.colorLabel || 'none').slice(0, 32),
    paperStyle: (note.paperStyle || 'plain').slice(0, 32),
    tags: (note.tags || []).slice(0, 20).map((t) => t.slice(0, 32)),
    pinned: Boolean(note.pinned),
    trashed: Boolean(note.trashed),
    isLocked: Boolean(note.isLocked),
    checklist: (note.checklist || []).slice(0, 100),
    attachments: (note.attachments || []).slice(0, 30),
    isStickyActive: Boolean(note.isStickyActive),
    createdAt: note.createdAt || Date.now(),
    updatedAt: note.updatedAt || Date.now(),
  };
  if (note.encryptedPayload) payload.encryptedPayload = note.encryptedPayload.slice(0, 290000);
  if (note.lockSalt) payload.lockSalt = note.lockSalt.slice(0, 128);
  if (note.inkData) payload.inkData = note.inkData.slice(0, 340000);
  if (note.sketchThumb) payload.sketchThumb = note.sketchThumb.slice(0, 58000);
  if (typeof note.reminderAt === 'number') payload.reminderAt = note.reminderAt;
  if (note.reminderRepeat) payload.reminderRepeat = note.reminderRepeat;

  try {
    await setDoc(doc(db, 'users', uid, 'notes', safeId), payload);
  } catch (err) {
    console.warn('Cloud note write warning:', err);
    handleFirestoreError(err, OperationType.WRITE, docPath);
  }
}

export async function deleteNoteFromCloud(noteId: string): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const safeId = sanitizeDocId(noteId);
  const docPath = `users/${uid}/notes/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'notes', safeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, docPath);
  }
}

/**
 * Sticky -> Note one-click transfer helper (callable from Desktop & Game Overlay)
 */
export async function transferStickyToNewNote(sticky: SharedStickyNote): Promise<CloudNoteRecord> {
  const now = Date.now();
  const noteId = sanitizeDocId(`note_sticky_${now}`);
  const firstLine = sticky.title?.trim() || sticky.text.split('\n')[0]?.trim() || 'Sticky Memo';
  const note: CloudNoteRecord = {
    id: noteId,
    title: firstLine.slice(0, 80),
    content: `# ${firstLine}\n\n${sticky.text}\n\n> Transferred from Liquid Glass Sticky (${new Date(now).toLocaleString()})`,
    category: 'Ideas',
    folder: 'Sticky Notes',
    bgColor: 'dark',
    colorLabel: sticky.color,
    paperStyle: 'plain',
    tags: ['Sticky'],
    pinned: false,
    trashed: false,
    isLocked: false,
    checklist: sticky.checklist || [],
    sketchThumb: sticky.sketchThumb,
    isStickyActive: true,
    createdAt: now,
    updatedAt: now,
  };
  const current = loadLocalNotesV2();
  saveLocalNotesV2([note, ...current]);
  upsertSharedStickyNote({ ...sticky, noteId });
  await syncNoteToCloud(note).catch(() => {});
  return note;
}

// =========================================================================
// 5. Files Metadata Cloud Sync & Custom Game Hub Registration Bridge
// =========================================================================
export interface CloudFileMetaRecord {
  id: string;
  name: string;
  folderPath: string;
  fileType: string;
  sizeBytes?: number;
  tags?: string[];
  storageUrl?: string;
  localAssetId?: string;
  syncStatus: 'local' | 'syncing' | 'synced';
  updatedAt: number;
}

export function subscribeUserFileMeta(
  uid: string | null,
  onSync: (records: Record<string, CloudFileMetaRecord>) => void
): () => void {
  if (!uid) return () => {};
  const colPath = `users/${uid}/fileMeta`;
  const q = query(collection(db, 'users', uid, 'fileMeta'), limit(200));
  return onSnapshot(
    q,
    (snap) => {
      const map: Record<string, CloudFileMetaRecord> = {};
      snap.forEach((d) => {
        const rec = d.data() as CloudFileMetaRecord;
        map[d.id] = rec;
      });
      onSync(map);
    },
    (err) => {
      console.warn('File metadata sync warning:', err);
      handleFirestoreError(err, OperationType.LIST, colPath);
    }
  );
}

export async function syncFileMetaToCloud(meta: CloudFileMetaRecord): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const safeId = sanitizeDocId(meta.id);
  const docPath = `users/${uid}/fileMeta/${safeId}`;
  const payload: Record<string, unknown> = {
    id: safeId,
    name: meta.name.slice(0, 180),
    folderPath: meta.folderPath.slice(0, 240),
    fileType: meta.fileType.slice(0, 32),
    sizeBytes: meta.sizeBytes ?? 0,
    tags: (meta.tags || []).slice(0, 16),
    syncStatus: meta.syncStatus,
    updatedAt: Date.now(),
  };
  if (meta.storageUrl) payload.storageUrl = meta.storageUrl.slice(0, 2000);
  if (meta.localAssetId) payload.localAssetId = meta.localAssetId.slice(0, 128);
  try {
    await setDoc(doc(db, 'users', uid, 'fileMeta', safeId), payload);
  } catch (err) {
    console.warn('File metadata write warning:', err);
    handleFirestoreError(err, OperationType.WRITE, docPath);
  }
}

export interface CustomRegisteredGame {
  id: string;
  title: string;
  shortDescription: string;
  fullDescription: string;
  controls: string;
  category: 'Action' | 'FPS' | 'RPG' | 'Racing' | 'Puzzle' | 'Horror' | 'Rhythm';
  engineType: 'HTML5' | 'Unity';
  url?: string;
  htmlContent?: string;
  localAssetId?: string;
  createdAt: number;
}

const LS_CUSTOM_GAMES = 'glassium_custom_games_v1';

export function loadCustomRegisteredGames(): CustomRegisteredGame[] {
  try {
    const raw = localStorage.getItem(LS_CUSTOM_GAMES);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? (parsed as CustomRegisteredGame[]) : [];
  } catch {
    return [];
  }
}

export function registerCustomGameFromFiles(game: CustomRegisteredGame): CustomRegisteredGame[] {
  const list = loadCustomRegisteredGames();
  const next = [game, ...list.filter((g) => g.id !== game.id)];
  try {
    localStorage.setItem(LS_CUSTOM_GAMES, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent('glassium:custom-games-updated'));
  } catch {
    // ignore
  }
  return next;
}
