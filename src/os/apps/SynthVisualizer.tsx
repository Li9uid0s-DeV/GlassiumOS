import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { Icon } from '../Icon';
import { MaterialSymbol, type MaterialSymbolName } from '../MaterialSymbols';
import { useOS } from '../OSContext';
import {
  globalAudio,
  type GlobalAudioState,
} from '../globalAudioManager';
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
  extractArtworkPalette,
  LYRICS_GRAPHICS_PRESET_META,
  type LyricsGraphicsPreset,
  type ArtworkPalette,
} from './MusicLyricsOverlay';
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
  type ReasonedRecommendationItem,
  loadOrMigrateTasteEvents,
  appendTasteEvent,
  clearStoredTasteEvents,
  isTasteBaselineCleared,
  setTasteBaselineCleared,
  computeMusicTasteProfile,
  rerankSearchResultsByTaste,
  buildRecommendationSeedQueries,
  buildReasonedRecommendations,
} from '../musicTasteEngine';
import { MusicEqualizerPanel } from './MusicEqualizerPanel';

/* ============================================================================
   Types & Persistent Local Storage Stores
   ============================================================================ */
type MainPage = 'browse' | 'search' | 'library' | 'import-export';
type LibrarySubTab = 'playlists' | 'artists' | 'songs' | 'downloaded';
type RepeatMode = 'off' | 'all' | 'one';
type SleepTimerMode = 'off' | '15' | '30' | '60' | 'end-of-track';

interface CustomPlaylist {
  id: string;
  name: string;
  createdAt: number;
  tracks: MonochromeTrack[];
}

interface DownloadedOfflineEntry {
  track: MonochromeTrack;
  lyrics: LyricLine[];
  savedAt: number;
}

type DrillView =
  | { kind: 'none' }
  | { kind: 'artist'; artistName: string }
  | { kind: 'album'; album: MusicAlbumCard }
  | { kind: 'playlist'; playlistId: string };

interface ActivePopoverState {
  source: boolean;
  quality: boolean;
  connect: boolean;
  eq: boolean;
  sleep: boolean;
  settings: boolean;
}

const STORAGE_KEYS = {
  favTracks: 'glassium_music_v6_fav_tracks',
  favArtists: 'glassium_music_v6_fav_artists',
  playlists: 'glassium_music_v6_playlists',
  history: 'glassium_music_v6_history',
  downloaded: 'glassium_music_v6_downloaded',
  autoHideSidebar: 'glassium_music_v6_autohide_sidebar',
};

const DEFAULT_BROWSE_QUERIES = [
  { labelJa: 'J-Pop トレンド', labelEn: 'J-Pop Trending', query: 'YOASOBI' },
  { labelJa: 'シティポップ / チル', labelEn: 'City Pop & Chill', query: 'Fujii Kaze' },
  { labelJa: 'アニメ / ロック', labelEn: 'Anime & Rock', query: 'Ado' },
  { labelJa: 'グローバルポップ', labelEn: 'Global Pop', query: 'The Weeknd' },
  { labelJa: 'インスト / ピアノ', labelEn: 'Piano & Acoustic', query: 'Joe Hisaishi' },
];

const FEATURED_ARTIST_SEEDS: MusicArtistCard[] = [
  { id: 'seed-yoasobi', name: 'YOASOBI', genre: 'J-Pop', isVerified: true },
  { id: 'seed-kenshi', name: '米津玄師', genre: 'J-Pop / Rock', isVerified: true },
  { id: 'seed-ado', name: 'Ado', genre: 'J-Pop / Rock', isVerified: true },
  { id: 'seed-fujiikaze', name: '藤井 風', genre: 'R&B / Soul', isVerified: true },
  { id: 'seed-mrsgreenapple', name: 'Mrs. GREEN APPLE', genre: 'J-Rock', isVerified: true },
  { id: 'seed-weeknd', name: 'The Weeknd', genre: 'Pop / R&B', isVerified: true },
];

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
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota errors
  }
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
  const { language, theme, accentColor } = useOS();
  const isJa = language === 'ja';
  const isDark = theme === 'dark';

  const accentHex = useMemo(() => {
    const map: Record<string, string> = {
      blue: '#38bdf8',
      purple: '#a855f7',
      pink: '#f43f5e',
      emerald: '#10b981',
      amber: '#f59e0b',
      cyan: '#06b6d4',
      red: '#fa243c',
    };
    return map[accentColor] || '#fa243c';
  }, [accentColor]);

  // Core Navigation & Auto-Hide Sidebar State
  const [activePage, setActivePage] = useState<MainPage>(() =>
    initialTab === 'search' ? 'search' : 'browse'
  );
  const [libraryTab, setLibraryTab] = useState<LibrarySubTab>('playlists');
  const [drillView, setDrillView] = useState<DrillView>({ kind: 'none' });
  const [autoHideSidebarOnSearch, setAutoHideSidebarOnSearch] = useState<boolean>(() => {
    const saved = safeLoadJson<boolean | null>(STORAGE_KEYS.autoHideSidebar, null);
    return saved === null ? true : Boolean(saved);
  });
  const [sidebarHidden, setSidebarHidden] = useState<boolean>(false);

  // Audio State (Zero hardcoded initial track — starts null unless already playing)
  const [audioState, setAudioState] = useState<GlobalAudioState>(() => globalAudio.getState());
  const [musicSettings, setMusicSettings] = useState<MusicSettingsConfig>(() => getMusicSettings());
  const [shuffleMode, setShuffleMode] = useState<boolean>(false);
  const [repeatMode, setRepeatMode] = useState<RepeatMode>('off');
  const [sleepTimerMode, setSleepTimerMode] = useState<SleepTimerMode>('off');
  const [sleepTimerEndsAt, setSleepTimerEndsAt] = useState<number | null>(null);
  const [sleepCountdownSec, setSleepCountdownSec] = useState<number>(0);

  // Queue & History
  const [priorityQueue, setPriorityQueue] = useState<MonochromeTrack[]>([]);
  const [upNextQueue, setUpNextQueue] = useState<MonochromeTrack[]>([]);
  const [playHistory, setPlayHistory] = useState<MonochromeTrack[]>(() =>
    safeLoadJson<MonochromeTrack[]>(STORAGE_KEYS.history, [])
  );

  // Library Persistent Stores
  const [favoriteTracks, setFavoriteTracks] = useState<MonochromeTrack[]>(() =>
    safeLoadJson<MonochromeTrack[]>(STORAGE_KEYS.favTracks, [])
  );
  const [favoriteArtists, setFavoriteArtists] = useState<MusicArtistCard[]>(() =>
    safeLoadJson<MusicArtistCard[]>(STORAGE_KEYS.favArtists, [])
  );
  const [customPlaylists, setCustomPlaylists] = useState<CustomPlaylist[]>(() =>
    safeLoadJson<CustomPlaylist[]>(STORAGE_KEYS.playlists, [])
  );
  const [downloadedEntries, setDownloadedEntries] = useState<DownloadedOfflineEntry[]>(() =>
    safeLoadJson<DownloadedOfflineEntry[]>(STORAGE_KEYS.downloaded, [])
  );

  // Browse & Search Data
  const [browseCategoryIdx, setBrowseCategoryIdx] = useState<number>(0);
  const [browseResults, setBrowseResults] = useState<HierarchicalSearchResult>({
    artists: [],
    albums: [],
    tracks: [],
  });
  const [isLoadingBrowse, setIsLoadingBrowse] = useState<boolean>(false);

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [searchResults, setSearchResults] = useState<HierarchicalSearchResult>({
    artists: [],
    albums: [],
    tracks: [],
  });
  const [isSearching, setIsSearching] = useState<boolean>(false);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  // Local Music Taste Profile & Reasoned Recommendations (Step 9)
  const [tasteCleared, setTasteCleared] = useState<boolean>(() => isTasteBaselineCleared());
  const [tasteEvents, setTasteEvents] = useState<MusicTasteEvent[]>(() =>
    loadOrMigrateTasteEvents(safeLoadJson<MonochromeTrack[]>(STORAGE_KEYS.history, []))
  );
  const [recommendedItems, setRecommendedItems] = useState<ReasonedRecommendationItem[]>([]);
  const [isLoadingRecommendations, setIsLoadingRecommendations] = useState<boolean>(false);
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
        playHistory,
        includeLibrarySnapshot: !tasteCleared,
      }),
    [tasteEvents, favoriteTracks, favoriteArtists, customPlaylists, playHistory, tasteCleared]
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

  const recSeedKey = useMemo(
    () => buildRecommendationSeedQueries(tasteProfile).join('||'),
    [tasteProfile]
  );

  // Drill-Down Detail Data (Artist & Album)
  const [artistDetail, setArtistDetail] = useState<ArtistDetailData | null>(null);
  const [isLoadingArtist, setIsLoadingArtist] = useState<boolean>(false);
  const [albumTracks, setAlbumTracks] = useState<MonochromeTrack[]>([]);
  const [isLoadingAlbum, setIsLoadingAlbum] = useState<boolean>(false);
  const [detailHeaderPalette, setDetailHeaderPalette] = useState<ArtworkPalette | null>(null);

  // Realtime Lyrics & Physilyrics State
  const [lyricsOpen, setLyricsOpen] = useState<boolean>(false);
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
  const [renamingPlaylistId, setRenamingPlaylistId] = useState<string | null>(null);
  const [renamePlaylistDraft, setRenamePlaylistDraft] = useState<string>('');
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const toastTimerRef = useRef<number | null>(null);
  const priorityQueueRef = useRef(priorityQueue);
  const upNextQueueRef = useRef(upNextQueue);
  const playHistoryRef = useRef(playHistory);
  const repeatModeRef = useRef(repeatMode);
  const shuffleModeRef = useRef(shuffleMode);
  const sleepTimerModeRef = useRef(sleepTimerMode);
  const connectSnapRef = useRef(connectSnapshot);

  priorityQueueRef.current = priorityQueue;
  upNextQueueRef.current = upNextQueue;
  playHistoryRef.current = playHistory;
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
    setPopovers({ source: false, quality: false, connect: false, eq: false, sleep: false, settings: false });
  }, []);

  const togglePopover = useCallback((key: keyof ActivePopoverState) => {
    setPopovers((prev) => ({
      source: false,
      quality: false,
      connect: false,
      eq: false,
      sleep: false,
      settings: false,
      [key]: !prev[key],
    }));
  }, []);

  // Persist Library & Settings
  useEffect(() => safeSaveJson(STORAGE_KEYS.favTracks, favoriteTracks), [favoriteTracks]);
  useEffect(() => safeSaveJson(STORAGE_KEYS.favArtists, favoriteArtists), [favoriteArtists]);
  useEffect(() => safeSaveJson(STORAGE_KEYS.playlists, customPlaylists), [customPlaylists]);
  useEffect(() => safeSaveJson(STORAGE_KEYS.history, playHistory), [playHistory]);
  useEffect(() => safeSaveJson(STORAGE_KEYS.downloaded, downloadedEntries), [downloadedEntries]);
  useEffect(() => safeSaveJson(STORAGE_KEYS.autoHideSidebar, autoHideSidebarOnSearch), [autoHideSidebarOnSearch]);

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

  // Subscribe to Glassium Connect
  useEffect(() => {
    const unsubSnap = glassiumConnect.subscribe((snap) => {
      setConnectSnapshot(snap);
    });
    return () => {
      unsubSnap();
    };
  }, []);

  // Auto-hide sidebar on Search page when setting is ON
  useEffect(() => {
    if (activePage === 'search' && drillView.kind === 'none' && autoHideSidebarOnSearch) {
      setSidebarHidden(true);
    } else if (activePage !== 'search') {
      setSidebarHidden(false);
    }
  }, [activePage, drillView.kind, autoHideSidebarOnSearch]);

  // Fetch Browse recommendations dynamically (NO autoplay, NO hardcoded default playing track)
  useEffect(() => {
    let active = true;
    const seed = DEFAULT_BROWSE_QUERIES[browseCategoryIdx] || DEFAULT_BROWSE_QUERIES[0];
    setIsLoadingBrowse(true);
    searchMusicHierarchical(seed.query)
      .then((res) => {
        if (active) setBrowseResults(res);
      })
      .finally(() => {
        if (active) setIsLoadingBrowse(false);
      });
    return () => {
      active = false;
    };
  }, [browseCategoryIdx]);

  // Debounced live search when user types in Search page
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
  }, [searchQuery]);

  // Fetch reasoned personalized Browse recommendations strictly from local taste seeds (no external AI)
  useEffect(() => {
    const seeds = recSeedKey ? recSeedKey.split('||').filter(Boolean) : [];
    if (seeds.length === 0) {
      setRecommendedItems([]);
      setIsLoadingRecommendations(false);
      return;
    }
    let active = true;
    setIsLoadingRecommendations(true);
    Promise.all(
      seeds.slice(0, 2).map((q) =>
        searchMusicHierarchical(q).catch(() => ({ artists: [], albums: [], tracks: [] }))
      )
    )
      .then((results) => {
        if (!active) return;
        const pool = results.flatMap((r) => r.tracks);
        const built = buildReasonedRecommendations(pool, tasteProfile, {
          strictOfficialOnly: musicSettings.strictOfficialOnly,
          limit: 6,
        });
        setRecommendedItems(built);
      })
      .finally(() => {
        if (active) setIsLoadingRecommendations(false);
      });
    return () => {
      active = false;
    };
    // Intentionally keyed on recSeedKey & strictOfficialOnly to avoid refetching on every playback tick
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recSeedKey, musicSettings.strictOfficialOnly]);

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

  // Fetch Artist / Album detail when drillView changes
  useEffect(() => {
    let active = true;
    if (drillView.kind === 'artist') {
      setIsLoadingArtist(true);
      setArtistDetail(null);
      setDetailHeaderPalette(null);
      fetchArtistDetail(drillView.artistName)
        .then((data) => {
          if (!active) return;
          setArtistDetail(data);
          extractArtworkPalette(data.bannerUrl || data.avatarUrl, accentHex).then((p) => {
            if (active) setDetailHeaderPalette(p);
          });
        })
        .finally(() => {
          if (active) setIsLoadingArtist(false);
        });
    } else if (drillView.kind === 'album') {
      setIsLoadingAlbum(true);
      setAlbumTracks([]);
      setDetailHeaderPalette(null);
      extractArtworkPalette(drillView.album.artworkUrl, accentHex).then((p) => {
        if (active) setDetailHeaderPalette(p);
      });
      fetchAlbumDetail(drillView.album)
        .then((tracks) => {
          if (active) setAlbumTracks(tracks);
        })
        .finally(() => {
          if (active) setIsLoadingAlbum(false);
        });
    } else {
      setDetailHeaderPalette(null);
    }
    return () => {
      active = false;
    };
  }, [drillView, accentHex]);

  // Auto-fetch synchronized lyrics from LRCLIB whenever active track changes
  const activeDisplayTrack = connectSnapshot.remoteTargetDevice
    ? connectSnapshot.remoteTargetDevice.track
    : audioState.track;

  useEffect(() => {
    const tr = activeDisplayTrack;
    if (!tr) {
      setActiveLyrics([]);
      setIsLoadingLyrics(false);
      return;
    }

    // Check offline cached lyrics first
    const offlineHit = downloadedEntries.find((d) => d.track.id === tr.id);
    if (offlineHit && offlineHit.lyrics.length >= 3) {
      setActiveLyrics(offlineHit.lyrics);
      setIsLoadingLyrics(false);
      return;
    }

    if (tr.lyrics && tr.lyrics.length >= 4 && !isUnsyncedLyricLines(tr.lyrics)) {
      setActiveLyrics(tr.lyrics);
      setIsLoadingLyrics(false);
      return;
    }

    const bestDur =
      audioState.track?.id === tr.id && audioState.duration > 38
        ? Math.round(audioState.duration)
        : tr.duration > 38
        ? Math.round(tr.duration)
        : 0;

    let mounted = true;
    setIsLoadingLyrics(true);
    setActiveLyrics([]);
    fetchSynchronizedLyricsFromLrclib(tr.title, tr.artist, bestDur, tr.monoTrackId)
      .then((lines) => {
        if (!mounted) return;
        setActiveLyrics(lines);
        if (audioState.track?.id === tr.id) {
          globalAudio.updateTrackLyrics(tr.id, lines);
        }
      })
      .finally(() => {
        if (mounted) setIsLoadingLyrics(false);
      });
    return () => {
      mounted = false;
    };
  }, [activeDisplayTrack?.id, audioState.duration > 38 ? Math.round(audioState.duration / 5) : 0]); // eslint-disable-line react-hooks/exhaustive-deps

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

  // Dispatch OS-wide 'glassium-music-state' event for Desktop / Taskbar Live Pill
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const tr = activeDisplayTrack;
    const activeLine =
      tr && activeLyrics.length > 0
        ? [...activeLyrics]
            .reverse()
            .find((l) => (connectSnapshot.remoteTargetDevice ? connectSnapshot.remoteTargetDevice.currentTime : audioState.currentTime) + 0.15 >= l.time)?.text || ''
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
              currentTime: connectSnapshot.remoteTargetDevice
                ? connectSnapshot.remoteTargetDevice.currentTime
                : audioState.currentTime,
              duration: connectSnapshot.remoteTargetDevice
                ? connectSnapshot.remoteTargetDevice.duration
                : audioState.duration || tr.duration,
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
    setPlayHistory((prev) => {
      const filtered = prev.filter((t) => t.id !== track.id);
      return [{ ...track, lyrics: [] }, ...filtered].slice(0, 60);
    });
  }, []);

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
    }
  }, [playTrackDirect, pushTasteSignal]);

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
            const startedOk = Boolean(
              st.track?.id === incomingTrack.id &&
                !st.error &&
                !st.playbackFailure &&
                st.isPlaying
            );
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
  const favoriteTrackIdSet = useMemo(() => new Set(favoriteTracks.map((t) => t.id)), [favoriteTracks]);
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
    setRecommendedItems([]);
    playbackSessionRef.current = null;
    lastVerifiedPlayRef.current = null;
    setConfirmTasteReset(false);
    showToast(
      isJa
        ? '再生履歴と嗜好プロファイルを初期化しました（検索順位・おすすめを既定へ復元）'
        : 'Listening history and taste profile reset to defaults'
    );
  }, [isJa, showToast]);

  const handleSaveOfflineAndDownload = useCallback(
    async (track: MonochromeTrack) => {
      showToast(isJa ? `オフライン保存・ダウンロード準備中: ${track.title}` : `Saving offline: ${track.title}`);
      const lyrics = await fetchSynchronizedLyricsFromLrclib(
        track.title,
        track.artist,
        track.duration || 180,
        track.monoTrackId
      ).catch(() => [] as LyricLine[]);

      setDownloadedEntries((prev) => {
        const filtered = prev.filter((d) => d.track.id !== track.id);
        return [{ track: { ...track, lyrics: [] }, lyrics, savedAt: Date.now() }, ...filtered];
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
          setPlayHistory((prev) =>
            mode === 'replace' ? parsed.playHistory! : [...parsed.playHistory!, ...prev].slice(0, 60)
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
      setActiveLyrics(parsed);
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

  // Navigation Helpers
  const openArtistView = useCallback((artistName: string) => {
    const primary = artistName.split(/[,、/&]/)[0].trim() || artistName;
    setDrillView({ kind: 'artist', artistName: primary });
  }, []);

  const openAlbumView = useCallback((album: MusicAlbumCard) => {
    setDrillView({ kind: 'album', album });
  }, []);

  const openTrackContextMenu = (e: React.MouseEvent, track: MonochromeTrack) => {
    e.preventDefault();
    e.stopPropagation();
    const x = Math.min(window.innerWidth - 230, Math.max(12, e.clientX - 180));
    const y = Math.min(window.innerHeight - 310, Math.max(12, e.clientY + 8));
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

  const navItems: Array<{
    id: MainPage;
    symbol: MaterialSymbolName;
    labelJa: string;
    labelEn: string;
  }> = [
    { id: 'browse', symbol: 'explore', labelJa: 'Browse', labelEn: 'Browse' },
    { id: 'search', symbol: 'search', labelJa: '検索', labelEn: 'Search' },
    { id: 'library', symbol: 'library_music', labelJa: 'ライブラリ', labelEn: 'Library' },
    { id: 'import-export', symbol: 'import_export', labelJa: 'Import / Export', labelEn: 'Import / Export' },
  ];

  const surfaceBg = isDark
    ? 'bg-[#090c14] text-white'
    : 'bg-[#f8fafc] text-slate-900';
  const sidebarBg = isDark
    ? 'bg-white/[0.03] border-white/[0.08]'
    : 'bg-slate-900/[0.03] border-slate-900/[0.08]';
  const subtleCard = isDark
    ? 'bg-white/[0.04] border-white/[0.08] hover:bg-white/[0.08]'
    : 'bg-white border-slate-200/80 hover:bg-slate-50 shadow-sm';

  return (
    <div className={`relative w-full h-full flex flex-col overflow-hidden select-none ${surfaceBg}`}>
      {/* ====================================================================
          MAIN SHELL: Collapsible Left Sidebar + Full-Height Content Viewport
         ==================================================================== */}
      <div className="flex-1 min-h-0 flex overflow-hidden relative">
        {/* Left Navigation Sidebar (Auto-hides smoothly on Search) */}
        <aside
          className={`shrink-0 border-r flex flex-col transition-all duration-200 ease-out overflow-hidden ${sidebarBg} ${
            sidebarHidden ? 'w-0 opacity-0 border-r-0 pointer-events-none' : 'w-48 opacity-100'
          }`}
        >
          <div className="px-3.5 pt-3.5 pb-2.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className="w-8 h-8 rounded-xl flex items-center justify-center text-white shadow-md shrink-0"
                style={{ backgroundColor: accentHex }}
              >
                <MaterialSymbol name="music_note" size={18} filled />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-extrabold tracking-tight truncate">Music</div>
                <div className="text-[10px] opacity-50 font-mono">Hi-Fi</div>
              </div>
            </div>
          </div>

          {/* Material Symbols Icon-First 4-Page Navigation Rail */}
          <nav className="px-2.5 py-2 grid grid-cols-4 gap-1" aria-label="Music navigation">
            {navItems.map((item) => {
              const active = activePage === item.id && drillView.kind === 'none';
              const label = isJa ? item.labelJa : item.labelEn;
              return (
                <button
                  key={item.id}
                  type="button"
                  title={label}
                  aria-label={label}
                  onClick={() => {
                    setDrillView({ kind: 'none' });
                    setActivePage(item.id);
                    if (item.id === 'search') {
                      window.setTimeout(() => searchInputRef.current?.focus(), 60);
                    }
                  }}
                  style={active ? { backgroundColor: `${accentHex}28`, color: accentHex } : undefined}
                  className={`h-10 rounded-xl flex items-center justify-center transition cursor-pointer ${
                    active
                      ? 'ring-1 ring-white/15 shadow-sm'
                      : isDark
                      ? 'text-white/65 hover:text-white hover:bg-white/[0.08]'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-900/[0.06]'
                  }`}
                >
                  <MaterialSymbol name={item.symbol} size={20} filled={active} />
                </button>
              );
            })}
          </nav>

          {/* Quick Playlists in Sidebar */}
          <div className="mt-3 px-3 flex-1 min-h-0 flex flex-col">
            <div className="flex items-center justify-between px-1 mb-2">
              <span className="inline-flex items-center gap-1.5 opacity-55" title={isJa ? 'プレイリスト' : 'Playlists'}>
                <MaterialSymbol name="queue_music" size={15} />
              </span>
              <button
                type="button"
                onClick={() => setNewPlaylistModalOpen(true)}
                title={isJa ? '新規プレイリスト' : 'New Playlist'}
                aria-label={isJa ? '新規プレイリスト' : 'New Playlist'}
                className="w-7 h-7 rounded-lg flex items-center justify-center opacity-65 hover:opacity-100 hover:bg-white/10 transition cursor-pointer"
              >
                <MaterialSymbol name="playlist_add" size={17} />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto space-y-0.5 pr-1">
              {customPlaylists.length === 0 ? (
                <div className="text-[11px] opacity-40 px-1 py-2">
                  {isJa ? 'プレイリストを作成' : 'Create a playlist'}
                </div>
              ) : (
                customPlaylists.map((pl) => {
                  const active = drillView.kind === 'playlist' && drillView.playlistId === pl.id;
                  return (
                    <button
                      key={pl.id}
                      type="button"
                      onClick={() => {
                        setActivePage('library');
                        setDrillView({ kind: 'playlist', playlistId: pl.id });
                      }}
                      className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-left transition cursor-pointer ${
                        active
                          ? 'bg-white/12 font-bold'
                          : 'opacity-70 hover:opacity-100 hover:bg-white/[0.05]'
                      }`}
                    >
                      <Icon name="ListMusic" size={13} fluent={false} className="shrink-0 opacity-65" />
                      <span className="truncate flex-1">{pl.name}</span>
                      <span className="text-[10px] font-mono opacity-45">{pl.tracks.length}</span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </aside>

        {/* Main Viewport Area (NO Central Visualizer — Full Content Canvas) */}
        <main className="flex-1 min-w-0 flex flex-col overflow-hidden relative">
          {/* Top Compact Utility Bar (Sidebar Toggle + Quick Search Shortcut) */}
          <header
            className={`shrink-0 h-13 px-4 flex items-center justify-between gap-3 border-b ${
              isDark ? 'border-white/[0.07] bg-[#090c14]/75' : 'border-slate-200/80 bg-white/75'
            } backdrop-blur-xl z-10`}
          >
            <div className="flex items-center gap-2 min-w-0 flex-1">
              {/* Top-left Material Symbols sidebar toggle button */}
              <button
                type="button"
                onClick={() => setSidebarHidden((v) => !v)}
                title={
                  sidebarHidden
                    ? isJa
                      ? 'サイドバーを表示'
                      : 'Show Sidebar'
                    : isJa
                    ? 'サイドバーを隠す'
                    : 'Hide Sidebar'
                }
                aria-label={sidebarHidden ? 'Show Sidebar' : 'Hide Sidebar'}
                className={`w-8 h-8 rounded-lg flex items-center justify-center transition cursor-pointer shrink-0 ${
                  isDark ? 'hover:bg-white/10 text-white/80' : 'hover:bg-slate-900/10 text-slate-700'
                }`}
              >
                <MaterialSymbol name="dock_to_left" size={19} />
              </button>

              {drillView.kind !== 'none' && (
                <button
                  type="button"
                  onClick={() => setDrillView({ kind: 'none' })}
                  title={isJa ? '戻る' : 'Back'}
                  aria-label={isJa ? '戻る' : 'Back'}
                  className={`w-8 h-8 rounded-lg inline-flex items-center justify-center transition cursor-pointer shrink-0 ${
                    isDark ? 'bg-white/[0.07] hover:bg-white/15' : 'bg-slate-900/[0.06] hover:bg-slate-900/10'
                  }`}
                >
                  <MaterialSymbol name="arrow_back" size={18} />
                </button>
              )}

              {/* Persistent Search Input when on Search page or compact search button */}
              {activePage === 'search' && drillView.kind === 'none' ? (
                <div
                  className={`flex-1 max-w-xl flex items-center gap-2 px-3.5 py-1.5 rounded-xl border transition ${
                    isDark
                      ? 'bg-white/[0.07] border-white/15 focus-within:border-white/35'
                      : 'bg-slate-100 border-slate-300/80 focus-within:border-slate-500'
                  }`}
                >
                  <MaterialSymbol name="search" size={17} className="opacity-55 shrink-0" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={searchQuery}
                    onFocus={() => {
                      if (autoHideSidebarOnSearch) setSidebarHidden(true);
                    }}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      if (autoHideSidebarOnSearch) setSidebarHidden(true);
                    }}
                    placeholder={
                      isJa
                        ? 'アーティスト、アルバム、楽曲を検索...'
                        : 'Search artists, albums, songs...'
                    }
                    className="flex-1 bg-transparent text-xs sm:text-sm outline-none placeholder:opacity-45"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      title={isJa ? '検索をクリア' : 'Clear search'}
                      aria-label={isJa ? '検索をクリア' : 'Clear search'}
                      className="p-0.5 rounded-full opacity-55 hover:opacity-100 cursor-pointer"
                    >
                      <MaterialSymbol name="close" size={16} />
                    </button>
                  )}
                </div>
              ) : (
                <h1 className="text-sm font-bold tracking-tight truncate opacity-90">
                  {drillView.kind === 'artist'
                    ? drillView.artistName
                    : drillView.kind === 'album'
                    ? drillView.album.title
                    : drillView.kind === 'playlist'
                    ? customPlaylists.find((p) => p.id === drillView.playlistId)?.name || 'Playlist'
                    : activePage === 'browse'
                    ? 'Browse'
                    : activePage === 'library'
                    ? isJa
                      ? 'ライブラリ'
                      : 'Library'
                    : 'Import / Export'}
                </h1>
              )}
            </div>

            {/* Compact Right Header Actions */}
            <div className="flex items-center gap-1.5 shrink-0">
              {activePage !== 'search' && (
                <button
                  type="button"
                  onClick={() => {
                    setDrillView({ kind: 'none' });
                    setActivePage('search');
                    window.setTimeout(() => searchInputRef.current?.focus(), 60);
                  }}
                  title={isJa ? '検索を開く' : 'Open Search'}
                  aria-label={isJa ? '検索を開く' : 'Open Search'}
                  className={`w-8 h-8 rounded-lg flex items-center justify-center transition cursor-pointer ${
                    isDark ? 'hover:bg-white/10 text-white/75' : 'hover:bg-slate-900/10 text-slate-700'
                  }`}
                >
                  <MaterialSymbol name="search" size={18} />
                </button>
              )}
              {!activeDisplayTrack && (
                <button
                  type="button"
                  onClick={() => togglePopover('settings')}
                  title={isJa ? '設定' : 'Settings'}
                  aria-label={isJa ? '設定' : 'Settings'}
                  className={`w-8 h-8 rounded-lg flex items-center justify-center transition cursor-pointer ${
                    isDark ? 'hover:bg-white/10 text-white/75' : 'hover:bg-slate-900/10 text-slate-700'
                  }`}
                >
                  <MaterialSymbol name="settings" size={18} />
                </button>
              )}
            </div>
          </header>

          {/* Scrollable Main Content Viewport */}
          <div className="flex-1 min-h-0 overflow-y-auto px-5 sm:px-7 py-6 space-y-8">
            {/* ----------------------------------------------------------------
                DRILL-DOWN 1: SPOTIFY-STYLE ARTIST DETAIL VIEW
               ---------------------------------------------------------------- */}
            {drillView.kind === 'artist' && (
              <div className="space-y-8 max-w-5xl mx-auto">
                {isLoadingArtist ? (
                  <div className="flex items-center gap-3 py-16 opacity-70">
                    <Icon name="Loader2" size={20} fluent={false} className="animate-spin" />
                    <span className="text-sm font-semibold">
                      {isJa ? 'アーティスト情報を読み込み中...' : 'Loading artist profile...'}
                    </span>
                  </div>
                ) : artistDetail ? (
                  <>
                    {/* Dynamic Palette Header */}
                    <section
                      className="rounded-3xl p-6 sm:p-8 border border-white/10 relative overflow-hidden text-white"
                      style={{
                        background: detailHeaderPalette
                          ? `linear-gradient(135deg, ${detailHeaderPalette.c2} 0%, ${detailHeaderPalette.c1} 55%, #090c14 100%)`
                          : `linear-gradient(135deg, ${accentHex}66 0%, #111827 100%)`,
                      }}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-end gap-6 relative z-10">
                        <div className="w-32 h-32 sm:w-40 sm:h-40 rounded-full overflow-hidden bg-black/30 ring-2 ring-white/20 shadow-2xl shrink-0">
                          {artistDetail.avatarUrl ? (
                            <img
                              src={artistDetail.avatarUrl}
                              alt={artistDetail.name}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center">
                              <Icon name="User" size={48} fluent={false} className="text-white/50" />
                            </div>
                          )}
                        </div>

                        <div className="space-y-3 min-w-0 flex-1">
                          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-sky-300">
                            <Icon name="CheckCircle2" size={14} fluent={false} />
                            <span>{artistDetail.monthlyListeners}</span>
                          </div>
                          <h2 className="text-3xl sm:text-5xl font-black tracking-tight truncate">
                            {artistDetail.name}
                          </h2>
                          <div className="text-xs text-white/70">{artistDetail.genre}</div>

                          {/* 3 Custom-Icon Action Buttons: Play Top Songs / Shuffle / Favorite */}
                          <div className="flex flex-wrap items-center gap-2.5 pt-2">
                            <button
                              type="button"
                              onClick={() => playListFromStart(artistDetail.topTracks, false)}
                              disabled={artistDetail.topTracks.length === 0}
                              style={{ backgroundColor: accentHex }}
                              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full text-xs font-extrabold text-white shadow-lg hover:brightness-110 transition disabled:opacity-40 cursor-pointer"
                            >
                              <Icon name="Play" size={15} fluent={false} />
                              <span>{isJa ? '人気曲を再生' : 'Play Top Songs'}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => playListFromStart(artistDetail.topTracks, true)}
                              disabled={artistDetail.topTracks.length === 0}
                              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-white/15 hover:bg-white/25 text-xs font-bold text-white border border-white/15 transition disabled:opacity-40 cursor-pointer"
                            >
                              <Icon name="Shuffle" size={15} fluent={false} />
                              <span>{isJa ? 'シャッフル' : 'Shuffle'}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                toggleFavoriteArtist({
                                  id: `artist-${encodeURIComponent(artistDetail.name.toLowerCase())}`,
                                  name: artistDetail.name,
                                  artworkUrl: artistDetail.avatarUrl,
                                  genre: artistDetail.genre,
                                  isVerified: true,
                                })
                              }
                              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-full text-xs font-bold border transition cursor-pointer ${
                                favoriteArtistKeySet.has(artistDetail.name.toLowerCase())
                                  ? 'bg-rose-500/25 border-rose-400/50 text-rose-200'
                                  : 'bg-white/10 hover:bg-white/20 border-white/15 text-white'
                              }`}
                            >
                              <Icon name="Heart" size={15} fluent={false} />
                              <span>
                                {favoriteArtistKeySet.has(artistDetail.name.toLowerCase())
                                  ? isJa
                                    ? 'フォロー中'
                                    : 'Following'
                                  : isJa
                                  ? 'お気に入り登録'
                                  : 'Favorite'}
                              </span>
                            </button>
                          </div>
                        </div>
                      </div>
                    </section>

                    {/* Popular Songs */}
                    <section className="space-y-3">
                      <h3 className="text-lg font-extrabold tracking-tight">
                        {isJa ? '人気の曲' : 'Popular Songs'}
                      </h3>
                      <div className="space-y-1">
                        {artistDetail.topTracks.slice(0, 10).map((tr, i) =>
                          renderTrackRow(tr, i, artistDetail.topTracks, { showIndex: true })
                        )}
                      </div>
                    </section>

                    {/* Discography: Albums & Singles/EPs Carousel */}
                    {(artistDetail.albums.length > 0 || artistDetail.singles.length > 0) && (
                      <section className="space-y-3">
                        <h3 className="text-lg font-extrabold tracking-tight">
                          {isJa ? 'ディスコグラフィ（アルバム / シングル・EP）' : 'Discography'}
                        </h3>
                        <div className="flex gap-4 overflow-x-auto pb-2">
                          {[...artistDetail.albums, ...artistDetail.singles].map((al) => (
                            <button
                              key={al.id}
                              type="button"
                              onClick={() => openAlbumView(al)}
                              className={`w-44 shrink-0 rounded-2xl border p-3 text-left transition cursor-pointer group ${subtleCard}`}
                            >
                              <div className="w-full aspect-square rounded-xl overflow-hidden bg-white/10 mb-2.5 relative">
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
                              <div className="flex items-center justify-between gap-1 mt-1">
                                <span className="text-[11px] opacity-60 font-mono tabular-nums">
                                  {al.year} · {al.releaseType}
                                </span>
                                <QualityBadgeChip tier={al.qualityTier} compact />
                              </div>
                            </button>
                          ))}
                        </div>
                      </section>
                    )}
                  </>
                ) : null}
              </div>
            )}

            {/* ----------------------------------------------------------------
                DRILL-DOWN 2: SPOTIFY-STYLE ALBUM DETAIL VIEW
               ---------------------------------------------------------------- */}
            {drillView.kind === 'album' && (
              <div className="space-y-7 max-w-5xl mx-auto">
                <section
                  className="rounded-3xl p-6 sm:p-8 border border-white/10 text-white"
                  style={{
                    background: detailHeaderPalette
                      ? `linear-gradient(135deg, ${detailHeaderPalette.c2} 0%, ${detailHeaderPalette.c1} 55%, #090c14 100%)`
                      : `linear-gradient(135deg, ${accentHex}55 0%, #0f172a 100%)`,
                  }}
                >
                  <div className="flex flex-col sm:flex-row sm:items-end gap-6">
                    <div className="w-40 h-40 sm:w-48 sm:h-48 rounded-2xl overflow-hidden bg-black/30 shadow-2xl ring-1 ring-white/15 shrink-0">
                      {drillView.album.artworkUrl ? (
                        <img
                          src={drillView.album.artworkUrl}
                          alt={drillView.album.title}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center">
                          <Icon name="Disc" size={56} fluent={false} className="text-white/50" />
                        </div>
                      )}
                    </div>

                    <div className="space-y-2.5 min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-white/75">
                          {drillView.album.releaseType}
                        </span>
                        <QualityBadgeChip tier={drillView.album.qualityTier} />
                      </div>
                      <h2 className="text-2xl sm:text-4xl font-black tracking-tight">
                        {drillView.album.title}
                      </h2>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-white/80">
                        <button
                          type="button"
                          onClick={() => openArtistView(drillView.album.artist)}
                          className="font-bold hover:underline cursor-pointer"
                        >
                          {drillView.album.artist}
                        </button>
                        <span className="opacity-45">·</span>
                        <span className="font-mono tabular-nums">{drillView.album.year}</span>
                        {albumTracks.length > 0 && (
                          <>
                            <span className="opacity-45">·</span>
                            <span className="font-mono tabular-nums">
                              {albumTracks.length} {isJa ? '曲' : 'songs'} ·{' '}
                              {formatTotalMinutes(albumTracks, isJa)}
                            </span>
                          </>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2.5 pt-2">
                        <button
                          type="button"
                          onClick={() => playListFromStart(albumTracks, false)}
                          disabled={albumTracks.length === 0}
                          style={{ backgroundColor: accentHex }}
                          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full text-xs font-extrabold text-white shadow-lg hover:brightness-110 transition disabled:opacity-40 cursor-pointer"
                        >
                          <Icon name="Play" size={15} fluent={false} />
                          <span>{isJa ? 'アルバムを再生' : 'Play'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => playListFromStart(albumTracks, true)}
                          disabled={albumTracks.length === 0}
                          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-white/15 hover:bg-white/25 text-xs font-bold text-white border border-white/15 transition disabled:opacity-40 cursor-pointer"
                        >
                          <Icon name="Shuffle" size={15} fluent={false} />
                          <span>{isJa ? 'シャッフル' : 'Shuffle'}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </section>

                <section className="space-y-1">
                  {isLoadingAlbum ? (
                    <div className="flex items-center gap-2.5 py-12 opacity-70">
                      <Icon name="Loader2" size={18} fluent={false} className="animate-spin" />
                      <span className="text-sm">{isJa ? 'トラックリストを読み込み中...' : 'Loading tracks...'}</span>
                    </div>
                  ) : albumTracks.length === 0 ? (
                    <div className="text-sm opacity-60 py-10 text-center">
                      {isJa ? 'このアルバムの収録曲を取得できませんでした' : 'No tracks found for this album'}
                    </div>
                  ) : (
                    albumTracks.map((tr, i) => renderTrackRow(tr, i, albumTracks, { showIndex: true }))
                  )}
                </section>
              </div>
            )}

            {/* ----------------------------------------------------------------
                DRILL-DOWN 3: CUSTOM PLAYLIST DETAIL VIEW
               ---------------------------------------------------------------- */}
            {drillView.kind === 'playlist' &&
              (() => {
                const pl = customPlaylists.find((p) => p.id === drillView.playlistId);
                if (!pl) return null;
                return (
                  <div className="space-y-6 max-w-5xl mx-auto">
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
                            style={{ backgroundColor: accentHex }}
                            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full text-xs font-extrabold text-white shadow-lg disabled:opacity-40 cursor-pointer"
                          >
                            <Icon name="Play" size={14} fluent={false} />
                            <span>{isJa ? '再生' : 'Play'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => playListFromStart(pl.tracks, true)}
                            disabled={pl.tracks.length === 0}
                            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-white/15 hover:bg-white/25 text-xs font-bold text-white disabled:opacity-40 cursor-pointer"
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
              <div className="space-y-8 max-w-6xl mx-auto">
                {/* Personalized Reasoned Recommendations Shelf (shown ONLY when local listening taste exists) */}
                {(isLoadingRecommendations || recommendedItems.length > 0) && (
                  <section
                    className={`rounded-2xl border p-4 sm:p-5 space-y-4 ${
                      isDark
                        ? 'border-white/12 bg-white/[0.03]'
                        : 'border-slate-200/90 bg-white/85 shadow-sm'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <Icon name="Sparkles" size={16} fluent={false} className="shrink-0 text-cyan-400" />
                          <h2 className="text-base sm:text-lg font-extrabold tracking-tight">
                            {isJa ? 'あなたへのおすすめ' : 'Recommended for You'}
                          </h2>
                        </div>
                        <p className="text-[11px] opacity-65 mt-0.5 leading-snug">
                          {isJa
                            ? 'この端末の再生履歴・お気に入りからローカル算出（外部送信なし）'
                            : 'Computed locally from your listening history & favorites (never uploaded)'}
                        </p>
                      </div>
                      {recommendedItems.length > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            playListFromStart(
                              recommendedItems.map((it) => it.track),
                              false
                            )
                          }
                          className="text-xs font-bold opacity-80 hover:opacity-100 inline-flex items-center gap-1 cursor-pointer shrink-0"
                        >
                          <Icon name="Play" size={12} fluent={false} />
                          <span>{isJa ? 'おすすめを再生' : 'Play Picks'}</span>
                        </button>
                      )}
                    </div>

                    {isLoadingRecommendations && recommendedItems.length === 0 ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                        {Array.from({ length: 3 }).map((_, idx) => (
                          <div
                            key={idx}
                            className={`rounded-xl border p-3 animate-pulse flex items-center gap-3 ${
                              isDark ? 'border-white/10 bg-white/[0.03]' : 'border-slate-200 bg-slate-100/60'
                            }`}
                          >
                            <div className="w-12 h-12 rounded-lg bg-white/15 shrink-0" />
                            <div className="flex-1 space-y-2">
                              <div className="h-3 w-3/4 rounded bg-white/15" />
                              <div className="h-2.5 w-1/2 rounded bg-white/10" />
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                        {recommendedItems.map((item) => {
                          const isCurrent = activeDisplayTrack?.id === item.track.id;
                          return (
                            <button
                              key={item.track.id}
                              type="button"
                              onClick={() =>
                                playTrackDirect(
                                  item.track,
                                  recommendedItems.map((r) => r.track)
                                )
                              }
                              className={`rounded-xl border p-3 text-left transition cursor-pointer flex flex-col gap-2 ${
                                isCurrent
                                  ? isDark
                                    ? 'border-cyan-400/50 bg-cyan-500/12'
                                    : 'border-cyan-500/50 bg-cyan-50'
                                  : isDark
                                  ? 'border-white/10 bg-white/[0.04] hover:bg-white/[0.08]'
                                  : 'border-slate-200 bg-slate-50/80 hover:bg-slate-100'
                              }`}
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <div className="w-12 h-12 rounded-lg overflow-hidden bg-white/10 shrink-0 relative flex items-center justify-center">
                                  {item.track.artworkUrl ? (
                                    <img
                                      src={item.track.artworkUrl}
                                      alt={item.track.title}
                                      className="w-full h-full object-cover"
                                    />
                                  ) : (
                                    <Icon name="Music" size={20} fluent={false} className="opacity-50" />
                                  )}
                                </div>
                                <div className="min-w-0 flex-1">
                                  <div className="text-xs font-bold truncate">{item.track.title}</div>
                                  <div className="text-[11px] opacity-65 truncate mt-0.5">
                                    {item.track.artist}
                                  </div>
                                </div>
                                <Icon
                                  name={isCurrent && audioState.isPlaying ? 'Pause' : 'Play'}
                                  size={14}
                                  fluent={false}
                                  className="shrink-0 opacity-75"
                                />
                              </div>
                              <div
                                className={`text-[11px] leading-snug whitespace-normal break-words rounded-lg px-2 py-1 ${
                                  isDark
                                    ? 'bg-cyan-500/12 text-cyan-200 border border-cyan-400/20'
                                    : 'bg-cyan-50 text-cyan-900 border border-cyan-200'
                                }`}
                              >
                                {isJa ? item.reasonJa : item.reasonEn}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </section>
                )}

                {/* Category Selector Row */}
                <section className="space-y-4">
                  <div className="flex flex-wrap items-end justify-between gap-3">
                    <div>
                      <h2 className="text-2xl sm:text-3xl font-black tracking-tight">
                        {isJa ? 'Browse' : 'Browse'}
                      </h2>
                      <p className="text-xs opacity-60 mt-1">
                        {isJa
                          ? 'おすすめの公式ロスレス楽曲をクリックして再生を開始します'
                          : 'Select any official lossless track to begin playback'}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {DEFAULT_BROWSE_QUERIES.map((cat, idx) => {
                        const active = browseCategoryIdx === idx;
                        return (
                          <button
                            key={cat.query}
                            type="button"
                            onClick={() => setBrowseCategoryIdx(idx)}
                            style={active ? { backgroundColor: accentHex, color: '#fff' } : undefined}
                            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                              active
                                ? 'shadow-sm'
                                : isDark
                                ? 'bg-white/[0.06] text-white/75 hover:bg-white/12'
                                : 'bg-slate-200/75 text-slate-700 hover:bg-slate-200'
                            }`}
                          >
                            {isJa ? cat.labelJa : cat.labelEn}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Recommended Albums / Picks Grid */}
                  {isLoadingBrowse ? (
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-4">
                      {Array.from({ length: 5 }).map((_, i) => (
                        <div
                          key={i}
                          className="rounded-2xl border border-white/10 bg-white/[0.03] p-3 animate-pulse space-y-2.5"
                        >
                          <div className="w-full aspect-square rounded-xl bg-white/10" />
                          <div className="h-3 w-3/4 rounded bg-white/10" />
                          <div className="h-2.5 w-1/2 rounded bg-white/10" />
                        </div>
                      ))}
                    </div>
                  ) : (
                    <>
                      {browseResults.albums.length > 0 && (
                        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-4">
                          {browseResults.albums.slice(0, 5).map((al) => (
                            <button
                              key={al.id}
                              type="button"
                              onClick={() => openAlbumView(al)}
                              className={`rounded-2xl border p-3 text-left transition cursor-pointer group ${subtleCard}`}
                            >
                              <div className="w-full aspect-square rounded-xl overflow-hidden bg-white/10 mb-2.5 relative">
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
                              <div className="mt-1.5">
                                <QualityBadgeChip tier={al.qualityTier} compact />
                              </div>
                            </button>
                          ))}
                        </div>
                      )}

                      {/* Recommended Songs List */}
                      {browseResults.tracks.length > 0 && (
                        <div className="space-y-2 pt-2">
                          <div className="flex items-center justify-between">
                            <h3 className="text-base font-extrabold tracking-tight">
                              {isJa ? 'ピックアップ楽曲' : 'Featured Songs'}
                            </h3>
                            <button
                              type="button"
                              onClick={() => playListFromStart(browseResults.tracks, false)}
                              className="text-xs font-bold opacity-70 hover:opacity-100 inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Icon name="Play" size={12} fluent={false} />
                              <span>{isJa ? 'すべて再生' : 'Play All'}</span>
                            </button>
                          </div>
                          <div className="space-y-1">
                            {browseResults.tracks.slice(0, 8).map((tr, i) =>
                              renderTrackRow(tr, i, browseResults.tracks)
                            )}
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </section>

                {/* Favorite Artists (or Featured Artists Quick Explore) */}
                <section className="space-y-3">
                  <h3 className="text-base font-extrabold tracking-tight">
                    {favoriteArtists.length > 0
                      ? isJa
                        ? 'お気に入りアーティスト'
                        : 'Favorite Artists'
                      : isJa
                      ? '注目のアーティスト'
                      : 'Featured Artists'}
                  </h3>
                  <div className="flex gap-4 overflow-x-auto pb-2">
                    {(favoriteArtists.length > 0 ? favoriteArtists : FEATURED_ARTIST_SEEDS).map(
                      (artist) => (
                        <button
                          key={artist.id}
                          type="button"
                          onClick={() => openArtistView(artist.name)}
                          className="w-28 shrink-0 flex flex-col items-center gap-2 group cursor-pointer"
                        >
                          <div className="w-24 h-24 rounded-full overflow-hidden bg-white/10 ring-1 ring-white/15 group-hover:scale-105 transition flex items-center justify-center">
                            {artist.artworkUrl ? (
                              <img
                                src={artist.artworkUrl}
                                alt={artist.name}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <Icon name="User" size={32} fluent={false} className="opacity-55" />
                            )}
                          </div>
                          <span className="text-xs font-bold truncate max-w-full">{artist.name}</span>
                        </button>
                      )
                    )}
                  </div>
                </section>

                {/* Favorite Songs Quick Section */}
                {favoriteTracks.length > 0 && (
                  <section className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <h3 className="text-base font-extrabold tracking-tight">
                        {isJa ? 'お気に入り楽曲' : 'Favorite Songs'}
                      </h3>
                      <button
                        type="button"
                        onClick={() => playListFromStart(favoriteTracks, false)}
                        className="text-xs font-bold opacity-70 hover:opacity-100 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Icon name="Play" size={12} fluent={false} />
                        <span>{isJa ? 'すべて再生' : 'Play All'}</span>
                      </button>
                    </div>
                    <div className="space-y-1">
                      {favoriteTracks.slice(0, 6).map((tr, i) =>
                        renderTrackRow(tr, i, favoriteTracks)
                      )}
                    </div>
                  </section>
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
                            ? { backgroundColor: accentHex, color: '#020617' }
                            : undefined
                        }
                        className={`px-2.5 py-1 rounded-lg text-[10px] font-bold transition cursor-pointer shrink-0 ${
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
                PAGE 3: LIBRARY (Playlists / Favorite Artists / Favorite Songs / Offline)
               ---------------------------------------------------------------- */}
            {drillView.kind === 'none' && activePage === 'library' && (
              <div className="space-y-6 max-w-6xl mx-auto">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-white/[0.06] border border-white/10">
                    {(
                      [
                        { id: 'playlists', labelJa: 'プレイリスト', labelEn: 'Playlists', count: customPlaylists.length },
                        { id: 'artists', labelJa: 'アーティスト', labelEn: 'Artists', count: favoriteArtists.length },
                        { id: 'songs', labelJa: 'お気に入り曲', labelEn: 'Favorite Songs', count: favoriteTracks.length },
                        { id: 'downloaded', labelJa: 'オフライン保存', labelEn: 'Downloaded', count: downloadedEntries.length },
                      ] as const
                    ).map((t) => {
                      const active = libraryTab === t.id;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => setLibraryTab(t.id)}
                          style={active ? { backgroundColor: accentHex, color: '#fff' } : undefined}
                          className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                            active ? 'shadow-sm' : 'opacity-70 hover:opacity-100'
                          }`}
                        >
                          {isJa ? t.labelJa : t.labelEn}{' '}
                          <span className="font-mono text-[10px] opacity-75">({t.count})</span>
                        </button>
                      );
                    })}
                  </div>

                  {libraryTab === 'playlists' && (
                    <button
                      type="button"
                      onClick={() => setNewPlaylistModalOpen(true)}
                      style={{ backgroundColor: accentHex }}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-white shadow cursor-pointer"
                    >
                      <Icon name="Plus" size={14} fluent={false} />
                      <span>{isJa ? 'プレイリストを作成' : 'New Playlist'}</span>
                    </button>
                  )}
                </div>

                {/* Library Tab: Playlists */}
                {libraryTab === 'playlists' && (
                  customPlaylists.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-white/15 p-12 text-center space-y-3">
                      <Icon name="ListMusic" size={32} fluent={false} className="mx-auto opacity-40" />
                      <div className="text-sm font-semibold opacity-70">
                        {isJa ? 'カスタムプレイリストはまだありません' : 'No custom playlists yet'}
                      </div>
                      <button
                        type="button"
                        onClick={() => setNewPlaylistModalOpen(true)}
                        style={{ backgroundColor: accentHex }}
                        className="px-4 py-2 rounded-xl text-xs font-bold text-white cursor-pointer"
                      >
                        {isJa ? '最初のプレイリストを作成' : 'Create First Playlist'}
                      </button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                      {customPlaylists.map((pl) => {
                        const cover = pl.tracks.find((t) => t.artworkUrl)?.artworkUrl;
                        return (
                          <div
                            key={pl.id}
                            className={`rounded-2xl border p-4 flex items-center gap-4 transition ${subtleCard}`}
                          >
                            <button
                              type="button"
                              onClick={() => setDrillView({ kind: 'playlist', playlistId: pl.id })}
                              className="w-16 h-16 rounded-xl overflow-hidden bg-white/10 shrink-0 flex items-center justify-center cursor-pointer"
                            >
                              {cover ? (
                                <img src={cover} alt={pl.name} className="w-full h-full object-cover" />
                              ) : (
                                <Icon name="ListMusic" size={24} fluent={false} className="opacity-50" />
                              )}
                            </button>

                            <div className="min-w-0 flex-1 space-y-1">
                              {renamingPlaylistId === pl.id ? (
                                <div className="flex items-center gap-1">
                                  <input
                                    type="text"
                                    value={renamePlaylistDraft}
                                    onChange={(e) => setRenamePlaylistDraft(e.target.value)}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter' && renamePlaylistDraft.trim()) {
                                        setCustomPlaylists((prev) =>
                                          prev.map((p) =>
                                            p.id === pl.id
                                              ? { ...p, name: renamePlaylistDraft.trim() }
                                              : p
                                          )
                                        );
                                        setRenamingPlaylistId(null);
                                      }
                                    }}
                                    autoFocus
                                    className="bg-black/40 border border-white/25 rounded px-2 py-0.5 text-xs outline-none w-full"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (renamePlaylistDraft.trim()) {
                                        setCustomPlaylists((prev) =>
                                          prev.map((p) =>
                                            p.id === pl.id
                                              ? { ...p, name: renamePlaylistDraft.trim() }
                                              : p
                                          )
                                        );
                                      }
                                      setRenamingPlaylistId(null);
                                    }}
                                    className="p-1 rounded bg-white text-slate-950 cursor-pointer"
                                  >
                                    <Icon name="Check" size={11} fluent={false} />
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setDrillView({ kind: 'playlist', playlistId: pl.id })}
                                  className="text-sm font-bold truncate block text-left hover:underline cursor-pointer w-full"
                                >
                                  {pl.name}
                                </button>
                              )}
                              <div className="text-xs opacity-60 font-mono tabular-nums">
                                {pl.tracks.length} {isJa ? '曲' : 'songs'}
                              </div>
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  setRenamingPlaylistId(pl.id);
                                  setRenamePlaylistDraft(pl.name);
                                }}
                                title={isJa ? '名前を変更' : 'Rename'}
                                className="p-1.5 rounded-lg opacity-60 hover:opacity-100 hover:bg-white/10 cursor-pointer"
                              >
                                <Icon name="PenTool" size={13} fluent={false} />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setCustomPlaylists((prev) => prev.filter((p) => p.id !== pl.id))
                                }
                                title={isJa ? '削除' : 'Delete'}
                                className="p-1.5 rounded-lg opacity-60 hover:opacity-100 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                              >
                                <Icon name="Trash2" size={13} fluent={false} />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )
                )}

                {/* Library Tab: Favorite Artists */}
                {libraryTab === 'artists' && (
                  favoriteArtists.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-white/15 p-12 text-center text-sm opacity-60">
                      {isJa
                        ? 'お気に入りアーティストはまだ登録されていません'
                        : 'No favorite artists yet'}
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-4">
                      {favoriteArtists.map((artist) => (
                        <div
                          key={artist.id}
                          className={`rounded-2xl border p-4 flex flex-col items-center gap-2.5 text-center relative ${subtleCard}`}
                        >
                          <button
                            type="button"
                            onClick={() => openArtistView(artist.name)}
                            className="w-24 h-24 rounded-full overflow-hidden bg-white/10 ring-1 ring-white/15 flex items-center justify-center cursor-pointer"
                          >
                            {artist.artworkUrl ? (
                              <img
                                src={artist.artworkUrl}
                                alt={artist.name}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <Icon name="User" size={32} fluent={false} className="opacity-50" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => openArtistView(artist.name)}
                            className="text-xs font-bold truncate max-w-full hover:underline cursor-pointer"
                          >
                            {artist.name}
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleFavoriteArtist(artist)}
                            className="text-[11px] text-rose-400 hover:underline cursor-pointer"
                          >
                            {isJa ? '登録解除' : 'Unfollow'}
                          </button>
                        </div>
                      ))}
                    </div>
                  )
                )}

                {/* Library Tab: Favorite Songs */}
                {libraryTab === 'songs' && (
                  favoriteTracks.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-white/15 p-12 text-center text-sm opacity-60">
                      {isJa ? 'お気に入り楽曲はまだありません' : 'No favorite songs yet'}
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => playListFromStart(favoriteTracks, false)}
                          style={{ backgroundColor: accentHex }}
                          className="inline-flex items-center gap-2 px-4 py-2 rounded-full text-xs font-bold text-white cursor-pointer"
                        >
                          <Icon name="Play" size={13} fluent={false} />
                          <span>{isJa ? 'すべて再生' : 'Play All'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => playListFromStart(favoriteTracks, true)}
                          className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/10 hover:bg-white/20 text-xs font-bold cursor-pointer"
                        >
                          <Icon name="Shuffle" size={13} fluent={false} />
                          <span>{isJa ? 'シャッフル' : 'Shuffle'}</span>
                        </button>
                      </div>
                      <div className="space-y-1">
                        {favoriteTracks.map((tr, i) => renderTrackRow(tr, i, favoriteTracks))}
                      </div>
                    </div>
                  )
                )}

                {/* Library Tab: Downloaded / Offline */}
                {libraryTab === 'downloaded' && (
                  downloadedEntries.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-white/15 p-12 text-center text-sm opacity-60">
                      {isJa
                        ? 'オフライン保存済みの楽曲はありません。各楽曲メニューの「ダウンロード」から保存できます。'
                        : 'No offline downloaded tracks yet. Use "Download" from any song menu.'}
                    </div>
                  ) : (
                    <div className="space-y-1">
                      {downloadedEntries.map((entry, i) =>
                        renderTrackRow(
                          entry.track,
                          i,
                          downloadedEntries.map((d) => d.track),
                          {
                            onRemoveFromList: () =>
                              setDownloadedEntries((prev) =>
                                prev.filter((d) => d.track.id !== entry.track.id)
                              ),
                          }
                        )
                      )}
                    </div>
                  )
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
                        className="w-10 h-10 rounded-xl flex items-center justify-center text-white"
                        style={{ backgroundColor: accentHex }}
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
                        style={{ backgroundColor: accentHex }}
                        className="w-full py-2.5 px-4 rounded-xl text-xs font-bold text-white flex items-center justify-center gap-2 hover:brightness-110 transition cursor-pointer"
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
            history={playHistory}
            onPlayTrack={(tr) => playTrackDirect(tr)}
            onRemovePriority={(idx) => setPriorityQueue((q) => q.filter((_, i) => i !== idx))}
            onRemoveUpNext={(idx) => setUpNextQueue((q) => q.filter((_, i) => i !== idx))}
            onMovePriority={(from, to) => setPriorityQueue((q) => reorderList(q, from, to))}
            onMoveUpNext={(from, to) => setUpNextQueue((q) => reorderList(q, from, to))}
            onClearQueue={() => {
              setPriorityQueue([]);
              setUpNextQueue([]);
            }}
            onClearHistory={() => setPlayHistory([])}
          />
        </main>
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
              className="px-4 py-1 text-[11px] font-bold text-white flex items-center justify-between"
              style={{ backgroundColor: accentHex }}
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
                  <div className="font-semibold text-[11px] sm:text-xs leading-snug text-rose-50">
                    {isJa
                      ? audioState.playbackFailure.messageJa
                      : audioState.playbackFailure.messageEn}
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
                onClick={() => setLyricsOpen(true)}
                title={isJa ? 'フルスクリーン歌詞を開く' : 'Open Fullscreen Lyrics'}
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
                  {/* Compact Icon-First Active Playback Source Button (3-Axis Official Verification) */}
                  <button
                    type="button"
                    onClick={() => togglePopover('source')}
                    title={
                      audioState.playbackFailure
                        ? isJa
                          ? '公式未検出 — クリックして詳細・再試行'
                          : 'Unverified — click for details & retry'
                        : audioState.activeStreamInfo
                        ? `${audioState.activeStreamInfo.sourceLabel} · ${audioState.activeStreamInfo.codec}`
                        : isJa
                        ? '再生ソース・公式3軸照合の詳細'
                        : 'Playback source & official verification details'
                    }
                    aria-label={isJa ? '再生ソース詳細' : 'Playback source details'}
                    className={`inline-flex items-center justify-center w-6 h-6 rounded-md border transition cursor-pointer shrink-0 ${
                      audioState.playbackFailure
                        ? isDark
                          ? 'border-rose-400/40 bg-rose-500/15 text-rose-300 hover:bg-rose-500/25'
                          : 'border-rose-500/40 bg-rose-50 text-rose-700 hover:bg-rose-100'
                        : audioState.activeStreamInfo
                        ? isDark
                          ? 'border-emerald-400/35 bg-emerald-500/12 text-emerald-300 hover:bg-emerald-500/20'
                          : 'border-emerald-600/35 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                        : isDark
                        ? 'border-white/15 bg-white/[0.06] text-white/75 hover:bg-white/12'
                        : 'border-slate-300 bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    <MaterialSymbol
                      name={
                        audioState.playbackFailure
                          ? 'warning'
                          : audioState.isBuffering
                          ? 'sync'
                          : 'verified'
                      }
                      size={14}
                      className={audioState.isBuffering && !audioState.playbackFailure ? 'animate-spin' : ''}
                    />
                  </button>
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
                  onClick={handlePrevTrack}
                  title={isJa ? '前の曲' : 'Previous'}
                  aria-label={isJa ? '前の曲' : 'Previous'}
                  className="p-1.5 rounded-lg opacity-80 hover:opacity-100 transition cursor-pointer"
                >
                  <MaterialSymbol name="skip_previous" size={21} filled />
                </button>

                <button
                  type="button"
                  onClick={handleTogglePlay}
                  title={barPlaying ? (isJa ? '一時停止' : 'Pause') : isJa ? '再生' : 'Play'}
                  aria-label={barPlaying ? (isJa ? '一時停止' : 'Pause') : isJa ? '再生' : 'Play'}
                  style={{ backgroundColor: accentHex }}
                  className="w-9 h-9 rounded-full text-white flex items-center justify-center shadow-md hover:scale-105 transition cursor-pointer"
                >
                  {audioState.isBuffering && !isRemoteMode ? (
                    <MaterialSymbol name="sync" size={19} className="animate-spin" />
                  ) : (
                    <MaterialSymbol name={barPlaying ? 'pause' : 'play_arrow'} size={20} filled />
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleNextTrack}
                  title={isJa ? '次の曲' : 'Next'}
                  aria-label={isJa ? '次の曲' : 'Next'}
                  className="p-1.5 rounded-lg opacity-80 hover:opacity-100 transition cursor-pointer"
                >
                  <MaterialSymbol name="skip_next" size={21} filled />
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
              {/* 1. Lyrics Fullscreen */}
              <button
                type="button"
                onClick={() => setLyricsOpen((v) => !v)}
                title={isJa ? 'リアルタイム歌詞' : 'Realtime Lyrics'}
                aria-label={isJa ? 'リアルタイム歌詞' : 'Realtime Lyrics'}
                style={lyricsOpen ? { color: accentHex } : undefined}
                className="w-8 h-8 rounded-lg hover:bg-white/10 flex items-center justify-center transition cursor-pointer opacity-80 hover:opacity-100"
              >
                <MaterialSymbol name="lyrics" size={19} />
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
      {popovers.source && (
        <div className="absolute bottom-20 left-4 z-50">
          <SourceVerificationPopover
            isOpen={popovers.source}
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

      {popovers.quality && (
        <div className="absolute bottom-20 left-4 z-50">
          <AudioQualityDiagnosticsPopover
            isOpen={popovers.quality}
            onClose={closeAllPopovers}
            isJa={isJa}
            accentHex={accentHex}
          />
        </div>
      )}

      {popovers.connect && (
        <div className="absolute bottom-20 right-4 z-50">
          <GlassiumConnectPopover
            isOpen={popovers.connect}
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

      {popovers.eq && (
        <div className="absolute inset-x-4 bottom-20 top-14 z-50 flex items-end justify-end pointer-events-none">
          <div className="pointer-events-auto w-full max-w-3xl max-h-full overflow-y-auto rounded-2xl border border-white/15 bg-zinc-950/94 backdrop-blur-2xl shadow-2xl p-4">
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

          {/* Auto-Hide Sidebar on Search Toggle */}
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-xs font-semibold">
                {isJa ? '検索時にサイドバーを自動で隠す' : 'Auto-hide sidebar on search'}
              </div>
              <div className="text-[10px] text-white/50">
                {isJa ? '検索フォーカス時に閲覧領域を最大化' : 'Maximize canvas when searching'}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setAutoHideSidebarOnSearch((v) => !v)}
              style={autoHideSidebarOnSearch ? { backgroundColor: accentHex } : undefined}
              className={`px-2.5 py-1 rounded-lg text-[10px] font-bold transition cursor-pointer shrink-0 ${
                autoHideSidebarOnSearch ? 'text-slate-950' : 'bg-white/10 text-white/70'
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
                    style={active ? { backgroundColor: accentHex } : undefined}
                    className={`py-1.5 rounded-lg text-[10px] font-bold transition cursor-pointer ${
                      active ? 'text-slate-950' : 'bg-white/[0.07] text-white/75 hover:bg-white/15'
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
                    style={active ? { backgroundColor: accentHex } : undefined}
                    className={`py-1.5 rounded-lg text-[10px] font-bold transition cursor-pointer ${
                      active ? 'text-slate-950' : 'bg-white/[0.07] text-white/75 hover:bg-white/15'
                    }`}
                  >
                    {isJa ? p.labelJa : p.labelEn}
                  </button>
                );
              })}
            </div>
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
              style={musicSettings.strictOfficialOnly ? { backgroundColor: accentHex } : undefined}
              className={`px-2.5 py-1 rounded-lg text-[10px] font-bold transition cursor-pointer shrink-0 ${
                musicSettings.strictOfficialOnly ? 'text-slate-950' : 'bg-white/10 text-white/70'
              }`}
            >
              {musicSettings.strictOfficialOnly ? 'ON' : 'OFF'}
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
                style={musicSettings.tasteRerankEnabled ? { backgroundColor: accentHex } : undefined}
                className={`px-2.5 py-1 rounded-lg text-[10px] font-bold transition cursor-pointer shrink-0 ${
                  musicSettings.tasteRerankEnabled ? 'text-slate-950' : 'bg-white/10 text-white/70'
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
                style={musicSettings.tasteCloudSyncOptIn ? { backgroundColor: accentHex } : undefined}
                className={`px-2.5 py-1 rounded-lg text-[10px] font-bold transition cursor-pointer shrink-0 ${
                  musicSettings.tasteCloudSyncOptIn ? 'text-slate-950' : 'bg-white/10 text-white/70'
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
          GLASSMORPHISM SONG CONTEXT MENU (...)
         ==================================================================== */}
      {contextMenu && (
        <div
          style={{ left: contextMenu.x, top: contextMenu.y }}
          onClick={(e) => e.stopPropagation()}
          className="fixed z-[90] w-52 rounded-2xl border border-white/15 bg-zinc-950/92 backdrop-blur-2xl shadow-2xl p-1.5 text-xs text-white space-y-0.5"
        >
          <button
            type="button"
            onClick={() => {
              handlePlayNext(contextMenu.track);
              setContextMenu(null);
            }}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-white/10 text-left cursor-pointer"
          >
            <Icon name="Play" size={13} fluent={false} />
            <span>{isJa ? '次に再生' : 'Play Next'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              handleAddToQueue(contextMenu.track);
              setContextMenu(null);
            }}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-white/10 text-left cursor-pointer"
          >
            <Icon name="ListMusic" size={13} fluent={false} />
            <span>{isJa ? 'キューに追加' : 'Add to Queue'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setPlaylistPickerTrack(contextMenu.track);
              setContextMenu(null);
            }}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-white/10 text-left cursor-pointer"
          >
            <Icon name="Plus" size={13} fluent={false} />
            <span>{isJa ? 'プレイリストに追加' : 'Add to Playlist'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              void handleSaveOfflineAndDownload(contextMenu.track);
              setContextMenu(null);
            }}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-white/10 text-left cursor-pointer"
          >
            <Icon name="Download" size={13} fluent={false} />
            <span>{isJa ? 'ダウンロード / オフライン保存' : 'Download / Save Offline'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              toggleFavoriteTrack(contextMenu.track);
              setContextMenu(null);
            }}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-white/10 text-left cursor-pointer"
          >
            <Icon name="Heart" size={13} fluent={false} />
            <span>
              {favoriteTrackIdSet.has(contextMenu.track.id)
                ? isJa
                  ? 'お気に入り解除'
                  : 'Remove Favorite'
                : isJa
                ? 'お気に入り登録'
                : 'Add to Favorites'}
            </span>
          </button>

          <div className="my-1 border-t border-white/10" />

          <button
            type="button"
            onClick={() => {
              openAlbumView({
                id: `album-from-${contextMenu.track.id}`,
                title: contextMenu.track.album || contextMenu.track.title,
                artist: contextMenu.track.artist,
                artworkUrl: contextMenu.track.artworkUrl,
                year: contextMenu.track.year || 2024,
                releaseType: 'Album',
                qualityTier: deriveTrackQualityTier(contextMenu.track).tier,
              });
              setContextMenu(null);
            }}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-white/10 text-left cursor-pointer"
          >
            <Icon name="Disc" size={13} fluent={false} />
            <span>{isJa ? 'アルバムへ' : 'Go to Album'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              openArtistView(contextMenu.track.artist);
              setContextMenu(null);
            }}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-white/10 text-left cursor-pointer"
          >
            <Icon name="User" size={13} fluent={false} />
            <span>{isJa ? 'アーティストへ' : 'Go to Artist'}</span>
          </button>
        </div>
      )}

      {/* ====================================================================
          MODALS: ADD TO PLAYLIST PICKER & CREATE NEW PLAYLIST
         ==================================================================== */}
      {playlistPickerTrack && (
        <div
          onClick={() => setPlaylistPickerTrack(null)}
          className="absolute inset-0 z-[80] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl border border-white/15 bg-zinc-950/95 p-5 space-y-4 text-white shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">
                {isJa ? 'プレイリストに追加' : 'Add to Playlist'}
              </h3>
              <button
                type="button"
                onClick={() => setPlaylistPickerTrack(null)}
                className="p-1 rounded-lg text-white/60 hover:text-white cursor-pointer"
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
                  className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl bg-white/[0.06] hover:bg-white/12 text-xs font-semibold cursor-pointer"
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
                style={{ backgroundColor: accentHex }}
                className="px-3.5 py-2 rounded-xl text-xs font-bold text-white cursor-pointer shrink-0"
              >
                {isJa ? '作成して追加' : 'Create'}
              </button>
            </div>
          </div>
        </div>
      )}

      {newPlaylistModalOpen && (
        <div
          onClick={() => setNewPlaylistModalOpen(false)}
          className="absolute inset-0 z-[80] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl border border-white/15 bg-zinc-950/95 p-5 space-y-4 text-white shadow-2xl"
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
                className="px-4 py-2 rounded-xl bg-white/10 text-xs font-semibold cursor-pointer"
              >
                {isJa ? 'キャンセル' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={() => handleCreatePlaylist(newPlaylistName)}
                style={{ backgroundColor: accentHex }}
                className="px-4 py-2 rounded-xl text-xs font-bold text-white cursor-pointer"
              >
                {isJa ? '作成' : 'Create'}
              </button>
            </div>
          </div>
        </div>
      )}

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
      />

      {/* Subtle Floating Toast Feedback */}
      {toastMessage && (
        <div className="pointer-events-none absolute top-16 left-1/2 -translate-x-1/2 z-[95] px-4 py-2 rounded-full bg-zinc-950/90 border border-white/15 text-xs font-semibold text-white shadow-xl backdrop-blur-xl max-w-[90%] truncate">
          {toastMessage}
        </div>
      )}
    </div>
  );
}
