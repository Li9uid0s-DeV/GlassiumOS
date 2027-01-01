// -------------------------------------------------------------------------
// GlassiumOS 6 — Expanded Allowlist Cloud Sync Service (Step 8-4)
// Local-first cross-device sync for:
//   - music_library            (default ON)  fav tracks/albums/artists & playlists
//   - music_history            (default ON)  bounded play history (<= 120 items)
//   - entertainment_watchlist  (default ON)  saved watchlist IDs
//   - music_taste_events       (OPT-IN, OFF) taste signals (bounded <= 300 items)
//   - ai_conversations         (OPT-IN, OFF) AI chat history (bounded <= 20 convs)
//
// EXPLICITLY EXCLUDED (never read or written to Firestore):
//   - Window state / open windows / positions
//   - liteMode (device-local performance mode)
//   - PIN, passwords, API keys, OAuth tokens, cookies, proxy settings
//
// Firestore path: `/users/{uid}/syncDomains/{domainId}`
// Syncs silently degrade to local-only when signed out, while surfacing all
// real errors via `CLOUD_SYNC_ALERT_EVENT` and per-domain status tracking.
// -------------------------------------------------------------------------

import {
  type FirebaseUser,
  OperationType,
  auth,
  db,
  doc,
  ensureUserDocument,
  getDoc,
  logFirestoreError,
  onSnapshot,
  setDoc,
} from './firebaseService';
import type { ShellSyncStatus } from './shellSettingsSync';
import { safeSetJson } from './storageGuard';

export const SYNC_DOMAIN_SCHEMA_VERSION = 1 as const;
export const SYNC_DOMAIN_DEBOUNCE_MS = 1600;
export const SYNC_DOMAIN_MAX_PAYLOAD_CHARS = 240_000; // < 250000 in firestore.rules

export const CLOUD_SYNC_PREFS_KEY = 'glassium_cloud_sync_domains_v1';
export const CLOUD_SYNC_ALERT_EVENT = 'glassium:cloud-sync-alert';
export const CLOUD_SYNC_STATUS_EVENT = 'glassium:cloud-sync-status';
export const CLOUD_DOMAIN_UPDATED_EVENT = 'glassium:cloud-domain-updated';

export const MUSIC_STORAGE_KEYS = {
  favTracks: 'glassium_music_v6_fav_tracks',
  favAlbums: 'glassium_music_v6_fav_albums',
  favArtists: 'glassium_music_v6_fav_artists',
  playlists: 'glassium_music_v6_playlists',
  history: 'glassium_music_v6_history',
  tasteEvents: 'glassium_music_taste_events_v1',
} as const;

export const ENTERTAINMENT_WATCHLIST_KEY = 'glassium_entertainment_watchlist';
export const AI_CONVERSATIONS_KEY = 'glasis_ai_conversations_v3';

export type SyncDomainId =
  | 'music_library'
  | 'music_history'
  | 'entertainment_watchlist'
  | 'music_taste_events'
  | 'ai_conversations';

export const ALL_SYNC_DOMAIN_IDS: readonly SyncDomainId[] = [
  'music_library',
  'music_history',
  'entertainment_watchlist',
  'music_taste_events',
  'ai_conversations',
] as const;

export interface CloudSyncDomainPrefs {
  music_library: boolean;
  music_history: boolean;
  entertainment_watchlist: boolean;
  music_taste_events: boolean; // opt-in default false
  ai_conversations: boolean; // opt-in default false
  game_history_merge: boolean; // default true
}

export const DEFAULT_CLOUD_SYNC_DOMAIN_PREFS: CloudSyncDomainPrefs = {
  music_library: true,
  music_history: true,
  entertainment_watchlist: true,
  music_taste_events: false,
  ai_conversations: false,
  game_history_merge: true,
};

export interface DomainSyncState {
  status: ShellSyncStatus;
  lastSyncedAt: number | null;
  errorCode: string | null;
  errorMessage: string | null;
  itemCount: number;
}

export interface CloudSyncAlertDetail {
  scope: SyncDomainId | 'game_history' | 'game_save' | 'notes';
  labelJa: string;
  labelEn: string;
  offline: boolean;
  code: string;
  message: string;
  timestamp: number;
}

export interface CloudDomainUpdatedDetail {
  domainId: SyncDomainId;
  itemCount: number;
  updatedAt: number;
}

interface SyncDomainDoc {
  domainId: SyncDomainId;
  version: number;
  updatedAt: number;
  payload: string;
  itemCount: number;
}

export const DOMAIN_LABELS: Record<
  SyncDomainId | 'game_history' | 'game_save' | 'notes',
  { ja: string; en: string }
> = {
  music_library: { ja: '音楽お気に入り・プレイリスト', en: 'Music Library & Playlists' },
  music_history: { ja: '音楽再生履歴', en: 'Music Play History' },
  entertainment_watchlist: { ja: 'エンタメ ウォッチリスト', en: 'Entertainment Watchlist' },
  music_taste_events: { ja: '音楽嗜好イベント（Opt-in）', en: 'Music Taste Events (Opt-in)' },
  ai_conversations: { ja: 'AI会話履歴（Opt-in）', en: 'AI Conversations (Opt-in)' },
  game_history: { ja: 'ゲーム履歴（端末間マージ）', en: 'Game History (Merge)' },
  game_save: { ja: 'ゲームセーブデータ', en: 'Game Save Data' },
  notes: { ja: 'メモ帳クラウド同期', en: 'Notes Cloud Sync' },
};

const MAX_MUSIC_HISTORY_ITEMS = 120;
const MAX_TASTE_EVENT_ITEMS = 300;
const MAX_WATCHLIST_ITEMS = 300;
const MAX_AI_CONVERSATIONS = 20;

const lastAlertByScope = new Map<string, number>();

export function emitCloudSyncAlert(
  scope: CloudSyncAlertDetail['scope'],
  err: unknown,
  explicitMessage?: string
): { offline: boolean; code: string; message: string } {
  const raw = err as { code?: string; message?: string } | null | undefined;
  const code = typeof raw?.code === 'string' ? raw.code : 'sync-error';
  const rawMsg =
    explicitMessage ||
    (err instanceof Error ? err.message : typeof raw?.message === 'string' ? raw.message : String(err || 'Sync failed'));
  const offline =
    code === 'unavailable' ||
    /offline/i.test(rawMsg) ||
    (typeof navigator !== 'undefined' && navigator.onLine === false);

  const label = DOMAIN_LABELS[scope];
  const now = Date.now();
  const prevAt = lastAlertByScope.get(scope) || 0;
  // Throttle repeated UI alerts per scope to once every 15s while keeping state updated
  if (typeof window !== 'undefined' && now - prevAt > 15_000) {
    lastAlertByScope.set(scope, now);
    const detail: CloudSyncAlertDetail = {
      scope,
      labelJa: label.ja,
      labelEn: label.en,
      offline,
      code,
      message: rawMsg.slice(0, 220),
      timestamp: now,
    };
    window.dispatchEvent(new CustomEvent<CloudSyncAlertDetail>(CLOUD_SYNC_ALERT_EVENT, { detail }));
  }

  return { offline, code, message: rawMsg };
}

export function loadCloudSyncDomainPrefs(): CloudSyncDomainPrefs {
  if (typeof window === 'undefined') return { ...DEFAULT_CLOUD_SYNC_DOMAIN_PREFS };
  try {
    const raw = window.localStorage.getItem(CLOUD_SYNC_PREFS_KEY);
    if (!raw) return { ...DEFAULT_CLOUD_SYNC_DOMAIN_PREFS };
    const p = JSON.parse(raw) as Partial<CloudSyncDomainPrefs>;
    return {
      music_library: typeof p.music_library === 'boolean' ? p.music_library : true,
      music_history: typeof p.music_history === 'boolean' ? p.music_history : true,
      entertainment_watchlist:
        typeof p.entertainment_watchlist === 'boolean' ? p.entertainment_watchlist : true,
      music_taste_events: typeof p.music_taste_events === 'boolean' ? p.music_taste_events : false,
      ai_conversations: typeof p.ai_conversations === 'boolean' ? p.ai_conversations : false,
      game_history_merge: typeof p.game_history_merge === 'boolean' ? p.game_history_merge : true,
    };
  } catch {
    return { ...DEFAULT_CLOUD_SYNC_DOMAIN_PREFS };
  }
}

export function saveCloudSyncDomainPrefs(patch: Partial<CloudSyncDomainPrefs>): CloudSyncDomainPrefs {
  const next: CloudSyncDomainPrefs = {
    ...loadCloudSyncDomainPrefs(),
    ...patch,
  };
  safeSetJson(CLOUD_SYNC_PREFS_KEY, next, { silent: true });
  notifyStatusListeners();
  // Immediately re-evaluate subscriptions & push if a domain was just enabled
  if (activeUserRef) {
    syncSubscriptionsWithPrefs(activeUserRef, next);
  }
  return next;
}

// =========================================================================
// Safe JSON Readers & Strict Bounded Serializers
// =========================================================================
function readLocalJson<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function getObjId(item: unknown): string {
  if (!item || typeof item !== 'object') return '';
  const rec = item as Record<string, unknown>;
  if (typeof rec.id === 'string' && rec.id) return rec.id;
  if (typeof rec.name === 'string' && rec.name) return `name:${rec.name}`;
  return '';
}

function mergeArrayById<T>(localArr: T[], remoteArr: T[], maxItems: number): T[] {
  const byId = new Map<string, T>();
  const ordered: string[] = [];

  const upsert = (item: T) => {
    const id = getObjId(item);
    if (!id) return;
    if (!byId.has(id)) ordered.push(id);
    const existing = byId.get(id);
    if (!existing) {
      byId.set(id, item);
      return;
    }
    const exTs =
      typeof (existing as Record<string, unknown>).updatedAt === 'number'
        ? ((existing as Record<string, unknown>).updatedAt as number)
        : 0;
    const inTs =
      typeof (item as Record<string, unknown>).updatedAt === 'number'
        ? ((item as Record<string, unknown>).updatedAt as number)
        : 0;
    byId.set(id, inTs >= exTs ? item : existing);
  };

  for (const item of localArr) upsert(item);
  for (const item of remoteArr) upsert(item);

  return ordered
    .slice(0, maxItems)
    .map((id) => byId.get(id)!)
    .filter(Boolean);
}

interface MusicLibrarySnapshot {
  favTracks: unknown[];
  favAlbums: unknown[];
  favArtists: unknown[];
  playlists: unknown[];
}

function serializeBoundedJson(
  buildPayload: (limitFactor: number) => { data: unknown; itemCount: number }
): { payload: string; itemCount: number } | null {
  const factors = [1, 0.7, 0.5, 0.35, 0.2];
  for (const factor of factors) {
    const { data, itemCount } = buildPayload(factor);
    const serialized = JSON.stringify(data);
    if (serialized.length <= SYNC_DOMAIN_MAX_PAYLOAD_CHARS) {
      return {
        payload: serialized,
        itemCount: Math.max(0, Math.min(1000, itemCount)),
      };
    }
  }
  return null;
}

function readLocalDomainSnapshot(domainId: SyncDomainId): { payload: string; itemCount: number } | null {
  switch (domainId) {
    case 'music_library': {
      const favTracks = readLocalJson<unknown[]>(MUSIC_STORAGE_KEYS.favTracks, []);
      const favAlbums = readLocalJson<unknown[]>(MUSIC_STORAGE_KEYS.favAlbums, []);
      const favArtists = readLocalJson<unknown[]>(MUSIC_STORAGE_KEYS.favArtists, []);
      const playlists = readLocalJson<unknown[]>(MUSIC_STORAGE_KEYS.playlists, []);
      const safeTracks = Array.isArray(favTracks) ? favTracks : [];
      const safeAlbums = Array.isArray(favAlbums) ? favAlbums : [];
      const safeArtists = Array.isArray(favArtists) ? favArtists : [];
      const safePlaylists = Array.isArray(playlists) ? playlists : [];

      return serializeBoundedJson((factor) => {
        const tracksSlice = safeTracks.slice(0, Math.max(10, Math.floor(200 * factor)));
        const albumsSlice = safeAlbums.slice(0, Math.max(5, Math.floor(100 * factor)));
        const artistsSlice = safeArtists.slice(0, Math.max(5, Math.floor(100 * factor)));
        const playlistsSlice = safePlaylists.slice(0, Math.max(3, Math.floor(40 * factor)));
        const total =
          tracksSlice.length + albumsSlice.length + artistsSlice.length + playlistsSlice.length;
        return {
          data: {
            favTracks: tracksSlice,
            favAlbums: albumsSlice,
            favArtists: artistsSlice,
            playlists: playlistsSlice,
          } satisfies MusicLibrarySnapshot,
          itemCount: total,
        };
      });
    }

    case 'music_history': {
      const history = readLocalJson<unknown[]>(MUSIC_STORAGE_KEYS.history, []);
      const safeHistory = Array.isArray(history) ? history : [];
      return serializeBoundedJson((factor) => {
        const slice = safeHistory.slice(0, Math.max(10, Math.floor(MAX_MUSIC_HISTORY_ITEMS * factor)));
        return { data: slice, itemCount: slice.length };
      });
    }

    case 'entertainment_watchlist': {
      const list = readLocalJson<unknown[]>(ENTERTAINMENT_WATCHLIST_KEY, []);
      const safeList = Array.isArray(list)
        ? Array.from(new Set(list.filter((x): x is string => typeof x === 'string' && x.length > 0 && x.length <= 160)))
        : [];
      return serializeBoundedJson((factor) => {
        const slice = safeList.slice(0, Math.max(10, Math.floor(MAX_WATCHLIST_ITEMS * factor)));
        return { data: slice, itemCount: slice.length };
      });
    }

    case 'music_taste_events': {
      const events = readLocalJson<unknown[]>(MUSIC_STORAGE_KEYS.tasteEvents, []);
      const safeEvents = Array.isArray(events) ? events : [];
      return serializeBoundedJson((factor) => {
        const slice = safeEvents.slice(0, Math.max(10, Math.floor(MAX_TASTE_EVENT_ITEMS * factor)));
        return { data: slice, itemCount: slice.length };
      });
    }

    case 'ai_conversations': {
      const convs = readLocalJson<unknown[]>(AI_CONVERSATIONS_KEY, []);
      const safeConvs = Array.isArray(convs) ? convs : [];
      return serializeBoundedJson((factor) => {
        const maxConvs = Math.max(2, Math.floor(MAX_AI_CONVERSATIONS * factor));
        const maxMsgs = Math.max(8, Math.floor(30 * factor));
        const stripped = safeConvs.slice(0, maxConvs).map((rawConv) => {
          if (!rawConv || typeof rawConv !== 'object') return rawConv;
          const c = rawConv as Record<string, unknown>;
          const msgs = Array.isArray(c.messages) ? c.messages.slice(-maxMsgs) : [];
          return {
            ...c,
            messages: msgs.map((rawMsg) => {
              if (!rawMsg || typeof rawMsg !== 'object') return rawMsg;
              const m = rawMsg as Record<string, unknown>;
              // Never upload binary attachment blobs or data URLs into conversation sync
              return {
                ...m,
                attachments: Array.isArray(m.attachments)
                  ? m.attachments.map((att) => {
                      const a = att && typeof att === 'object' ? (att as Record<string, unknown>) : {};
                      return { id: a.id, kind: a.kind, name: a.name, size: a.size };
                    })
                  : undefined,
              };
            }),
          };
        });
        return { data: stripped, itemCount: stripped.length };
      });
    }
  }
}

function getHistoryEntryKey(item: unknown): string {
  if (!item || typeof item !== 'object') return '';
  const rec = item as Record<string, unknown>;
  const trackRec = rec.track && typeof rec.track === 'object' ? (rec.track as Record<string, unknown>) : null;
  const tid =
    typeof trackRec?.id === 'string'
      ? trackRec.id
      : typeof rec.id === 'string'
      ? rec.id
      : '';
  const playedAt = typeof rec.playedAt === 'number' ? rec.playedAt : 0;
  return tid ? `${tid}:${playedAt}` : '';
}

function getHistoryEntryTs(item: unknown): number {
  if (!item || typeof item !== 'object') return 0;
  const rec = item as Record<string, unknown>;
  return typeof rec.playedAt === 'number' ? rec.playedAt : 0;
}

function applyMergedRemoteDomain(domainId: SyncDomainId, rawPayload: string): {
  changed: boolean;
  itemCount: number;
  mergedLocalJson: string;
} {
  let remoteData: unknown;
  try {
    remoteData = JSON.parse(rawPayload);
  } catch {
    return { changed: false, itemCount: 0, mergedLocalJson: '' };
  }

  switch (domainId) {
    case 'music_library': {
      const rem = remoteData && typeof remoteData === 'object' ? (remoteData as Partial<MusicLibrarySnapshot>) : {};
      const localTracks = readLocalJson<unknown[]>(MUSIC_STORAGE_KEYS.favTracks, []);
      const localAlbums = readLocalJson<unknown[]>(MUSIC_STORAGE_KEYS.favAlbums, []);
      const localArtists = readLocalJson<unknown[]>(MUSIC_STORAGE_KEYS.favArtists, []);
      const localPlaylists = readLocalJson<unknown[]>(MUSIC_STORAGE_KEYS.playlists, []);

      const prevStr = JSON.stringify({
        favTracks: localTracks,
        favAlbums: localAlbums,
        favArtists: localArtists,
        playlists: localPlaylists,
      });

      const mergedTracks = mergeArrayById(
        Array.isArray(localTracks) ? localTracks : [],
        Array.isArray(rem.favTracks) ? rem.favTracks : [],
        200
      );
      const mergedAlbums = mergeArrayById(
        Array.isArray(localAlbums) ? localAlbums : [],
        Array.isArray(rem.favAlbums) ? rem.favAlbums : [],
        100
      );
      const mergedArtists = mergeArrayById(
        Array.isArray(localArtists) ? localArtists : [],
        Array.isArray(rem.favArtists) ? rem.favArtists : [],
        100
      );
      const mergedPlaylists = mergeArrayById(
        Array.isArray(localPlaylists) ? localPlaylists : [],
        Array.isArray(rem.playlists) ? rem.playlists : [],
        40
      );

      const nextObj: MusicLibrarySnapshot = {
        favTracks: mergedTracks,
        favAlbums: mergedAlbums,
        favArtists: mergedArtists,
        playlists: mergedPlaylists,
      };
      const nextStr = JSON.stringify(nextObj);
      const changed = nextStr !== prevStr;
      if (changed) {
        safeSetJson(MUSIC_STORAGE_KEYS.favTracks, mergedTracks, { silent: true });
        safeSetJson(MUSIC_STORAGE_KEYS.favAlbums, mergedAlbums, { silent: true });
        safeSetJson(MUSIC_STORAGE_KEYS.favArtists, mergedArtists, { silent: true });
        safeSetJson(MUSIC_STORAGE_KEYS.playlists, mergedPlaylists, { silent: true });
      }
      return {
        changed,
        itemCount:
          mergedTracks.length + mergedAlbums.length + mergedArtists.length + mergedPlaylists.length,
        mergedLocalJson: nextStr,
      };
    }

    case 'music_history': {
      const localArr = readLocalJson<unknown[]>(MUSIC_STORAGE_KEYS.history, []);
      const remoteArr = Array.isArray(remoteData) ? remoteData : [];
      const prevStr = JSON.stringify(localArr);
      const byKey = new Map<string, unknown>();
      for (const item of [...(Array.isArray(localArr) ? localArr : []), ...remoteArr]) {
        const key = getHistoryEntryKey(item);
        if (!key) continue;
        if (!byKey.has(key)) byKey.set(key, item);
      }
      const merged = Array.from(byKey.values())
        .sort((a, b) => getHistoryEntryTs(b) - getHistoryEntryTs(a))
        .slice(0, MAX_MUSIC_HISTORY_ITEMS);
      const nextStr = JSON.stringify(merged);
      const changed = nextStr !== prevStr;
      if (changed) safeSetJson(MUSIC_STORAGE_KEYS.history, merged, { silent: true });
      return { changed, itemCount: merged.length, mergedLocalJson: nextStr };
    }

    case 'entertainment_watchlist': {
      const localArr = readLocalJson<string[]>(ENTERTAINMENT_WATCHLIST_KEY, []);
      const remoteArr = Array.isArray(remoteData)
        ? remoteData.filter((x): x is string => typeof x === 'string' && x.length > 0 && x.length <= 160)
        : [];
      const prevStr = JSON.stringify(localArr);
      const merged = Array.from(
        new Set([...(Array.isArray(localArr) ? localArr : []), ...remoteArr])
      ).slice(0, MAX_WATCHLIST_ITEMS);
      const nextStr = JSON.stringify(merged);
      const changed = nextStr !== prevStr;
      if (changed) safeSetJson(ENTERTAINMENT_WATCHLIST_KEY, merged, { silent: true });
      return { changed, itemCount: merged.length, mergedLocalJson: nextStr };
    }

    case 'music_taste_events': {
      const localArr = readLocalJson<unknown[]>(MUSIC_STORAGE_KEYS.tasteEvents, []);
      const remoteArr = Array.isArray(remoteData) ? remoteData : [];
      const prevStr = JSON.stringify(localArr);
      const merged = mergeArrayById(
        Array.isArray(localArr) ? localArr : [],
        remoteArr,
        MAX_TASTE_EVENT_ITEMS
      ).sort((a, b) => {
        const ta = typeof (a as Record<string, unknown>).timestamp === 'number' ? ((a as Record<string, unknown>).timestamp as number) : 0;
        const tb = typeof (b as Record<string, unknown>).timestamp === 'number' ? ((b as Record<string, unknown>).timestamp as number) : 0;
        return tb - ta;
      });
      const nextStr = JSON.stringify(merged);
      const changed = nextStr !== prevStr;
      if (changed) safeSetJson(MUSIC_STORAGE_KEYS.tasteEvents, merged, { silent: true });
      return { changed, itemCount: merged.length, mergedLocalJson: nextStr };
    }

    case 'ai_conversations': {
      const localArr = readLocalJson<unknown[]>(AI_CONVERSATIONS_KEY, []);
      const remoteArr = Array.isArray(remoteData) ? remoteData : [];
      const prevStr = JSON.stringify(localArr);
      const merged = mergeArrayById(
        Array.isArray(localArr) ? localArr : [],
        remoteArr,
        MAX_AI_CONVERSATIONS
      ).sort((a, b) => {
        const ta = typeof (a as Record<string, unknown>).updatedAt === 'number' ? ((a as Record<string, unknown>).updatedAt as number) : 0;
        const tb = typeof (b as Record<string, unknown>).updatedAt === 'number' ? ((b as Record<string, unknown>).updatedAt as number) : 0;
        return tb - ta;
      });
      const nextStr = JSON.stringify(merged);
      const changed = nextStr !== prevStr;
      if (changed) safeSetJson(AI_CONVERSATIONS_KEY, merged, { silent: true });
      return { changed, itemCount: merged.length, mergedLocalJson: nextStr };
    }
  }
}

// =========================================================================
// Live Runtime Coordinator (Singleton wired from OSContext)
// =========================================================================
const domainStates: Record<SyncDomainId, DomainSyncState> = {
  music_library: { status: 'signed-out', lastSyncedAt: null, errorCode: null, errorMessage: null, itemCount: 0 },
  music_history: { status: 'signed-out', lastSyncedAt: null, errorCode: null, errorMessage: null, itemCount: 0 },
  entertainment_watchlist: { status: 'signed-out', lastSyncedAt: null, errorCode: null, errorMessage: null, itemCount: 0 },
  music_taste_events: { status: 'signed-out', lastSyncedAt: null, errorCode: null, errorMessage: null, itemCount: 0 },
  ai_conversations: { status: 'signed-out', lastSyncedAt: null, errorCode: null, errorMessage: null, itemCount: 0 },
};

const lastPushedFingerprint = new Map<SyncDomainId, string>();
const debounceTimers = new Map<SyncDomainId, number>();
const activeUnsubs = new Map<SyncDomainId, () => void>();
let activeUserRef: FirebaseUser | null = null;
const suppressingEchoDomain: Partial<Record<SyncDomainId, number>> = {};

export function getAllDomainSyncStates(): Record<SyncDomainId, DomainSyncState> {
  return {
    music_library: { ...domainStates.music_library },
    music_history: { ...domainStates.music_history },
    entertainment_watchlist: { ...domainStates.entertainment_watchlist },
    music_taste_events: { ...domainStates.music_taste_events },
    ai_conversations: { ...domainStates.ai_conversations },
  };
}

function notifyStatusListeners(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent<Record<SyncDomainId, DomainSyncState>>(CLOUD_SYNC_STATUS_EVENT, {
      detail: getAllDomainSyncStates(),
    })
  );
}

function updateDomainState(domainId: SyncDomainId, patch: Partial<DomainSyncState>): void {
  domainStates[domainId] = { ...domainStates[domainId], ...patch };
  notifyStatusListeners();
}

export async function pushSyncDomainNow(
  domainId: SyncDomainId,
  fbUser?: FirebaseUser | null
): Promise<{ ok: boolean; offline?: boolean; errorCode?: string; message?: string }> {
  const user = fbUser || auth.currentUser || activeUserRef;
  if (!user) {
    updateDomainState(domainId, { status: 'signed-out' });
    return { ok: false, errorCode: 'signed-out' };
  }
  const prefs = loadCloudSyncDomainPrefs();
  if (!prefs[domainId]) {
    updateDomainState(domainId, { status: 'disabled', errorCode: null, errorMessage: null });
    return { ok: false, errorCode: 'disabled' };
  }
  const snap = readLocalDomainSnapshot(domainId);
  if (!snap) {
    const msg = 'データが上限サイズ（240KB）を超えているためクラウド同期をスキップしました。';
    updateDomainState(domainId, {
      status: 'error',
      errorCode: 'payload-too-large',
      errorMessage: msg,
    });
    emitCloudSyncAlert(domainId, { code: 'payload-too-large', message: msg }, msg);
    return { ok: false, errorCode: 'payload-too-large', message: msg };
  }

  // Skip no-op writes to save Firestore write quota
  if (lastPushedFingerprint.get(domainId) === snap.payload) {
    updateDomainState(domainId, {
      status: 'synced',
      itemCount: snap.itemCount,
      errorCode: null,
      errorMessage: null,
    });
    return { ok: true };
  }

  const path = `users/${user.uid}/syncDomains/${domainId}`;
  updateDomainState(domainId, { status: 'syncing', errorCode: null, errorMessage: null });
  try {
    await ensureUserDocument(user);
    const docData: SyncDomainDoc = {
      domainId,
      version: SYNC_DOMAIN_SCHEMA_VERSION,
      updatedAt: Date.now(),
      payload: snap.payload,
      itemCount: snap.itemCount,
    };
    await setDoc(doc(db, 'users', user.uid, 'syncDomains', domainId), docData);
    lastPushedFingerprint.set(domainId, snap.payload);
    updateDomainState(domainId, {
      status: 'synced',
      lastSyncedAt: docData.updatedAt,
      itemCount: snap.itemCount,
      errorCode: null,
      errorMessage: null,
    });
    return { ok: true };
  } catch (err) {
    logFirestoreError(err, OperationType.WRITE, path);
    const info = emitCloudSyncAlert(domainId, err);
    updateDomainState(domainId, {
      status: info.offline ? 'offline' : 'error',
      errorCode: info.code,
      errorMessage: info.message,
    });
    return { ok: false, offline: info.offline, errorCode: info.code, message: info.message };
  }
}

export function scheduleDomainSyncPush(domainId: SyncDomainId): void {
  if (typeof window === 'undefined') return;
  const until = suppressingEchoDomain[domainId] || 0;
  if (Date.now() < until) return;
  const user = auth.currentUser || activeUserRef;
  if (!user) return;
  const prefs = loadCloudSyncDomainPrefs();
  if (!prefs[domainId]) return;

  const existingTimer = debounceTimers.get(domainId);
  if (existingTimer) window.clearTimeout(existingTimer);
  const timer = window.setTimeout(() => {
    debounceTimers.delete(domainId);
    void pushSyncDomainNow(domainId, user);
  }, SYNC_DOMAIN_DEBOUNCE_MS);
  debounceTimers.set(domainId, timer);
}

export async function syncAllEnabledDomainsNow(): Promise<void> {
  const user = auth.currentUser || activeUserRef;
  if (!user) return;
  const prefs = loadCloudSyncDomainPrefs();
  // Reset fingerprints briefly so manual sync verifies remote convergence
  for (const id of ALL_SYNC_DOMAIN_IDS) {
    if (!prefs[id]) continue;
    try {
      const remoteSnap = await getDoc(doc(db, 'users', user.uid, 'syncDomains', id));
      if (remoteSnap.exists()) {
        const d = remoteSnap.data() as Partial<SyncDomainDoc>;
        if (typeof d.payload === 'string') {
          const merged = applyMergedRemoteDomain(id, d.payload);
          if (merged.changed) {
            suppressingEchoDomain[id] = Date.now() + 2000;
            window.dispatchEvent(
              new CustomEvent<CloudDomainUpdatedDetail>(CLOUD_DOMAIN_UPDATED_EVENT, {
                detail: { domainId: id, itemCount: merged.itemCount, updatedAt: Date.now() },
              })
            );
          }
          if (merged.mergedLocalJson === d.payload) {
            lastPushedFingerprint.set(id, d.payload);
          }
        }
      }
    } catch (err) {
      logFirestoreError(err, OperationType.GET, `users/${user.uid}/syncDomains/${id}`);
      const info = emitCloudSyncAlert(id, err);
      updateDomainState(id, {
        status: info.offline ? 'offline' : 'error',
        errorCode: info.code,
        errorMessage: info.message,
      });
      continue;
    }
    await pushSyncDomainNow(id, user);
  }
}

function subscribeSingleDomain(fbUser: FirebaseUser, domainId: SyncDomainId): void {
  const prev = activeUnsubs.get(domainId);
  if (prev) prev();

  const path = `users/${fbUser.uid}/syncDomains/${domainId}`;
  updateDomainState(domainId, { status: 'syncing', errorCode: null, errorMessage: null });

  const unsub = onSnapshot(
    doc(db, 'users', fbUser.uid, 'syncDomains', domainId),
    (snap) => {
      if (snap.metadata.hasPendingWrites) return;
      if (!snap.exists()) {
        // Seed initial remote snapshot only if local has actual items
        const localSnap = readLocalDomainSnapshot(domainId);
        if (localSnap && localSnap.itemCount > 0) {
          void pushSyncDomainNow(domainId, fbUser);
        } else {
          updateDomainState(domainId, {
            status: 'synced',
            itemCount: 0,
            errorCode: null,
            errorMessage: null,
          });
        }
        return;
      }

      const data = snap.data() as Partial<SyncDomainDoc> | undefined;
      if (!data || typeof data.payload !== 'string') return;
      const merged = applyMergedRemoteDomain(domainId, data.payload);
      const updatedAt =
        typeof data.updatedAt === 'number' && Number.isFinite(data.updatedAt)
          ? data.updatedAt
          : Date.now();

      if (merged.changed) {
        suppressingEchoDomain[domainId] = Date.now() + 2000;
        if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent<CloudDomainUpdatedDetail>(CLOUD_DOMAIN_UPDATED_EVENT, {
              detail: { domainId, itemCount: merged.itemCount, updatedAt },
            })
          );
        }
      }

      lastPushedFingerprint.set(domainId, data.payload);
      updateDomainState(domainId, {
        status: 'synced',
        lastSyncedAt: updatedAt,
        itemCount: merged.itemCount,
        errorCode: null,
        errorMessage: null,
      });

      // If local had additional items not present remotely, push the merged union once
      const postLocal = readLocalDomainSnapshot(domainId);
      if (postLocal && postLocal.payload !== data.payload && postLocal.itemCount > 0) {
        scheduleDomainSyncPush(domainId);
      }
    },
    (err) => {
      logFirestoreError(err, OperationType.GET, path);
      const info = emitCloudSyncAlert(domainId, err);
      updateDomainState(domainId, {
        status: info.offline ? 'offline' : 'error',
        errorCode: info.code,
        errorMessage: info.message,
      });
    }
  );

  activeUnsubs.set(domainId, unsub);
}

function syncSubscriptionsWithPrefs(fbUser: FirebaseUser, prefs: CloudSyncDomainPrefs): void {
  for (const id of ALL_SYNC_DOMAIN_IDS) {
    if (prefs[id]) {
      if (!activeUnsubs.has(id)) {
        subscribeSingleDomain(fbUser, id);
      }
    } else {
      const unsub = activeUnsubs.get(id);
      if (unsub) {
        unsub();
        activeUnsubs.delete(id);
      }
      const timer = debounceTimers.get(id);
      if (timer) {
        window.clearTimeout(timer);
        debounceTimers.delete(id);
      }
      updateDomainState(id, {
        status: 'disabled',
        errorCode: null,
        errorMessage: null,
      });
    }
  }
}

export function startCloudSyncDomains(fbUser: FirebaseUser | null): void {
  activeUserRef = fbUser;
  if (!fbUser) {
    stopCloudSyncDomains();
    return;
  }
  const prefs = loadCloudSyncDomainPrefs();
  syncSubscriptionsWithPrefs(fbUser, prefs);
}

export function stopCloudSyncDomains(): void {
  activeUserRef = null;
  for (const unsub of activeUnsubs.values()) {
    try {
      unsub();
    } catch {
      // ignore unsubscribe error
    }
  }
  activeUnsubs.clear();
  for (const timer of debounceTimers.values()) {
    window.clearTimeout(timer);
  }
  debounceTimers.clear();
  lastPushedFingerprint.clear();
  for (const id of ALL_SYNC_DOMAIN_IDS) {
    domainStates[id] = {
      status: 'signed-out',
      lastSyncedAt: domainStates[id].lastSyncedAt,
      errorCode: null,
      errorMessage: null,
      itemCount: 0,
    };
  }
  notifyStatusListeners();
}
