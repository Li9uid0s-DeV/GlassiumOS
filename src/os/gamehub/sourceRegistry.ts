// -------------------------------------------------------------------------
// GlassiumOS GameHub Multi-Source Adapter Registry & Loader (Step 12-2)
// Manages registered adapters, stale-while-revalidate loading, isolated
// failure containment (builtin always works even if all external CDNs fail),
// and conversion to UI-ready GameHubItem entries.
// -------------------------------------------------------------------------

import type { GameHubItem } from '../apps/gameHubCatalog';
import { builtinGameAdapter } from './adapters/builtinAdapter';
import { fiveFiveGmsAdapter } from './adapters/fiveFiveGmsAdapter';
import { gnMathAdapter } from './adapters/gnMathAdapter';
import { destroyLuminSandboxBridge, luminSdkAdapter } from './adapters/luminSdkAdapter';
import { tglscCdnAdapter } from './adapters/tglscCdnAdapter';
import { threeKh0Adapter } from './adapters/threeKh0Adapter';
import { ugsAdapter } from './adapters/ugsAdapter';
import {
  type GameHubSourceConfig,
  loadSourceConfig,
  readSourceCache,
  writeSourceCache,
} from './sourceStorage';
import type { UnifiedGameGroup } from './mirrorUnifier';
import type {
  GameCatalogSourceId,
  GameSourceAdapter,
  NormalizedGameEntry,
  SourceRuntimeState,
} from './types';

export const REGISTERED_GAME_ADAPTERS: GameSourceAdapter[] = [
  builtinGameAdapter,
  tglscCdnAdapter,
  gnMathAdapter,
  threeKh0Adapter,
  fiveFiveGmsAdapter,
  luminSdkAdapter,
  ugsAdapter,
];

const ADAPTER_MAP = new Map<GameCatalogSourceId, GameSourceAdapter>(
  REGISTERED_GAME_ADAPTERS.map((a) => [a.meta.id, a])
);

export function getGameSourceAdapter(
  sourceId: GameCatalogSourceId
): GameSourceAdapter | undefined {
  return ADAPTER_MAP.get(sourceId);
}

export function isSourceEnabledInConfig(
  adapter: GameSourceAdapter,
  config: GameHubSourceConfig
): boolean {
  if (adapter.meta.id === 'builtin') return true;
  const val = config.enabled[adapter.meta.id];
  return typeof val === 'boolean' ? val : adapter.meta.defaultEnabled;
}

export function getEffectiveEndpoint(
  adapter: GameSourceAdapter,
  config: GameHubSourceConfig
): string | undefined {
  return config.endpoints[adapter.meta.id] || adapter.meta.defaultEndpoint;
}

export interface MultiSourceLoadSnapshot {
  entriesBySource: Partial<Record<GameCatalogSourceId, NormalizedGameEntry[]>>;
  states: Record<GameCatalogSourceId, SourceRuntimeState>;
}

/**
 * Loads all enabled adapters using stale-while-revalidate:
 * 1. Synchronously/immediately emits builtin + any cached external catalogs via `onUpdate`.
 * 2. Revalidates missing or stale external sources in parallel via `Promise.allSettled`.
 * 3. If an external source fails, keeps its cached items (if available) or drops only that
 *    source with an error status — never disrupting builtin or other healthy sources.
 */
export async function loadMultiSourceCatalogs(options: {
  forceRefresh?: boolean;
  config?: GameHubSourceConfig;
  signal?: AbortSignal;
  onUpdate: (snapshot: MultiSourceLoadSnapshot) => void;
}): Promise<MultiSourceLoadSnapshot> {
  const config = options.config || loadSourceConfig();
  const entriesBySource: Partial<Record<GameCatalogSourceId, NormalizedGameEntry[]>> = {};
  const states = {} as Record<GameCatalogSourceId, SourceRuntimeState>;

  const emit = () => {
    options.onUpdate({
      entriesBySource: { ...entriesBySource },
      states: { ...states },
    });
  };

  // Phase 1: Hydrate builtin immediately + hydrate cached external sources
  const toFetch: Array<{
    adapter: GameSourceAdapter;
    endpoint?: string;
    hasCache: boolean;
  }> = [];

  for (const adapter of REGISTERED_GAME_ADAPTERS) {
    const id = adapter.meta.id;
    const enabled = isSourceEnabledInConfig(adapter, config);
    if (!enabled) {
      if (id === 'lumin') {
        destroyLuminSandboxBridge();
      }
      entriesBySource[id] = [];
      states[id] = {
        sourceId: id,
        status: 'disabled',
        itemCount: 0,
        droppedCount: 0,
        fetchedAt: null,
        cacheBytes: 0,
      };
      continue;
    }

    const endpoint = getEffectiveEndpoint(adapter, config);

    if (id === 'builtin') {
      try {
        const res = await adapter.fetchCatalog({ endpoint, signal: options.signal });
        entriesBySource[id] = res.items;
        states[id] = {
          sourceId: id,
          status: 'ready',
          itemCount: res.items.length,
          droppedCount: res.droppedCount,
          fetchedAt: res.fetchedAt,
          cacheBytes: 0,
          fromCache: false,
        };
      } catch (err) {
        entriesBySource[id] = [];
        states[id] = {
          sourceId: id,
          status: 'error',
          itemCount: 0,
          droppedCount: 0,
          fetchedAt: null,
          cacheBytes: 0,
          errorMessage: err instanceof Error ? err.message : String(err),
        };
      }
      continue;
    }

    // External source: check compact TTL cache
    const cached = readSourceCache(id, endpoint);
    const now = Date.now();
    if (cached && cached.items.length > 0) {
      const isFresh =
        !options.forceRefresh &&
        adapter.cacheTtlMs > 0 &&
        now - cached.fetchedAt < adapter.cacheTtlMs;
      entriesBySource[id] = cached.items;
      states[id] = {
        sourceId: id,
        status: isFresh ? 'ready' : 'cached-stale',
        itemCount: cached.items.length,
        droppedCount: cached.droppedCount,
        fetchedAt: cached.fetchedAt,
        cacheBytes: cached.bytes,
        fromCache: true,
      };
      // Stale-while-revalidate: always refresh in background when forceRefresh or TTL expired
      if (!isFresh) {
        toFetch.push({ adapter, endpoint, hasCache: true });
      }
    } else {
      entriesBySource[id] = [];
      states[id] = {
        sourceId: id,
        status: 'loading',
        itemCount: 0,
        droppedCount: 0,
        fetchedAt: null,
        cacheBytes: 0,
      };
      toFetch.push({ adapter, endpoint, hasCache: false });
    }
  }

  emit();

  if (toFetch.length === 0 || options.signal?.aborted) {
    return { entriesBySource, states };
  }

  // Phase 2: Fetch missing/stale external sources independently
  await Promise.allSettled(
    toFetch.map(async ({ adapter, endpoint, hasCache }) => {
      const id = adapter.meta.id;
      try {
        const res = await adapter.fetchCatalog({ endpoint, signal: options.signal });
        if (options.signal?.aborted) return;

        const cacheBytes =
          adapter.cacheTtlMs > 0
            ? writeSourceCache(
                id,
                res.items,
                res.fetchedAt,
                res.endpointUsed || endpoint || '',
                res.droppedCount
              )
            : 0;

        entriesBySource[id] = res.items;
        states[id] = {
          sourceId: id,
          status: 'ready',
          itemCount: res.items.length,
          droppedCount: res.droppedCount,
          fetchedAt: res.fetchedAt,
          cacheBytes,
          fromCache: false,
        };
      } catch (err) {
        if (options.signal?.aborted) return;
        const message = err instanceof Error ? err.message : String(err);
        if (hasCache && (entriesBySource[id]?.length || 0) > 0) {
          // Keep cached catalog visible while surfacing discreet error notice
          states[id] = {
            ...states[id],
            status: 'cached-stale',
            errorMessage: message,
            fromCache: true,
          };
        } else {
          entriesBySource[id] = [];
          states[id] = {
            sourceId: id,
            status: 'error',
            itemCount: 0,
            droppedCount: 0,
            fetchedAt: null,
            cacheBytes: 0,
            errorMessage: message,
          };
        }
      }
      emit();
    })
  );

  return { entriesBySource, states };
}

export interface ExtendedGameHubItem extends GameHubItem {
  /** Globally unique multi-source UID (`unified:<key>` or `<sourceId>:<sourceGameId>`) */
  catalogUid: string;
  /** Canonical adapter source ID of the primary/currently selected mirror */
  catalogSourceId: GameCatalogSourceId;
  /** Underlying normalized entry for primary playback resolution */
  normalizedEntry: NormalizedGameEntry;
  /** Ordered list of all available mirror entries across sources (priority order) */
  mirrors: NormalizedGameEntry[];
  /** Distinct source IDs represented across mirrors (for unified card badges & source filtering) */
  sourceIds: GameCatalogSourceId[];
  /** True when >=2 entries were merged into this card */
  isMergedGroup: boolean;
  /** Stable unification group key (used for persistent unmerge & preferred mirror memory) */
  unificationGroupKey: string;
}

/**
 * Projects a single `NormalizedGameEntry` into `ExtendedGameHubItem`.
 */
export function toExtendedGameHubItem(entry: NormalizedGameEntry): ExtendedGameHubItem {
  return toUnifiedExtendedGameHubItem({
    groupKey: entry.uid,
    isMerged: false,
    primary: entry,
    mirrors: [entry],
    bestThumbnailUrl: entry.thumbnailUrl,
    sourceIds: [entry.sourceId],
    combinedTags: entry.tags,
  });
}

/**
 * Projects a `UnifiedGameGroup` (1 or more mirrors across sources) into an
 * `ExtendedGameHubItem` while preserving builtin `legacyId` for favorites/ratings/history
 * and preferring real HTTPS artwork from any mirror over SVG placeholders.
 */
export function toUnifiedExtendedGameHubItem(group: UnifiedGameGroup): ExtendedGameHubItem {
  const entry = group.primary;
  const adapter = getGameSourceAdapter(entry.sourceId);
  const builtinMirror = group.mirrors.find((m) => m.sourceId === 'builtin' && m.legacyId);
  const effectiveId = builtinMirror?.legacyId || entry.legacyId || group.groupKey;
  const fallbackDesc =
    entry.shortDescription ||
    `${entry.rawCategory || entry.category} game from ${adapter?.meta.label || entry.sourceId}.`;
  const fallbackDescJa =
    entry.shortDescriptionJa ||
    `${adapter?.meta.labelJa || entry.sourceId} の ${entry.rawCategory || entry.category} ゲーム。`;

  const displaySource: GameHubItem['source'] =
    entry.sourceId === 'builtin'
      ? entry.builtinOrigin || 'Original'
      : '3kh0'; // compatibility slot; UI uses `catalogSourceId` / `sourceIds` directly

  const coverUrl = group.bestThumbnailUrl || entry.thumbnailUrl || '';
  const allShots: string[] = [];
  const seenShots = new Set<string>();
  const pushShot = (u?: string) => {
    if (!u || seenShots.has(u)) return;
    seenShots.add(u);
    allShots.push(u);
  };
  pushShot(coverUrl);
  for (const m of group.mirrors) {
    if (m.screenshots) {
      for (const s of m.screenshots) pushShot(s);
    }
    pushShot(m.thumbnailUrl);
  }

  return {
    id: effectiveId,
    catalogUid: group.groupKey,
    catalogSourceId: entry.sourceId,
    normalizedEntry: entry,
    mirrors: group.mirrors,
    sourceIds: group.sourceIds,
    isMergedGroup: group.isMerged,
    unificationGroupKey: group.groupKey,
    title: entry.title,
    titleJa: entry.titleJa || entry.title,
    shortDescription: fallbackDesc,
    shortDescriptionJa: fallbackDescJa,
    fullDescription: entry.fullDescription || fallbackDesc,
    fullDescriptionJa: entry.fullDescriptionJa || fallbackDescJa,
    controls: entry.controls || 'Keyboard / Mouse (see in-game prompt)',
    controlsJa: entry.controlsJa || 'キーボード / マウス操作（ゲーム内表示に従ってください）',
    coverImage: coverUrl,
    screenshots: allShots.slice(0, 6),
    icon: entry.icon || 'Gamepad2',
    category: entry.category,
    engineType: entry.engineType === 'Unity' ? 'Unity' : 'HTML5',
    source: displaySource,
    url: entry.embedUrl || '',
    mirrorUrls: entry.mirrorUrls,
    htmlContent: entry.htmlContent,
    nativeMode: entry.nativeMode,
    isRecommended: group.mirrors.some((m) => Boolean(m.isRecommended)),
    tags: group.combinedTags,
    accentHex: entry.accentHex || adapter?.meta.badgeColor || '#38bdf8',
  };
}
