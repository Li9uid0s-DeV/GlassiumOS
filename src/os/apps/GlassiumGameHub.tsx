import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { Icon } from '../Icon';
import { useOS } from '../OSContext';
import { auth, onAuthStateChanged } from '../firebaseService';
import {
  GameRatingSummary,
  getCachedGameRatings,
  fetchGameRatingSummary,
  submitGameVote,
  subscribeUserGameFavorites,
  subscribeUserGameHistory,
  toggleCloudGameFavorite,
  recordGameHistory,
  getLocalGameHistory,
  syncGameCloudSave,
  restoreGameCloudSave,
  deleteGameCloudSave,
  saveGameSessionRecord,
  isRealGameSaveEnvelope,
} from '../cloudSyncService';
import {
  GameCategory,
} from './gameHubCatalog';
import {
  fetchHtmlViaProxyCascade,
} from '../proxyService';
import { backendFetch } from '../backendConfig';
import { gameAudioEngine, GameAudioState } from './gameAudioEngine';
import { GameHubAudioPanel } from './GameHubAudioPanel';
import { GameHubOverlay } from './GameHubOverlay';
import { RuffleIsolatedPlayer } from '../gamehub/RuffleIsolatedPlayer';
import {
  type ExtendedGameHubItem,
  REGISTERED_GAME_ADAPTERS,
  getEffectiveEndpoint,
  getGameSourceAdapter,
  isSourceEnabledInConfig,
  loadMultiSourceCatalogs,
  toUnifiedExtendedGameHubItem,
} from '../gamehub/sourceRegistry';
import {
  unifyGameEntries,
} from '../gamehub/mirrorUnifier';
import {
  type GameHubBlocklist,
  type GameHubSourceConfig,
  addBlockedGameUid,
  addBlockedSourceKey,
  addUnmergedGroupKey,
  clearSourceCache,
  clearUnmergedGroupKeys,
  getAllGameHubCacheStats,
  loadBlocklist,
  loadPreferredMirrors,
  loadSourceConfig,
  loadUnmergedGroupKeys,
  removeBlockedGameUid,
  removeBlockedSourceKey,
  setPreferredMirrorForGame,
  setSourceEnabled,
  setSourceEndpoint,
} from '../gamehub/sourceStorage';
import type {
  GameCatalogSourceId,
  NormalizedGameEntry,
  SourceRuntimeState,
} from '../gamehub/types';

type HubScreen = 'home' | 'catalog' | 'play';
type SidebarFilter = 'All' | 'Recommended' | 'Favorite' | GameCategory;
type SourceFilter = 'All' | GameCatalogSourceId;

const INITIAL_VISIBLE_CARDS = 48;
const VISIBLE_CARDS_STEP = 48;

interface GlassiumGameHubProps {
  activeNativeMode: 'velocity' | 'maze' | '2048' | 'puzzles' | null;
  onLaunchNativeMode: (mode: 'velocity' | 'maze' | '2048' | 'puzzles' | null) => void;
  onReloadNative: () => void;
  initialGameId?: string;
  renderNativeViewport: () => React.ReactNode;
}

const SIDEBAR_ITEMS: Array<{ id: SidebarFilter; label: string; labelJa: string; icon: string }> = [
  { id: 'All', label: 'All Games', labelJa: 'すべて', icon: 'LayoutGrid' },
  { id: 'Recommended', label: 'Recommended', labelJa: 'おすすめ', icon: 'Sparkles' },
  { id: 'Favorite', label: 'Favorite', labelJa: 'お気に入り', icon: 'Heart' },
  { id: 'FPS', label: 'FPS', labelJa: 'FPS', icon: 'Crosshair' },
  { id: 'RPG', label: 'RPG', labelJa: 'RPG', icon: 'Compass' },
  { id: 'Action', label: 'Action', labelJa: 'Action', icon: 'Zap' },
  { id: 'Racing', label: 'Racing', labelJa: 'Racing', icon: 'Gauge' },
  { id: 'Puzzle', label: 'Puzzle', labelJa: 'Puzzle', icon: 'Puzzle' },
  { id: 'Horror', label: 'Horror', labelJa: 'Horror', icon: 'Eye' },
  { id: 'Rhythm', label: 'Rhythm', labelJa: 'Rhythm', icon: 'Music' },
];

const CATEGORY_ICON_MAP: Record<GameCategory, string> = {
  FPS: 'Crosshair',
  RPG: 'Compass',
  Action: 'Zap',
  Racing: 'Gauge',
  Puzzle: 'Puzzle',
  Horror: 'Eye',
  Rhythm: 'Music',
};

const liquidSurface: React.CSSProperties = {
  background: 'linear-gradient(155deg, rgba(16,22,38,0.72), rgba(8,12,24,0.82))',
  backdropFilter: 'blur(26px) saturate(180%)',
  boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.14), 0 18px 42px rgba(0,0,0,0.45)',
};

function isAllowedImageSrc(src: string | undefined, isExternalSource: boolean): boolean {
  if (!src) return false;
  const trimmed = src.trim();
  if (!trimmed) return false;
  if (/^(javascript|vbscript|file):/i.test(trimmed)) return false;
  if (isExternalSource) {
    return /^https:\/\//i.test(trimmed);
  }
  return (
    /^https:\/\//i.test(trimmed) ||
    /^data:image\//i.test(trimmed) ||
    trimmed.startsWith('/') ||
    trimmed.startsWith('./')
  );
}

function getSourceBadgeForEntry(
  entry: NormalizedGameEntry,
  isJa: boolean
): {
  label: string;
  shortLabel: string;
  isExternal: boolean;
  color: string;
} {
  if (entry.sourceId === 'builtin') {
    const sub = entry.builtinOrigin || 'Original';
    return {
      label: isJa ? `内蔵 · ${sub}` : `Builtin · ${sub}`,
      shortLabel: isJa ? '内蔵' : 'Builtin',
      isExternal: false,
      color: '#38bdf8',
    };
  }
  const adapter = getGameSourceAdapter(entry.sourceId);
  const name = adapter?.meta.shortBadge || entry.sourceId.toUpperCase();
  return {
    label: isJa ? `外部 · ${name}` : `EXT · ${name}`,
    shortLabel: name,
    isExternal: true,
    color: adapter?.meta.badgeColor || '#a78bfa',
  };
}

function getSourceBadgeInfo(item: ExtendedGameHubItem, isJa: boolean): {
  label: string;
  isExternal: boolean;
  color: string;
} {
  const b = getSourceBadgeForEntry(item.normalizedEntry, isJa);
  return { label: b.label, isExternal: b.isExternal, color: b.color };
}

function GameCoverImage({
  src,
  title,
  category,
  isExternal = false,
  lazyEntry,
  className = '',
}: {
  src?: string;
  title: string;
  category?: GameCategory;
  isExternal?: boolean;
  lazyEntry?: ExtendedGameHubItem['normalizedEntry'];
  className?: string;
}) {
  const safeSrc = isAllowedImageSrc(src, isExternal) ? src : undefined;
  const [lazySrc, setLazySrc] = useState<string | undefined>(undefined);
  const effectiveSrc = safeSrc || lazySrc;
  const [failed, setFailed] = useState(!effectiveSrc);
  const lazyUid = lazyEntry?.uid;
  const lazySourceId = lazyEntry?.sourceId;

  useEffect(() => {
    setLazySrc(undefined);
    setFailed(!safeSrc);
  }, [safeSrc, lazyUid, title]);

  useEffect(() => {
    if (safeSrc || !lazyEntry || !lazySourceId) return;
    const adapter = getGameSourceAdapter(lazySourceId);
    if (!adapter?.resolveThumbnail) return;
    const controller = new AbortController();
    let active = true;
    void adapter.resolveThumbnail(lazyEntry, { signal: controller.signal }).then((resolved) => {
      if (!active || !resolved) return;
      if (/^(https:\/\/|blob:)/i.test(resolved)) {
        setLazySrc(resolved);
        setFailed(false);
      }
    });
    return () => {
      active = false;
      controller.abort();
    };
  }, [safeSrc, lazyUid, lazySourceId, lazyEntry]);

  if (!effectiveSrc || failed) {
    const iconName = (category && CATEGORY_ICON_MAP[category]) || 'Gamepad2';
    return (
      <div
        className={`flex flex-col items-center justify-center gap-1.5 bg-gradient-to-br from-slate-800 via-indigo-950/90 to-slate-900 text-slate-100 select-none p-3 text-center ${className}`}
      >
        <div className="w-10 h-10 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center text-sky-300">
          <Icon name={iconName} size={20} fluent={false} />
        </div>
        <span className="text-xs font-bold text-white/95 line-clamp-2 max-w-full px-1 leading-snug">
          {title}
        </span>
        {category && (
          <span className="text-[10px] font-medium text-sky-300/80 uppercase tracking-wider">
            {category}
          </span>
        )}
      </div>
    );
  }

  return (
    <img
      src={effectiveSrc}
      alt={title}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}

export function GlassiumGameHub({
  activeNativeMode,
  onLaunchNativeMode,
  onReloadNative,
  initialGameId,
  renderNativeViewport,
}: GlassiumGameHubProps) {
  const {
    language,
    theme,
    resolvedAccentHex,
    resolvedAccentRgb,
    triggerDynamicIsland,
    acquireWakeLock,
    releaseWakeLock,
  } = useOS();
  const isJa = language === 'ja';
  const isLight = theme === 'light';

  // Multi-source adapter state (Step 12-2: builtin + external sources)
  const [sourceConfig, setSourceConfig] = useState<GameHubSourceConfig>(() => loadSourceConfig());
  const [blocklist, setBlocklist] = useState<GameHubBlocklist>(() => loadBlocklist());
  const [entriesBySource, setEntriesBySource] = useState<
    Partial<Record<GameCatalogSourceId, NormalizedGameEntry[]>>
  >({});
  const [sourceStates, setSourceStates] = useState<
    Partial<Record<GameCatalogSourceId, SourceRuntimeState>>
  >({});
  const [sourceManagerOpen, setSourceManagerOpen] = useState(false);
  const [endpointDrafts, setEndpointDrafts] = useState<Partial<Record<GameCatalogSourceId, string>>>({});
  const [catalogReloadTick, setCatalogReloadTick] = useState(0);
  const forceRefreshRef = useRef(false);
  const [cacheVersion, setCacheVersion] = useState(0);
  const [endpointError, setEndpointError] = useState<Partial<Record<GameCatalogSourceId, string>>>({});
  const [visibleCount, setVisibleCount] = useState(INITIAL_VISIBLE_CARDS);

  const [screen, setScreen] = useState<HubScreen>('home');
  const [sidebarFilter, setSidebarFilter] = useState<SidebarFilter>('All');
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDetailGame, setSelectedDetailGame] = useState<ExtendedGameHubItem | null>(null);
  const [activeShotIdx, setActiveShotIdx] = useState(0);

  // Active Playing Game + Multi-Mirror / Adapter Play Target State
  const [playingGame, setPlayingGame] = useState<ExtendedGameHubItem | null>(null);
  const [activeSourceMirrorIdx, setActiveSourceMirrorIdx] = useState(0);
  const [mirrorPickerOpen, setMirrorPickerOpen] = useState(false);
  const [mirrorSwitchBanner, setMirrorSwitchBanner] = useState<{
    sourceLabel: string;
    isAuto: boolean;
  } | null>(null);
  const [unmergedGroupKeys, setUnmergedGroupKeys] = useState<string[]>(() =>
    loadUnmergedGroupKeys()
  );
  const [preferredMirrors, setPreferredMirrors] = useState<Record<string, string>>(() =>
    loadPreferredMirrors()
  );
  const [iframeKey, setIframeKey] = useState(0);
  const [mirrorIdx, setMirrorIdx] = useState(0);
  const [useOsProxy, setUseOsProxy] = useState(false);
  const [proxySrcDoc, setProxySrcDoc] = useState<string | null>(null);
  const [adapterSrcDoc, setAdapterSrcDoc] = useState<string | null>(null);
  const [proxyLoading, setProxyLoading] = useState(false);
  const [probingMirror, setProbingMirror] = useState(false);
  const [verifiedExternalUrl, setVerifiedExternalUrl] = useState<string | null>(null);
  const [launchError, setLaunchError] = useState<string | null>(null);
  const [launchErrorExternalUrl, setLaunchErrorExternalUrl] = useState<string | null>(null);
  const [frameLoaded, setFrameLoaded] = useState(false);
  const [showSlowMirrorHint, setShowSlowMirrorHint] = useState(false);
  const [directFrameNeedsConfirm, setDirectFrameNeedsConfirm] = useState(false);
  const [directFrameSuspiciousFast, setDirectFrameSuspiciousFast] = useState(false);
  const [unityProgress, setUnityProgress] = useState(100);
  const [isUnityLoading, setIsUnityLoading] = useState(false);
  const launchGenRef = useRef(0);
  const probeAbortRef = useRef<AbortController | null>(null);
  const directIframeRef = useRef<HTMLIFrameElement | null>(null);
  const srcDocIframeRef = useRef<HTMLIFrameElement | null>(null);
  const adapterIframeRef = useRef<HTMLIFrameElement | null>(null);
  const hasRealGameSaveRef = useRef<boolean>(false);
  const directMountAtRef = useRef<number>(0);
  const attemptedSourceMirrorsRef = useRef<Set<number>>(new Set());
  const mirrorBannerTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      probeAbortRef.current?.abort();
    };
  }, []);

  // Screen Wake Lock: keep screen awake while actively on the gameplay screen (incl. Flash/Ruffle)
  const isActivelyPlayingGame = screen === 'play' && Boolean(playingGame);
  useEffect(() => {
    if (!isActivelyPlayingGame) return;
    acquireWakeLock('game');
    return () => {
      releaseWakeLock('game');
    };
  }, [isActivelyPlayingGame, acquireWakeLock, releaseWakeLock]);

  // Dismiss direct-iframe verification hint once the user clicks/interacts inside the game frame
  useEffect(() => {
    if (!directFrameNeedsConfirm) return;
    const onWindowBlur = () => {
      if (document.activeElement && document.activeElement === directIframeRef.current) {
        setDirectFrameNeedsConfirm(false);
        setDirectFrameSuspiciousFast(false);
      }
    };
    const autoDismiss = window.setTimeout(() => {
      setDirectFrameNeedsConfirm(false);
    }, 22000);
    window.addEventListener('blur', onWindowBlur);
    return () => {
      window.removeEventListener('blur', onWindowBlur);
      window.clearTimeout(autoDismiss);
    };
  }, [directFrameNeedsConfirm]);

  // Overlay, Audio Panel, Standalone Chat
  const [overlayOpen, setOverlayOpen] = useState(false);
  const [chatOnlyOpen, setChatOnlyOpen] = useState(false);
  const [audioPanelOpen, setAudioPanelOpen] = useState(false);
  const [audioState, setAudioState] = useState<GameAudioState>(() => gameAudioEngine.getState());

  // Cloud State (Auth, Favorites, Ratings, Play History)
  const [authUid, setAuthUid] = useState<string | null>(() => auth.currentUser?.uid || null);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [ratings, setRatings] = useState<Record<string, GameRatingSummary>>(() => getCachedGameRatings());
  const [historyMap, setHistoryMap] = useState(() => getLocalGameHistory());

  // Recording State (MediaRecorder API)
  const [isRecording, setIsRecording] = useState(false);
  const [recordElapsedSec, setRecordElapsedSec] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordChunksRef = useRef<Blob[]>([]);
  const playStartTimeRef = useRef<number>(0);
  const stageRef = useRef<HTMLDivElement>(null);

  // Load all enabled adapters (builtin immediate + external stale-while-revalidate)
  useEffect(() => {
    const controller = new AbortController();
    const force = forceRefreshRef.current;
    forceRefreshRef.current = false;

    void loadMultiSourceCatalogs({
      config: sourceConfig,
      forceRefresh: force,
      signal: controller.signal,
      onUpdate: (snapshot) => {
        if (controller.signal.aborted) return;
        setEntriesBySource(snapshot.entriesBySource);
        setSourceStates(snapshot.states);
        setCacheVersion((v) => v + 1);
      },
    });

    return () => controller.abort();
  }, [sourceConfig, catalogReloadTick]);

  // Listen for custom games registered from Files app
  useEffect(() => {
    const refresh = () => setCatalogReloadTick((t) => t + 1);
    window.addEventListener('glassium:custom-games-updated', refresh);
    return () => window.removeEventListener('glassium:custom-games-updated', refresh);
  }, []);

  // Build unified multi-source catalog (Step 12-4) while honoring source ON/OFF, blocklist & unmerged overrides
  const unificationResult = useMemo(() => {
    const allEnabledEntries: NormalizedGameEntry[] = [];
    for (const adapter of REGISTERED_GAME_ADAPTERS) {
      if (!isSourceEnabledInConfig(adapter, sourceConfig)) continue;
      const list = entriesBySource[adapter.meta.id] || [];
      for (const entry of list) {
        allEnabledEntries.push(entry);
      }
    }
    return unifyGameEntries({
      entries: allEnabledEntries,
      blockedGameUids: blocklist.blockedGameUids,
      blockedSourceKeys: blocklist.blockedSourceKeys,
      unmergedGroupKeys,
    });
  }, [entriesBySource, sourceConfig, blocklist, unmergedGroupKeys]);

  const unificationStats = unificationResult.stats;

  const catalog = useMemo<ExtendedGameHubItem[]>(() => {
    return unificationResult.groups.map(toUnifiedExtendedGameHubItem);
  }, [unificationResult]);

  // Reset staged pagination when search / category / source filter changes
  useEffect(() => {
    setVisibleCount(INITIAL_VISIBLE_CARDS);
  }, [searchQuery, sidebarFilter, sourceFilter]);

  // Reset sourceFilter if selected external source was turned OFF
  useEffect(() => {
    if (sourceFilter === 'All') return;
    const adapter = getGameSourceAdapter(sourceFilter);
    if (adapter && !isSourceEnabledInConfig(adapter, sourceConfig)) {
      setSourceFilter('All');
    }
  }, [sourceConfig, sourceFilter]);

  useEffect(() => gameAudioEngine.subscribe(setAudioState), []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (fbUser) => {
      setAuthUid(fbUser?.uid || null);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    return subscribeUserGameFavorites(authUid, setFavorites);
  }, [authUid]);

  useEffect(() => {
    return subscribeUserGameHistory(authUid, setHistoryMap);
  }, [authUid]);

  // Fetch initial ratings for catalog games (bounded, cached)
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const results = await Promise.all(
        catalog.slice(0, 14).map(async (g) => [g.id, await fetchGameRatingSummary(g.id)] as const)
      );
      if (cancelled) return;
      setRatings((prev) => {
        const next = { ...prev };
        for (const [id, summary] of results) next[id] = summary;
        return next;
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [catalog, authUid]);

  // Recording timer
  useEffect(() => {
    if (!isRecording) {
      setRecordElapsedSec(0);
      return;
    }
    const id = window.setInterval(() => setRecordElapsedSec((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [isRecording]);

  const activeMirrorEntry = useMemo<NormalizedGameEntry | null>(() => {
    if (!playingGame) return null;
    return playingGame.mirrors[activeSourceMirrorIdx] || playingGame.normalizedEntry;
  }, [playingGame, activeSourceMirrorIdx]);

  // Active sub-URL mirror list for the currently selected source mirror
  const activeMirrorList = useMemo(() => {
    if (!activeMirrorEntry || activeMirrorEntry.nativeMode || activeMirrorEntry.htmlContent) return [];
    return activeMirrorEntry.mirrorUrls && activeMirrorEntry.mirrorUrls.length > 0
      ? activeMirrorEntry.mirrorUrls
      : activeMirrorEntry.embedUrl
      ? [activeMirrorEntry.embedUrl]
      : [];
  }, [activeMirrorEntry]);

  const activeExternalUrl =
    activeMirrorList[mirrorIdx] || activeMirrorEntry?.embedUrl || playingGame?.url || '';

  const isSafeCrossOriginGameUrl = useCallback((raw: string | null | undefined): boolean => {
    if (!raw) return false;
    try {
      const parsed = new URL(raw);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
      if (typeof window !== 'undefined' && parsed.origin === window.location.origin) return false;
      return true;
    } catch {
      return false;
    }
  }, []);

  type MirrorProbeOutcome =
    | { status: 'embeddable'; finalUrl: string }
    | { status: 'frame-blocked'; finalUrl: string; reason: string }
    | { status: 'http-error'; statusCode?: number; reason: string }
    | { status: 'unreachable'; reason: string };

  const isRestrictiveFrameAncestors = useCallback((cspRaw: string): boolean => {
    if (!cspRaw) return false;
    const match = cspRaw.match(/frame-ancestors\s+([^;]+)/i);
    if (!match?.[1]) return false;
    const tokens = match[1]
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);
    if (tokens.length === 0) return false;
    if (tokens.includes("'none'")) return true;
    if (tokens.includes('*') || tokens.includes('https:') || tokens.includes('http:')) return false;
    const currentOrigin = typeof window !== 'undefined' ? window.location.origin.toLowerCase() : '';
    if (currentOrigin && tokens.some((t) => t === currentOrigin)) return false;
    return true;
  }, []);

  const isKnownFrameBlockingHost = useCallback((rawUrl: string): boolean => {
    try {
      const host = new URL(rawUrl).hostname.toLowerCase();
      // Explicitly allow well-known static/embed CDNs
      if (
        host.endsWith('.github.io') ||
        host.endsWith('.itch.zone') ||
        host.endsWith('.jsdelivr.net') ||
        host.endsWith('.pages.dev') ||
        host.endsWith('.netlify.app') ||
        host.endsWith('.vercel.app')
      ) {
        return false;
      }
      const blockedExact = new Set([
        'github.com',
        'www.github.com',
        'google.com',
        'www.google.com',
        'accounts.google.com',
        'youtube.com',
        'www.youtube.com',
        'poki.com',
        'www.poki.com',
        'crazygames.com',
        'www.crazygames.com',
        'coolmathgames.com',
        'www.coolmathgames.com',
        'roblox.com',
        'www.roblox.com',
        'discord.com',
        'reddit.com',
        'www.reddit.com',
        'x.com',
        'twitter.com',
        'challenges.cloudflare.com',
      ]);
      return blockedExact.has(host);
    } catch {
      return false;
    }
  }, []);

  // Pre-flight mirror reachability & embeddability probe (never uses no-cors opaque success fallback)
  const probeMirrorUrl = useCallback(
    async (url: string, signal: AbortSignal): Promise<MirrorProbeOutcome> => {
      if (!isSafeCrossOriginGameUrl(url)) {
        return { status: 'unreachable', reason: 'invalid-url' };
      }
      if (isKnownFrameBlockingHost(url)) {
        return { status: 'frame-blocked', finalUrl: url, reason: 'Known XFO/CSP host' };
      }

      try {
        const timeoutSignal = AbortSignal.timeout(5500);
        const combinedSignal =
          typeof AbortSignal.any === 'function' ? AbortSignal.any([signal, timeoutSignal]) : signal;
        const res = await backendFetch(`/api/proxy?url=${encodeURIComponent(url)}&raw=1`, {
          method: 'GET',
          signal: combinedSignal,
        });
        if (!res.ok || res.status >= 400) {
          return { status: 'http-error', statusCode: res.status, reason: `HTTP ${res.status}` };
        }

        const finalUrl = res.headers.get('x-final-url') || url;
        if (isKnownFrameBlockingHost(finalUrl)) {
          return { status: 'frame-blocked', finalUrl, reason: 'Redirected to XFO/CSP host' };
        }

        // Inspect standard & upstream-forwarded XFO/CSP headers (when exposed by backend)
        const xFrame = (
          res.headers.get('x-upstream-x-frame-options') ||
          res.headers.get('x-original-x-frame-options') ||
          res.headers.get('x-frame-options') ||
          ''
        ).toLowerCase();
        if (xFrame.includes('deny') || xFrame.includes('sameorigin')) {
          return { status: 'frame-blocked', finalUrl, reason: `X-Frame-Options: ${xFrame}` };
        }

        const cspHeader =
          res.headers.get('x-upstream-csp') ||
          res.headers.get('x-upstream-content-security-policy') ||
          res.headers.get('content-security-policy') ||
          '';
        if (isRestrictiveFrameAncestors(cspHeader)) {
          return { status: 'frame-blocked', finalUrl, reason: 'CSP frame-ancestors' };
        }

        const ct = (res.headers.get('content-type') || '').toLowerCase();
        if (ct.includes('text/html')) {
          const snippet = (await res.text()).slice(0, 16384);
          const lower = snippet.toLowerCase();
          if (
            lower.includes('<title>404') ||
            lower.includes('page not found') ||
            lower.includes('site not found') ||
            lower.includes("there isn't a github pages site here") ||
            lower.includes('<title>403') ||
            lower.includes('403 forbidden') ||
            lower.includes('deployment_not_found') ||
            (lower.includes('just a moment...') &&
              (lower.includes('cf-browser-verification') || lower.includes('_cf_chl_opt')))
          ) {
            return { status: 'http-error', statusCode: 404, reason: 'Soft 404 / challenge page' };
          }

          // Detect <meta http-equiv="Content-Security-Policy" content="...frame-ancestors...">
          const metaCspRegex =
            /<meta[^>]+http-equiv=["']?content-security-policy["']?[^>]+content=["']([^"']+)["']|<meta[^>]+content=["']([^"']+)["'][^>]+http-equiv=["']?content-security-policy["']?/gi;
          let metaMatch: RegExpExecArray | null;
          while ((metaMatch = metaCspRegex.exec(snippet)) !== null) {
            const metaContent = metaMatch[1] || metaMatch[2] || '';
            if (isRestrictiveFrameAncestors(metaContent)) {
              return { status: 'frame-blocked', finalUrl, reason: 'Meta CSP frame-ancestors' };
            }
          }

          // Detect classic JS frame-busters that break direct iframe embedding
          const hasJsFrameBuster =
            /(?:window\.)?top\.location\s*(?:=|\.\s*replace\s*\()/i.test(snippet) &&
            /(?:window\.)?(?:top|parent)\s*!==?\s*(?:window\.)?self|(?:window\.)?self\s*!==?\s*(?:window\.)?(?:top|parent)/i.test(
              snippet
            );
          if (hasJsFrameBuster) {
            return { status: 'frame-blocked', finalUrl, reason: 'JS frame-buster detected' };
          }
        }

        return { status: 'embeddable', finalUrl };
      } catch {
        // Never fall back to mode: 'no-cors' returning true (opaque responses mask 404/XFO/CSP)
        return {
          status: 'unreachable',
          reason: signal.aborted ? 'aborted' : 'probe-network-error',
        };
      }
    },
    [isKnownFrameBlockingHost, isRestrictiveFrameAncestors, isSafeCrossOriginGameUrl]
  );

  // Activate GlassiumOS Isolated Proxy Fallback (always renders via opaque srcDoc without allow-same-origin)
  const activateOsProxyFallback = useCallback(
    async (targetUrl: string, gameTitle: string, gen?: number, noticeJa?: string, noticeEn?: string) => {
      if (!targetUrl || targetUrl.startsWith('native://') || targetUrl.startsWith('local://')) return;
      const expectedGen = gen ?? launchGenRef.current;
      setUseOsProxy(true);
      setProbingMirror(false);
      setVerifiedExternalUrl(null);
      setDirectFrameNeedsConfirm(false);
      setDirectFrameSuspiciousFast(false);
      setLaunchError(null);
      setProxyLoading(true);
      setProxySrcDoc(null);
      setFrameLoaded(false);
      try {
        const res = await fetchHtmlViaProxyCascade(targetUrl, 'auto');
        if (expectedGen !== launchGenRef.current) return;
        if (!res.html || res.html.trim().length < 40) {
          throw new Error('Empty proxy response');
        }
        const rawBase = res.finalUrl || targetUrl;
        const safeBaseHref = rawBase
          .replace(/&/g, '&amp;')
          .replace(/"/g, '&quot;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;');
        const injected = res.html.includes('<base ')
          ? res.html
          : res.html.replace(/<head([^>]*)>/i, `<head$1><base href="${safeBaseHref}">`);
        setProxySrcDoc(injected);
        setIframeKey((k) => k + 1);
        triggerDynamicIsland(
          isJa
            ? noticeJa || '隔離リレープロキシへ切替完了'
            : noticeEn || 'Isolated Relay Proxy Active',
          gameTitle,
          'Globe'
        );
      } catch {
        if (expectedGen !== launchGenRef.current) return;
        setLaunchError(
          isJa
            ? 'すべてのミラーおよび隔離プロキシからの読み込みに失敗しました。回線状況を確認するか、別のミラー・新しいタブで開くをお試しください。'
            : 'Failed to load this game across all mirrors and isolated proxy. Check your connection or try opening it in a new tab.'
        );
      } finally {
        if (expectedGen === launchGenRef.current) {
          setProxyLoading(false);
        }
      }
    },
    [isJa, triggerDynamicIsland]
  );

  // Probe mirrors sequentially starting from startIdx before mounting an external iframe
  const probeAndMountMirror = useCallback(
    async (game: ExtendedGameHubItem, mirrors: string[], startIdx: number, gen: number) => {
      probeAbortRef.current?.abort();
      const controller = new AbortController();
      probeAbortRef.current = controller;

      setProbingMirror(true);
      setLaunchError(null);
      setVerifiedExternalUrl(null);
      setDirectFrameNeedsConfirm(false);
      setDirectFrameSuspiciousFast(false);
      setUseOsProxy(false);
      setProxySrcDoc(null);
      setFrameLoaded(false);
      setShowSlowMirrorHint(false);

      let firstFrameBlockedUrl: string | null = null;
      let frameBlockedReason = '';
      let hardHttpErrorCount = 0;
      const checkedCount = Math.max(0, mirrors.length - startIdx);

      for (let idx = startIdx; idx < mirrors.length; idx++) {
        if (gen !== launchGenRef.current || controller.signal.aborted) return;
        setMirrorIdx(idx);
        const candidateUrl = mirrors[idx];
        const outcome = await probeMirrorUrl(candidateUrl, controller.signal);
        if (gen !== launchGenRef.current || controller.signal.aborted) return;

        if (outcome.status === 'embeddable') {
          setProbingMirror(false);
          directMountAtRef.current = performance.now();
          setDirectFrameNeedsConfirm(true);
          setDirectFrameSuspiciousFast(false);
          setVerifiedExternalUrl(candidateUrl);
          setIframeKey((k) => k + 1);
          if (idx > startIdx) {
            triggerDynamicIsland(
              isJa ? `ミラー ${idx + 1} へ自動切替` : `Auto-switched to Mirror ${idx + 1}`,
              game.title,
              'RefreshCw'
            );
          }
          return;
        }

        if (outcome.status === 'frame-blocked') {
          if (!firstFrameBlockedUrl) {
            firstFrameBlockedUrl = outcome.finalUrl || candidateUrl;
            frameBlockedReason = outcome.reason;
          }
        } else if (outcome.status === 'http-error') {
          hardHttpErrorCount += 1;
        }
      }

      if (gen !== launchGenRef.current || controller.signal.aborted) return;
      setProbingMirror(false);

      if (firstFrameBlockedUrl) {
        void activateOsProxyFallback(
          firstFrameBlockedUrl,
          game.title,
          gen,
          `フレーム拒否 (${frameBlockedReason}) を検知・隔離プロキシへ切替`,
          `Frame block (${frameBlockedReason}) — switched to isolated proxy`
        );
        return;
      }

      if (checkedCount > 0 && hardHttpErrorCount === checkedCount) {
        setLaunchError(
          isJa
            ? '全ミラーで 404 / アクセス拒否が返されました。ミラーが終了している可能性があります。新しいタブで開くか、隔離プロキシ再試行をお試しください。'
            : 'All mirrors returned HTTP 404 or access errors. Try opening in a new tab or retrying via isolated OS proxy.'
        );
        return;
      }

      // Remaining unreachable/network-error cases -> try isolated OS proxy cascade
      void activateOsProxyFallback(mirrors[0] || game.url, game.title, gen);
    },
    [activateOsProxyFallback, isJa, probeMirrorUrl, triggerDynamicIsland]
  );

  const showMirrorSwitchToast = useCallback(
    (sourceLabel: string, gameTitle: string, isAuto: boolean) => {
      if (mirrorBannerTimerRef.current) {
        window.clearTimeout(mirrorBannerTimerRef.current);
      }
      setMirrorSwitchBanner({ sourceLabel, isAuto });
      mirrorBannerTimerRef.current = window.setTimeout(() => {
        setMirrorSwitchBanner(null);
      }, 4800);
      triggerDynamicIsland(
        isJa
          ? `Mirrorを切り替えました（${sourceLabel}）`
          : `Switched Mirror (${sourceLabel})`,
        gameTitle,
        'RefreshCw'
      );
    },
    [isJa, triggerDynamicIsland]
  );

  // Launch a specific source mirror index within a unified game card, with cross-source auto-failover
  const launchSourceMirrorRef = useRef<
    (
      game: ExtendedGameHubItem,
      sourceMirrorIdx: number,
      gen: number,
      opts?: { isAutoFailover?: boolean; persistChoice?: boolean }
    ) => Promise<void>
  >(async () => {});

  const launchSourceMirror = useCallback(
    async (
      game: ExtendedGameHubItem,
      sourceMirrorIdx: number,
      gen: number,
      opts?: { isAutoFailover?: boolean; persistChoice?: boolean }
    ) => {
      const mirrors = game.mirrors.length > 0 ? game.mirrors : [game.normalizedEntry];
      const clampedIdx = Math.max(0, Math.min(sourceMirrorIdx, mirrors.length - 1));
      const entry = mirrors[clampedIdx];
      if (!entry) return;

      attemptedSourceMirrorsRef.current.add(clampedIdx);
      setActiveSourceMirrorIdx(clampedIdx);
      setMirrorPickerOpen(false);
      setMirrorIdx(0);
      setUseOsProxy(false);
      setProxySrcDoc(null);
      setAdapterSrcDoc(null);
      setProxyLoading(false);
      setProbingMirror(false);
      setVerifiedExternalUrl(null);
      setDirectFrameNeedsConfirm(false);
      setDirectFrameSuspiciousFast(false);
      setLaunchError(null);
      setLaunchErrorExternalUrl(null);
      setFrameLoaded(
        Boolean(entry.nativeMode || entry.htmlContent || (entry.playMode === 'ruffle-swf' && entry.swfUrl))
      );
      setShowSlowMirrorHint(false);
      setIframeKey((k) => k + 1);

      const badge = getSourceBadgeForEntry(entry, isJa);
      if (opts?.isAutoFailover) {
        showMirrorSwitchToast(badge.shortLabel, game.title, true);
      }
      if (opts?.persistChoice) {
        setPreferredMirrors(setPreferredMirrorForGame(game.unificationGroupKey, entry.uid));
      }

      if (entry.nativeMode) {
        onLaunchNativeMode(entry.nativeMode);
        return;
      }
      onLaunchNativeMode(null);

      if (entry.htmlContent) {
        return;
      }

      if (entry.playMode === 'ruffle-swf' && entry.swfUrl) {
        // RuffleIsolatedPlayer handles Click-to-Play lazy loading & lightweight SWF reachability check
        return;
      }

      const tryNextSourceMirror = (): boolean => {
        if (gen !== launchGenRef.current) return false;
        for (let i = 0; i < mirrors.length; i++) {
          if (!attemptedSourceMirrorsRef.current.has(i)) {
            void launchSourceMirrorRef.current(game, i, gen, { isAutoFailover: true });
            return true;
          }
        }
        return false;
      };

      // External multi-source adapter playback (strictly sandbox="allow-scripts ...", never SW proxy)
      if (entry.sourceId !== 'builtin') {
        const adapter = getGameSourceAdapter(entry.sourceId);
        const controller = new AbortController();
        probeAbortRef.current = controller;
        setProbingMirror(true);

        if (adapter?.resolvePlayTarget) {
          const endpoint = getEffectiveEndpoint(adapter, sourceConfig);
          const resolved = await adapter.resolvePlayTarget(entry, {
            endpoint,
            signal: controller.signal,
          });
          if (gen !== launchGenRef.current || controller.signal.aborted) return;

          if (resolved.kind === 'error') {
            setProbingMirror(false);
            if (tryNextSourceMirror()) return;
            setLaunchError(isJa ? resolved.reasonJa : resolved.reason);
            setLaunchErrorExternalUrl(resolved.openExternalUrl || entry.embedUrl || null);
          } else if (resolved.kind === 'srcdoc') {
            setProbingMirror(false);
            setAdapterSrcDoc(resolved.html);
            setIframeKey((k) => k + 1);
          } else if (resolved.kind === 'iframe-url') {
            // Probe external URL for X-Frame-Options / CSP frame-ancestors / JS frame-busters / HTTP 404 before mounting
            const probeOutcome = await probeMirrorUrl(resolved.url, controller.signal);
            if (gen !== launchGenRef.current || controller.signal.aborted) return;
            setProbingMirror(false);

            if (probeOutcome.status === 'frame-blocked') {
              if (tryNextSourceMirror()) return;
              setLaunchError(
                isJa
                  ? `配信先が埋め込みを拒否しました（${probeOutcome.reason}）。別ミラーを選ぶか、新しいタブで開いてください。`
                  : `Game host blocked iframe embedding (${probeOutcome.reason}). Try another mirror or open in a new tab.`
              );
              setLaunchErrorExternalUrl(probeOutcome.finalUrl || resolved.url);
              return;
            }
            if (probeOutcome.status === 'http-error') {
              if (tryNextSourceMirror()) return;
              setLaunchError(
                isJa
                  ? `配信先からエラー応答が返りました（${probeOutcome.reason}）。別ミラーを選ぶか、新しいタブで開いてください。`
                  : `Game host returned an error (${probeOutcome.reason}). Try another mirror or open in a new tab.`
              );
              setLaunchErrorExternalUrl(resolved.url);
              return;
            }

            const matchedMirrorIdx = entry.mirrorUrls
              ? entry.mirrorUrls.indexOf(resolved.url)
              : -1;
            if (matchedMirrorIdx >= 0) {
              setMirrorIdx(matchedMirrorIdx);
            }
            directMountAtRef.current = performance.now();
            setDirectFrameNeedsConfirm(
              probeOutcome.status !== 'embeddable' || !resolved.reachabilityChecked
            );
            setVerifiedExternalUrl(resolved.url);
            setIframeKey((k) => k + 1);
          }
        } else {
          if (entry.embedUrl && isSafeCrossOriginGameUrl(entry.embedUrl)) {
            const probeOutcome = await probeMirrorUrl(entry.embedUrl, controller.signal);
            if (gen !== launchGenRef.current || controller.signal.aborted) return;
            setProbingMirror(false);

            if (probeOutcome.status === 'frame-blocked' || probeOutcome.status === 'http-error') {
              if (tryNextSourceMirror()) return;
              setLaunchError(
                isJa
                  ? `配信先の埋め込みまたは取得に失敗しました（${probeOutcome.reason}）。別ミラーまたは新しいタブで開いてください。`
                  : `Failed to embed or reach game host (${probeOutcome.reason}). Try another mirror or open in a new tab.`
              );
              setLaunchErrorExternalUrl(entry.embedUrl);
              return;
            }

            directMountAtRef.current = performance.now();
            setDirectFrameNeedsConfirm(probeOutcome.status !== 'embeddable');
            setVerifiedExternalUrl(entry.embedUrl);
            setIframeKey((k) => k + 1);
          } else {
            setProbingMirror(false);
            if (!tryNextSourceMirror()) {
              setLaunchError(
                isJa
                  ? 'この外部ゲームの配信URLが無効です。'
                  : 'This external game does not have a valid HTTPS embed URL.'
              );
            }
          }
        }
      } else {
        // Builtin external mirrors (existing 3kh0 / Fancade path)
        const subMirrors =
          entry.mirrorUrls && entry.mirrorUrls.length > 0
            ? entry.mirrorUrls
            : entry.embedUrl
            ? [entry.embedUrl]
            : [];
        if (subMirrors.length === 0) {
          if (!tryNextSourceMirror()) {
            setLaunchError(
              isJa ? '有効なゲームURLが見つかりませんでした。' : 'No valid game URL found.'
            );
          }
          return;
        }
        void probeAndMountMirror(game, subMirrors, 0, gen);
      }
    },
    [
      isJa,
      isSafeCrossOriginGameUrl,
      onLaunchNativeMode,
      probeAndMountMirror,
      probeMirrorUrl,
      showMirrorSwitchToast,
      sourceConfig,
    ]
  );

  launchSourceMirrorRef.current = launchSourceMirror;

  const handleSelectMirror = useCallback(
    (sourceMirrorIdx: number) => {
      if (!playingGame) return;
      const gen = ++launchGenRef.current;
      probeAbortRef.current?.abort();
      attemptedSourceMirrorsRef.current = new Set([sourceMirrorIdx]);
      const entry = playingGame.mirrors[sourceMirrorIdx];
      if (entry) {
        const badge = getSourceBadgeForEntry(entry, isJa);
        showMirrorSwitchToast(badge.shortLabel, playingGame.title, false);
      }
      void launchSourceMirror(playingGame, sourceMirrorIdx, gen, { persistChoice: true });
    },
    [isJa, launchSourceMirror, playingGame, showMirrorSwitchToast]
  );

  // Advance to next mirror (sub-URL or next unified source mirror) automatically / manually
  const switchToNextMirrorOrProxy = useCallback(
    (isAuto = false) => {
      if (!playingGame) return;
      const gen = ++launchGenRef.current;
      probeAbortRef.current?.abort();
      setDirectFrameNeedsConfirm(false);
      setDirectFrameSuspiciousFast(false);

      const currentEntry = playingGame.mirrors[activeSourceMirrorIdx] || playingGame.normalizedEntry;
      const hasMoreUnifiedMirrors = playingGame.mirrors.length > 1;

      // External multi-source adapters NEVER fall back to generic OS /api/proxy (Step 12 security boundary)
      if (currentEntry.sourceId !== 'builtin') {
        const nextSubIdx = mirrorIdx + 1;
        if (activeMirrorList.length > 1 && nextSubIdx < activeMirrorList.length) {
          const nextUrl = activeMirrorList[nextSubIdx];
          if (nextUrl && isSafeCrossOriginGameUrl(nextUrl)) {
            setMirrorIdx(nextSubIdx);
            setLaunchError(null);
            setFrameLoaded(false);
            directMountAtRef.current = performance.now();
            setDirectFrameNeedsConfirm(true);
            setVerifiedExternalUrl(nextUrl);
            setIframeKey((k) => k + 1);
            const badge = getSourceBadgeForEntry(currentEntry, isJa);
            showMirrorSwitchToast(`${badge.shortLabel} #${nextSubIdx + 1}`, playingGame.title, isAuto);
            return;
          }
        }

        // Sub-mirrors exhausted -> automatically or manually fail over to next unified source mirror!
        if (hasMoreUnifiedMirrors) {
          if (isAuto) {
            for (let i = 0; i < playingGame.mirrors.length; i++) {
              if (!attemptedSourceMirrorsRef.current.has(i)) {
                void launchSourceMirror(playingGame, i, gen, { isAutoFailover: true });
                return;
              }
            }
          } else {
            const nextSourceIdx = (activeSourceMirrorIdx + 1) % playingGame.mirrors.length;
            const nextEntry = playingGame.mirrors[nextSourceIdx];
            if (nextEntry) {
              const badge = getSourceBadgeForEntry(nextEntry, isJa);
              showMirrorSwitchToast(badge.shortLabel, playingGame.title, false);
            }
            void launchSourceMirror(playingGame, nextSourceIdx, gen, { persistChoice: true });
            return;
          }
        }

        if (isAuto) {
          setLaunchError(
            isJa
              ? `利用可能な全 Mirror（${playingGame.mirrors.length}件）で読み込みに失敗しました。再試行するか、外部タブで開いてください。`
              : `All ${playingGame.mirrors.length} available mirror(s) failed or timed out. Retry or open externally.`
          );
          setLaunchErrorExternalUrl(verifiedExternalUrl || currentEntry.embedUrl || null);
        } else {
          setIframeKey((k) => k + 1);
          setFrameLoaded(false);
        }
        return;
      }

      // Builtin mirror failover: try remaining builtin sub-mirrors -> then unified external mirrors -> then OS Proxy
      if (!useOsProxy && mirrorIdx + 1 < activeMirrorList.length) {
        const nextIdx = mirrorIdx + 1;
        if (isAuto) {
          showMirrorSwitchToast(isJa ? `内蔵 #${nextIdx + 1}` : `Builtin #${nextIdx + 1}`, playingGame.title, true);
        }
        void probeAndMountMirror(playingGame, activeMirrorList, nextIdx, gen);
      } else if (hasMoreUnifiedMirrors) {
        for (let i = 0; i < playingGame.mirrors.length; i++) {
          if (!attemptedSourceMirrorsRef.current.has(i)) {
            void launchSourceMirror(playingGame, i, gen, { isAutoFailover: isAuto });
            return;
          }
        }
        if (!useOsProxy && activeMirrorList[0]) {
          void activateOsProxyFallback(activeMirrorList[0], playingGame.title, gen);
        } else {
          setLaunchError(
            isJa
              ? '全 Mirror の読み込みに失敗しました。再試行するか、別の Mirror を選択してください。'
              : 'All mirrors failed to load. Please retry or select another mirror.'
          );
        }
      } else if (!useOsProxy && activeMirrorList[0]) {
        void activateOsProxyFallback(activeMirrorList[0], playingGame.title, gen);
      } else if (isAuto) {
        setProxyLoading(false);
        setLaunchError(
          isJa
            ? 'OSプロキシ経由での読み込みがタイムアウトしました。再試行するか、新しいタブで開いてください。'
            : 'Loading via OS Proxy timed out. Please retry or open the game in a new tab.'
        );
      } else if (activeMirrorList.length > 0) {
        void probeAndMountMirror(playingGame, activeMirrorList, 0, gen);
      }
    },
    [
      activateOsProxyFallback,
      activeMirrorList,
      activeSourceMirrorIdx,
      isJa,
      isSafeCrossOriginGameUrl,
      launchSourceMirror,
      mirrorIdx,
      playingGame,
      probeAndMountMirror,
      showMirrorSwitchToast,
      useOsProxy,
      verifiedExternalUrl,
    ]
  );

  const handleDirectIframeLoad = useCallback(() => {
    const el = directIframeRef.current;
    const elapsedMs = directMountAtRef.current > 0 ? performance.now() - directMountAtRef.current : 9999;

    // Detect blank / same-origin error document (accessible contentDocument without game markup)
    if (el) {
      try {
        const doc = el.contentDocument;
        if (doc) {
          const href = doc.location?.href || '';
          const hasPlayableNode = Boolean(doc.querySelector('canvas, script, iframe, embed, object, svg'));
          const textLen = (doc.body?.innerText || '').trim().length;
          if (href === 'about:blank' || (!hasPlayableNode && textLen < 20)) {
            switchToNextMirrorOrProxy(true);
            return;
          }
        }
      } catch {
        // Expected SecurityError for loaded cross-origin game (or browser XFO error page)
      }
    }

    setFrameLoaded(true);
    setShowSlowMirrorHint(false);
    setDirectFrameNeedsConfirm(true);
    setDirectFrameSuspiciousFast(elapsedMs < 240);
  }, [switchToNextMirrorOrProxy]);

  // Watchdog: active for BOTH direct mirrors and OS Proxy mode so dead loads never hang silently
  useEffect(() => {
    if (
      screen !== 'play' ||
      !playingGame ||
      playingGame.nativeMode ||
      playingGame.htmlContent ||
      frameLoaded ||
      probingMirror ||
      launchError
    ) {
      setShowSlowMirrorHint(false);
      return;
    }
    const hintTimer = window.setTimeout(() => setShowSlowMirrorHint(true), 4500);
    const failoverTimer = window.setTimeout(() => {
      switchToNextMirrorOrProxy(true);
    }, 11500);
    return () => {
      window.clearTimeout(hintTimer);
      window.clearTimeout(failoverTimer);
    };
  }, [
    screen,
    playingGame,
    frameLoaded,
    probingMirror,
    launchError,
    mirrorIdx,
    useOsProxy,
    iframeKey,
    switchToNextMirrorOrProxy,
  ]);

  // Launch game handler (supports unified multi-source mirrors, saved preferred mirror & auto-failover)
  const launchGame = useCallback(
    async (game: ExtendedGameHubItem, forcedMirrorIdx?: number) => {
      const gen = ++launchGenRef.current;
      probeAbortRef.current?.abort();
      attemptedSourceMirrorsRef.current = new Set();

      setSelectedDetailGame(null);
      setPlayingGame(game);
      setScreen('play');
      setOverlayOpen(false);
      setChatOnlyOpen(false);
      setAudioPanelOpen(false);
      setMirrorPickerOpen(false);
      setMirrorSwitchBanner(null);
      playStartTimeRef.current = Date.now();

      // Determine starting mirror: explicit user pick -> remembered preference -> priority #0
      let startIdx = 0;
      if (typeof forcedMirrorIdx === 'number' && forcedMirrorIdx >= 0 && forcedMirrorIdx < game.mirrors.length) {
        startIdx = forcedMirrorIdx;
      } else {
        const savedUid = preferredMirrors[game.unificationGroupKey];
        if (savedUid) {
          const foundIdx = game.mirrors.findIndex((m) => m.uid === savedUid);
          if (foundIdx >= 0) startIdx = foundIdx;
        }
      }

      const startEntry = game.mirrors[startIdx] || game.normalizedEntry;
      if (startEntry.engineType === 'Unity') {
        setIsUnityLoading(true);
        setUnityProgress(8);
        const steps = [28, 54, 79, 94, 100];
        steps.forEach((pct, i) => {
          window.setTimeout(() => {
            setUnityProgress(pct);
            if (pct === 100) {
              window.setTimeout(() => setIsUnityLoading(false), 180);
            }
          }, 180 * (i + 1));
        });
      } else {
        setIsUnityLoading(false);
        setUnityProgress(100);
      }

      await launchSourceMirror(game, startIdx, gen, {
        persistChoice: typeof forcedMirrorIdx === 'number',
      });

      void recordGameHistory(game.id, game.title, 0, true).then(() => setHistoryMap(getLocalGameHistory()));
      hasRealGameSaveRef.current = false;
      const restored = await restoreGameCloudSave(game.id);
      if (restored) {
        if (isRealGameSaveEnvelope(restored)) {
          hasRealGameSaveRef.current = true;
          triggerDynamicIsland(
            isJa
              ? restored.kind === 'flash-so'
                ? 'Flashセーブデータを復元しました'
                : 'ゲームセーブを復元しました'
              : restored.kind === 'flash-so'
              ? 'Flash Save Restored'
              : 'Game Save Restored',
            game.title,
            'Cloud'
          );
        } else {
          triggerDynamicIsland(
            isJa
              ? '前回のプレイ記録を読み込みました（実セーブデータではありません）'
              : 'Last play record loaded (not a real game save)',
            game.title,
            'History'
          );
        }
      }
    },
    [isJa, launchSourceMirror, preferredMirrors, triggerDynamicIsland]
  );

  // Auto-launch if payload passed a specific gameId
  useEffect(() => {
    if (!initialGameId) return;
    const match = catalog.find(
      (g) => g.id === initialGameId || g.nativeMode === initialGameId
    );
    if (match) {
      void launchGame(match);
    }
  }, [initialGameId, catalog, launchGame]);

  const exitGameplay = useCallback(() => {
    launchGenRef.current += 1;
    probeAbortRef.current?.abort();
    setDirectFrameNeedsConfirm(false);
    setDirectFrameSuspiciousFast(false);
    if (playingGame && playStartTimeRef.current > 0) {
      const elapsedSec = Math.max(1, Math.round((Date.now() - playStartTimeRef.current) / 1000));
      void recordGameHistory(playingGame.id, playingGame.title, elapsedSec, false).then(() =>
        setHistoryMap(getLocalGameHistory())
      );
      // Only write a play session record when the game does NOT already have a real save payload
      if (!hasRealGameSaveRef.current) {
        void saveGameSessionRecord(playingGame.id, elapsedSec);
      }
    }
    if (mirrorBannerTimerRef.current) {
      window.clearTimeout(mirrorBannerTimerRef.current);
      mirrorBannerTimerRef.current = null;
    }
    onLaunchNativeMode(null);
    setPlayingGame(null);
    setActiveSourceMirrorIdx(0);
    setMirrorPickerOpen(false);
    setMirrorSwitchBanner(null);
    setOverlayOpen(false);
    setChatOnlyOpen(false);
    setAudioPanelOpen(false);
    setScreen('home');
  }, [onLaunchNativeMode, playingGame]);

  useEffect(() => {
    return () => {
      if (mirrorBannerTimerRef.current) {
        window.clearTimeout(mirrorBannerTimerRef.current);
        mirrorBannerTimerRef.current = null;
      }
    };
  }, []);

  // Real postMessage Save API for own / compatible HTML5 games (never grants allow-same-origin)
  useEffect(() => {
    if (screen !== 'play' || !playingGame) return;
    const gameId = playingGame.id;
    const gameTitle = playingGame.title;

    const onSaveMessage = (event: MessageEvent) => {
      const msg = event.data;
      if (!msg || typeof msg !== 'object') return;
      const type = (msg as { type?: unknown }).type;
      if (
        type !== 'glassium:save-write' &&
        type !== 'glassium:save-load' &&
        type !== 'glassium:save-delete'
      ) {
        return;
      }

      const activeWindows = [
        srcDocIframeRef.current?.contentWindow,
        adapterIframeRef.current?.contentWindow,
        directIframeRef.current?.contentWindow,
      ].filter(Boolean) as Window[];

      if (!event.source || !activeWindows.includes(event.source as Window)) {
        return;
      }

      const replyTarget = event.source as Window;
      const requestId = (msg as { requestId?: unknown }).requestId;
      const reply = (payload: Record<string, unknown>) => {
        try {
          replyTarget.postMessage(
            {
              type: 'glassium:save-result',
              requestId,
              op: type,
              ...payload,
            },
            '*'
          );
        } catch {
          // ignore closed frame
        }
      };

      if (type === 'glassium:save-load') {
        void restoreGameCloudSave(gameId).then((raw) => {
          if (raw && isRealGameSaveEnvelope(raw) && raw.kind === 'game-save') {
            hasRealGameSaveRef.current = true;
            reply({ ok: true, data: raw.data, updatedAt: raw.updatedAt });
          } else {
            reply({ ok: true, data: null });
          }
        });
        return;
      }

      if (type === 'glassium:save-delete') {
        void deleteGameCloudSave(gameId).then((res) => {
          hasRealGameSaveRef.current = false;
          reply({ ok: res.ok, deletedCloud: res.deletedCloud });
        });
        return;
      }

      if (type === 'glassium:save-write') {
        const data = (msg as { data?: unknown }).data;
        if (!data || typeof data !== 'object' || Array.isArray(data)) {
          reply({
            ok: false,
            errorCode: 'invalid-payload',
            message: 'data must be a plain JSON object.',
          });
          return;
        }
        const now = Date.now();
        void syncGameCloudSave(gameId, {
          __glassiumSaveVersion: 1,
          kind: 'game-save',
          data: data as Record<string, unknown>,
          updatedAt: now,
        }).then((res) => {
          if (res.ok) {
            hasRealGameSaveRef.current = true;
            triggerDynamicIsland(
              isJa
                ? res.storedCloud
                  ? 'ゲームセーブをクラウド保存しました'
                  : 'ゲームセーブを端末に保存しました'
                : res.storedCloud
                ? 'Game Save Synced to Cloud'
                : 'Game Save Stored Locally',
              gameTitle,
              'Save'
            );
          } else {
            triggerDynamicIsland(
              isJa ? res.message || 'セーブ上限超過のため保存できません' : res.message || 'Save rejected',
              gameTitle,
              'AlertTriangle'
            );
          }
          reply({ ...res });
        });
      }
    };

    window.addEventListener('message', onSaveMessage);
    return () => window.removeEventListener('message', onSaveMessage);
  }, [screen, playingGame, isJa, triggerDynamicIsland]);

  // Keyboard shortcut: Shift+Tab toggles In-Game Overlay while playing
  useEffect(() => {
    if (screen !== 'play') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.shiftKey && e.key === 'Tab') {
        e.preventDefault();
        setOverlayOpen((prev) => !prev);
        setChatOnlyOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [screen]);

  const handleToggleFav = async (gameId: string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    const currently = favorites.includes(gameId);
    const next = await toggleCloudGameFavorite(gameId, currently);
    setFavorites((prev) => (next ? Array.from(new Set([...prev, gameId])) : prev.filter((x) => x !== gameId)));
  };

  const handleVote = async (gameId: string, score: number) => {
    if (!authUid) {
      triggerDynamicIsland(
        isJa ? 'ログインが必要です' : 'Sign In Required',
        isJa ? '星評価を投稿するにはアカウントへログインしてください' : 'Sign in to submit your game rating',
        'Star'
      );
      return;
    }
    const summary = await submitGameVote(gameId, score);
    setRatings((prev) => ({ ...prev, [gameId]: summary }));
    triggerDynamicIsland(isJa ? '評価を保存しました' : 'Rating Saved', `★ ${score}.0`, 'Star');
  };

  // Screenshot PNG Capture
  const handleCaptureScreenshot = () => {
    const canvas = stageRef.current?.querySelector('canvas');
    let dataUrl = '';
    if (canvas) {
      try {
        dataUrl = canvas.toDataURL('image/png');
      } catch {
        dataUrl = '';
      }
    }
    if (!dataUrl) {
      const fallback = document.createElement('canvas');
      fallback.width = 1280;
      fallback.height = 720;
      const ctx = fallback.getContext('2d');
      if (ctx) {
        const g = ctx.createLinearGradient(0, 0, 1280, 720);
        g.addColorStop(0, '#070b17');
        g.addColorStop(1, '#12203b');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, 1280, 720);
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 42px system-ui';
        ctx.fillText(playingGame?.title || 'GlassiumOS Game Hub', 64, 120);
        ctx.fillStyle = 'rgba(255,255,255,0.65)';
        ctx.font = '20px monospace';
        ctx.fillText(`Captured ${new Date().toLocaleString()}`, 64, 165);
        dataUrl = fallback.toDataURL('image/png');
      }
    }
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `${playingGame?.id || 'game'}_${Date.now()}.png`;
    a.click();
    triggerDynamicIsland(isJa ? 'スクリーンショットを保存しました' : 'Screenshot Saved', 'PNG Export', 'Camera');
  };

  // MediaRecorder Screen/Canvas Recording
  const handleToggleRecord = async () => {
    if (isRecording && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      return;
    }
    try {
      let stream: MediaStream | null = null;
      const canvas = stageRef.current?.querySelector('canvas') as (HTMLCanvasElement & { captureStream?: (fps?: number) => MediaStream }) | null;
      if (canvas?.captureStream) {
        stream = canvas.captureStream(30);
      } else if (navigator.mediaDevices?.getDisplayMedia) {
        stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      }
      if (!stream) {
        triggerDynamicIsland(isJa ? '録画を開始できませんでした' : 'Recording Unavailable', 'MediaRecorder', 'Video');
        return;
      }
      const recorder = new MediaRecorder(stream, { mimeType: MediaRecorder.isTypeSupported('video/webm') ? 'video/webm' : undefined });
      recordChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) recordChunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        const blob = new Blob(recordChunksRef.current, { type: 'video/webm' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${playingGame?.id || 'gameplay'}_${Date.now()}.webm`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
        stream?.getTracks().forEach((t) => t.stop());
        triggerDynamicIsland(isJa ? '録画を保存しました' : 'Recording Saved', 'WebM Export', 'Video');
      };
      recorder.start();
      mediaRecorderRef.current = recorder;
      setIsRecording(true);
    } catch {
      setIsRecording(false);
    }
  };

  // Recommended items for 3-column infinite marquee
  const recommendedGames = useMemo(() => {
    const rec = catalog.filter((g) => g.isRecommended);
    return rec.length >= 3 ? rec : catalog;
  }, [catalog]);

  const marqueeCols = useMemo(() => {
    const c0: ExtendedGameHubItem[] = [];
    const c1: ExtendedGameHubItem[] = [];
    const c2: ExtendedGameHubItem[] = [];
    recommendedGames.slice(0, 30).forEach((g, idx) => {
      if (idx % 3 === 0) c0.push(g);
      else if (idx % 3 === 1) c1.push(g);
      else c2.push(g);
    });
    const pad = (arr: ExtendedGameHubItem[]) =>
      arr.length >= 3 ? arr : [...arr, ...recommendedGames.slice(0, 3)];
    return [pad(c0), pad(c1), pad(c2)];
  }, [recommendedGames]);

  // Filtered catalog items (Cross-source Search + Unified Source Filter + Category)
  const filteredGames = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return catalog.filter((g) => {
      if (sourceFilter !== 'All' && !g.sourceIds.includes(sourceFilter)) return false;
      if (sidebarFilter === 'Recommended' && !g.isRecommended) return false;
      if (sidebarFilter === 'Favorite' && !favorites.includes(g.id)) return false;
      if (
        sidebarFilter !== 'All' &&
        sidebarFilter !== 'Recommended' &&
        sidebarFilter !== 'Favorite' &&
        g.category !== sidebarFilter
      ) {
        return false;
      }
      if (!q) return true;
      const hay = `${g.title} ${g.titleJa || ''} ${g.category} ${g.sourceIds.join(' ')} ${g.source} ${g.tags.join(' ')} ${g.shortDescription} ${g.shortDescriptionJa}`.toLowerCase();
      return hay.includes(q);
    });
  }, [catalog, sidebarFilter, sourceFilter, favorites, searchQuery]);

  const visibleGames = useMemo(
    () => filteredGames.slice(0, visibleCount),
    [filteredGames, visibleCount]
  );

  // Single-pass count per source (avoids O(sources * catalog) scans on every keystroke)
  const sourceCounts = useMemo(() => {
    const counts: Partial<Record<GameCatalogSourceId, number>> = {};
    for (const g of catalog) {
      for (const sid of g.sourceIds) {
        counts[sid] = (counts[sid] || 0) + 1;
      }
    }
    return counts;
  }, [catalog]);

  const recentGames = useMemo(() => {
    return Object.values(historyMap)
      .sort((a, b) => b.lastPlayedAt - a.lastPlayedAt)
      .slice(0, 3)
      .map((h) => catalog.find((g) => g.id === h.gameId))
      .filter((g): g is ExtendedGameHubItem => Boolean(g));
  }, [historyMap, catalog]);

  const externalErrorNotices = useMemo(() => {
    return REGISTERED_GAME_ADAPTERS.filter((a) => a.meta.isExternal)
      .map((a) => ({ adapter: a, state: sourceStates[a.meta.id] }))
      .filter(({ state }) => state && (state.status === 'error' || (state.status === 'cached-stale' && state.errorMessage)));
  }, [sourceStates]);

  const handleToggleSource = (sourceId: GameCatalogSourceId, enabled: boolean) => {
    if (sourceId === 'builtin') return;
    const next = setSourceEnabled(sourceId, enabled);
    setSourceConfig(next);
  };

  const handleSaveEndpoint = (sourceId: GameCatalogSourceId) => {
    const draft = (endpointDrafts[sourceId] ?? '').trim();
    if (draft && !/^https:\/\//i.test(draft)) {
      setEndpointError((prev) => ({
        ...prev,
        [sourceId]: isJa
          ? '安全な https:// URL のみ指定できます'
          : 'Only secure https:// URLs are allowed',
      }));
      return;
    }
    setEndpointError((prev) => ({ ...prev, [sourceId]: '' }));
    const next = setSourceEndpoint(sourceId, draft);
    clearSourceCache(sourceId);
    setSourceConfig(next);
    setCacheVersion((v) => v + 1);
    forceRefreshRef.current = true;
    setCatalogReloadTick((t) => t + 1);
  };

  const handleBlockGame = (game: ExtendedGameHubItem) => {
    const next = addBlockedGameUid(game.catalogUid);
    setBlocklist(next);
    if (selectedDetailGame?.catalogUid === game.catalogUid) {
      setSelectedDetailGame(null);
    }
    triggerDynamicIsland(
      isJa ? 'ゲームを非表示にしました' : 'Game Hidden',
      game.title,
      'EyeOff'
    );
  };

  const handleUnblockGame = (uid: string) => {
    setBlocklist(removeBlockedGameUid(uid));
  };

  const handleBlockSingleMirror = (mirror: NormalizedGameEntry, gameTitle: string) => {
    const sourceKey = `${mirror.sourceId}:${mirror.sourceGameId}`;
    const next = addBlockedSourceKey(sourceKey);
    setBlocklist(next);
    if (selectedDetailGame) {
      const remaining = selectedDetailGame.mirrors.filter(
        (m) => `${m.sourceId}:${m.sourceGameId}` !== sourceKey
      );
      if (remaining.length === 0) {
        setSelectedDetailGame(null);
      } else {
        setSelectedDetailGame({
          ...selectedDetailGame,
          mirrors: remaining,
          sourceIds: Array.from(new Set(remaining.map((m) => m.sourceId))),
          isMergedGroup: remaining.length > 1,
        });
      }
    }
    const badge = getSourceBadgeForEntry(mirror, isJa);
    triggerDynamicIsland(
      isJa ? `Mirror（${badge.shortLabel}）を除外しました` : `Mirror Hidden (${badge.shortLabel})`,
      gameTitle,
      'EyeOff'
    );
  };

  const handleUnblockSingleMirror = (sourceKey: string) => {
    setBlocklist(removeBlockedSourceKey(sourceKey));
  };

  const handleUnmergeGroup = (game: ExtendedGameHubItem) => {
    if (!game.isMergedGroup) return;
    const next = addUnmergedGroupKey(game.unificationGroupKey);
    setUnmergedGroupKeys(next);
    setSelectedDetailGame(null);
    triggerDynamicIsland(
      isJa ? '統合を解除し個別カードに分離しました' : 'Unmerged into Separate Cards',
      game.title,
      'Split'
    );
  };

  const handleResetUnmergedGroups = () => {
    setUnmergedGroupKeys(clearUnmergedGroupKeys());
    triggerDynamicIsland(
      isJa ? '統合解除をリセットしました' : 'Unmerged Groups Reset',
      'GameHub',
      'RefreshCw'
    );
  };

  const getRatingLabel = (gameId: string) => {
    const r = ratings[gameId];
    return r && r.count > 0 ? `★ ${r.average.toFixed(1)}` : '★ NEW';
  };

  return (
    <div className="relative flex h-full w-full flex-col overflow-hidden bg-[#060913] text-white select-none">
      {/* Embedded Marquee Keyframes */}
      <style>{`
        @keyframes ghMarqueeDown {
          0% { transform: translateY(-50%); }
          100% { transform: translateY(0%); }
        }
        @keyframes ghMarqueeUp {
          0% { transform: translateY(0%); }
          100% { transform: translateY(-50%); }
        }
        .gh-col-down { animation: ghMarqueeDown 28s linear infinite; }
        .gh-col-up { animation: ghMarqueeUp 30s linear infinite; }
        .gh-marquee-col:hover .gh-col-down,
        .gh-marquee-col:hover .gh-col-up { animation-play-state: paused; }
      `}</style>

      {/* Ambient radial lighting tinted by --os-accent */}
      <div
        className="pointer-events-none absolute inset-0 opacity-60"
        style={{
          background: `radial-gradient(ellipse 65% 55% at 15% 18%, rgba(${resolvedAccentRgb}, 0.16), transparent 65%), radial-gradient(ellipse 55% 45% at 85% 82%, rgba(99, 102, 241, 0.14), transparent 70%)`,
        }}
      />

      {/* =====================================================================
          SCREEN A: HOME (Left Title & Quick Launch + Right 3-Col Infinite Marquee)
         ===================================================================== */}
      {screen === 'home' && (
        <div className="relative z-10 flex-1 grid grid-cols-1 lg:grid-cols-12 h-full min-h-0 overflow-hidden">
          {/* Left Hero & Action Cards */}
          <div className="lg:col-span-5 flex flex-col justify-between p-6 sm:p-8 lg:p-10 z-20 overflow-y-auto">
            <div className="space-y-6">
              <div>
                <div className="text-xs font-medium tracking-widest uppercase text-white/45 mb-2">
                  GlassiumOS 6 · Game Hub
                </div>
                <h1
                  className="text-3xl sm:text-4xl font-bold tracking-tight leading-tight"
                  style={{ textWrap: 'balance' }}
                >
                  {isJa ? 'すべてのゲームを、\nひとつのガラス空間で。' : 'Play Without Friction,\nBuilt in Liquid Glass.'}
                </h1>
                <p className="mt-3 text-sm text-white/60 leading-relaxed max-w-md">
                  {isJa
                    ? '3kh0-Assets・Fancade の実在人気Webタイトル群と GlassiumOS オリジナル3D作品を一挙収録。複数ミラー＆OSプロキシ自動フォールバック、10バンドEQ、立体音響を統合。'
                    : 'Play 90+ real 3kh0-Assets & Fancade web hits alongside GlassiumOS originals—with multi-mirror & OS proxy failover, 10-band EQ, 3D audio, and in-game overlay.'}
                </p>
              </div>

              {/* Primary Action Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setSidebarFilter('All');
                    setScreen('catalog');
                  }}
                  className="group rounded-2xl p-4 text-left transition-transform duration-200 hover:-translate-y-1 cursor-pointer"
                  style={{
                    background: `linear-gradient(145deg, rgba(${resolvedAccentRgb}, 0.24), rgba(14,20,36,0.85))`,
                    backdropFilter: 'blur(24px) saturate(180%)',
                    boxShadow: `inset 0 1px 0 rgba(255,255,255,0.22), 0 18px 36px rgba(${resolvedAccentRgb}, 0.16)`,
                  }}
                >
                  <div className="flex items-center justify-between mb-3">
                    <div
                      className="w-10 h-10 rounded-xl flex items-center justify-center text-black"
                      style={{ background: resolvedAccentHex }}
                    >
                      <Icon name="LayoutGrid" size={19} />
                    </div>
                    <Icon name="ArrowRight" size={16} className="text-white/60 group-hover:translate-x-1 transition" />
                  </div>
                  <div className="text-sm font-semibold">{isJa ? 'ゲームカタログを開く' : 'Browse Catalog'}</div>
                  <div className="text-[11px] text-white/55 mt-0.5 tabular-nums">
                    {catalog.length} {isJa ? 'タイトル収録 · 検索対応' : 'Titles · Live Search'}
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setSidebarFilter('Favorite');
                    setScreen('catalog');
                  }}
                  className="group rounded-2xl p-4 text-left transition-transform duration-200 hover:-translate-y-1 cursor-pointer"
                  style={liquidSurface}
                >
                  <div className="flex items-center justify-between mb-3">
                    <div className="w-10 h-10 rounded-xl bg-rose-500/20 text-rose-300 flex items-center justify-center">
                      <Icon name="Heart" size={19} />
                    </div>
                    <Icon name="ArrowRight" size={16} className="text-white/50 group-hover:translate-x-1 transition" />
                  </div>
                  <div className="text-sm font-semibold">{isJa ? 'お気に入りライブラリ' : 'Favorite Library'}</div>
                  <div className="text-[11px] text-white/55 mt-0.5 tabular-nums">
                    {favorites.length} {isJa ? '件のお気に入り同期中' : 'Synced Favorites'}
                  </div>
                </button>
              </div>

              {/* Quick Launch Cards (Slope 3D & Glasia Dungeons + Recently Played) */}
              <div className="space-y-2.5">
                <div className="text-xs font-medium text-white/50">
                  {recentGames.length > 0
                    ? isJa ? 'クイック起動 ＆ 最近プレイ' : 'Quick Launch & Recent'
                    : isJa ? 'ネイティブ3D クイック起動' : 'Native 3D Quick Launch'}
                </div>
                <div className="space-y-2">
                  {(recentGames.length > 0 ? recentGames : catalog.slice(0, 2)).map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => void launchGame(g)}
                      className="w-full rounded-2xl p-2.5 flex items-center gap-3 text-left transition-transform duration-200 hover:-translate-y-0.5 cursor-pointer group"
                      style={liquidSurface}
                    >
                      <GameCoverImage
                        src={g.coverImage}
                        title={isJa ? g.titleJa || g.title : g.title}
                        category={g.category}
                        isExternal={g.catalogSourceId !== 'builtin'}
                        className="w-16 h-11 rounded-xl object-cover shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold text-white truncate">{isJa ? g.titleJa || g.title : g.title}</div>
                        <div className="text-[11px] text-slate-300 truncate">
                          {g.category} · {g.engineType} · {getRatingLabel(g.id)}
                        </div>
                      </div>
                      <div
                        className="w-8 h-8 rounded-xl flex items-center justify-center text-black shrink-0 opacity-90 group-hover:scale-105 transition"
                        style={{ background: resolvedAccentHex }}
                      >
                        <Icon name="Play" size={14} />
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="pt-4 text-[11px] text-white/50 flex items-center justify-between">
              <span>{authUid ? (isJa ? 'Firebase クラウド同期有効' : 'Firebase Cloud Sync Active') : isJa ? 'ゲストモード（ローカル保存）' : 'Guest Mode (Local Storage)'}</span>
              <span className="font-mono">Shift+Tab · Overlay</span>
            </div>
          </div>

          {/* Right 3-Column Infinite Marquee with top/bottom fade only (no left-column edge clipping) */}
          <div
            className="hidden lg:grid lg:col-span-7 grid-cols-3 gap-4 px-3 pr-6 py-2 h-full overflow-hidden"
            style={{
              WebkitMaskImage:
                'linear-gradient(to bottom, transparent 0%, black 10%, black 90%, transparent 100%)',
              maskImage:
                'linear-gradient(to bottom, transparent 0%, black 10%, black 90%, transparent 100%)',
            }}
          >
            {marqueeCols.map((colItems, colIdx) => {
              const isDown = colIdx !== 1; // Left = Down, Center = Up, Right = Down
              const doubled = [...colItems, ...colItems];
              return (
                <div key={colIdx} className="gh-marquee-col h-full overflow-hidden">
                  <div className={`flex flex-col gap-4 ${isDown ? 'gh-col-down' : 'gh-col-up'}`}>
                    {doubled.map((item, idx) => (
                      <button
                        key={`${item.id}-${idx}`}
                        type="button"
                        onClick={() => void launchGame(item)}
                        className="group relative w-full aspect-[16/10] rounded-2xl overflow-hidden text-left shrink-0 cursor-pointer transition-all duration-300 hover:scale-[1.02] border border-white/10 bg-slate-900"
                        style={{
                          boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.18), 0 14px 32px rgba(0,0,0,0.55)',
                        }}
                      >
                        <GameCoverImage
                          src={item.coverImage}
                          title={isJa ? item.titleJa || item.title : item.title}
                          category={item.category}
                          isExternal={item.catalogSourceId !== 'builtin'}
                          className="w-full h-full object-cover opacity-90 group-hover:opacity-100 transition-all duration-300"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/95 via-slate-950/35 to-transparent" />
                        <span
                          className="absolute top-2 left-2 px-1.5 py-0.5 rounded-md text-[9px] font-bold tracking-wide text-white border border-white/20 backdrop-blur-md"
                          style={{
                            background:
                              item.catalogSourceId !== 'builtin'
                                ? 'rgba(88, 28, 135, 0.78)'
                                : 'rgba(15, 23, 42, 0.74)',
                          }}
                        >
                          {getSourceBadgeInfo(item, isJa).label}
                        </span>
                        <div className="absolute bottom-2.5 left-3 right-3 flex items-end justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-white line-clamp-1 drop-shadow">
                              {isJa ? item.titleJa || item.title : item.title}
                            </div>
                            <div className="text-[10px] text-slate-200/90">
                              {item.category} · {getRatingLabel(item.id)}
                            </div>
                          </div>
                          <span
                            className="w-7 h-7 rounded-lg flex items-center justify-center text-black opacity-0 group-hover:opacity-100 transition shrink-0"
                            style={{ background: resolvedAccentHex }}
                          >
                            <Icon name="Play" size={12} />
                          </span>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* =====================================================================
          SCREEN B: GAME CATALOG & DETAIL POPUP MODAL
         ===================================================================== */}
      {screen === 'catalog' && (
        <div className="relative z-10 flex-1 flex flex-col min-h-0 overflow-hidden">
          {/* Top Header: Back to Home + Real-time Search */}
          <div
            className="px-4 sm:px-5 py-3 flex flex-wrap lg:flex-nowrap items-center justify-between gap-2.5 sm:gap-3.5 shrink-0"
            style={{
              background: 'rgba(10, 14, 26, 0.72)',
              backdropFilter: 'blur(24px) saturate(180%)',
              boxShadow: 'inset 0 -1px 0 rgba(255,255,255,0.08)',
            }}
          >
            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setScreen('home')}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-xs font-medium transition cursor-pointer whitespace-nowrap"
              >
                <Icon name="ArrowLeft" size={15} />
                <span>{isJa ? 'ホームへ戻る' : 'Home'}</span>
              </button>
              <span className="text-sm font-semibold tracking-tight hidden sm:inline">
                {isJa ? 'ゲームカタログ' : 'Game Catalog'}
              </span>
            </div>

            <div className="flex-1 min-w-[160px] lg:max-w-md relative">
              <Icon
                name="Search"
                size={15}
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-white/45 pointer-events-none"
              />
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={isJa ? 'タイトル・タグ・ジャンルで検索...' : 'Search by title, tag, or genre...'}
                className="w-full pl-9 pr-4 py-2 rounded-xl bg-white/[0.07] text-xs text-white placeholder-white/40 outline-none focus:bg-white/[0.11] transition"
                style={{ boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.12)' }}
              />
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto w-full lg:w-auto pb-0.5 lg:pb-0">
              <button
                type="button"
                onClick={() => setSourceFilter('All')}
                className="px-2.5 py-1.5 rounded-lg text-[11px] font-medium transition cursor-pointer whitespace-nowrap shrink-0"
                style={
                  sourceFilter === 'All'
                    ? {
                        background: `rgba(${resolvedAccentRgb}, 0.24)`,
                        color: '#ffffff',
                        boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.2)',
                      }
                    : {
                        background: 'rgba(255,255,255,0.05)',
                        color: 'rgba(255,255,255,0.68)',
                      }
                }
              >
                {isJa ? `全ソース (${catalog.length})` : `All (${catalog.length})`}
              </button>
              {REGISTERED_GAME_ADAPTERS.filter((a) => isSourceEnabledInConfig(a, sourceConfig)).map((adapter) => {
                const active = sourceFilter === adapter.meta.id;
                const st = sourceStates[adapter.meta.id];
                const cnt = sourceCounts[adapter.meta.id] || 0;
                return (
                  <button
                    key={adapter.meta.id}
                    type="button"
                    onClick={() => setSourceFilter(adapter.meta.id)}
                    className="px-2.5 py-1.5 rounded-lg text-[11px] font-medium transition cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-1.5"
                    style={
                      active
                        ? {
                            background: `rgba(${resolvedAccentRgb}, 0.24)`,
                            color: '#ffffff',
                            boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.2)',
                          }
                        : {
                            background: 'rgba(255,255,255,0.05)',
                            color: 'rgba(255,255,255,0.68)',
                          }
                    }
                  >
                    <span
                      className="w-1.5 h-1.5 rounded-full shrink-0"
                      style={{
                        background:
                          st?.status === 'loading'
                            ? '#fbbf24'
                            : st?.status === 'error'
                            ? '#f43f5e'
                            : adapter.meta.badgeColor,
                      }}
                    />
                    <span>{adapter.meta.shortBadge}</span>
                    <span className="text-[10px] font-mono opacity-65">
                      {st?.status === 'loading' ? '…' : cnt}
                    </span>
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => {
                  const drafts: Partial<Record<GameCatalogSourceId, string>> = {};
                  for (const a of REGISTERED_GAME_ADAPTERS) {
                    if (a.meta.isExternal) {
                      drafts[a.meta.id] = getEffectiveEndpoint(a, sourceConfig) || '';
                    }
                  }
                  setEndpointDrafts(drafts);
                  setSourceManagerOpen(true);
                }}
                className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-white/[0.08] hover:bg-white/[0.15] text-white/90 flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                title={isJa ? 'ソースON/OFF・キャッシュ・ブロック管理' : 'Manage Sources, Cache & Blocklist'}
              >
                <Icon name="SlidersHorizontal" size={13} />
                <span className="hidden sm:inline">{isJa ? 'ソース管理' : 'Sources'}</span>
              </button>
            </div>

            <div className="text-xs font-mono tabular-nums text-white/50 hidden md:block whitespace-nowrap">
              {filteredGames.length} / {catalog.length}
            </div>
          </div>

          {/* Discreet Non-Blocking Notice when an External Source Failed / Uses Stale Cache */}
          {externalErrorNotices.length > 0 && (
            <div className="px-4 py-1.5 bg-amber-500/10 border-b border-amber-400/20 text-[11px] text-amber-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <Icon name="AlertTriangle" size={13} className="text-amber-300 shrink-0" />
                <span className="truncate">
                  {externalErrorNotices
                    .map(({ adapter, state }) =>
                      state?.status === 'cached-stale'
                        ? isJa
                          ? `${adapter.meta.shortBadge}: 最新取得失敗のためキャッシュ表示中`
                          : `${adapter.meta.shortBadge}: showing cached catalog`
                        : isJa
                        ? `${adapter.meta.shortBadge}: 取得失敗（既存カタログは通常稼働）`
                        : `${adapter.meta.shortBadge}: fetch failed (builtin unaffected)`
                    )
                    .join(' · ')}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  forceRefreshRef.current = true;
                  setCatalogReloadTick((t) => t + 1);
                }}
                className="px-2 py-0.5 rounded-md bg-amber-400/20 hover:bg-amber-400/30 text-amber-100 font-semibold cursor-pointer whitespace-nowrap"
              >
                {isJa ? '再取得' : 'Retry'}
              </button>
            </div>
          )}

          <div className="flex-1 flex flex-col md:flex-row min-h-0 overflow-hidden">
            {/* Mobile Horizontal Category Strip */}
            <div className="md:hidden shrink-0 px-3 py-2 flex items-center gap-1.5 overflow-x-auto border-b border-white/10 bg-slate-950/75">
              {SIDEBAR_ITEMS.map((tab) => {
                const active = sidebarFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setSidebarFilter(tab.id)}
                    className="px-2.5 py-1.5 rounded-xl text-xs font-medium whitespace-nowrap flex items-center gap-1.5 shrink-0 cursor-pointer"
                    style={
                      active
                        ? {
                            background: `rgba(${resolvedAccentRgb}, 0.25)`,
                            color: '#ffffff',
                            boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.2)',
                          }
                        : { background: 'rgba(255,255,255,0.05)', color: 'rgba(255,255,255,0.75)' }
                    }
                  >
                    <Icon name={tab.icon} size={13} />
                    <span>{isJa ? tab.labelJa : tab.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Desktop Left Fixed Category Sidebar */}
            <aside
              className="hidden md:block w-48 sm:w-52 shrink-0 p-3 overflow-y-auto space-y-1"
              style={{
                background: 'rgba(8, 12, 22, 0.65)',
                backdropFilter: 'blur(24px)',
                boxShadow: 'inset -1px 0 0 rgba(255,255,255,0.06)',
              }}
            >
              {SIDEBAR_ITEMS.map((tab) => {
                const active = sidebarFilter === tab.id;
                const count =
                  tab.id === 'All'
                    ? catalog.length
                    : tab.id === 'Recommended'
                      ? catalog.filter((g) => g.isRecommended).length
                      : tab.id === 'Favorite'
                        ? favorites.length
                        : catalog.filter((g) => g.category === tab.id).length;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setSidebarFilter(tab.id)}
                    className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs font-medium transition cursor-pointer"
                    style={
                      active
                        ? {
                            background: `rgba(${resolvedAccentRgb}, 0.2)`,
                            color: '#ffffff',
                            boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.2)',
                          }
                        : { color: 'rgba(255,255,255,0.75)' }
                    }
                  >
                    <span className="flex items-center gap-2.5 truncate">
                      <Icon
                        name={tab.icon}
                        size={15}
                        style={{ color: active ? resolvedAccentHex : undefined }}
                      />
                      <span className="truncate">{isJa ? tab.labelJa : tab.label}</span>
                    </span>
                    <span className="text-[10px] font-mono tabular-nums text-white/55">{count}</span>
                  </button>
                );
              })}
            </aside>

            {/* Main Game Cards Grid with Responsive Padding & High-Contrast Titles */}
            <main className="flex-1 min-w-0 overflow-y-auto p-4 sm:p-6">
              {filteredGames.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center text-white/60 gap-3 py-16">
                  <Icon name="Gamepad2" size={34} className="opacity-55" />
                  <div className="text-sm font-medium text-white/85">
                    {sidebarFilter === 'Favorite'
                      ? isJa ? 'お気に入り登録されたゲームはまだありません' : 'No favorite games yet'
                      : isJa ? '条件に一致するゲームが見つかりません' : 'No matching games found'}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSidebarFilter('All');
                      setSourceFilter('All');
                      setSearchQuery('');
                    }}
                    className="px-4 py-2 rounded-xl text-xs font-semibold text-black cursor-pointer"
                    style={{ background: resolvedAccentHex }}
                  >
                    {isJa ? 'すべてのゲームを表示' : 'Show All Games'}
                  </button>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4 sm:gap-5 pb-6">
                    {visibleGames.map((game) => {
                      const isFav = favorites.includes(game.id);
                      const displayTitle = isJa ? game.titleJa || game.title : game.title;
                      const badge = getSourceBadgeInfo(game, isJa);
                      const catIcon = CATEGORY_ICON_MAP[game.category] || 'Gamepad2';
                      return (
                        <div
                          key={game.catalogUid}
                          onClick={() => {
                            setSelectedDetailGame(game);
                            setActiveShotIdx(0);
                          }}
                          className="group relative rounded-2xl overflow-hidden cursor-pointer transition-all duration-300 hover:-translate-y-1 border border-white/12"
                          style={{
                            background: isLight
                              ? 'linear-gradient(160deg, rgba(248,250,252,0.96), rgba(226,232,240,0.96))'
                              : 'linear-gradient(160deg, rgba(20,27,46,0.92), rgba(10,14,26,0.96))',
                            backdropFilter: 'blur(24px) saturate(175%)',
                            boxShadow:
                              'inset 0 1px 0 rgba(255,255,255,0.16), 0 14px 32px rgba(0,0,0,0.35)',
                          }}
                        >
                          {/* Top 16:10 Cover with lazy loading & titled placeholder */}
                          <div className="relative aspect-[16/10] w-full overflow-hidden bg-slate-900">
                            <GameCoverImage
                              src={game.coverImage}
                              title={displayTitle}
                              category={game.category}
                              isExternal={badge.isExternal}
                              lazyEntry={!game.coverImage ? game.normalizedEntry : undefined}
                              className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                            />
                            <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/20 to-transparent pointer-events-none" />

                            {/* Top-Left Mandatory Source Badges (All Unified Mirrors) + Emulator / Heavy Size Badges */}
                            <div className="absolute top-2.5 left-2.5 flex flex-wrap items-center gap-1 max-w-[calc(100%-3.5rem)] pointer-events-none">
                              {game.sourceIds.length > 1 ? (
                                <>
                                  {game.sourceIds.map((sid) => {
                                    const mEntry =
                                      game.mirrors.find((m) => m.sourceId === sid) || game.normalizedEntry;
                                    const mb = getSourceBadgeForEntry(mEntry, isJa);
                                    return (
                                      <span
                                        key={sid}
                                        className="px-1.5 py-0.5 rounded-md text-[9px] font-bold tracking-wide text-white flex items-center gap-1 border"
                                        style={{
                                          background: mb.isExternal
                                            ? 'rgba(88, 28, 135, 0.82)'
                                            : 'rgba(8, 12, 22, 0.85)',
                                          borderColor: mb.isExternal
                                            ? 'rgba(192, 132, 252, 0.5)'
                                            : 'rgba(56, 189, 248, 0.45)',
                                          backdropFilter: 'blur(12px)',
                                        }}
                                      >
                                        <span
                                          className="w-1.5 h-1.5 rounded-full shrink-0"
                                          style={{ background: mb.color }}
                                        />
                                        <span>{mb.shortLabel}</span>
                                      </span>
                                    );
                                  })}
                                  <span className="px-1.5 py-0.5 rounded-md text-[9px] font-mono font-bold text-cyan-200 bg-cyan-950/85 border border-cyan-400/40 backdrop-blur-md">
                                    {game.mirrors.length}M
                                  </span>
                                </>
                              ) : (
                                <div
                                  className="px-2 py-0.5 rounded-lg text-[10px] font-bold tracking-wide text-white flex items-center gap-1.5 border"
                                  style={{
                                    background: badge.isExternal
                                      ? 'rgba(88, 28, 135, 0.82)'
                                      : 'rgba(8, 12, 22, 0.8)',
                                    borderColor: badge.isExternal
                                      ? 'rgba(192, 132, 252, 0.55)'
                                      : 'rgba(255,255,255,0.18)',
                                    backdropFilter: 'blur(12px)',
                                  }}
                                >
                                  <span
                                    className="w-1.5 h-1.5 rounded-full shrink-0"
                                    style={{ background: badge.color }}
                                  />
                                  <span>{badge.label}</span>
                                </div>
                              )}
                              {game.mirrors.some((m) => m.engineType === 'Flash' || m.playMode === 'ruffle-swf') && (
                                <span
                                  className="px-1.5 py-0.5 rounded-lg text-[9px] font-bold tracking-wide text-amber-100 bg-amber-900/85 border border-amber-400/50 backdrop-blur-md"
                                  title={
                                    isJa
                                      ? 'Flash ゲーム（Ruffle 隔離プレイヤー対応）'
                                      : 'Flash title (Ruffle isolated player)'
                                  }
                                >
                                  Flash
                                </span>
                              )}
                              {game.normalizedEntry.engineType === 'Emulator' && (
                                <span className="px-1.5 py-0.5 rounded-lg text-[9px] font-bold tracking-wide text-amber-200 bg-amber-950/85 border border-amber-400/45 backdrop-blur-md">
                                  {isJa ? 'ROM/エミュ' : 'EMU/ROM'}
                                </span>
                              )}
                              {typeof game.normalizedEntry.sizeBytes === 'number' &&
                                game.normalizedEntry.sizeBytes > 2 * 1024 * 1024 && (
                                  <span
                                    className={`px-1.5 py-0.5 rounded-lg text-[9px] font-mono font-bold backdrop-blur-md border ${
                                      game.normalizedEntry.sizeBytes > 10 * 1024 * 1024
                                        ? 'text-rose-200 bg-rose-950/85 border-rose-400/50'
                                        : 'text-amber-200 bg-amber-950/80 border-amber-400/40'
                                    }`}
                                  >
                                    {(game.normalizedEntry.sizeBytes / (1024 * 1024)).toFixed(1)} MB
                                  </span>
                                )}
                            </div>

                            {/* Bottom-Left Rating Score */}
                            <div
                              className="absolute bottom-2.5 left-2.5 px-2.5 py-1 rounded-lg text-[11px] font-mono tabular-nums font-semibold text-amber-300"
                              style={{
                                background: 'rgba(8, 12, 22, 0.8)',
                                backdropFilter: 'blur(12px)',
                                boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.16)',
                              }}
                            >
                              {getRatingLabel(game.id)}
                            </div>

                            {/* Top-Right Favorite Button */}
                            <button
                              type="button"
                              onClick={(e) => void handleToggleFav(game.id, e)}
                              className="absolute top-2.5 right-2.5 w-8 h-8 rounded-xl flex items-center justify-center transition cursor-pointer"
                              style={{
                                background: 'rgba(8, 12, 22, 0.72)',
                                backdropFilter: 'blur(12px)',
                                boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.16)',
                              }}
                              title={isJa ? 'お気に入り登録' : 'Toggle Favorite'}
                            >
                              <Icon
                                name="Heart"
                                size={15}
                                className={isFav ? 'text-rose-400 fill-rose-400' : 'text-white/80 hover:text-white'}
                              />
                            </button>
                          </div>

                          {/* Bottom Row: Square Icon + High-Contrast Title + Category/Source */}
                          <div className="p-3.5">
                            <div className="flex items-start gap-3">
                              <div
                                className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 mt-0.5"
                                style={{
                                  background: `rgba(${resolvedAccentRgb}, 0.2)`,
                                  boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.18)',
                                  color: resolvedAccentHex,
                                }}
                              >
                                <Icon name={catIcon} size={18} fluent={false} />
                              </div>
                              <div className="min-w-0 flex-1">
                                <h3
                                  className={`text-sm font-bold leading-snug line-clamp-2 ${
                                    isLight ? 'text-slate-900' : 'text-white'
                                  }`}
                                >
                                  {displayTitle}
                                </h3>
                                <div
                                  className={`text-[11px] mt-0.5 truncate ${
                                    isLight ? 'text-slate-600' : 'text-slate-300'
                                  }`}
                                >
                                  {game.category} · {badge.label} · {game.engineType}
                                </div>
                              </div>
                            </div>

                            {/* Description + Instant Play Button */}
                            <div
                              className={`pt-2.5 mt-2.5 border-t space-y-2 ${
                                isLight ? 'border-slate-300/70' : 'border-white/10'
                              }`}
                            >
                              <p
                                className={`text-xs leading-relaxed line-clamp-2 ${
                                  isLight ? 'text-slate-700' : 'text-slate-300'
                                }`}
                              >
                                {isJa ? game.shortDescriptionJa : game.shortDescription}
                              </p>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void launchGame(game);
                                }}
                                className="w-full py-2 rounded-xl text-xs font-bold text-slate-950 flex items-center justify-center gap-1.5 transition hover:brightness-110 cursor-pointer"
                                style={{ background: resolvedAccentHex }}
                              >
                                <Icon name="Play" size={13} />
                                <span>{isJa ? '今すぐプレイ' : 'Play Now'}</span>
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Staged Rendering Load More Trigger */}
                  {visibleCount < filteredGames.length && (
                    <div className="flex justify-center pb-12">
                      <button
                        type="button"
                        onClick={() => setVisibleCount((c) => c + VISIBLE_CARDS_STEP)}
                        className="px-5 py-2.5 rounded-xl text-xs font-bold bg-white/10 hover:bg-white/15 text-white border border-white/15 cursor-pointer transition"
                      >
                        {isJa
                          ? `さらに表示（残り ${filteredGames.length - visibleCount} 件）`
                          : `Load More (${filteredGames.length - visibleCount} remaining)`}
                      </button>
                    </div>
                  )}
                </>
              )}
            </main>
          </div>
        </div>
      )}

      {/* =====================================================================
          DETAIL POPUP MODAL (Liquid Glass + Screenshots + Controls + Bottom-Right ▶)
         ===================================================================== */}
      {selectedDetailGame && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xl flex items-center justify-center p-4 sm:p-6"
          onClick={() => setSelectedDetailGame(null)}
        >
          <div
            className="relative w-full max-w-3xl max-h-[88vh] overflow-y-auto rounded-3xl p-6 text-white"
            style={{
              background: 'linear-gradient(155deg, rgba(16,22,38,0.9), rgba(7,10,20,0.94))',
              backdropFilter: 'blur(34px) saturate(190%)',
              boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.2), 0 32px 80px rgba(0,0,0,0.7)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-start justify-between gap-4 pb-4">
              <div className="flex items-center gap-3.5 min-w-0">
                <div
                  className="w-12 h-12 rounded-2xl flex items-center justify-center shrink-0"
                  style={{
                    background: `rgba(${resolvedAccentRgb}, 0.18)`,
                    boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.22)',
                    color: resolvedAccentHex,
                  }}
                >
                  <Icon
                    name={CATEGORY_ICON_MAP[selectedDetailGame.category] || 'Gamepad2'}
                    size={22}
                    fluent={false}
                  />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-xl font-bold tracking-tight truncate">
                      {isJa ? selectedDetailGame.titleJa || selectedDetailGame.title : selectedDetailGame.title}
                    </h2>
                    <span
                      className="px-2 py-0.5 rounded-lg text-[10px] font-bold border"
                      style={{
                        background:
                          selectedDetailGame.catalogSourceId !== 'builtin'
                            ? 'rgba(88, 28, 135, 0.7)'
                            : 'rgba(14, 165, 233, 0.2)',
                        borderColor:
                          selectedDetailGame.catalogSourceId !== 'builtin'
                            ? 'rgba(192, 132, 252, 0.5)'
                            : 'rgba(56, 189, 248, 0.4)',
                      }}
                    >
                      {getSourceBadgeInfo(selectedDetailGame, isJa).label}
                    </span>
                  </div>
                  <div className="text-xs text-white/55 mt-0.5 flex items-center gap-2">
                    <span>{selectedDetailGame.category}</span>
                    <span>·</span>
                    <span>{selectedDetailGame.engineType}</span>
                    <span>·</span>
                    <span className="text-amber-300 font-mono tabular-nums">{getRatingLabel(selectedDetailGame.id)}</span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleBlockGame(selectedDetailGame)}
                  className="px-3 py-2 rounded-xl bg-white/[0.06] hover:bg-rose-500/20 text-white/75 hover:text-rose-200 text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                  title={isJa ? 'このゲームを一覧から非表示にする' : 'Hide this game from catalog'}
                >
                  <Icon name="EyeOff" size={14} />
                  <span className="hidden sm:inline">{isJa ? '非表示' : 'Hide'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleToggleFav(selectedDetailGame.id)}
                  className="px-3 py-2 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                >
                  <Icon
                    name="Heart"
                    size={15}
                    className={favorites.includes(selectedDetailGame.id) ? 'text-rose-400 fill-rose-400' : 'text-white/75'}
                  />
                  <span>{favorites.includes(selectedDetailGame.id) ? (isJa ? 'お気に入り済み' : 'Favorited') : isJa ? 'お気に入り' : 'Favorite'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedDetailGame(null)}
                  className="w-9 h-9 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] flex items-center justify-center cursor-pointer"
                >
                  <Icon name="X" size={16} />
                </button>
              </div>
            </div>

            {selectedDetailGame.catalogSourceId !== 'builtin' && (
              <div className="mb-4 space-y-2">
                <div className="px-3.5 py-2 rounded-xl bg-purple-500/15 border border-purple-400/30 text-[11px] text-purple-100 leading-relaxed space-y-1">
                  <div>
                    {isJa
                      ? '外部カタログ由来のタイトルです。権利は GlassiumOS では保証されず、配信元の変更により再生できなくなる場合があります。親オリジン権限なしの隔離 iframe（allow-same-origin なし）で実行されます。'
                      : 'External catalog title. Rights are not guaranteed by GlassiumOS and upstream hosts may change. Runs inside an isolated sandboxed iframe without allow-same-origin.'}
                  </div>
                  <div className="text-sky-200/90">
                    {isJa
                      ? 'セーブ仕様：クロスオリジン隔離のため、外部 iframe ゲーム内部のセーブデータは GlassiumOS 側からは取得・同期できません（プレイ記録のみ保存）。GlassiumOS 対応 API を持つ自作ゲームおよび Flash (Ruffle) のみ実セーブを保持します。'
                      : 'Save behavior: Due to cross-origin isolation, external iframe games cannot expose internal saves to GlassiumOS (only play records are stored). Only GlassiumOS Save API titles and Flash (Ruffle) games persist real save data.'}
                  </div>
                </div>
                {selectedDetailGame.normalizedEntry.engineType === 'Emulator' && (
                  <div className="px-3.5 py-2 rounded-xl bg-amber-500/15 border border-amber-400/35 text-[11px] text-amber-100 leading-relaxed">
                    {isJa
                      ? 'エミュレータ / ROM 系タイトル：レトロ機向けエミュレーションを含みます。権利・利用可否は配信元および利用者の責任で確認してください。'
                      : 'Emulator / ROM title: Includes retro console emulation. GlassiumOS does not warrant ROM/copyright status.'}
                  </div>
                )}
                {typeof selectedDetailGame.normalizedEntry.sizeBytes === 'number' &&
                  selectedDetailGame.normalizedEntry.sizeBytes > 2 * 1024 * 1024 && (
                    <div
                      className={`px-3.5 py-2 rounded-xl text-[11px] leading-relaxed border ${
                        selectedDetailGame.normalizedEntry.sizeBytes > 10 * 1024 * 1024
                          ? 'bg-rose-500/15 border-rose-400/40 text-rose-100'
                          : 'bg-amber-500/12 border-amber-400/30 text-amber-100'
                      }`}
                    >
                      {isJa
                        ? `大容量単一 HTML ファイル（${(selectedDetailGame.normalizedEntry.sizeBytes / (1024 * 1024)).toFixed(1)} MB）：${
                            selectedDetailGame.normalizedEntry.sizeBytes > 10 * 1024 * 1024
                              ? '10 MB を超えるためモバイル回線・低メモリ端末では読み込みに時間がかかるか失敗する場合があります。'
                              : '2 MB を超えるため初回読み込みに数秒かかる場合があります。'
                          }`
                        : `Large single-file HTML (${(selectedDetailGame.normalizedEntry.sizeBytes / (1024 * 1024)).toFixed(1)} MB): ${
                            selectedDetailGame.normalizedEntry.sizeBytes > 10 * 1024 * 1024
                              ? 'Exceeds 10 MB — may take longer or use significant memory on mobile devices.'
                              : 'Exceeds 2 MB — initial download may take a few seconds.'
                          }`}
                    </div>
                  )}
              </div>
            )}

            {/* Multi-Screenshot Gallery */}
            <div className="space-y-2.5 mb-5">
              <div className="relative aspect-[16/9] w-full rounded-2xl overflow-hidden bg-black/40">
                <GameCoverImage
                  src={selectedDetailGame.screenshots[activeShotIdx] || selectedDetailGame.coverImage}
                  title={isJa ? selectedDetailGame.titleJa || selectedDetailGame.title : selectedDetailGame.title}
                  category={selectedDetailGame.category}
                  isExternal={selectedDetailGame.catalogSourceId !== 'builtin'}
                  lazyEntry={
                    !(selectedDetailGame.screenshots[activeShotIdx] || selectedDetailGame.coverImage)
                      ? selectedDetailGame.normalizedEntry
                      : undefined
                  }
                  className="w-full h-full object-cover"
                />
              </div>
              {selectedDetailGame.screenshots.length > 1 && (
                <div className="flex items-center gap-2 overflow-x-auto pb-1">
                  {selectedDetailGame.screenshots.map((shot, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setActiveShotIdx(idx)}
                      className="w-24 aspect-[16/10] rounded-xl overflow-hidden shrink-0 transition cursor-pointer"
                      style={{
                        opacity: activeShotIdx === idx ? 1 : 0.55,
                        boxShadow:
                          activeShotIdx === idx ? `0 0 0 2px ${resolvedAccentHex}` : 'none',
                      }}
                    >
                      <img src={shot} alt={`Preview ${idx + 1}`} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Detailed Description + Controls Guide */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 mb-6">
              <div className="md:col-span-7 space-y-2">
                <div className="text-xs font-semibold text-white/60">
                  {isJa ? 'ゲーム概要' : 'About this Game'}
                </div>
                <p className="text-sm text-white/80 leading-relaxed">
                  {isJa ? selectedDetailGame.fullDescriptionJa : selectedDetailGame.fullDescription}
                </p>
              </div>
              <div
                className="md:col-span-5 rounded-2xl p-4 space-y-3"
                style={{ background: 'rgba(255,255,255,0.04)', boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.1)' }}
              >
                <div className="text-xs font-semibold text-white/75 flex items-center gap-1.5">
                  <Icon name="Keyboard" size={14} style={{ color: resolvedAccentHex }} />
                  <span>{isJa ? '操作方法' : 'Controls'}</span>
                </div>
                <p className="text-xs text-white/70 leading-relaxed">
                  {isJa ? selectedDetailGame.controlsJa : selectedDetailGame.controls}
                </p>
                <div className="pt-2 border-t border-white/[0.08]">
                  <div className="text-[11px] text-white/55 mb-1.5">
                    {isJa ? 'あなたの星評価を投稿' : 'Rate this Game'}
                  </div>
                  <div className="flex items-center gap-1">
                    {[1, 2, 3, 4, 5].map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => void handleVote(selectedDetailGame.id, s)}
                        className="p-1 hover:scale-110 transition cursor-pointer"
                      >
                        <Icon
                          name="Star"
                          size={16}
                          className={
                            (ratings[selectedDetailGame.id]?.userScore || 0) >= s
                              ? 'text-amber-400 fill-amber-400'
                              : 'text-white/30 hover:text-amber-300'
                          }
                        />
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Available Mirrors List + Persistent Unmerge + Per-Mirror Exclude */}
            {selectedDetailGame.mirrors.length > 0 && (
              <div
                className="mb-5 rounded-2xl p-3.5 border border-white/10 space-y-2.5"
                style={{ background: 'rgba(255,255,255,0.035)' }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-white/80 flex items-center gap-1.5">
                    <Icon name="Globe" size={14} style={{ color: resolvedAccentHex }} />
                    <span>
                      {isJa
                        ? `利用可能な Mirror 一覧 (${selectedDetailGame.mirrors.length})`
                        : `Available Mirrors (${selectedDetailGame.mirrors.length})`}
                    </span>
                  </div>
                  {selectedDetailGame.isMergedGroup && (
                    <button
                      type="button"
                      onClick={() => handleUnmergeGroup(selectedDetailGame)}
                      className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 border border-amber-400/30 transition cursor-pointer"
                      title={
                        isJa
                          ? '誤統合された場合は個別カードへ分離できます（永続保存）'
                          : 'Split falsely merged mirrors back into separate cards (persisted)'
                      }
                    >
                      {isJa ? '統合を解除' : 'Unmerge Card'}
                    </button>
                  )}
                </div>
                <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
                  {selectedDetailGame.mirrors.map((mirror, mIdx) => {
                    const mb = getSourceBadgeForEntry(mirror, isJa);
                    const isPreferred =
                      preferredMirrors[selectedDetailGame.unificationGroupKey] === mirror.uid;
                    return (
                      <div
                        key={mirror.uid}
                        className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-black/25 border border-white/[0.08]"
                      >
                        <div className="min-w-0 flex flex-wrap items-center gap-1.5">
                          <span className="text-[10px] font-mono text-white/45">#{mIdx + 1}</span>
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ background: mb.color }}
                          />
                          <span className="text-xs font-semibold text-white">{mb.label}</span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-bold ${
                              mirror.engineType === 'Flash' || mirror.playMode === 'ruffle-swf'
                                ? 'bg-amber-500/25 text-amber-200 border border-amber-400/35'
                                : 'bg-white/10 text-white/75'
                            }`}
                          >
                            {mirror.playMode === 'ruffle-swf'
                              ? 'Flash · Ruffle SWF'
                              : mirror.engineType === 'Flash'
                              ? 'Flash'
                              : mirror.engineType}
                          </span>
                          {typeof mirror.sizeBytes === 'number' &&
                            mirror.sizeBytes > 2 * 1024 * 1024 && (
                              <span className="px-1.5 py-0.5 rounded text-[9px] font-mono bg-amber-500/20 text-amber-200">
                                {(mirror.sizeBytes / (1024 * 1024)).toFixed(1)} MB
                              </span>
                            )}
                          {isPreferred && (
                            <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-sky-500/25 text-sky-200">
                              {isJa ? '前回選択' : 'Preferred'}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => void launchGame(selectedDetailGame, mIdx)}
                            className="px-2.5 py-1 rounded-lg text-[11px] font-bold text-black cursor-pointer hover:brightness-110 transition"
                            style={{ background: resolvedAccentHex }}
                          >
                            {isJa ? '起動' : 'Launch'}
                          </button>
                          {selectedDetailGame.mirrors.length > 1 && (
                            <button
                              type="button"
                              onClick={() =>
                                handleBlockSingleMirror(mirror, selectedDetailGame.title)
                              }
                              className="px-2 py-1 rounded-lg text-[11px] font-medium bg-white/[0.08] hover:bg-rose-500/25 text-white/75 hover:text-rose-200 transition cursor-pointer"
                              title={
                                isJa
                                  ? 'このソースの Mirror だけを除外'
                                  : 'Hide only this source mirror'
                              }
                            >
                              {isJa ? '除外' : 'Hide'}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Bottom Row with Bottom-Right --os-accent Play Button with ▶ Triangle Icon */}
            <div className="flex items-center justify-between gap-4 pt-3 border-t border-white/[0.08]">
              <div className="text-xs text-white/45 truncate">
                {selectedDetailGame.tags.join(' · ')}
              </div>
              <button
                type="button"
                onClick={() => void launchGame(selectedDetailGame)}
                className="px-7 py-3 rounded-2xl text-sm font-bold text-black flex items-center gap-2.5 transition-transform duration-150 hover:scale-[1.03] active:scale-[0.98] cursor-pointer shrink-0"
                style={{
                  background: 'var(--os-accent)',
                  boxShadow: `0 14px 36px rgba(${resolvedAccentRgb}, 0.42)`,
                }}
              >
                <span className="text-base leading-none">▶</span>
                <span>{isJa ? 'プレイ開始' : 'Play'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          SCREEN C: FULL-SCREEN GAMEPLAY STAGE + TOP-RIGHT PERSISTENT PILL
         ===================================================================== */}
      {screen === 'play' && playingGame && (
        <div ref={stageRef} className="relative z-10 flex-1 w-full h-full overflow-hidden bg-black">
          {/* Active Game Surface (Native 3D Engine OR Multi-Mirror / OS Proxy Stage) */}
          {activeNativeMode ? (
            <div className="w-full h-full">{renderNativeViewport()}</div>
          ) : activeMirrorEntry?.playMode === 'ruffle-swf' && activeMirrorEntry.swfUrl ? (
            <RuffleIsolatedPlayer
              key={`${playingGame.catalogUid}-${activeMirrorEntry.uid}-${iframeKey}`}
              gameId={playingGame.id}
              title={isJa ? playingGame.titleJa || playingGame.title : playingGame.title}
              sourceLabel={getSourceBadgeForEntry(activeMirrorEntry, isJa).label}
              sourceColor={getSourceBadgeForEntry(activeMirrorEntry, isJa).color}
              swfUrl={activeMirrorEntry.swfUrl}
              sizeBytes={activeMirrorEntry.sizeBytes}
              isJa={isJa}
              onExit={exitGameplay}
              onTryFallbackMirror={
                playingGame.mirrors.length > 1 ? () => switchToNextMirrorOrProxy(false) : undefined
              }
              fallbackLabel={
                playingGame.mirrors.some((m) => m.engineType === 'HTML5')
                  ? isJa
                    ? 'HTML5 / 別 Mirror を使う'
                    : 'Use HTML5 / Other Mirror'
                  : undefined
              }
            />
          ) : activeMirrorEntry?.htmlContent ? (
            /* Security: srcDoc runs on the parent origin if allow-same-origin is granted, which would expose
               parent DOM and localStorage (PIN hashes / BYOK keys). Keep srcDoc opaque with minimal permissions. */
            <iframe
              ref={srcDocIframeRef}
              key={`${playingGame.id}-${activeSourceMirrorIdx}-${iframeKey}`}
              srcDoc={activeMirrorEntry.htmlContent}
              title={playingGame.title}
              className="w-full h-full border-0"
              sandbox="allow-scripts allow-pointer-lock"
            />
          ) : launchError ? (
            <div className="w-full h-full flex items-center justify-center p-6 bg-slate-950">
              <div
                className="w-full max-w-md rounded-3xl p-6 text-center space-y-4 border border-rose-400/25"
                style={liquidSurface}
              >
                <div className="w-12 h-12 mx-auto rounded-2xl bg-rose-500/20 border border-rose-400/35 flex items-center justify-center text-rose-300">
                  <Icon name="AlertTriangle" size={24} fluent={false} />
                </div>
                <div className="space-y-1.5">
                  <h3 className="text-base font-bold text-white">
                    {isJa ? 'ゲームを読み込めませんでした' : 'Could Not Load Game'}
                  </h3>
                  <p className="text-xs text-slate-300 leading-relaxed">{launchError}</p>
                </div>
                {playingGame.mirrors.length > 1 && (
                  <div className="pt-1 space-y-1.5">
                    <div className="text-[11px] font-semibold text-white/60">
                      {isJa ? '別の Mirror を手動で試す' : 'Try Another Mirror Manually'}
                    </div>
                    <div className="flex flex-wrap items-center justify-center gap-1.5">
                      {playingGame.mirrors.map((m, idx) => {
                        const mb = getSourceBadgeForEntry(m, isJa);
                        return (
                          <button
                            key={m.uid}
                            type="button"
                            onClick={() => handleSelectMirror(idx)}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition cursor-pointer flex items-center gap-1.5 ${
                              idx === activeSourceMirrorIdx
                                ? 'bg-white/20 border-white/40 text-white'
                                : 'bg-white/[0.07] hover:bg-white/15 border-white/15 text-white/85'
                            }`}
                          >
                            <span className="w-1.5 h-1.5 rounded-full" style={{ background: mb.color }} />
                            <span>{mb.shortLabel}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => void launchGame(playingGame, activeSourceMirrorIdx)}
                    className="px-4 py-2 rounded-xl text-xs font-bold text-slate-950 cursor-pointer hover:brightness-110"
                    style={{ background: resolvedAccentHex }}
                  >
                    {isJa ? '再試行' : 'Retry'}
                  </button>
                  {activeMirrorEntry?.sourceId === 'builtin' && (
                    <button
                      type="button"
                      onClick={() => void activateOsProxyFallback(activeMirrorList[0] || playingGame.url, playingGame.title)}
                      className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-white/10 hover:bg-white/15 text-white cursor-pointer"
                    >
                      {isJa ? 'OSプロキシ再試行' : 'Retry OS Proxy'}
                    </button>
                  )}
                  {(launchErrorExternalUrl || activeExternalUrl) && (
                    <a
                      href={launchErrorExternalUrl || activeExternalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-white/10 hover:bg-white/15 text-sky-300"
                    >
                      {isJa ? '新しいタブで開く' : 'Open in New Tab'}
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      probeAbortRef.current?.abort();
                      setScreen('catalog');
                      setPlayingGame(null);
                    }}
                    className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-white/[0.06] hover:bg-white/12 text-slate-300 cursor-pointer"
                  >
                    {isJa ? 'カタログへ戻る' : 'Back to Catalog'}
                  </button>
                </div>
              </div>
            </div>
          ) : probingMirror || (useOsProxy && proxyLoading) ? (
            <div className="w-full h-full flex items-center justify-center p-6 bg-slate-950">
              <div
                className="w-full max-w-sm rounded-3xl p-6 text-center space-y-3 border border-white/10"
                style={liquidSurface}
              >
                <div className="w-8 h-8 mx-auto rounded-full border-2 border-sky-400 border-t-transparent animate-spin" />
                <div className="text-sm font-bold text-white">
                  {probingMirror
                    ? activeMirrorEntry && activeMirrorEntry.sourceId !== 'builtin'
                      ? isJa
                        ? `${getSourceBadgeForEntry(activeMirrorEntry, true).label} の到達性を確認中...`
                        : `Checking reachability on ${getSourceBadgeForEntry(activeMirrorEntry, false).label}...`
                      : isJa
                      ? `ミラー ${mirrorIdx + 1}/${Math.max(1, activeMirrorList.length)} の接続を確認中...`
                      : `Checking Mirror ${mirrorIdx + 1}/${Math.max(1, activeMirrorList.length)}...`
                    : isJa
                    ? 'OSプロキシ経由で取得しています...'
                    : 'Connecting via OS Proxy...'}
                </div>
                <p className="text-xs text-slate-400">
                  {isJa
                    ? '応答しない配信先は自動的にエラー表示または次ルートへ切り替えます'
                    : 'Unreachable routes surface clear errors or fail over automatically'}
                </p>
              </div>
            </div>
          ) : adapterSrcDoc ? (
            /* Security: Single-file external HTML runs strictly in an opaque srcDoc sandbox WITHOUT allow-same-origin. */
            <iframe
              ref={adapterIframeRef}
              key={`${playingGame.id}-adapter-doc-${iframeKey}`}
              srcDoc={adapterSrcDoc}
              title={playingGame.title}
              onLoad={() => setFrameLoaded(true)}
              className="w-full h-full border-0"
              sandbox="allow-scripts allow-pointer-lock allow-forms allow-popups"
            />
          ) : useOsProxy && proxySrcDoc ? (
            /* Security: Proxied HTML rendered via srcDoc must never receive allow-same-origin;
               allow only scripts, pointer lock, forms, and popups required by embedded games. */
            <iframe
              key={`${playingGame.id}-proxy-doc-${iframeKey}`}
              srcDoc={proxySrcDoc}
              title={playingGame.title}
              onLoad={() => setFrameLoaded(true)}
              className="w-full h-full border-0"
              sandbox="allow-scripts allow-pointer-lock allow-forms allow-popups"
            />
          ) : verifiedExternalUrl && isSafeCrossOriginGameUrl(verifiedExternalUrl) ? (
            /* Security: External game iframes never receive allow-same-origin and must be cross-origin http(s). */
            <iframe
              ref={directIframeRef}
              key={`${playingGame.id}-${mirrorIdx}-direct-${iframeKey}`}
              src={verifiedExternalUrl}
              title={playingGame.title}
              onLoad={handleDirectIframeLoad}
              onError={() => switchToNextMirrorOrProxy(true)}
              allow="autoplay; fullscreen; gamepad; pointer-lock"
              className="w-full h-full border-0"
              sandbox="allow-scripts allow-pointer-lock allow-forms allow-popups"
            />
          ) : null}

          {/* Post-Load Frame-Refusal Quick Recovery Bar for Direct External Iframes */}
          {!activeNativeMode &&
            !playingGame.htmlContent &&
            !launchError &&
            !probingMirror &&
            !useOsProxy &&
            frameLoaded &&
            directFrameNeedsConfirm &&
            !isUnityLoading && (
              <div className="pointer-events-none absolute inset-x-0 bottom-4 z-30 flex justify-center px-4">
                <div
                  className={`pointer-events-auto flex flex-wrap items-center gap-2.5 rounded-2xl px-4 py-2 text-xs text-white border ${
                    directFrameSuspiciousFast ? 'border-amber-400/50' : 'border-white/15'
                  }`}
                  style={liquidSurface}
                >
                  <span
                    className={`h-2 w-2 rounded-full ${
                      directFrameSuspiciousFast ? 'bg-amber-400 animate-pulse' : 'bg-sky-400'
                    }`}
                  />
                  <span className="text-white/85">
                    {directFrameSuspiciousFast
                      ? isJa
                        ? '接続拒否（XFO/CSP）または空白表示の可能性があります'
                        : 'Frame refusal (XFO/CSP) or blank frame detected?'
                      : isJa
                      ? '画面が真っ白・拒否表示の場合は切替できます'
                      : 'Blank screen or refused to connect?'}
                  </span>
                  <button
                    type="button"
                    onClick={() => switchToNextMirrorOrProxy(false)}
                    className="px-2.5 py-1 rounded-lg text-[11px] font-semibold text-black cursor-pointer hover:brightness-110 transition whitespace-nowrap"
                    style={{ background: resolvedAccentHex }}
                  >
                    {mirrorIdx + 1 < activeMirrorList.length
                      ? isJa
                        ? '次のミラーへ切替'
                        : 'Next Mirror'
                      : isJa
                      ? '隔離プロキシへ切替'
                      : 'Switch to Isolated Proxy'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDirectFrameNeedsConfirm(false);
                      setDirectFrameSuspiciousFast(false);
                    }}
                    className="px-2 py-1 rounded-lg text-[11px] font-medium bg-white/10 hover:bg-white/20 text-white/80 cursor-pointer whitespace-nowrap"
                  >
                    {isJa ? '正常に表示中' : 'Looks Good'}
                  </button>
                </div>
              </div>
            )}

          {/* External Game Connecting / Mirror Failover Overlay Hint */}
          {!activeNativeMode && !playingGame.htmlContent && !launchError && !probingMirror && (proxyLoading || showSlowMirrorHint) && !frameLoaded && !isUnityLoading && (
            <div className="pointer-events-none absolute inset-x-0 bottom-5 z-30 flex justify-center px-4">
              <div
                className="pointer-events-auto flex items-center gap-3 rounded-2xl px-4 py-2.5 text-xs text-white"
                style={liquidSurface}
              >
                <span className="h-2 w-2 rounded-full animate-pulse" style={{ background: resolvedAccentHex }} />
                <span className="text-white/85">
                  {proxyLoading
                    ? isJa ? 'OSプロキシ経由で取得しています...' : 'Fetching via OS Proxy...'
                    : useOsProxy
                      ? isJa ? 'プロキシ経由で読み込み中...' : 'Loading via OS Proxy...'
                      : isJa
                        ? `ミラー ${mirrorIdx + 1}/${Math.max(1, activeMirrorList.length)} を読み込み中...`
                        : `Loading Mirror ${mirrorIdx + 1}/${Math.max(1, activeMirrorList.length)}...`}
                </span>
                <button
                  type="button"
                  onClick={() => switchToNextMirrorOrProxy(false)}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-semibold text-black cursor-pointer hover:brightness-110 transition whitespace-nowrap"
                  style={{ background: resolvedAccentHex }}
                >
                  {useOsProxy
                    ? isJa ? 'ミラー1から再試行' : 'Retry Mirror 1'
                    : mirrorIdx + 1 < activeMirrorList.length
                      ? isJa ? '次のミラーへ' : 'Next Mirror'
                      : isJa ? 'OSプロキシで開く' : 'Use OS Proxy'}
                </button>
              </div>
            </div>
          )}

          {/* Unity WebGL Blurred Backdrop + Progress Bar Loader */}
          {isUnityLoading && (
            <div className="absolute inset-0 z-30 flex flex-col items-center justify-center p-6">
              <img
                src={playingGame.coverImage}
                alt={playingGame.title}
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-cover blur-2xl scale-110 opacity-45"
              />
              <div className="absolute inset-0 bg-slate-950/70" />
              <div
                className="relative z-10 w-full max-w-md rounded-3xl p-6 text-center space-y-4"
                style={liquidSurface}
              >
                <div className="text-xs tracking-widest uppercase text-white/50">Unity WebGL Runtime</div>
                <div className="text-xl font-bold">{playingGame.title}</div>
                <div className="w-full h-2.5 rounded-full bg-white/10 overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-200"
                    style={{ width: `${unityProgress}%`, background: resolvedAccentHex }}
                  />
                </div>
                <div className="text-xs font-mono tabular-nums text-white/65">{unityProgress}%</div>
              </div>
            </div>
          )}

          {/* Explicit Mirror Switch Toast Banner (never silently swaps sources) */}
          {mirrorSwitchBanner && (
            <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 z-50 px-3">
              <div
                className="pointer-events-auto flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-semibold text-white border border-cyan-400/45 shadow-xl"
                style={{
                  background: 'linear-gradient(155deg, rgba(14,24,44,0.92), rgba(8,14,28,0.94))',
                  backdropFilter: 'blur(20px)',
                }}
              >
                <Icon name="RefreshCw" size={13} className="text-cyan-300 shrink-0" />
                <span>
                  {isJa
                    ? `Mirrorを切り替えました（${mirrorSwitchBanner.sourceLabel}）`
                    : `Switched Mirror (${mirrorSwitchBanner.sourceLabel})`}
                </span>
              </div>
            </div>
          )}

          {/* Top-Right Persistent Capsule Control Pill */}
          <div
            className="absolute top-3 right-3 z-50 rounded-full px-2.5 py-1.5 flex items-center gap-1 text-white"
            style={{
              background: 'linear-gradient(155deg, rgba(14,19,34,0.82), rgba(7,10,20,0.88))',
              backdropFilter: 'blur(26px) saturate(185%)',
              boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.2), 0 12px 32px rgba(0,0,0,0.55)',
            }}
          >
            <button
              type="button"
              onClick={exitGameplay}
              className="w-8 h-8 rounded-full hover:bg-white/15 flex items-center justify-center transition cursor-pointer"
              title={isJa ? 'ホームへ戻る' : 'Back to Home'}
            >
              <Icon name="Home" size={15} />
            </button>

            <span className="px-2 text-xs font-semibold max-w-[140px] truncate hidden sm:inline">
              {playingGame.title}
            </span>

            {/* Mandatory Persistent Source Badge on Gameplay Screen (reflects ACTIVE mirror) */}
            {(() => {
              const curEntry = activeMirrorEntry || playingGame.normalizedEntry;
              const curBadge = getSourceBadgeForEntry(curEntry, isJa);
              return (
                <span
                  className="px-2 py-0.5 rounded-full text-[10px] font-bold border whitespace-nowrap flex items-center gap-1.5"
                  style={{
                    background: curBadge.isExternal
                      ? 'rgba(88, 28, 135, 0.72)'
                      : 'rgba(14, 165, 233, 0.2)',
                    borderColor: curBadge.isExternal
                      ? 'rgba(192, 132, 252, 0.5)'
                      : 'rgba(56, 189, 248, 0.4)',
                  }}
                >
                  <span className="w-1.5 h-1.5 rounded-full" style={{ background: curBadge.color }} />
                  <span>{curBadge.label}</span>
                </span>
              );
            })()}

            {/* Manual Multi-Source Mirror Picker Dropdown */}
            {playingGame.mirrors.length > 1 && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setMirrorPickerOpen((v) => !v)}
                  className="px-2 h-7 rounded-full bg-white/[0.1] hover:bg-white/[0.2] text-[10px] font-mono font-semibold text-cyan-200 flex items-center gap-1 transition cursor-pointer whitespace-nowrap"
                  title={isJa ? 'Mirror一覧から手動選択' : 'Pick Mirror Manually'}
                >
                  <Icon name="Globe" size={12} />
                  <span>
                    M{activeSourceMirrorIdx + 1}/{playingGame.mirrors.length}
                  </span>
                </button>
                {mirrorPickerOpen && (
                  <div
                    className="absolute right-0 mt-2 w-60 rounded-2xl p-2 border border-white/15 shadow-2xl space-y-1 z-50"
                    style={{
                      background: 'linear-gradient(160deg, rgba(14,20,36,0.96), rgba(7,10,20,0.98))',
                      backdropFilter: 'blur(24px)',
                    }}
                  >
                    <div className="px-2 py-1 text-[10px] font-semibold text-white/55 uppercase tracking-wider">
                      {isJa ? 'Mirror を選択（記憶されます）' : 'Select Mirror (Remembered)'}
                    </div>
                    {playingGame.mirrors.map((m, idx) => {
                      const mb = getSourceBadgeForEntry(m, isJa);
                      const isActive = idx === activeSourceMirrorIdx;
                      return (
                        <button
                          key={m.uid}
                          type="button"
                          onClick={() => handleSelectMirror(idx)}
                          className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl text-left text-xs transition cursor-pointer ${
                            isActive
                              ? 'bg-cyan-500/20 text-white border border-cyan-400/40'
                              : 'hover:bg-white/10 text-white/80'
                          }`}
                        >
                          <span className="flex items-center gap-1.5 truncate">
                            <span className="w-2 h-2 rounded-full shrink-0" style={{ background: mb.color }} />
                            <span className="font-semibold truncate">{mb.label}</span>
                          </span>
                          <span className="text-[9px] font-mono text-white/55 shrink-0">
                            {m.engineType}
                            {m.sizeBytes && m.sizeBytes > 2 * 1024 * 1024
                              ? ` · ${(m.sizeBytes / (1024 * 1024)).toFixed(1)}MB`
                              : ''}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {isRecording && (
              <span className="px-2 py-0.5 rounded-full bg-rose-500/25 text-rose-300 text-[10px] font-mono tabular-nums font-bold">
                ● REC {String(Math.floor(recordElapsedSec / 60)).padStart(2, '0')}:{String(recordElapsedSec % 60).padStart(2, '0')}
              </span>
            )}

            {!activeNativeMode && !activeMirrorEntry?.htmlContent && activeMirrorEntry?.sourceId === 'builtin' && playingGame.mirrors.length <= 1 && (
              <button
                type="button"
                onClick={() => switchToNextMirrorOrProxy(false)}
                className="px-2 h-7 rounded-full bg-white/[0.08] hover:bg-white/[0.16] text-[10px] font-mono font-semibold text-white/85 flex items-center gap-1 transition cursor-pointer whitespace-nowrap"
                title={
                  isJa
                    ? 'クリックでミラー / OSプロキシを切替'
                    : 'Click to cycle CDN Mirror / OS Proxy'
                }
              >
                <Icon name="Globe" size={12} />
                <span>{useOsProxy ? 'Proxy' : `M${mirrorIdx + 1}`}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                if (activeNativeMode) onReloadNative();
                else {
                  setFrameLoaded(false);
                  setIframeKey((k) => k + 1);
                }
              }}
              className="w-8 h-8 rounded-full hover:bg-white/15 flex items-center justify-center transition cursor-pointer"
              title={isJa ? '再読み込み' : 'Reload'}
            >
              <Icon name="RotateCcw" size={14} />
            </button>

            <button
              type="button"
              onClick={() => void handleToggleFav(playingGame.id)}
              className="w-8 h-8 rounded-full hover:bg-white/15 flex items-center justify-center transition cursor-pointer"
              title={isJa ? 'お気に入り' : 'Favorite'}
            >
              <Icon
                name="Heart"
                size={14}
                className={favorites.includes(playingGame.id) ? 'text-rose-400 fill-rose-400' : 'text-white/80'}
              />
            </button>

            <button
              type="button"
              onClick={() => {
                setChatOnlyOpen((prev) => !prev);
                setAudioPanelOpen(false);
              }}
              className="w-8 h-8 rounded-full hover:bg-white/15 flex items-center justify-center transition cursor-pointer"
              style={chatOnlyOpen ? { background: `rgba(${resolvedAccentRgb}, 0.25)`, color: resolvedAccentHex } : undefined}
              title={isJa ? 'チャット' : 'Chat'}
            >
              <Icon name="MessageSquare" size={14} />
            </button>

            <button
              type="button"
              onClick={() => gameAudioEngine.update({ masterMuted: !audioState.masterMuted })}
              className="w-8 h-8 rounded-full hover:bg-white/15 flex items-center justify-center transition cursor-pointer"
              title={isJa ? 'ミュート切替' : 'Mute'}
            >
              <Icon
                name={audioState.masterMuted ? 'VolumeX' : 'Volume2'}
                size={14}
                className={audioState.masterMuted ? 'text-rose-400' : 'text-white/85'}
              />
            </button>

            <button
              type="button"
              onClick={() => {
                setAudioPanelOpen((prev) => !prev);
                setChatOnlyOpen(false);
              }}
              className="w-8 h-8 rounded-full hover:bg-white/15 flex items-center justify-center transition cursor-pointer"
              style={audioPanelOpen ? { background: `rgba(${resolvedAccentRgb}, 0.25)`, color: resolvedAccentHex } : undefined}
              title={isJa ? '音量・10バンドEQ・立体音響' : 'Audio Mixer & 10-Band EQ'}
            >
              <Icon name="Sliders" size={14} />
            </button>

            <button
              type="button"
              onClick={() => {
                setOverlayOpen((prev) => !prev);
                setAudioPanelOpen(false);
                setChatOnlyOpen(false);
              }}
              className="px-2.5 h-8 rounded-full text-[11px] font-semibold flex items-center gap-1 transition cursor-pointer whitespace-nowrap"
              style={
                overlayOpen
                  ? { background: resolvedAccentHex, color: '#060a14' }
                  : { background: 'rgba(255,255,255,0.1)', color: '#ffffff' }
              }
              title={isJa ? 'ゲーム内オーバーレイ (Shift+Tab)' : 'Toggle Overlay (Shift+Tab)'}
            >
              <Icon name="Layers" size={13} />
              <span className="hidden md:inline">{isJa ? 'オーバーレイ' : 'Overlay'}</span>
            </button>
          </div>

          {/* Audio & 10-Band EQ Floating Modal */}
          {audioPanelOpen && (
            <div
              className="absolute inset-0 z-50 bg-black/45 backdrop-blur-md flex items-center justify-center p-4"
              onClick={() => setAudioPanelOpen(false)}
            >
              <GameHubAudioPanel onClose={() => setAudioPanelOpen(false)} />
            </div>
          )}

          {/* In-Game Overlay + Standalone Chat + Pinned Liquid Glass Stickies */}
          <GameHubOverlay
            game={playingGame}
            isOverlayOpen={overlayOpen}
            isChatOnlyOpen={chatOnlyOpen}
            onCloseOverlay={() => setOverlayOpen(false)}
            onCloseChatOnly={() => setChatOnlyOpen(false)}
            ratingSummary={ratings[playingGame.id] || { average: 0, count: 0 }}
            onSubmitVote={(score) => handleVote(playingGame.id, score)}
            isRecording={isRecording}
            recordElapsedSec={recordElapsedSec}
            onToggleRecord={() => void handleToggleRecord()}
            onCaptureScreenshot={handleCaptureScreenshot}
            stageRef={stageRef}
          />
        </div>
      )}

      {/* =====================================================================
          SOURCE MANAGER, CACHE & BLOCKLIST MODAL (Step 12-2)
         ===================================================================== */}
      {sourceManagerOpen && (() => {
        const cacheStats = getAllGameHubCacheStats();
        const cacheBySource = cacheStats.bySource;
        const formatKb = (bytes: number) =>
          bytes >= 1024 ? `${(bytes / 1024).toFixed(1)} KB` : `${bytes} B`;

        return (
          <div
            className="fixed inset-0 z-50 bg-black/65 backdrop-blur-md flex items-center justify-center p-4"
            onClick={() => setSourceManagerOpen(false)}
          >
            <div
              className="relative w-full max-w-2xl max-h-[86vh] flex flex-col rounded-3xl overflow-hidden border border-white/15 text-white"
              style={liquidSurface}
              onClick={(e) => e.stopPropagation()}
              data-cache-version={cacheVersion}
            >
              {/* Modal Header */}
              <div className="px-6 py-4 border-b border-white/10 flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className="w-9 h-9 rounded-xl flex items-center justify-center text-black shrink-0"
                    style={{ background: resolvedAccentHex }}
                  >
                    <Icon name="SlidersHorizontal" size={17} />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-base font-bold truncate">
                      {isJa ? 'ゲームソース・キャッシュ・非表示管理' : 'Game Sources, Cache & Blocklist'}
                    </h2>
                    <p className="text-[11px] text-white/55 truncate">
                      {isJa
                        ? `有効ソース合計 ${catalog.length} タイトル · キャッシュ使用量 ${formatKb(cacheStats.totalBytes)}`
                        : `${catalog.length} active titles · Cache usage ${formatKb(cacheStats.totalBytes)}`}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSourceManagerOpen(false)}
                  className="w-9 h-9 rounded-xl bg-white/[0.08] hover:bg-white/[0.16] flex items-center justify-center cursor-pointer shrink-0"
                  aria-label={isJa ? '閉じる' : 'Close'}
                >
                  <Icon name="X" size={16} />
                </button>
              </div>

              {/* Modal Body */}
              <div className="flex-1 overflow-y-auto p-6 space-y-6">
                {/* Action Row */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs text-white/60">
                    {isJa
                      ? '外部ソースはすべてサンドボックス（allow-same-origin 無効）で隔離実行されます。'
                      : 'All external sources run in isolated iframes without allow-same-origin.'}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        forceRefreshRef.current = true;
                        setCatalogReloadTick((t) => t + 1);
                      }}
                      className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-white/10 hover:bg-white/18 text-white flex items-center gap-1.5 cursor-pointer"
                    >
                      <Icon name="RefreshCw" size={13} />
                      <span>{isJa ? 'すべて再取得' : 'Refresh All'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        clearSourceCache();
                        setCacheVersion((v) => v + 1);
                        triggerDynamicIsland(
                          isJa ? '外部キャッシュを削除しました' : 'External Cache Cleared',
                          'Game Hub',
                          'Trash2'
                        );
                      }}
                      className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-rose-500/15 hover:bg-rose-500/25 text-rose-200 border border-rose-400/25 flex items-center gap-1.5 cursor-pointer"
                    >
                      <Icon name="Trash2" size={13} />
                      <span>{isJa ? 'キャッシュ全削除' : 'Clear Cache'}</span>
                    </button>
                  </div>
                </div>

                {/* Registered Sources List */}
                <div className="space-y-3">
                  <div className="text-xs font-semibold text-white/60 uppercase tracking-wider">
                    {isJa ? '登録済みカタログソース' : 'Registered Catalog Sources'}
                  </div>

                  {REGISTERED_GAME_ADAPTERS.map((adapter) => {
                    const enabled = isSourceEnabledInConfig(adapter, sourceConfig);
                    const runtime = sourceStates[adapter.meta.id];
                    const cacheInfo = cacheBySource[adapter.meta.id];
                    const draft = endpointDrafts[adapter.meta.id] ?? getEffectiveEndpoint(adapter, sourceConfig) ?? '';
                    const errText = endpointError[adapter.meta.id];

                    return (
                      <div
                        key={adapter.meta.id}
                        className="rounded-2xl p-4 border border-white/10 bg-white/[0.03] space-y-3"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className="w-2.5 h-2.5 rounded-full shrink-0"
                                style={{ background: adapter.meta.badgeColor }}
                              />
                              <span className="text-sm font-bold text-white">
                                {isJa ? adapter.meta.labelJa : adapter.meta.label}
                              </span>
                              <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-white/10 text-white/80">
                                {adapter.meta.isExternal
                                  ? isJa ? '外部ソース' : 'External'
                                  : isJa ? '内蔵コア' : 'Built-in'}
                              </span>
                              {runtime && (
                                <span
                                  className={`px-2 py-0.5 rounded-md text-[10px] font-mono ${
                                    runtime.status === 'error'
                                      ? 'bg-rose-500/20 text-rose-200'
                                      : runtime.status === 'loading'
                                      ? 'bg-amber-500/20 text-amber-200'
                                      : runtime.status === 'cached-stale'
                                      ? 'bg-amber-500/20 text-amber-100'
                                      : runtime.status === 'disabled'
                                      ? 'bg-white/10 text-white/50'
                                      : 'bg-emerald-500/20 text-emerald-200'
                                  }`}
                                >
                                  {runtime.status} · {runtime.itemCount}
                                  {runtime.droppedCount > 0 ? ` (-${runtime.droppedCount})` : ''}
                                </span>
                              )}
                              {cacheInfo && (
                                <span className="text-[10px] font-mono text-white/50">
                                  {formatKb(cacheInfo.bytes)}
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-white/60 leading-relaxed">
                              {isJa ? adapter.meta.descriptionJa : adapter.meta.description}
                            </p>
                            {(adapter.meta.rightsNotice || adapter.meta.rightsNoticeJa) && (
                              <p className="text-[10px] text-white/45">
                                {isJa ? adapter.meta.rightsNoticeJa || adapter.meta.rightsNotice : adapter.meta.rightsNotice || adapter.meta.rightsNoticeJa}
                              </p>
                            )}
                            {runtime?.errorMessage && (
                              <p className="text-[11px] text-amber-300 leading-relaxed">
                                {runtime.errorMessage}
                              </p>
                            )}
                          </div>

                          <div className="shrink-0">
                            {adapter.meta.id === 'builtin' ? (
                              <span className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-sky-500/20 text-sky-200 border border-sky-400/30">
                                {isJa ? '常時ON' : 'Always ON'}
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleToggleSource(adapter.meta.id, !enabled)}
                                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                                  enabled
                                    ? 'text-black'
                                    : 'bg-white/10 hover:bg-white/15 text-white/70'
                                }`}
                                style={enabled ? { background: resolvedAccentHex } : undefined}
                              >
                                {enabled ? 'ON' : 'OFF'}
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Configurable HTTPS Endpoint for External Sources */}
                        {adapter.meta.isExternal && adapter.meta.defaultEndpoint && (
                          <div className="pt-2 border-t border-white/[0.08] space-y-1.5">
                            <label className="text-[11px] text-white/55 block">
                              {isJa ? 'カタログ API エンドポイント（https:// のみ）' : 'Catalog API Endpoint (https:// only)'}
                            </label>
                            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                              <input
                                type="url"
                                value={draft}
                                onChange={(e) =>
                                  setEndpointDrafts((prev) => ({
                                    ...prev,
                                    [adapter.meta.id]: e.target.value,
                                  }))
                                }
                                placeholder={adapter.meta.defaultEndpoint}
                                className="flex-1 min-w-0 px-3 py-1.5 rounded-xl bg-black/35 border border-white/15 text-xs font-mono text-white placeholder-white/35 outline-none focus:border-sky-400/60"
                              />
                              <button
                                type="button"
                                onClick={() => handleSaveEndpoint(adapter.meta.id)}
                                className="px-3 py-1.5 rounded-xl text-xs font-semibold text-black cursor-pointer shrink-0"
                                style={{ background: resolvedAccentHex }}
                              >
                                {isJa ? '保存して再取得' : 'Save'}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  const def = adapter.meta.defaultEndpoint || '';
                                  setEndpointDrafts((prev) => ({ ...prev, [adapter.meta.id]: def }));
                                  setEndpointError((prev) => ({ ...prev, [adapter.meta.id]: '' }));
                                  const next = setSourceEndpoint(adapter.meta.id, '');
                                  clearSourceCache(adapter.meta.id);
                                  setSourceConfig(next);
                                  setCacheVersion((v) => v + 1);
                                  forceRefreshRef.current = true;
                                  setCatalogReloadTick((t) => t + 1);
                                }}
                                className="px-2.5 py-1.5 rounded-xl text-xs font-medium bg-white/10 hover:bg-white/15 text-white/80 cursor-pointer shrink-0"
                              >
                                {isJa ? '初期値' : 'Reset'}
                              </button>
                            </div>
                            {errText && (
                              <p className="text-[11px] text-rose-300">{errText}</p>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Mirror Unification Statistics & Unmerge Overrides */}
                <div className="space-y-2.5 pt-2 border-t border-white/10">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-semibold text-white/60 uppercase tracking-wider">
                      {isJa ? 'ミラー統合統計' : 'Mirror Unification Stats'}
                    </div>
                    {unmergedGroupKeys.length > 0 && (
                      <button
                        type="button"
                        onClick={handleResetUnmergedGroups}
                        className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 border border-amber-400/30 cursor-pointer"
                      >
                        {isJa
                          ? `統合解除をリセット (${unmergedGroupKeys.length})`
                          : `Reset Unmerged (${unmergedGroupKeys.length})`}
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                    <div className="rounded-xl p-2.5 bg-white/[0.04] border border-white/[0.08]">
                      <div className="text-base font-mono font-bold text-white">
                        {unificationStats.rawEntryCount}
                      </div>
                      <div className="text-[10px] text-white/55">
                        {isJa ? '統合前エントリ' : 'Raw Entries'}
                      </div>
                    </div>
                    <div className="rounded-xl p-2.5 bg-white/[0.04] border border-white/[0.08]">
                      <div className="text-base font-mono font-bold text-cyan-300">
                        {unificationStats.unifiedCardCount}
                      </div>
                      <div className="text-[10px] text-white/55">
                        {isJa ? '統合後カード数' : 'Unified Cards'}
                      </div>
                    </div>
                    <div className="rounded-xl p-2.5 bg-white/[0.04] border border-white/[0.08]">
                      <div className="text-base font-mono font-bold text-emerald-300">
                        {unificationStats.mergedGroupCount}
                      </div>
                      <div className="text-[10px] text-white/55">
                        {isJa ? '統合グループ数' : 'Merged Groups'}
                      </div>
                    </div>
                    <div className="rounded-xl p-2.5 bg-white/[0.04] border border-white/[0.08]">
                      <div className="text-base font-mono font-bold text-amber-300">
                        {unificationStats.maxMirrors}
                      </div>
                      <div className="text-[10px] text-white/55">
                        {isJa ? '最大Mirror数' : 'Max Mirrors'}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Blocklist Section (Game-Level & Individual Mirror-Level) */}
                <div className="space-y-2.5 pt-2 border-t border-white/10">
                  <div className="flex items-center justify-between">
                    <div className="text-xs font-semibold text-white/60 uppercase tracking-wider">
                      {isJa
                        ? `非表示（ブロック）リスト (ゲーム ${blocklist.blockedGameUids.length} / Mirror ${blocklist.blockedSourceKeys.length})`
                        : `Hidden / Blocked (Games ${blocklist.blockedGameUids.length} / Mirrors ${blocklist.blockedSourceKeys.length})`}
                    </div>
                  </div>
                  {blocklist.blockedGameUids.length === 0 && blocklist.blockedSourceKeys.length === 0 ? (
                    <div className="rounded-2xl p-4 bg-white/[0.03] border border-white/[0.07] text-xs text-white/50">
                      {isJa
                        ? '非表示にしたゲームやMirrorはありません。詳細モーダルからゲーム単位・個別Mirror単位で除外できます。'
                        : 'No hidden games or mirrors. Use any game detail modal to hide an entire title or a single source mirror.'}
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      {blocklist.blockedGameUids.map((uid) => (
                        <div
                          key={uid}
                          className="flex items-center justify-between gap-3 px-3.5 py-2 rounded-xl bg-white/[0.04] border border-white/10"
                        >
                          <span className="text-xs font-mono text-white/80 truncate">{uid}</span>
                          <button
                            type="button"
                            onClick={() => handleUnblockGame(uid)}
                            className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-white/10 hover:bg-white/20 text-white cursor-pointer shrink-0"
                          >
                            {isJa ? '再表示' : 'Restore'}
                          </button>
                        </div>
                      ))}
                      {blocklist.blockedSourceKeys.map((sk) => (
                        <div
                          key={`mirror-${sk}`}
                          className="flex items-center justify-between gap-3 px-3.5 py-2 rounded-xl bg-amber-500/[0.06] border border-amber-400/20"
                        >
                          <span className="text-xs font-mono text-amber-200 truncate">
                            [Mirror] {sk}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleUnblockSingleMirror(sk)}
                            className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-white/10 hover:bg-white/20 text-white cursor-pointer shrink-0"
                          >
                            {isJa ? 'Mirror復元' : 'Restore Mirror'}
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
