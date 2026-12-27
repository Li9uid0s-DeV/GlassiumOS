import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { soundService } from '../soundService';
import { useOS } from '../OSContext';
import { FluentAppIcon } from '../FluentAppIcon';
import { Icon } from '../Icon';
import { backendFetch, resolveBackendUrl } from '../backendConfig';
import {
  GLASSBLOX_FAVORITES_STORAGE_KEY,
  GLASSBLOX_RECENT_STORAGE_KEY,
  purgeLegacyGlassbloxSessions,
  wasLegacyGlassbloxPurgedThisSession,
} from '../pinSecurity';
import { GlassBloxTglscModal } from '../glassblox/GlassBloxTglscModal';
import { type GlassBloxLaunchMode } from '../glassblox/tglscLauncher';
import {
  type SessionMetadata,
  type SessionPersistMode,
  SESSION_SECURITY_NOTICES,
  getRobloxSessionMetadata,
  storeRobloxSession,
  purgeAllRobloxSessions,
} from '../glassblox/sessionVault';

interface RobloxGameItem {
  universeId: number;
  placeId: number;
  name: string;
  creatorName: string;
  playing: number;
  visits: number;
  upVotes?: number;
  downVotes?: number;
  likeRatio?: number;
  favoritedCount?: number;
  maxPlayers?: number;
  thumbnailUrl?: string;
  bannerUrl?: string;
  genre?: string;
  description?: string;
}

/**
 * Minimal local persistence shape: stores ONLY public placeId, title, and thumbnail URL.
 * Authentication data, cookies, or session tokens are never stored.
 */
interface SavedGameRef {
  placeId: number;
  name: string;
  thumbnailUrl?: string;
}

type CatalogSource = 'live' | 'fallback';

type EnvCompatibilityStatus = 'likely-supported' | 'ios' | 'chromebook' | 'non-chrome' | 'unknown';

interface EnvCompatibilityInfo {
  status: EnvCompatibilityStatus;
  labelJa: string;
  labelEn: string;
  isLikelyUnsupported: boolean;
}

const FAVORITES_STORAGE_KEY = GLASSBLOX_FAVORITES_STORAGE_KEY;
const RECENT_STORAGE_KEY = GLASSBLOX_RECENT_STORAGE_KEY;
const LAUNCH_MODE_STORAGE_KEY = 'glassblox_launch_mode_v1';
const TGLSC_RISK_ACK_STORAGE_KEY = 'glassblox_tglsc_risk_ack_v1';
const SESSION_PERSIST_PREF_KEY = 'glassblox_vault_mode_v1';
const MAX_RECENT_ITEMS = 12;

function readRiskAck(): boolean {
  try {
    return localStorage.getItem(TGLSC_RISK_ACK_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

function readLaunchMode(): GlassBloxLaunchMode {
  try {
    if (localStorage.getItem(LAUNCH_MODE_STORAGE_KEY) === 'tglsc-proxy' && readRiskAck()) {
      return 'tglsc-proxy';
    }
  } catch {
    // ignore storage errors
  }
  return 'official';
}

function readSessionPersistPref(): SessionPersistMode {
  try {
    return localStorage.getItem(SESSION_PERSIST_PREF_KEY) === 'encrypted-local'
      ? 'encrypted-local'
      : 'memory';
  } catch {
    return 'memory';
  }
}

const CURATED_ROBLOX_EXPERIENCES: RobloxGameItem[] = [
  {
    universeId: 994732206,
    placeId: 2753915549,
    name: 'Blox Fruits',
    creatorName: 'Gamer Robot Inc',
    playing: 420000,
    visits: 38000000000,
    upVotes: 4850000,
    downVotes: 420000,
    likeRatio: 92,
    favoritedCount: 14200000,
    maxPlayers: 12,
    thumbnailUrl: 'https://www.roblox.com/asset-thumbnail/image?assetId=2753915549&width=512&height=512&format=Png',
    genre: 'Adventure',
    description: 'Master swords and Blox Fruits while sailing across islands and fighting bosses.',
  },
  {
    universeId: 1686885941,
    placeId: 4924922222,
    name: 'Brookhaven RP',
    creatorName: 'Wolfpaq',
    playing: 510000,
    visits: 52000000000,
    upVotes: 5120000,
    downVotes: 760000,
    likeRatio: 87,
    favoritedCount: 19800000,
    maxPlayers: 22,
    thumbnailUrl: 'https://www.roblox.com/asset-thumbnail/image?assetId=4924922222&width=512&height=512&format=Png',
    genre: 'Town & City',
    description: 'Own houses, drive vehicles, and roleplay with other players in Brookhaven.',
  },
  {
    universeId: 47545,
    placeId: 189707,
    name: 'Natural Disaster Survival',
    creatorName: 'Stickmasterluke',
    playing: 28000,
    visits: 3400000000,
    upVotes: 1620000,
    downVotes: 160000,
    likeRatio: 91,
    favoritedCount: 5400000,
    maxPlayers: 30,
    thumbnailUrl: 'https://www.roblox.com/asset-thumbnail/image?assetId=189707&width=512&height=512&format=Png',
    genre: 'Survival',
    description: 'Survive dynamic disasters across rotating island maps.',
  },
  {
    universeId: 66654135,
    placeId: 142823291,
    name: 'Murder Mystery 2',
    creatorName: 'Nikilis',
    playing: 135000,
    visits: 16500000000,
    upVotes: 3890000,
    downVotes: 410000,
    likeRatio: 90,
    favoritedCount: 15100000,
    maxPlayers: 12,
    thumbnailUrl: 'https://www.roblox.com/asset-thumbnail/image?assetId=142823291&width=512&height=512&format=Png',
    genre: 'Mystery',
    description: 'Play as Innocent, Sheriff, or Murderer in fast round-based matches.',
  },
  {
    universeId: 703124385,
    placeId: 1962086868,
    name: 'Tower of Hell',
    creatorName: 'YXCeptional Studios',
    playing: 42000,
    visits: 23000000000,
    upVotes: 2940000,
    downVotes: 510000,
    likeRatio: 85,
    favoritedCount: 11200000,
    maxPlayers: 20,
    thumbnailUrl: 'https://www.roblox.com/asset-thumbnail/image?assetId=1962086868&width=512&height=512&format=Png',
    genre: 'Obby',
    description: 'Climb procedurally generated obstacle towers before the timer expires.',
  },
  {
    universeId: 111958650,
    placeId: 286090429,
    name: 'Arsenal',
    creatorName: 'ROLVe Community',
    playing: 19000,
    visits: 5800000000,
    upVotes: 2560000,
    downVotes: 230000,
    likeRatio: 92,
    favoritedCount: 7900000,
    maxPlayers: 16,
    thumbnailUrl: 'https://www.roblox.com/asset-thumbnail/image?assetId=286090429&width=512&height=512&format=Png',
    genre: 'FPS',
    description: 'Cycle through weapons on every elimination in arena deathmatches.',
  },
];

const CATEGORIES: { id: string; labelJa: string; labelEn: string; query: string }[] = [
  { id: 'Popular', labelJa: '人気', labelEn: 'Popular', query: '' },
  { id: 'Action', labelJa: 'アクション', labelEn: 'Action', query: 'Action' },
  { id: 'Obby', labelJa: 'Obby', labelEn: 'Obby', query: 'Obby' },
  { id: 'RPG', labelJa: 'RPG', labelEn: 'RPG', query: 'RPG' },
  { id: 'Simulator', labelJa: 'シミュレーター', labelEn: 'Simulator', query: 'Simulator' },
  { id: 'Horror', labelJa: 'ホラー', labelEn: 'Horror', query: 'Horror' },
  { id: 'Recent', labelJa: '最近開いた', labelEn: 'Recent', query: '__recent__' },
  { id: 'Favorites', labelJa: 'お気に入り', labelEn: 'Favorites', query: '__favorites__' },
];

// Legacy session/cookie cleanup is performed on OS startup in OSContext via
// `purgeLegacyGlassbloxSessions()` from `../pinSecurity` and re-checked on mount.

function sanitizeSavedGameRef(item: unknown): SavedGameRef | null {
  if (!item || typeof item !== 'object') return null;
  const obj = item as Record<string, unknown>;
  const rawPlaceId = Number(obj.placeId);
  if (!Number.isFinite(rawPlaceId) || rawPlaceId <= 0) return null;
  const placeId = Math.floor(rawPlaceId);
  const name =
    typeof obj.name === 'string' && obj.name.trim().length > 0
      ? obj.name.trim().slice(0, 120)
      : `Experience #${placeId}`;
  const thumbnailUrl =
    typeof obj.thumbnailUrl === 'string' && /^https?:\/\//i.test(obj.thumbnailUrl)
      ? obj.thumbnailUrl
      : undefined;
  return thumbnailUrl ? { placeId, name, thumbnailUrl } : { placeId, name };
}

function loadSavedRefs(storageKey: string, limit?: number): SavedGameRef[] {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<number>();
    const cleaned: SavedGameRef[] = [];
    for (const entry of parsed) {
      const sanitized = sanitizeSavedGameRef(entry);
      if (!sanitized || seen.has(sanitized.placeId)) continue;
      seen.add(sanitized.placeId);
      cleaned.push(sanitized);
      if (limit && cleaned.length >= limit) break;
    }
    // Re-persist sanitized structure immediately to strip any legacy extra fields
    localStorage.setItem(storageKey, JSON.stringify(cleaned));
    return cleaned;
  } catch {
    return [];
  }
}

function toSavedGameRef(game: Pick<RobloxGameItem, 'placeId' | 'name' | 'thumbnailUrl'>): SavedGameRef {
  const safePlaceId = Math.floor(Number(game.placeId));
  const safeName = game.name.trim() || `Experience #${safePlaceId}`;
  const thumb =
    game.thumbnailUrl && /^https?:\/\//i.test(game.thumbnailUrl)
      ? game.thumbnailUrl
      : undefined;
  return thumb ? { placeId: safePlaceId, name: safeName, thumbnailUrl: thumb } : { placeId: safePlaceId, name: safeName };
}

/**
 * Official Roblox Web Play launch URL.
 *
 * NOTE on iframe embedding:
 * GlassBlox intentionally opens the official Roblox game page in a new browser tab by default.
 * Whether Roblox's game detail / Web Play pages allow iframe embedding is currently unverified.
 * Any future attempt to embed Web Play inside an iframe MUST first verify that Roblox does not
 * block framing via X-Frame-Options or Content-Security-Policy (frame-ancestors), and must
 * automatically fall back to opening in a new tab whenever framing is blocked.
 */
function getOfficialRobloxGameUrl(placeId: number): string {
  const safeId = Math.max(0, Math.floor(Number(placeId) || 0));
  return `https://www.roblox.com/games/${encodeURIComponent(String(safeId))}`;
}

/**
 * Heuristic environment check for official Roblox Web Play (Chrome on Windows / macOS / Android).
 * User-Agent detection is only an approximation; UI copy deliberately avoids absolute claims.
 */
function detectWebPlayEnvironment(): EnvCompatibilityInfo {
  if (typeof navigator === 'undefined') {
    return {
      status: 'unknown',
      labelJa: 'お使いのブラウザ',
      labelEn: 'your browser',
      isLikelyUnsupported: false,
    };
  }
  const ua = navigator.userAgent || '';
  const platform = navigator.platform || '';
  const maxTouchPoints = typeof navigator.maxTouchPoints === 'number' ? navigator.maxTouchPoints : 0;

  // iPhone / iPad / iPod (including iPadOS desktop-class UA)
  const isIOS =
    /iPhone|iPad|iPod/i.test(ua) ||
    (/Macintosh/i.test(platform) && maxTouchPoints > 1);
  if (isIOS) {
    return {
      status: 'ios',
      labelJa: 'iPhone / iPad (iOS / iPadOS)',
      labelEn: 'iPhone / iPad (iOS / iPadOS)',
      isLikelyUnsupported: true,
    };
  }

  // Chromebook (ChromeOS)
  if (/\bCrOS\b/i.test(ua)) {
    return {
      status: 'chromebook',
      labelJa: 'Chromebook (ChromeOS)',
      labelEn: 'Chromebook (ChromeOS)',
      isLikelyUnsupported: true,
    };
  }

  // Detect common non-Chrome browsers
  const isEdge = /\bEdgA?\/|\bEdge\//i.test(ua);
  const isFirefox = /\bFirefox\/|\bFxiOS\//i.test(ua);
  const isOpera = /\bOPR\/|\bOpera/i.test(ua);
  const isSamsung = /\bSamsungBrowser\//i.test(ua);
  const isSafariOnly = /\bSafari\//i.test(ua) && !/\bChrome\/|\bChromium\//i.test(ua);
  const hasChrome = /\bChrome\//i.test(ua) && !isEdge && !isOpera && !isSamsung;

  if (isSafariOnly) {
    return {
      status: 'non-chrome',
      labelJa: 'Safari（Chrome以外のブラウザ）',
      labelEn: 'Safari (non-Chrome browser)',
      isLikelyUnsupported: true,
    };
  }
  if (isFirefox) {
    return {
      status: 'non-chrome',
      labelJa: 'Firefox（Chrome以外のブラウザ）',
      labelEn: 'Firefox (non-Chrome browser)',
      isLikelyUnsupported: true,
    };
  }
  if (isEdge) {
    return {
      status: 'non-chrome',
      labelJa: 'Microsoft Edge（Chrome以外のブラウザ）',
      labelEn: 'Microsoft Edge (non-Chrome browser)',
      isLikelyUnsupported: true,
    };
  }
  if (isOpera || isSamsung || !hasChrome) {
    return {
      status: 'non-chrome',
      labelJa: 'Chrome以外のブラウザ',
      labelEn: 'a non-Chrome browser',
      isLikelyUnsupported: true,
    };
  }

  const isSupportedOS = /Windows|Macintosh|Mac OS X|Android/i.test(ua);
  if (!isSupportedOS) {
    return {
      status: 'non-chrome',
      labelJa: '対象外OSの可能性（Linux等）',
      labelEn: 'a potentially unsupported OS',
      isLikelyUnsupported: true,
    };
  }

  return {
    status: 'likely-supported',
    labelJa: 'Chrome（Windows / macOS / Android）',
    labelEn: 'Chrome (Windows / macOS / Android)',
    isLikelyUnsupported: false,
  };
}

function formatCompactCount(value?: number): string {
  if (!value || value <= 0) return '—';
  if (value >= 1e9) return `${(value / 1e9).toFixed(1)}B`;
  if (value >= 1e6) return `${(value / 1e6).toFixed(1)}M`;
  if (value >= 1e3) return `${(value / 1e3).toFixed(1)}K`;
  return value.toLocaleString();
}

function getLikeRatio(game: RobloxGameItem): number | null {
  if (typeof game.likeRatio === 'number' && game.likeRatio >= 0) {
    return Math.min(100, Math.max(0, Math.round(game.likeRatio)));
  }
  const up = game.upVotes ?? 0;
  const down = game.downVotes ?? 0;
  const total = up + down;
  if (total > 0) return Math.round((up / total) * 100);
  return null;
}

function GameArtwork({
  game,
  kind = 'icon',
  className = '',
}: {
  game: RobloxGameItem;
  kind?: 'icon' | 'media';
  className?: string;
}) {
  const primaryDirect =
    kind === 'media'
      ? game.bannerUrl || game.thumbnailUrl || ''
      : game.thumbnailUrl || game.bannerUrl || '';
  const proxySrc = resolveBackendUrl(
    `/api/roblox/thumb?universeId=${encodeURIComponent(String(game.universeId || 0))}&placeId=${encodeURIComponent(String(game.placeId))}&kind=${kind}`
  );
  const secondaryDirect = `https://www.roblox.com/asset-thumbnail/image?assetId=${encodeURIComponent(String(game.placeId))}&width=512&height=512&format=Png`;

  const candidates = Array.from(
    new Set([proxySrc, primaryDirect, secondaryDirect].filter((u) => Boolean(u)))
  );

  const [step, setStep] = useState(0);

  useEffect(() => {
    setStep(0);
  }, [game.placeId, game.universeId, game.thumbnailUrl, game.bannerUrl, kind]);

  const currentSrc = candidates[step];

  if (!currentSrc) {
    return (
      <div
        className={`flex items-center justify-center bg-gradient-to-br from-slate-800 via-slate-900 to-indigo-950 text-white/85 font-bold select-none ${className}`}
      >
        <span className="text-lg tracking-tight px-2 text-center truncate">
          {game.name.slice(0, 2).toUpperCase()}
        </span>
      </div>
    );
  }

  return (
    <img
      src={currentSrc}
      alt={game.name}
      referrerPolicy="no-referrer"
      onError={() => setStep((s) => s + 1)}
      className={`object-cover bg-slate-900 ${className}`}
    />
  );
}

export function GlassbloxApp() {
  const { triggerDynamicIsland, language, openApp } = useOS();
  const isJa = language === 'ja';

  // Reflect OS boot-time legacy session purge and re-run synchronously as a safety net
  const [legacySessionPurged, setLegacySessionPurged] = useState<boolean>(
    () => wasLegacyGlassbloxPurgedThisSession() || purgeLegacyGlassbloxSessions()
  );

  const envCompatibility = useMemo(() => detectWebPlayEnvironment(), []);

  const [favoriteRefs, setFavoriteRefs] = useState<SavedGameRef[]>(() =>
    loadSavedRefs(FAVORITES_STORAGE_KEY)
  );
  const [recentRefs, setRecentRefs] = useState<SavedGameRef[]>(() =>
    loadSavedRefs(RECENT_STORAGE_KEY, MAX_RECENT_ITEMS)
  );

  const [activeCategory, setActiveCategory] = useState<string>('Popular');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [games, setGames] = useState<RobloxGameItem[]>(CURATED_ROBLOX_EXPERIENCES);
  const [catalogSource, setCatalogSource] = useState<CatalogSource>('fallback');
  const [fallbackNotice, setFallbackNotice] = useState<string>('');
  const [isSearching, setIsSearching] = useState<boolean>(false);
  const [selectedGame, setSelectedGame] = useState<RobloxGameItem>(CURATED_ROBLOX_EXPERIENCES[0]);
  const [directPlaceId, setDirectPlaceId] = useState<string>('');
  const [directPlaceError, setDirectPlaceError] = useState<string>('');
  const [copiedPlaceId, setCopiedPlaceId] = useState<number | null>(null);
  const [showBetaDetails, setShowBetaDetails] = useState<boolean>(false);

  // Step 14-4: Launch mode switch, ToS gray-area risk confirmation & encrypted session vault UI
  const [riskAccepted, setRiskAccepted] = useState<boolean>(() => readRiskAck());
  const [launchMode, setLaunchMode] = useState<GlassBloxLaunchMode>(() => readLaunchMode());
  const [showRiskModal, setShowRiskModal] = useState<boolean>(false);
  const [riskCheckConfirmed, setRiskCheckConfirmed] = useState<boolean>(false);
  const [showSessionSettings, setShowSessionSettings] = useState<boolean>(false);
  const [tglscModalGame, setTglscModalGame] = useState<RobloxGameItem | null>(null);
  const [sessionPersistMode, setSessionPersistMode] = useState<SessionPersistMode>(() =>
    readSessionPersistPref()
  );
  const [sessionMeta, setSessionMeta] = useState<SessionMetadata>(() =>
    getRobloxSessionMetadata()
  );
  const [cookieDraft, setCookieDraft] = useState<string>('');
  const [sessionBusy, setSessionBusy] = useState<boolean>(false);
  const [sessionFeedback, setSessionFeedback] = useState<{ ok: boolean; text: string } | null>(
    null
  );

  // In-memory index of known live/curated game metadata keyed by placeId
  const knownGamesRef = useRef<Map<number, RobloxGameItem>>(
    new Map(CURATED_ROBLOX_EXPERIENCES.map((g) => [g.placeId, g]))
  );
  const searchRequestIdRef = useRef<number>(0);

  // Re-verify legacy cleanup on mount as a safety net
  useEffect(() => {
    if (wasLegacyGlassbloxPurgedThisSession() || purgeLegacyGlassbloxSessions()) {
      setLegacySessionPurged(true);
    }
  }, []);

  // Persist sanitized Favorites (strictly placeId, name, thumbnailUrl)
  useEffect(() => {
    try {
      const sanitized = favoriteRefs.map(toSavedGameRef);
      localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(sanitized));
    } catch {
      // Ignore quota errors
    }
  }, [favoriteRefs]);

  // Persist sanitized Recently Opened games (strictly placeId, name, thumbnailUrl)
  useEffect(() => {
    try {
      const sanitized = recentRefs.slice(0, MAX_RECENT_ITEMS).map(toSavedGameRef);
      localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(sanitized));
    } catch {
      // Ignore quota errors
    }
  }, [recentRefs]);

  // Persist non-sensitive launch mode & session persistence preference (never cookie text)
  useEffect(() => {
    try {
      localStorage.setItem(LAUNCH_MODE_STORAGE_KEY, launchMode);
    } catch {
      // Ignore quota errors
    }
  }, [launchMode]);

  useEffect(() => {
    try {
      localStorage.setItem(SESSION_PERSIST_PREF_KEY, sessionPersistMode);
    } catch {
      // Ignore quota errors
    }
  }, [sessionPersistMode]);

  const registerKnownGames = useCallback((items: RobloxGameItem[]) => {
    for (const item of items) {
      if (item.placeId > 0) {
        const prev = knownGamesRef.current.get(item.placeId);
        knownGamesRef.current.set(item.placeId, prev ? { ...prev, ...item } : item);
      }
    }
  }, []);

  const hydrateRefToGame = useCallback((ref: SavedGameRef): RobloxGameItem => {
    const known = knownGamesRef.current.get(ref.placeId);
    if (known) {
      return {
        ...known,
        name: known.name || ref.name,
        thumbnailUrl: known.thumbnailUrl || ref.thumbnailUrl,
      };
    }
    return {
      universeId: 0,
      placeId: ref.placeId,
      name: ref.name,
      creatorName: 'Roblox Experience',
      playing: 0,
      visits: 0,
      thumbnailUrl:
        ref.thumbnailUrl ||
        `https://www.roblox.com/asset-thumbnail/image?assetId=${ref.placeId}&width=512&height=512&format=Png`,
      genre: 'Experience',
      description: '',
    };
  }, []);

  const hydrateCuratedCatalog = useCallback(async () => {
    const reqId = ++searchRequestIdRef.current;
    setIsSearching(true);
    setFallbackNotice('');
    try {
      const ids = CURATED_ROBLOX_EXPERIENCES.map((g) => g.universeId).join(',');
      const res = await backendFetch(`/api/roblox/search?universeIds=${encodeURIComponent(ids)}`);
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = await res.json();
      if (reqId !== searchRequestIdRef.current) return;

      if (data && Array.isArray(data.items) && data.items.length > 0) {
        const liveMap = new Map<number, RobloxGameItem>();
        for (const item of data.items as RobloxGameItem[]) {
          liveMap.set(item.universeId, item);
        }
        const merged = CURATED_ROBLOX_EXPERIENCES.map((g) => {
          const live = liveMap.get(g.universeId);
          return live ? { ...g, ...live } : g;
        });
        registerKnownGames(merged);
        setGames(merged);
        setCatalogSource('live');
        setFallbackNotice('');
        setSelectedGame((prev) => {
          const live = liveMap.get(prev.universeId);
          return live ? { ...prev, ...live } : prev;
        });
      } else {
        setGames(CURATED_ROBLOX_EXPERIENCES);
        setCatalogSource('fallback');
        setFallbackNotice(
          isJa
            ? 'ライブ一覧を取得できなかったため、内蔵フォールバック一覧を表示しています。'
            : 'Live catalog unavailable — showing the built-in fallback list.'
        );
      }
    } catch {
      if (reqId !== searchRequestIdRef.current) return;
      setGames(CURATED_ROBLOX_EXPERIENCES);
      setCatalogSource('fallback');
      setFallbackNotice(
        isJa
          ? 'ライブ検索サーバーに接続できなかったため、内蔵フォールバック一覧を表示しています。'
          : 'Could not reach the live search server — showing the built-in fallback list.'
      );
    } finally {
      if (reqId === searchRequestIdRef.current) {
        setIsSearching(false);
      }
    }
  }, [isJa, registerKnownGames]);

  // Hydrate curated experiences with live player counts, votes, and artwork on mount
  useEffect(() => {
    hydrateCuratedCatalog();
  }, [hydrateCuratedCatalog]);

  const runLiveSearch = useCallback(
    async (queryText: string) => {
      const trimmed = queryText.trim();
      if (!trimmed) {
        await hydrateCuratedCatalog();
        return;
      }

      const reqId = ++searchRequestIdRef.current;
      setIsSearching(true);
      setFallbackNotice('');

      try {
        const res = await backendFetch(`/api/roblox/search?q=${encodeURIComponent(trimmed)}`);
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const data = await res.json();
        if (reqId !== searchRequestIdRef.current) return;

        if (data && Array.isArray(data.items) && data.items.length > 0) {
          const liveItems = data.items as RobloxGameItem[];
          registerKnownGames(liveItems);
          setGames(liveItems);
          setCatalogSource('live');
          setFallbackNotice('');
          setSelectedGame(liveItems[0]);
        } else {
          // Local filter fallback from curated list
          const lower = trimmed.toLowerCase();
          const filtered = CURATED_ROBLOX_EXPERIENCES.filter(
            (g) =>
              g.name.toLowerCase().includes(lower) ||
              (g.genre || '').toLowerCase().includes(lower) ||
              g.creatorName.toLowerCase().includes(lower)
          );
          const fallbackItems = filtered.length > 0 ? filtered : CURATED_ROBLOX_EXPERIENCES;
          setGames(fallbackItems);
          setCatalogSource('fallback');
          setFallbackNotice(
            isJa
              ? `「${trimmed}」のライブ検索結果が見つからなかったため、内蔵フォールバック一覧を表示しています。`
              : `No live results for "${trimmed}" — showing the built-in fallback list.`
          );
          if (fallbackItems[0]) setSelectedGame(fallbackItems[0]);
        }
      } catch {
        if (reqId !== searchRequestIdRef.current) return;
        const lower = trimmed.toLowerCase();
        const filtered = CURATED_ROBLOX_EXPERIENCES.filter(
          (g) =>
            g.name.toLowerCase().includes(lower) ||
            (g.genre || '').toLowerCase().includes(lower) ||
            g.creatorName.toLowerCase().includes(lower)
        );
        const fallbackItems = filtered.length > 0 ? filtered : CURATED_ROBLOX_EXPERIENCES;
        setGames(fallbackItems);
        setCatalogSource('fallback');
        setFallbackNotice(
          isJa
            ? '検索に失敗したため、内蔵フォールバック一覧を表示しています。'
            : 'Search failed — showing the built-in fallback list.'
        );
        if (fallbackItems[0]) setSelectedGame(fallbackItems[0]);
      } finally {
        if (reqId === searchRequestIdRef.current) {
          setIsSearching(false);
        }
      }
    },
    [hydrateCuratedCatalog, isJa, registerKnownGames]
  );

  const handleCategoryChange = (cat: (typeof CATEGORIES)[number]) => {
    soundService.playClick();
    setActiveCategory(cat.id);
    if (cat.query === '__favorites__' || cat.query === '__recent__') {
      setFallbackNotice('');
      return;
    }
    setSearchQuery(cat.query);
    if (cat.query === '') {
      hydrateCuratedCatalog();
    } else {
      runLiveSearch(cat.query);
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    soundService.playClick();
    setActiveCategory('Popular');
    runLiveSearch(searchQuery);
  };

  const isFavorite = useCallback(
    (placeId: number) => favoriteRefs.some((f) => f.placeId === placeId),
    [favoriteRefs]
  );

  const toggleFavorite = useCallback(
    (game: RobloxGameItem, e?: React.MouseEvent) => {
      if (e) e.stopPropagation();
      soundService.playClick();
      setFavoriteRefs((prev) => {
        const exists = prev.some((f) => f.placeId === game.placeId);
        if (exists) {
          return prev.filter((f) => f.placeId !== game.placeId);
        }
        return [toSavedGameRef(game), ...prev];
      });
    },
    []
  );

  const recordRecentLaunch = useCallback(
    (game: Pick<RobloxGameItem, 'placeId' | 'name' | 'thumbnailUrl'>) => {
      soundService.playClick();
      const saved = toSavedGameRef(game);
      setRecentRefs((prev) => [
        saved,
        ...prev.filter((r) => r.placeId !== saved.placeId),
      ].slice(0, MAX_RECENT_ITEMS));
      triggerDynamicIsland(
        'Glassblox',
        isJa ? `Proxy 経由で公式を開く: ${saved.name}` : `Opening official page via Proxy: ${saved.name}`,
        'Globe'
      );
    },
    [isJa, triggerDynamicIsland]
  );

  const handleOpenOfficialViaProxy = useCallback(
    (game: Pick<RobloxGameItem, 'placeId' | 'name' | 'thumbnailUrl'>) => {
      recordRecentLaunch(game);
      openApp('browser', {
        payload: {
          url: getOfficialRobloxGameUrl(game.placeId),
          engine: 'scramjet',
        },
      });
    },
    [openApp, recordRecentLaunch]
  );

  const handleDirectPlaceSelect = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = directPlaceId.replace(/[^\d]/g, '');
    const numericId = Number(cleaned);
    if (!cleaned || !Number.isFinite(numericId) || numericId <= 0) {
      setDirectPlaceError(
        isJa ? '有効な数字の Place ID を入力してください。' : 'Please enter a valid numeric Place ID.'
      );
      return;
    }
    setDirectPlaceError('');
    const customGame: RobloxGameItem = {
      universeId: 0,
      placeId: Math.floor(numericId),
      name: `Roblox Experience #${cleaned}`,
      creatorName: 'Direct Place ID',
      playing: 0,
      visits: 0,
      thumbnailUrl: `https://www.roblox.com/asset-thumbnail/image?assetId=${cleaned}&width=512&height=512&format=Png`,
      genre: 'Direct Launch',
      description: isJa
        ? `Place ID ${cleaned} の公式ゲームページを開きます。`
        : `Open the official Roblox game page for Place ID ${cleaned}.`,
    };
    setSelectedGame(customGame);

    if (launchMode === 'tglsc-proxy' && riskAccepted) {
      recordRecentLaunch(customGame);
      setTglscModalGame(customGame);
      return;
    }

    handleOpenOfficialViaProxy(customGame);
  };

  const handleRequestLaunchMode = useCallback(
    (nextMode: GlassBloxLaunchMode) => {
      soundService.playClick();
      if (nextMode === 'official') {
        setLaunchMode('official');
        setTglscModalGame(null);
        return;
      }
      if (riskAccepted) {
        setLaunchMode('tglsc-proxy');
        return;
      }
      setRiskCheckConfirmed(false);
      setShowRiskModal(true);
    },
    [riskAccepted]
  );

  const handleAcceptRiskAndSwitch = useCallback(() => {
    if (!riskCheckConfirmed) return;
    soundService.playClick();
    try {
      localStorage.setItem(TGLSC_RISK_ACK_STORAGE_KEY, 'true');
    } catch {
      // Ignore storage errors
    }
    setRiskAccepted(true);
    setLaunchMode('tglsc-proxy');
    setShowRiskModal(false);
    setRiskCheckConfirmed(false);
  }, [riskCheckConfirmed]);

  const handleOpenTglscLauncher = useCallback(
    (game: RobloxGameItem) => {
      soundService.playClick();
      recordRecentLaunch(game);
      if (!riskAccepted) {
        setRiskCheckConfirmed(false);
        setShowRiskModal(true);
        return;
      }
      setTglscModalGame(game);
    },
    [recordRecentLaunch, riskAccepted]
  );

  const handleOpenSessionSettings = useCallback(() => {
    soundService.playClick();
    setSessionMeta(getRobloxSessionMetadata());
    setSessionFeedback(null);
    setCookieDraft('');
    setShowSessionSettings(true);
  }, []);

  const handleCloseSessionSettings = useCallback(() => {
    setCookieDraft('');
    setSessionFeedback(null);
    setShowSessionSettings(false);
  }, []);

  const handleSaveSession = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (sessionBusy) return;
      const draft = cookieDraft;
      setCookieDraft(''); // Immediately clear input state regardless of result
      if (!draft.trim()) {
        setSessionFeedback({
          ok: false,
          text: isJa
            ? 'セッション値を入力してください。'
            : 'Please enter a session cookie value.',
        });
        return;
      }
      setSessionBusy(true);
      setSessionFeedback(null);
      try {
        const res = await storeRobloxSession(draft, sessionPersistMode);
        setSessionMeta(getRobloxSessionMetadata());
        if (res.ok) {
          setSessionFeedback({
            ok: true,
            text:
              res.mode === 'encrypted-local'
                ? isJa
                  ? 'AES-GCM 暗号化ボルトに保存しました（入力欄は消去済み）。'
                  : 'Saved to AES-GCM encrypted vault (input cleared).'
                : isJa
                ? 'メモリのみに一時保持しました（再読み込みで消去されます）。'
                : 'Stored in memory only (cleared on page reload).',
          });
        } else {
          setSessionFeedback({
            ok: false,
            text: isJa
              ? '保存に失敗しました。形式を確認してください。'
              : res.reason || 'Failed to save session. Check the format.',
          });
        }
      } finally {
        setSessionBusy(false);
      }
    },
    [cookieDraft, isJa, sessionBusy, sessionPersistMode]
  );

  const handlePurgeAllSessions = useCallback(async () => {
    soundService.playClick();
    if (sessionBusy) return;
    setSessionBusy(true);
    setCookieDraft('');
    setSessionFeedback(null);
    try {
      await purgeAllRobloxSessions();
      setSessionMeta(getRobloxSessionMetadata());
      setSessionFeedback({
        ok: true,
        text: isJa
          ? 'すべてのセッション情報と暗号鍵を完全に削除しました。'
          : 'All saved sessions and the encryption key have been completely purged.',
      });
    } finally {
      setSessionBusy(false);
    }
  }, [isJa, sessionBusy]);

  const handleCopyOfficialLink = async (placeId: number) => {
    soundService.playClick();
    const url = getOfficialRobloxGameUrl(placeId);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedPlaceId(placeId);
      setTimeout(() => {
        setCopiedPlaceId((curr) => (curr === placeId ? null : curr));
      }, 1800);
    } catch {
      // Clipboard API unavailable
    }
  };

  const displayedGames: RobloxGameItem[] = useMemo(() => {
    if (activeCategory === 'Favorites') {
      return favoriteRefs.map(hydrateRefToGame);
    }
    if (activeCategory === 'Recent') {
      return recentRefs.map(hydrateRefToGame);
    }
    return games;
  }, [activeCategory, favoriteRefs, recentRefs, games, hydrateRefToGame]);

  const selectedOfficialUrl = getOfficialRobloxGameUrl(selectedGame.placeId);
  const selectedLikeRatio = getLikeRatio(selectedGame);
  const selectedIsFav = isFavorite(selectedGame.placeId);
  const isPersonalTab = activeCategory === 'Favorites' || activeCategory === 'Recent';

  return (
    <div className="flex flex-col h-full w-full bg-[#090d16] text-slate-100 select-none overflow-hidden">
      {/* Top Launcher Header */}
      <header className="shrink-0 px-3 sm:px-4 py-2.5 bg-slate-950/90 border-b border-white/10 backdrop-blur-xl flex flex-wrap items-center gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <FluentAppIcon name="glassblox" size={32} className="shrink-0" />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="font-bold text-base tracking-tight text-white truncate">
                Glassblox
              </h1>
              <div
                className="inline-flex items-center rounded-lg bg-white/[0.06] border border-white/15 p-0.5 shrink-0"
                role="group"
                aria-label={isJa ? '起動モード切替' : 'Launch mode'}
              >
                <button
                  type="button"
                  onClick={() => handleRequestLaunchMode('official')}
                  className={`px-2 py-0.5 rounded-md text-[10px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    launchMode === 'official'
                      ? 'bg-emerald-500/25 text-emerald-200 border border-emerald-400/35'
                      : 'text-slate-400 hover:text-white border border-transparent'
                  }`}
                >
                  {isJa ? '公式 Web Play' : 'Official'}
                </button>
                <button
                  type="button"
                  onClick={() => handleRequestLaunchMode('tglsc-proxy')}
                  className={`px-2 py-0.5 rounded-md text-[10px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    launchMode === 'tglsc-proxy'
                      ? 'bg-amber-500/25 text-amber-200 border border-amber-400/40'
                      : 'text-slate-400 hover:text-white border border-transparent'
                  }`}
                >
                  {isJa ? 'TGLSC プロキシ' : 'TGLSC Proxy'}
                </button>
              </div>
              <button
                type="button"
                onClick={handleOpenSessionSettings}
                title={isJa ? 'セッション・セキュリティ設定' : 'Session & Security Settings'}
                aria-label={isJa ? 'セッション・セキュリティ設定' : 'Session & Security Settings'}
                className="relative inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-[10px] font-semibold text-slate-200 transition-colors cursor-pointer shrink-0"
              >
                <Icon name="Settings" size={12} fluent={false} />
                <span className="hidden sm:inline">{isJa ? '設定' : 'Settings'}</span>
                {sessionMeta.exists && (
                  <span
                    className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0"
                    aria-hidden="true"
                  />
                )}
              </button>
            </div>
            <p className="text-[11px] text-slate-400 truncate">
              {launchMode === 'tglsc-proxy'
                ? isJa
                  ? '非公式 TGLSC 隔離ランチャー（利用規約グレーゾーン・自己責任）'
                  : 'Unofficial TGLSC isolated launcher (ToS gray-area · use at own risk)'
                : isJa
                ? '公式 Roblox Web Play を OS 内蔵 Proxy（Scramjet / UV）で開きます'
                : 'Opens official Roblox Web Play via the built-in OS Proxy (Scramjet / UV)'}
            </p>
          </div>
        </div>

        {/* Search Input */}
        <form
          onSubmit={handleSearchSubmit}
          className="flex-1 min-w-[200px] max-w-md flex items-center gap-1.5 ml-auto"
        >
          <div className="relative flex-1">
            <Icon
              name="Search"
              size={15}
              fluent={false}
              className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={isJa ? 'ゲーム名・ジャンルを検索...' : 'Search experiences...'}
              className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-white/[0.07] border border-white/15 text-xs sm:text-sm text-white placeholder-slate-400 focus:outline-none focus:border-sky-400/70 focus:bg-white/[0.1] transition-colors"
            />
          </div>
          <button
            type="submit"
            disabled={isSearching}
            className="px-3 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 disabled:opacity-60 text-slate-950 text-xs font-bold transition-colors shrink-0 cursor-pointer"
          >
            {isSearching ? (isJa ? '検索中' : '...') : isJa ? '検索' : 'Search'}
          </button>
        </form>

        {/* Direct Place ID Quick Launcher */}
        <form onSubmit={handleDirectPlaceSelect} className="hidden lg:flex items-center gap-1.5">
          <div className="relative">
            <Icon
              name="Hash"
              size={13}
              fluent={false}
              className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
            />
            <input
              type="text"
              inputMode="numeric"
              value={directPlaceId}
              onChange={(e) => {
                setDirectPlaceId(e.target.value);
                if (directPlaceError) setDirectPlaceError('');
              }}
              placeholder="Place ID"
              className="w-36 pl-7 pr-2.5 py-1.5 rounded-lg bg-white/[0.06] border border-white/15 text-xs text-white placeholder-slate-400 focus:outline-none focus:border-emerald-400/70"
            />
          </div>
          <button
            type="submit"
            className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-semibold text-slate-100 transition-colors whitespace-nowrap cursor-pointer"
          >
            {isJa ? 'IDで開く' : 'Open ID'}
          </button>
        </form>
      </header>

      {/* Main Scrollable Content Area */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
        {/* Left: Notices, Categories & Game Grid */}
        <div className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
          {/* Security & Web Play Compatibility Notices */}
          <div className="shrink-0 px-3 sm:px-4 pt-3 space-y-2">
            {/* Security / ToS Banner */}
            {launchMode === 'tglsc-proxy' ? (
              <div className="rounded-xl bg-amber-500/12 border border-amber-400/35 px-3 py-2 flex items-start gap-2.5">
                <Icon
                  name="AlertTriangle"
                  size={16}
                  fluent={false}
                  className="text-amber-300 shrink-0 mt-0.5"
                />
                <div className="flex-1 min-w-0 text-[11px] sm:text-xs text-amber-100 leading-relaxed">
                  <span className="font-semibold text-amber-200">
                    {isJa
                      ? 'TGLSC プロキシモードは利用規約（ToS）グレーゾーンです。'
                      : 'TGLSC Proxy Mode is a Roblox ToS gray-area.'}
                  </span>{' '}
                  {isJa
                    ? '非公式の起動経路・設定改変・セッション取り扱いを含み、アカウント停止等のリスクは利用者本人の責任となります。'
                    : 'It involves unofficial launch routing, client settings inspection/patching, and optional session handling. Account action risk rests solely with you.'}
                  <div className="mt-1.5 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleOpenSessionSettings}
                      className="text-amber-200 hover:text-white underline underline-offset-2 font-semibold cursor-pointer"
                    >
                      {isJa ? 'セッション・リスク設定を開く' : 'Open Session & Risk Settings'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRequestLaunchMode('official')}
                      className="text-emerald-300 hover:text-emerald-200 underline underline-offset-2 font-semibold cursor-pointer"
                    >
                      {isJa ? '公式 Web Play に戻す' : 'Switch back to Official'}
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="rounded-xl bg-sky-500/10 border border-sky-400/25 px-3 py-2 flex items-start gap-2.5">
                <Icon
                  name="ShieldCheck"
                  size={16}
                  fluent={false}
                  className="text-sky-300 shrink-0 mt-0.5"
                />
                <div className="flex-1 min-w-0 text-[11px] sm:text-xs text-sky-100/95 leading-relaxed">
                  <span className="font-semibold text-white">
                    {isJa
                      ? 'ログインは公式サイト側で行います。GlassiumOS がパスワードやセッションCookieを預かることはありません。'
                      : 'Sign-in happens directly on the official Roblox site. GlassiumOS never stores your password or session cookies.'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowBetaDetails((v) => !v)}
                    className="ml-2 inline-flex items-center gap-0.5 text-sky-300 hover:text-sky-200 underline underline-offset-2 font-medium cursor-pointer"
                  >
                    {showBetaDetails
                      ? isJa
                        ? 'Web Play の案内を閉じる'
                        : 'Hide Web Play notes'
                      : isJa
                      ? '公式 Web Play について'
                      : 'About Official Web Play'}
                  </button>
                  {showBetaDetails && (
                    <p className="mt-1.5 text-[11px] text-slate-300 leading-relaxed">
                      {isJa
                        ? '公式 Roblox Web Play（2026年12月パブリックベータ開始）は Windows / macOS / Android の Chrome で動作し、公式ゲームページの「Play in browser」から起動します。段階展開中のためアカウントによってはまだ表示されない場合があります。またベータ中はメモリ上限 2GB・ボイスチャット無効などの制限があります。'
                        : 'Official Roblox Web Play (public beta launched Dec 2026) runs in Chrome on Windows, macOS, and Android via "Play in browser" on the official game page. Because rollout is gradual, it may not appear for every account yet. Beta limits include a 2GB memory cap and disabled voice chat.'}
                    </p>
                  )}
                </div>
              </div>
            )}

            {/* Legacy session cleanup notice (shown only if old data was actually removed) */}
            {legacySessionPurged && (
              <div className="rounded-xl bg-emerald-500/10 border border-emerald-400/25 px-3 py-2 flex items-center justify-between gap-2 text-[11px] text-emerald-100">
                <div className="flex items-center gap-2 min-w-0">
                  <Icon
                    name="Check"
                    size={14}
                    fluent={false}
                    className="text-emerald-300 shrink-0"
                  />
                  <span>
                    {isJa
                      ? 'セキュリティ向上のため、旧バージョンで保存されていたセッション情報を自動削除しました。'
                      : 'For security, legacy saved session data from an earlier version was automatically removed.'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setLegacySessionPurged(false)}
                  className="text-emerald-300 hover:text-white px-1.5 py-0.5 rounded text-[11px] font-medium shrink-0 cursor-pointer"
                >
                  {isJa ? '閉じる' : 'Dismiss'}
                </button>
              </div>
            )}

            {/* Soft Environment Compatibility Notice (UA heuristic guideline) */}
            {envCompatibility.isLikelyUnsupported ? (
              <div className="rounded-xl bg-amber-500/10 border border-amber-400/30 px-3 py-2 flex items-start gap-2.5 text-[11px] sm:text-xs text-amber-100 leading-relaxed">
                <Icon
                  name="AlertTriangle"
                  size={16}
                  fluent={false}
                  className="text-amber-300 shrink-0 mt-0.5"
                />
                <p>
                  {isJa
                    ? `お使いの環境（${envCompatibility.labelJa}の可能性・ブラウザ判定の目安）は、公式 Web Play の対象外となっている場合があります。「Play in browser」が表示されない場合は、公式 Roblox アプリ、または対応ブラウザ（Windows / macOS / Android 版 Chrome）で開いてください。なお段階展開中のため、対応環境でも表示されないことがあります。`
                    : `Your current environment (likely ${envCompatibility.labelEn}, based on browser detection) may not be supported by official Roblox Web Play. If "Play in browser" does not appear, please open it in the official Roblox app or a supported browser (Chrome on Windows / macOS / Android). Because rollout is gradual, it may also not appear on all supported accounts yet.`}
                </p>
              </div>
            ) : (
              <div className="rounded-xl bg-white/[0.04] border border-white/10 px-3 py-1.5 flex items-center gap-2 text-[11px] text-slate-300">
                <Icon name="Info" size={14} fluent={false} className="text-slate-400 shrink-0" />
                <span>
                  {isJa
                    ? '公式ページ上の「Play in browser」から起動します（段階展開中のため、対応環境でも一部アカウントではまだ表示されない場合があります）。'
                    : 'Launch via "Play in browser" on the official page (gradual rollout — may not be visible on all supported accounts yet).'}
                </span>
              </div>
            )}

            {/* Direct Place ID validation error (if any) */}
            {directPlaceError && (
              <p className="text-[11px] text-rose-300 px-1">{directPlaceError}</p>
            )}
          </div>

          {/* Categories + Source Status Bar */}
          <div className="shrink-0 px-3 sm:px-4 pt-2.5 pb-2 flex flex-wrap items-center justify-between gap-2 border-b border-white/10">
            <div className="flex items-center gap-1.5 overflow-x-auto custom-scrollbar pb-1 max-w-full">
              {CATEGORIES.map((cat) => {
                const isActive = activeCategory === cat.id;
                const badgeCount =
                  cat.id === 'Favorites'
                    ? favoriteRefs.length
                    : cat.id === 'Recent'
                    ? recentRefs.length
                    : null;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => handleCategoryChange(cat)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-medium whitespace-nowrap transition-colors flex items-center gap-1.5 cursor-pointer ${
                      isActive
                        ? 'bg-sky-500 text-slate-950 font-bold shadow-sm'
                        : 'bg-white/[0.06] text-slate-300 hover:bg-white/[0.12] hover:text-white border border-white/10'
                    }`}
                  >
                    <span>{isJa ? cat.labelJa : cat.labelEn}</span>
                    {badgeCount !== null && badgeCount > 0 && (
                      <span
                        className={`px-1.5 py-0.2 rounded text-[10px] font-bold ${
                          isActive ? 'bg-slate-950/20 text-slate-950' : 'bg-white/15 text-white'
                        }`}
                      >
                        {badgeCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {!isPersonalTab && (
              <div className="flex items-center gap-2 shrink-0">
                <span
                  className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[10px] font-semibold border ${
                    catalogSource === 'live'
                      ? 'bg-emerald-500/10 text-emerald-300 border-emerald-400/25'
                      : 'bg-amber-500/15 text-amber-200 border-amber-400/30'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      catalogSource === 'live' ? 'bg-emerald-400' : 'bg-amber-400'
                    }`}
                  />
                  {catalogSource === 'live'
                    ? isJa
                      ? 'ライブ一覧'
                      : 'Live Catalog'
                    : isJa
                    ? '内蔵フォールバック一覧'
                    : 'Built-in Fallback'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    soundService.playClick();
                    if (searchQuery.trim()) {
                      runLiveSearch(searchQuery);
                    } else {
                      hydrateCuratedCatalog();
                    }
                  }}
                  disabled={isSearching}
                  title={isJa ? '再読み込み' : 'Refresh'}
                  className="p-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-slate-300 hover:text-white disabled:opacity-50 transition-colors cursor-pointer"
                >
                  <Icon
                    name="RefreshCw"
                    size={13}
                    fluent={false}
                    className={isSearching ? 'animate-spin' : ''}
                  />
                </button>
              </div>
            )}
          </div>

          {/* Fallback Warning Strip when search fails or uses built-in list */}
          {!isPersonalTab && fallbackNotice && (
            <div className="shrink-0 mx-3 sm:mx-4 mt-2.5 rounded-lg bg-amber-500/10 border border-amber-400/25 px-3 py-1.5 flex items-center justify-between gap-2 text-[11px] text-amber-200">
              <span>{fallbackNotice}</span>
              <button
                type="button"
                onClick={() =>
                  searchQuery.trim() ? runLiveSearch(searchQuery) : hydrateCuratedCatalog()
                }
                className="px-2 py-0.5 rounded bg-amber-400/20 hover:bg-amber-400/30 text-amber-100 font-semibold whitespace-nowrap cursor-pointer"
              >
                {isJa ? '再試行' : 'Retry'}
              </button>
            </div>
          )}

          {/* Scrollable Game Catalog Grid (plus mobile direct Place ID bar) */}
          <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-3 sm:p-4 space-y-4">
            {/* Mobile Selected Game Detail Preview (visible on < lg) */}
            <div className="lg:hidden rounded-2xl bg-slate-900/90 border border-white/10 overflow-hidden shadow-lg">
              <div className="relative h-36 sm:h-44 w-full bg-slate-950">
                <GameArtwork
                  game={selectedGame}
                  kind="media"
                  className="w-full h-full"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/40 to-transparent" />
                <div className="absolute bottom-2.5 left-3 right-3 flex items-end justify-between gap-2">
                  <div className="min-w-0">
                    <h2 className="text-base sm:text-lg font-bold text-white truncate">
                      {selectedGame.name}
                    </h2>
                    <p className="text-xs text-slate-300 truncate">
                      by {selectedGame.creatorName || 'Roblox'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => toggleFavorite(selectedGame)}
                    aria-label={isJa ? 'お気に入り切替' : 'Toggle favorite'}
                    className={`p-2 rounded-xl border transition-colors shrink-0 cursor-pointer ${
                      selectedIsFav
                        ? 'bg-rose-500/20 border-rose-400/40 text-rose-300'
                        : 'bg-slate-950/70 border-white/15 text-slate-300 hover:text-white'
                    }`}
                  >
                    <Icon name="Heart" size={16} fluent={false} />
                  </button>
                </div>
              </div>
              <div className="p-3 space-y-2.5">
                <div className="flex flex-wrap items-center gap-3 text-xs text-slate-300">
                  <span className="inline-flex items-center gap-1">
                    <Icon name="User" size={13} fluent={false} className="text-emerald-400" />
                    {formatCompactCount(selectedGame.playing)}
                  </span>
                  {selectedLikeRatio !== null && (
                    <span className="inline-flex items-center gap-1">
                      <Icon name="Star" size={13} fluent={false} className="text-amber-400" />
                      {selectedLikeRatio}%
                    </span>
                  )}
                  <span className="text-slate-400">ID: {selectedGame.placeId}</span>
                </div>
                <div className="flex items-center gap-2">
                  {launchMode === 'tglsc-proxy' ? (
                    <button
                      type="button"
                      onClick={() => handleOpenTglscLauncher(selectedGame)}
                      className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm transition-colors shadow-md shadow-amber-500/20 cursor-pointer"
                    >
                      <Icon name="Play" size={16} fluent={false} />
                      <span>{isJa ? 'TGLSC 隔離起動' : 'Launch via TGLSC'}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleOpenOfficialViaProxy(selectedGame)}
                      className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-sm transition-colors shadow-md shadow-emerald-500/20 cursor-pointer"
                    >
                      <Icon name="Globe" size={16} fluent={false} />
                      <span>{isJa ? 'Proxy で公式 Web Play を開く' : 'Open Official via Proxy'}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleCopyOfficialLink(selectedGame.placeId)}
                    title={isJa ? '公式URLをコピー' : 'Copy official URL'}
                    className="p-2.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-slate-200 transition-colors cursor-pointer"
                  >
                    <Icon
                      name={copiedPlaceId === selectedGame.placeId ? 'Check' : 'Copy'}
                      size={16}
                      fluent={false}
                    />
                  </button>
                  <a
                    href={selectedOfficialUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => recordRecentLaunch(selectedGame)}
                    title={isJa ? 'プロキシなしで直接開く' : 'Open directly in new tab'}
                    className="p-2.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-slate-200 transition-colors"
                  >
                    <Icon name="ExternalLink" size={16} fluent={false} />
                  </a>
                </div>
                {launchMode === 'tglsc-proxy' && (
                  <button
                    type="button"
                    onClick={() => handleOpenOfficialViaProxy(selectedGame)}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/30 text-emerald-200 text-xs font-semibold transition-colors cursor-pointer"
                  >
                    <Icon name="Globe" size={13} fluent={false} />
                    <span>{isJa ? 'Proxy で公式 Web Play を開く（フォールバック）' : 'Open Official via Proxy (Fallback)'}</span>
                  </button>
                )}
              </div>
            </div>

            {/* Empty State for Favorites / Recent */}
            {displayedGames.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-white/15 bg-white/[0.02] py-12 px-4 text-center space-y-2">
                <Icon
                  name={activeCategory === 'Favorites' ? 'Heart' : 'Clock'}
                  size={28}
                  fluent={false}
                  className="mx-auto text-slate-500"
                />
                <p className="text-sm font-semibold text-slate-200">
                  {activeCategory === 'Favorites'
                    ? isJa
                      ? 'お気に入りはまだ登録されていません'
                      : 'No favorite experiences saved yet'
                    : isJa
                    ? '最近開いたゲームはまだありません'
                    : 'No recently opened experiences yet'}
                </p>
                <p className="text-xs text-slate-400">
                  {isJa
                    ? 'Place ID・タイトル・サムネイルURLのみを端末に保存します（認証情報は保存しません）。'
                    : 'Only Place ID, title, and thumbnail URL are saved locally (never any credentials).'}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3">
                {displayedGames.map((game) => {
                  const isSelected = selectedGame.placeId === game.placeId;
                  const ratio = getLikeRatio(game);
                  const fav = isFavorite(game.placeId);
                  return (
                    <div
                      key={`${game.placeId}-${game.universeId}`}
                      role="button"
                      tabIndex={0}
                      onClick={() => {
                        soundService.playClick();
                        setSelectedGame(game);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          soundService.playClick();
                          setSelectedGame(game);
                        }
                      }}
                      className={`group rounded-2xl overflow-hidden border transition-all text-left flex flex-col cursor-pointer ${
                        isSelected
                          ? 'bg-sky-500/15 border-sky-400/70 ring-1 ring-sky-400/50 shadow-lg shadow-sky-950/40'
                          : 'bg-slate-900/70 border-white/10 hover:border-white/25 hover:bg-slate-900'
                      }`}
                    >
                      <div className="relative aspect-square w-full overflow-hidden bg-slate-950">
                        <GameArtwork
                          game={game}
                          kind="icon"
                          className="w-full h-full group-hover:scale-[1.03] transition-transform duration-300"
                        />
                        <button
                          type="button"
                          onClick={(e) => toggleFavorite(game, e)}
                          aria-label={isJa ? 'お気に入り' : 'Favorite'}
                          className={`absolute top-2 right-2 p-1.5 rounded-lg backdrop-blur-md border transition-colors cursor-pointer ${
                            fav
                              ? 'bg-rose-500/85 border-rose-300/40 text-white'
                              : 'bg-slate-950/65 border-white/15 text-slate-200 hover:bg-slate-900/90'
                          }`}
                        >
                          <Icon name="Heart" size={13} fluent={false} />
                        </button>
                        {game.playing > 0 && (
                          <div className="absolute bottom-2 left-2 px-2 py-0.5 rounded-md bg-slate-950/80 backdrop-blur-md border border-white/10 text-[10px] font-semibold text-emerald-300 inline-flex items-center gap-1">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                            {formatCompactCount(game.playing)}
                          </div>
                        )}
                      </div>

                      <div className="p-2.5 flex-1 flex flex-col justify-between gap-1.5">
                        <div className="min-w-0">
                          <h3 className="text-xs sm:text-sm font-bold text-white truncate">
                            {game.name}
                          </h3>
                          <p className="text-[11px] text-slate-400 truncate">
                            {game.creatorName || 'Roblox'}
                          </p>
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-1 text-[11px] text-slate-300">
                          <span>
                            {ratio !== null ? `★ ${ratio}%` : game.genre || `ID ${game.placeId}`}
                          </span>
                          {launchMode === 'tglsc-proxy' ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleOpenTglscLauncher(game);
                              }}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/20 hover:bg-amber-500 text-amber-200 hover:text-slate-950 font-semibold transition-colors cursor-pointer"
                            >
                              <span>{isJa ? '起動' : 'Launch'}</span>
                              <Icon name="Play" size={10} fluent={false} />
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleOpenOfficialViaProxy(game);
                              }}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/20 hover:bg-emerald-500 text-emerald-300 hover:text-slate-950 font-semibold transition-colors cursor-pointer"
                            >
                              <span>{isJa ? '開く' : 'Open'}</span>
                              <Icon name="Globe" size={11} fluent={false} />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Mobile Direct Place ID Form */}
            <form
              onSubmit={handleDirectPlaceSelect}
              className="lg:hidden rounded-xl bg-white/[0.04] border border-white/10 p-3 flex items-center gap-2"
            >
              <input
                type="text"
                inputMode="numeric"
                value={directPlaceId}
                onChange={(e) => {
                  setDirectPlaceId(e.target.value);
                  if (directPlaceError) setDirectPlaceError('');
                }}
                placeholder={isJa ? 'Place ID を直接入力...' : 'Enter Place ID directly...'}
                className="flex-1 min-w-0 px-3 py-1.5 rounded-lg bg-slate-950/70 border border-white/15 text-xs text-white placeholder-slate-400 focus:outline-none focus:border-emerald-400/70"
              />
              <button
                type="submit"
                className={`px-3 py-1.5 rounded-lg text-slate-950 text-xs font-bold whitespace-nowrap cursor-pointer ${
                  launchMode === 'tglsc-proxy'
                    ? 'bg-amber-500 hover:bg-amber-400'
                    : 'bg-emerald-500 hover:bg-emerald-400'
                }`}
              >
                {launchMode === 'tglsc-proxy'
                  ? isJa
                    ? 'TGLSC起動'
                    : 'TGLSC'
                  : isJa
                  ? '公式で開く'
                  : 'Open'}
              </button>
            </form>
          </div>
        </div>

        {/* Right: Desktop Selected Experience Detail & Official Web Play Launcher Panel */}
        <aside className="hidden lg:flex w-[340px] xl:w-[380px] shrink-0 border-l border-white/10 bg-slate-950/75 flex-col overflow-y-auto custom-scrollbar">
          {/* Banner / Artwork */}
          <div className="relative h-48 w-full shrink-0 bg-slate-900">
            <GameArtwork game={selectedGame} kind="media" className="w-full h-full" />
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/35 to-transparent" />
            {selectedGame.genre && (
              <span className="absolute top-3 left-3 px-2.5 py-0.5 rounded-md bg-slate-950/75 backdrop-blur-md border border-white/15 text-[11px] font-semibold text-slate-200">
                {selectedGame.genre}
              </span>
            )}
            <button
              type="button"
              onClick={() => toggleFavorite(selectedGame)}
              aria-label={isJa ? 'お気に入り切替' : 'Toggle favorite'}
              className={`absolute top-3 right-3 p-2 rounded-xl backdrop-blur-md border transition-colors cursor-pointer ${
                selectedIsFav
                  ? 'bg-rose-500/85 border-rose-300/50 text-white'
                  : 'bg-slate-950/70 border-white/15 text-slate-200 hover:bg-slate-900'
              }`}
            >
              <Icon name="Heart" size={16} fluent={false} />
            </button>
          </div>

          {/* Detail Body */}
          <div className="p-4 flex-1 flex flex-col gap-4">
            <div>
              <h2 className="text-xl font-bold text-white leading-tight break-words">
                {selectedGame.name}
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                {isJa ? '制作者: ' : 'By '}
                <span className="text-slate-200 font-medium">
                  {selectedGame.creatorName || 'Roblox'}
                </span>
              </p>
            </div>

            {/* Primary Launch CTA (Official Web Play or TGLSC Proxy Mode + Fallback) */}
            <div className="space-y-2">
              {launchMode === 'tglsc-proxy' ? (
                <>
                  <button
                    type="button"
                    onClick={() => handleOpenTglscLauncher(selectedGame)}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 active:scale-[0.99] text-slate-950 font-bold text-sm transition-all shadow-lg shadow-amber-500/20 cursor-pointer"
                  >
                    <Icon name="Play" size={17} fluent={false} />
                    <span>{isJa ? 'TGLSC 隔離ランチャーで起動' : 'Launch in TGLSC Sandbox'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleOpenOfficialViaProxy(selectedGame)}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/30 text-emerald-200 text-xs font-semibold transition-colors cursor-pointer"
                  >
                    <Icon name="Globe" size={14} fluent={false} />
                    <span>
                      {isJa
                        ? 'Proxy で公式 Web Play を開く（フォールバック）'
                        : 'Open Official via Proxy (Fallback)'}
                    </span>
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => handleOpenOfficialViaProxy(selectedGame)}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 active:scale-[0.99] text-slate-950 font-bold text-sm transition-all shadow-lg shadow-emerald-500/20 cursor-pointer"
                >
                  <Icon name="Globe" size={17} fluent={false} />
                  <span>{isJa ? 'Proxy で公式 Web Play を開く' : 'Open Official via Proxy'}</span>
                </button>
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleCopyOfficialLink(selectedGame.placeId)}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs font-medium text-slate-200 transition-colors cursor-pointer"
                >
                  <Icon
                    name={copiedPlaceId === selectedGame.placeId ? 'Check' : 'Copy'}
                    size={14}
                    fluent={false}
                  />
                  <span>
                    {copiedPlaceId === selectedGame.placeId
                      ? isJa
                        ? '公式URLをコピーしました'
                        : 'Official URL copied'
                      : isJa
                      ? '公式URLをコピー'
                      : 'Copy official URL'}
                  </span>
                </button>
                <a
                  href={selectedOfficialUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => recordRecentLaunch(selectedGame)}
                  title={isJa ? 'プロキシなしで直接開く' : 'Open directly in new tab'}
                  className="inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs font-medium text-slate-300 hover:text-white transition-colors shrink-0"
                >
                  <Icon name="ExternalLink" size={13} fluent={false} />
                  <span>{isJa ? '直接開く' : 'Direct'}</span>
                </a>
              </div>

              <p className="text-[11px] text-slate-400 leading-relaxed">
                {launchMode === 'tglsc-proxy'
                  ? isJa
                    ? '公式 WebClientApp 設定と Wisp リレーを検証し、allow-same-origin なしの隔離フレームを開きます。'
                    : 'Probes official WebClientApp settings and the Wisp relay inside an isolated sandbox without allow-same-origin.'
                  : isJa
                  ? 'OS 内蔵ブラウザの Proxy（Scramjet / Ultraviolet）で公式ページを開きます。X-Frame-Options やリレー未接続で表示できない場合は「直接開く」をご利用ください。'
                  : 'Opens the official page through the OS Proxy Browser (Scramjet / Ultraviolet). Use "Direct" if blocked by X-Frame-Options or an offline relay.'}
              </p>
            </div>

            {/* Experience Metrics Grid */}
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-xl bg-white/[0.04] border border-white/10 p-2.5">
                <div className="text-[10px] text-slate-400 font-medium">
                  {isJa ? '同時接続' : 'Active Players'}
                </div>
                <div className="text-sm font-bold text-emerald-300 mt-0.5">
                  {formatCompactCount(selectedGame.playing)}
                </div>
              </div>
              <div className="rounded-xl bg-white/[0.04] border border-white/10 p-2.5">
                <div className="text-[10px] text-slate-400 font-medium">
                  {isJa ? '高評価率' : 'Rating'}
                </div>
                <div className="text-sm font-bold text-amber-300 mt-0.5">
                  {selectedLikeRatio !== null ? `${selectedLikeRatio}%` : '—'}
                </div>
              </div>
              <div className="rounded-xl bg-white/[0.04] border border-white/10 p-2.5">
                <div className="text-[10px] text-slate-400 font-medium">
                  {isJa ? '累計訪問' : 'Visits'}
                </div>
                <div className="text-sm font-bold text-slate-100 mt-0.5">
                  {formatCompactCount(selectedGame.visits)}
                </div>
              </div>
              <div className="rounded-xl bg-white/[0.04] border border-white/10 p-2.5">
                <div className="text-[10px] text-slate-400 font-medium">
                  {isJa ? '最大人数 / Place ID' : 'Max Players / ID'}
                </div>
                <div className="text-xs font-bold text-slate-200 mt-0.5 truncate">
                  {selectedGame.maxPlayers ? `${selectedGame.maxPlayers} · ` : ''}
                  #{selectedGame.placeId}
                </div>
              </div>
            </div>

            {/* Rating Progress Bar */}
            {selectedLikeRatio !== null && (
              <div className="space-y-1">
                <div className="flex justify-between text-[11px] text-slate-400">
                  <span>{isJa ? 'ユーザー評価' : 'User Rating'}</span>
                  <span className="text-slate-200 font-semibold">{selectedLikeRatio}%</span>
                </div>
                <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-sky-400"
                    style={{ width: `${selectedLikeRatio}%` }}
                  />
                </div>
              </div>
            )}

            {/* Description */}
            <div className="space-y-1.5">
              <h3 className="text-xs font-semibold text-slate-300">
                {isJa ? '概要' : 'Description'}
              </h3>
              <p className="text-xs text-slate-400 leading-relaxed whitespace-pre-line break-words">
                {selectedGame.description?.trim()
                  ? selectedGame.description
                  : isJa
                  ? '詳細情報は公式 Roblox ゲームページで確認できます。'
                  : 'Full details are available on the official Roblox game page.'}
              </p>
            </div>

            {/* Official URL & Privacy Footnote */}
            <div className="mt-auto pt-3 border-t border-white/10 text-[11px] text-slate-400 space-y-1">
              <div className="truncate font-mono text-[10px] text-slate-500">
                {selectedOfficialUrl}
              </div>
              <p>
                {isJa
                  ? 'お気に入り・履歴には Place ID・タイトル・サムネイルURLのみを保存します。'
                  : 'Favorites and history store only Place ID, title, and thumbnail URL.'}
              </p>
            </div>
          </div>
        </aside>
      </div>

      {/* Step 14-4: ToS Gray-Area & Risk Acceptance Modal */}
      {showRiskModal && (
        <div
          className="fixed inset-0 z-[115] flex items-center justify-center p-4 bg-black/75 backdrop-blur-md"
          role="dialog"
          aria-modal="true"
          aria-label={isJa ? '利用規約グレーゾーンの確認' : 'ToS Gray-Area Confirmation'}
        >
          <div className="w-full max-w-lg rounded-3xl overflow-hidden bg-slate-950/95 border border-amber-400/35 shadow-2xl text-slate-100">
            <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between gap-3 bg-amber-500/10">
              <div className="flex items-center gap-2.5 min-w-0">
                <Icon name="AlertTriangle" size={20} fluent={false} className="text-amber-300 shrink-0" />
                <h2 className="text-sm sm:text-base font-bold text-amber-100 truncate">
                  {isJa
                    ? 'TGLSC プロキシモード（利用規約グレーゾーン）の確認'
                    : 'TGLSC Proxy Mode — ToS Gray-Area Notice'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowRiskModal(false);
                  setRiskCheckConfirmed(false);
                }}
                className="w-8 h-8 rounded-xl bg-white/[0.08] hover:bg-white/[0.16] flex items-center justify-center cursor-pointer shrink-0"
                aria-label={isJa ? '閉じる' : 'Close'}
              >
                <Icon name="X" size={16} fluent={false} />
              </button>
            </div>

            <div className="p-5 space-y-3.5 text-xs leading-relaxed text-slate-200">
              <p>
                {isJa
                  ? 'TGLSC プロキシモードは、非公式の起動経路・WebClientApp 設定検証/パッチ・任意のセッション保持機能を含む、Roblox 利用規約（ToS）上のグレーゾーンです。'
                  : 'TGLSC Proxy Mode is a Roblox ToS gray-area involving unofficial launch routing, WebClientApp settings inspection/patching, and optional session handling.'}
              </p>
              <ul className="space-y-1.5 text-[11px] text-slate-300 list-disc pl-5">
                <li>
                  {isJa
                    ? 'アカウント制限・停止などのリスクはすべて利用者本人の責任となります。'
                    : 'Any risk of account restriction or suspension rests strictly with you.'}
                </li>
                <li>
                  {isJa ? SESSION_SECURITY_NOTICES.xssJa : SESSION_SECURITY_NOTICES.xssEn}
                </li>
                <li>
                  {isJa ? SESSION_SECURITY_NOTICES.proxyJa : SESSION_SECURITY_NOTICES.proxyEn}
                </li>
              </ul>

              <label className="flex items-start gap-2.5 p-3 rounded-xl bg-white/[0.05] border border-white/15 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={riskCheckConfirmed}
                  onChange={(e) => setRiskCheckConfirmed(e.target.checked)}
                  className="mt-0.5 accent-amber-400 cursor-pointer"
                />
                <span className="text-[11px] text-slate-100">
                  {isJa
                    ? '上記の利用規約グレーゾーンと自己責任リスク、およびクライアント側セッション保存の限界を理解した上で TGLSC プロキシモードへ切り替えます。'
                    : 'I understand the ToS gray-area, personal account risk, and client-side session limitations, and choose to enable TGLSC Proxy Mode.'}
                </span>
              </label>
            </div>

            <div className="px-5 py-3.5 border-t border-white/10 bg-slate-950 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowRiskModal(false);
                  setRiskCheckConfirmed(false);
                }}
                className="px-3.5 py-2 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-xs font-semibold text-slate-200 cursor-pointer"
              >
                {isJa ? '公式モードのままにする' : 'Stay on Official'}
              </button>
              <button
                type="button"
                disabled={!riskCheckConfirmed}
                onClick={handleAcceptRiskAndSwitch}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-40 disabled:cursor-not-allowed text-slate-950 text-xs font-bold cursor-pointer"
              >
                {isJa ? '同意して TGLSC へ切替' : 'Accept & Switch to TGLSC'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Step 14-4: GlassBlox Settings & Encrypted Session Vault Modal */}
      {showSessionSettings && (
        <div
          className="fixed inset-0 z-[114] flex items-center justify-center p-4 bg-black/75 backdrop-blur-md"
          role="dialog"
          aria-modal="true"
          aria-label={isJa ? 'GlassBlox 設定とセッション管理' : 'GlassBlox Settings & Session Vault'}
        >
          <div className="w-full max-w-xl max-h-[90vh] rounded-3xl overflow-hidden bg-slate-950/95 border border-white/15 shadow-2xl text-slate-100 flex flex-col">
            <div className="px-5 py-3.5 border-b border-white/10 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <Icon name="ShieldCheck" size={18} fluent={false} className="text-sky-300 shrink-0" />
                <h2 className="text-sm sm:text-base font-bold text-white truncate">
                  {isJa ? 'GlassBlox 起動・セッション設定' : 'GlassBlox Launch & Session Settings'}
                </h2>
              </div>
              <button
                type="button"
                onClick={handleCloseSessionSettings}
                className="w-8 h-8 rounded-xl bg-white/[0.08] hover:bg-white/[0.16] flex items-center justify-center cursor-pointer shrink-0"
                aria-label={isJa ? '閉じる' : 'Close'}
              >
                <Icon name="X" size={16} fluent={false} />
              </button>
            </div>

            <div className="p-5 overflow-y-auto custom-scrollbar space-y-4 text-xs">
              {/* Launch Mode Selection */}
              <div className="space-y-2">
                <h3 className="text-xs font-semibold text-slate-200">
                  {isJa ? '起動モード' : 'Launch Mode'}
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => handleRequestLaunchMode('official')}
                    className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                      launchMode === 'official'
                        ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-100'
                        : 'bg-white/[0.04] border-white/10 text-slate-300 hover:bg-white/[0.08]'
                    }`}
                  >
                    <div className="font-bold text-xs">
                      {isJa ? '公式 Web Play（既定）' : 'Official Web Play (Default)'}
                    </div>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      {isJa
                        ? 'Cookie を預からず公式サイトを新規タブで開きます。'
                        : 'Zero cookies stored. Opens the official game page.'}
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRequestLaunchMode('tglsc-proxy')}
                    className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                      launchMode === 'tglsc-proxy'
                        ? 'bg-amber-500/15 border-amber-400/50 text-amber-100'
                        : 'bg-white/[0.04] border-white/10 text-slate-300 hover:bg-white/[0.08]'
                    }`}
                  >
                    <div className="font-bold text-xs">
                      {isJa ? 'TGLSC プロキシ（任意）' : 'TGLSC Proxy (Opt-in)'}
                    </div>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      {isJa
                        ? '隔離フレーム・設定検証。ToS グレーゾーン／自己責任。'
                        : 'Isolated sandbox & probe. ToS gray-area · own risk.'}
                    </p>
                  </button>
                </div>
              </div>

              {/* Explicit ToS Gray-Area & Security Notices */}
              <div className="rounded-xl bg-amber-500/10 border border-amber-400/30 p-3 space-y-2 text-[11px] text-amber-100/95 leading-relaxed">
                <div className="font-bold text-amber-200 flex items-center gap-1.5">
                  <Icon name="AlertTriangle" size={14} fluent={false} />
                  <span>
                    {isJa
                      ? '利用規約グレーゾーンとセキュリティ上の制限'
                      : 'ToS Gray-Area & Security Limitations'}
                  </span>
                </div>
                <p>
                  {isJa
                    ? 'TGLSC プロキシモードの非公式起動・設定改変・セッション保持は Roblox 利用規約グレーゾーンであり、アカウント停止等のリスクは利用者本人の責任です。'
                    : 'Unofficial launch routing, settings patching, and session storage are a Roblox ToS gray-area; account suspension risk is solely your responsibility.'}
                </p>
                <p className="text-slate-200">
                  {isJa ? SESSION_SECURITY_NOTICES.xssJa : SESSION_SECURITY_NOTICES.xssEn}
                </p>
                <p className="text-slate-200">
                  {isJa ? SESSION_SECURITY_NOTICES.proxyJa : SESSION_SECURITY_NOTICES.proxyEn}
                </p>
              </div>

              {/* Session Persistence Mode + Status Metadata */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold text-slate-200">
                    {isJa ? 'セッション保持モード（任意）' : 'Session Persistence (Optional)'}
                  </h3>
                  <span
                    className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border ${
                      sessionMeta.exists
                        ? 'bg-amber-500/15 text-amber-200 border-amber-400/30'
                        : 'bg-white/[0.06] text-slate-300 border-white/15'
                    }`}
                  >
                    {sessionMeta.exists
                      ? sessionMeta.mode === 'encrypted-local'
                        ? isJa
                          ? '暗号化保存中'
                          : 'Encrypted Vault'
                        : isJa
                        ? 'メモリ保持中'
                        : 'In Memory'
                      : isJa
                      ? '未保存'
                      : 'Not Stored'}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <label
                    className={`flex items-start gap-2 p-2.5 rounded-xl border cursor-pointer ${
                      sessionPersistMode === 'memory'
                        ? 'bg-sky-500/15 border-sky-400/45 text-sky-100'
                        : 'bg-white/[0.04] border-white/10 text-slate-300'
                    }`}
                  >
                    <input
                      type="radio"
                      name="glassblox-persist-mode"
                      checked={sessionPersistMode === 'memory'}
                      onChange={() => setSessionPersistMode('memory')}
                      className="mt-0.5 accent-sky-400"
                    />
                    <span className="text-[11px] leading-snug">
                      <strong className="block text-white">
                        {isJa ? 'メモリのみ（既定・推奨）' : 'Memory Only (Default)'}
                      </strong>
                      {isJa
                        ? '再読み込み・終了時に消去されます。'
                        : 'Cleared automatically on reload or close.'}
                    </span>
                  </label>
                  <label
                    className={`flex items-start gap-2 p-2.5 rounded-xl border cursor-pointer ${
                      sessionPersistMode === 'encrypted-local'
                        ? 'bg-amber-500/15 border-amber-400/45 text-amber-100'
                        : 'bg-white/[0.04] border-white/10 text-slate-300'
                    }`}
                  >
                    <input
                      type="radio"
                      name="glassblox-persist-mode"
                      checked={sessionPersistMode === 'encrypted-local'}
                      onChange={() => setSessionPersistMode('encrypted-local')}
                      className="mt-0.5 accent-amber-400"
                    />
                    <span className="text-[11px] leading-snug">
                      <strong className="block text-white">
                        {isJa ? '暗号化ローカル保存' : 'Encrypted Local Vault'}
                      </strong>
                      {isJa
                        ? 'AES-GCM 256bit＋IndexedDB 抽出不可鍵。'
                        : 'AES-GCM 256-bit + non-extractable IDB key.'}
                    </span>
                  </label>
                </div>

                {sessionMeta.exists && sessionMeta.storedAt && (
                  <p className="text-[11px] text-slate-400">
                    {isJa ? '最終保存時刻: ' : 'Stored at: '}
                    <span className="font-mono text-slate-300">
                      {new Date(sessionMeta.storedAt).toLocaleString()}
                    </span>
                  </p>
                )}
              </div>

              {/* Optional .ROBLOSECURITY Entry Form */}
              <form onSubmit={(e) => void handleSaveSession(e)} className="space-y-2">
                <label
                  htmlFor="glassblox-session-cookie-input"
                  className="block text-[11px] font-semibold text-slate-300"
                >
                  {isJa
                    ? '.ROBLOSECURITY（任意・パスワードは保存しません）'
                    : '.ROBLOSECURITY (optional · passwords are never stored)'}
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    id="glassblox-session-cookie-input"
                    type="password"
                    autoComplete="off"
                    spellCheck={false}
                    value={cookieDraft}
                    onChange={(e) => setCookieDraft(e.target.value)}
                    placeholder={
                      isJa ? '保存後に自動で入力欄を消去します' : 'Input is cleared immediately after save'
                    }
                    className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-black/40 border border-white/15 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-sky-400/70"
                  />
                  <button
                    type="submit"
                    disabled={sessionBusy}
                    className="px-4 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-50 text-slate-950 text-xs font-bold whitespace-nowrap cursor-pointer"
                  >
                    {isJa ? '安全に保存' : 'Save Securely'}
                  </button>
                </div>
                {sessionFeedback && (
                  <p
                    className={`text-[11px] ${
                      sessionFeedback.ok ? 'text-emerald-300' : 'text-rose-300'
                    }`}
                  >
                    {sessionFeedback.text}
                  </p>
                )}
              </form>
            </div>

            {/* Footer with Prominent Complete Purge / Logout */}
            <div className="px-5 py-3.5 border-t border-white/10 bg-slate-950 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                disabled={sessionBusy}
                onClick={() => void handlePurgeAllSessions()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-500/20 hover:bg-rose-500/35 border border-rose-400/40 text-rose-200 text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                <Icon name="Trash2" size={13} fluent={false} />
                <span>{isJa ? 'ログアウト／完全消去' : 'Logout / Purge All'}</span>
              </button>
              <button
                type="button"
                onClick={handleCloseSessionSettings}
                className="px-4 py-2 rounded-xl bg-white/[0.1] hover:bg-white/[0.16] text-xs font-semibold text-white cursor-pointer"
              >
                {isJa ? '閉じる' : 'Done'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Step 14-4: TGLSC Isolated Launcher Modal */}
      {tglscModalGame && (
        <GlassBloxTglscModal
          isOpen={!!tglscModalGame}
          placeId={tglscModalGame.placeId}
          gameTitle={tglscModalGame.name}
          isJa={isJa}
          onClose={() => setTglscModalGame(null)}
          onOpenOfficialProxy={() => handleOpenOfficialViaProxy(tglscModalGame)}
        />
      )}
    </div>
  );
}

export default GlassbloxApp;
