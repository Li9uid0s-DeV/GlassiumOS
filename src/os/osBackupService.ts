/**
 * GlassiumOS 6 — Full OS Backup Export / Import Service (Step 8-2)
 *
 * Exports and restores OS settings, dock pins, music favorites/playlists/history,
 * AI conversation history, entertainment watchlist, and game favorites/history
 * using a strict key allowlist. Sensitive secrets (PIN hashes, passwords, BYOK
 * keys, cookies, proxy settings, encrypted vaults) are excluded by default.
 */

import { formatStorageBytes, safeSetItem } from './storageGuard';

export const OS_BACKUP_FORMAT = 'glassium-os-backup' as const;
export const OS_BACKUP_VERSION = 1 as const;

export const BACKUP_SECTION_KEYS = {
  settings: [
    'glassium-os-v5.0-u1-settings',
    'glassium-os-v5.0-u4-installed-apps',
    'glassium-os-v5.0-u1-installed-themes',
    'glassium-os-v5.0-u1-current-theme',
    'glassium-os-v5.0-u1-calendar-tasks',
    'glassium-os-v5.0-u2-icon-positions',
    'glassium-os-v5.0-u1-desk-notes',
    'glassium-os-v5.0-u1-desktops',
    'glassium_mobile_ui_preview_v1',
    'glassium_mobile_os_mode_v1',
    'glassium_setup_completed',
    'glassium_mobile_setup_completed',
    'glassium_wake_lock_policy_v1',
    'glasis_dynamic_world_wallpaper_v2',
    'glassium_weather_saved_locations_v4',
    'glassium_files_folder_views_v1',
    'glassium_files_prefs_v1',
    'glassium_shared_stickies_v2',
    'glassium_os6_notes_v2',
  ],
  dockPins: ['glassium_os6_dock_pinned_apps_v2'],
  music: [
    'glassium_music_v6_fav_tracks',
    'glassium_music_v6_fav_albums',
    'glassium_music_v6_fav_artists',
    'glassium_music_v6_playlists',
    'glassium_music_v6_history',
    'glassium_music_v6_monthly_plays',
    'glassium_music_v6_autohide_sidebar',
    'glassium_music_v6_sidebar_compact',
    'glassium_music_v6_sidebar_library_expanded',
    'glassium_music_v6_cover_overrides',
    'glassium_music_preferences_v1',
    'glassium_music_settings_v2',
    'glassium_music_taste_events_v1',
    'glassium_music_player_style_v1',
    'glassium_music_visualizer_v1',
    'glassium_os6_physilyrics_cfg_v2',
  ],
  aiHistory: ['glasis_ai_conversations_v3', 'glasis_ai_active_conv_v3'],
  entertainment: [
    'glassium_entertainment_watchlist',
    'glassium_entertainment_saved_state_v4',
  ],
  games: [
    'glassium_game_favorites_v1',
    'glassium_game_history_v1',
    'glassium_game_ratings_v1',
    'glassium_custom_games_v1',
    'glassium_game_audio_state_v1',
  ],
} as const;

export const SECRET_BACKUP_KEYS = [
  'glassium_security_pin_hash',
  'glassium_security_pin',
  'glassium_os6_ai_provider_cfg_v2',
  'glassium_os6_ai_provider_cfg_v1',
  'gemini_api_key',
  'glassium_ai_key',
  'glassium_koyeb_backend_url',
  'glassium_backend_custom_enabled',
  'glassium_backend_url_schema_v',
  'glassblox_enc_vault_v1',
  'glassblox_vault_mode_v1',
  'glassium_os6_stealth_cloak_v1',
] as const;

export type BackupSectionId = keyof typeof BACKUP_SECTION_KEYS | 'secrets';

export interface OsBackupPayload {
  format: typeof OS_BACKUP_FORMAT;
  version: typeof OS_BACKUP_VERSION;
  exportedAt: string;
  origin: string;
  includesSecrets: boolean;
  sections: Partial<Record<BackupSectionId, Record<string, string>>>;
}

export interface OsBackupSummary {
  exportedAt: string;
  includesSecrets: boolean;
  sectionCounts: Record<BackupSectionId, number>;
  totalKeys: number;
  approxBytes: number;
}

export type OsBackupValidationResult =
  | { valid: true; backup: OsBackupPayload; summary: OsBackupSummary }
  | { valid: false; errorJa: string; errorEn: string };

export interface OsBackupRestoreResult {
  restoredCount: number;
  failedKeys: string[];
  skippedKeys: string[];
}

const SECRET_FIELD_PATTERN =
  /^(pin|pinHash|password|passwd|apiKey|apikey|byok|token|accessToken|refreshToken|cookie|cookies|secret|proxy|proxyUrl|customProxyUrl|proxyEndpoint|authHeader|authorization|sessionCookie)$/i;

function scrubSecretFieldsDeep(value: unknown, depth = 0): unknown {
  if (depth > 8 || value === null || value === undefined) return value;
  if (Array.isArray(value)) {
    return value.map((item) => scrubSecretFieldsDeep(item, depth + 1));
  }
  if (typeof value !== 'object') return value;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (SECRET_FIELD_PATTERN.test(k)) continue;
    out[k] = scrubSecretFieldsDeep(v, depth + 1);
  }
  return out;
}

function sanitizeJsonStringForExport(key: string, raw: string, includeSecrets: boolean): string {
  if (includeSecrets) return raw;
  if (
    key !== 'glassium-os-v5.0-u1-settings' &&
    key !== 'glassium_music_settings_v2' &&
    key !== 'glassium_os6_notes_v2'
  ) {
    return raw;
  }
  try {
    const parsed = JSON.parse(raw);
    return JSON.stringify(scrubSecretFieldsDeep(parsed));
  } catch {
    return raw;
  }
}

export function buildOsBackup(options?: { includeSecrets?: boolean }): {
  backup: OsBackupPayload;
  summary: OsBackupSummary;
} {
  const includeSecrets = Boolean(options?.includeSecrets);
  const sections: Partial<Record<BackupSectionId, Record<string, string>>> = {};
  const sectionCounts: Record<BackupSectionId, number> = {
    settings: 0,
    dockPins: 0,
    music: 0,
    aiHistory: 0,
    entertainment: 0,
    games: 0,
    secrets: 0,
  };

  if (typeof window !== 'undefined' && window.localStorage) {
    (Object.keys(BACKUP_SECTION_KEYS) as Array<keyof typeof BACKUP_SECTION_KEYS>).forEach(
      (sectionId) => {
        const bucket: Record<string, string> = {};
        for (const key of BACKUP_SECTION_KEYS[sectionId]) {
          const val = window.localStorage.getItem(key);
          if (val !== null) {
            bucket[key] = sanitizeJsonStringForExport(key, val, includeSecrets);
          }
        }
        const count = Object.keys(bucket).length;
        if (count > 0) {
          sections[sectionId] = bucket;
          sectionCounts[sectionId] = count;
        }
      }
    );

    if (includeSecrets) {
      const secretBucket: Record<string, string> = {};
      for (const key of SECRET_BACKUP_KEYS) {
        const val = window.localStorage.getItem(key);
        if (val !== null) {
          secretBucket[key] = val;
        }
      }
      const sCount = Object.keys(secretBucket).length;
      if (sCount > 0) {
        sections.secrets = secretBucket;
        sectionCounts.secrets = sCount;
      }
    }
  }

  const backup: OsBackupPayload = {
    format: OS_BACKUP_FORMAT,
    version: OS_BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    origin: typeof window !== 'undefined' ? window.location.origin : '',
    includesSecrets: includeSecrets && sectionCounts.secrets > 0,
    sections,
  };

  const serialized = JSON.stringify(backup);
  const totalKeys = Object.values(sectionCounts).reduce((a, b) => a + b, 0);

  return {
    backup,
    summary: {
      exportedAt: backup.exportedAt,
      includesSecrets: backup.includesSecrets,
      sectionCounts,
      totalKeys,
      approxBytes: new TextEncoder().encode(serialized).length,
    },
  };
}

export function downloadOsBackupFile(backup: OsBackupPayload): {
  filename: string;
  sizeLabel: string;
} {
  const json = JSON.stringify(backup, null, 2);
  const bytes = new TextEncoder().encode(json).length;
  const datePart = new Date().toISOString().slice(0, 10);
  const suffix = backup.includesSecrets ? '-with-secrets' : '';
  const filename = `glassium-os-backup-${datePart}${suffix}.json`;

  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = 'noopener';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1500);

  return { filename, sizeLabel: formatStorageBytes(bytes) };
}

function buildAllowlistForSection(sectionId: BackupSectionId): Set<string> {
  if (sectionId === 'secrets') return new Set<string>(SECRET_BACKUP_KEYS);
  return new Set<string>(BACKUP_SECTION_KEYS[sectionId]);
}

const NON_JSON_RAW_KEYS = new Set<string>([
  'glassium_mobile_ui_preview_v1',
  'glassium_mobile_os_mode_v1',
  'glassium_setup_completed',
  'glassium_mobile_setup_completed',
  'glassium_security_pin_hash',
  'glassium_security_pin',
  'gemini_api_key',
  'glassium_ai_key',
  'glassium_koyeb_backend_url',
  'glassium_backend_custom_enabled',
  'glassium_backend_url_schema_v',
  'glassblox_vault_mode_v1',
  'glasis_ai_active_conv_v3',
  'glassium-os-v5.0-u1-current-theme',
]);

export function validateOsBackupPayload(rawText: string): OsBackupValidationResult {
  if (!rawText || !rawText.trim()) {
    return {
      valid: false,
      errorJa: 'ファイルが空です。',
      errorEn: 'The selected file is empty.',
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return {
      valid: false,
      errorJa: 'JSON形式が不正です。GlassiumOSのバックアップファイルを選択してください。',
      errorEn: 'Invalid JSON format. Please choose a GlassiumOS backup file.',
    };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return {
      valid: false,
      errorJa: 'バックアップデータの構造が不正です。',
      errorEn: 'Backup root structure must be a JSON object.',
    };
  }

  const obj = parsed as Record<string, unknown>;
  if (obj.format !== OS_BACKUP_FORMAT) {
    return {
      valid: false,
      errorJa: 'このファイルはGlassiumOS全体バックアップ（glassium-os-backup）ではありません。',
      errorEn: 'This file is not a GlassiumOS full backup (glassium-os-backup).',
    };
  }

  if (obj.version !== OS_BACKUP_VERSION) {
    return {
      valid: false,
      errorJa: `非対応のバックアップバージョンです（v${String(obj.version ?? '?')}）。`,
      errorEn: `Unsupported backup version (v${String(obj.version ?? '?')}).`,
    };
  }

  if (!obj.sections || typeof obj.sections !== 'object' || Array.isArray(obj.sections)) {
    return {
      valid: false,
      errorJa: 'sections フィールドが見つかりません。',
      errorEn: 'Missing valid "sections" field.',
    };
  }

  const rawSections = obj.sections as Record<string, unknown>;
  const cleanedSections: Partial<Record<BackupSectionId, Record<string, string>>> = {};
  const sectionCounts: Record<BackupSectionId, number> = {
    settings: 0,
    dockPins: 0,
    music: 0,
    aiHistory: 0,
    entertainment: 0,
    games: 0,
    secrets: 0,
  };

  const validSectionIds: BackupSectionId[] = [
    'settings',
    'dockPins',
    'music',
    'aiHistory',
    'entertainment',
    'games',
    'secrets',
  ];

  for (const sectionId of validSectionIds) {
    const rawBucket = rawSections[sectionId];
    if (rawBucket === undefined) continue;
    if (!rawBucket || typeof rawBucket !== 'object' || Array.isArray(rawBucket)) {
      return {
        valid: false,
        errorJa: `セクション「${sectionId}」の形式が不正です。`,
        errorEn: `Section "${sectionId}" has an invalid format.`,
      };
    }

    const allow = buildAllowlistForSection(sectionId);
    const cleanedBucket: Record<string, string> = {};
    for (const [k, v] of Object.entries(rawBucket as Record<string, unknown>)) {
      if (!allow.has(k)) continue;
      if (typeof v !== 'string') {
        return {
          valid: false,
          errorJa: `項目「${k}」の値が文字列ではありません。`,
          errorEn: `Entry "${k}" must be stored as a string.`,
        };
      }
      if (!NON_JSON_RAW_KEYS.has(k)) {
        try {
          JSON.parse(v);
        } catch {
          return {
            valid: false,
            errorJa: `項目「${k}」のJSONデータが破損しています。`,
            errorEn: `Entry "${k}" contains corrupted JSON.`,
          };
        }
      }
      cleanedBucket[k] = v;
    }

    const count = Object.keys(cleanedBucket).length;
    if (count > 0) {
      cleanedSections[sectionId] = cleanedBucket;
      sectionCounts[sectionId] = count;
    }
  }

  const totalKeys = Object.values(sectionCounts).reduce((a, b) => a + b, 0);
  if (totalKeys === 0) {
    return {
      valid: false,
      errorJa: '復元可能なバックアップ項目が見つかりませんでした。',
      errorEn: 'No restorable backup entries were found in this file.',
    };
  }

  const exportedAt =
    typeof obj.exportedAt === 'string' && obj.exportedAt
      ? obj.exportedAt
      : new Date().toISOString();

  const backup: OsBackupPayload = {
    format: OS_BACKUP_FORMAT,
    version: OS_BACKUP_VERSION,
    exportedAt,
    origin: typeof obj.origin === 'string' ? obj.origin : '',
    includesSecrets: Boolean(obj.includesSecrets && sectionCounts.secrets > 0),
    sections: cleanedSections,
  };

  return {
    valid: true,
    backup,
    summary: {
      exportedAt,
      includesSecrets: backup.includesSecrets,
      sectionCounts,
      totalKeys,
      approxBytes: new TextEncoder().encode(JSON.stringify(backup)).length,
    },
  };
}

export function applyOsBackup(
  backup: OsBackupPayload,
  options?: { restoreSecrets?: boolean }
): OsBackupRestoreResult {
  const restoreSecrets = Boolean(options?.restoreSecrets);
  let restoredCount = 0;
  const failedKeys: string[] = [];
  const skippedKeys: string[] = [];

  const sections = backup.sections;
  (Object.keys(sections) as BackupSectionId[]).forEach((sectionId) => {
    const bucket = sections[sectionId];
    if (!bucket) return;
    if (sectionId === 'secrets' && !restoreSecrets) {
      skippedKeys.push(...Object.keys(bucket));
      return;
    }
    for (const [key, value] of Object.entries(bucket)) {
      const sanitizedValue =
        sectionId === 'secrets'
          ? value
          : sanitizeJsonStringForExport(key, value, restoreSecrets);
      const res = safeSetItem(key, sanitizedValue);
      if (res.ok) {
        restoredCount++;
      } else {
        failedKeys.push(key);
      }
    }
  });

  return { restoredCount, failedKeys, skippedKeys };
}
