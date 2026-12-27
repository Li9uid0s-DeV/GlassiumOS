// -------------------------------------------------------------------------
// GlassiumOS GameHub Source Settings, Blocklist & Quota-Safe TTL Cache
// Step 12-2: Strict https:// URL filtering, compact serialization (<1.8MB cap
// with oldest-source eviction), per-source ON/OFF & endpoint configuration,
// and persistent blocklist.
// -------------------------------------------------------------------------

import type { GameCategory } from '../apps/gameHubCatalog';
import type { GameCatalogSourceId, NormalizedGameEntry } from './types';

const SOURCE_CONFIG_KEY = 'glassium_gamehub_source_config_v1';
const BLOCKLIST_KEY = 'glassium_gamehub_blocklist_v1';
const CACHE_KEY_PREFIX = 'glassium_gamehub_cache_v1_';
const MAX_TOTAL_CACHE_BYTES = 1_800_000; // ~1.8 MB safety budget across all external sources

export interface GameHubSourceConfig {
  enabled: Partial<Record<GameCatalogSourceId, boolean>>;
  endpoints: Partial<Record<GameCatalogSourceId, string>>;
}

export interface GameHubBlocklist {
  /** Blocked game UIDs (hides the game card across all mirrors) */
  blockedGameUids: string[];
  /** Blocked individual source-mirror keys (`<sourceId>:<sourceGameId>`) */
  blockedSourceKeys: string[];
}

/** Compact representation stored in localStorage to minimize quota usage */
interface CompactCachedGame {
  id: string;
  t: string;
  s?: string;
  c: GameCategory;
  rc?: string;
  th?: string;
  u?: string;
  m?: string[];
  pm: NormalizedGameEntry['playMode'];
  st?: 'popular' | 'new';
  e?: NormalizedGameEntry['engineType'];
  sz?: number;
}

interface SourceCacheEnvelope {
  v: 1;
  sourceId: GameCatalogSourceId;
  fetchedAt: number;
  endpoint: string;
  droppedCount: number;
  items: CompactCachedGame[];
}

export function sanitizeHttpsUrl(raw: unknown, baseOrigin?: string): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  // Explicitly reject dangerous schemes before URL parsing
  if (/^(javascript|vbscript|data|file|blob):/i.test(trimmed)) return undefined;

  try {
    const parsed = baseOrigin ? new URL(trimmed, baseOrigin) : new URL(trimmed);
    if (parsed.protocol !== 'https:') return undefined;
    return parsed.toString();
  } catch {
    return undefined;
  }
}

export function normalizeGameCategory(raw?: string | null): GameCategory {
  if (!raw) return 'Action';
  const v = raw.trim().toLowerCase();
  if (
    v.includes('fps') ||
    v.includes('shoot') ||
    v.includes('gun') ||
    v.includes('sniper') ||
    v.includes('battle')
  ) {
    return 'FPS';
  }
  if (
    v.includes('rac') ||
    v.includes('driv') ||
    v.includes('car') ||
    v.includes('drift') ||
    v.includes('bike') ||
    v.includes('moto')
  ) {
    return 'Racing';
  }
  if (
    v.includes('puzz') ||
    v.includes('logic') ||
    v.includes('board') ||
    v.includes('card') ||
    v.includes('chess') ||
    v.includes('math') ||
    v.includes('word') ||
    v.includes('idle') ||
    v.includes('clicker') ||
    v.includes('strategy')
  ) {
    return 'Puzzle';
  }
  if (v.includes('horror') || v.includes('scary') || v.includes('fnaf') || v.includes('zombie')) {
    return 'Horror';
  }
  if (v.includes('rhythm') || v.includes('music') || v.includes('fnf') || v.includes('beat')) {
    return 'Rhythm';
  }
  if (
    v.includes('rpg') ||
    v.includes('adventure') ||
    v.includes('sandbox') ||
    v.includes('sim') ||
    v.includes('survival') ||
    v.includes('tycoon')
  ) {
    return 'RPG';
  }
  return 'Action';
}

export function loadSourceConfig(): GameHubSourceConfig {
  if (typeof window === 'undefined') return { enabled: {}, endpoints: {} };
  try {
    const raw = window.localStorage.getItem(SOURCE_CONFIG_KEY);
    if (!raw) return { enabled: {}, endpoints: {} };
    const parsed = JSON.parse(raw) as Partial<GameHubSourceConfig>;
    return {
      enabled: parsed.enabled && typeof parsed.enabled === 'object' ? parsed.enabled : {},
      endpoints: parsed.endpoints && typeof parsed.endpoints === 'object' ? parsed.endpoints : {},
    };
  } catch {
    return { enabled: {}, endpoints: {} };
  }
}

export function saveSourceConfig(next: GameHubSourceConfig): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SOURCE_CONFIG_KEY, JSON.stringify(next));
  } catch {
    // ignore quota errors
  }
}

export function setSourceEnabled(sourceId: GameCatalogSourceId, enabled: boolean): GameHubSourceConfig {
  const prev = loadSourceConfig();
  const next: GameHubSourceConfig = {
    ...prev,
    enabled: {
      ...prev.enabled,
      [sourceId]: sourceId === 'builtin' ? true : enabled,
    },
  };
  saveSourceConfig(next);
  return next;
}

export function setSourceEndpoint(sourceId: GameCatalogSourceId, endpoint: string): GameHubSourceConfig {
  const prev = loadSourceConfig();
  const trimmed = endpoint.trim();
  const nextEndpoints = { ...prev.endpoints };
  if (!trimmed) {
    delete nextEndpoints[sourceId];
  } else {
    const safe = sanitizeHttpsUrl(trimmed);
    if (safe) {
      nextEndpoints[sourceId] = safe;
    }
  }
  const next: GameHubSourceConfig = {
    ...prev,
    endpoints: nextEndpoints,
  };
  saveSourceConfig(next);
  return next;
}

export function loadBlocklist(): GameHubBlocklist {
  if (typeof window === 'undefined') {
    return { blockedGameUids: [], blockedSourceKeys: [] };
  }
  try {
    const raw = window.localStorage.getItem(BLOCKLIST_KEY);
    if (!raw) return { blockedGameUids: [], blockedSourceKeys: [] };
    const parsed = JSON.parse(raw) as Partial<GameHubBlocklist>;
    return {
      blockedGameUids: Array.isArray(parsed.blockedGameUids)
        ? parsed.blockedGameUids.filter((x): x is string => typeof x === 'string').slice(0, 500)
        : [],
      blockedSourceKeys: Array.isArray(parsed.blockedSourceKeys)
        ? parsed.blockedSourceKeys.filter((x): x is string => typeof x === 'string').slice(0, 500)
        : [],
    };
  } catch {
    return { blockedGameUids: [], blockedSourceKeys: [] };
  }
}

export function saveBlocklist(next: GameHubBlocklist): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(BLOCKLIST_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
}

export function addBlockedGameUid(uid: string): GameHubBlocklist {
  const prev = loadBlocklist();
  if (prev.blockedGameUids.includes(uid)) return prev;
  const next: GameHubBlocklist = {
    ...prev,
    blockedGameUids: [...prev.blockedGameUids, uid].slice(-500),
  };
  saveBlocklist(next);
  return next;
}

export function removeBlockedGameUid(uid: string): GameHubBlocklist {
  const prev = loadBlocklist();
  const next: GameHubBlocklist = {
    ...prev,
    blockedGameUids: prev.blockedGameUids.filter((id) => id !== uid),
  };
  saveBlocklist(next);
  return next;
}

export function addBlockedSourceKey(sourceKey: string): GameHubBlocklist {
  const prev = loadBlocklist();
  if (prev.blockedSourceKeys.includes(sourceKey)) return prev;
  const next: GameHubBlocklist = {
    ...prev,
    blockedSourceKeys: [...prev.blockedSourceKeys, sourceKey].slice(-500),
  };
  saveBlocklist(next);
  return next;
}

export function removeBlockedSourceKey(sourceKey: string): GameHubBlocklist {
  const prev = loadBlocklist();
  const next: GameHubBlocklist = {
    ...prev,
    blockedSourceKeys: prev.blockedSourceKeys.filter((k) => k !== sourceKey),
  };
  saveBlocklist(next);
  return next;
}

// -------------------------------------------------------------------------
// Mirror Unification User Overrides: Persistent Unmerge & Preferred Mirror
// -------------------------------------------------------------------------

const UNMERGED_GROUPS_KEY = 'glassium_gamehub_unmerged_groups_v1';
const PREFERRED_MIRRORS_KEY = 'glassium_gamehub_preferred_mirrors_v1';

export function loadUnmergedGroupKeys(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(UNMERGED_GROUPS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).slice(0, 500);
  } catch {
    return [];
  }
}

export function saveUnmergedGroupKeys(keys: string[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(UNMERGED_GROUPS_KEY, JSON.stringify(keys.slice(-500)));
  } catch {
    // ignore quota errors
  }
}

export function addUnmergedGroupKey(groupKey: string): string[] {
  const prev = loadUnmergedGroupKeys();
  if (prev.includes(groupKey)) return prev;
  const next = [...prev, groupKey].slice(-500);
  saveUnmergedGroupKeys(next);
  return next;
}

export function removeUnmergedGroupKey(groupKey: string): string[] {
  const prev = loadUnmergedGroupKeys();
  const next = prev.filter((k) => k !== groupKey);
  saveUnmergedGroupKeys(next);
  return next;
}

export function clearUnmergedGroupKeys(): string[] {
  saveUnmergedGroupKeys([]);
  return [];
}

export function loadPreferredMirrors(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(PREFERRED_MIRRORS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof v === 'string' && v.trim()) out[k] = v.trim();
    }
    return out;
  } catch {
    return {};
  }
}

export function setPreferredMirrorForGame(gameKey: string, mirrorUid: string): Record<string, string> {
  const prev = loadPreferredMirrors();
  const next = { ...prev, [gameKey]: mirrorUid };
  // Keep bounded to 400 most recent entries
  const entries = Object.entries(next);
  const trimmed = entries.length > 400 ? Object.fromEntries(entries.slice(-400)) : next;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(PREFERRED_MIRRORS_KEY, JSON.stringify(trimmed));
    } catch {
      // ignore quota errors
    }
  }
  return trimmed;
}

function packEntry(entry: NormalizedGameEntry): CompactCachedGame {
  const packed: CompactCachedGame = {
    id: entry.sourceGameId,
    t: entry.title,
    c: entry.category,
    pm: entry.playMode,
  };
  if (entry.slug) packed.s = entry.slug;
  if (entry.rawCategory) packed.rc = entry.rawCategory;
  if (entry.thumbnailUrl) packed.th = entry.thumbnailUrl;
  if (entry.embedUrl) packed.u = entry.embedUrl;
  if (entry.mirrorUrls && entry.mirrorUrls.length > 1) packed.m = entry.mirrorUrls.slice(0, 4);
  if (entry.status === 'popular' || entry.status === 'new') packed.st = entry.status;
  if (entry.engineType && entry.engineType !== 'HTML5') packed.e = entry.engineType;
  if (typeof entry.sizeBytes === 'number' && entry.sizeBytes > 0) packed.sz = entry.sizeBytes;
  return packed;
}

function unpackEntry(
  sourceId: GameCatalogSourceId,
  item: CompactCachedGame
): NormalizedGameEntry {
  const tags: string[] = [sourceId, item.c];
  if (item.rc && item.rc.toLowerCase() !== item.c.toLowerCase()) tags.push(item.rc);
  if (item.st) tags.push(item.st);
  return {
    uid: `${sourceId}:${item.id}`,
    sourceId,
    sourceGameId: item.id,
    title: item.t,
    slug: item.s,
    category: item.c,
    rawCategory: item.rc,
    thumbnailUrl: item.th,
    embedUrl: item.u,
    mirrorUrls: item.m && item.m.length > 0 ? item.m : item.u ? [item.u] : undefined,
    playMode: item.pm,
    status: item.st ?? null,
    engineType: item.e || 'HTML5',
    tags,
    isRecommended: item.st === 'popular',
    sizeBytes: item.sz,
  };
}

export function getSourceCacheKey(sourceId: GameCatalogSourceId): string {
  return `${CACHE_KEY_PREFIX}${sourceId}`;
}

export function readSourceCache(
  sourceId: GameCatalogSourceId,
  expectedEndpoint?: string
): {
  items: NormalizedGameEntry[];
  fetchedAt: number;
  droppedCount: number;
  bytes: number;
} | null {
  if (typeof window === 'undefined') return null;
  try {
    const key = getSourceCacheKey(sourceId);
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SourceCacheEnvelope>;
    if (parsed.v !== 1 || !Array.isArray(parsed.items) || typeof parsed.fetchedAt !== 'number') {
      return null;
    }
    if (expectedEndpoint && parsed.endpoint && parsed.endpoint !== expectedEndpoint) {
      return null;
    }
    const items = parsed.items
      .filter((x): x is CompactCachedGame => Boolean(x && typeof x.id === 'string' && typeof x.t === 'string'))
      .map((x) => unpackEntry(sourceId, x));
    return {
      items,
      fetchedAt: parsed.fetchedAt,
      droppedCount: typeof parsed.droppedCount === 'number' ? parsed.droppedCount : 0,
      bytes: raw.length * 2, // UTF-16 byte estimate in localStorage
    };
  } catch {
    return null;
  }
}

export function getAllGameHubCacheStats(): {
  totalBytes: number;
  bySource: Record<string, { bytes: number; fetchedAt: number }>;
} {
  const bySource: Record<string, { bytes: number; fetchedAt: number }> = {};
  let totalBytes = 0;
  if (typeof window === 'undefined') return { totalBytes, bySource };

  try {
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (!k || !k.startsWith(CACHE_KEY_PREFIX)) continue;
      const raw = window.localStorage.getItem(k);
      if (!raw) continue;
      const bytes = raw.length * 2;
      totalBytes += bytes;
      let fetchedAt = 0;
      try {
        const p = JSON.parse(raw) as { fetchedAt?: number };
        if (typeof p.fetchedAt === 'number') fetchedAt = p.fetchedAt;
      } catch {
        // ignore parse error
      }
      bySource[k.slice(CACHE_KEY_PREFIX.length)] = { bytes, fetchedAt };
    }
  } catch {
    // ignore storage iteration error
  }
  return { totalBytes, bySource };
}

function evictOldestCachesIfNeeded(incomingBytes: number, preserveSourceId: GameCatalogSourceId): void {
  if (typeof window === 'undefined') return;
  const stats = getAllGameHubCacheStats();
  const existingForSame = stats.bySource[preserveSourceId]?.bytes || 0;
  let projected = stats.totalBytes - existingForSame + incomingBytes;
  if (projected <= MAX_TOTAL_CACHE_BYTES) return;

  const candidates = Object.entries(stats.bySource)
    .filter(([id]) => id !== preserveSourceId)
    .sort((a, b) => a[1].fetchedAt - b[1].fetchedAt);

  for (const [id, info] of candidates) {
    if (projected <= MAX_TOTAL_CACHE_BYTES) break;
    try {
      window.localStorage.removeItem(`${CACHE_KEY_PREFIX}${id}`);
      projected -= info.bytes;
    } catch {
      // ignore
    }
  }
}

export function writeSourceCache(
  sourceId: GameCatalogSourceId,
  items: NormalizedGameEntry[],
  fetchedAt: number,
  endpoint: string,
  droppedCount: number
): number {
  if (typeof window === 'undefined') return 0;
  const envelope: SourceCacheEnvelope = {
    v: 1,
    sourceId,
    fetchedAt,
    endpoint,
    droppedCount,
    items: items.map(packEntry),
  };
  const serialized = JSON.stringify(envelope);
  const bytes = serialized.length * 2;
  if (bytes > MAX_TOTAL_CACHE_BYTES) {
    // Single source exceeds full budget -> skip persisting instead of blowing localStorage
    return 0;
  }

  evictOldestCachesIfNeeded(bytes, sourceId);
  const key = getSourceCacheKey(sourceId);
  try {
    window.localStorage.setItem(key, serialized);
    return bytes;
  } catch {
    // Retry once after clearing all other external GameHub caches
    const stats = getAllGameHubCacheStats();
    for (const id of Object.keys(stats.bySource)) {
      if (id === sourceId) continue;
      try {
        window.localStorage.removeItem(`${CACHE_KEY_PREFIX}${id}`);
      } catch {
        // ignore
      }
    }
    try {
      window.localStorage.setItem(key, serialized);
      return bytes;
    } catch {
      return 0;
    }
  }
}

export function clearSourceCache(sourceId?: GameCatalogSourceId): void {
  if (typeof window === 'undefined') return;
  if (sourceId) {
    try {
      window.localStorage.removeItem(getSourceCacheKey(sourceId));
    } catch {
      // ignore
    }
    return;
  }
  const stats = getAllGameHubCacheStats();
  for (const id of Object.keys(stats.bySource)) {
    try {
      window.localStorage.removeItem(`${CACHE_KEY_PREFIX}${id}`);
    } catch {
      // ignore
    }
  }
}
