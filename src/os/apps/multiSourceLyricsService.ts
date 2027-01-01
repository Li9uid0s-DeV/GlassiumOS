// -------------------------------------------------------------------------
// GlassiumOS Multi-Source Syllable Lyrics Orchestrator & Sync Engine Settings
// Step 4-4: Clean-room multi-provider fetching (lrc.red TTML, Apple LyricsPlus
// V2 JSON, LRCLIB fallback) with granularity ranking (word > line > plain),
// per-provider ON/OFF & priority settings, per-track source memory, and
// 3-way sync mode switching (am-lyrics / native-multi / classic-lrclib).
// -------------------------------------------------------------------------

import {
  clearLrclibCacheForTrack,
  fetchSynchronizedLyricsFromLrclib,
  isUnsyncedLyricLines,
  type LyricLine,
  type MonochromeTrack,
} from '../proxyService';
import { backendFetch } from '../backendConfig';
import { buildLyricOffsetKey } from './monochromeLyricsEngine';

export type LyricsSyncEngineMode = 'am-lyrics' | 'native-multi' | 'classic-lrclib';
export type NativeLyricsProviderId = 'lrc-red' | 'apple' | 'lrclib';
export type LyricsSourceId =
  | NativeLyricsProviderId
  | 'local-tap'
  | 'offline'
  | 'catalog'
  | 'none';

export type LyricsGranularity = 'word' | 'line' | 'plain';

export interface LyricsEngineSettings {
  syncEngineMode: LyricsSyncEngineMode;
  providerOrder: NativeLyricsProviderId[];
  enabledProviders: Record<NativeLyricsProviderId, boolean>;
  showFooterCredit: boolean;
}

export interface ResolvedLyricsBundle {
  providerId: LyricsSourceId;
  sourceLabel: string;
  granularity: LyricsGranularity;
  songWriters: string[];
  isrc?: string;
  providerOffsetSec?: number;
  lines: LyricLine[];
}

export const LYRIC_ENGINE_SETTINGS_CHANGED_EVENT = 'glassium-lyric-engine-settings-changed';
const ENGINE_SETTINGS_STORAGE_KEY = 'glassium_music_lyrics_engine_v1';
const TRACK_SOURCE_OVERRIDE_STORAGE_KEY = 'glassium_music_track_source_v1';
const MAX_TRACK_SOURCE_OVERRIDES = 50;

export const DEFAULT_LYRICS_ENGINE_SETTINGS: LyricsEngineSettings = {
  syncEngineMode: 'am-lyrics',
  providerOrder: ['lrc-red', 'apple', 'lrclib'],
  enabledProviders: {
    'lrc-red': true,
    apple: true,
    lrclib: true,
  },
  showFooterCredit: true,
};

export const NATIVE_PROVIDER_META: Record<
  NativeLyricsProviderId,
  { label: string; descJa: string; descEn: string; unofficial: boolean }
> = {
  'lrc-red': {
    label: 'lrc.red',
    descJa: 'Apple形式TTML・音節同期＆Songwriters（非公式コミュニティ）',
    descEn: 'Apple-style TTML syllable sync & songwriters (unofficial community)',
    unofficial: true,
  },
  apple: {
    label: 'Apple',
    descJa: 'LyricsPlus V2・音節同期＆邦楽対応（非公式コミュニティ）',
    descEn: 'LyricsPlus V2 syllable sync incl. Japanese tracks (unofficial community)',
    unofficial: true,
  },
  lrclib: {
    label: 'LRCLIB',
    descJa: 'オープン歌詞DB・行同期（安定・最終フォールバック）',
    descEn: 'Open community LRC database (stable fallback)',
    unofficial: false,
  },
};

const ALL_NATIVE_PROVIDERS: NativeLyricsProviderId[] = ['lrc-red', 'apple', 'lrclib'];

function sanitizeSettings(raw: Partial<LyricsEngineSettings> | null | undefined): LyricsEngineSettings {
  const mode: LyricsSyncEngineMode =
    raw?.syncEngineMode === 'am-lyrics' ||
    raw?.syncEngineMode === 'native-multi' ||
    raw?.syncEngineMode === 'classic-lrclib'
      ? raw.syncEngineMode
      : DEFAULT_LYRICS_ENGINE_SETTINGS.syncEngineMode;

  const orderInput = Array.isArray(raw?.providerOrder) ? raw!.providerOrder : [];
  const deduped: NativeLyricsProviderId[] = [];
  for (const p of orderInput) {
    if (ALL_NATIVE_PROVIDERS.includes(p) && !deduped.includes(p)) {
      deduped.push(p);
    }
  }
  for (const p of ALL_NATIVE_PROVIDERS) {
    if (!deduped.includes(p)) deduped.push(p);
  }

  const enabled: Record<NativeLyricsProviderId, boolean> = {
    'lrc-red':
      typeof raw?.enabledProviders?.['lrc-red'] === 'boolean'
        ? raw.enabledProviders['lrc-red']
        : true,
    apple:
      typeof raw?.enabledProviders?.apple === 'boolean' ? raw.enabledProviders.apple : true,
    // LRCLIB stays enabled as guaranteed fallback
    lrclib:
      typeof raw?.enabledProviders?.lrclib === 'boolean' ? raw.enabledProviders.lrclib : true,
  };

  return {
    syncEngineMode: mode,
    providerOrder: deduped,
    enabledProviders: enabled,
    showFooterCredit:
      typeof raw?.showFooterCredit === 'boolean' ? raw.showFooterCredit : true,
  };
}

export function loadLyricsEngineSettings(): LyricsEngineSettings {
  if (typeof window === 'undefined') return { ...DEFAULT_LYRICS_ENGINE_SETTINGS };
  try {
    const raw = localStorage.getItem(ENGINE_SETTINGS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_LYRICS_ENGINE_SETTINGS };
    return sanitizeSettings(JSON.parse(raw) as Partial<LyricsEngineSettings>);
  } catch {
    return { ...DEFAULT_LYRICS_ENGINE_SETTINGS };
  }
}

export function saveLyricsEngineSettings(
  patch: Partial<LyricsEngineSettings>
): LyricsEngineSettings {
  const current = loadLyricsEngineSettings();
  const next = sanitizeSettings({
    ...current,
    ...patch,
    enabledProviders: patch.enabledProviders
      ? { ...current.enabledProviders, ...patch.enabledProviders }
      : current.enabledProviders,
  });
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(ENGINE_SETTINGS_STORAGE_KEY, JSON.stringify(next));
      window.dispatchEvent(new CustomEvent(LYRIC_ENGINE_SETTINGS_CHANGED_EVENT, { detail: next }));
    } catch {
      // ignore storage errors
    }
  }
  return next;
}

export function getEnabledNativeProviders(
  settings: LyricsEngineSettings
): NativeLyricsProviderId[] {
  if (settings.syncEngineMode === 'classic-lrclib') {
    return ['lrclib'];
  }
  const active = settings.providerOrder.filter((p) => settings.enabledProviders[p]);
  // Guarantee LRCLIB fallback even if user toggled everything off
  if (active.length === 0) return ['lrclib'];
  return active;
}

export function loadTrackPreferredLyricsSource(
  track: { id?: string; title?: string; artist?: string; duration?: number } | null | undefined,
  resolvedDurationSec?: number
): NativeLyricsProviderId | null {
  if (!track || typeof window === 'undefined') return null;
  const key = buildLyricOffsetKey(track, resolvedDurationSec);
  if (!key) return null;
  try {
    const raw = localStorage.getItem(TRACK_SOURCE_OVERRIDE_STORAGE_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, NativeLyricsProviderId>;
    const v = map[key];
    return v === 'lrc-red' || v === 'apple' || v === 'lrclib' ? v : null;
  } catch {
    return null;
  }
}

export function saveTrackPreferredLyricsSource(
  track: { id?: string; title?: string; artist?: string; duration?: number } | null | undefined,
  provider: NativeLyricsProviderId | null,
  resolvedDurationSec?: number
): void {
  if (!track || typeof window === 'undefined') return;
  const key = buildLyricOffsetKey(track, resolvedDurationSec);
  if (!key) return;
  try {
    const raw = localStorage.getItem(TRACK_SOURCE_OVERRIDE_STORAGE_KEY);
    const map: Record<string, NativeLyricsProviderId> = raw
      ? (JSON.parse(raw) as Record<string, NativeLyricsProviderId>)
      : {};
    if (!provider) {
      delete map[key];
    } else {
      delete map[key];
      map[key] = provider;
    }
    const keys = Object.keys(map);
    if (keys.length > MAX_TRACK_SOURCE_OVERRIDES) {
      for (const k of keys.slice(0, keys.length - MAX_TRACK_SOURCE_OVERRIDES)) {
        delete map[k];
      }
    }
    localStorage.setItem(TRACK_SOURCE_OVERRIDE_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
}

// Client-side per-track per-provider memory cache for instant [Switch] cycling
const CLIENT_PROVIDER_CACHE = new Map<
  string,
  { ts: number; bundle: ResolvedLyricsBundle | null; resolvedIsrc?: string }
>();
const CLIENT_PROVIDER_CACHE_TTL_MS = 20 * 60 * 1000;

function makeClientCacheKey(
  trackKey: string,
  provider: NativeLyricsProviderId | 'auto'
): string {
  return `${trackKey}::${provider}`;
}

export function clearMultiSourceClientCacheForTrack(
  track: { id?: string; title?: string; artist?: string; duration?: number } | null | undefined,
  durationSec?: number
): void {
  if (!track) return;
  const trackKey = buildLyricOffsetKey(track, durationSec);
  if (trackKey) {
    for (const k of Array.from(CLIENT_PROVIDER_CACHE.keys())) {
      if (k.startsWith(`${trackKey}::`)) {
        CLIENT_PROVIDER_CACHE.delete(k);
      }
    }
  }
  clearLrclibCacheForTrack(track.title || '', track.artist || '', durationSec);
  saveTrackPreferredLyricsSource(track, null, durationSec);
}

function granularityRank(g: LyricsGranularity): number {
  return g === 'word' ? 3 : g === 'line' ? 2 : 1;
}

function deriveGranularity(lines: LyricLine[]): LyricsGranularity {
  if (!lines || lines.length === 0) return 'plain';
  if (isUnsyncedLyricLines(lines)) return 'plain';
  const wordCount = lines.filter(
    (l) => (l.isWordSynced || l.hasTimedWords) && Array.isArray(l.words) && l.words.length >= 2
  ).length;
  if (wordCount >= Math.max(2, Math.floor(lines.length * 0.25))) return 'word';
  return 'line';
}

async function fetchSingleBackendProvider(
  track: MonochromeTrack,
  durationSec: number,
  provider: 'lrc-red' | 'apple',
  options?: { forceRefresh?: boolean; isrc?: string }
): Promise<{ bundle: ResolvedLyricsBundle | null; resolvedIsrc?: string }> {
  const trackKey = buildLyricOffsetKey(track, durationSec);
  const cKey = makeClientCacheKey(trackKey, provider);
  if (!options?.forceRefresh) {
    const cached = CLIENT_PROVIDER_CACHE.get(cKey);
    if (cached && Date.now() - cached.ts < CLIENT_PROVIDER_CACHE_TTL_MS) {
      return { bundle: cached.bundle, resolvedIsrc: cached.resolvedIsrc };
    }
  }

  try {
    const q = new URLSearchParams({
      title: track.title,
      artist: track.artist,
      provider,
      providers: provider,
    });
    if (track.album && track.album !== 'Single / Album') {
      q.set('album', track.album);
    }
    if (durationSec > 15) {
      q.set('duration', String(Math.round(durationSec)));
      q.set('durationMs', String(Math.round(durationSec * 1000)));
    }
    if (options?.isrc) {
      q.set('isrc', options.isrc);
    }
    if (options?.forceRefresh) {
      q.set('forceRefresh', '1');
    }

    const resp = await backendFetch(`/api/lyrics/multi?${q.toString()}`, {
      signal: AbortSignal.timeout(8000),
    });
    if (!resp.ok) {
      return { bundle: null };
    }
    const data = (await resp.json()) as {
      found?: boolean;
      resolvedIsrc?: string;
      bundle?: {
        providerId: 'lrc-red' | 'apple';
        sourceLabel: string;
        granularity: LyricsGranularity;
        songWriters?: string[];
        isrc?: string;
        providerOffsetSec?: number;
        lines?: LyricLine[];
      } | null;
    };

    const resolvedIsrc = data.resolvedIsrc || data.bundle?.isrc;
    if (!data.found || !data.bundle || !Array.isArray(data.bundle.lines) || data.bundle.lines.length < 2) {
      CLIENT_PROVIDER_CACHE.set(cKey, { ts: Date.now(), bundle: null, resolvedIsrc });
      return { bundle: null, resolvedIsrc };
    }

    const bundle: ResolvedLyricsBundle = {
      providerId: data.bundle.providerId,
      sourceLabel: data.bundle.sourceLabel || NATIVE_PROVIDER_META[provider].label,
      granularity: data.bundle.granularity || deriveGranularity(data.bundle.lines),
      songWriters: Array.isArray(data.bundle.songWriters) ? data.bundle.songWriters : [],
      isrc: resolvedIsrc,
      providerOffsetSec: data.bundle.providerOffsetSec,
      lines: data.bundle.lines,
    };
    CLIENT_PROVIDER_CACHE.set(cKey, { ts: Date.now(), bundle, resolvedIsrc });
    return { bundle, resolvedIsrc };
  } catch {
    return { bundle: null };
  }
}

async function fetchLrclibProvider(
  track: MonochromeTrack,
  durationSec: number,
  options?: { forceRefresh?: boolean }
): Promise<ResolvedLyricsBundle | null> {
  const trackKey = buildLyricOffsetKey(track, durationSec);
  const cKey = makeClientCacheKey(trackKey, 'lrclib');
  if (!options?.forceRefresh) {
    const cached = CLIENT_PROVIDER_CACHE.get(cKey);
    if (cached && Date.now() - cached.ts < CLIENT_PROVIDER_CACHE_TTL_MS) {
      return cached.bundle;
    }
  }

  const lines = await fetchSynchronizedLyricsFromLrclib(
    track.title,
    track.artist,
    durationSec,
    track.monoTrackId,
    { forceRefresh: options?.forceRefresh }
  );

  if (!lines || lines.length === 0) {
    CLIENT_PROVIDER_CACHE.set(cKey, { ts: Date.now(), bundle: null });
    return null;
  }

  const isCatalog = lines.some((l) => Boolean(l.isCatalogFallback));
  const bundle: ResolvedLyricsBundle = {
    providerId: isCatalog ? 'catalog' : 'lrclib',
    sourceLabel: isCatalog ? 'Catalog Excerpt' : 'LRCLIB',
    granularity: deriveGranularity(lines),
    songWriters: [],
    lines,
  };
  CLIENT_PROVIDER_CACHE.set(cKey, { ts: Date.now(), bundle });
  return bundle;
}

/**
 * Fetches lyrics across enabled providers with granularity ranking (Word > Line > Plain).
 * - If `targetProvider` is specified, queries that exact provider (for manual [Switch]).
 * - If `classic-lrclib` or all unofficial providers are disabled, uses LRCLIB only.
 * - Always resolves and returns `resolvedIsrc` when discovered so <am-lyrics> benefits too.
 */
export async function fetchMultiSourceLyricsBundle(
  track: MonochromeTrack,
  durationSec: number,
  settings: LyricsEngineSettings,
  options?: {
    targetProvider?: NativeLyricsProviderId | null;
    forceRefresh?: boolean;
  }
): Promise<{ bundle: ResolvedLyricsBundle | null; resolvedIsrc?: string }> {
  const enabledOrder = getEnabledNativeProviders(settings);
  let resolvedIsrc: string | undefined;

  // 1. Targeted provider fetch (manual [Switch] or saved per-track override)
  if (options?.targetProvider) {
    const target = options.targetProvider;
    if (target === 'lrclib') {
      const bundle = await fetchLrclibProvider(track, durationSec, {
        forceRefresh: options.forceRefresh,
      });
      return { bundle, resolvedIsrc };
    }
    const res = await fetchSingleBackendProvider(track, durationSec, target, {
      forceRefresh: options.forceRefresh,
    });
    return { bundle: res.bundle, resolvedIsrc: res.resolvedIsrc };
  }

  // 2. Automatic priority + granularity ranking across enabled providers
  let bestBundle: ResolvedLyricsBundle | null = null;
  for (const prov of enabledOrder) {
    if (prov === 'lrclib') {
      const bundle = await fetchLrclibProvider(track, durationSec, {
        forceRefresh: options?.forceRefresh,
      });
      if (bundle) {
        if (!bestBundle || granularityRank(bundle.granularity) > granularityRank(bestBundle.granularity)) {
          bestBundle = bundle;
        }
        if (bundle.granularity === 'word') break;
      }
    } else {
      const res = await fetchSingleBackendProvider(track, durationSec, prov, {
        forceRefresh: options?.forceRefresh,
        isrc: resolvedIsrc,
      });
      if (res.resolvedIsrc && !resolvedIsrc) {
        resolvedIsrc = res.resolvedIsrc;
      }
      if (res.bundle) {
        if (
          !bestBundle ||
          granularityRank(res.bundle.granularity) > granularityRank(bestBundle.granularity)
        ) {
          bestBundle = res.bundle;
        }
        // Short-circuit as soon as a true word/syllable-synced result is obtained
        if (res.bundle.granularity === 'word') break;
      }
    }
  }

  // Guaranteed fallback to LRCLIB if unofficial providers yielded nothing and LRCLIB wasn't tried yet
  if (!bestBundle && !enabledOrder.includes('lrclib')) {
    bestBundle = await fetchLrclibProvider(track, durationSec, {
      forceRefresh: options?.forceRefresh,
    });
  }

  return { bundle: bestBundle, resolvedIsrc: resolvedIsrc || bestBundle?.isrc };
}
