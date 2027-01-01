import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Icon } from '../Icon';
import { MaterialSymbol } from '../MaterialSymbols';
import { useOS } from '../OSContext';
import { LiquidGlassFilterProvider } from '../ui/liquidGlass';
import { MUSIC_SETTINGS_CHANGED_EVENT } from '../shellSettingsSync';
import {
  STORAGE_LIMITS,
  safeSetJson,
  trimArrayByCountAndBytes,
} from '../storageGuard';
import {
  CLOUD_DOMAIN_UPDATED_EVENT,
  scheduleDomainSyncPush,
  type CloudDomainUpdatedDetail,
} from '../cloudSyncDomains';
import {
  globalAudio,
  type GlobalAudioState,
  type DjFadeCurve,
} from '../globalAudioManager';
import { RoundedPlayPauseIcon, RoundedSkipIcon } from './MusicTransportIcons';
import {
  type MonochromeTrack,
  type LyricLine,
  type MusicArtistCard,
  type MusicAlbumCard,
  type HierarchicalSearchResult,
  type ArtistDetailData,
  searchMusicHierarchical,
  fetchArtistDetail,
  fetchAlbumDetail,
  fetchSynchronizedLyricsFromLrclib,
  isUnsyncedLyricLines,
  isBuiltInCatalogLyrics,
  deriveTrackQualityTier,
  parseLrcLyrics,
  formatLyricsToLrc,
  buildTrackDownloadUrl,
  getMusicSettings,
  saveMusicSettings,
  type MusicSettingsConfig,
} from '../proxyService';
import { resolveBackendUrl } from '../backendConfig';
import { setMusicAppMounted } from '../musicBridge';
import {
  glassiumConnect,
  type GlassiumConnectSnapshot,
  type ConnectTransferPayload,
  type ConnectRemoteCommand,
} from '../glassiumConnectService';
import {
  loadPhysilyricsConfig,
  savePhysilyricsConfig,
  type PhysilyricsConfig,
} from './PhysilyricsEngine';
import {
  MusicLyricsOverlay,
  loadLyricsGraphicsPreset,
  saveLyricsGraphicsPreset,
  LYRICS_GRAPHICS_PRESET_META,
  type LyricsGraphicsPreset,
} from './MusicLyricsOverlay';
import {
  LYRIC_OFFSET_CHANGED_EVENT,
  VOCAL_LEAD_SECONDS,
  applyEffectiveLyricClock,
  clearLocalCustomSyncedLyrics,
  loadLocalCustomSyncedLyrics,
  saveLocalCustomSyncedLyrics,
} from './monochromeLyricsEngine';
import {
  MusicSidebar,
  MusicAboutModal,
  type MusicSidebarPage,
} from './MusicSidebar';
import { MusicTopBar } from './MusicTopBar';
import {
  MUSIC_DISCOVERY_CATEGORIES,
  MusicCategoryDetailView,
  MusicHomeMixedFeed,
  MusicHomeSubTabs,
  MusicTrendingCategoriesView,
  type CategoryCacheEntry,
} from './MusicDiscoverySections';
import { MusicLibraryView, type MusicLibrarySubTab } from './MusicLibraryView';
import {
  MusicRecentHistoryView,
  normalizePlayHistoryStore,
  type PlayHistoryEntry,
} from './MusicRecentHistoryView';
import {
  type LocalAudioMeta,
  deleteLocalAudioFile,
  getLocalAudioBlobUrl,
  listLocalAudioFiles,
  localAudioMetaToTrack,
  saveLocalAudioFiles,
} from '../musicLocalAudioStore';
import { MusicLyricsSidePanel } from './MusicLyricsSidePanel';
import {
  LYRIC_ENGINE_SETTINGS_CHANGED_EVENT,
  NATIVE_PROVIDER_META,
  clearMultiSourceClientCacheForTrack,
  fetchMultiSourceLyricsBundle,
  getEnabledNativeProviders,
  loadLyricsEngineSettings,
  loadTrackPreferredLyricsSource,
  saveLyricsEngineSettings,
  saveTrackPreferredLyricsSource,
  type LyricsEngineSettings,
  type LyricsSyncEngineMode,
  type NativeLyricsProviderId,
  type ResolvedLyricsBundle,
} from './multiSourceLyricsService';
import { LyricsSyncModeSwitcher } from './MusicLyricsSourceFooter';
import {
  QualityBadgeChip,
  AudioQualityDiagnosticsPopover,
  GlassiumConnectPopover,
  QueueHistoryDrawer,
  SourceVerificationPopover,
  TidalProxyManagerSection,
} from './MusicConnectQualityPopovers';
import {
  type MusicTasteEvent,
  type MixedHomeFeedItem,
  loadOrMigrateTasteEvents,
  loadTasteEvents,
  appendTasteEvent,
  clearStoredTasteEvents,
  isTasteBaselineCleared,
  setTasteBaselineCleared,
  computeMusicTasteProfile,
  rerankSearchResultsByTaste,
  getBlendedMixSeedQueries,
  buildBlendedHomeMix,
} from '../musicTasteEngine';
import { MusicEqualizerPanel } from './MusicEqualizerPanel';
import { MusicSettingsPage } from './MusicSettingsPage';
import {
  MusicArtistDetailPage,
  MusicAlbumDetailPage,
  MusicTrackDetailPage,
  buildTrackLiquidMenuItems,
} from './MusicDetailPages';
import { MusicLiquidMenu, useAnimatedPopoverPresence } from './MusicLiquidMenu';
import {
  buildDynamicBackgroundGradient,
  extractDominantArtworkColor,
  resolveOsAccentHex,
} from './musicThemeColor';
import {
  type MusicPreferences,
  getMusicPreferences,
  saveMusicPreferences,
  resetMusicPreferences,
  subscribeMusicPreferences,
  resolveMusicTheme,
  resolveMusicFontFamily,
} from '../musicPreferencesStore';

/* ============================================================================
   Types & Persistent Local Storage Stores
   ============================================================================ */
type MainPage = MusicSidebarPage;
type HomeSubTab = 'home' | 'trending';
type LibrarySubTab = MusicLibrarySubTab;
type RepeatMode = 'off' | 'all' | 'one';
type SleepTimerMode = 'off' | '15' | '30' | '60' | 'end-of-track';

interface NavSnapshot {
  page: MainPage;
  homeSubTab: HomeSubTab;
  libraryTab: LibrarySubTab;
  drillView: DrillView;
}

interface CustomPlaylist {
  id: string;
  name: string;
  createdAt: number;
  tracks: MonochromeTrack[];
}

interface MonthlyPlayEntry {
  track: MonochromeTrack;
  count: number;
  lastPlayedAt: number;
}

type MonthlyPlayStore = Record<string, Record<string, MonthlyPlayEntry>>;

function getCurrentMonthKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

const OFFLINE_LYRICS_TTL_MS = 14 * 24 * 60 * 60 * 1000; // 14 days
const OFFLINE_LYRICS_SCHEMA_VERSION = 3;

interface DownloadedOfflineEntry {
  track: MonochromeTrack;
  lyrics: LyricLine[];
  savedAt: number;
  lyricsSavedAt?: number;
  lyricsVersion?: number;
  lyricsDurationSec?: number;
  lyricsUnsynced?: boolean;
}

type DrillView =
  | { kind: 'none' }
  | { kind: 'artist'; artistName: string }
  | { kind: 'album'; album: MusicAlbumCard }
  | { kind: 'track'; track: MonochromeTrack }
  | { kind: 'playlist'; playlistId: string }
  | { kind: 'category'; categoryId: string };

interface ActivePopoverState {
  source: boolean;
  quality: boolean;
  connect: boolean;
  eq: boolean;
  dj: boolean;
  sleep: boolean;
  settings: boolean;
}

const STORAGE_KEYS = {
  favTracks: 'glassium_music_v6_fav_tracks',
  favAlbums: 'glassium_music_v6_fav_albums',
  favArtists: 'glassium_music_v6_fav_artists',
  playlists: 'glassium_music_v6_playlists',
  history: 'glassium_music_v6_history',
  downloaded: 'glassium_music_v6_downloaded',
  autoHideSidebar: 'glassium_music_v6_autohide_sidebar',
  sidebarCompact: 'glassium_music_v6_sidebar_compact',
  libraryExpanded: 'glassium_music_v6_sidebar_library_expanded',
  monthlyPlays: 'glassium_music_v6_monthly_plays',
};

function isSameDrillView(a: DrillView, b: DrillView): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind === 'artist' && b.kind === 'artist') return a.artistName === b.artistName;
  if (a.kind === 'album' && b.kind === 'album') return a.album.id === b.album.id;
  if (a.kind === 'track' && b.kind === 'track') return a.track.id === b.track.id;
  if (a.kind === 'playlist' && b.kind === 'playlist') return a.playlistId === b.playlistId;
  if (a.kind === 'category' && b.kind === 'category') return a.categoryId === b.categoryId;
  return true;
}

function isSameNavSnapshot(a: NavSnapshot, b: NavSnapshot): boolean {
  return (
    a.page === b.page &&
    a.homeSubTab === b.homeSubTab &&
    a.libraryTab === b.libraryTab &&
    isSameDrillView(a.drillView, b.drillView)
  );
}

function getNavSnapshotKey(nav: NavSnapshot): string {
  const d = nav.drillView;
  const drillKey =
    d.kind === 'artist'
      ? `artist:${d.artistName}`
      : d.kind === 'album'
      ? `album:${d.album.id}`
      : d.kind === 'track'
      ? `track:${d.track.id}`
      : d.kind === 'playlist'
      ? `playlist:${d.playlistId}`
      : d.kind === 'category'
      ? `category:${d.categoryId}`
      : 'none';
  return `${nav.page}|${nav.homeSubTab}|${nav.libraryTab}|${drillKey}`;
}

function safeLoadJson<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeSaveJson(key: string, value: unknown): void {
  const payload =
    key === STORAGE_KEYS.history && Array.isArray(value)
      ? trimArrayByCountAndBytes(
          value,
          STORAGE_LIMITS.musicHistoryMaxCount,
          STORAGE_LIMITS.musicHistoryMaxBytes,
          true
        )
      : value;
  safeSetJson(key, payload);
}

function formatDuration(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '--:--';
  const s = Math.floor(sec);
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

function formatElapsed(sec: number): string {
  const s = Math.max(0, Math.floor(Number.isFinite(sec) ? sec : 0));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

function isAlbumDuplicateOfTitle(title: string, album?: string): boolean {
  if (!album) return true;
  const trimmed = album.trim();
  if (!trimmed || trimmed === 'Single / Album') return true;
  const normalize = (s: string) =>
    s
      .toLowerCase()
      .replace(/\s*[-–—]\s*(?:single|ep)\s*$/i, '')
      .replace(/\s*\((?:single|ep)\)\s*$/i, '')
      .replace(/[^a-z0-9\u3040-\u30ff\u4e00-\u9faf]+/g, '')
      .trim();
  const nTitle = normalize(title);
  const nAlbum = normalize(trimmed);
  return Boolean(nTitle && nAlbum && nTitle === nAlbum);
}

function formatTotalMinutes(tracks: MonochromeTrack[], isJa: boolean): string {
  const totalSec = tracks.reduce((acc, t) => acc + (Number(t.duration) || 0), 0);
  const mins = Math.max(1, Math.round(totalSec / 60));
  return isJa ? `約 ${mins} 分` : `${mins} min`;
}

function reorderList<T>(list: T[], fromIndex: number, toIndex: number): T[] {
  if (fromIndex < 0 || toIndex < 0 || fromIndex >= list.length || toIndex >= list.length) {
    return list;
  }
  const copy = [...list];
  const [moved] = copy.splice(fromIndex, 1);
  copy.splice(toIndex, 0, moved);
  return copy;
}

/* ============================================================================
   Main Application: SynthVisualizerApp (Glassium Music)
   ============================================================================ */
export function SynthVisualizerApp({ initialTab }: { initialTab?: string } = {}) {
  const {
    language,
    theme,
    accentColor,
    liteMode,
    user,
    shellSyncStatus,
    acquireWakeLock,
    releaseWakeLock,
  } = useOS();
  const isJa = language === 'ja';
  const osIsDark = theme === 'dark';

  const osAccentHex = useMemo(() => resolveOsAccentHex(accentColor), [accentColor]);
  const [artworkDominantHex, setArtworkDominantHex] = useState<string | null>(null);

  // Unified Music Preferences (Appearance, Swipe, DSP, Scrobble, Sidebar, Blocked Items)
  const [musicPrefs, setMusicPrefs] = useState<MusicPreferences>(() => getMusicPreferences());
  useEffect(() => subscribeMusicPreferences(setMusicPrefs), []);
  const handleUpdateMusicPrefs = useCallback((patch: Partial<MusicPreferences>) => {
    const next = saveMusicPreferences(patch);
    setMusicPrefs(next);
  }, []);
  const activeMusicTheme = useMemo(
    () => resolveMusicTheme(musicPrefs, osIsDark, osAccentHex, artworkDominantHex),
    [musicPrefs, osIsDark, osAccentHex, artworkDominantHex]
  );
  const isDark = activeMusicTheme.isDark;
  const accentHex = activeMusicTheme.accent;
  const accentFgHex = activeMusicTheme.accentText;

  // Core Navigation History Stack (supports Back/Forward + horizontal finger swipe)
  const [navHistory, setNavHistory] = useState<NavSnapshot[]>(() => [
    {
      page: initialTab === 'search' ? 'search' : 'browse',
      homeSubTab: 'home',
      libraryTab: 'songs',
      drillView: { kind: 'none' },
    },
  ]);
  const [navIndex, setNavIndex] = useState<number>(0);
  const [navDirection, setNavDirection] = useState<1 | -1 | 0>(0);

  const currentNav = navHistory[navIndex] || navHistory[0];
  const activePage = currentNav.page;
  const homeSubTab = currentNav.homeSubTab;
  const libraryTab = currentNav.libraryTab;
  const drillView = currentNav.drillView;
  const canGoBack = navIndex > 0;
  const canGoForward = navIndex < navHistory.length - 1;

  const navHistoryRef = useRef(navHistory);
  const navIndexRef = useRef(navIndex);
  navHistoryRef.current = navHistory;
  navIndexRef.current = navIndex;

  const navigateTo = useCallback(
    (patch: Partial<NavSnapshot>, options?: { replace?: boolean; direction?: 1 | -1 | 0 }) => {
      const curr = navHistoryRef.current[navIndexRef.current] || navHistoryRef.current[0];
      const next: NavSnapshot = {
        page: patch.page ?? curr.page,
        homeSubTab: patch.homeSubTab ?? curr.homeSubTab,
        libraryTab: patch.libraryTab ?? curr.libraryTab,
        drillView: patch.drillView ?? curr.drillView,
      };
      if (isSameNavSnapshot(curr, next)) return;

      setNavDirection(options?.direction ?? 1);
      if (options?.replace) {
        setNavHistory((prev) => prev.map((item, idx) => (idx === navIndexRef.current ? next : item)));
      } else {
        const sliced = navHistoryRef.current.slice(0, navIndexRef.current + 1);
        const appended = [...sliced, next].slice(-50);
        setNavHistory(appended);
        setNavIndex(appended.length - 1);
      }
    },
    []
  );

  const goBack = useCallback(() => {
    if (navIndexRef.current <= 0) return;
    setNavDirection(-1);
    setNavIndex((i) => Math.max(0, i - 1));
  }, []);

  const goForward = useCallback(() => {
    if (navIndexRef.current >= navHistoryRef.current.length - 1) return;
    setNavDirection(1);
    setNavIndex((i) => Math.min(navHistoryRef.current.length - 1, i + 1));
  }, []);

  // Horizontal Swipe Gesture State (live drag-follow + back/forward navigation)
  const [swipeDragX, setSwipeDragX] = useState<number>(0);
  const swipeGestureRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    startTime: number;
    locked: 'none' | 'horizontal' | 'vertical';
  } | null>(null);

  const activeMusicFontFamily = useMemo(
    () => resolveMusicFontFamily(musicPrefs),
    [musicPrefs]
  );
  useEffect(() => {
    globalAudio.setAudioDspPreferences({
      exponentialVolume: musicPrefs.exponentialVolume,
      replayGainMode: musicPrefs.replayGainMode,
      replayGainPreampDb: musicPrefs.replayGainPreampDb,
      monoAudio: musicPrefs.monoAudio,
      pauseOnMute: musicPrefs.pauseOnMute,
      preservePitch: musicPrefs.preservePitch,
      skipSilence: musicPrefs.skipSilence,
    });
  }, [
    musicPrefs.exponentialVolume,
    musicPrefs.replayGainMode,
    musicPrefs.replayGainPreampDb,
    musicPrefs.monoAudio,
    musicPrefs.pauseOnMute,
    musicPrefs.preservePitch,
    musicPrefs.skipSilence,
  ]);

  const handleViewportPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!musicPrefs.swipeNavEnabled) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      const target = e.target as HTMLElement | null;
      if (!target) return;
      // Do not hijack inputs, textareas, sliders, or horizontally scrollable strips
      if (target.closest('input, textarea, select, [data-no-swipe]')) return;
      let el: HTMLElement | null = target;
      while (el && el !== e.currentTarget) {
        const style = window.getComputedStyle(el);
        if (
          (style.overflowX === 'auto' || style.overflowX === 'scroll') &&
          el.scrollWidth > el.clientWidth + 6
        ) {
          return;
        }
        el = el.parentElement;
      }
      swipeGestureRef.current = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        startTime: performance.now(),
        locked: 'none',
      };
    },
    [musicPrefs.swipeNavEnabled]
  );

  const handleViewportPointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const g = swipeGestureRef.current;
      if (!g || g.pointerId !== e.pointerId || !musicPrefs.swipeNavEnabled) return;
      const dx = e.clientX - g.startX;
      const dy = e.clientY - g.startY;

      if (g.locked === 'none') {
        if (Math.abs(dx) < 14 && Math.abs(dy) < 14) return;
        if (Math.abs(dy) > Math.abs(dx) * 0.8) {
          g.locked = 'vertical';
          return;
        }
        g.locked = 'horizontal';
      }
      if (g.locked !== 'horizontal') return;

      const effectiveDx = musicPrefs.swipeNavReversed ? -dx : dx;
      if (effectiveDx > 0) {
        setSwipeDragX(canGoBack ? Math.min(dx * 0.68, 200) : Math.min(dx * 0.14, 24));
      } else {
        setSwipeDragX(canGoForward ? Math.max(dx * 0.68, -200) : Math.max(dx * 0.14, -24));
      }
    },
    [canGoBack, canGoForward, musicPrefs.swipeNavEnabled, musicPrefs.swipeNavReversed]
  );

  const finishViewportSwipe = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const g = swipeGestureRef.current;
      if (!g || g.pointerId !== e.pointerId) return;
      swipeGestureRef.current = null;
      if (g.locked === 'horizontal' && musicPrefs.swipeNavEnabled) {
        const dx = e.clientX - g.startX;
        const effectiveDx = musicPrefs.swipeNavReversed ? -dx : dx;
        const elapsed = Math.max(16, performance.now() - g.startTime);
        const velocity = Math.abs(dx) / elapsed;
        const triggered = Math.abs(dx) >= 72 || (velocity >= 0.45 && Math.abs(dx) >= 40);
        if (triggered) {
          if (effectiveDx > 0 && canGoBack) {
            goBack();
          } else if (effectiveDx < 0 && canGoForward) {
            goForward();
          }
        }
      }
      setSwipeDragX(0);
    },
    [canGoBack, canGoForward, goBack, goForward, musicPrefs.swipeNavEnabled, musicPrefs.swipeNavReversed]
  );

  const [autoHideSidebarOnSearch, setAutoHideSidebarOnSearch] = useState<boolean>(() => {
    const saved = safeLoadJson<boolean | null>(STORAGE_KEYS.autoHideSidebar, null);
    return saved === null ? true : Boolean(saved);
  });
  const [sidebarCompactPref, setSidebarCompactPref] = useState<boolean>(() =>
    Boolean(safeLoadJson<boolean>(STORAGE_KEYS.sidebarCompact, false))
  );
  const [sidebarCompact, setSidebarCompact] = useState<boolean>(() =>
    Boolean(safeLoadJson<boolean>(STORAGE_KEYS.sidebarCompact, false))
  );
  const [librarySidebarExpanded, setLibrarySidebarExpanded] = useState<boolean>(() => {
    const saved = safeLoadJson<boolean | null>(STORAGE_KEYS.libraryExpanded, null);
    return saved === null ? true : Boolean(saved);
  });
  const [aboutModalOpen, setAboutModalOpen] = useState<boolean>(false);

  // Audio State (Zero hardcoded initial track — starts null unless already playing)
  const [audioState, setAudioState] = useState<GlobalAudioState>(() => globalAudio.getState());
  const [musicSettings, setMusicSettings] = useState<MusicSettingsConfig>(() => getMusicSettings());
  const [shuffleMode, setShuffleMode] = useState<boolean>(false);
  const [repeatMode, setRepeatMode] = useState<RepeatMode>('off');
  const [sleepTimerMode, setSleepTimerMode] = useState<SleepTimerMode>('off');
  const [sleepTimerEndsAt, setSleepTimerEndsAt] = useState<number | null>(null);
  const [sleepCountdownSec, setSleepCountdownSec] = useState<number>(0);

  // Queue, Timestamped History & Local Monthly Top Counter
  const [priorityQueue, setPriorityQueue] = useState<MonochromeTrack[]>([]);
  const [upNextQueue, setUpNextQueue] = useState<MonochromeTrack[]>([]);
  const [playHistory, setPlayHistory] = useState<PlayHistoryEntry[]>(() =>
    normalizePlayHistoryStore(safeLoadJson<unknown>(STORAGE_KEYS.history, []))
  );
  const playHistoryTracks = useMemo<MonochromeTrack[]>(
    () => playHistory.map((e) => e.track),
    [playHistory]
  );
  const [monthlyPlays, setMonthlyPlays] = useState<MonthlyPlayStore>(() =>
    safeLoadJson<MonthlyPlayStore>(STORAGE_KEYS.monthlyPlays, {})
  );

  // Library Persistent Stores (6 tabs: Songs, Albums, Artists, Playlists, Local Files, Downloaded)
  const [favoriteTracks, setFavoriteTracks] = useState<MonochromeTrack[]>(() =>
    safeLoadJson<MonochromeTrack[]>(STORAGE_KEYS.favTracks, [])
  );
  const [favoriteAlbums, setFavoriteAlbums] = useState<MusicAlbumCard[]>(() =>
    safeLoadJson<MusicAlbumCard[]>(STORAGE_KEYS.favAlbums, [])
  );
  const [favoriteArtists, setFavoriteArtists] = useState<MusicArtistCard[]>(() =>
    safeLoadJson<MusicArtistCard[]>(STORAGE_KEYS.favArtists, [])
  );
  const [customPlaylists, setCustomPlaylists] = useState<CustomPlaylist[]>(() =>
    safeLoadJson<CustomPlaylist[]>(STORAGE_KEYS.playlists, [])
  );
  const [localAudioFiles, setLocalAudioFiles] = useState<LocalAudioMeta[]>([]);
  const [downloadedEntries, setDownloadedEntries] = useState<DownloadedOfflineEntry[]>(() =>
    safeLoadJson<DownloadedOfflineEntry[]>(STORAGE_KEYS.downloaded, [])
  );

  // Blended Home Mix & Category Artwork Cards Data
  const [blendedMixItems, setBlendedMixItems] = useState<MixedHomeFeedItem[]>([]);
  const [featuredNewAlbums, setFeaturedNewAlbums] = useState<MusicAlbumCard[]>([]);
  const [isLoadingBlendedMix, setIsLoadingBlendedMix] = useState<boolean>(false);
  const [mixRefreshNonce, setMixRefreshNonce] = useState<number>(0);
  const [categoryCache, setCategoryCache] = useState<Record<string, CategoryCacheEntry>>({});
  const categoryCacheRef = useRef<Record<string, CategoryCacheEntry>>({});
  categoryCacheRef.current = categoryCache;

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [searchResults, setSearchResults] = useState<HierarchicalSearchResult>({
    artists: [],
    albums: [],
    tracks: [],
  });
  const [isSearching, setIsSearching] = useState<boolean>(false);
  const [searchRetryNonce, setSearchRetryNonce] = useState<number>(0);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  // Local Music Taste Profile (100% client-local)
  const [tasteCleared, setTasteCleared] = useState<boolean>(() => isTasteBaselineCleared());
  const [tasteEvents, setTasteEvents] = useState<MusicTasteEvent[]>(() =>
    loadOrMigrateTasteEvents(
      normalizePlayHistoryStore(safeLoadJson<unknown>(STORAGE_KEYS.history, [])).map((e) => e.track)
    )
  );
  const [confirmTasteReset, setConfirmTasteReset] = useState<boolean>(false);
  const playbackSessionRef = useRef<{
    track: MonochromeTrack;
    startedAt: number;
    maxProgressSec: number;
    durationSec: number;
    verifiedPlayed: boolean;
    completionRecorded: boolean;
  } | null>(null);
  const lastVerifiedPlayRef = useRef<{ trackId: string; at: number } | null>(null);

  const pushTasteSignal = useCallback(
    (input: Omit<MusicTasteEvent, 'id' | 'timestamp'>) => {
      setTasteEvents((prev) => appendTasteEvent(prev, input));
    },
    []
  );

  const tasteProfile = useMemo(
    () =>
      computeMusicTasteProfile({
        events: tasteEvents,
        favoriteTracks,
        favoriteArtists,
        playlists: customPlaylists,
        playHistory: playHistoryTracks,
        includeLibrarySnapshot: !tasteCleared,
      }),
    [tasteEvents, favoriteTracks, favoriteArtists, customPlaylists, playHistoryTracks, tasteCleared]
  );

  const displayedSearchResults = useMemo(
    () =>
      rerankSearchResultsByTaste(searchResults, searchQuery, tasteProfile, {
        enabled: musicSettings.tasteRerankEnabled,
        strictOfficialOnly: musicSettings.strictOfficialOnly,
      }),
    [
      searchResults,
      searchQuery,
      tasteProfile,
      musicSettings.tasteRerankEnabled,
      musicSettings.strictOfficialOnly,
    ]
  );

  const blendedMixSeedKey = useMemo(() => {
    const seeds = getBlendedMixSeedQueries(tasteProfile);
    return [
      seeds.artistSeeds.join(','),
      seeds.collabSeeds.join(','),
      seeds.discoverySeeds.join(','),
    ].join('||');
  }, [tasteProfile]);

  const favoriteTrackIdSet = useMemo(
    () => new Set(favoriteTracks.map((t) => t.id)),
    [favoriteTracks]
  );
  const favoriteAlbumIdSet = useMemo(
    () => new Set(favoriteAlbums.map((a) => a.id)),
    [favoriteAlbums]
  );

  // Drill-Down Detail Data (Artist & Album)
  const [artistDetail, setArtistDetail] = useState<ArtistDetailData | null>(null);
  const [isLoadingArtist, setIsLoadingArtist] = useState<boolean>(false);
  const [albumTracks, setAlbumTracks] = useState<MonochromeTrack[]>([]);
  const [isLoadingAlbum, setIsLoadingAlbum] = useState<boolean>(false);

  // Realtime Lyrics & Physilyrics State
  const [lyricsOpen, setLyricsOpen] = useState<boolean>(false);
  const [lyricsSidePanelOpen, setLyricsSidePanelOpen] = useState<boolean>(false);
  const [activeLyrics, setActiveLyrics] = useState<LyricLine[]>([]);
  const [isLoadingLyrics, setIsLoadingLyrics] = useState<boolean>(false);
  const [lyricsGraphicsPreset, setLyricsGraphicsPreset] = useState<LyricsGraphicsPreset>(() =>
    loadLyricsGraphicsPreset()
  );
  const [physilyricsConfig, setPhysilyricsConfig] = useState<PhysilyricsConfig>(() =>
    loadPhysilyricsConfig()
  );

  // Glassium Connect State
  const [connectSnapshot, setConnectSnapshot] = useState<GlassiumConnectSnapshot>(() =>
    glassiumConnect.getSnapshot()
  );

  // Overlays / Popovers / Context Menu / Modals
  const [queueDrawerOpen, setQueueDrawerOpen] = useState<boolean>(false);
  const [popovers, setPopovers] = useState<ActivePopoverState>({
    source: false,
    quality: false,
    connect: false,
    eq: false,
    dj: false,
    sleep: false,
    settings: false,
  });
  const [contextMenu, setContextMenu] = useState<{
    track: MonochromeTrack;
    x: number;
    y: number;
  } | null>(null);
  const [playlistPickerTrack, setPlaylistPickerTrack] = useState<MonochromeTrack | null>(null);
  const [newPlaylistModalOpen, setNewPlaylistModalOpen] = useState<boolean>(false);
  const [newPlaylistName, setNewPlaylistName] = useState<string>('');
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const toastTimerRef = useRef<number | null>(null);
  const priorityQueueRef = useRef(priorityQueue);
  const upNextQueueRef = useRef(upNextQueue);
  const playHistoryRef = useRef(playHistoryTracks);
  const repeatModeRef = useRef(repeatMode);
  const shuffleModeRef = useRef(shuffleMode);
  const sleepTimerModeRef = useRef(sleepTimerMode);
  const connectSnapRef = useRef(connectSnapshot);

  priorityQueueRef.current = priorityQueue;
  upNextQueueRef.current = upNextQueue;
  playHistoryRef.current = playHistoryTracks;
  repeatModeRef.current = repeatMode;
  shuffleModeRef.current = shuffleMode;
  sleepTimerModeRef.current = sleepTimerMode;
  connectSnapRef.current = connectSnapshot;

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMessage(null), 3200);
  }, []);

  const closeAllPopovers = useCallback(() => {
    setPopovers({ source: false, quality: false, connect: false, eq: false, dj: false, sleep: false, settings: false });
  }, []);

  const togglePopover = useCallback((key: keyof ActivePopoverState) => {
    setPopovers((prev) => ({
      source: false,
      quality: false,
      connect: false,
      eq: false,
      dj: false,
      sleep: false,
      settings: false,
      [key]: !prev[key],
    }));
  }, []);

  // Persist Library, Monthly Plays & Sidebar Settings (+ Step 8-4 debounced allowlist sync)
  useEffect(() => {
    safeSaveJson(STORAGE_KEYS.favTracks, favoriteTracks);
    scheduleDomainSyncPush('music_library');
  }, [favoriteTracks]);
  useEffect(() => {
    safeSaveJson(STORAGE_KEYS.favAlbums, favoriteAlbums);
    scheduleDomainSyncPush('music_library');
  }, [favoriteAlbums]);
  useEffect(() => {
    safeSaveJson(STORAGE_KEYS.favArtists, favoriteArtists);
    scheduleDomainSyncPush('music_library');
  }, [favoriteArtists]);
  useEffect(() => {
    safeSaveJson(STORAGE_KEYS.playlists, customPlaylists);
    scheduleDomainSyncPush('music_library');
  }, [customPlaylists]);
  useEffect(() => {
    safeSaveJson(STORAGE_KEYS.history, playHistory);
    scheduleDomainSyncPush('music_history');
  }, [playHistory]);
  useEffect(() => safeSaveJson(STORAGE_KEYS.downloaded, downloadedEntries), [downloadedEntries]);
  useEffect(() => safeSaveJson(STORAGE_KEYS.autoHideSidebar, autoHideSidebarOnSearch), [autoHideSidebarOnSearch]);
  useEffect(() => safeSaveJson(STORAGE_KEYS.sidebarCompact, sidebarCompactPref), [sidebarCompactPref]);
  useEffect(() => safeSaveJson(STORAGE_KEYS.libraryExpanded, librarySidebarExpanded), [librarySidebarExpanded]);
  useEffect(() => safeSaveJson(STORAGE_KEYS.monthlyPlays, monthlyPlays), [monthlyPlays]);

  // Step 8-4: Hydrate merged music data when updated remotely by another device
  useEffect(() => {
    const onDomainUpdated = (e: Event) => {
      const detail = (e as CustomEvent<CloudDomainUpdatedDetail>).detail;
      if (!detail) return;
      if (detail.domainId === 'music_library') {
        setFavoriteTracks(safeLoadJson<MonochromeTrack[]>(STORAGE_KEYS.favTracks, []));
        setFavoriteAlbums(safeLoadJson<MusicAlbumCard[]>(STORAGE_KEYS.favAlbums, []));
        setFavoriteArtists(safeLoadJson<MusicArtistCard[]>(STORAGE_KEYS.favArtists, []));
        setCustomPlaylists(safeLoadJson<CustomPlaylist[]>(STORAGE_KEYS.playlists, []));
      } else if (detail.domainId === 'music_history') {
        setPlayHistory(normalizePlayHistoryStore(safeLoadJson<unknown>(STORAGE_KEYS.history, [])));
      } else if (detail.domainId === 'music_taste_events') {
        setTasteEvents(loadTasteEvents());
      }
    };
    window.addEventListener(CLOUD_DOMAIN_UPDATED_EVENT, onDomainUpdated as EventListener);
    return () => {
      window.removeEventListener(CLOUD_DOMAIN_UPDATED_EVENT, onDomainUpdated as EventListener);
    };
  }, []);

  // Load persisted Local Audio Files from IndexedDB on mount
  useEffect(() => {
    let active = true;
    void listLocalAudioFiles().then((files) => {
      if (active) setLocalAudioFiles(files);
    });
    return () => {
      active = false;
    };
  }, []);

  // Track mounted state for OS-level fallback command handling + consume any handoff queued while closed
  useEffect(() => {
    setMusicAppMounted(true);
    const pending = glassiumConnect.consumePendingTransfer();
    if (pending) {
      if (Array.isArray(pending.priorityQueue)) setPriorityQueue(pending.priorityQueue);
      if (Array.isArray(pending.upNextQueue)) setUpNextQueue(pending.upNextQueue);
    }
    return () => {
      setMusicAppMounted(false);
    };
  }, []);

  // Subscribe to GlobalAudioManager
  useEffect(() => {
    return globalAudio.subscribe((st) => {
      setAudioState(st);
    });
  }, []);

  // Screen Wake Lock: keep screen awake while fullscreen lyrics overlay is open
  useEffect(() => {
    if (!lyricsOpen) return;
    acquireWakeLock('music-lyrics');
    return () => {
      releaseWakeLock('music-lyrics');
    };
  }, [lyricsOpen, acquireWakeLock, releaseWakeLock]);

  // Subscribe to Glassium Connect
  useEffect(() => {
    const unsubSnap = glassiumConnect.subscribe((snap) => {
      setConnectSnapshot(snap);
    });
    return () => {
      unsubSnap();
    };
  }, []);

  // Auto-compact sidebar on Search page when setting is ON, restoring saved preference elsewhere
  useEffect(() => {
    if (activePage === 'search' && drillView.kind === 'none' && autoHideSidebarOnSearch) {
      setSidebarCompact(true);
    } else if (activePage !== 'search') {
      setSidebarCompact(sidebarCompactPref);
    }
  }, [activePage, drillView.kind, autoHideSidebarOnSearch, sidebarCompactPref]);

  const handleToggleSidebarCompact = useCallback(() => {
    setSidebarCompact((prev) => {
      const next = !prev;
      setSidebarCompactPref(next);
      return next;
    });
  }, []);

  // Fetch Blended Home Mix (similar-vibe discoveries + same-artist + collab tracks in one seamless feed)
  useEffect(() => {
    let active = true;
    const { artistSeeds, collabSeeds, discoverySeeds } = getBlendedMixSeedQueries(tasteProfile);
    const emptyRes: HierarchicalSearchResult = { artists: [], albums: [], tracks: [] };

    setIsLoadingBlendedMix(true);
    const samePromise = Promise.all(
      artistSeeds.slice(0, 2).map((q) => searchMusicHierarchical(q).catch(() => emptyRes))
    );
    const collabPromise = Promise.all(
      collabSeeds.slice(0, 1).map((q) => searchMusicHierarchical(q).catch(() => emptyRes))
    );
    const discoveryPromise = Promise.all(
      discoverySeeds.slice(0, 2).map((q) => searchMusicHierarchical(q).catch(() => emptyRes))
    );

    Promise.all([samePromise, collabPromise, discoveryPromise])
      .then(([sameRes, collabRes, discRes]) => {
        if (!active) return;
        const samePool = sameRes.flatMap((r) => r.tracks);
        const collabPool = collabRes.flatMap((r) => r.tracks);
        const discoveryPool = discRes.flatMap((r) => r.tracks);
        const albumMap = new Map<string, MusicAlbumCard>();
        for (const r of [...discRes, ...sameRes, ...collabRes]) {
          for (const al of r.albums) {
            if (!albumMap.has(al.id)) albumMap.set(al.id, al);
          }
        }
        setFeaturedNewAlbums(Array.from(albumMap.values()).slice(0, 12));

        const mixed = buildBlendedHomeMix({
          sameArtistPool: samePool,
          collabPool,
          discoveryPool,
          fallbackPool: [...discoveryPool, ...samePool],
          profile: tasteProfile,
          strictOfficialOnly: musicSettings.strictOfficialOnly,
          limit: 24,
          shuffleSalt: mixRefreshNonce,
        });
        setBlendedMixItems(mixed);
      })
      .finally(() => {
        if (active) setIsLoadingBlendedMix(false);
      });

    return () => {
      active = false;
    };
    // Intentionally keyed on blendedMixSeedKey, strictOfficialOnly & mixRefreshNonce
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blendedMixSeedKey, musicSettings.strictOfficialOnly, mixRefreshNonce]);

  // Fetch Category Cards & #1 Top Track Artwork when user visits Trending & New or a Category Detail
  const loadCategoryEntry = useCallback(async (categoryId: string) => {
    const existing = categoryCacheRef.current[categoryId];
    if (existing && (existing.loaded || existing.loading)) return;
    const cat = MUSIC_DISCOVERY_CATEGORIES.find((c) => c.id === categoryId);
    if (!cat) return;

    setCategoryCache((prev) => ({
      ...prev,
      [categoryId]: {
        tracks: prev[categoryId]?.tracks || [],
        albums: prev[categoryId]?.albums || [],
        topArtworkUrl: prev[categoryId]?.topArtworkUrl,
        topTrackTitle: prev[categoryId]?.topTrackTitle,
        loading: true,
        loaded: false,
      },
    }));

    try {
      const res = await searchMusicHierarchical(cat.query);
      const topTrack = res.tracks.find((t) => Boolean(t.artworkUrl)) || res.tracks[0];
      const topArtworkUrl = topTrack?.artworkUrl || res.albums[0]?.artworkUrl;
      setCategoryCache((prev) => ({
        ...prev,
        [categoryId]: {
          tracks: res.tracks,
          albums: res.albums,
          topArtworkUrl,
          topTrackTitle: topTrack?.title,
          loading: false,
          loaded: true,
        },
      }));
    } catch {
      setCategoryCache((prev) => ({
        ...prev,
        [categoryId]: {
          tracks: prev[categoryId]?.tracks || [],
          albums: prev[categoryId]?.albums || [],
          topArtworkUrl: prev[categoryId]?.topArtworkUrl,
          topTrackTitle: prev[categoryId]?.topTrackTitle,
          loading: false,
          loaded: true,
        },
      }));
    }
  }, []);

  useEffect(() => {
    if (activePage !== 'browse' || homeSubTab !== 'trending') return;
    let cancelled = false;
    const runBatches = async () => {
      const missing = MUSIC_DISCOVERY_CATEGORIES.filter((c) => {
        const entry = categoryCacheRef.current[c.id];
        return !entry || (!entry.loaded && !entry.loading);
      });
      for (let i = 0; i < missing.length; i += 3) {
        if (cancelled) return;
        await Promise.all(missing.slice(i, i + 3).map((c) => loadCategoryEntry(c.id)));
      }
    };
    void runBatches();
    return () => {
      cancelled = true;
    };
  }, [activePage, homeSubTab, loadCategoryEntry]);

  useEffect(() => {
    if (drillView.kind === 'category') {
      void loadCategoryEntry(drillView.categoryId);
    }
  }, [drillView, loadCategoryEntry]);

  // Debounced live search when user types in persistent Search bar
  useEffect(() => {
    const q = searchQuery.trim();
    if (!q) {
      setSearchResults({ artists: [], albums: [], tracks: [] });
      setIsSearching(false);
      return;
    }
    let active = true;
    setIsSearching(true);
    const timer = window.setTimeout(() => {
      searchMusicHierarchical(q)
        .then((res) => {
          if (active) setSearchResults(res);
        })
        .finally(() => {
          if (active) setIsSearching(false);
        });
    }, 340);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [searchQuery, searchRetryNonce]);

  // Learn playback completion (>=80%) ONLY from verified playing tracks (never failed/wrong streams)
  useEffect(() => {
    const tr = audioState.track;
    if (!tr || audioState.playbackFailure) return;
    if (!playbackSessionRef.current || playbackSessionRef.current.track.id !== tr.id) {
      playbackSessionRef.current = {
        track: tr,
        startedAt: Date.now(),
        maxProgressSec: 0,
        durationSec: audioState.duration || tr.duration || 0,
        verifiedPlayed: false,
        completionRecorded: false,
      };
    }
    const sess = playbackSessionRef.current;
    if (audioState.isPlaying && audioState.activeStreamInfo) {
      sess.verifiedPlayed = true;
      sess.maxProgressSec = Math.max(sess.maxProgressSec, audioState.currentTime || 0);
      if (audioState.duration > 30) {
        sess.durationSec = Math.max(sess.durationSec, audioState.duration);
      }
      if (
        !sess.completionRecorded &&
        sess.durationSec > 30 &&
        sess.maxProgressSec / sess.durationSec >= 0.8
      ) {
        sess.completionRecorded = true;
        lastVerifiedPlayRef.current = { trackId: tr.id, at: Date.now() };
        pushTasteSignal({
          type: 'play-complete',
          trackId: tr.id,
          title: tr.title,
          artist: tr.artist,
          genre: tr.genre,
          year: tr.year,
          completionRatio: Math.min(1, sess.maxProgressSec / sess.durationSec),
        });
      }
    }
  }, [
    audioState.track,
    audioState.isPlaying,
    audioState.currentTime,
    audioState.duration,
    audioState.activeStreamInfo,
    audioState.playbackFailure,
    pushTasteSignal,
  ]);

  // Local cover artwork overrides + Track Detail related tracks
  const COVER_OVERRIDES_KEY = 'glassium_music_v6_cover_overrides';
  const [coverOverrides, setCoverOverrides] = useState<Record<string, string>>(() =>
    safeLoadJson<Record<string, string>>(COVER_OVERRIDES_KEY, {})
  );
  const coverInputRef = useRef<HTMLInputElement | null>(null);
  const coverTargetTrackRef = useRef<MonochromeTrack | null>(null);

  const resolveTrackArtwork = useCallback(
    (track: MonochromeTrack): string | undefined => coverOverrides[track.id] || track.artworkUrl,
    [coverOverrides]
  );

  const [trackDetailAlbumTracks, setTrackDetailAlbumTracks] = useState<MonochromeTrack[]>([]);
  const [trackDetailSimilarTracks, setTrackDetailSimilarTracks] = useState<MonochromeTrack[]>([]);
  const [isLoadingTrackDetail, setIsLoadingTrackDetail] = useState<boolean>(false);

  // Fetch Artist / Album / Track detail when drillView changes
  useEffect(() => {
    let active = true;
    if (drillView.kind === 'artist') {
      setIsLoadingArtist(true);
      setArtistDetail(null);
      fetchArtistDetail(drillView.artistName)
        .then((data) => {
          if (!active) return;
          setArtistDetail(data);
        })
        .finally(() => {
          if (active) setIsLoadingArtist(false);
        });
    } else if (drillView.kind === 'album') {
      setIsLoadingAlbum(true);
      setAlbumTracks([]);
      fetchAlbumDetail(drillView.album)
        .then((tracks) => {
          if (active) setAlbumTracks(tracks);
        })
        .finally(() => {
          if (active) setIsLoadingAlbum(false);
        });
    } else if (drillView.kind === 'track') {
      setIsLoadingTrackDetail(true);
      setTrackDetailAlbumTracks([]);
      setTrackDetailSimilarTracks([]);
      const tr = drillView.track;
      const primaryArtist = tr.artist.split(/[,、/&]/)[0].trim() || tr.artist;
      Promise.all([
        tr.album
          ? fetchAlbumDetail({
              id: `album-from-${tr.id}`,
              title: tr.album,
              artist: primaryArtist,
              artworkUrl: tr.artworkUrl,
              year: tr.year || 2024,
              releaseType: 'Album',
              qualityTier: deriveTrackQualityTier(tr).tier,
            }).catch(() => [])
          : Promise.resolve([]),
        searchMusicHierarchical(`${tr.title} ${primaryArtist}`)
          .then((res) => res.tracks.filter((x) => x.id !== tr.id).slice(0, 10))
          .catch(() => []),
      ])
        .then(([alTracks, simTracks]) => {
          if (!active) return;
          setTrackDetailAlbumTracks(alTracks);
          setTrackDetailSimilarTracks(simTracks);
        })
        .finally(() => {
          if (active) setIsLoadingTrackDetail(false);
        });
    }
    return () => {
      active = false;
    };
  }, [drillView, accentHex]);

  // Auto-fetch synchronized lyrics from LRCLIB whenever active track changes
  const activeDisplayTrack = connectSnapshot.remoteTargetDevice
    ? connectSnapshot.remoteTargetDevice.track
    : audioState.track;

  // Extract most frequent (dominant) color from playing artwork when Dynamic Artwork theme is active
  useEffect(() => {
    if (musicPrefs.themeId !== 'dynamic-artwork') {
      return;
    }
    const artUrl = activeDisplayTrack?.artworkUrl;
    if (!artUrl) {
      setArtworkDominantHex(null);
      return;
    }
    let cancelled = false;
    void extractDominantArtworkColor(artUrl).then((hex) => {
      if (!cancelled) setArtworkDominantHex(hex);
    });
    return () => {
      cancelled = true;
    };
  }, [musicPrefs.themeId, activeDisplayTrack?.artworkUrl]);

  const fetchedLyricsMetaRef = useRef<{
    trackId: string;
    durationSec: number;
    isImported?: boolean;
    isSynced: boolean;
    engineSignature?: string;
  } | null>(null);

  const resolvedAudioDurationSec =
    audioState.track?.id === activeDisplayTrack?.id && audioState.duration > 38
      ? Math.round(audioState.duration)
      : 0;

  const [lyricsRefetchNonce, setLyricsRefetchNonce] = useState<number>(0);
  const forceNextLyricFetchRef = useRef<boolean>(false);

  // Step 4-4: 3-Way Sync Engine (am-lyrics / native-multi / classic-lrclib) & Multi-Source state
  const [lyricsEngineSettings, setLyricsEngineSettings] = useState<LyricsEngineSettings>(() =>
    loadLyricsEngineSettings()
  );
  const [activeLyricsMeta, setActiveLyricsMeta] = useState<Omit<
    ResolvedLyricsBundle,
    'lines'
  > | null>(null);
  const [resolvedTrackIsrc, setResolvedTrackIsrc] = useState<string | undefined>(undefined);
  const [isSwitchingLyricsSource, setIsSwitchingLyricsSource] = useState<boolean>(false);

  useEffect(() => {
    const onSettingsChanged = (ev: Event) => {
      const detail = (ev as CustomEvent<LyricsEngineSettings>).detail;
      if (detail) {
        setLyricsEngineSettings(detail);
      } else {
        setLyricsEngineSettings(loadLyricsEngineSettings());
      }
    };
    window.addEventListener(LYRIC_ENGINE_SETTINGS_CHANGED_EVENT, onSettingsChanged);
    return () => {
      window.removeEventListener(LYRIC_ENGINE_SETTINGS_CHANGED_EVENT, onSettingsChanged);
    };
  }, []);

  const updateLyricsEngineSettings = useCallback(
    (patch: Partial<LyricsEngineSettings>, triggerRefetch = false) => {
      const next = saveLyricsEngineSettings(patch);
      setLyricsEngineSettings(next);
      if (triggerRefetch) {
        fetchedLyricsMetaRef.current = null;
        setLyricsRefetchNonce((n) => n + 1);
      }
    },
    []
  );

  const handleChangeSyncEngineMode = useCallback(
    (mode: LyricsSyncEngineMode) => {
      const prevMode = lyricsEngineSettings.syncEngineMode;
      if (prevMode === mode) return;
      const affectsNativeProvider =
        mode === 'classic-lrclib' || prevMode === 'classic-lrclib';
      updateLyricsEngineSettings({ syncEngineMode: mode }, affectsNativeProvider);
      const label =
        mode === 'am-lyrics'
          ? 'am-lyrics'
          : mode === 'native-multi'
          ? isJa
            ? 'ネイティブ音節同期'
            : 'Native Multi-Source'
          : isJa
          ? '元の方式 (LRCLIB)'
          : 'Classic (LRCLIB)';
      showToast(
        isJa ? `歌詞同期方式を「${label}」に切り替えました` : `Lyrics sync mode: ${label}`
      );
    },
    [lyricsEngineSettings.syncEngineMode, updateLyricsEngineSettings, isJa, showToast]
  );

  const lyricsEngineSignature = useMemo(
    () =>
      `${lyricsEngineSettings.syncEngineMode}|${lyricsEngineSettings.providerOrder.join(',')}|${
        lyricsEngineSettings.enabledProviders['lrc-red'] ? 1 : 0
      }${lyricsEngineSettings.enabledProviders.apple ? 1 : 0}${
        lyricsEngineSettings.enabledProviders.lrclib ? 1 : 0
      }`,
    [lyricsEngineSettings]
  );

  const handleRefetchLyrics = useCallback(() => {
    const tr = activeDisplayTrack;
    if (!tr) return;
    const bestDur =
      resolvedAudioDurationSec > 38
        ? resolvedAudioDurationSec
        : tr.duration > 38
        ? Math.round(tr.duration)
        : 0;
    clearMultiSourceClientCacheForTrack(tr, bestDur);
    clearLocalCustomSyncedLyrics(tr, bestDur);
    setDownloadedEntries((prev) =>
      prev.map((d) =>
        d.track.id === tr.id
          ? { ...d, lyrics: [], lyricsSavedAt: 0, lyricsUnsynced: false }
          : d
      )
    );
    fetchedLyricsMetaRef.current = null;
    forceNextLyricFetchRef.current = true;
    setLyricsRefetchNonce((n) => n + 1);
    showToast(
      isJa
        ? 'キャッシュを破棄して歌詞を再取得しています…'
        : 'Purging cache and refetching lyrics…'
    );
  }, [activeDisplayTrack, resolvedAudioDurationSec, isJa, showToast]);

  const handleSwitchLyricsSource = useCallback(
    async (explicitTarget?: NativeLyricsProviderId) => {
      const tr = activeDisplayTrack;
      if (!tr || isSwitchingLyricsSource) return;
      const bestDur =
        resolvedAudioDurationSec > 38
          ? resolvedAudioDurationSec
          : tr.duration > 38
          ? Math.round(tr.duration)
          : 0;

      const enabled = getEnabledNativeProviders(lyricsEngineSettings);
      const currentProv = activeLyricsMeta?.providerId;
      let candidates: NativeLyricsProviderId[];

      if (explicitTarget) {
        candidates = [explicitTarget];
      } else {
        const curIdx =
          currentProv === 'lrc-red' || currentProv === 'apple' || currentProv === 'lrclib'
            ? enabled.indexOf(currentProv)
            : -1;
        candidates =
          curIdx >= 0
            ? [...enabled.slice(curIdx + 1), ...enabled.slice(0, curIdx)]
            : [...enabled];
      }

      if (candidates.length === 0) {
        showToast(
          isJa
            ? '切り替え可能な他の歌詞ソースがありません'
            : 'No other enabled lyrics sources to switch to'
        );
        return;
      }

      setIsSwitchingLyricsSource(true);
      try {
        let found: ResolvedLyricsBundle | null = null;
        let foundIsrc: string | undefined;

        for (const cand of candidates) {
          const res = await fetchMultiSourceLyricsBundle(tr, bestDur, lyricsEngineSettings, {
            targetProvider: cand,
          });
          if (res.resolvedIsrc && !foundIsrc) {
            foundIsrc = res.resolvedIsrc;
          }
          if (res.bundle && res.bundle.lines.length >= 2) {
            found = res.bundle;
            break;
          }
        }

        if (foundIsrc) {
          setResolvedTrackIsrc(foundIsrc);
        }

        if (!found) {
          const targetName = explicitTarget ? NATIVE_PROVIDER_META[explicitTarget].label : '';
          showToast(
            explicitTarget
              ? isJa
                ? `${targetName} にこの楽曲の歌詞が見つかりませんでした`
                : `No lyrics found on ${targetName} for this track`
              : isJa
              ? '他の有効ソースに歌詞が見つかりませんでした'
              : 'No other enabled source has lyrics for this track'
          );
          return;
        }

        if (
          found.providerId === 'lrc-red' ||
          found.providerId === 'apple' ||
          found.providerId === 'lrclib'
        ) {
          saveTrackPreferredLyricsSource(tr, found.providerId, bestDur);
        }

        const isSyncedResolved =
          found.lines.length >= 3 &&
          !isUnsyncedLyricLines(found.lines) &&
          !isBuiltInCatalogLyrics(tr, found.lines);

        fetchedLyricsMetaRef.current = {
          trackId: tr.id,
          durationSec: bestDur,
          isSynced: isSyncedResolved,
          engineSignature: lyricsEngineSignature,
        };
        setActiveLyrics(found.lines);
        setActiveLyricsMeta({
          providerId: found.providerId,
          sourceLabel: found.sourceLabel,
          granularity: found.granularity,
          songWriters: found.songWriters,
          isrc: found.isrc || foundIsrc,
          providerOffsetSec: found.providerOffsetSec,
        });

        if (audioState.track?.id === tr.id) {
          globalAudio.updateTrackLyrics(tr.id, found.lines);
        }

        const granLabel =
          found.granularity === 'word'
            ? isJa
              ? '音節同期'
              : 'Word Sync'
            : found.granularity === 'line'
            ? isJa
              ? '行同期'
              : 'Line Sync'
            : isJa
            ? '非同期'
            : 'Plain';

        showToast(
          isJa
            ? `ソースを ${found.sourceLabel}（${granLabel}）に切り替えました`
            : `Switched source to ${found.sourceLabel} (${granLabel})`
        );
      } finally {
        setIsSwitchingLyricsSource(false);
      }
    },
    [
      activeDisplayTrack,
      isSwitchingLyricsSource,
      resolvedAudioDurationSec,
      lyricsEngineSettings,
      activeLyricsMeta?.providerId,
      lyricsEngineSignature,
      audioState.track?.id,
      isJa,
      showToast,
    ]
  );

  const handleSaveTapSyncedLyrics = useCallback(
    (recordedLines: LyricLine[]) => {
      const tr = activeDisplayTrack;
      if (!tr || recordedLines.length === 0) return;
      const bestDur =
        resolvedAudioDurationSec > 38
          ? resolvedAudioDurationSec
          : tr.duration > 38
          ? Math.round(tr.duration)
          : 0;
      saveLocalCustomSyncedLyrics(tr, recordedLines, bestDur);
      fetchedLyricsMetaRef.current = {
        trackId: tr.id,
        durationSec: bestDur,
        isImported: true,
        isSynced: true,
        engineSignature: lyricsEngineSignature,
      };
      setActiveLyrics(recordedLines);
      setActiveLyricsMeta({
        providerId: 'local-tap',
        sourceLabel: isJa ? 'タップ同期 LRC' : 'Tap-Synced LRC',
        granularity: 'line',
        songWriters: [],
      });
      if (audioState.track?.id === tr.id) {
        globalAudio.updateTrackLyrics(tr.id, recordedLines);
      }
      showToast(
        isJa
          ? 'タップ記録した同期LRCを保存しました'
          : 'Saved tap-synced LRC locally'
      );
    },
    [
      activeDisplayTrack,
      resolvedAudioDurationSec,
      lyricsEngineSignature,
      audioState.track?.id,
      isJa,
      showToast,
    ]
  );

  useEffect(() => {
    const tr = activeDisplayTrack;
    if (!tr) {
      fetchedLyricsMetaRef.current = null;
      setActiveLyrics([]);
      setActiveLyricsMeta(null);
      setResolvedTrackIsrc(undefined);
      setIsLoadingLyrics(false);
      return;
    }

    const bestDur =
      resolvedAudioDurationSec > 38
        ? resolvedAudioDurationSec
        : tr.duration > 38
        ? Math.round(tr.duration)
        : 0;

    const forceRefresh = forceNextLyricFetchRef.current;
    if (forceRefresh) {
      forceNextLyricFetchRef.current = false;
    }

    // Keep user-imported LRC or already-fetched synced lyrics for the same track, engine & matching duration (±3s)
    const prevMeta = fetchedLyricsMetaRef.current;
    if (!forceRefresh && prevMeta && prevMeta.trackId === tr.id) {
      if (prevMeta.isImported) return;
      const sameEngine = prevMeta.engineSignature === lyricsEngineSignature;
      const sameDurReady =
        sameEngine &&
        prevMeta.isSynced &&
        ((bestDur === 0 && prevMeta.durationSec === 0) ||
          (bestDur > 30 && prevMeta.durationSec > 30 && Math.abs(prevMeta.durationSec - bestDur) <= 3));
      if (sameDurReady) return;
    }

    // Reset ISRC when track changes
    if (!prevMeta || prevMeta.trackId !== tr.id) {
      setResolvedTrackIsrc(undefined);
    }

    // Step 4-3: Prioritize user's locally tap-synced LRC if present
    if (!forceRefresh) {
      const localTapSynced = loadLocalCustomSyncedLyrics(tr, bestDur);
      if (localTapSynced && localTapSynced.length > 0) {
        fetchedLyricsMetaRef.current = {
          trackId: tr.id,
          durationSec: bestDur,
          isImported: true,
          isSynced: true,
          engineSignature: lyricsEngineSignature,
        };
        setActiveLyrics(localTapSynced);
        setActiveLyricsMeta({
          providerId: 'local-tap',
          sourceLabel: isJa ? 'タップ同期 LRC' : 'Tap-Synced LRC',
          granularity: 'line',
          songWriters: [],
        });
        setIsLoadingLyrics(false);
        return;
      }
    }

    const savedSourceOverride = forceRefresh
      ? null
      : loadTrackPreferredLyricsSource(tr, bestDur);
    const enabledProviders = getEnabledNativeProviders(lyricsEngineSettings);
    const effectiveOverride =
      savedSourceOverride && enabledProviders.includes(savedSourceOverride)
        ? savedSourceOverride
        : null;

    // Check offline cached lyrics with strict unsynced + schema version + TTL + ±3s duration validation.
    // Use offline cache directly only when in classic-lrclib mode (or offline) and no explicit source override is set.
    const offlineHit = downloadedEntries.find((d) => d.track.id === tr.id);
    const now = Date.now();
    const offlineLyricsTs = offlineHit?.lyricsSavedAt ?? offlineHit?.savedAt ?? 0;
    const offlineLyricsFresh =
      !forceRefresh &&
      !effectiveOverride &&
      (lyricsEngineSettings.syncEngineMode === 'classic-lrclib' ||
        (typeof navigator !== 'undefined' && navigator.onLine === false)) &&
      Boolean(offlineHit) &&
      offlineHit!.lyrics.length >= 3 &&
      offlineHit!.lyricsVersion === OFFLINE_LYRICS_SCHEMA_VERSION &&
      now - offlineLyricsTs < OFFLINE_LYRICS_TTL_MS &&
      !offlineHit!.lyricsUnsynced &&
      !isUnsyncedLyricLines(offlineHit!.lyrics) &&
      !isBuiltInCatalogLyrics(tr, offlineHit!.lyrics) &&
      (!bestDur ||
        !offlineHit!.lyricsDurationSec ||
        Math.abs(offlineHit!.lyricsDurationSec - bestDur) <= 3);

    if (offlineLyricsFresh && offlineHit) {
      fetchedLyricsMetaRef.current = {
        trackId: tr.id,
        durationSec: offlineHit.lyricsDurationSec || bestDur,
        isSynced: true,
        engineSignature: lyricsEngineSignature,
      };
      setActiveLyrics(offlineHit.lyrics);
      setActiveLyricsMeta({
        providerId: 'offline',
        sourceLabel: isJa ? 'オフライン保存' : 'Offline Cache',
        granularity: offlineHit.lyrics.some((l) => l.isWordSynced || l.hasTimedWords)
          ? 'word'
          : 'line',
        songWriters: [],
      });
      setIsLoadingLyrics(false);
      return;
    }

    // Step 4-4: Multi-source syllable lyrics fetch (lrc.red TTML -> Apple V2 -> LRCLIB) with guaranteed fallback
    let mounted = true;
    setIsLoadingLyrics(true);
    setActiveLyrics([]);
    setActiveLyricsMeta(null);

    fetchMultiSourceLyricsBundle(tr, bestDur, lyricsEngineSettings, {
      targetProvider: effectiveOverride,
      forceRefresh,
    })
      .then((res) => {
        if (!mounted) return;
        if (res.resolvedIsrc) {
          setResolvedTrackIsrc(res.resolvedIsrc);
        }

        const bundle = res.bundle;
        const fetchedLines = bundle?.lines ?? [];
        const resolvedLines =
          fetchedLines.length > 0
            ? fetchedLines
            : !forceRefresh && offlineHit && offlineHit.lyrics.length >= 3
            ? offlineHit.lyrics
            : tr.lyrics && tr.lyrics.length >= 3
            ? tr.lyrics
            : [];

        const isSyncedResolved =
          resolvedLines.length >= 3 &&
          !isUnsyncedLyricLines(resolvedLines) &&
          !isBuiltInCatalogLyrics(tr, resolvedLines);

        fetchedLyricsMetaRef.current = {
          trackId: tr.id,
          durationSec: bestDur,
          isSynced: isSyncedResolved,
          engineSignature: lyricsEngineSignature,
        };
        setActiveLyrics(resolvedLines);

        if (bundle && fetchedLines.length > 0) {
          setActiveLyricsMeta({
            providerId: bundle.providerId,
            sourceLabel: bundle.sourceLabel,
            granularity: bundle.granularity,
            songWriters: bundle.songWriters,
            isrc: bundle.isrc || res.resolvedIsrc,
            providerOffsetSec: bundle.providerOffsetSec,
          });
        } else if (!forceRefresh && offlineHit && offlineHit.lyrics.length >= 3) {
          setActiveLyricsMeta({
            providerId: 'offline',
            sourceLabel: isJa ? 'オフライン保存' : 'Offline Cache',
            granularity: isUnsyncedLyricLines(offlineHit.lyrics) ? 'plain' : 'line',
            songWriters: [],
          });
        } else if (tr.lyrics && tr.lyrics.length >= 3) {
          setActiveLyricsMeta({
            providerId: 'catalog',
            sourceLabel: isJa ? 'カタログ抜粋' : 'Catalog Excerpt',
            granularity: isUnsyncedLyricLines(tr.lyrics) ? 'plain' : 'line',
            songWriters: [],
          });
        } else {
          setActiveLyricsMeta({
            providerId: 'none',
            sourceLabel: 'LRCLIB',
            granularity: 'plain',
            songWriters: [],
          });
        }

        if (audioState.track?.id === tr.id && resolvedLines.length > 0) {
          globalAudio.updateTrackLyrics(tr.id, resolvedLines);
        }

        // Silently refresh expired/unsynced offline cache entry if fresh synced lyrics were obtained
        if (offlineHit && isSyncedResolved && fetchedLines.length >= 3) {
          setDownloadedEntries((prev) =>
            prev.map((d) =>
              d.track.id === tr.id
                ? {
                    ...d,
                    lyrics: fetchedLines,
                    lyricsSavedAt: Date.now(),
                    lyricsVersion: OFFLINE_LYRICS_SCHEMA_VERSION,
                    lyricsDurationSec: bestDur || undefined,
                    lyricsUnsynced: false,
                  }
                : d
            )
          );
        }
      })
      .finally(() => {
        if (mounted) setIsLoadingLyrics(false);
      });
    return () => {
      mounted = false;
    };
  }, [activeDisplayTrack?.id, resolvedAudioDurationSec, lyricsRefetchNonce, lyricsEngineSignature]); // eslint-disable-line react-hooks/exhaustive-deps

  // Push local playback state to Glassium Connect peers (throttled cleanly)
  const lastConnectPublishRef = useRef<number>(0);
  useEffect(() => {
    const now = Date.now();
    if (now - lastConnectPublishRef.current < 800 && audioState.isPlaying) return;
    lastConnectPublishRef.current = now;
    glassiumConnect.publishPlaybackState({
      isPlaying: audioState.isPlaying,
      track: audioState.track,
      currentTime: audioState.currentTime,
      duration: audioState.duration,
      volume: audioState.volume,
    });
  }, [audioState.isPlaying, audioState.track?.id, Math.floor(audioState.currentTime), audioState.duration, audioState.volume]); // eslint-disable-line react-hooks/exhaustive-deps

  // Track live offset changes (per-track & global Bluetooth offset) so taskbar lyricLine stays in sync
  const [lyricOffsetRev, setLyricOffsetRev] = useState(0);
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onOffsetChanged = () => setLyricOffsetRev((n) => n + 1);
    window.addEventListener(LYRIC_OFFSET_CHANGED_EVENT, onOffsetChanged);
    return () => window.removeEventListener(LYRIC_OFFSET_CHANGED_EVENT, onOffsetChanged);
  }, []);

  // Dispatch OS-wide 'glassium-music-state' event for Desktop / Taskbar Live Pill
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const tr = activeDisplayTrack;
    const rawPlaybackTime = connectSnapshot.remoteTargetDevice
      ? connectSnapshot.remoteTargetDevice.currentTime
      : audioState.currentTime;
    const effectiveDur = connectSnapshot.remoteTargetDevice
      ? connectSnapshot.remoteTargetDevice.duration
      : audioState.duration || tr?.duration || 0;
    const adjustedTaskbarTime = tr
      ? applyEffectiveLyricClock(rawPlaybackTime, tr, effectiveDur)
      : Math.max(0, rawPlaybackTime);

    const activeLine =
      tr && activeLyrics.length > 0 && !isUnsyncedLyricLines(activeLyrics)
        ? [...activeLyrics]
            .reverse()
            .find((l) => adjustedTaskbarTime + VOCAL_LEAD_SECONDS >= l.time)?.text || ''
        : '';

    window.dispatchEvent(
      new CustomEvent('glassium-music-state', {
        detail: tr
          ? {
              isPlaying: connectSnapshot.remoteTargetDevice
                ? connectSnapshot.remoteTargetDevice.isPlaying
                : audioState.isPlaying,
              title: tr.title,
              artist: tr.artist,
              album: tr.album,
              artworkUrl: tr.artworkUrl,
              coverGradient: tr.coverGradient,
              currentTime: rawPlaybackTime,
              duration: effectiveDur,
              volume: audioState.volume,
              lyricLine: activeLine,
            }
          : {
              isPlaying: false,
              title: '',
              artist: '',
              currentTime: 0,
              duration: 0,
              volume: audioState.volume,
              lyricLine: '',
            },
      })
    );
  }, [
    activeDisplayTrack,
    audioState.isPlaying,
    audioState.currentTime,
    audioState.duration,
    audioState.volume,
    activeLyrics,
    connectSnapshot.remoteTargetDevice,
    lyricOffsetRev,
  ]);

  // Core Playback Actions
  const finalizePreviousPlaybackSession = useCallback(
    (incomingTrackId?: string) => {
      const prev = playbackSessionRef.current;
      if (!prev || !prev.verifiedPlayed || prev.completionRecorded) return;
      if (incomingTrackId && incomingTrackId === prev.track.id) return;
      const ratio = prev.durationSec > 20 ? prev.maxProgressSec / prev.durationSec : 0;
      if (ratio >= 0.35) {
        prev.completionRecorded = true;
        pushTasteSignal({
          type: 'play-partial',
          trackId: prev.track.id,
          title: prev.track.title,
          artist: prev.track.artist,
          genre: prev.track.genre,
          year: prev.track.year,
          completionRatio: ratio,
        });
      } else if (prev.maxProgressSec >= 2 && prev.maxProgressSec < 30 && ratio < 0.25) {
        prev.completionRecorded = true;
        pushTasteSignal({
          type: 'play-skip',
          trackId: prev.track.id,
          title: prev.track.title,
          artist: prev.track.artist,
          genre: prev.track.genre,
          year: prev.track.year,
          completionRatio: ratio,
        });
      }
    },
    [pushTasteSignal]
  );

  const recordHistory = useCallback((track: MonochromeTrack) => {
    const now = Date.now();
    const stripped: MonochromeTrack = { ...track, lyrics: [] };
    setPlayHistory((prev) => {
      // Collapse duplicate consecutive plays of the same track within 60 seconds
      const head = prev[0];
      if (head && head.track.id === track.id && now - head.playedAt < 60_000) {
        return [{ ...head, track: stripped, playedAt: now }, ...prev.slice(1)];
      }
      const nextEntry: PlayHistoryEntry = {
        id: `${track.id}-${now}-${Math.random().toString(36).slice(2, 6)}`,
        track: stripped,
        playedAt: now,
      };
      return [nextEntry, ...prev].slice(0, 120);
    });
    const monthKey = getCurrentMonthKey();
    setMonthlyPlays((prev) => {
      const currentBucket = { ...(prev[monthKey] || {}) };
      const existing = currentBucket[track.id];
      currentBucket[track.id] = {
        track: stripped,
        count: (existing?.count || 0) + 1,
        lastPlayedAt: now,
      };
      // Retain only the 3 most recent months to keep local storage lean
      const nextStore: MonthlyPlayStore = { ...prev, [monthKey]: currentBucket };
      const sortedMonths = Object.keys(nextStore).sort().reverse();
      if (sortedMonths.length > 3) {
        for (const oldKey of sortedMonths.slice(3)) {
          delete nextStore[oldKey];
        }
      }
      return nextStore;
    });
  }, []);

  const currentMonthKey = getCurrentMonthKey();
  const monthlyTopEntries = useMemo<MonthlyPlayEntry[]>(() => {
    const bucket = monthlyPlays[currentMonthKey] || {};
    const merged = new Map<string, MonthlyPlayEntry>();
    for (const [id, entry] of Object.entries(bucket)) {
      if (entry && entry.track) {
        merged.set(id, entry);
      }
    }

    // Augment with current-month play taste events if not yet counted in monthlyPlays
    if (merged.size === 0 && tasteEvents.length > 0) {
      const knownTracks = new Map<string, MonochromeTrack>();
      for (const tr of playHistoryTracks) knownTracks.set(tr.id, tr);
      for (const tr of favoriteTracks) if (!knownTracks.has(tr.id)) knownTracks.set(tr.id, tr);
      for (const pl of customPlaylists) {
        for (const tr of pl.tracks) if (!knownTracks.has(tr.id)) knownTracks.set(tr.id, tr);
      }
      const now = new Date();
      const monthStartMs = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
      for (const ev of tasteEvents) {
        if (
          ev.timestamp >= monthStartMs &&
          ev.trackId &&
          (ev.type === 'play-complete' || ev.type === 'play-partial' || ev.type === 'play-repeat')
        ) {
          const matched = knownTracks.get(ev.trackId);
          if (!matched) continue;
          const prevEntry = merged.get(matched.id);
          merged.set(matched.id, {
            track: matched,
            count: (prevEntry?.count || 0) + 1,
            lastPlayedAt: Math.max(prevEntry?.lastPlayedAt || 0, ev.timestamp),
          });
        }
      }
    }

    // Graceful fallback to recent local listening history if current month counter has not yet recorded plays
    if (merged.size === 0 && playHistory.length > 0) {
      playHistory.slice(0, 20).forEach((entry) => {
        if (!merged.has(entry.track.id)) {
          merged.set(entry.track.id, {
            track: entry.track,
            count: 1,
            lastPlayedAt: entry.playedAt,
          });
        }
      });
    }

    return Array.from(merged.values())
      .sort((a, b) => b.count - a.count || b.lastPlayedAt - a.lastPlayedAt)
      .slice(0, 30);
  }, [monthlyPlays, currentMonthKey, tasteEvents, playHistory, playHistoryTracks, favoriteTracks, customPlaylists]);

  const playTrackDirect = useCallback(
    (track: MonochromeTrack, queueContext?: MonochromeTrack[], startAtSec = 0) => {
      const remoteTarget = connectSnapRef.current.remoteTargetDeviceId;
      if (remoteTarget) {
        glassiumConnect.sendRemoteCommand(remoteTarget, {
          action: 'load-track',
          track,
          value: startAtSec,
        });
        showToast(
          isJa
            ? `${connectSnapRef.current.remoteTargetDevice?.deviceName || 'リモート端末'} で再生: ${track.title}`
            : `Playing on ${connectSnapRef.current.remoteTargetDevice?.deviceName || 'remote device'}: ${track.title}`
        );
        return;
      }

      finalizePreviousPlaybackSession(track.id);
      if (
        lastVerifiedPlayRef.current &&
        lastVerifiedPlayRef.current.trackId === track.id &&
        Date.now() - lastVerifiedPlayRef.current.at <= 10 * 60 * 1000
      ) {
        pushTasteSignal({
          type: 'play-repeat',
          trackId: track.id,
          title: track.title,
          artist: track.artist,
          genre: track.genre,
          year: track.year,
        });
      }
      playbackSessionRef.current = {
        track,
        startedAt: Date.now(),
        maxProgressSec: 0,
        durationSec: track.duration || 0,
        verifiedPlayed: false,
        completionRecorded: false,
      };

      recordHistory(track);
      if (queueContext && queueContext.length > 0) {
        const idx = queueContext.findIndex((t) => t.id === track.id);
        const remaining = idx >= 0 ? queueContext.slice(idx + 1) : queueContext.filter((t) => t.id !== track.id);
        setUpNextQueue(remaining);
      }

      // Ensure IndexedDB local audio files always have a live blob: URL before playback
      if (track.idSource === 'local') {
        void getLocalAudioBlobUrl(track.id).then((blobUrl) => {
          if (!blobUrl) {
            showToast(
              isJa
                ? 'ローカル音声ファイルが見つかりませんでした'
                : 'Local audio file could not be loaded'
            );
            return;
          }
          void globalAudio.playTrack({ ...track, audioUrl: blobUrl }, startAtSec);
        });
        return;
      }

      void globalAudio.playTrack(track, startAtSec);
    },
    [finalizePreviousPlaybackSession, pushTasteSignal, recordHistory, showToast, isJa]
  );

  const playListFromStart = useCallback(
    (tracks: MonochromeTrack[], shuffle = false) => {
      if (tracks.length === 0) return;
      const list = shuffle ? [...tracks].sort(() => Math.random() - 0.5) : [...tracks];
      setShuffleMode(shuffle);
      setPriorityQueue([]);
      setUpNextQueue(list.slice(1));
      playTrackDirect(list[0]);
    },
    [playTrackDirect]
  );

  const handleNextTrack = useCallback(() => {
    const remoteTarget = connectSnapRef.current.remoteTargetDeviceId;
    if (remoteTarget) {
      glassiumConnect.sendRemoteCommand(remoteTarget, { action: 'next' });
      return;
    }

    const current = globalAudio.getState().track;
    if (repeatModeRef.current === 'one' && current) {
      if (playbackSessionRef.current?.verifiedPlayed) {
        pushTasteSignal({
          type: 'play-repeat',
          trackId: current.id,
          title: current.title,
          artist: current.artist,
          genre: current.genre,
          year: current.year,
        });
      }
      globalAudio.seek(0);
      void globalAudio.resume();
      return;
    }

    const prio = priorityQueueRef.current;
    if (prio.length > 0) {
      const [nextTr, ...rest] = prio;
      setPriorityQueue(rest);
      playTrackDirect(nextTr);
      return;
    }

    const up = upNextQueueRef.current;
    if (up.length > 0) {
      if (shuffleModeRef.current && up.length > 1) {
        const pickIdx = Math.floor(Math.random() * up.length);
        const picked = up[pickIdx];
        const rest = up.filter((_, i) => i !== pickIdx);
        setUpNextQueue(rest);
        playTrackDirect(picked);
      } else {
        const [nextTr, ...rest] = up;
        setUpNextQueue(rest);
        playTrackDirect(nextTr);
      }
      return;
    }

    if (repeatModeRef.current === 'all' && playHistoryRef.current.length > 0) {
      const oldest = playHistoryRef.current[playHistoryRef.current.length - 1];
      playTrackDirect(oldest);
      return;
    }

    if (musicPrefs.autoPlayWhenQueueEnds && blendedMixItems.length > 0) {
      const candidate = blendedMixItems.find((m) => m.track.id !== current?.id)?.track;
      if (candidate) {
        playTrackDirect(candidate);
      }
    }
  }, [playTrackDirect, pushTasteSignal, musicPrefs.autoPlayWhenQueueEnds, blendedMixItems]);

  const handlePrevTrack = useCallback(() => {
    const remoteTarget = connectSnapRef.current.remoteTargetDeviceId;
    if (remoteTarget) {
      glassiumConnect.sendRemoteCommand(remoteTarget, { action: 'prev' });
      return;
    }

    if (globalAudio.getCurrentTime() > 3.5) {
      globalAudio.seek(0);
      return;
    }
    const hist = playHistoryRef.current;
    const current = globalAudio.getState().track;
    const prevTrack = hist.find((t) => t.id !== current?.id);
    if (prevTrack) {
      if (current) {
        setPriorityQueue((q) => [current, ...q]);
      }
      playTrackDirect(prevTrack);
    } else {
      globalAudio.seek(0);
    }
  }, [playTrackDirect]);

  const handleTogglePlay = useCallback(() => {
    const remoteTarget = connectSnapRef.current.remoteTargetDeviceId;
    if (remoteTarget) {
      glassiumConnect.sendRemoteCommand(remoteTarget, { action: 'toggle-play' });
      return;
    }
    void globalAudio.togglePlay();
  }, []);

  const handleSeek = useCallback((seconds: number) => {
    const remoteTarget = connectSnapRef.current.remoteTargetDeviceId;
    if (remoteTarget) {
      glassiumConnect.sendRemoteCommand(remoteTarget, { action: 'seek', value: seconds });
      return;
    }
    globalAudio.seek(seconds);
  }, []);

  const handleSeekRatio = useCallback((ratio: number) => {
    const clamped = Math.max(0, Math.min(1, ratio));
    const remoteTarget = connectSnapRef.current.remoteTargetDeviceId;
    if (remoteTarget) {
      const remDur = connectSnapRef.current.remoteTargetDevice?.duration || 0;
      if (remDur > 0) {
        glassiumConnect.sendRemoteCommand(remoteTarget, { action: 'seek', value: clamped * remDur });
      }
      return;
    }
    globalAudio.seekByRatio(clamped);
  }, []);

  const handleVolumeChange = useCallback((vol: number) => {
    const remoteTarget = connectSnapRef.current.remoteTargetDeviceId;
    if (remoteTarget) {
      glassiumConnect.sendRemoteCommand(remoteTarget, { action: 'set-volume', value: vol });
    }
    globalAudio.setVolume(vol);
  }, []);

  // Listen to Track Ended event (with Sleep Timer "end-of-track" support)
  useEffect(() => {
    const onTrackEvent = (e: Event) => {
      const detail = (e as CustomEvent<{ event?: string }>).detail;
      if (detail?.event === 'track-ended') {
        if (sleepTimerModeRef.current === 'end-of-track') {
          setSleepTimerMode('off');
          setSleepTimerEndsAt(null);
          globalAudio.pause();
          showToast(isJa ? 'スリープタイマー：曲の終了で停止しました' : 'Sleep timer: Stopped at end of track');
          return;
        }
        handleNextTrack();
      }
    };
    window.addEventListener('glassium-music-event', onTrackEvent);
    return () => window.removeEventListener('glassium-music-event', onTrackEvent);
  }, [handleNextTrack, isJa, showToast]);

  // Listen to OS-wide 'glassium-music-command' (Desktop, Taskbar, MediaSession)
  useEffect(() => {
    const onCmd = (e: Event) => {
      const detail = (e as CustomEvent<{ action?: string; time?: number; volume?: number }>).detail;
      if (!detail?.action) return;
      if (detail.action === 'toggle-play') handleTogglePlay();
      else if (detail.action === 'next') handleNextTrack();
      else if (detail.action === 'prev') handlePrevTrack();
      else if (detail.action === 'seek' && typeof detail.time === 'number') handleSeek(detail.time);
      else if (detail.action === 'set-volume' && typeof detail.volume === 'number') handleVolumeChange(detail.volume);
    };
    window.addEventListener('glassium-music-command', onCmd);
    return () => window.removeEventListener('glassium-music-command', onCmd);
  }, [handleTogglePlay, handleNextTrack, handlePrevTrack, handleSeek, handleVolumeChange]);

  // Listen to incoming Glassium Connect playback transfers & remote commands
  useEffect(() => {
    const unsubTransfer = glassiumConnect.onTransferReceived((payload: ConnectTransferPayload) => {
      if (Array.isArray(payload.priorityQueue)) setPriorityQueue(payload.priorityQueue);
      if (Array.isArray(payload.upNextQueue)) setUpNextQueue(payload.upNextQueue);
      if (typeof payload.volume === 'number') globalAudio.setVolume(payload.volume);
      if (payload.track) {
        const incomingTrack = payload.track;
        void (async () => {
          try {
            await globalAudio.playTrack(incomingTrack, payload.currentTime || 0);
            const st = globalAudio.getState();
            const loadedOk = Boolean(
              st.track?.id === incomingTrack.id &&
                !st.error &&
                !st.playbackFailure
            );
            const startedOk = payload.isPlaying ? loadedOk && st.isPlaying : loadedOk;
            if (!startedOk) {
              const reason =
                st.playbackFailure?.messageJa ||
                st.error ||
                'playback_failed';
              glassiumConnect.sendTransferAck(payload.fromDeviceId, payload.msgId, false, reason);
              showToast(
                isJa
                  ? `引き継ぎ再生に失敗したため送信元で再生を継続します（${incomingTrack.title}）`
                  : `Transfer playback failed; sender will continue playing (${incomingTrack.title})`
              );
              return;
            }
            recordHistory(incomingTrack);
            if (!payload.isPlaying) {
              globalAudio.pause();
            }
            glassiumConnect.sendTransferAck(payload.fromDeviceId, payload.msgId, true);
            showToast(
              isJa
                ? `${payload.fromDeviceName || '別端末'} から「${incomingTrack.title}」を引き継ぎました`
                : `Playback transferred from ${payload.fromDeviceName || 'device'}: ${incomingTrack.title}`
            );
          } catch (err) {
            const reason = err instanceof Error ? err.message : 'playback_failed';
            glassiumConnect.sendTransferAck(payload.fromDeviceId, payload.msgId, false, reason);
            showToast(
              isJa
                ? `引き継ぎ再生に失敗しました（${incomingTrack.title}）`
                : `Transfer playback failed (${incomingTrack.title})`
            );
          }
        })();
      } else {
        glassiumConnect.sendTransferAck(payload.fromDeviceId, payload.msgId, true);
      }
    });

    const unsubRemote = glassiumConnect.onRemoteCommandReceived((cmd: ConnectRemoteCommand) => {
      if (cmd.action === 'play') void globalAudio.resume();
      else if (cmd.action === 'pause') globalAudio.pause();
      else if (cmd.action === 'toggle-play') void globalAudio.togglePlay();
      else if (cmd.action === 'next') handleNextTrack();
      else if (cmd.action === 'prev') handlePrevTrack();
      else if (cmd.action === 'seek' && typeof cmd.value === 'number') globalAudio.seek(cmd.value);
      else if (cmd.action === 'set-volume' && typeof cmd.value === 'number') globalAudio.setVolume(cmd.value);
      else if (cmd.action === 'load-track' && cmd.track) {
        recordHistory(cmd.track);
        void globalAudio.playTrack(cmd.track, cmd.value || 0);
      }
    });

    return () => {
      unsubTransfer();
      unsubRemote();
    };
  }, [handleNextTrack, handlePrevTrack, recordHistory, isJa, showToast]);

  // Sleep Timer Countdown Effect
  useEffect(() => {
    if (!sleepTimerEndsAt) {
      setSleepCountdownSec(0);
      return;
    }
    const tick = () => {
      const rem = Math.max(0, Math.ceil((sleepTimerEndsAt - Date.now()) / 1000));
      setSleepCountdownSec(rem);
      if (rem <= 0) {
        setSleepTimerMode('off');
        setSleepTimerEndsAt(null);
        globalAudio.pause();
        showToast(isJa ? 'スリープタイマーにより再生を停止しました' : 'Playback paused by Sleep Timer');
      }
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [sleepTimerEndsAt, isJa, showToast]);

  const handleSelectSleepTimer = (mode: SleepTimerMode) => {
    setSleepTimerMode(mode);
    if (mode === 'off' || mode === 'end-of-track') {
      setSleepTimerEndsAt(null);
    } else {
      const mins = Number(mode);
      setSleepTimerEndsAt(Date.now() + mins * 60 * 1000);
    }
    closeAllPopovers();
    showToast(
      mode === 'off'
        ? isJa
          ? 'スリープタイマーを解除しました'
          : 'Sleep timer turned off'
        : mode === 'end-of-track'
        ? isJa
          ? '現在の曲の終了時に停止します'
          : 'Will pause at end of current track'
        : isJa
        ? `${mode}分後に再生を停止します`
        : `Sleep timer set for ${mode} minutes`
    );
  };

  // Glassium Connect Handoff Handlers (pause local audio ONLY after receiver confirms ack)
  const handleTransferToDevice = (targetDeviceId: string) => {
    const st = globalAudio.getState();
    const targetName =
      connectSnapshot.devices.find((d) => d.deviceId === targetDeviceId)?.deviceName || 'Device';
    showToast(
      isJa
        ? `「${targetName}」へ再生引き継ぎを要求中...`
        : `Requesting playback transfer to "${targetName}"...`
    );
    closeAllPopovers();
    void glassiumConnect
      .transferPlayback(targetDeviceId, {
        track: st.track,
        currentTime: globalAudio.getCurrentTime(),
        isPlaying: st.isPlaying,
        priorityQueue,
        upNextQueue,
        volume: st.volume,
      })
      .then((res) => {
        if (res.acknowledged) {
          globalAudio.pause();
          showToast(
            isJa
              ? `「${targetName}」へ再生を引き継ぎました（リモコンモード）`
              : `Transferred playback to "${targetName}" (Remote Mode)`
          );
        } else {
          const isExplicitFailure = Boolean(
            res.reason && res.reason !== 'timeout' && res.reason !== 'disconnected'
          );
          showToast(
            isExplicitFailure
              ? isJa
                ? `「${targetName}」で再生を開始できませんでした。この端末で再生を継続します。`
                : `"${targetName}" failed to start playback. Continuing playback on this device.`
              : isJa
              ? `「${targetName}」から応答がありませんでした。この端末で再生を継続します。`
              : `No response from "${targetName}". Continuing playback on this device.`
          );
        }
      });
  };

  const handleReclaimLocal = () => {
    const remoteDev = connectSnapshot.remoteTargetDevice;
    if (remoteDev) {
      glassiumConnect.sendRemoteCommand(remoteDev.deviceId, { action: 'pause' });
      glassiumConnect.setRemoteTarget(null);
      if (remoteDev.track) {
        void globalAudio.playTrack(remoteDev.track, remoteDev.currentTime || 0);
      }
    } else {
      glassiumConnect.setRemoteTarget(null);
    }
    showToast(isJa ? 'このデバイスでの再生に戻しました' : 'Switched playback back to this device');
    closeAllPopovers();
  };

  // Favorites, Playlists & Offline Download Helpers
  const favoriteArtistKeySet = useMemo(
    () => new Set(favoriteArtists.map((a) => a.name.toLowerCase())),
    [favoriteArtists]
  );

  const toggleFavoriteTrack = useCallback(
    (track: MonochromeTrack) => {
      setFavoriteTracks((prev) => {
        const exists = prev.some((t) => t.id === track.id);
        if (exists) {
          showToast(isJa ? `お気に入りから削除: ${track.title}` : `Removed from Favorites: ${track.title}`);
          return prev.filter((t) => t.id !== track.id);
        }
        pushTasteSignal({
          type: 'favorite-track',
          trackId: track.id,
          title: track.title,
          artist: track.artist,
          genre: track.genre,
          year: track.year,
        });
        showToast(isJa ? `お気に入りに追加: ${track.title}` : `Added to Favorites: ${track.title}`);
        return [{ ...track, lyrics: [] }, ...prev];
      });
    },
    [isJa, showToast, pushTasteSignal]
  );

  const toggleFavoriteArtist = useCallback(
    (artist: MusicArtistCard) => {
      setFavoriteArtists((prev) => {
        const key = artist.name.toLowerCase();
        const exists = prev.some((a) => a.name.toLowerCase() === key);
        if (exists) {
          showToast(isJa ? `フォロー解除: ${artist.name}` : `Unfollowed: ${artist.name}`);
          return prev.filter((a) => a.name.toLowerCase() !== key);
        }
        pushTasteSignal({
          type: 'favorite-artist',
          artist: artist.name,
          genre: artist.genre,
        });
        showToast(isJa ? `お気に入りアーティストに登録: ${artist.name}` : `Following: ${artist.name}`);
        return [artist, ...prev];
      });
    },
    [isJa, showToast, pushTasteSignal]
  );

  const handlePlayNext = useCallback(
    (track: MonochromeTrack) => {
      setPriorityQueue((prev) => [track, ...prev.filter((t) => t.id !== track.id)]);
      showToast(isJa ? `次に再生に追加: ${track.title}` : `Playing next: ${track.title}`);
    },
    [isJa, showToast]
  );

  const handleAddToQueue = useCallback(
    (track: MonochromeTrack) => {
      setUpNextQueue((prev) => [...prev, track]);
      showToast(isJa ? `キューに追加: ${track.title}` : `Added to queue: ${track.title}`);
    },
    [isJa, showToast]
  );

  const handleCreatePlaylist = (name: string, initialTrack?: MonochromeTrack | null) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const pl: CustomPlaylist = {
      id: `pl-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      name: trimmed,
      createdAt: Date.now(),
      tracks: initialTrack ? [{ ...initialTrack, lyrics: [] }] : [],
    };
    setCustomPlaylists((prev) => [pl, ...prev]);
    if (initialTrack) {
      pushTasteSignal({
        type: 'playlist-add',
        trackId: initialTrack.id,
        title: initialTrack.title,
        artist: initialTrack.artist,
        genre: initialTrack.genre,
        year: initialTrack.year,
      });
    }
    setNewPlaylistName('');
    setNewPlaylistModalOpen(false);
    setPlaylistPickerTrack(null);
    showToast(isJa ? `プレイリスト「${trimmed}」を作成しました` : `Created playlist "${trimmed}"`);
  };

  const handleAddTrackToPlaylist = (playlistId: string, track: MonochromeTrack) => {
    setCustomPlaylists((prev) =>
      prev.map((pl) => {
        if (pl.id !== playlistId) return pl;
        if (pl.tracks.some((t) => t.id === track.id)) return pl;
        return { ...pl, tracks: [...pl.tracks, { ...track, lyrics: [] }] };
      })
    );
    pushTasteSignal({
      type: 'playlist-add',
      trackId: track.id,
      title: track.title,
      artist: track.artist,
      genre: track.genre,
      year: track.year,
    });
    const target = customPlaylists.find((p) => p.id === playlistId);
    setPlaylistPickerTrack(null);
    showToast(
      isJa
        ? `「${target?.name || 'プレイリスト'}」に追加しました`
        : `Added to "${target?.name || 'Playlist'}"`
    );
  };

  const handleResetTasteProfile = useCallback(() => {
    clearStoredTasteEvents();
    setTasteBaselineCleared(true);
    setTasteCleared(true);
    setTasteEvents([]);
    setPlayHistory([]);
    setMonthlyPlays({});
    playbackSessionRef.current = null;
    lastVerifiedPlayRef.current = null;
    setConfirmTasteReset(false);
    setMixRefreshNonce((n) => n + 1);
    showToast(
      isJa
        ? '再生履歴とおすすめ学習データを初期化しました'
        : 'Listening history and recommendation profile reset'
    );
  }, [isJa, showToast]);

  const handleClearHistorySelective = useCallback(
    (mode: 'history-only' | 'history-and-taste') => {
      if (mode === 'history-and-taste') {
        handleResetTasteProfile();
        return;
      }
      setPlayHistory([]);
      showToast(
        isJa
          ? '再生履歴のみを消去しました（おすすめ学習は維持）'
          : 'Cleared history list only (kept recommendation profile)'
      );
    },
    [handleResetTasteProfile, isJa, showToast]
  );

  const toggleFavoriteAlbum = useCallback(
    (album: MusicAlbumCard) => {
      setFavoriteAlbums((prev) => {
        const exists = prev.some((a) => a.id === album.id);
        if (exists) {
          showToast(isJa ? `アルバムをライブラリから解除: ${album.title}` : `Removed album: ${album.title}`);
          return prev.filter((a) => a.id !== album.id);
        }
        showToast(isJa ? `アルバムをライブラリに保存: ${album.title}` : `Saved album: ${album.title}`);
        return [album, ...prev];
      });
    },
    [isJa, showToast]
  );

  const handleImportLocalAudioFiles = useCallback(
    async (files: File[]) => {
      const saved = await saveLocalAudioFiles(files);
      if (saved.length === 0) {
        showToast(
          isJa
            ? '対応する音声ファイル（MP3/FLAC/WAV/M4A/OGG等）が見つかりませんでした'
            : 'No supported audio files found'
        );
        return;
      }
      setLocalAudioFiles((prev) => [...saved, ...prev]);
      showToast(
        isJa
          ? `${saved.length} 件のローカル音声を追加しました`
          : `Added ${saved.length} local audio file(s)`
      );
    },
    [isJa, showToast]
  );

  const handlePlayLocalAudioFile = useCallback(
    (meta: LocalAudioMeta, allMetas: LocalAudioMeta[]) => {
      const targetTrack = localAudioMetaToTrack(meta);
      const contextTracks = allMetas.map((m) => localAudioMetaToTrack(m));
      playTrackDirect(targetTrack, contextTracks);
    },
    [playTrackDirect]
  );

  const handleDeleteLocalAudioFile = useCallback(
    (id: string) => {
      void deleteLocalAudioFile(id);
      setLocalAudioFiles((prev) => prev.filter((f) => f.id !== id));
      showToast(isJa ? 'ローカル音声を削除しました' : 'Removed local audio file');
    },
    [isJa, showToast]
  );

  const handleUpdateTasteSettings = useCallback(
    (patch: Partial<Pick<MusicSettingsConfig, 'tasteRerankEnabled' | 'tasteCloudSyncOptIn'>>) => {
      setMusicSettings((prev) => {
        const next: MusicSettingsConfig = { ...prev, ...patch };
        saveMusicSettings(next);
        window.dispatchEvent(new CustomEvent(MUSIC_SETTINGS_CHANGED_EVENT, { detail: next }));
        return next;
      });
    },
    []
  );

  const handleSaveOfflineAndDownload = useCallback(
    async (track: MonochromeTrack) => {
      showToast(isJa ? `オフライン保存・ダウンロード準備中: ${track.title}` : `Saving offline: ${track.title}`);
      const validDur = track.duration > 30 ? Math.round(track.duration) : 0;
      const lyrics = await fetchSynchronizedLyricsFromLrclib(
        track.title,
        track.artist,
        validDur,
        track.monoTrackId
      ).catch(() => [] as LyricLine[]);
      const nowTs = Date.now();
      const unsynced = lyrics.length > 0 && isUnsyncedLyricLines(lyrics);

      setDownloadedEntries((prev) => {
        const filtered = prev.filter((d) => d.track.id !== track.id);
        return [
          {
            track: { ...track, lyrics: [] },
            lyrics,
            savedAt: nowTs,
            lyricsSavedAt: nowTs,
            lyricsVersion: OFFLINE_LYRICS_SCHEMA_VERSION,
            lyricsDurationSec: validDur || undefined,
            lyricsUnsynced: unsynced,
          },
          ...filtered,
        ];
      });

      // Trigger file download via official download endpoint
      try {
        const dlUrl = resolveBackendUrl(
          buildTrackDownloadUrl(
            {
              id: track.id,
              monoTrackId: track.monoTrackId,
              title: track.title,
              artist: track.artist,
            },
            musicSettings
          )
        );
        const a = document.createElement('a');
        a.href = dlUrl;
        a.download = `${track.artist} - ${track.title}.flac`;
        a.rel = 'noopener';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      } catch {
        // Offline library entry is still saved even if file save blocked
      }

      showToast(
        isJa
          ? `オフラインライブラリに保存しました: ${track.title}`
          : `Saved to Offline Library: ${track.title}`
      );
    },
    [musicSettings, isJa, showToast]
  );

  // Import / Export Handlers (JSON + LRC)
  const handleExportLibraryJson = () => {
    const payload = {
      schema: 'glassium-music-backup-v6',
      exportedAt: new Date().toISOString(),
      favoriteTracks,
      favoriteArtists,
      customPlaylists,
      playHistory,
      settings: {
        lyricsGraphicsPreset,
        physilyricsConfig,
        autoHideSidebarOnSearch,
        musicSettings,
      },
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `glassium-music-library-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(isJa ? 'ライブラリJSONをエクスポートしました' : 'Exported library JSON backup');
  };

  const handleImportLibraryJson = (file: File, mode: 'merge' | 'replace') => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '{}')) as {
          favoriteTracks?: MonochromeTrack[];
          favoriteArtists?: MusicArtistCard[];
          customPlaylists?: CustomPlaylist[];
          playHistory?: MonochromeTrack[];
          settings?: {
            lyricsGraphicsPreset?: LyricsGraphicsPreset;
            physilyricsConfig?: PhysilyricsConfig;
            autoHideSidebarOnSearch?: boolean;
          };
        };

        if (Array.isArray(parsed.favoriteTracks)) {
          setFavoriteTracks((prev) =>
            mode === 'replace'
              ? parsed.favoriteTracks!
              : [
                  ...parsed.favoriteTracks!.filter((n) => !prev.some((p) => p.id === n.id)),
                  ...prev,
                ]
          );
        }
        if (Array.isArray(parsed.favoriteArtists)) {
          setFavoriteArtists((prev) =>
            mode === 'replace'
              ? parsed.favoriteArtists!
              : [
                  ...parsed.favoriteArtists!.filter(
                    (n) => !prev.some((p) => p.name.toLowerCase() === n.name.toLowerCase())
                  ),
                  ...prev,
                ]
          );
        }
        if (Array.isArray(parsed.customPlaylists)) {
          setCustomPlaylists((prev) =>
            mode === 'replace'
              ? parsed.customPlaylists!
              : [
                  ...parsed.customPlaylists!.filter((n) => !prev.some((p) => p.id === n.id)),
                  ...prev,
                ]
          );
        }
        if (Array.isArray(parsed.playHistory)) {
          const importedEntries = normalizePlayHistoryStore(parsed.playHistory);
          setPlayHistory((prev) =>
            mode === 'replace'
              ? importedEntries
              : [...importedEntries, ...prev].slice(0, 120)
          );
        }
        if (parsed.settings?.lyricsGraphicsPreset) {
          setLyricsGraphicsPreset(parsed.settings.lyricsGraphicsPreset);
          saveLyricsGraphicsPreset(parsed.settings.lyricsGraphicsPreset);
        }
        if (parsed.settings?.physilyricsConfig) {
          setPhysilyricsConfig(parsed.settings.physilyricsConfig);
          savePhysilyricsConfig(parsed.settings.physilyricsConfig);
        }
        if (typeof parsed.settings?.autoHideSidebarOnSearch === 'boolean') {
          setAutoHideSidebarOnSearch(parsed.settings.autoHideSidebarOnSearch);
        }

        showToast(isJa ? 'ライブラリJSONをインポートしました' : 'Library JSON imported successfully');
      } catch {
        showToast(isJa ? 'JSONファイルの読み込みに失敗しました' : 'Failed to parse JSON file');
      }
    };
    reader.readAsText(file);
  };

  const handleExportCurrentLrc = () => {
    if (!activeDisplayTrack || activeLyrics.length === 0) {
      showToast(isJa ? 'エクスポートできる歌詞がありません' : 'No active lyrics to export');
      return;
    }
    const lrc = formatLyricsToLrc(activeLyrics);
    const blob = new Blob([lrc], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeDisplayTrack.artist} - ${activeDisplayTrack.title}.lrc`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(isJa ? '.lrc 歌詞ファイルを書き出しました' : 'Exported .lrc lyrics file');
  };

  const handleImportLrcFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || '');
      const parsed = parseLrcLyrics(text, activeDisplayTrack?.duration || 200);
      if (parsed.length === 0) {
        showToast(isJa ? '有効なLRC歌詞を検出できませんでした' : 'No valid lyrics found in LRC file');
        return;
      }
      if (activeDisplayTrack) {
        fetchedLyricsMetaRef.current = {
          trackId: activeDisplayTrack.id,
          durationSec: Math.round(activeDisplayTrack.duration || 0),
          isImported: true,
          isSynced: !isUnsyncedLyricLines(parsed),
          engineSignature: lyricsEngineSignature,
        };
      }
      setActiveLyrics(parsed);
      setActiveLyricsMeta({
        providerId: 'local-tap',
        sourceLabel: isJa ? 'インポート LRC' : 'Imported LRC',
        granularity: isUnsyncedLyricLines(parsed) ? 'plain' : 'line',
        songWriters: [],
      });
      if (audioState.track) {
        globalAudio.updateTrackLyrics(audioState.track.id, parsed);
      }
      showToast(
        isJa
          ? `.lrc を読み込みました（${parsed.length}行）`
          : `Imported .lrc file (${parsed.length} lines)`
      );
    };
    reader.readAsText(file);
  };

  // Navigation Helpers (all push onto in-app history stack for Back/Forward & swipe)
  const openArtistView = useCallback(
    (artistName: string) => {
      const primary = artistName.split(/[,、/&]/)[0].trim() || artistName;
      navigateTo({ drillView: { kind: 'artist', artistName: primary } }, { direction: 1 });
    },
    [navigateTo]
  );

  const openAlbumView = useCallback(
    (album: MusicAlbumCard) => {
      navigateTo({ drillView: { kind: 'album', album } }, { direction: 1 });
    },
    [navigateTo]
  );

  const openTrackView = useCallback(
    (track: MonochromeTrack) => {
      navigateTo({ drillView: { kind: 'track', track } }, { direction: 1 });
    },
    [navigateTo]
  );

  const openCategoryView = useCallback(
    (categoryId: string) => {
      navigateTo({ drillView: { kind: 'category', categoryId } }, { direction: 1 });
    },
    [navigateTo]
  );

  // Resolve OS in-app deep links (#music/artist/..., #music/album/..., #music/track/...)
  useEffect(() => {
    const applyDeepLinkHash = () => {
      const rawHash = window.location.hash.replace(/^#/, '');
      if (!rawHash.startsWith('music/')) return;
      const [pathPart, queryPart] = rawHash.split('?');
      const segments = pathPart.split('/').filter(Boolean);
      const kind = segments[1];
      const rawId = segments.slice(2).join('/');
      if (!kind || !rawId) return;
      const decodedId = decodeURIComponent(rawId);
      const params = new URLSearchParams(queryPart || '');
      if (kind === 'artist') {
        openArtistView(decodedId);
      } else if (kind === 'album') {
        const title = params.get('title') || decodedId;
        const artist = params.get('artist') || '';
        const yearParam = Number(params.get('year')) || new Date().getFullYear();
        openAlbumView({
          id: decodedId,
          title,
          artist,
          year: yearParam,
          releaseType: 'Album',
          qualityTier: 'HD',
        });
      } else if (kind === 'track') {
        const title = params.get('title') || '';
        const artist = params.get('artist') || '';
        const q = `${title} ${artist}`.trim() || decodedId;
        void searchMusicHierarchical(q).then((res) => {
          const matched =
            res.tracks.find((t) => t.id === decodedId) ||
            res.tracks.find(
              (t) =>
                title &&
                t.title.toLowerCase() === title.toLowerCase() &&
                (!artist || t.artist.toLowerCase().includes(artist.toLowerCase()))
            ) ||
            res.tracks[0];
          if (matched) {
            openTrackView(matched);
          }
        });
      }
    };
    applyDeepLinkHash();
    window.addEventListener('hashchange', applyDeepLinkHash);
    return () => window.removeEventListener('hashchange', applyDeepLinkHash);
  }, [openArtistView, openAlbumView, openTrackView]);

  // In-app OS deep link helper (#music/track/..., #music/artist/..., #music/album/...)
  const copyDeepLink = useCallback(
    (hashPath: string, label: string) => {
      const url = `${window.location.origin}${window.location.pathname}#${hashPath}`;
      try {
        window.navigator.clipboard?.writeText(url).catch(() => {});
      } catch {
        // ignore clipboard denial
      }
      showToast(isJa ? `${label}のリンクをコピーしました` : `Copied ${label} link`);
    },
    [isJa, showToast]
  );

  const openDeepLinkNewTab = useCallback((hashPath: string) => {
    const url = `${window.location.origin}${window.location.pathname}#${hashPath}`;
    try {
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.target = '_blank';
      anchor.rel = 'noopener noreferrer';
      anchor.click();
    } catch {
      // ignore popup block
    }
  }, []);

  const handleTriggerChangeCover = useCallback((track: MonochromeTrack) => {
    coverTargetTrackRef.current = track;
    coverInputRef.current?.click();
  }, []);

  const handleCoverFilePicked = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      const target = coverTargetTrackRef.current;
      e.target.value = '';
      if (!file || !target) return;
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const maxDim = 380;
          const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(img.width * scale));
          canvas.height = Math.max(1, Math.round(img.height * scale));
          const ctx = canvas.getContext('2d');
          if (!ctx) return;
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
          setCoverOverrides((prev) => {
            const next = { ...prev, [target.id]: dataUrl };
            safeSaveJson(COVER_OVERRIDES_KEY, next);
            return next;
          });
          showToast(isJa ? `「${target.title}」のカバーを更新しました` : `Updated cover for "${target.title}"`);
        };
        img.src = String(reader.result || '');
      };
      reader.readAsDataURL(file);
    },
    [isJa, showToast]
  );

  const handleBlockContent = useCallback(
    (kind: 'artist' | 'album' | 'track', id: string, label: string) => {
      setMusicPrefs((prev) => {
        if (prev.blockedItems.some((b) => b.kind === kind && b.id === id)) return prev;
        const next = saveMusicPreferences({
          blockedItems: [{ id, kind, label, addedAt: Date.now() }, ...prev.blockedItems].slice(0, 200),
        });
        return next;
      });
      showToast(isJa ? `「${label}」をブロックしました` : `Blocked "${label}"`);
    },
    [isJa, showToast]
  );

  const handleStartRadioFromTrack = useCallback(
    (track: MonochromeTrack) => {
      const pool = blendedMixItems.map((m) => m.track).filter((t) => t.id !== track.id);
      const primaryArtist = track.artist.split(/[,、/&]/)[0].trim() || track.artist;
      playTrackDirect(track);
      if (pool.length > 0) {
        setUpNextQueue(pool.slice(0, 20));
      } else {
        void searchMusicHierarchical(primaryArtist).then((res) => {
          setUpNextQueue(res.tracks.filter((t) => t.id !== track.id).slice(0, 20));
        });
      }
      showToast(isJa ? `「${track.title}」の無限ラジオを開始しました` : `Started radio from "${track.title}"`);
    },
    [blendedMixItems, playTrackDirect, isJa, showToast]
  );

  const buildFullTrackMenu = useCallback(
    (track: MonochromeTrack) =>
      buildTrackLiquidMenuItems(track, {
        isJa,
        isFavorite: favoriteTrackIdSet.has(track.id),
        activeSource: musicSettings.sourceSite,
        onStartRadio: handleStartRadioFromTrack,
        onPlayNext: handlePlayNext,
        onAddToQueue: handleAddToQueue,
        onAddToPlaylist: (tr) => setPlaylistPickerTrack(tr),
        onToggleFavorite: toggleFavoriteTrack,
        onOpenArtist: openArtistView,
        onOpenAlbum: (tr) =>
          openAlbumView({
            id: `album-from-${tr.id}`,
            title: tr.album || tr.title,
            artist: tr.artist,
            artworkUrl: resolveTrackArtwork(tr),
            year: tr.year || 2024,
            releaseType: 'Album',
            qualityTier: deriveTrackQualityTier(tr).tier,
          }),
        onDownload: (tr) => void handleSaveOfflineAndDownload(tr),
        onSelectSource: (src) => {
          const next = saveMusicSettings({ sourceSite: src });
          setMusicSettings(next);
          showToast(isJa ? `音源モードを「${src}」に変更しました` : `Audio source: ${src}`);
        },
        onCopyLink: (tr) =>
          copyDeepLink(
            `music/track/${encodeURIComponent(tr.id)}?title=${encodeURIComponent(tr.title)}&artist=${encodeURIComponent(tr.artist)}`,
            tr.title
          ),
        onShare: (tr) => {
          const shareText = `${tr.title} — ${tr.artist}`;
          if (typeof navigator !== 'undefined' && navigator.share) {
            void navigator.share({ title: tr.title, text: shareText }).catch(() => {});
          } else {
            copyDeepLink(
              `music/track/${encodeURIComponent(tr.id)}?title=${encodeURIComponent(tr.title)}&artist=${encodeURIComponent(tr.artist)}`,
              tr.title
            );
          }
        },
        onOpenNewTab: (tr) =>
          openDeepLinkNewTab(
            `music/track/${encodeURIComponent(tr.id)}?title=${encodeURIComponent(tr.title)}&artist=${encodeURIComponent(tr.artist)}`
          ),
        onShowInfo: (tr) => openTrackView(tr),
        onChangeCover: handleTriggerChangeCover,
        onBlockTrack: (tr) => handleBlockContent('track', tr.id, tr.title),
        onBlockAlbum: (tr) => handleBlockContent('album', tr.album || tr.title, tr.album || tr.title),
        onBlockArtist: (aName) => handleBlockContent('artist', aName.toLowerCase(), aName),
      }),
    [
      isJa,
      favoriteTrackIdSet,
      musicSettings.sourceSite,
      handleStartRadioFromTrack,
      handlePlayNext,
      handleAddToQueue,
      toggleFavoriteTrack,
      openArtistView,
      openAlbumView,
      resolveTrackArtwork,
      handleSaveOfflineAndDownload,
      copyDeepLink,
      openDeepLinkNewTab,
      openTrackView,
      handleTriggerChangeCover,
      handleBlockContent,
      showToast,
    ]
  );

  // Settings JSON Export/Import & Cache Reset handlers
  const handleExportSettingsJson = useCallback(() => {
    const payload = {
      schema: 'glassium-music-settings-v1',
      exportedAt: new Date().toISOString(),
      musicPrefs,
      musicSettings,
      lyricsEngineSettings,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `glassium-music-settings-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(isJa ? '設定JSONを書き出しました' : 'Exported settings JSON');
  }, [musicPrefs, musicSettings, lyricsEngineSettings, isJa, showToast]);

  const handleImportSettingsJson = useCallback(
    (file: File) => {
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result || '{}'));
          if (parsed.musicPrefs) {
            setMusicPrefs(saveMusicPreferences(parsed.musicPrefs));
          }
          if (parsed.musicSettings) {
            setMusicSettings(saveMusicSettings(parsed.musicSettings));
          }
          if (parsed.lyricsEngineSettings) {
            updateLyricsEngineSettings(parsed.lyricsEngineSettings, true);
          }
          showToast(isJa ? '設定JSONを読み込みました' : 'Imported settings JSON');
        } catch {
          showToast(isJa ? '設定JSONの読み込みに失敗しました' : 'Failed to parse settings JSON');
        }
      };
      reader.readAsText(file);
    },
    [updateLyricsEngineSettings, isJa, showToast]
  );

  const handleClearMusicCache = useCallback(() => {
    setCategoryCache({});
    setCoverOverrides({});
    safeSaveJson(COVER_OVERRIDES_KEY, {});
    showToast(isJa ? '一時キャッシュを消去しました' : 'Cleared temporary cache');
  }, [isJa, showToast]);

  const handleResetAllLocalData = useCallback(() => {
    setFavoriteTracks([]);
    setFavoriteAlbums([]);
    setFavoriteArtists([]);
    setCustomPlaylists([]);
    setPlayHistory([]);
    setMonthlyPlays({});
    setCoverOverrides({});
    safeSaveJson(COVER_OVERRIDES_KEY, {});
    clearStoredTasteEvents();
    setTasteEvents([]);
    setMusicPrefs(resetMusicPreferences());
    showToast(isJa ? 'ローカルデータを初期化しました' : 'Reset all local music data');
  }, [isJa, showToast]);

  const openTrackContextMenu = (e: React.MouseEvent, track: MonochromeTrack) => {
    e.preventDefault();
    e.stopPropagation();
    const x = Math.min(window.innerWidth - 260, Math.max(12, e.clientX));
    const y = Math.min(window.innerHeight - 360, Math.max(12, e.clientY));
    setContextMenu({ track, x, y });
  };

  // Close context menu on outside click
  useEffect(() => {
    if (!contextMenu) return;
    const onDocClick = () => setContextMenu(null);
    window.addEventListener('click', onDocClick);
    return () => window.removeEventListener('click', onDocClick);
  }, [contextMenu]);

  // Helper: Render Reusable Song Row (Hierarchical Search, Browse, Album, Artist, Library)
  const renderTrackRow = (
    track: MonochromeTrack,
    index: number,
    queueList: MonochromeTrack[],
    options?: { showIndex?: boolean; onRemoveFromList?: () => void }
  ) => {
    const isCurrent = activeDisplayTrack?.id === track.id;
    const isFav = favoriteTrackIdSet.has(track.id);
    const qInfo = deriveTrackQualityTier(track);

    return (
      <div
        key={`${track.id}-${index}`}
        onDoubleClick={() => playTrackDirect(track, queueList)}
        onContextMenu={(e) => openTrackContextMenu(e, track)}
        className={`group flex items-center gap-3 px-3 py-2 rounded-xl transition ${
          isCurrent
            ? isDark
              ? 'bg-white/[0.11] ring-1 ring-white/15'
              : 'bg-slate-900/[0.08] ring-1 ring-slate-900/15'
            : isDark
            ? 'hover:bg-white/[0.06]'
            : 'hover:bg-slate-900/[0.05]'
        }`}
      >
        {/* Track # or Thumbnail */}
        {options?.showIndex ? (
          <button
            type="button"
            onClick={() => playTrackDirect(track, queueList)}
            className="w-7 text-center font-mono tabular-nums text-xs opacity-60 group-hover:opacity-100 cursor-pointer shrink-0"
          >
            {isCurrent && audioState.isPlaying ? (
              <Icon name="Volume2" size={14} fluent={false} style={{ color: accentHex }} className="mx-auto" />
            ) : (
              <span>{index + 1}</span>
            )}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => playTrackDirect(track, queueList)}
            className="relative w-11 h-11 rounded-lg overflow-hidden bg-white/10 shrink-0 cursor-pointer"
          >
            {track.artworkUrl ? (
              <img src={track.artworkUrl} alt={track.title} className="w-full h-full object-cover" />
            ) : (
              <div className="w-full h-full flex items-center justify-center">
                <Icon name="Music" size={18} fluent={false} className="opacity-50" />
              </div>
            )}
            <div className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 transition flex items-center justify-center">
              <Icon name="Play" size={16} fluent={false} className="text-white" />
            </div>
          </button>
        )}

        {/* Title + Clickable Artist */}
        <div className="min-w-0 flex-1">
          <button
            type="button"
            onClick={() => playTrackDirect(track, queueList)}
            style={isCurrent ? { color: accentHex } : undefined}
            className="block w-full text-left text-sm font-semibold truncate cursor-pointer hover:underline"
          >
            {track.title}
          </button>
          <div className="flex items-center gap-1.5 text-xs opacity-65 truncate">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                openArtistView(track.artist);
              }}
              className="hover:underline hover:opacity-100 truncate cursor-pointer"
            >
              {track.artist}
            </button>
            {!isAlbumDuplicateOfTitle(track.title, track.album) && (
              <>
                <span className="opacity-40">·</span>
                <span className="truncate opacity-75">{track.album}</span>
              </>
            )}
          </div>
        </div>

        {/* Amazon Music-Style Quality Badge */}
        <div className="hidden sm:block shrink-0">
          <QualityBadgeChip tier={qInfo.tier} compact />
        </div>

        {/* Duration (tabular-nums) */}
        <span className="text-xs font-mono tabular-nums opacity-55 w-11 text-right shrink-0">
          {formatDuration(track.duration)}
        </span>

        {/* 1-Click Favorite Heart Toggle */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            toggleFavoriteTrack(track);
          }}
          title={isFav ? (isJa ? 'お気に入り解除' : 'Remove favorite') : isJa ? 'お気に入り登録' : 'Add favorite'}
          className={`p-1.5 rounded-lg transition cursor-pointer shrink-0 ${
            isFav ? 'text-rose-400 opacity-100' : 'opacity-40 group-hover:opacity-90 hover:bg-white/10'
          }`}
        >
          <Icon name="Heart" size={15} fluent={false} />
        </button>

        {/* Optional Remove button (for Playlists/Downloads) */}
        {options?.onRemoveFromList && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              options.onRemoveFromList?.();
            }}
            title={isJa ? 'リストから削除' : 'Remove'}
            className="p-1.5 rounded-lg opacity-45 hover:opacity-100 hover:text-rose-400 transition cursor-pointer shrink-0"
          >
            <Icon name="Trash2" size={14} fluent={false} />
          </button>
        )}

        {/* Three-dot Context Menu Trigger */}
        <button
          type="button"
          onClick={(e) => openTrackContextMenu(e, track)}
          title={isJa ? 'メニュー' : 'More options'}
          className="p-1.5 rounded-lg opacity-55 hover:opacity-100 hover:bg-white/10 transition cursor-pointer shrink-0"
        >
          <Icon name="List" size={15} fluent={false} />
        </button>
      </div>
    );
  };

  // Player Bar Display Values (Local or Remote Controller Mode)
  const [barScrubRatio, setBarScrubRatio] = useState<number | null>(null);
  const [prevSkipSeq, setPrevSkipSeq] = useState<number>(0);
  const [nextSkipSeq, setNextSkipSeq] = useState<number>(0);
  const barSeekRef = useRef<HTMLDivElement | null>(null);
  const isRemoteMode = Boolean(connectSnapshot.remoteTargetDevice);
  const barPlaying = isRemoteMode
    ? Boolean(connectSnapshot.remoteTargetDevice?.isPlaying)
    : audioState.isPlaying;
  const barCurrentTime = isRemoteMode
    ? connectSnapshot.remoteTargetDevice?.currentTime || 0
    : audioState.currentTime;
  const barDuration = isRemoteMode
    ? (connectSnapshot.remoteTargetDevice?.duration && connectSnapshot.remoteTargetDevice.duration > 0
        ? connectSnapshot.remoteTargetDevice.duration
        : activeDisplayTrack?.duration && activeDisplayTrack.duration > 0
        ? activeDisplayTrack.duration
        : 0)
    : audioState.duration > 0
    ? audioState.duration
    : activeDisplayTrack?.duration && activeDisplayTrack.duration > 0
    ? activeDisplayTrack.duration
    : 0;
  const displayedBarTime =
    barScrubRatio !== null && barDuration > 0 ? barScrubRatio * barDuration : barCurrentTime;
  const barProgressPct =
    barScrubRatio !== null
      ? barScrubRatio * 100
      : barDuration > 0
      ? Math.min(100, Math.max(0, (barCurrentTime / barDuration) * 100))
      : 0;
  const activeTrackQuality = deriveTrackQualityTier(activeDisplayTrack);
  const nextUpTrack = priorityQueue[0] || upNextQueue[0] || null;
  const overlayQualityLabel = useMemo(() => {
    if (!activeDisplayTrack) return undefined;
    const fmt = (activeDisplayTrack.format || '').trim();
    const br = (activeDisplayTrack.bitrate || '').trim();
    if (fmt && br && !fmt.toLowerCase().includes(br.toLowerCase())) {
      return `${fmt.toUpperCase()} · ${br}`;
    }
    return (fmt || br || activeTrackQuality.shortBadge).toUpperCase();
  }, [activeDisplayTrack, activeTrackQuality.shortBadge]);

  const surfaceBg = isDark ? 'text-white' : 'text-slate-900';
  const subtleCard = isDark
    ? 'bg-white/[0.04] border-white/[0.08] hover:bg-white/[0.08]'
    : 'bg-white border-slate-200/80 hover:bg-slate-50 shadow-sm';

  const sourcePopoverAnim = useAnimatedPopoverPresence(popovers.source, liteMode ? 10 : 175);
  const qualityPopoverAnim = useAnimatedPopoverPresence(popovers.quality, liteMode ? 10 : 175);
  const connectPopoverAnim = useAnimatedPopoverPresence(popovers.connect, liteMode ? 10 : 175);
  const eqPopoverAnim = useAnimatedPopoverPresence(popovers.eq, liteMode ? 10 : 175);

  const dynamicBackdropGradient = useMemo(() => {
    if (musicPrefs.themeId !== 'dynamic-artwork') return undefined;
    return buildDynamicBackgroundGradient(accentHex, isDark);
  }, [musicPrefs.themeId, accentHex, isDark]);

  const sidebarPlaylistSummaries = useMemo(
    () =>
      customPlaylists.map((pl) => ({
        id: pl.id,
        name: pl.name,
        trackCount: pl.tracks.length,
        coverUrl: pl.tracks.find((t) => Boolean(t.artworkUrl))?.artworkUrl,
      })),
    [customPlaylists]
  );

  const favoriteCoverUrl = useMemo(
    () => favoriteTracks.find((t) => Boolean(t.artworkUrl))?.artworkUrl,
    [favoriteTracks]
  );

  const monthlyTopCoverUrl = useMemo(
    () => monthlyTopEntries.find((e) => Boolean(e.track.artworkUrl))?.track.artworkUrl,
    [monthlyTopEntries]
  );

  const currentMonthLabel = useMemo(() => {
    const now = new Date();
    if (isJa) return `${now.getFullYear()}年${now.getMonth() + 1}月`;
    return now.toLocaleDateString('en-US', { year: 'numeric', month: 'short' });
  }, [isJa]);

  const navViewKey = getNavSnapshotKey(currentNav);
  const swipeEffectiveDragX = musicPrefs.swipeNavReversed ? -swipeDragX : swipeDragX;
  const swipeHintActive =
    musicPrefs.swipeNavEnabled &&
    ((swipeEffectiveDragX >= 52 && canGoBack) || (swipeEffectiveDragX <= -52 && canGoForward));

  return (
    <LiquidGlassFilterProvider>
      <div
        data-music-blur={musicPrefs.disableBlur ? 'off' : 'on'}
        style={{
          fontFamily: activeMusicFontFamily,
          backgroundColor: activeMusicTheme.bg,
          color: activeMusicTheme.text,
          ['--music-accent' as string]: activeMusicTheme.accent,
          ['--music-accent-fg' as string]: activeMusicTheme.accentText,
          ['--music-surface' as string]: activeMusicTheme.surface,
          transition: 'background-color 320ms ease, color 220ms ease',
        }}
        className={`relative w-full h-full flex flex-col overflow-hidden select-none ${surfaceBg}`}
      >
      {dynamicBackdropGradient && (
        <div
          aria-hidden="true"
          style={{
            backgroundImage: dynamicBackdropGradient,
            transition: 'background-image 420ms ease, opacity 320ms ease',
          }}
          className="pointer-events-none absolute inset-0 z-0 opacity-95"
        />
      )}
      <input
        ref={coverInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleCoverFilePicked}
      />
      {/* ====================================================================
          MAIN SHELL: Liquid Glass Collapsible Left Sidebar + Content Viewport
         ==================================================================== */}
      <div className="flex-1 min-h-0 flex overflow-hidden relative">
        <MusicSidebar
          isDark={isDark}
          isJa={isJa}
          compact={sidebarCompact}
          onToggleCompact={handleToggleSidebarCompact}
          libraryExpanded={librarySidebarExpanded}
          onToggleLibraryExpanded={() => setLibrarySidebarExpanded((v) => !v)}
          activePage={activePage}
          activeLibraryTab={libraryTab}
          activePlaylistId={drillView.kind === 'playlist' ? drillView.playlistId : null}
          settingsOpen={activePage === 'settings' && drillView.kind === 'none'}
          itemOrder={musicPrefs.sidebarOrder}
          itemVisibility={musicPrefs.sidebarVisible}
          favoriteCount={favoriteTracks.length}
          favoriteCoverUrl={favoriteCoverUrl}
          monthlyTopCount={monthlyTopEntries.length}
          monthlyTopCoverUrl={monthlyTopCoverUrl}
          playlists={sidebarPlaylistSummaries}
          onSelectHome={() => {
            closeAllPopovers();
            navigateTo({ page: 'browse', drillView: { kind: 'none' } });
          }}
          onSelectLibrary={() => {
            closeAllPopovers();
            navigateTo({ page: 'library', drillView: { kind: 'none' } });
          }}
          onSelectFavorites={() => {
            closeAllPopovers();
            navigateTo({ page: 'library', libraryTab: 'songs', drillView: { kind: 'none' } });
          }}
          onSelectMonthlyTop={() => {
            closeAllPopovers();
            navigateTo({ page: 'monthly-top', drillView: { kind: 'none' } });
          }}
          onSelectPlaylist={(playlistId) => {
            closeAllPopovers();
            navigateTo({ page: 'library', drillView: { kind: 'playlist', playlistId } });
          }}
          onCreatePlaylist={() => {
            closeAllPopovers();
            setNewPlaylistModalOpen(true);
          }}
          onSelectRecent={() => {
            closeAllPopovers();
            navigateTo({ page: 'recent', drillView: { kind: 'none' } });
          }}
          onSelectImportExport={() => {
            closeAllPopovers();
            navigateTo({ page: 'import-export', drillView: { kind: 'none' } });
          }}
          onToggleSettings={() => {
            closeAllPopovers();
            navigateTo({ page: 'settings', drillView: { kind: 'none' } });
          }}
          onOpenAbout={() => {
            closeAllPopovers();
            setAboutModalOpen(true);
          }}
        />

        {/* Main Viewport Area (Persistent Liquid Glass Top Bar + Swipeable Slide Content) */}
        <main className="flex-1 min-w-0 flex flex-col overflow-hidden relative">
          <MusicTopBar
            isDark={isDark}
            isJa={isJa}
            liteMode={liteMode || musicPrefs.disableBlur}
            accentHex={activeMusicTheme.accent || accentHex}
            sidebarCompact={sidebarCompact}
            onToggleSidebar={handleToggleSidebarCompact}
            canGoBack={canGoBack}
            canGoForward={canGoForward}
            onGoBack={goBack}
            onGoForward={goForward}
            searchQuery={searchQuery}
            onSearchFocus={() => {
              if (autoHideSidebarOnSearch) setSidebarCompact(true);
            }}
            onSearchChange={(val) => {
              setSearchQuery(val);
              if (val.trim() && autoHideSidebarOnSearch) {
                setSidebarCompact(true);
              }
            }}
            onSearchSubmit={() => {
              if (searchQuery.trim()) {
                navigateTo({ page: 'search', drillView: { kind: 'none' } });
                setSearchRetryNonce((n) => n + 1);
              }
            }}
            onSearchClear={() => setSearchQuery('')}
            searchInputRef={searchInputRef}
            liveSuggestions={displayedSearchResults.tracks}
            liveSuggestionsLoading={isSearching}
            resolveArtwork={resolveTrackArtwork}
            onSelectSuggestionTrack={(tr) => openTrackView(tr)}
            onPlaySuggestionTrack={(tr) => playTrackDirect(tr)}
            queueCount={priorityQueue.length + upNextQueue.length}
            queueOpen={queueDrawerOpen}
            onToggleQueue={() => setQueueDrawerOpen((v) => !v)}
            userName={user?.name || 'Glassium User'}
            userEmail={user?.email}
            userAvatar={user?.avatar}
            isCloudSignedIn={shellSyncStatus !== 'signed-out'}
            tasteSignalCount={tasteProfile.totalSignals}
            favoriteCount={favoriteTracks.length}
            historyCount={playHistory.length}
            topArtistNames={tasteProfile.topArtists.map((a) => a.name)}
            tasteRerankEnabled={musicSettings.tasteRerankEnabled}
            onToggleTasteRerank={(next) => handleUpdateTasteSettings({ tasteRerankEnabled: next })}
            tasteCloudSyncOptIn={musicSettings.tasteCloudSyncOptIn}
            onToggleTasteCloudSync={(next) =>
              handleUpdateTasteSettings({ tasteCloudSyncOptIn: next })
            }
            onOpenSettings={() => {
              closeAllPopovers();
              navigateTo({ page: 'settings', drillView: { kind: 'none' } });
            }}
            onOpenRecent={() => {
              closeAllPopovers();
              navigateTo({ page: 'recent', drillView: { kind: 'none' } });
            }}
          />

          {/* Horizontal Swipe Navigation Edge Feedback Indicator */}
          {swipeHintActive && (
            <div
              className={`pointer-events-none absolute top-1/2 -translate-y-1/2 z-40 px-3.5 py-2 rounded-full text-xs font-bold border shadow-xl backdrop-blur-xl transition-opacity ${
                swipeDragX > 0 ? 'left-4' : 'right-4'
              } ${
                isDark
                  ? 'bg-white/15 border-white/25 text-white'
                  : 'bg-slate-900/85 border-slate-700 text-white'
              }`}
            >
              {swipeEffectiveDragX > 0
                ? isJa
                  ? '← 戻る'
                  : '← Back'
                : isJa
                ? '進む →'
                : 'Forward →'}
            </div>
          )}

          {/* Scrollable Main Content Viewport with Horizontal Swipe-to-Navigate */}
          <div
            onPointerDown={handleViewportPointerDown}
            onPointerMove={handleViewportPointerMove}
            onPointerUp={finishViewportSwipe}
            onPointerCancel={finishViewportSwipe}
            className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden px-5 sm:px-7 py-5 space-y-8 touch-pan-y"
          >
            <div
              style={{
                transform: swipeDragX !== 0 ? `translate3d(${swipeDragX}px, 0, 0)` : undefined,
                transition: swipeDragX === 0 ? 'transform 180ms cubic-bezier(0.16, 1, 0.3, 1)' : 'none',
              }}
            >
              <AnimatePresence mode="wait" initial={false} custom={navDirection}>
                <motion.div
                  key={navViewKey}
                  custom={navDirection}
                  initial={
                    liteMode || navDirection === 0
                      ? { opacity: 1, x: 0 }
                      : { opacity: 0, x: navDirection > 0 ? 44 : -44 }
                  }
                  animate={{ opacity: 1, x: 0 }}
                  exit={
                    liteMode || navDirection === 0
                      ? { opacity: 1, x: 0 }
                      : { opacity: 0, x: navDirection > 0 ? -36 : 36 }
                  }
                  transition={{ duration: liteMode ? 0 : 0.19, ease: [0.16, 1, 0.3, 1] }}
                  className="space-y-8"
                >
            {/* ----------------------------------------------------------------
                DRILL-DOWN 0: CATEGORY DETAIL SLIDE-IN VIEW (話題・新着カテゴリ)
               ---------------------------------------------------------------- */}
            {drillView.kind === 'category' && (() => {
              const cat =
                MUSIC_DISCOVERY_CATEGORIES.find((c) => c.id === drillView.categoryId) ||
                MUSIC_DISCOVERY_CATEGORIES[0];
              return (
                <MusicCategoryDetailView
                  category={cat}
                  entry={categoryCache[cat.id]}
                  isDark={isDark}
                  isJa={isJa}
                  accentHex={accentHex}
                  currentTrackId={activeDisplayTrack?.id}
                  isPlaying={audioState.isPlaying}
                  favoriteTrackIds={favoriteTrackIdSet}
                  onPlayTrack={playTrackDirect}
                  onPlayAll={playListFromStart}
                  onToggleFavorite={toggleFavoriteTrack}
                  onAddToQueue={handleAddToQueue}
                />
              );
            })()}

            {/* ----------------------------------------------------------------
                DRILL-DOWN 1: RENEWED ARTIST DETAIL VIEW (Liquid Glass)
               ---------------------------------------------------------------- */}
            {drillView.kind === 'artist' && (
              <MusicArtistDetailPage
                artist={artistDetail}
                loading={isLoadingArtist}
                isDark={isDark}
                isJa={isJa}
                liteMode={liteMode || musicPrefs.disableBlur}
                isFollowing={Boolean(artistDetail && favoriteArtistKeySet.has(artistDetail.name.toLowerCase()))}
                currentTrackId={activeDisplayTrack?.id}
                isPlaying={audioState.isPlaying}
                resolveArtwork={resolveTrackArtwork}
                buildTrackMenu={buildFullTrackMenu}
                onPlayTrack={(tr, queue) => {
                  const idx = queue.findIndex((q) => q.id === tr.id);
                  if (idx >= 0) {
                    setPriorityQueue([]);
                    setUpNextQueue(queue.slice(idx + 1));
                  }
                  playTrackDirect(tr);
                }}
                onStartRadio={() => {
                  if (artistDetail && artistDetail.topTracks.length > 0) {
                    playListFromStart(artistDetail.topTracks, true);
                  }
                }}
                onShuffle={() => {
                  if (artistDetail && artistDetail.topTracks.length > 0) {
                    playListFromStart(artistDetail.topTracks, true);
                  }
                }}
                onDownloadArtist={() => {
                  if (artistDetail?.topTracks[0]) {
                    void handleSaveOfflineAndDownload(artistDetail.topTracks[0]);
                  }
                }}
                onToggleFollow={() => {
                  if (!artistDetail) return;
                  toggleFavoriteArtist({
                    id: `artist-${encodeURIComponent(artistDetail.name.toLowerCase())}`,
                    name: artistDetail.name,
                    artworkUrl: artistDetail.avatarUrl,
                    genre: artistDetail.genre,
                    isVerified: true,
                  });
                }}
                onCopyArtistLink={() =>
                  artistDetail &&
                  copyDeepLink(`music/artist/${encodeURIComponent(artistDetail.name)}`, artistDetail.name)
                }
                onOpenArtistNewTab={() =>
                  artistDetail && openDeepLinkNewTab(`music/artist/${encodeURIComponent(artistDetail.name)}`)
                }
                onBlockArtist={(name) => handleBlockContent('artist', name.toLowerCase(), name)}
                onOpenAlbum={openAlbumView}
                onOpenTrack={openTrackView}
                onOpenArtist={openArtistView}
              />
            )}

            {/* ----------------------------------------------------------------
                DRILL-DOWN 2: RENEWED ALBUM / EP / SINGLE DETAIL VIEW
               ---------------------------------------------------------------- */}
            {drillView.kind === 'album' && (
              <MusicAlbumDetailPage
                album={drillView.album}
                tracks={albumTracks}
                loading={isLoadingAlbum}
                isDark={isDark}
                isJa={isJa}
                liteMode={liteMode || musicPrefs.disableBlur}
                isSaved={favoriteAlbumIdSet.has(drillView.album.id)}
                currentTrackId={activeDisplayTrack?.id}
                isPlaying={audioState.isPlaying}
                resolveArtwork={resolveTrackArtwork}
                buildTrackMenu={buildFullTrackMenu}
                onPlayAll={playListFromStart}
                onPlayTrack={(tr, queue) => {
                  const idx = queue.findIndex((q) => q.id === tr.id);
                  if (idx >= 0) {
                    setPriorityQueue([]);
                    setUpNextQueue(queue.slice(idx + 1));
                  }
                  playTrackDirect(tr);
                }}
                onToggleSave={() => toggleFavoriteAlbum(drillView.album)}
                onDownloadAlbum={() => {
                  if (albumTracks[0]) void handleSaveOfflineAndDownload(albumTracks[0]);
                }}
                onCopyAlbumLink={() =>
                  copyDeepLink(`music/album/${encodeURIComponent(drillView.album.id)}`, drillView.album.title)
                }
                onOpenAlbumNewTab={() =>
                  openDeepLinkNewTab(`music/album/${encodeURIComponent(drillView.album.id)}`)
                }
                onBlockAlbum={() =>
                  handleBlockContent('album', drillView.album.id, drillView.album.title)
                }
                onOpenArtist={openArtistView}
                onOpenTrack={openTrackView}
              />
            )}

            {/* ----------------------------------------------------------------
                DRILL-DOWN 2.5: RENEWED TRACK DETAIL VIEW
               ---------------------------------------------------------------- */}
            {drillView.kind === 'track' && (
              <MusicTrackDetailPage
                track={drillView.track}
                albumTracks={trackDetailAlbumTracks}
                similarTracks={trackDetailSimilarTracks}
                loadingRelated={isLoadingTrackDetail}
                isDark={isDark}
                isJa={isJa}
                liteMode={liteMode || musicPrefs.disableBlur}
                isFavorite={favoriteTrackIdSet.has(drillView.track.id)}
                currentTrackId={activeDisplayTrack?.id}
                isPlaying={audioState.isPlaying}
                resolveArtwork={resolveTrackArtwork}
                buildTrackMenu={buildFullTrackMenu}
                onPlayTrack={(tr, queue) => {
                  const idx = queue.findIndex((q) => q.id === tr.id);
                  if (idx >= 0) {
                    setPriorityQueue([]);
                    setUpNextQueue(queue.slice(idx + 1));
                  }
                  playTrackDirect(tr);
                }}
                onTogglePauseCurrent={handleTogglePlay}
                onOpenLyrics={() => {
                  if (activeDisplayTrack?.id !== drillView.track.id) {
                    playTrackDirect(drillView.track);
                  }
                  setLyricsOpen(true);
                }}
                onShare={(tr) =>
                  copyDeepLink(
                    `music/track/${encodeURIComponent(tr.id)}?title=${encodeURIComponent(tr.title)}&artist=${encodeURIComponent(tr.artist)}`,
                    tr.title
                  )
                }
                onDownload={(tr) => void handleSaveOfflineAndDownload(tr)}
                onAddToQueue={handleAddToQueue}
                onToggleFavorite={toggleFavoriteTrack}
                onOpenArtist={openArtistView}
                onOpenAlbum={(tr) =>
                  openAlbumView({
                    id: `album-from-${tr.id}`,
                    title: tr.album || tr.title,
                    artist: tr.artist,
                    artworkUrl: resolveTrackArtwork(tr),
                    year: tr.year || 2024,
                    releaseType: 'Album',
                    qualityTier: deriveTrackQualityTier(tr).tier,
                  })
                }
                onOpenTrack={openTrackView}
              />
            )}

            {/* ----------------------------------------------------------------
                DRILL-DOWN 3: CUSTOM PLAYLIST DETAIL VIEW
               ---------------------------------------------------------------- */}
            {drillView.kind === 'playlist' &&
              (() => {
                const pl = customPlaylists.find((p) => p.id === drillView.playlistId);
                if (!pl) return null;
                return (
                  <div className="os-fps-layer music-glass-row-enter space-y-6 max-w-5xl mx-auto">
                    <section
                      className="rounded-3xl p-6 sm:p-8 border border-white/10 text-white"
                      style={{
                        background: `linear-gradient(135deg, ${accentHex}55 0%, #111827 100%)`,
                      }}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                        <div className="space-y-2">
                          <span className="text-[11px] font-bold uppercase tracking-wider text-white/70">
                            {isJa ? 'カスタムプレイリスト' : 'Custom Playlist'}
                          </span>
                          <h2 className="text-3xl font-black tracking-tight">{pl.name}</h2>
                          <div className="text-xs text-white/75 font-mono tabular-nums">
                            {pl.tracks.length} {isJa ? '曲' : 'songs'} ·{' '}
                            {pl.tracks.length > 0 ? formatTotalMinutes(pl.tracks, isJa) : '0 min'}
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => playListFromStart(pl.tracks, false)}
                            disabled={pl.tracks.length === 0}
                            style={{ backgroundColor: accentHex, color: accentFgHex }}
                            className="music-alive-btn inline-flex items-center gap-2 px-5 py-2.5 rounded-full text-xs font-extrabold shadow-lg disabled:opacity-40 cursor-pointer"
                          >
                            <Icon name="Play" size={14} fluent={false} />
                            <span>{isJa ? '再生' : 'Play'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => playListFromStart(pl.tracks, true)}
                            disabled={pl.tracks.length === 0}
                            className="music-alive-btn inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-white/15 hover:bg-white/25 text-xs font-bold text-white disabled:opacity-40 cursor-pointer"
                          >
                            <Icon name="Shuffle" size={14} fluent={false} />
                            <span>{isJa ? 'シャッフル' : 'Shuffle'}</span>
                          </button>
                        </div>
                      </div>
                    </section>

                    {pl.tracks.length === 0 ? (
                      <div className="rounded-2xl border border-dashed border-white/15 p-10 text-center text-sm opacity-60">
                        {isJa
                          ? 'まだ曲が追加されていません。検索やBrowseの楽曲メニュー（…）から追加できます。'
                          : 'No songs in this playlist yet. Use the menu on any song to add it.'}
                      </div>
                    ) : (
                      <div className="space-y-1">
                        {pl.tracks.map((tr, i) =>
                          renderTrackRow(tr, i, pl.tracks, {
                            showIndex: true,
                            onRemoveFromList: () => {
                              setCustomPlaylists((prev) =>
                                prev.map((p) =>
                                  p.id === pl.id
                                    ? { ...p, tracks: p.tracks.filter((_, idx) => idx !== i) }
                                    : p
                                )
                              );
                            },
                          })
                        )}
                      </div>
                    )}
                  </div>
                );
              })()}

            {/* ----------------------------------------------------------------
                PAGE 1: BROWSE (Initial Page — Zero Autoplay, Clean Picks)
               ---------------------------------------------------------------- */}
            {drillView.kind === 'none' && activePage === 'browse' && (
              <div className="space-y-6 max-w-6xl mx-auto">
                {/* 2-Tab Home Navigation (ホーム / 話題・新着 — Editorial Recommendations Removed) */}
                <MusicHomeSubTabs
                  activeSubTab={homeSubTab}
                  onSelectSubTab={(tab) => navigateTo({ page: 'browse', homeSubTab: tab, drillView: { kind: 'none' } })}
                  isDark={isDark}
                  isJa={isJa}
                />

                {homeSubTab === 'home' ? (
                  <MusicHomeMixedFeed
                    items={blendedMixItems}
                    isLoading={isLoadingBlendedMix}
                    isDark={isDark}
                    isJa={isJa}
                    accentHex={accentHex}
                    currentTrackId={activeDisplayTrack?.id}
                    isPlaying={audioState.isPlaying}
                    favoriteTrackIds={favoriteTrackIdSet}
                    onPlayTrack={playTrackDirect}
                    onStartInfiniteRadio={() => {
                      const tracks = blendedMixItems.map((it) => it.track);
                      if (tracks.length > 0) {
                        playListFromStart(tracks, true);
                        showToast(
                          isJa
                            ? '無限ラジオを開始しました（ミックスをシャッフル再生）'
                            : 'Started Infinite Radio mix'
                        );
                      }
                    }}
                    onRefreshMix={() => setMixRefreshNonce((n) => n + 1)}
                    onToggleFavorite={toggleFavoriteTrack}
                    onAddToQueue={handleAddToQueue}
                  />
                ) : (
                  <MusicTrendingCategoriesView
                    categories={MUSIC_DISCOVERY_CATEGORIES}
                    categoryCache={categoryCache}
                    featuredAlbums={featuredNewAlbums}
                    favoriteAlbumIds={favoriteAlbumIdSet}
                    isDark={isDark}
                    isJa={isJa}
                    accentHex={accentHex}
                    onOpenCategory={openCategoryView}
                    onOpenAlbum={openAlbumView}
                    onToggleFavoriteAlbum={toggleFavoriteAlbum}
                  />
                )}
              </div>
            )}

            {/* ----------------------------------------------------------------
                PAGE 2: SEARCH (Hierarchical: Artists -> Albums -> Songs)
               ---------------------------------------------------------------- */}
            {drillView.kind === 'none' && activePage === 'search' && (
              <div className="space-y-8 max-w-6xl mx-auto">
                {!searchQuery.trim() ? (
                  <div className="py-12 space-y-6 text-center">
                    <div className="w-14 h-14 mx-auto rounded-2xl bg-white/[0.06] border border-white/10 flex items-center justify-center">
                      <Icon name="Search" size={26} fluent={false} className="opacity-65" />
                    </div>
                    <div className="space-y-1">
                      <h2 className="text-xl font-extrabold tracking-tight">
                        {isJa ? 'アーティスト・アルバム・楽曲を検索' : 'Search Artists, Albums & Songs'}
                      </h2>
                      <p className="text-xs opacity-60">
                        {isJa
                          ? 'カバー・リミックス・ライブ音源を自動除外し、公式原曲を高音質で検索します'
                          : 'Automatically filters covers & remixes to surface verified official originals'}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center justify-center gap-2 max-w-lg mx-auto">
                      {['YOASOBI', '米津玄師', 'Ado', '藤井 風', 'Vaundy', 'Daft Punk', 'Billie Eilish'].map(
                        (chip) => (
                          <button
                            key={chip}
                            type="button"
                            onClick={() => setSearchQuery(chip)}
                            className={`px-3.5 py-1.5 rounded-xl border text-xs font-semibold transition cursor-pointer ${subtleCard}`}
                          >
                            {chip}
                          </button>
                        )
                      )}
                    </div>
                  </div>
                ) : isSearching ? (
                  <div className="flex items-center justify-center gap-3 py-20 opacity-70">
                    <Icon name="Loader2" size={20} fluent={false} className="animate-spin" />
                    <span className="text-sm font-semibold">
                      {isJa ? `「${searchQuery}」を検索中...` : `Searching "${searchQuery}"...`}
                    </span>
                  </div>
                ) : (
                  <>
                    {/* Explicit Backend Search Error Banner (never silent 0 results) */}
                    {searchResults.searchError && (
                      <div
                        className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-[11px] ${
                          searchResults.searchSource === 'failed'
                            ? 'border-rose-400/35 bg-rose-500/15 text-rose-100'
                            : 'border-amber-400/35 bg-amber-500/15 text-amber-100'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0 flex-1">
                          <Icon name="AlertTriangle" size={14} fluent={false} className="shrink-0" />
                          <span className="leading-snug whitespace-normal break-words">
                            {searchResults.searchError}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setSearchRetryNonce((n) => n + 1)}
                          className="px-2.5 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-[10px] font-bold text-white transition cursor-pointer shrink-0 whitespace-nowrap"
                        >
                          {isJa ? '再検索' : 'Retry'}
                        </button>
                      </div>
                    )}

                    {/* Search Reranking Status & Quick Toggle */}
                    <div
                      className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-[11px] ${
                        isDark
                          ? 'border-white/10 bg-white/[0.03] text-white/80'
                          : 'border-slate-200 bg-slate-50 text-slate-700'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        <Icon name="Sparkles" size={13} fluent={false} className="shrink-0 text-cyan-400" />
                        <span className="leading-snug whitespace-normal break-words">
                          {musicSettings.tasteRerankEnabled
                            ? tasteProfile.totalSignals > 0
                              ? isJa
                                ? '嗜好スコアで関連度同点圏を最適化中（関連度優先・公式照合維持）'
                                : 'Taste tie-break reranking active (relevance first, strict official filter kept)'
                              : isJa
                              ? '嗜好順の最適化はONです（再生履歴が貯まると反映されます）'
                              : 'Taste reranking ON (adapts as you listen)'
                            : isJa
                            ? '標準の検索順で表示中（嗜好の並び替えはOFF）'
                            : 'Showing default search order (taste reranking OFF)'}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const next = saveMusicSettings({
                            tasteRerankEnabled: !musicSettings.tasteRerankEnabled,
                          });
                          setMusicSettings(next);
                        }}
                        style={
                          musicSettings.tasteRerankEnabled
                            ? { backgroundColor: accentHex, color: accentFgHex }
                            : undefined
                        }
                        className={`music-alive-btn px-2.5 py-1 rounded-lg text-[10px] font-bold cursor-pointer shrink-0 ${
                          musicSettings.tasteRerankEnabled
                            ? ''
                            : isDark
                            ? 'bg-white/10 text-white/75 hover:bg-white/15'
                            : 'bg-slate-200 text-slate-700 hover:bg-slate-300'
                        }`}
                      >
                        {isJa
                          ? `嗜好順: ${musicSettings.tasteRerankEnabled ? 'ON' : 'OFF'}`
                          : `Taste Rank: ${musicSettings.tasteRerankEnabled ? 'ON' : 'OFF'}`}
                      </button>
                    </div>

                    {/* 1. Top Row: Artists (Horizontal Circular Cards) */}
                    {displayedSearchResults.artists.length > 0 && (
                      <section className="space-y-3">
                        <h3 className="text-base font-extrabold tracking-tight">
                          {isJa ? 'アーティスト' : 'Artists'}
                        </h3>
                        <div className="flex gap-4 overflow-x-auto pb-2">
                          {displayedSearchResults.artists.map((artist) => {
                            const isFav = favoriteArtistKeySet.has(artist.name.toLowerCase());
                            return (
                              <button
                                key={artist.id}
                                type="button"
                                onClick={() => openArtistView(artist.name)}
                                className="w-32 shrink-0 flex flex-col items-center gap-2 p-2.5 rounded-2xl hover:bg-white/[0.06] transition group cursor-pointer relative"
                              >
                                <div className="w-24 h-24 rounded-full overflow-hidden bg-white/10 ring-1 ring-white/15 group-hover:scale-105 transition flex items-center justify-center relative">
                                  {artist.artworkUrl ? (
                                    <img
                                      src={artist.artworkUrl}
                                      alt={artist.name}
                                      className="w-full h-full object-cover"
                                    />
                                  ) : (
                                    <Icon name="User" size={32} fluent={false} className="opacity-55" />
                                  )}
                                  {isFav && (
                                    <span className="absolute bottom-1 right-1 w-5 h-5 rounded-full bg-rose-500 text-white flex items-center justify-center shadow">
                                      <Icon name="Heart" size={10} fluent={false} />
                                    </span>
                                  )}
                                </div>
                                <div className="text-xs font-bold truncate max-w-full">
                                  {artist.name}
                                </div>
                                <div className="text-[10px] opacity-55">
                                  {isJa ? 'アーティスト' : 'Artist'}
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </section>
                    )}

                    {/* 2. Middle Row: Albums / Singles & EPs (Square Carousel) */}
                    {displayedSearchResults.albums.length > 0 && (
                      <section className="space-y-3">
                        <h3 className="text-base font-extrabold tracking-tight">
                          {isJa ? 'アルバム・シングル & EP' : 'Albums, Singles & EPs'}
                        </h3>
                        <div className="flex gap-4 overflow-x-auto pb-2">
                          {displayedSearchResults.albums.map((al) => (
                            <button
                              key={al.id}
                              type="button"
                              onClick={() => openAlbumView(al)}
                              className={`w-44 shrink-0 rounded-2xl border p-3 text-left transition cursor-pointer group ${subtleCard}`}
                            >
                              <div className="w-full aspect-square rounded-xl overflow-hidden bg-white/10 mb-2.5">
                                {al.artworkUrl ? (
                                  <img
                                    src={al.artworkUrl}
                                    alt={al.title}
                                    className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                                  />
                                ) : (
                                  <div className="w-full h-full flex items-center justify-center">
                                    <Icon name="Disc" size={36} fluent={false} className="opacity-45" />
                                  </div>
                                )}
                              </div>
                              <div className="text-xs font-bold truncate">{al.title}</div>
                              <div className="text-[11px] opacity-60 truncate mt-0.5">{al.artist}</div>
                              <div className="flex items-center justify-between gap-1 mt-1.5">
                                <span className="text-[10px] opacity-55 font-mono tabular-nums">
                                  {al.releaseType} · {al.year}
                                </span>
                                <QualityBadgeChip tier={al.qualityTier} compact />
                              </div>
                            </button>
                          ))}
                        </div>
                      </section>
                    )}

                    {/* 3. Bottom Section: Songs (Vertical List) */}
                    <section className="space-y-2.5">
                      <h3 className="text-base font-extrabold tracking-tight">
                        {isJa ? '楽曲' : 'Songs'}
                      </h3>
                      {displayedSearchResults.tracks.length === 0 ? (
                        <div className="rounded-2xl border border-dashed border-white/15 p-10 text-center text-sm opacity-60">
                          {isJa ? '該当する公式楽曲が見つかりませんでした' : 'No matching official songs found'}
                        </div>
                      ) : (
                        <div className="space-y-1">
                          {displayedSearchResults.tracks.map((tr, i) =>
                            renderTrackRow(tr, i, displayedSearchResults.tracks)
                          )}
                        </div>
                      )}
                    </section>
                  </>
                )}
              </div>
            )}

            {/* ----------------------------------------------------------------
                PAGE 3: LIBRARY (6 Underline Tabs matching Screenshot 3 + Filter)
               ---------------------------------------------------------------- */}
            {drillView.kind === 'none' && activePage === 'library' && (
              <MusicLibraryView
                activeTab={libraryTab}
                onSelectTab={(tab) =>
                  navigateTo({ page: 'library', libraryTab: tab, drillView: { kind: 'none' } })
                }
                isDark={isDark}
                isJa={isJa}
                accentHex={accentHex}
                currentTrackId={activeDisplayTrack?.id}
                isPlaying={audioState.isPlaying}
                favoriteTracks={favoriteTracks}
                favoriteAlbums={favoriteAlbums}
                favoriteArtists={favoriteArtists}
                customPlaylists={customPlaylists}
                localAudioFiles={localAudioFiles}
                downloadedEntries={downloadedEntries}
                onPlayTrack={playTrackDirect}
                onPlayListFromStart={playListFromStart}
                onOpenAlbum={openAlbumView}
                onToggleFavoriteAlbum={toggleFavoriteAlbum}
                onOpenArtist={openArtistView}
                onToggleFavoriteArtist={toggleFavoriteArtist}
                onOpenPlaylist={(playlistId) =>
                  navigateTo({ page: 'library', drillView: { kind: 'playlist', playlistId } })
                }
                onCreatePlaylist={() => setNewPlaylistModalOpen(true)}
                onRenamePlaylist={(playlistId, nextName) =>
                  setCustomPlaylists((prev) =>
                    prev.map((p) => (p.id === playlistId ? { ...p, name: nextName } : p))
                  )
                }
                onDeletePlaylist={(playlistId) =>
                  setCustomPlaylists((prev) => prev.filter((p) => p.id !== playlistId))
                }
                onImportLocalFiles={handleImportLocalAudioFiles}
                onPlayLocalFile={handlePlayLocalAudioFile}
                onDeleteLocalFile={handleDeleteLocalAudioFile}
                onRemoveDownloaded={(trackId) =>
                  setDownloadedEntries((prev) => prev.filter((d) => d.track.id !== trackId))
                }
                renderTrackRow={renderTrackRow}
              />
            )}

            {/* ----------------------------------------------------------------
                PAGE 3.5: RECENTLY PLAYED (日付グループ + 検索・日時フィルタ + 選択式消去)
               ---------------------------------------------------------------- */}
            {drillView.kind === 'none' && activePage === 'recent' && (
              <MusicRecentHistoryView
                entries={playHistory}
                isDark={isDark}
                isJa={isJa}
                accentHex={accentHex}
                currentTrackId={activeDisplayTrack?.id}
                isPlaying={audioState.isPlaying}
                favoriteTrackIds={favoriteTrackIdSet}
                onPlayTrack={playTrackDirect}
                onPlayAll={playListFromStart}
                onToggleFavorite={toggleFavoriteTrack}
                onAddToQueue={handleAddToQueue}
                onExploreHome={() => navigateTo({ page: 'browse', drillView: { kind: 'none' } })}
                onClearHistory={handleClearHistorySelective}
              />
            )}

            {/* ----------------------------------------------------------------
                PAGE 3.6: MONTHLY TOP (月間TOP — Local Play Count Ranking)
               ---------------------------------------------------------------- */}
            {drillView.kind === 'none' && activePage === 'monthly-top' && (
              <div className="space-y-6 max-w-5xl mx-auto">
                <div className="flex flex-wrap items-end justify-between gap-4">
                  <div>
                    <p className="text-xs opacity-55 font-mono tabular-nums">
                      {currentMonthLabel} · {isJa ? 'ローカル集計' : 'Local Ranking'}
                    </p>
                    <h2 className="text-2xl font-black tracking-tight mt-0.5">
                      {isJa ? '月間TOP' : 'Monthly Top'}
                    </h2>
                    <p className="text-xs opacity-60 mt-1">
                      {isJa
                        ? 'この端末で今月よく再生した楽曲ランキング（外部送信なし）'
                        : 'Your most played tracks this month on this device (private & local)'}
                    </p>
                  </div>
                  {monthlyTopEntries.length > 0 && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          playListFromStart(
                            monthlyTopEntries.map((e) => e.track),
                            false
                          )
                        }
                        style={{ backgroundColor: accentHex, color: accentFgHex }}
                        className="music-alive-btn inline-flex items-center gap-2 px-4 py-2 rounded-full text-xs font-bold cursor-pointer hover:brightness-110"
                      >
                        <Icon name="Play" size={13} fluent={false} />
                        <span>{isJa ? 'すべて再生' : 'Play All'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          playListFromStart(
                            monthlyTopEntries.map((e) => e.track),
                            true
                          )
                        }
                        className={`inline-flex items-center gap-2 px-4 py-2 rounded-full text-xs font-bold cursor-pointer transition ${
                          isDark
                            ? 'bg-white/10 hover:bg-white/18 text-white'
                            : 'bg-slate-900/8 hover:bg-slate-900/14 text-slate-900'
                        }`}
                      >
                        <Icon name="Shuffle" size={13} fluent={false} />
                        <span>{isJa ? 'シャッフル' : 'Shuffle'}</span>
                      </button>
                    </div>
                  )}
                </div>

                {monthlyTopEntries.length === 0 ? (
                  <div
                    className={`rounded-2xl border border-dashed p-12 text-center space-y-3 ${
                      isDark ? 'border-white/15 text-white/65' : 'border-slate-300 text-slate-600'
                    }`}
                  >
                    <p className="text-sm font-medium">
                      {isJa
                        ? '今月の再生データがまだありません。楽曲を再生すると自動で集計されます。'
                        : 'No monthly plays recorded yet. Play tracks to build your Monthly Top.'}
                    </p>
                    <button
                      type="button"
                      onClick={() => navigateTo({ page: 'browse', drillView: { kind: 'none' } })}
                      style={{ backgroundColor: accentHex, color: accentFgHex }}
                      className="music-alive-btn px-4 py-2 rounded-full text-xs font-bold cursor-pointer"
                    >
                      {isJa ? 'ホームで曲を探す' : 'Explore Home'}
                    </button>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {monthlyTopEntries.map((entry, idx) => {
                      const rank = idx + 1;
                      const listTracks = monthlyTopEntries.map((e) => e.track);
                      const isActive = activeDisplayTrack?.id === entry.track.id;
                      const isFav = favoriteTrackIdSet.has(entry.track.id);
                      return (
                        <div
                          key={entry.track.id}
                          onClick={() => playTrackDirect(entry.track, listTracks)}
                          onContextMenu={(e) => {
                            e.preventDefault();
                            setContextMenu({ track: entry.track, x: e.clientX, y: e.clientY });
                          }}
                          className={`group flex items-center gap-3 px-3 py-2 rounded-xl transition cursor-pointer ${
                            isActive
                              ? isDark
                                ? 'bg-white/12 ring-1 ring-white/15'
                                : 'bg-slate-900/8 ring-1 ring-slate-900/12'
                              : isDark
                              ? 'hover:bg-white/[0.06]'
                              : 'hover:bg-slate-900/[0.05]'
                          }`}
                        >
                          <span
                            className={`w-7 text-center text-xs font-mono font-bold tabular-nums shrink-0 ${
                              rank <= 3 ? '' : 'opacity-45'
                            }`}
                            style={rank <= 3 ? { color: accentHex } : undefined}
                          >
                            {String(rank).padStart(2, '0')}
                          </span>
                          {entry.track.artworkUrl ? (
                            <img
                              src={entry.track.artworkUrl}
                              alt={entry.track.title}
                              referrerPolicy="no-referrer"
                              className="w-10 h-10 rounded-lg object-cover shrink-0 bg-white/10"
                            />
                          ) : (
                            <div className="w-10 h-10 rounded-lg bg-white/10 flex items-center justify-center shrink-0">
                              <Icon name="Music" size={16} fluent={false} className="opacity-60" />
                            </div>
                          )}
                          <div className="flex-1 min-w-0">
                            <div className="text-xs sm:text-sm font-semibold truncate">
                              {entry.track.title}
                            </div>
                            <div className="text-[11px] opacity-60 truncate">
                              {entry.track.artist}
                            </div>
                          </div>
                          <span className="text-[11px] font-mono tabular-nums opacity-60 shrink-0 px-2">
                            {isJa ? `${entry.count} 回` : `${entry.count} plays`}
                          </span>
                          <span className="text-[11px] font-mono tabular-nums opacity-45 shrink-0 w-10 text-right hidden sm:inline">
                            {formatDuration(entry.track.duration)}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleFavoriteTrack(entry.track);
                            }}
                            title={
                              isFav
                                ? isJa
                                  ? 'お気に入り解除'
                                  : 'Remove favorite'
                                : isJa
                                ? 'お気に入り登録'
                                : 'Add favorite'
                            }
                            aria-label={isFav ? 'Remove favorite' : 'Add favorite'}
                            className={`w-8 h-8 rounded-lg flex items-center justify-center transition cursor-pointer shrink-0 ${
                              isFav
                                ? 'text-rose-500'
                                : 'opacity-45 hover:opacity-100 hover:bg-white/10'
                            }`}
                          >
                            <Icon name="Heart" size={14} fluent={false} />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* ----------------------------------------------------------------
                PAGE 4: IMPORT / EXPORT (JSON Library Backup + .LRC Lyrics)
               ---------------------------------------------------------------- */}
            {drillView.kind === 'none' && activePage === 'import-export' && (
              <div className="space-y-6 max-w-4xl mx-auto">
                <div>
                  <h2 className="text-2xl font-black tracking-tight">Import / Export</h2>
                  <p className="text-xs opacity-60 mt-1">
                    {isJa
                      ? 'お気に入り・プレイリスト・再生履歴・設定のJSONバックアップと、.lrc 同期歌詞ファイルの入出力に対応しています'
                      : 'Back up or restore your library, playlists, history, and settings as JSON, or import/export .lrc synced lyrics'}
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  {/* JSON Library Card */}
                  <div className={`rounded-2xl border p-5 space-y-4 ${subtleCard}`}>
                    <div className="flex items-center gap-3">
                      <div
                        className="w-10 h-10 rounded-xl flex items-center justify-center"
                        style={{ backgroundColor: accentHex, color: accentFgHex }}
                      >
                        <Icon name="Download" size={18} fluent={false} />
                      </div>
                      <div>
                        <h3 className="text-sm font-bold">
                          {isJa ? 'ライブラリ JSON バックアップ' : 'Library JSON Backup'}
                        </h3>
                        <p className="text-[11px] opacity-60 font-mono tabular-nums">
                          {favoriteTracks.length} songs · {favoriteArtists.length} artists ·{' '}
                          {customPlaylists.length} playlists
                        </p>
                      </div>
                    </div>

                    <div className="space-y-2.5">
                      <button
                        type="button"
                        onClick={handleExportLibraryJson}
                        style={{ backgroundColor: accentHex, color: accentFgHex }}
                        className="music-alive-btn w-full py-2.5 px-4 rounded-xl text-xs font-bold flex items-center justify-center gap-2 hover:brightness-110 cursor-pointer"
                      >
                        <Icon name="Download" size={14} fluent={false} />
                        <span>{isJa ? 'JSON ファイルをエクスポート' : 'Export Library JSON'}</span>
                      </button>

                      <div className="grid grid-cols-2 gap-2">
                        <label className="py-2.5 px-3 rounded-xl border border-white/15 bg-white/[0.06] hover:bg-white/12 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition">
                          <Icon name="Upload" size={14} fluent={false} />
                          <span>{isJa ? '結合インポート' : 'Merge JSON'}</span>
                          <input
                            type="file"
                            accept=".json,application/json"
                            className="hidden"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (file) handleImportLibraryJson(file, 'merge');
                              e.target.value = '';
                            }}
                          />
                        </label>
                        <label className="py-2.5 px-3 rounded-xl border border-white/15 bg-white/[0.06] hover:bg-white/12 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition">
                          <Icon name="RefreshCw" size={14} fluent={false} />
                          <span>{isJa ? '上書き復元' : 'Replace JSON'}</span>
                          <input
                            type="file"
                            accept=".json,application/json"
                            className="hidden"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (file) handleImportLibraryJson(file, 'replace');
                              e.target.value = '';
                            }}
                          />
                        </label>
                      </div>
                    </div>
                  </div>

                  {/* .LRC Lyrics Import / Export Card */}
                  <div className={`rounded-2xl border p-5 space-y-4 ${subtleCard}`}>
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-sky-500/20 text-sky-300 border border-sky-400/30 flex items-center justify-center">
                        <Icon name="Mic2" size={18} fluent={false} />
                      </div>
                      <div>
                        <h3 className="text-sm font-bold">
                          {isJa ? '同期歌詞 (.lrc) インポート / 書き出し' : 'Synced Lyrics (.lrc)'}
                        </h3>
                        <p className="text-[11px] opacity-60 truncate max-w-[240px]">
                          {activeDisplayTrack
                            ? `${activeDisplayTrack.title} (${activeLyrics.length} lines)`
                            : isJa
                            ? '再生中の楽曲に適用できます'
                            : 'Select a song to attach or export .lrc'}
                        </p>
                      </div>
                    </div>

                    <div className="space-y-2.5">
                      <button
                        type="button"
                        onClick={handleExportCurrentLrc}
                        disabled={!activeDisplayTrack || activeLyrics.length === 0}
                        className="w-full py-2.5 px-4 rounded-xl border border-white/15 bg-white/[0.08] hover:bg-white/15 disabled:opacity-40 text-xs font-bold flex items-center justify-center gap-2 transition cursor-pointer"
                      >
                        <Icon name="Download" size={14} fluent={false} />
                        <span>{isJa ? '再生中楽曲の .lrc を書き出し' : 'Export Active Track .lrc'}</span>
                      </button>

                      <label className="w-full py-2.5 px-4 rounded-xl border border-white/15 bg-white/[0.06] hover:bg-white/12 text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition">
                        <Icon name="Upload" size={14} fluent={false} />
                        <span>{isJa ? '.lrc ファイルをインポート' : 'Import .lrc Lyrics File'}</span>
                        <input
                          type="file"
                          accept=".lrc,.txt,text/plain"
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) handleImportLrcFile(file);
                            e.target.value = '';
                          }}
                        />
                      </label>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* ----------------------------------------------------------------
                PAGE 5: FULL-PAGE 6-TAB SETTINGS (外観/インターフェース/オーディオ/Scrobble/ダウンロード/システム)
               ---------------------------------------------------------------- */}
            {drillView.kind === 'none' && activePage === 'settings' && (
              <MusicSettingsPage
                isDark={isDark}
                isJa={isJa}
                liteMode={liteMode || musicPrefs.disableBlur}
                themePalette={activeMusicTheme}
                prefs={musicPrefs}
                onUpdatePrefs={handleUpdateMusicPrefs}
                musicSettings={musicSettings}
                onUpdateMusicSettings={(patch) => {
                  const next = saveMusicSettings(patch);
                  setMusicSettings(next);
                }}
                onReplaceMusicSettings={(next) => {
                  const saved = saveMusicSettings(next);
                  setMusicSettings(saved);
                }}
                lyricsEngineSettings={lyricsEngineSettings}
                onUpdateLyricsEngineSettings={updateLyricsEngineSettings}
                onChangeSyncEngineMode={handleChangeSyncEngineMode}
                currentTrackGenre={activeDisplayTrack?.genre}
                userName={user?.name || 'Glassium User'}
                userEmail={user?.email}
                isCloudSignedIn={shellSyncStatus !== 'signed-out'}
                tasteProfile={tasteProfile}
                onResetTasteProfile={handleResetTasteProfile}
                onExportLibraryJson={handleExportLibraryJson}
                onImportLibraryJson={handleImportLibraryJson}
                onExportSettingsJson={handleExportSettingsJson}
                onImportSettingsJson={handleImportSettingsJson}
                onClearCache={handleClearMusicCache}
                onResetLocalData={handleResetAllLocalData}
                onOpenLocalMediaTab={() =>
                  navigateTo({ page: 'library', libraryTab: 'local', drillView: { kind: 'none' } })
                }
                onOpenAbout={() => setAboutModalOpen(true)}
                onStatusToast={showToast}
              />
            )}
                </motion.div>
              </AnimatePresence>
            </div>
          </div>

          {/* Apple Music-Style Unified Queue & History Slide Drawer */}
          <QueueHistoryDrawer
            isOpen={queueDrawerOpen}
            onClose={() => setQueueDrawerOpen(false)}
            isJa={isJa}
            accentHex={accentHex}
            currentTrack={activeDisplayTrack}
            priorityQueue={priorityQueue}
            upNextQueue={upNextQueue}
            history={playHistoryTracks}
            onPlayTrack={(tr) => playTrackDirect(tr)}
            onRemovePriority={(idx) => setPriorityQueue((q) => q.filter((_, i) => i !== idx))}
            onRemoveUpNext={(idx) => setUpNextQueue((q) => q.filter((_, i) => i !== idx))}
            onMovePriority={(from, to) => setPriorityQueue((q) => reorderList(q, from, to))}
            onMoveUpNext={(from, to) => setUpNextQueue((q) => reorderList(q, from, to))}
            onClearQueue={() => {
              setPriorityQueue([]);
              setUpNextQueue([]);
            }}
            onClearHistory={() => handleClearHistorySelective('history-only')}
          />
        </main>

        {/* Right-Side Docked Monochrome Realtime Lyrics Panel */}
        <MusicLyricsSidePanel
          isOpen={lyricsSidePanelOpen}
          onClose={() => setLyricsSidePanelOpen(false)}
          onExpandFullscreen={() => {
            setLyricsSidePanelOpen(false);
            setLyricsOpen(true);
          }}
          track={activeDisplayTrack}
          lyrics={activeLyrics}
          isLoadingLyrics={isLoadingLyrics}
          isPlaying={barPlaying}
          currentTime={barCurrentTime}
          duration={barDuration}
          isDark={isDark}
          isJa={isJa}
          isRemoteMode={isRemoteMode}
          onSeek={handleSeek}
          onRefetchLyrics={handleRefetchLyrics}
          onSaveTapSyncedLyrics={handleSaveTapSyncedLyrics}
          lyricsEngineSettings={lyricsEngineSettings}
          onChangeSyncEngineMode={handleChangeSyncEngineMode}
          lyricsSourceMeta={activeLyricsMeta}
          resolvedIsrc={resolvedTrackIsrc}
          isSwitchingSource={isSwitchingLyricsSource}
          onCycleSwitchSource={() => void handleSwitchLyricsSource()}
          onSelectLyricsProvider={(prov) => void handleSwitchLyricsSource(prov)}
          lyricsRefetchNonce={lyricsRefetchNonce}
        />
      </div>

      {/* ====================================================================
          ULTRA-CLEAN MINIMAL BOTTOM PLAYER BAR
          Hidden until a track is selected (currentTrack === null on startup)
         ==================================================================== */}
      {activeDisplayTrack && (
        <div
          className={`relative z-30 shrink-0 border-t ${
            isDark
              ? 'border-white/[0.1] bg-[#0b0f19]/92 text-white'
              : 'border-slate-200 bg-white/95 text-slate-900'
          } backdrop-blur-2xl`}
        >
          {/* Remote Controller Mode Strip */}
          {connectSnapshot.remoteTargetDevice && (
            <div
              className="px-4 py-1 text-[11px] font-bold flex items-center justify-between"
              style={{ backgroundColor: accentHex, color: accentFgHex }}
            >
              <div className="flex items-center gap-2 truncate">
                <Icon name="Radio" size={13} fluent={false} />
                <span className="truncate">
                  {isJa
                    ? `リモート操作中: ${connectSnapshot.remoteTargetDevice.deviceName}`
                    : `Controlling remotely: ${connectSnapshot.remoteTargetDevice.deviceName}`}
                </span>
              </div>
              <button
                type="button"
                onClick={handleReclaimLocal}
                className="px-2 py-0.5 rounded bg-black/25 hover:bg-black/40 text-[10px] font-bold shrink-0 cursor-pointer"
              >
                {isJa ? 'この端末に戻す' : 'Play Here'}
              </button>
            </div>
          )}

          {/* Official Track Not Found / Strict Verification Failure Banner */}
          {audioState.playbackFailure && !isRemoteMode && (
            <div className="px-4 py-2 border-b border-rose-500/25 bg-rose-950/85 text-rose-50 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-start gap-2 min-w-0 flex-1">
                <Icon
                  name="AlertTriangle"
                  size={15}
                  fluent={false}
                  className="text-rose-300 shrink-0 mt-0.5"
                />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-rose-500/35 border border-rose-300/40 text-[10px] font-bold text-rose-50 shrink-0">
                      {audioState.playbackFailure.reasonCode === 'no_verification_metadata'
                        ? isJa
                          ? '検証メタデータ無し'
                          : 'No Verification Metadata'
                        : audioState.playbackFailure.reasonCode === 'duration_mismatch'
                        ? isJa
                          ? '実尺不一致'
                          : 'Duration Mismatch'
                        : audioState.playbackFailure.reasonCode === 'unsupported_hls'
                        ? isJa
                          ? 'HLS非対応'
                          : 'Unsupported HLS'
                        : audioState.playbackFailure.reasonCode === 'no_strict_match' ||
                          audioState.playbackFailure.reasonCode === 'unofficial_blocked'
                        ? isJa
                          ? '厳密一致なし'
                          : 'No Strict Match'
                        : isJa
                        ? '全ソース到達不可'
                        : 'All Sources Unreachable'}
                    </span>
                    <span className="font-semibold text-[11px] sm:text-xs leading-snug text-rose-50">
                      {isJa
                        ? audioState.playbackFailure.messageJa
                        : audioState.playbackFailure.messageEn}
                    </span>
                  </div>
                  {audioState.playbackFailure.attemptedSources.length > 0 && (
                    <div className="text-[10px] text-rose-200/75 truncate mt-0.5">
                      {isJa ? '照合先: ' : 'Checked: '}
                      {audioState.playbackFailure.attemptedSources
                        .map((s) => `${s.source} (${s.detail || s.status})`)
                        .join(' · ')}
                    </div>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => void globalAudio.retryCurrentTrack(true)}
                  className="px-2.5 py-1 rounded-lg bg-rose-500/30 hover:bg-rose-500/45 border border-rose-300/35 text-[11px] font-bold text-white flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer transition"
                >
                  <Icon name="RefreshCw" size={12} fluent={false} />
                  <span>{isJa ? '再試行' : 'Retry'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => togglePopover('settings')}
                  className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 border border-white/15 text-[11px] font-semibold text-white whitespace-nowrap shrink-0 cursor-pointer transition"
                >
                  {isJa ? 'プロキシ設定' : 'Proxy Settings'}
                </button>
                <button
                  type="button"
                  onClick={() => globalAudio.clearPlaybackFailure()}
                  title={isJa ? '閉じる' : 'Dismiss'}
                  className="p-1 rounded-lg text-rose-200/75 hover:text-white hover:bg-white/10 shrink-0 cursor-pointer"
                >
                  <Icon name="X" size={13} fluent={false} />
                </button>
              </div>
            </div>
          )}

          <div className="px-4 py-2.5 flex items-center justify-between gap-4">
            {/* Left: Artwork + Track Info + Favorite + Quality Badge + Always-Visible Active Source */}
            <div className="flex items-center gap-3 min-w-0 w-[33%] max-w-[370px]">
              <button
                type="button"
                onClick={() => {
                  setLyricsSidePanelOpen(false);
                  setLyricsOpen(true);
                }}
                title={isJa ? 'フルスクリーン再生を開く' : 'Open Fullscreen Player'}
                className="w-12 h-12 rounded-xl overflow-hidden bg-white/10 shrink-0 relative group shadow-md cursor-pointer"
              >
                {activeDisplayTrack.artworkUrl ? (
                  <img
                    src={activeDisplayTrack.artworkUrl}
                    alt={activeDisplayTrack.title}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center">
                    <MaterialSymbol name="music_note" size={20} className="opacity-50" />
                  </div>
                )}
                <div className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 transition flex items-center justify-center">
                  <MaterialSymbol name="open_in_full" size={16} className="text-white" />
                </div>
              </button>

              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="text-xs sm:text-sm font-bold truncate">
                    {activeDisplayTrack.title}
                  </span>
                  <button
                    type="button"
                    onClick={() => toggleFavoriteTrack(activeDisplayTrack)}
                    title={isJa ? 'お気に入り切替' : 'Toggle Favorite'}
                    aria-label={isJa ? 'お気に入り切替' : 'Toggle Favorite'}
                    className={`shrink-0 p-0.5 rounded transition cursor-pointer ${
                      favoriteTrackIdSet.has(activeDisplayTrack.id)
                        ? 'text-rose-400'
                        : 'opacity-40 hover:opacity-100'
                    }`}
                  >
                    <MaterialSymbol
                      name="favorite"
                      size={15}
                      filled={favoriteTrackIdSet.has(activeDisplayTrack.id)}
                    />
                  </button>
                </div>

                <div className="flex items-center gap-1.5 min-w-0">
                  <button
                    type="button"
                    onClick={() => openArtistView(activeDisplayTrack.artist)}
                    className="text-[11px] opacity-65 hover:opacity-100 hover:underline truncate cursor-pointer min-w-0"
                  >
                    {activeDisplayTrack.artist}
                  </button>
                  <QualityBadgeChip
                    tier={activeTrackQuality.tier}
                    compact
                    onClick={() => togglePopover('quality')}
                    title={isJa ? 'クリックして音質診断を表示' : 'Click for Audio Quality Diagnostics'}
                  />
                  {audioState.playbackFailure && (
                    <button
                      type="button"
                      onClick={() => togglePopover('source')}
                      title={isJa ? '再生できませんでした — 再試行' : 'Playback failed — retry'}
                      aria-label={isJa ? '再生エラー詳細' : 'Playback error details'}
                      className={`inline-flex items-center gap-1 h-5 px-1.5 rounded-md text-[10px] font-semibold transition cursor-pointer shrink-0 ${
                        isDark
                          ? 'bg-rose-500/18 text-rose-300 hover:bg-rose-500/28'
                          : 'bg-rose-50 text-rose-700 hover:bg-rose-100'
                      }`}
                    >
                      <MaterialSymbol name="warning" size={12} />
                      <span>{isJa ? '再試行' : 'Retry'}</span>
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Center: Material Symbols Transport Controls + Precision Seek Bar */}
            <div className="flex-1 max-w-xl flex flex-col items-center gap-1.5">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setShuffleMode((v) => !v)}
                  title={isJa ? 'シャッフル' : 'Shuffle'}
                  aria-label={isJa ? 'シャッフル' : 'Shuffle'}
                  style={shuffleMode ? { color: accentHex } : undefined}
                  className={`p-1.5 rounded-lg transition cursor-pointer ${
                    shuffleMode ? '' : 'opacity-55 hover:opacity-100'
                  }`}
                >
                  <MaterialSymbol name="shuffle" size={18} />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setPrevSkipSeq((s) => s + 1);
                    handlePrevTrack();
                  }}
                  title={isJa ? '前の曲' : 'Previous'}
                  aria-label={isJa ? '前の曲' : 'Previous'}
                  className="music-transport-press w-9 h-9 rounded-full opacity-85 hover:opacity-100 hover:bg-white/10 flex items-center justify-center cursor-pointer"
                >
                  <RoundedSkipIcon direction="prev" triggerSeq={prevSkipSeq} size={23} />
                </button>

                <button
                  type="button"
                  onClick={handleTogglePlay}
                  title={barPlaying ? (isJa ? '一時停止' : 'Pause') : isJa ? '再生' : 'Play'}
                  aria-label={barPlaying ? (isJa ? '一時停止' : 'Pause') : isJa ? '再生' : 'Play'}
                  style={{ backgroundColor: accentHex, color: accentFgHex }}
                  className="music-alive-btn music-transport-press w-10 h-10 rounded-full flex items-center justify-center shadow-md cursor-pointer"
                >
                  {audioState.isBuffering && !isRemoteMode ? (
                    <MaterialSymbol name="sync" size={19} className="animate-spin" />
                  ) : (
                    <RoundedPlayPauseIcon isPlaying={barPlaying} size={21} />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setNextSkipSeq((s) => s + 1);
                    handleNextTrack();
                  }}
                  title={isJa ? '次の曲' : 'Next'}
                  aria-label={isJa ? '次の曲' : 'Next'}
                  className="music-transport-press w-9 h-9 rounded-full opacity-85 hover:opacity-100 hover:bg-white/10 flex items-center justify-center cursor-pointer"
                >
                  <RoundedSkipIcon direction="next" triggerSeq={nextSkipSeq} size={23} />
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setRepeatMode((m) => (m === 'off' ? 'all' : m === 'all' ? 'one' : 'off'))
                  }
                  title={
                    repeatMode === 'one'
                      ? isJa
                        ? '1曲リピート'
                        : 'Repeat One'
                      : repeatMode === 'all'
                      ? isJa
                        ? '全曲リピート'
                        : 'Repeat All'
                      : isJa
                      ? 'リピートOFF'
                      : 'Repeat Off'
                  }
                  aria-label={isJa ? 'リピート切替' : 'Toggle repeat'}
                  style={repeatMode !== 'off' ? { color: accentHex } : undefined}
                  className={`relative p-1.5 rounded-lg transition cursor-pointer ${
                    repeatMode !== 'off' ? '' : 'opacity-55 hover:opacity-100'
                  }`}
                >
                  <MaterialSymbol name={repeatMode === 'one' ? 'repeat_one' : 'repeat'} size={18} />
                </button>
              </div>

              {/* Elapsed / Interactive Drag Seek Bar / Remaining */}
              <div className="w-full flex items-center gap-2.5">
                <span className="text-[10px] font-mono tabular-nums opacity-60 w-9 text-right shrink-0">
                  {formatElapsed(displayedBarTime)}
                </span>
                <div
                  ref={barSeekRef}
                  role="slider"
                  aria-label={isJa ? '再生位置シークバー' : 'Playback seek bar'}
                  aria-valuemin={0}
                  aria-valuemax={Math.max(0, Math.round(barDuration))}
                  aria-valuenow={Math.round(displayedBarTime)}
                  onPointerDown={(e) => {
                    if (barDuration <= 0) return;
                    const rect = e.currentTarget.getBoundingClientRect();
                    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
                    e.currentTarget.setPointerCapture(e.pointerId);
                    setBarScrubRatio(ratio);
                  }}
                  onPointerMove={(e) => {
                    if (barScrubRatio === null) return;
                    const rect = e.currentTarget.getBoundingClientRect();
                    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
                    setBarScrubRatio(ratio);
                  }}
                  onPointerUp={(e) => {
                    if (barScrubRatio === null) return;
                    const rect = e.currentTarget.getBoundingClientRect();
                    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
                    setBarScrubRatio(null);
                    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                      e.currentTarget.releasePointerCapture(e.pointerId);
                    }
                    handleSeekRatio(ratio);
                  }}
                  onPointerCancel={() => setBarScrubRatio(null)}
                  className="flex-1 py-2 cursor-pointer group touch-none"
                >
                  <div className="relative h-2 rounded-full bg-white/15">
                    <div
                      className="h-full rounded-full transition-[width] duration-75"
                      style={{ width: `${barProgressPct}%`, backgroundColor: accentHex }}
                    />
                    <div
                      className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3.5 h-3.5 rounded-full bg-white shadow-md ring-2 ring-black/20 opacity-85 group-hover:opacity-100 group-hover:scale-110 transition-transform"
                      style={{ left: `${barProgressPct}%` }}
                    />
                  </div>
                </div>
                <span className="text-[10px] font-mono tabular-nums opacity-60 w-10 shrink-0">
                  {barDuration > 0
                    ? `-${formatElapsed(Math.max(0, barDuration - displayedBarTime))}`
                    : '--:--'}
                </span>
              </div>
            </div>

            {/* Right: Minimal Compact Material Symbols Icon Cluster */}
            <div className="flex items-center justify-end gap-1 w-[28%] max-w-[300px]">
              {/* 1. Right-Side Docked Lyrics Panel Toggle */}
              <button
                type="button"
                onClick={() => setLyricsSidePanelOpen((v) => !v)}
                title={isJa ? '歌詞パネルを表示/非表示' : 'Toggle Lyrics Panel'}
                aria-label={isJa ? '歌詞パネルを表示/非表示' : 'Toggle Lyrics Panel'}
                style={lyricsSidePanelOpen ? { color: accentHex } : undefined}
                className="w-8 h-8 rounded-lg hover:bg-white/10 flex items-center justify-center transition cursor-pointer opacity-80 hover:opacity-100"
              >
                <MaterialSymbol name="lyrics" size={19} filled={lyricsSidePanelOpen} />
              </button>

              {/* 2. Unified Queue & History Drawer */}
              <button
                type="button"
                onClick={() => setQueueDrawerOpen((v) => !v)}
                title={isJa ? 'キュー & 履歴' : 'Queue & History'}
                aria-label={isJa ? 'キュー & 履歴' : 'Queue & History'}
                style={queueDrawerOpen ? { color: accentHex } : undefined}
                className="w-8 h-8 rounded-lg hover:bg-white/10 flex items-center justify-center transition cursor-pointer opacity-80 hover:opacity-100"
              >
                <MaterialSymbol name="queue_music" size={19} />
              </button>

              {/* 3. Glassium Connect / Cast */}
              <button
                type="button"
                onClick={() => togglePopover('connect')}
                title="Glassium Connect / Cast"
                aria-label="Glassium Connect / Cast"
                style={
                  popovers.connect || isRemoteMode
                    ? { color: accentHex }
                    : undefined
                }
                className="relative w-8 h-8 rounded-lg hover:bg-white/10 flex items-center justify-center transition cursor-pointer opacity-80 hover:opacity-100"
              >
                <MaterialSymbol name="cast" size={18} />
                {connectSnapshot.devices.length > 1 && (
                  <span
                    className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full"
                    style={{ backgroundColor: accentHex }}
                  />
                )}
              </button>

              {/* 4. 10-Band EQ */}
              <button
                type="button"
                onClick={() => togglePopover('eq')}
                title={isJa ? '10バンド イコライザー' : '10-Band Equalizer'}
                aria-label={isJa ? '10バンド イコライザー' : '10-Band Equalizer'}
                style={popovers.eq ? { color: accentHex } : undefined}
                className="w-8 h-8 rounded-lg hover:bg-white/10 flex items-center justify-center transition cursor-pointer opacity-80 hover:opacity-100"
              >
                <MaterialSymbol name="equalizer" size={19} filled={popovers.eq} />
              </button>

              {/* 4.5. DJ Fade / Auto-Mix */}
              <button
                type="button"
                onClick={() => togglePopover('dj')}
                title={isJa ? 'DJ フェード (フェードイン / フェードアウト)' : 'DJ Fade-In / Fade-Out'}
                aria-label={isJa ? 'DJ フェード設定' : 'DJ Fade Settings'}
                style={popovers.dj || audioState.djFadeConfig.enabled ? { color: accentHex } : undefined}
                className="relative w-8 h-8 rounded-lg hover:bg-white/10 flex items-center justify-center transition cursor-pointer opacity-80 hover:opacity-100"
              >
                <Icon name="AudioLines" size={17} fluent={false} />
                {audioState.djFadeConfig.enabled && (
                  <span
                    className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full"
                    style={{ backgroundColor: accentHex }}
                  />
                )}
              </button>

              {/* 5. Sleep Timer */}
              <button
                type="button"
                onClick={() => togglePopover('sleep')}
                title={isJa ? 'スリープタイマー' : 'Sleep Timer'}
                aria-label={isJa ? 'スリープタイマー' : 'Sleep Timer'}
                style={sleepTimerMode !== 'off' || popovers.sleep ? { color: accentHex } : undefined}
                className="w-8 h-8 rounded-lg hover:bg-white/10 flex items-center justify-center transition cursor-pointer opacity-80 hover:opacity-100"
              >
                <MaterialSymbol name="timer" size={18} />
              </button>

              {/* 6. Volume Mute + Compact Slider */}
              <div className="hidden lg:flex items-center gap-1.5 pl-1">
                <button
                  type="button"
                  onClick={() => globalAudio.setMuted(!audioState.isMuted)}
                  title={audioState.isMuted ? (isJa ? 'ミュート解除' : 'Unmute') : isJa ? 'ミュート' : 'Mute'}
                  aria-label={audioState.isMuted ? 'Unmute' : 'Mute'}
                  className="w-7 h-7 rounded-lg hover:bg-white/10 flex items-center justify-center opacity-75 hover:opacity-100 cursor-pointer"
                >
                  <MaterialSymbol
                    name={
                      audioState.isMuted || audioState.volume === 0
                        ? 'volume_off'
                        : audioState.volume < 0.45
                        ? 'volume_down'
                        : 'volume_up'
                    }
                    size={18}
                  />
                </button>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={audioState.isMuted ? 0 : audioState.volume}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (audioState.isMuted && v > 0) globalAudio.setMuted(false);
                    handleVolumeChange(v);
                  }}
                  aria-label="Volume"
                  className="w-16 accent-white cursor-pointer"
                />
              </div>

              {/* 7. Settings Popover */}
              <button
                type="button"
                onClick={() => togglePopover('settings')}
                title={isJa ? '設定' : 'Settings'}
                aria-label={isJa ? '設定' : 'Settings'}
                style={popovers.settings ? { color: accentHex } : undefined}
                className="w-8 h-8 rounded-lg hover:bg-white/10 flex items-center justify-center transition cursor-pointer opacity-80 hover:opacity-100"
              >
                <MaterialSymbol name="settings" size={18} />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ====================================================================
          ANCHORED POPOVERS (Source Verification / Quality / Connect / EQ / Sleep / Settings)
         ==================================================================== */}
      {sourcePopoverAnim.rendered && (
        <div
          style={{ transformOrigin: 'bottom left' }}
          className={`absolute bottom-20 left-4 z-50 ${
            !liteMode
              ? sourcePopoverAnim.phase === 'enter'
                ? 'music-glass-pop-enter'
                : 'music-glass-pop-exit'
              : ''
          }`}
        >
          <SourceVerificationPopover
            isOpen={sourcePopoverAnim.rendered}
            onClose={closeAllPopovers}
            isJa={isJa}
            accentHex={accentHex}
            streamInfo={audioState.activeStreamInfo}
            playbackFailure={audioState.playbackFailure}
            isBuffering={audioState.isBuffering}
            onRetry={() => {
              closeAllPopovers();
              void globalAudio.retryCurrentTrack(true);
            }}
            onOpenSettings={() => togglePopover('settings')}
          />
        </div>
      )}

      {qualityPopoverAnim.rendered && (
        <div
          style={{ transformOrigin: 'bottom left' }}
          className={`absolute bottom-20 left-4 z-50 ${
            !liteMode
              ? qualityPopoverAnim.phase === 'enter'
                ? 'music-glass-pop-enter'
                : 'music-glass-pop-exit'
              : ''
          }`}
        >
          <AudioQualityDiagnosticsPopover
            isOpen={qualityPopoverAnim.rendered}
            onClose={closeAllPopovers}
            isJa={isJa}
            accentHex={accentHex}
          />
        </div>
      )}

      {connectPopoverAnim.rendered && (
        <div
          style={{ transformOrigin: 'bottom right' }}
          className={`absolute bottom-20 right-4 z-50 ${
            !liteMode
              ? connectPopoverAnim.phase === 'enter'
                ? 'music-glass-pop-enter'
                : 'music-glass-pop-exit'
              : ''
          }`}
        >
          <GlassiumConnectPopover
            isOpen={connectPopoverAnim.rendered}
            onClose={closeAllPopovers}
            snapshot={connectSnapshot}
            isJa={isJa}
            accentHex={accentHex}
            onTransferToDevice={handleTransferToDevice}
            onReclaimLocal={handleReclaimLocal}
            onStatusToast={showToast}
          />
        </div>
      )}

      {eqPopoverAnim.rendered && (
        <div className="absolute inset-x-4 bottom-20 top-14 z-50 flex items-end justify-end pointer-events-none">
          <div
            style={{ transformOrigin: 'bottom right' }}
            className={`pointer-events-auto w-full max-w-3xl max-h-full overflow-y-auto rounded-2xl border border-white/15 bg-zinc-950/94 backdrop-blur-2xl shadow-2xl p-4 ${
              !liteMode
                ? eqPopoverAnim.phase === 'enter'
                  ? 'music-glass-pop-enter'
                  : 'music-glass-pop-exit'
                : ''
            }`}
          >
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2 text-white">
                <Icon name="SlidersHorizontal" size={16} fluent={false} style={{ color: accentHex }} />
                <span className="text-xs font-bold">
                  {isJa ? '10バンド イコライザー & Auto-EQ' : '10-Band Equalizer & Auto-EQ'}
                </span>
              </div>
              <button
                type="button"
                onClick={closeAllPopovers}
                className="p-1 rounded-lg text-white/60 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <Icon name="X" size={15} fluent={false} />
              </button>
            </div>
            <MusicEqualizerPanel
              currentTrackGenre={activeDisplayTrack?.genre || 'J-Pop'}
              onStatusMessage={showToast}
              compactMode
            />
          </div>
        </div>
      )}

      {popovers.dj && (
        <div className="absolute bottom-20 right-4 z-50 w-80 max-w-[92vw] rounded-2xl border border-white/15 bg-zinc-950/94 backdrop-blur-2xl shadow-2xl p-4 space-y-3.5 text-white">
          <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
            <div className="flex items-center gap-2">
              <Icon name="AudioLines" size={16} fluent={false} style={{ color: accentHex }} />
              <span className="text-xs font-bold">
                {isJa ? 'DJ フェード / オートミックス' : 'DJ Fade / Auto-Mix'}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() =>
                  globalAudio.setDjFadeConfig({
                    enabled: !audioState.djFadeConfig.enabled,
                  })
                }
                style={
                  audioState.djFadeConfig.enabled
                    ? { backgroundColor: accentHex, color: accentFgHex }
                    : undefined
                }
                className={`music-alive-btn px-2.5 py-1 rounded-lg text-[10px] font-bold cursor-pointer ${
                  audioState.djFadeConfig.enabled
                    ? 'shadow-sm'
                    : 'bg-white/10 text-white/70'
                }`}
              >
                {audioState.djFadeConfig.enabled ? 'ON' : 'OFF'}
              </button>
              <button
                type="button"
                onClick={closeAllPopovers}
                className="p-1 rounded-lg text-white/60 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <Icon name="X" size={14} fluent={false} />
              </button>
            </div>
          </div>

          {/* Quick DJ Mix Presets */}
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                {
                  id: 'natural',
                  labelJa: 'ナチュラル',
                  labelEn: 'Natural',
                  sub: '1.5s / 3.5s',
                  cfg: { enabled: true, fadeInSec: 1.5, fadeOutSec: 3.5, curve: 'equal-power' as DjFadeCurve, softPause: true },
                },
                {
                  id: 'club',
                  labelJa: 'クラブDJ',
                  labelEn: 'Club DJ',
                  sub: '3.0s / 6.0s',
                  cfg: { enabled: true, fadeInSec: 3.0, fadeOutSec: 6.0, curve: 'equal-power' as DjFadeCurve, softPause: true },
                },
                {
                  id: 'long',
                  labelJa: 'ロング',
                  labelEn: 'Long Mix',
                  sub: '5.0s / 10s',
                  cfg: { enabled: true, fadeInSec: 5.0, fadeOutSec: 10.0, curve: 'smooth' as DjFadeCurve, softPause: true },
                },
              ] as const
            ).map((preset) => {
              const active =
                audioState.djFadeConfig.enabled &&
                Math.abs(audioState.djFadeConfig.fadeInSec - preset.cfg.fadeInSec) < 0.05 &&
                Math.abs(audioState.djFadeConfig.fadeOutSec - preset.cfg.fadeOutSec) < 0.05;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => globalAudio.setDjFadeConfig(preset.cfg)}
                  style={
                    active
                      ? { borderColor: accentHex, backgroundColor: `${accentHex}22` }
                      : undefined
                  }
                  className={`px-2 py-2 rounded-xl border text-center transition cursor-pointer ${
                    active
                      ? 'text-white'
                      : 'border-white/10 bg-white/[0.04] hover:bg-white/[0.09] text-white/80'
                  }`}
                >
                  <div className="text-[11px] font-bold leading-tight">
                    {isJa ? preset.labelJa : preset.labelEn}
                  </div>
                  <div className="text-[9.5px] font-mono opacity-65 mt-0.5">{preset.sub}</div>
                </button>
              );
            })}
          </div>

          {/* Fade-In Duration */}
          <div className={`space-y-1.5 ${audioState.djFadeConfig.enabled ? '' : 'opacity-45'}`}>
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-semibold text-white/80">
                {isJa ? 'フェードイン（曲の開始時）' : 'Fade-In (Track Start)'}
              </span>
              <span className="font-mono tabular-nums font-bold text-white">
                {audioState.djFadeConfig.fadeInSec.toFixed(1)}s
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={8}
              step={0.5}
              value={audioState.djFadeConfig.fadeInSec}
              onChange={(e) =>
                globalAudio.setDjFadeConfig({
                  enabled: true,
                  fadeInSec: Number(e.target.value),
                })
              }
              aria-label={isJa ? 'フェードイン秒数' : 'Fade-in seconds'}
              className="w-full accent-white cursor-pointer"
            />
          </div>

          {/* Fade-Out Duration */}
          <div className={`space-y-1.5 ${audioState.djFadeConfig.enabled ? '' : 'opacity-45'}`}>
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-semibold text-white/80">
                {isJa ? 'フェードアウト（曲の終了前）' : 'Fade-Out (Track Outro)'}
              </span>
              <span className="font-mono tabular-nums font-bold text-white">
                {audioState.djFadeConfig.fadeOutSec.toFixed(1)}s
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={12}
              step={0.5}
              value={audioState.djFadeConfig.fadeOutSec}
              onChange={(e) =>
                globalAudio.setDjFadeConfig({
                  enabled: true,
                  fadeOutSec: Number(e.target.value),
                })
              }
              aria-label={isJa ? 'フェードアウト秒数' : 'Fade-out seconds'}
              className="w-full accent-white cursor-pointer"
            />
          </div>

          {/* Curve + Soft Pause */}
          <div className="space-y-2 pt-1 border-t border-white/10">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-white/75">
                {isJa ? 'カーブ特性' : 'Fade Curve'}
              </span>
              <div className="grid grid-cols-3 gap-1">
                {(
                  [
                    { id: 'equal-power', label: 'EQ-Pow' },
                    { id: 'smooth', label: 'Smooth' },
                    { id: 'linear', label: 'Linear' },
                  ] as const
                ).map((c) => {
                  const active = audioState.djFadeConfig.curve === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => globalAudio.setDjFadeConfig({ curve: c.id })}
                      style={active ? { backgroundColor: accentHex, color: accentFgHex } : undefined}
                      className={`music-alive-btn px-2 py-1 rounded-lg text-[10px] font-bold cursor-pointer ${
                        active ? 'shadow-sm' : 'bg-white/10 text-white/70 hover:bg-white/15'
                      }`}
                    >
                      {c.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-white/75">
                {isJa ? '一時停止・再開も滑らかに' : 'Soft Pause / Resume'}
              </span>
              <button
                type="button"
                onClick={() =>
                  globalAudio.setDjFadeConfig({
                    softPause: !audioState.djFadeConfig.softPause,
                  })
                }
                style={
                  audioState.djFadeConfig.softPause
                    ? { backgroundColor: accentHex, color: accentFgHex }
                    : undefined
                }
                className={`music-alive-btn px-2.5 py-1 rounded-lg text-[10px] font-bold cursor-pointer ${
                  audioState.djFadeConfig.softPause
                    ? 'shadow-sm'
                    : 'bg-white/10 text-white/70'
                }`}
              >
                {audioState.djFadeConfig.softPause ? 'ON' : 'OFF'}
              </button>
            </div>
          </div>

          <p className="text-[10px] leading-relaxed text-white/50">
            {isJa
              ? '曲の開始時に滑らかにフェードインし、終了前に自動でフェードアウトして次の曲へシームレスに繋ぎます。'
              : 'Smoothly fades tracks in on start and out before the end for seamless DJ-style transitions.'}
          </p>
        </div>
      )}

      {popovers.sleep && (
        <div className="absolute bottom-20 right-4 z-50 w-60 rounded-2xl border border-white/15 bg-zinc-950/92 backdrop-blur-2xl shadow-2xl p-3.5 space-y-2 text-white">
          <div className="flex items-center justify-between border-b border-white/10 pb-2">
            <div className="flex items-center gap-2">
              <Icon name="Timer" size={14} fluent={false} style={{ color: accentHex }} />
              <span className="text-xs font-bold">{isJa ? 'スリープタイマー' : 'Sleep Timer'}</span>
            </div>
            {sleepCountdownSec > 0 && (
              <span className="text-[11px] font-mono tabular-nums text-amber-300">
                {formatDuration(sleepCountdownSec)}
              </span>
            )}
          </div>
          {(
            [
              { id: 'off', labelJa: 'オフ', labelEn: 'Off' },
              { id: '15', labelJa: '15分後', labelEn: '15 minutes' },
              { id: '30', labelJa: '30分後', labelEn: '30 minutes' },
              { id: '60', labelJa: '60分後', labelEn: '60 minutes' },
              { id: 'end-of-track', labelJa: 'この曲の終了時', labelEn: 'End of current track' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => handleSelectSleepTimer(opt.id)}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold transition cursor-pointer ${
                sleepTimerMode === opt.id
                  ? 'bg-white/15 text-white'
                  : 'text-white/75 hover:bg-white/[0.08]'
              }`}
            >
              <span>{isJa ? opt.labelJa : opt.labelEn}</span>
              {sleepTimerMode === opt.id && (
                <Icon name="Check" size={13} fluent={false} style={{ color: accentHex }} />
              )}
            </button>
          ))}
        </div>
      )}

      {popovers.settings && (
        <div className="absolute bottom-20 right-4 z-50 w-[370px] max-w-[94vw] max-h-[76vh] overflow-y-auto rounded-2xl border border-white/15 bg-zinc-950/94 backdrop-blur-2xl shadow-2xl p-4 space-y-4 text-white">
          <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
            <div className="flex items-center gap-2">
              <Icon name="Settings" size={15} fluent={false} style={{ color: accentHex }} />
              <span className="text-xs font-bold">{isJa ? 'プレイヤー設定' : 'Player Settings'}</span>
            </div>
            <button
              type="button"
              onClick={closeAllPopovers}
              className="p-1 rounded-lg text-white/60 hover:text-white hover:bg-white/10 cursor-pointer"
            >
              <Icon name="X" size={14} fluent={false} />
            </button>
          </div>

          {/* Auto-Compact Sidebar on Search Toggle */}
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-xs font-semibold">
                {isJa ? '検索時にサイドバーをコンパクト化' : 'Auto-compact sidebar on search'}
              </div>
              <div className="text-[10px] text-white/50">
                {isJa ? '検索フォーカス時に閲覧領域を最大化' : 'Maximize canvas when searching'}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setAutoHideSidebarOnSearch((v) => !v)}
              style={
                autoHideSidebarOnSearch
                  ? { backgroundColor: accentHex, color: accentFgHex }
                  : undefined
              }
              className={`music-alive-btn px-2.5 py-1 rounded-lg text-[10px] font-bold cursor-pointer shrink-0 ${
                autoHideSidebarOnSearch ? 'shadow-sm' : 'bg-white/10 text-white/70'
              }`}
            >
              {autoHideSidebarOnSearch ? 'ON' : 'OFF'}
            </button>
          </div>

          {/* Streaming Quality */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold text-white/70">
              {isJa ? 'ストリーミング音質' : 'Streaming Quality'}
            </div>
            <div className="grid grid-cols-4 gap-1">
              {(['lossless', '320', '192', '128'] as const).map((q) => {
                const active = musicSettings.streamingQuality === q;
                return (
                  <button
                    key={q}
                    type="button"
                    onClick={() => {
                      const next = saveMusicSettings({ streamingQuality: q });
                      setMusicSettings(next);
                    }}
                    style={active ? { backgroundColor: accentHex, color: accentFgHex } : undefined}
                    className={`music-alive-btn py-1.5 rounded-lg text-[10px] font-bold cursor-pointer ${
                      active ? 'shadow-sm' : 'bg-white/[0.07] text-white/75 hover:bg-white/15'
                    }`}
                  >
                    {q === 'lossless' ? 'FLAC' : `${q}k`}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 6-Tier Lyrics Graphics Quality Preset */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold text-white/70">
              {isJa ? '歌詞グラフィックス品質' : 'Lyrics Graphics Quality'}
            </div>
            <div className="grid grid-cols-3 gap-1">
              {LYRICS_GRAPHICS_PRESET_META.map((p) => {
                const active = lyricsGraphicsPreset === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setLyricsGraphicsPreset(p.id);
                      saveLyricsGraphicsPreset(p.id);
                    }}
                    style={active ? { backgroundColor: accentHex, color: accentFgHex } : undefined}
                    className={`music-alive-btn py-1.5 rounded-lg text-[10px] font-bold cursor-pointer ${
                      active ? 'shadow-sm' : 'bg-white/[0.07] text-white/75 hover:bg-white/15'
                    }`}
                  >
                    {isJa ? p.labelJa : p.labelEn}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Step 4-4: Lyrics Sync Engine & Multi-Source Provider Management */}
          <div className="space-y-2.5 pt-2 border-t border-white/10">
            <div className="flex items-center justify-between gap-2">
              <div className="text-[11px] font-semibold text-white/80">
                {isJa ? '歌詞同期エンジン & ソース管理' : 'Lyrics Sync Engine & Sources'}
              </div>
            </div>

            <LyricsSyncModeSwitcher
              mode={lyricsEngineSettings.syncEngineMode}
              onChangeMode={handleChangeSyncEngineMode}
              isDark
              isJa={isJa}
              compact
            />

            {/* Per-Provider ON/OFF & Priority Order */}
            <div className="space-y-1.5">
              <div className="text-[10px] font-semibold text-white/55">
                {isJa
                  ? 'ネイティブ歌詞ソースのON/OFF・優先順'
                  : 'Native Lyrics Providers (Toggle & Priority)'}
              </div>
              <div className="space-y-1">
                {lyricsEngineSettings.providerOrder.map((provId, idx) => {
                  const meta = NATIVE_PROVIDER_META[provId];
                  const isEnabled = lyricsEngineSettings.enabledProviders[provId];
                  const isFallbackOnly = provId === 'lrclib';
                  return (
                    <div
                      key={provId}
                      className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg bg-white/[0.04] border border-white/[0.07]"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[11px] font-bold text-white/90">{meta.label}</span>
                          {meta.unofficial && (
                            <span className="px-1 py-0.5 rounded bg-amber-400/15 text-amber-200 text-[9px] font-semibold">
                              {isJa ? '非公式' : 'Community'}
                            </span>
                          )}
                        </div>
                        <div className="text-[9.5px] text-white/45 truncate">
                          {isJa ? meta.descJa : meta.descEn}
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => {
                            if (idx === 0) return;
                            const nextOrder = [...lyricsEngineSettings.providerOrder];
                            const tmp = nextOrder[idx - 1];
                            nextOrder[idx - 1] = nextOrder[idx];
                            nextOrder[idx] = tmp;
                            updateLyricsEngineSettings({ providerOrder: nextOrder }, true);
                          }}
                          aria-label={isJa ? '優先度を上げる' : 'Move up'}
                          className="w-5 h-5 rounded bg-white/[0.07] hover:bg-white/15 disabled:opacity-30 text-white/75 text-[10px] font-bold flex items-center justify-center transition cursor-pointer"
                        >
                          ↑
                        </button>
                        <button
                          type="button"
                          disabled={idx === lyricsEngineSettings.providerOrder.length - 1}
                          onClick={() => {
                            if (idx >= lyricsEngineSettings.providerOrder.length - 1) return;
                            const nextOrder = [...lyricsEngineSettings.providerOrder];
                            const tmp = nextOrder[idx + 1];
                            nextOrder[idx + 1] = nextOrder[idx];
                            nextOrder[idx] = tmp;
                            updateLyricsEngineSettings({ providerOrder: nextOrder }, true);
                          }}
                          aria-label={isJa ? '優先度を下げる' : 'Move down'}
                          className="w-5 h-5 rounded bg-white/[0.07] hover:bg-white/15 disabled:opacity-30 text-white/75 text-[10px] font-bold flex items-center justify-center transition cursor-pointer"
                        >
                          ↓
                        </button>
                        <button
                          type="button"
                          disabled={isFallbackOnly}
                          onClick={() => {
                            if (isFallbackOnly) return;
                            updateLyricsEngineSettings(
                              {
                                enabledProviders: {
                                  ...lyricsEngineSettings.enabledProviders,
                                  [provId]: !isEnabled,
                                },
                              },
                              true
                            );
                          }}
                          style={
                            isEnabled && !isFallbackOnly
                              ? { backgroundColor: accentHex, color: accentFgHex }
                              : undefined
                          }
                          className={`music-alive-btn px-2 py-0.5 rounded-md text-[10px] font-bold ${
                            isFallbackOnly
                              ? 'bg-white/15 text-white/60 cursor-not-allowed'
                              : isEnabled
                              ? 'shadow-sm cursor-pointer'
                              : 'bg-white/10 text-white/55 hover:bg-white/15 cursor-pointer'
                          }`}
                        >
                          {isFallbackOnly ? (isJa ? '必須' : 'Base') : isEnabled ? 'ON' : 'OFF'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Footer credit line toggle */}
            <div className="flex items-center justify-between gap-2 pt-0.5">
              <div className="text-[10.5px] text-white/70">
                {isJa
                  ? '歌詞フッターに am-lyrics クレジットを表示'
                  : 'Show am-lyrics credit line in footer'}
              </div>
              <button
                type="button"
                onClick={() =>
                  updateLyricsEngineSettings({
                    showFooterCredit: !lyricsEngineSettings.showFooterCredit,
                  })
                }
                style={
                  lyricsEngineSettings.showFooterCredit
                    ? { backgroundColor: accentHex, color: accentFgHex }
                    : undefined
                }
                className={`music-alive-btn px-2 py-0.5 rounded-md text-[10px] font-bold cursor-pointer shrink-0 ${
                  lyricsEngineSettings.showFooterCredit
                    ? 'shadow-sm'
                    : 'bg-white/10 text-white/65'
                }`}
              >
                {lyricsEngineSettings.showFooterCredit ? 'ON' : 'OFF'}
              </button>
            </div>

            {/* Unofficial provider risk notice */}
            <p className="text-[9.5px] leading-relaxed text-amber-200/70 bg-amber-500/[0.08] border border-amber-400/20 rounded-lg px-2 py-1.5">
              {isJa
                ? 'lrc.red / Apple (LyricsPlus) / Spicy Lyrics は非公式コミュニティプロバイダのため、予告なく停止・仕様変更される場合があります。すべてOFF時は LRCLIB 行同期へ安全にフォールバックします。'
                : 'lrc.red, Apple (LyricsPlus), and Spicy Lyrics are unofficial community providers and may become unavailable. Disabling them safely falls back to LRCLIB line sync.'}
            </p>
          </div>

          {/* Strict Official Matching Toggle */}
          <div className="flex items-center justify-between gap-3 pt-1 border-t border-white/10">
            <div>
              <div className="text-xs font-semibold">
                {isJa ? '公式原曲マッチング厳格化' : 'Strict Official Matching'}
              </div>
              <div className="text-[10px] text-white/50">
                {isJa ? '歌ってみた・カバー・Remix等を自動除外' : 'Exclude covers, live, remixes'}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                const next = saveMusicSettings({
                  strictOfficialOnly: !musicSettings.strictOfficialOnly,
                });
                setMusicSettings(next);
              }}
              style={
                musicSettings.strictOfficialOnly
                  ? { backgroundColor: accentHex, color: accentFgHex }
                  : undefined
              }
              className={`music-alive-btn px-2.5 py-1 rounded-lg text-[10px] font-bold cursor-pointer shrink-0 ${
                musicSettings.strictOfficialOnly ? 'shadow-sm' : 'bg-white/10 text-white/70'
              }`}
            >
              {musicSettings.strictOfficialOnly ? 'ON' : 'OFF'}
            </button>
          </div>

          {/* Provisional Real-Duration Playback Toggle (OFF = strict metadata-verified only) */}
          <div className="flex items-center justify-between gap-3 pt-1 border-t border-white/10">
            <div className="min-w-0">
              <div className="text-xs font-semibold">
                {isJa ? '未検証ソースの暫定再生（実尺一致）' : 'Provisional Playback (Duration Match)'}
              </div>
              <div className="text-[10px] text-white/50 leading-snug">
                {isJa
                  ? 'ON: 検証メタデータ無しでも実尺照合（±12秒・プレビュー除外）を通過すれば「未検証（実尺一致）」として再生 / OFF: 公式検証済みのみ許可'
                  : 'ON: Allows unverified sources after mute real-duration verification / OFF: Official verified metadata only'}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                const next = saveMusicSettings({
                  allowProvisionalPlayback: !musicSettings.allowProvisionalPlayback,
                });
                setMusicSettings(next);
              }}
              style={
                musicSettings.allowProvisionalPlayback
                  ? { backgroundColor: accentHex, color: accentFgHex }
                  : undefined
              }
              className={`music-alive-btn px-2.5 py-1 rounded-lg text-[10px] font-bold cursor-pointer shrink-0 ${
                musicSettings.allowProvisionalPlayback ? 'shadow-sm' : 'bg-white/10 text-white/70'
              }`}
            >
              {musicSettings.allowProvisionalPlayback ? 'ON' : 'OFF'}
            </button>
          </div>

          {/* Taste-Aware Search Reranking & Privacy Controls (Step 9) */}
          <div className="space-y-2.5 pt-2 border-t border-white/10">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs font-semibold">
                  {isJa ? '嗜好による検索順位の最適化' : 'Taste-Aware Search Reranking'}
                </div>
                <div className="text-[10px] text-white/50 leading-snug">
                  {isJa
                    ? '関連度同点圏でよく聴くアーティスト・ジャンルを上位へ（OFFで標準順）'
                    : 'Boosts preferred artists/genres within tie-break relevance (OFF = default order)'}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  const next = saveMusicSettings({
                    tasteRerankEnabled: !musicSettings.tasteRerankEnabled,
                  });
                  setMusicSettings(next);
                }}
                style={
                  musicSettings.tasteRerankEnabled
                    ? { backgroundColor: accentHex, color: accentFgHex }
                    : undefined
                }
                className={`music-alive-btn px-2.5 py-1 rounded-lg text-[10px] font-bold cursor-pointer shrink-0 ${
                  musicSettings.tasteRerankEnabled ? 'shadow-sm' : 'bg-white/10 text-white/70'
                }`}
              >
                {musicSettings.tasteRerankEnabled ? 'ON' : 'OFF'}
              </button>
            </div>

            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs font-semibold">
                  {isJa ? '嗜好設定のアカウント同期（任意）' : 'Sync Taste Settings (Opt-in)'}
                </div>
                <div className="text-[10px] text-white/50 leading-snug">
                  {isJa
                    ? '既定は端末ローカル保存のみ・外部AIへ履歴は送信しません'
                    : 'Local-only by default; listening history is never sent to external AI'}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  const next = saveMusicSettings({
                    tasteCloudSyncOptIn: !musicSettings.tasteCloudSyncOptIn,
                  });
                  setMusicSettings(next);
                }}
                style={
                  musicSettings.tasteCloudSyncOptIn
                    ? { backgroundColor: accentHex, color: accentFgHex }
                    : undefined
                }
                className={`music-alive-btn px-2.5 py-1 rounded-lg text-[10px] font-bold cursor-pointer shrink-0 ${
                  musicSettings.tasteCloudSyncOptIn ? 'shadow-sm' : 'bg-white/10 text-white/70'
                }`}
              >
                {musicSettings.tasteCloudSyncOptIn ? 'ON' : 'OFF'}
              </button>
            </div>

            <div className="rounded-xl border border-white/10 bg-white/[0.04] p-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="text-[10px] text-white/70 leading-snug">
                  {isJa
                    ? `学習済みシグナル: ${tasteProfile.totalSignals}件（上位アーティスト ${tasteProfile.topArtists.length}組）`
                    : `Local signals: ${tasteProfile.totalSignals} (${tasteProfile.topArtists.length} top artists)`}
                </div>
                {!confirmTasteReset && (
                  <button
                    type="button"
                    onClick={() => setConfirmTasteReset(true)}
                    className="px-2.5 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/30 text-rose-200 text-[10px] font-bold transition cursor-pointer shrink-0"
                  >
                    {isJa ? '嗜好をリセット' : 'Reset Taste'}
                  </button>
                )}
              </div>
              {confirmTasteReset && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-white/10">
                  <span className="text-[10px] text-amber-200 leading-snug">
                    {isJa
                      ? '再生履歴と嗜好学習データを消去して既定へ戻しますか？'
                      : 'Clear listening history and reset taste recommendations?'}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setConfirmTasteReset(false)}
                      className="px-2 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-[10px] font-semibold cursor-pointer"
                    >
                      {isJa ? 'キャンセル' : 'Cancel'}
                    </button>
                    <button
                      type="button"
                      onClick={handleResetTasteProfile}
                      className="px-2.5 py-1 rounded-lg bg-rose-500 hover:bg-rose-400 text-white text-[10px] font-bold cursor-pointer"
                    >
                      {isJa ? 'リセット実行' : 'Confirm Reset'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Tidal Proxy Discovery, Custom Nodes & Routing Manager */}
          <TidalProxyManagerSection
            isJa={isJa}
            accentHex={accentHex}
            musicSettings={musicSettings}
            onSettingsUpdated={setMusicSettings}
            onStatusToast={showToast}
          />
        </div>
      )}

      {/* ====================================================================
          LIQUID GLASS SONG CONTEXT MENU (...)
         ==================================================================== */}
      <MusicLiquidMenu
        open={Boolean(contextMenu)}
        anchorPoint={contextMenu ? { x: contextMenu.x, y: contextMenu.y } : null}
        items={contextMenu ? buildFullTrackMenu(contextMenu.track) : []}
        isDark={isDark}
        liteMode={liteMode || musicPrefs.disableBlur}
        onClose={() => setContextMenu(null)}
        ariaLabel={contextMenu?.track.title}
      />

      {/* ====================================================================
          MODALS: ADD TO PLAYLIST PICKER & CREATE NEW PLAYLIST
         ==================================================================== */}
      <AnimatePresence>
        {playlistPickerTrack && (
          <motion.div
            key="playlist-picker-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
            onClick={() => setPlaylistPickerTrack(null)}
            className="os-fps-layer absolute inset-0 z-[80] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
          >
            <motion.div
              key="playlist-picker-card"
              initial={{ opacity: 0, scale: 0.92, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 8 }}
              transition={{ type: 'spring', stiffness: 520, damping: 34, mass: 0.72 }}
              onClick={(e) => e.stopPropagation()}
              className="os-fps-layer w-full max-w-sm rounded-2xl border border-white/15 bg-zinc-950/95 p-5 space-y-4 text-white shadow-2xl"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold">
                  {isJa ? 'プレイリストに追加' : 'Add to Playlist'}
                </h3>
                <button
                  type="button"
                  onClick={() => setPlaylistPickerTrack(null)}
                  className="music-alive-btn p-1 rounded-lg text-white/60 hover:text-white cursor-pointer"
                >
                  <Icon name="X" size={14} fluent={false} />
                </button>
              </div>
              <div className="text-xs text-white/60 truncate">
                {playlistPickerTrack.title} — {playlistPickerTrack.artist}
              </div>

              <div className="space-y-1.5 max-h-48 overflow-y-auto">
                {customPlaylists.map((pl) => (
                  <button
                    key={pl.id}
                    type="button"
                    onClick={() => handleAddTrackToPlaylist(pl.id, playlistPickerTrack)}
                    className="music-alive-btn w-full flex items-center justify-between px-3 py-2.5 rounded-xl bg-white/[0.06] hover:bg-white/12 text-xs font-semibold cursor-pointer"
                  >
                    <span className="truncate">{pl.name}</span>
                    <span className="font-mono text-[10px] opacity-55">{pl.tracks.length}</span>
                  </button>
                ))}
              </div>

              <div className="pt-2 border-t border-white/10 flex gap-2">
                <input
                  type="text"
                  value={newPlaylistName}
                  onChange={(e) => setNewPlaylistName(e.target.value)}
                  placeholder={isJa ? '新しいプレイリスト名...' : 'New playlist name...'}
                  className="flex-1 bg-white/[0.07] border border-white/15 rounded-xl px-3 py-2 text-xs outline-none"
                />
                <button
                  type="button"
                  onClick={() => handleCreatePlaylist(newPlaylistName, playlistPickerTrack)}
                  style={{ backgroundColor: accentHex, color: accentFgHex }}
                  className="music-alive-btn px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer shrink-0"
                >
                  {isJa ? '作成して追加' : 'Create'}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {newPlaylistModalOpen && (
          <motion.div
            key="new-playlist-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
            onClick={() => setNewPlaylistModalOpen(false)}
            className="os-fps-layer absolute inset-0 z-[80] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
          >
            <motion.div
              key="new-playlist-card"
              initial={{ opacity: 0, scale: 0.92, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 8 }}
              transition={{ type: 'spring', stiffness: 520, damping: 34, mass: 0.72 }}
              onClick={(e) => e.stopPropagation()}
              className="os-fps-layer w-full max-w-sm rounded-2xl border border-white/15 bg-zinc-950/95 p-5 space-y-4 text-white shadow-2xl"
            >
              <h3 className="text-sm font-bold">
                {isJa ? '新しいプレイリストを作成' : 'Create New Playlist'}
              </h3>
              <input
                type="text"
                value={newPlaylistName}
                onChange={(e) => setNewPlaylistName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleCreatePlaylist(newPlaylistName);
                }}
                autoFocus
                placeholder={isJa ? 'プレイリスト名を入力...' : 'Enter playlist name...'}
                className="w-full bg-white/[0.07] border border-white/15 rounded-xl px-3.5 py-2.5 text-xs outline-none"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setNewPlaylistModalOpen(false)}
                  className="music-alive-btn px-4 py-2 rounded-xl bg-white/10 text-xs font-semibold cursor-pointer"
                >
                  {isJa ? 'キャンセル' : 'Cancel'}
                </button>
                <button
                  type="button"
                  onClick={() => handleCreatePlaylist(newPlaylistName)}
                  style={{ backgroundColor: accentHex, color: accentFgHex }}
                  className="music-alive-btn px-4 py-2 rounded-xl text-xs font-bold cursor-pointer"
                >
                  {isJa ? '作成' : 'Create'}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Music v6.0.0 About Modal (概要) */}
      <MusicAboutModal
        open={aboutModalOpen}
        onClose={() => setAboutModalOpen(false)}
        isDark={isDark}
        isJa={isJa}
      />

      {/* ====================================================================
          FULLSCREEN APPLE MUSIC-STYLE REALTIME LYRICS OVERLAY
         ==================================================================== */}
      <MusicLyricsOverlay
        isOpen={lyricsOpen}
        onClose={() => setLyricsOpen(false)}
        track={activeDisplayTrack}
        lyrics={activeLyrics}
        isLoadingLyrics={isLoadingLyrics}
        isPlaying={barPlaying}
        currentTime={barCurrentTime}
        duration={barDuration}
        accentHex={accentHex}
        isJa={isJa}
        graphicsPreset={lyricsGraphicsPreset}
        onChangeGraphicsPreset={(p) => {
          setLyricsGraphicsPreset(p);
          saveLyricsGraphicsPreset(p);
        }}
        physilyricsConfig={physilyricsConfig}
        onChangePhysilyricsConfig={(cfg) => {
          setPhysilyricsConfig(cfg);
          savePhysilyricsConfig(cfg);
        }}
        onTogglePlay={handleTogglePlay}
        onNext={handleNextTrack}
        onPrev={handlePrevTrack}
        onSeek={handleSeek}
        onSelectArtist={(name) => openArtistView(name)}
        isFavorite={Boolean(activeDisplayTrack && favoriteTrackIdSet.has(activeDisplayTrack.id))}
        onToggleFavorite={() => {
          if (activeDisplayTrack) toggleFavoriteTrack(activeDisplayTrack);
        }}
        shuffleMode={shuffleMode}
        onToggleShuffle={() => setShuffleMode((v) => !v)}
        repeatMode={repeatMode}
        onCycleRepeat={() =>
          setRepeatMode((m) => (m === 'off' ? 'all' : m === 'all' ? 'one' : 'off'))
        }
        volume={audioState.isMuted ? 0 : audioState.volume}
        onChangeVolume={(v) => {
          if (audioState.isMuted && v > 0) globalAudio.setMuted(false);
          handleVolumeChange(v);
        }}
        onOpenQueue={() => {
          setLyricsOpen(false);
          setQueueDrawerOpen(true);
        }}
        nextTrack={nextUpTrack}
        qualityLabel={overlayQualityLabel}
        isRemoteMode={isRemoteMode}
        onRefetchLyrics={handleRefetchLyrics}
        onSaveTapSyncedLyrics={handleSaveTapSyncedLyrics}
        lyricsEngineSettings={lyricsEngineSettings}
        onChangeSyncEngineMode={handleChangeSyncEngineMode}
        lyricsSourceMeta={activeLyricsMeta}
        resolvedIsrc={resolvedTrackIsrc}
        isSwitchingSource={isSwitchingLyricsSource}
        onCycleSwitchSource={() => void handleSwitchLyricsSource()}
        onSelectLyricsProvider={(prov) => void handleSwitchLyricsSource(prov)}
        lyricsRefetchNonce={lyricsRefetchNonce}
      />

      {/* Subtle Floating Toast Feedback */}
      {toastMessage && (
        <div className="pointer-events-none absolute top-16 left-1/2 -translate-x-1/2 z-[95] px-4 py-2 rounded-full bg-zinc-950/90 border border-white/15 text-xs font-semibold text-white shadow-xl backdrop-blur-xl max-w-[90%] truncate">
          {toastMessage}
        </div>
      )}
      </div>
    </LiquidGlassFilterProvider>
  );
}
