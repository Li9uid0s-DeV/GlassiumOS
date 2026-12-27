// -------------------------------------------------------------------------
// GlassiumOS GameHub Multi-Source Adapter Types (Step 12-2)
// Unified normalized schema and adapter contract for builtin + external CDNs.
// -------------------------------------------------------------------------

import type { GameCategory, GameEngineType } from '../apps/gameHubCatalog';

export type GameCatalogSourceId =
  | 'builtin'
  | 'tglsc-cdn'
  | 'gn-math'
  | '3kh0'
  | '55gms'
  | 'lumin'
  | 'ugs';

export type GamePlayMode =
  | 'native'
  | 'local-html'
  | 'iframe-url'
  | 'singlefile-srcdoc'
  | 'async-resolver'
  | 'ruffle-swf';

export interface GameSourceMeta {
  id: GameCatalogSourceId;
  label: string;
  labelJa: string;
  shortBadge: string;
  description: string;
  descriptionJa: string;
  isExternal: boolean;
  defaultEnabled: boolean;
  defaultEndpoint?: string;
  endpointHint?: string;
  rightsNotice?: string;
  rightsNoticeJa?: string;
  badgeColor: string;
}

export interface NormalizedGameEntry {
  /** Globally unique ID across all sources (`builtin:<id>` or `<sourceId>:<sourceGameId>`) */
  uid: string;
  /** Preserves existing GameHubItem.id for builtin favorites/ratings/history compatibility */
  legacyId?: string;
  sourceId: GameCatalogSourceId;
  sourceGameId: string;
  /** Builtin sub-origin label (Original / Fancade / 3kh0 / Files) when sourceId === 'builtin' */
  builtinOrigin?: 'Original' | '3kh0' | 'Fancade' | 'Files';
  title: string;
  titleJa?: string;
  slug?: string;
  category: GameCategory;
  rawCategory?: string;
  /** Verified https:// URL (or static asset / SVG for builtin) */
  thumbnailUrl?: string;
  /** Direct cross-origin https:// embed URL (or native:// / local:// for builtin) */
  embedUrl?: string;
  /** Direct verified https:// .swf URL for isolated Ruffle playback (playMode === 'ruffle-swf') */
  swfUrl?: string;
  mirrorUrls?: string[];
  playMode: GamePlayMode;
  status?: 'popular' | 'new' | null;
  engineType: GameEngineType | 'Flash' | 'Emulator';
  shortDescription?: string;
  shortDescriptionJa?: string;
  fullDescription?: string;
  fullDescriptionJa?: string;
  controls?: string;
  controlsJa?: string;
  tags: string[];
  accentHex?: string;
  icon?: string;
  isRecommended?: boolean;
  sizeBytes?: number;
  nativeMode?: 'velocity' | 'maze' | '2048' | 'puzzles';
  htmlContent?: string;
  screenshots?: string[];
}

export interface SourceFetchResult {
  items: NormalizedGameEntry[];
  droppedCount: number;
  fetchedAt: number;
  endpointUsed?: string;
}

export type ResolvedPlayTarget =
  | {
      kind: 'iframe-url';
      url: string;
      fallbackUrls?: string[];
      reachabilityChecked?: boolean;
    }
  | {
      kind: 'srcdoc';
      html: string;
      sourceUrl?: string;
    }
  | {
      kind: 'error';
      reason: string;
      reasonJa: string;
      statusCode?: number;
      openExternalUrl?: string;
    };

export interface GameSourceAdapter {
  meta: GameSourceMeta;
  /** Cache TTL in milliseconds (0 disables localStorage caching, e.g. builtin) */
  cacheTtlMs: number;
  fetchCatalog: (ctx: {
    endpoint?: string;
    signal?: AbortSignal;
  }) => Promise<SourceFetchResult>;
  resolvePlayTarget?: (
    entry: NormalizedGameEntry,
    ctx: { endpoint?: string; signal?: AbortSignal }
  ) => Promise<ResolvedPlayTarget>;
  resolveThumbnail?: (
    entry: NormalizedGameEntry,
    ctx: { signal?: AbortSignal }
  ) => Promise<string | null>;
}

export type SourceLoadStatus =
  | 'disabled'
  | 'idle'
  | 'loading'
  | 'ready'
  | 'cached-stale'
  | 'error';

export interface SourceRuntimeState {
  sourceId: GameCatalogSourceId;
  status: SourceLoadStatus;
  itemCount: number;
  droppedCount: number;
  fetchedAt: number | null;
  cacheBytes: number;
  errorMessage?: string;
  fromCache?: boolean;
}
