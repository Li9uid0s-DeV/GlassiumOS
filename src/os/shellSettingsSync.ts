// -------------------------------------------------------------------------
// GlassiumOS Shell Settings Account Sync (Step 11-5)
// Strict non-secret allowlist sync to Firestore `users/{uid}.settings`
// with last-write-wins (updatedAt) conflict resolution, 1500ms debounce
// support, structural no-op guards, and graceful local-only fallback.
//
// EXPLICITLY EXCLUDED (NEVER read or written to Firestore):
// - liteMode (device-local performance setting)
// - PIN, passwords, password hashes
// - BYOK AI API keys, GitHub PAT, OAuth tokens, Roblox/auth cookies
// - customTidalProxies / custom proxy URLs & secrets
// - local file blobs & custom base64 wallpapers
// -------------------------------------------------------------------------

import type {
  AccentColor,
  AppId,
  OSLanguage,
  ShellMode,
  TaskbarAlign,
  UIStyle,
} from './types';
import {
  type DockEdge,
  type DockHideMode,
  type ModeLayoutOverride,
  type ShellLayoutPersisted,
  VALID_SHELL_MODES,
  isValidDockEdge,
  isValidDockHideMode,
  sanitizeShellMode,
} from './shellLayout';
import {
  type FirebaseUser,
  OperationType,
  db,
  doc,
  ensureUserDocument,
  logFirestoreError,
  onSnapshot,
  updateDoc,
} from './firebaseService';

export const SHELL_SYNC_SCHEMA_VERSION = 1 as const;
export const SHELL_SYNC_DEBOUNCE_MS = 1500;
const SHELL_SYNC_META_KEY = 'glassium_shell_sync_meta_v1';
const DOCK_PINNED_APPS_STORAGE_KEY = 'glassium_os6_dock_pinned_apps_v2';
export const DOCK_PINNED_APPS_EVENT_NAME = 'glassium-dock-pinned-apps-changed';
export const MUSIC_SETTINGS_CHANGED_EVENT = 'glassium-music-settings-changed';

/** Strict allowlist of non-secret keys synced to `users/{uid}.settings`. */
export const SYNCED_SHELL_SETTING_KEYS = [
  'shellMode',
  'uiStyle',
  'theme',
  'accentColor',
  'language',
  'taskbarAlign',
  'shellLayout',
  'dockPinnedApps',
  'musicTaste',
] as const;

/** Sensitive or device-local keys explicitly excluded from cloud sync. */
export const EXCLUDED_LOCAL_ONLY_KEYS = [
  'liteMode',
  'pin',
  'password',
  'apiKeys',
  'githubPat',
  'oauthTokens',
  'robloxCookie',
  'customTidalProxies',
  'customWallpapers',
] as const;

export type ShellSyncStatus =
  | 'signed-out'
  | 'disabled'
  | 'syncing'
  | 'synced'
  | 'offline'
  | 'error';

export interface SyncedShellLayout {
  dockEdge: DockEdge;
  hideMode: DockHideMode;
  floating: boolean;
  byMode?: Partial<Record<ShellMode, ModeLayoutOverride>>;
}

export interface SyncedMusicTasteSettings {
  tasteRerankEnabled: boolean;
  tasteCloudSyncOptIn: true;
}

export interface SyncedShellSettings {
  version: typeof SHELL_SYNC_SCHEMA_VERSION;
  updatedAt: number;
  shellMode: ShellMode;
  uiStyle: UIStyle;
  theme: 'dark' | 'light';
  accentColor: AccentColor;
  language: OSLanguage;
  taskbarAlign: TaskbarAlign;
  shellLayout: SyncedShellLayout;
  dockPinnedApps: AppId[];
  musicTaste?: SyncedMusicTasteSettings;
}

export interface ShellSyncLocalMeta {
  enabled: boolean;
  localUpdatedAt: number;
  lastSyncedAt: number | null;
}

const VALID_UI_STYLES: ReadonlySet<UIStyle> = new Set<UIStyle>([
  'glasispect2-glass',
  'glasispect2-material',
  'glassium',
  'glasispect-genui',
  'macos',
  'one-ui',
  'miui',
  'material3',
  'the-ai',
  'nyan-cat',
  'meme',
]);

const VALID_ACCENT_PRESETS: ReadonlySet<string> = new Set<string>([
  'dynamic',
  'cyan',
  'blue',
  'violet',
  'emerald',
  'rose',
  'amber',
]);

const VALID_APP_IDS: ReadonlySet<AppId> = new Set<AppId>([
  'explorer',
  'browser',
  'terminal',
  'settings',
  'notepad',
  'game',
  'appstore',
  'sysmon',
  'calendar',
  'synth',
  'calculator',
  'taskmanager',
  'weather',
  'clock',
  'ai',
  'studio',
  'retrocade',
  'paint',
  'pomodoro',
  'unitconverter',
  'colorpicker',
  'passgen',
  'qrcode',
  'jsonformat',
  'regex',
  'markdown',
  'kanban',
  'habit',
  'expense',
  'bmi',
  'worldclock',
  'morse',
  'base64',
  'diff',
  'wordcount',
  'flashcards',
  'whiteboard',
  'drumpad',
  'tuner',
  'minesweeper',
  'tictactoe',
  'memory',
  'typing',
  'sudoku',
  'periodic',
  'dictionary',
  'chat',
  'entertainment',
  'glassblox',
  'sysinfo',
  'sonicstudio',
  'glassexcel',
  'glassppt',
  'glassnote',
  'tsxrunner',
  'garageband',
]);

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

function sanitizeAccentColor(raw: unknown): AccentColor {
  if (typeof raw !== 'string') return 'dynamic';
  const trimmed = raw.trim();
  if (VALID_ACCENT_PRESETS.has(trimmed)) return trimmed as AccentColor;
  if (HEX_COLOR_RE.test(trimmed)) return trimmed as AccentColor;
  return 'dynamic';
}

function sanitizeUiStyle(raw: unknown): UIStyle {
  if (typeof raw === 'string' && VALID_UI_STYLES.has(raw as UIStyle)) {
    return raw as UIStyle;
  }
  return 'glasispect2-glass';
}

function sanitizeSyncedShellLayout(raw: unknown): SyncedShellLayout {
  const rec = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const byModeRaw = rec.byMode;
  const cleanByMode: Partial<Record<ShellMode, ModeLayoutOverride>> = {};

  if (byModeRaw && typeof byModeRaw === 'object') {
    for (const [key, val] of Object.entries(byModeRaw as Record<string, unknown>)) {
      if (!VALID_SHELL_MODES.has(key as ShellMode) || !val || typeof val !== 'object') continue;
      const entry = val as Record<string, unknown>;
      const cleanEntry: ModeLayoutOverride = {};
      if (isValidDockEdge(entry.dockEdge)) cleanEntry.dockEdge = entry.dockEdge;
      if (isValidDockHideMode(entry.hideMode)) cleanEntry.hideMode = entry.hideMode;
      if (typeof entry.floating === 'boolean') cleanEntry.floating = entry.floating;
      if (Object.keys(cleanEntry).length > 0) {
        cleanByMode[key as ShellMode] = cleanEntry;
      }
    }
  }

  const result: SyncedShellLayout = {
    dockEdge: isValidDockEdge(rec.dockEdge) ? rec.dockEdge : 'bottom',
    hideMode: isValidDockHideMode(rec.hideMode) ? rec.hideMode : 'always',
    floating: typeof rec.floating === 'boolean' ? rec.floating : true,
  };
  if (Object.keys(cleanByMode).length > 0) {
    result.byMode = cleanByMode;
  }
  return result;
}

function sanitizeDockPinnedApps(raw: unknown): AppId[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<AppId>();
  const out: AppId[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    if (!VALID_APP_IDS.has(item as AppId)) continue;
    const id = item as AppId;
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(id);
    if (out.length >= 24) break;
  }
  return out;
}

/**
 * Validates and strips an arbitrary object down strictly to the non-secret
 * `SyncedShellSettings` allowlist. Returns `null` if input is not a usable
 * settings payload.
 */
export function sanitizeSyncedShellSettings(raw: unknown): SyncedShellSettings | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const rec = raw as Record<string, unknown>;

  // Require at least one recognizable allowlisted field so empty/legacy stubs don't overwrite local state
  const hasKnownKey =
    'shellMode' in rec ||
    'uiStyle' in rec ||
    'theme' in rec ||
    'accentColor' in rec ||
    'language' in rec ||
    'taskbarAlign' in rec ||
    'shellLayout' in rec ||
    'dockPinnedApps' in rec;
  if (!hasKnownKey) return null;

  const updatedAt =
    typeof rec.updatedAt === 'number' && Number.isFinite(rec.updatedAt) && rec.updatedAt > 0
      ? Math.round(rec.updatedAt)
      : 0;

  const sanitized: SyncedShellSettings = {
    version: SHELL_SYNC_SCHEMA_VERSION,
    updatedAt,
    shellMode: sanitizeShellMode(rec.shellMode, 'windows'),
    uiStyle: sanitizeUiStyle(rec.uiStyle),
    theme: rec.theme === 'light' ? 'light' : 'dark',
    accentColor: sanitizeAccentColor(rec.accentColor),
    language: rec.language === 'en' ? 'en' : 'ja',
    taskbarAlign: rec.taskbarAlign === 'left' ? 'left' : 'center',
    shellLayout: sanitizeSyncedShellLayout(rec.shellLayout),
    dockPinnedApps: sanitizeDockPinnedApps(rec.dockPinnedApps),
  };

  // Optional music taste preferences — included ONLY when explicitly opted in
  if (rec.musicTaste && typeof rec.musicTaste === 'object' && !Array.isArray(rec.musicTaste)) {
    const mt = rec.musicTaste as Record<string, unknown>;
    if (mt.tasteCloudSyncOptIn === true) {
      sanitized.musicTaste = {
        tasteRerankEnabled: typeof mt.tasteRerankEnabled === 'boolean' ? mt.tasteRerankEnabled : true,
        tasteCloudSyncOptIn: true,
      };
    }
  }

  return sanitized;
}

/**
 * Builds a clean, allowlisted `SyncedShellSettings` payload from live OS state.
 * Never reads or includes `liteMode`, PIN/passwords, API keys, tokens, or custom proxies.
 */
export function buildSyncedShellSettingsPayload(input: {
  updatedAt: number;
  shellMode: ShellMode;
  uiStyle: UIStyle;
  theme: 'dark' | 'light';
  accentColor: AccentColor;
  language: OSLanguage;
  taskbarAlign: TaskbarAlign;
  shellLayoutPersisted: ShellLayoutPersisted;
  dockPinnedApps: AppId[];
  musicTasteOptIn?: { tasteCloudSyncOptIn: boolean; tasteRerankEnabled: boolean };
}): SyncedShellSettings {
  const layoutPayload: SyncedShellLayout = sanitizeSyncedShellLayout({
    dockEdge: input.shellLayoutPersisted.dockEdge,
    hideMode: input.shellLayoutPersisted.hideMode,
    floating: input.shellLayoutPersisted.floating,
    byMode: input.shellLayoutPersisted.byMode,
  });

  const payload: SyncedShellSettings = {
    version: SHELL_SYNC_SCHEMA_VERSION,
    updatedAt: Math.round(input.updatedAt),
    shellMode: sanitizeShellMode(input.shellMode, 'windows'),
    uiStyle: sanitizeUiStyle(input.uiStyle),
    theme: input.theme === 'light' ? 'light' : 'dark',
    accentColor: sanitizeAccentColor(input.accentColor),
    language: input.language === 'en' ? 'en' : 'ja',
    taskbarAlign: input.taskbarAlign === 'left' ? 'left' : 'center',
    shellLayout: layoutPayload,
    dockPinnedApps: sanitizeDockPinnedApps(input.dockPinnedApps),
  };

  if (input.musicTasteOptIn?.tasteCloudSyncOptIn === true) {
    payload.musicTaste = {
      tasteRerankEnabled: Boolean(input.musicTasteOptIn.tasteRerankEnabled),
      tasteCloudSyncOptIn: true,
    };
  }

  return payload;
}

/**
 * Deterministic fingerprint excluding `updatedAt` so identical settings never trigger
 * redundant Firestore writes or remote-echo loops.
 */
export function getShellSettingsFingerprint(settings: SyncedShellSettings): string {
  const byModeKeys = settings.shellLayout.byMode
    ? Object.keys(settings.shellLayout.byMode).sort()
    : [];
  const normalizedByMode: Record<string, ModeLayoutOverride> = {};
  for (const k of byModeKeys) {
    const entry = settings.shellLayout.byMode?.[k as ShellMode];
    if (!entry) continue;
    normalizedByMode[k] = {
      ...(entry.dockEdge !== undefined ? { dockEdge: entry.dockEdge } : {}),
      ...(entry.hideMode !== undefined ? { hideMode: entry.hideMode } : {}),
      ...(entry.floating !== undefined ? { floating: entry.floating } : {}),
    };
  }

  return JSON.stringify({
    v: settings.version,
    shellMode: settings.shellMode,
    uiStyle: settings.uiStyle,
    theme: settings.theme,
    accentColor: settings.accentColor,
    language: settings.language,
    taskbarAlign: settings.taskbarAlign,
    shellLayout: {
      dockEdge: settings.shellLayout.dockEdge,
      hideMode: settings.shellLayout.hideMode,
      floating: settings.shellLayout.floating,
      byMode: normalizedByMode,
    },
    dockPinnedApps: settings.dockPinnedApps,
    musicTaste: settings.musicTaste ?? null,
  });
}

export function loadShellSyncMeta(): ShellSyncLocalMeta {
  if (typeof window === 'undefined') {
    return { enabled: true, localUpdatedAt: 0, lastSyncedAt: null };
  }
  try {
    const raw = window.localStorage.getItem(SHELL_SYNC_META_KEY);
    if (!raw) return { enabled: true, localUpdatedAt: 0, lastSyncedAt: null };
    const parsed = JSON.parse(raw) as Partial<ShellSyncLocalMeta>;
    return {
      enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : true,
      localUpdatedAt:
        typeof parsed.localUpdatedAt === 'number' && Number.isFinite(parsed.localUpdatedAt)
          ? parsed.localUpdatedAt
          : 0,
      lastSyncedAt:
        typeof parsed.lastSyncedAt === 'number' && Number.isFinite(parsed.lastSyncedAt)
          ? parsed.lastSyncedAt
          : null,
    };
  } catch {
    return { enabled: true, localUpdatedAt: 0, lastSyncedAt: null };
  }
}

export function saveShellSyncMeta(patch: Partial<ShellSyncLocalMeta>): ShellSyncLocalMeta {
  const next: ShellSyncLocalMeta = {
    ...loadShellSyncMeta(),
    ...patch,
  };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(SHELL_SYNC_META_KEY, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
  }
  return next;
}

export function readDockPinnedAppsLocal(): AppId[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(DOCK_PINNED_APPS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return sanitizeDockPinnedApps(parsed);
  } catch {
    return [];
  }
}

export function writeDockPinnedAppsLocal(apps: AppId[]): void {
  if (typeof window === 'undefined') return;
  const clean = sanitizeDockPinnedApps(apps);
  if (clean.length === 0) return;
  try {
    window.localStorage.setItem(DOCK_PINNED_APPS_STORAGE_KEY, JSON.stringify(clean));
  } catch {
    // ignore storage errors
  }
  window.dispatchEvent(new CustomEvent(DOCK_PINNED_APPS_EVENT_NAME, { detail: clean }));
}

export interface PushShellSettingsResult {
  ok: boolean;
  offline?: boolean;
  errorCode?: string;
}

/**
 * Persists the strictly allowlisted shell settings payload to `users/{uid}.settings`.
 * Guarantees `users/{uid}` exists with a valid `profile` first (matching `firestore.rules`),
 * catches all network/permission errors gracefully, and never throws to callers.
 */
export async function pushShellSettingsToCloud(
  fbUser: FirebaseUser,
  payload: SyncedShellSettings,
  fallbackProfile?: { name?: string; avatar?: string; email?: string }
): Promise<PushShellSettingsResult> {
  const sanitized = sanitizeSyncedShellSettings(payload);
  if (!sanitized) return { ok: false, errorCode: 'invalid-payload' };

  const path = `users/${fbUser.uid}`;
  try {
    await ensureUserDocument(fbUser, fallbackProfile);
    await updateDoc(doc(db, 'users', fbUser.uid), {
      settings: sanitized,
      updatedAt: sanitized.updatedAt,
    });
    saveShellSyncMeta({
      localUpdatedAt: sanitized.updatedAt,
      lastSyncedAt: Date.now(),
    });
    return { ok: true };
  } catch (err: unknown) {
    const raw = err as { code?: string; message?: string } | null | undefined;
    const code = typeof raw?.code === 'string' ? raw.code : 'firestore/unknown';
    const msg = typeof raw?.message === 'string' ? raw.message.toLowerCase() : '';
    const offline =
      code === 'unavailable' ||
      msg.includes('offline') ||
      (typeof navigator !== 'undefined' && navigator.onLine === false);
    logFirestoreError(err, OperationType.UPDATE, path);
    return { ok: false, offline, errorCode: code };
  }
}

/**
 * Subscribes to live `users/{uid}` updates for cross-session shell settings sync.
 * Ignores pending local writes (`hasPendingWrites`) to prevent echo loops, and falls
 * back gracefully on permission/offline errors without disrupting local OS state.
 */
export function subscribeShellSettingsSync(
  uid: string,
  onRemote: (remote: SyncedShellSettings | null, docExists: boolean) => void,
  onError: (info: { offline: boolean; code: string }) => void
): () => void {
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);

  return onSnapshot(
    ref,
    (snap) => {
      if (snap.metadata.hasPendingWrites) return;
      if (!snap.exists()) {
        onRemote(null, false);
        return;
      }
      const data = snap.data() as { settings?: unknown; updatedAt?: unknown } | undefined;
      const rawSettings = data?.settings;
      const sanitized = sanitizeSyncedShellSettings(rawSettings);
      // Fallback: if legacy doc stored updatedAt on root doc but not inside settings
      if (sanitized && sanitized.updatedAt === 0 && typeof data?.updatedAt === 'number') {
        sanitized.updatedAt = Math.round(data.updatedAt);
      }
      onRemote(sanitized, true);
    },
    (err) => {
      const code = typeof (err as { code?: string })?.code === 'string' ? (err as { code?: string }).code! : 'unknown';
      const msg = err?.message?.toLowerCase() || '';
      const offline =
        code === 'unavailable' ||
        msg.includes('offline') ||
        (typeof navigator !== 'undefined' && navigator.onLine === false);
      logFirestoreError(err, OperationType.GET, path);
      onError({ offline, code });
    }
  );
}
