import React, { useState, useEffect, useRef, useCallback } from 'react';
import { soundService } from '../soundService';
import { useOS } from '../OSContext';
import { FluentAppIcon } from '../FluentAppIcon';
import { backendFetch, resolveBackendUrl } from '../backendConfig';

type GraphicsBackend = 'webgpu' | 'webgl2';
type RenderQuality = 'low' | 'medium' | 'high' | 'ultra';
type AuthStatus = 'unauthenticated' | 'session-cookie' | 'proxy-login';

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

interface RobloxSessionState {
  status: AuthStatus;
  username: string;
  userId?: number;
  avatarUrl?: string;
  cookiePreview?: string;
  cookieRaw?: string;
}

const SESSION_STORAGE_KEY = 'glassblox_roblox_wasm_session_v1';
const SETTINGS_STORAGE_KEY = 'glassblox_wasm_graphics_v1';
const FAVORITES_STORAGE_KEY = 'glassblox_favorites_v1';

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
  { id: 'Favorites', labelJa: 'お気に入り', labelEn: 'Favorites', query: '__favorites__' },
];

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

function PlayTriangleIcon({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
      <polygon points="8,5 19,12 8,19" />
    </svg>
  );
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
    `/api/roblox/thumb?universeId=${encodeURIComponent(String(game.universeId))}&placeId=${encodeURIComponent(String(game.placeId))}&kind=${kind}`
  );
  const secondaryDirect = `https://www.roblox.com/asset-thumbnail/image?assetId=${game.placeId}&width=512&height=512&format=Png`;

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
        className={`flex items-center justify-center bg-gradient-to-br from-slate-800 via-slate-900 to-indigo-950 text-white/80 font-bold select-none ${className}`}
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
  const { openApp, triggerDynamicIsland, language } = useOS();
  const isJa = language === 'ja';

  const [rendererBackend, setRendererBackend] = useState<GraphicsBackend>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(SETTINGS_STORAGE_KEY) || '{}');
      if (saved.rendererBackend === 'webgpu' || saved.rendererBackend === 'webgl2') {
        return saved.rendererBackend;
      }
    } catch {
      // ignore
    }
    return 'webgl2';
  });
  const [renderQuality, setRenderQuality] = useState<RenderQuality>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(SETTINGS_STORAGE_KEY) || '{}');
      if (['low', 'medium', 'high', 'ultra'].includes(saved.renderQuality)) return saved.renderQuality;
    } catch {
      // ignore
    }
    return 'high';
  });
  const [fpsCap, setFpsCap] = useState<number>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(SETTINGS_STORAGE_KEY) || '{}');
      if (typeof saved.fpsCap === 'number') return saved.fpsCap;
    } catch {
      // ignore
    }
    return 60;
  });

  useEffect(() => {
    try {
      localStorage.setItem(
        SETTINGS_STORAGE_KEY,
        JSON.stringify({ rendererBackend, renderQuality, fpsCap })
      );
    } catch {
      // ignore
    }
  }, [rendererBackend, renderQuality, fpsCap]);

  const [session, setSession] = useState<RobloxSessionState>(() => {
    try {
      const raw = localStorage.getItem(SESSION_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as RobloxSessionState;
        if (parsed && parsed.status && parsed.status !== 'unauthenticated') return parsed;
      }
    } catch {
      // ignore
    }
    return { status: 'unauthenticated', username: '' };
  });

  const [favoriteGames, setFavoriteGames] = useState<RobloxGameItem[]>(() => {
    try {
      const raw = localStorage.getItem(FAVORITES_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore
    }
    return [];
  });

  useEffect(() => {
    try {
      localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(favoriteGames));
    } catch {
      // ignore
    }
  }, [favoriteGames]);

  const [sessionIdInput, setSessionIdInput] = useState('');
  const [showCookieText, setShowCookieText] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState('');
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [showProxyLoginFrame, setShowProxyLoginFrame] = useState(false);
  const [showSettingsDrawer, setShowSettingsDrawer] = useState(false);

  const [activeCategory, setActiveCategory] = useState('Popular');
  const [searchQuery, setSearchQuery] = useState('');
  const [games, setGames] = useState<RobloxGameItem[]>(CURATED_ROBLOX_EXPERIENCES);
  const [isSearching, setIsSearching] = useState(false);
  const [selectedGame, setSelectedGame] = useState<RobloxGameItem>(CURATED_ROBLOX_EXPERIENCES[0]);
  const [directPlaceId, setDirectPlaceId] = useState('');

  const [runningGame, setRunningGame] = useState<RobloxGameItem | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  // Hydrate curated catalog with live Roblox icons, votes (likeRatio), and player counts on mount
  useEffect(() => {
    let cancelled = false;
    const ids = CURATED_ROBLOX_EXPERIENCES.map((g) => g.universeId).join(',');
    backendFetch(`/api/roblox/search?universeIds=${encodeURIComponent(ids)}`)
      .then(async (res) => {
        if (!res.ok) return null;
        return res.json();
      })
      .then((data) => {
        if (cancelled || !data || !Array.isArray(data.items) || data.items.length === 0) return;
        const map = new Map<number, RobloxGameItem>();
        for (const item of data.items as RobloxGameItem[]) {
          map.set(item.universeId, item);
        }
        setGames((prev) =>
          prev.map((g) => {
            const live = map.get(g.universeId);
            return live ? { ...g, ...live } : g;
          })
        );
        setSelectedGame((prev) => {
          const live = map.get(prev.universeId);
          return live ? { ...prev, ...live } : prev;
        });
      })
      .catch(() => {
        // retain curated values cleanly
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const persistSession = (next: RobloxSessionState) => {
    setSession(next);
    try {
      localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const toggleFavorite = (game: RobloxGameItem) => {
    soundService.playClick();
    setFavoriteGames((prev) => {
      const exists = prev.some((f) => f.placeId === game.placeId);
      const next = exists ? prev.filter((f) => f.placeId !== game.placeId) : [game, ...prev];
      if (activeCategory === 'Favorites') {
        setGames(next);
      }
      return next;
    });
  };

  const handleSearchGames = useCallback(
    async (queryText: string) => {
      const clean = queryText.trim();
      if (clean === '__favorites__') {
        setGames(favoriteGames);
        if (favoriteGames.length > 0) setSelectedGame(favoriteGames[0]);
        return;
      }

      if (!clean) {
        setGames(CURATED_ROBLOX_EXPERIENCES);
        setSelectedGame(CURATED_ROBLOX_EXPERIENCES[0]);
        return;
      }

      setIsSearching(true);
      try {
        const res = await backendFetch(`/api/roblox/search?q=${encodeURIComponent(clean)}`);
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data.items) && data.items.length > 0) {
            setGames(data.items);
            setSelectedGame(data.items[0]);
            return;
          }
        }
        const qLower = clean.toLowerCase();
        const filtered = CURATED_ROBLOX_EXPERIENCES.filter(
          (g) =>
            g.name.toLowerCase().includes(qLower) ||
            g.creatorName.toLowerCase().includes(qLower) ||
            (g.genre || '').toLowerCase().includes(qLower)
        );
        const resultList = filtered.length > 0 ? filtered : CURATED_ROBLOX_EXPERIENCES;
        setGames(resultList);
        setSelectedGame(resultList[0]);
      } catch {
        setGames(CURATED_ROBLOX_EXPERIENCES);
      } finally {
        setIsSearching(false);
      }
    },
    [favoriteGames]
  );

  const handleSubmitSessionId = async (e: React.FormEvent) => {
    e.preventDefault();
    const rawCookie = sessionIdInput.trim();
    if (!rawCookie) return;
    setAuthLoading(true);
    setAuthError('');

    try {
      const res = await backendFetch('/api/roblox/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cookie: rawCookie }),
      });

      if (res.ok) {
        const data = await res.json();
        if (data.valid) {
          persistSession({
            status: 'session-cookie',
            username: data.username || 'Roblox Player',
            userId: data.userId,
            avatarUrl: data.avatarUrl,
            cookiePreview: `${rawCookie.slice(0, 14)}••••${rawCookie.slice(-6)}`,
            cookieRaw: rawCookie,
          });
          setShowAuthModal(false);
          setSessionIdInput('');
          soundService.playOpen();
          triggerDynamicIsland('Glassblox', `${data.username || 'Player'}`, 'CheckCircle2');
          return;
        }
        setAuthError(data.error || (isJa ? 'セッションIDが無効です' : 'Invalid Session ID'));
      } else {
        setAuthError(isJa ? 'セッション確認に失敗しました' : 'Failed to verify session');
      }
    } catch {
      setAuthError(isJa ? 'バックエンドサーバーに接続できません' : 'Unable to reach backend server');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleConfirmProxyLogin = () => {
    soundService.playOpen();
    persistSession({
      status: 'proxy-login',
      username: 'Roblox Proxy',
    });
    setShowProxyLoginFrame(false);
    setShowAuthModal(false);
    triggerDynamicIsland('Glassblox', isJa ? 'Proxy ログイン完了' : 'Proxy Login Ready', 'ShieldCheck');
  };

  const handleLogoutSession = () => {
    soundService.playClick();
    setRunningGame(null);
    persistSession({ status: 'unauthenticated', username: '' });
  };

  const handleLaunchGame = (game: RobloxGameItem) => {
    if (session.status === 'unauthenticated') {
      soundService.playNotify();
      setSelectedGame(game);
      setShowAuthModal(true);
      return;
    }
    soundService.playOpen();
    setSelectedGame(game);
    setRunningGame(game);
    triggerDynamicIsland('Glassblox', game.name, 'Gamepad2');
  };

  const handleLaunchByPlaceId = (e: React.FormEvent) => {
    e.preventDefault();
    const numericId = Number(directPlaceId.replace(/[^\d]/g, ''));
    if (!numericId) return;
    handleLaunchGame({
      universeId: numericId,
      placeId: numericId,
      name: `Place #${numericId}`,
      creatorName: 'Direct Place ID',
      playing: 0,
      visits: 0,
      thumbnailUrl: `https://www.roblox.com/asset-thumbnail/image?assetId=${numericId}&width=512&height=512&format=Png`,
      genre: 'Experience',
    });
  };

  const toggleFullscreen = useCallback(async () => {
    soundService.playClick();
    try {
      if (!document.fullscreenElement && rootRef.current) {
        await rootRef.current.requestFullscreen();
        setIsFullscreen(true);
      } else if (document.fullscreenElement) {
        await document.exitFullscreen();
        setIsFullscreen(false);
      }
    } catch {
      setIsFullscreen((v) => !v);
    }
  }, []);

  const isAuthenticated = session.status !== 'unauthenticated';
  const selectedRatio = getLikeRatio(selectedGame);
  const selectedIsFav = favoriteGames.some((f) => f.placeId === selectedGame.placeId);

  const wasmRuntimeIframeUrl = runningGame
    ? resolveBackendUrl(
        `/api/roblox/wasm-proxy?placeId=${encodeURIComponent(String(runningGame.placeId))}&renderer=${encodeURIComponent(rendererBackend)}&quality=${encodeURIComponent(renderQuality)}&fps=${encodeURIComponent(String(fpsCap))}${
          session.cookieRaw ? `&session=${encodeURIComponent(session.cookieRaw)}` : ''
        }`
      )
    : '';

  const proxyLoginIframeUrl = resolveBackendUrl(
    `/api/proxy?url=${encodeURIComponent('https://www.roblox.com/login')}`
  );

  return (
    <div
      ref={rootRef}
      className="h-full w-full flex flex-col bg-[#111216] text-white select-none overflow-hidden"
    >
      {/* Roblox Client Top Header */}
      <header className="h-14 px-4 border-b border-white/10 bg-[#191b21] flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <FluentAppIcon name="glassblox" size={32} className="shrink-0" />
          <span className="font-bold text-base tracking-tight truncate">Glassblox</span>
        </div>

        {/* Center Search Bar (Official Roblox style) */}
        {!runningGame && !showProxyLoginFrame && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setActiveCategory('Popular');
              void handleSearchGames(searchQuery);
            }}
            className="hidden md:flex flex-1 max-w-md items-center gap-2 h-9 px-3 rounded-lg bg-[#111216] border border-white/10 focus-within:border-white/30"
          >
            <span className="material-symbols-rounded text-[18px] text-white/50">search</span>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={isJa ? '検索' : 'Search'}
              className="flex-1 bg-transparent text-xs text-white outline-none placeholder:text-white/40"
            />
            {isSearching && (
              <span className="material-symbols-rounded text-[16px] text-white/60 animate-spin">
                progress_activity
              </span>
            )}
          </form>
        )}

        <div className="flex items-center gap-2 shrink-0">
          {/* WebGPU / WebGL Switch */}
          <div className="hidden sm:flex items-center rounded-lg bg-[#111216] border border-white/10 p-0.5">
            <button
              type="button"
              onClick={() => setRendererBackend('webgpu')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition cursor-pointer ${
                rendererBackend === 'webgpu' ? 'bg-white text-[#111216]' : 'text-white/60 hover:text-white'
              }`}
            >
              WebGPU
            </button>
            <button
              type="button"
              onClick={() => setRendererBackend('webgl2')}
              className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition cursor-pointer ${
                rendererBackend === 'webgl2' ? 'bg-white text-[#111216]' : 'text-white/60 hover:text-white'
              }`}
            >
              WebGL
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowSettingsDrawer((v) => !v)}
            className={`w-8 h-8 rounded-lg border flex items-center justify-center transition cursor-pointer ${
              showSettingsDrawer
                ? 'bg-white text-[#111216] border-white'
                : 'bg-white/5 border-white/10 text-white/80 hover:bg-white/10'
            }`}
            title={isJa ? '描画設定' : 'Graphics Settings'}
          >
            <span className="material-symbols-rounded text-[18px]">tune</span>
          </button>

          {isAuthenticated ? (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setShowAuthModal(true)}
                className="h-8 px-2.5 rounded-lg bg-white/10 hover:bg-white/15 border border-white/10 text-xs font-semibold flex items-center gap-2 cursor-pointer"
              >
                {session.avatarUrl ? (
                  <img
                    src={session.avatarUrl}
                    alt={session.username}
                    referrerPolicy="no-referrer"
                    className="w-5 h-5 rounded-full object-cover"
                  />
                ) : (
                  <span className="material-symbols-rounded text-[16px] text-emerald-400">person</span>
                )}
                <span className="max-w-[100px] truncate">{session.username}</span>
              </button>
              <button
                type="button"
                onClick={handleLogoutSession}
                className="w-8 h-8 rounded-lg bg-white/5 hover:bg-rose-500/20 text-white/60 hover:text-rose-300 flex items-center justify-center transition cursor-pointer"
                title={isJa ? 'ログアウト' : 'Sign Out'}
              >
                <span className="material-symbols-rounded text-[16px]">logout</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setShowAuthModal(true)}
              className="h-8 px-3 rounded-lg bg-white hover:bg-white/90 text-[#111216] text-xs font-bold flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
            >
              <span className="material-symbols-rounded text-[16px]">login</span>
              <span>{isJa ? 'ログイン' : 'Sign In'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={toggleFullscreen}
            className="w-8 h-8 rounded-lg bg-white/5 hover:bg-white/15 border border-white/10 text-white flex items-center justify-center transition cursor-pointer"
            title={isFullscreen ? (isJa ? '全画面解除' : 'Exit Fullscreen') : isJa ? '全画面' : 'Fullscreen'}
          >
            <span className="material-symbols-rounded text-[17px]">
              {isFullscreen ? 'fullscreen_exit' : 'fullscreen'}
            </span>
          </button>
        </div>
      </header>

      {/* Collapsible Graphics Settings Drawer */}
      {showSettingsDrawer && (
        <div className="bg-[#191b21] border-b border-white/10 px-5 py-3.5 text-xs grid grid-cols-1 md:grid-cols-3 gap-4 shrink-0">
          <div className="space-y-1.5">
            <div className="font-semibold text-white/70">
              {isJa ? 'グラフィックス API' : 'Graphics API'}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setRendererBackend('webgpu')}
                className={`py-2 px-3 rounded-lg border font-bold cursor-pointer ${
                  rendererBackend === 'webgpu'
                    ? 'bg-white text-[#111216] border-white'
                    : 'bg-[#111216] border-white/10 text-white/70'
                }`}
              >
                WebGPU
              </button>
              <button
                type="button"
                onClick={() => setRendererBackend('webgl2')}
                className={`py-2 px-3 rounded-lg border font-bold cursor-pointer ${
                  rendererBackend === 'webgl2'
                    ? 'bg-white text-[#111216] border-white'
                    : 'bg-[#111216] border-white/10 text-white/70'
                }`}
              >
                WebGL 2
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="font-semibold text-white/70">
              {isJa ? 'グラフィック品質' : 'Graphics Quality'}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(['low', 'medium', 'high', 'ultra'] as RenderQuality[]).map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => setRenderQuality(q)}
                  className={`px-3 py-1.5 rounded-lg border text-[11px] font-bold uppercase cursor-pointer ${
                    renderQuality === q
                      ? 'bg-white text-[#111216] border-white'
                      : 'bg-[#111216] border-white/10 text-white/70'
                  }`}
                >
                  {q}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="font-semibold text-white/70">
              {isJa ? 'フレームレート上限' : 'Frame Rate Cap'}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {[30, 60, 120, 0].map((cap) => (
                <button
                  key={cap}
                  type="button"
                  onClick={() => setFpsCap(cap)}
                  className={`px-3 py-1.5 rounded-lg border text-[11px] font-mono cursor-pointer ${
                    fpsCap === cap
                      ? 'bg-white text-[#111216] border-white font-bold'
                      : 'bg-[#111216] border-white/10 text-white/70'
                  }`}
                >
                  {cap === 0 ? (isJa ? '無制限' : 'Unlimited') : `${cap} FPS`}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Main Content */}
      {runningGame ? (
        <div className="flex-1 flex flex-col min-h-0 bg-black">
          <div className="h-11 px-4 bg-[#191b21] border-b border-white/10 flex items-center justify-between gap-3 text-xs shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => setRunningGame(null)}
                className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-white font-semibold flex items-center gap-1 cursor-pointer shrink-0"
              >
                <span className="material-symbols-rounded text-[15px]">arrow_back</span>
                <span>{isJa ? '戻る' : 'Back'}</span>
              </button>
              <span className="font-bold text-white truncate">{runningGame.name}</span>
              <span className="text-[11px] font-mono text-white/50 shrink-0">
                {rendererBackend.toUpperCase()} · {fpsCap === 0 ? 'MAX' : `${fpsCap} FPS`}
              </span>
            </div>

            <button
              type="button"
              onClick={() =>
                openApp('browser', { payload: { url: `https://www.roblox.com/games/${runningGame.placeId}` } })
              }
              className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-white/80 text-[11px] cursor-pointer shrink-0"
            >
              {isJa ? 'ブラウザで開く' : 'Open in Browser'}
            </button>
          </div>

          <div className="flex-1 relative min-h-0">
            <iframe
              key={`${runningGame.placeId}-${rendererBackend}-${renderQuality}-${fpsCap}`}
              src={wasmRuntimeIframeUrl}
              title={runningGame.name}
              className="w-full h-full border-0 bg-[#111216]"
              sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-modals allow-pointer-lock"
              allow="autoplay; fullscreen; gamepad; pointer-lock"
            />
          </div>
        </div>
      ) : showProxyLoginFrame ? (
        <div className="flex-1 flex flex-col min-h-0 bg-black">
          <div className="px-4 py-2.5 bg-[#191b21] border-b border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowProxyLoginFrame(false)}
                className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-white flex items-center gap-1 cursor-pointer"
              >
                <span className="material-symbols-rounded text-[15px]">arrow_back</span>
                <span>{isJa ? '戻る' : 'Back'}</span>
              </button>
              <span className="font-semibold">{isJa ? 'Roblox ログイン' : 'Roblox Sign In'}</span>
            </div>
            <button
              type="button"
              onClick={handleConfirmProxyLogin}
              className="px-3.5 py-1.5 rounded-lg bg-[#00b06f] hover:bg-[#10c984] text-white font-bold text-xs cursor-pointer flex items-center gap-1.5"
            >
              <span className="material-symbols-rounded text-[16px]">check_circle</span>
              <span>{isJa ? 'ログイン完了' : 'Complete Login'}</span>
            </button>
          </div>
          <iframe
            src={proxyLoginIframeUrl}
            title="Roblox Login"
            className="flex-1 w-full border-0 bg-white"
            sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-modals"
          />
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto p-4 md:p-5 space-y-5">
          {/* Auth Prompt Strip when Logged Out */}
          {!isAuthenticated && (
            <div className="p-3.5 rounded-xl bg-[#191b21] border border-white/10 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-xs">
                <span className="material-symbols-rounded text-[20px] text-amber-400">key</span>
                <span className="font-medium text-white/90">
                  {isJa
                    ? 'プレイには Session ID の入力または Proxy ログインが必要です'
                    : 'Enter a Session ID or sign in via Proxy to play'}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowAuthModal(true)}
                  className="px-3 py-1.5 rounded-lg bg-white text-[#111216] font-bold text-xs cursor-pointer"
                >
                  Session ID
                </button>
                <button
                  type="button"
                  onClick={() => setShowProxyLoginFrame(true)}
                  className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-white font-semibold text-xs cursor-pointer"
                >
                  {isJa ? 'Proxy ログイン' : 'Proxy Sign In'}
                </button>
              </div>
            </div>
          )}

          {/* Mobile Search + Place ID Direct Bar */}
          <div className="grid grid-cols-1 md:grid-cols-[1fr_260px] gap-2.5">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setActiveCategory('Popular');
                void handleSearchGames(searchQuery);
              }}
              className="flex md:hidden items-center gap-2 px-3 py-2 rounded-xl bg-[#191b21] border border-white/10"
            >
              <span className="material-symbols-rounded text-[18px] text-white/50">search</span>
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={isJa ? 'ゲームを検索' : 'Search games'}
                className="flex-1 bg-transparent text-xs text-white outline-none"
              />
            </form>

            <div className="flex flex-wrap items-center gap-1.5">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    soundService.playClick();
                    setActiveCategory(cat.id);
                    if (cat.id !== 'Favorites') setSearchQuery(cat.query);
                    void handleSearchGames(cat.query);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                    activeCategory === cat.id
                      ? 'bg-white text-[#111216]'
                      : 'bg-[#191b21] text-white/75 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  {isJa ? cat.labelJa : cat.labelEn}
                  {cat.id === 'Favorites' && favoriteGames.length > 0 && ` (${favoriteGames.length})`}
                </button>
              ))}
            </div>

            <form
              onSubmit={handleLaunchByPlaceId}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[#191b21] border border-white/10 focus-within:border-white/30"
            >
              <input
                type="text"
                value={directPlaceId}
                onChange={(e) => setDirectPlaceId(e.target.value)}
                placeholder={isJa ? 'Place ID で起動' : 'Launch by Place ID'}
                className="flex-1 bg-transparent text-xs text-white outline-none font-mono placeholder:text-white/35 min-w-0"
              />
              <button
                type="submit"
                aria-label={isJa ? '起動' : 'Launch'}
                className="w-8 h-7 rounded-lg bg-[#00b06f] hover:bg-[#10c984] text-white flex items-center justify-center cursor-pointer shrink-0"
              >
                <PlayTriangleIcon className="w-4 h-4" />
              </button>
            </form>
          </div>

          {/* Official Client-Style Selected Experience Detail Panel */}
          <div className="rounded-2xl bg-[#191b21] border border-white/10 overflow-hidden grid grid-cols-1 lg:grid-cols-[1.25fr_1fr]">
            <div className="relative aspect-video lg:aspect-auto lg:min-h-[260px] bg-black overflow-hidden">
              <GameArtwork game={selectedGame} kind="media" className="w-full h-full" />
              <div className="absolute inset-0 bg-gradient-to-t from-[#191b21] via-transparent to-transparent opacity-60 pointer-events-none" />
            </div>

            <div className="p-5 flex flex-col justify-between gap-4">
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h2 className="text-xl font-bold tracking-tight text-white truncate">
                      {selectedGame.name}
                    </h2>
                    <div className="text-xs text-white/60 mt-0.5">
                      {isJa ? '作成者:' : 'By'}{' '}
                      <span className="text-white/85 font-medium">{selectedGame.creatorName}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => toggleFavorite(selectedGame)}
                    className={`w-9 h-9 rounded-xl border flex items-center justify-center transition cursor-pointer shrink-0 ${
                      selectedIsFav
                        ? 'bg-amber-400/20 border-amber-400/50 text-amber-300'
                        : 'bg-white/5 border-white/10 text-white/60 hover:text-white'
                    }`}
                    title={isJa ? 'お気に入り' : 'Favorite'}
                  >
                    <span className="material-symbols-rounded text-[20px]">
                      {selectedIsFav ? 'star' : 'star_outline'}
                    </span>
                  </button>
                </div>

                {selectedGame.description && (
                  <p className="text-xs text-white/65 line-clamp-2 leading-relaxed">
                    {selectedGame.description}
                  </p>
                )}

                {/* Authentic Roblox Stats Grid */}
                <div className="grid grid-cols-3 gap-2 pt-1">
                  <div className="p-2.5 rounded-xl bg-[#111216] border border-white/5">
                    <div className="text-[10px] text-white/50">{isJa ? 'プレイ中' : 'Active'}</div>
                    <div className="text-xs font-bold tabular-nums mt-0.5">
                      {formatCompactCount(selectedGame.playing)}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-[#111216] border border-white/5">
                    <div className="text-[10px] text-white/50">{isJa ? 'いいね率' : 'Rating'}</div>
                    <div className="text-xs font-bold tabular-nums mt-0.5 flex items-center gap-1">
                      <span className="material-symbols-rounded text-[14px] text-emerald-400">thumb_up</span>
                      <span>{selectedRatio !== null ? `${selectedRatio}%` : '—'}</span>
                    </div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-[#111216] border border-white/5">
                    <div className="text-[10px] text-white/50">{isJa ? '訪問数' : 'Visits'}</div>
                    <div className="text-xs font-bold tabular-nums mt-0.5">
                      {formatCompactCount(selectedGame.visits)}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-[#111216] border border-white/5">
                    <div className="text-[10px] text-white/50">{isJa ? 'サーバー上限' : 'Server Size'}</div>
                    <div className="text-xs font-bold tabular-nums mt-0.5">
                      {selectedGame.maxPlayers
                        ? isJa
                          ? `${selectedGame.maxPlayers}人`
                          : `${selectedGame.maxPlayers}`
                        : '—'}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-[#111216] border border-white/5">
                    <div className="text-[10px] text-white/50">{isJa ? 'お気に入り' : 'Favorites'}</div>
                    <div className="text-xs font-bold tabular-nums mt-0.5">
                      {formatCompactCount(selectedGame.favoritedCount)}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-[#111216] border border-white/5">
                    <div className="text-[10px] text-white/50">{isJa ? 'ジャンル' : 'Genre'}</div>
                    <div className="text-xs font-bold truncate mt-0.5">
                      {selectedGame.genre || 'All'}
                    </div>
                  </div>
                </div>

                {/* Like / Dislike Ratio Bar */}
                {selectedRatio !== null && (
                  <div className="space-y-1 pt-0.5">
                    <div className="flex items-center justify-between text-[11px] text-white/60 tabular-nums">
                      <span className="flex items-center gap-1 text-emerald-400 font-semibold">
                        <span className="material-symbols-rounded text-[13px]">thumb_up</span>
                        {formatCompactCount(selectedGame.upVotes)}
                      </span>
                      <span className="flex items-center gap-1 text-white/45">
                        {formatCompactCount(selectedGame.downVotes)}
                        <span className="material-symbols-rounded text-[13px]">thumb_down</span>
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-white/15 overflow-hidden">
                      <div
                        className="h-full bg-[#00b06f] rounded-full transition-all duration-300"
                        style={{ width: `${selectedRatio}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Minimalist Centered Triangle Play Button */}
              <button
                type="button"
                onClick={() => handleLaunchGame(selectedGame)}
                aria-label={isJa ? 'プレイ' : 'Play'}
                title={selectedGame.name}
                className="w-full h-12 rounded-xl bg-[#00b06f] hover:bg-[#10c984] active:scale-[0.99] text-white flex items-center justify-center transition cursor-pointer shadow-lg shadow-emerald-950/40"
              >
                <PlayTriangleIcon className="w-7 h-7" />
              </button>
            </div>
          </div>

          {/* Roblox Experience Grid */}
          {games.length === 0 ? (
            <div className="p-10 rounded-2xl bg-[#191b21] border border-white/10 text-center text-xs text-white/55">
              {activeCategory === 'Favorites'
                ? isJa
                  ? 'お気に入りのゲームはまだありません'
                  : 'No favorite games yet'
                : isJa
                  ? '該当するゲームが見つかりませんでした'
                  : 'No matching games found'}
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-3.5">
              {games.map((game) => {
                const active = selectedGame.placeId === game.placeId;
                const ratio = getLikeRatio(game);
                return (
                  <div
                    key={game.placeId}
                    onClick={() => setSelectedGame(game)}
                    className={`rounded-xl bg-[#191b21] border overflow-hidden transition cursor-pointer flex flex-col group ${
                      active ? 'border-white/50' : 'border-white/10 hover:border-white/25'
                    }`}
                  >
                    {/* Square Game Artwork + Hover Play Triangle */}
                    <div className="relative aspect-square bg-[#111216] overflow-hidden">
                      <GameArtwork
                        game={game}
                        kind="icon"
                        className="w-full h-full group-hover:scale-[1.03] transition-transform duration-200"
                      />
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleLaunchGame(game);
                        }}
                        aria-label={isJa ? 'プレイ' : 'Play'}
                        title={game.name}
                        className="absolute bottom-2 right-2 w-10 h-10 rounded-xl bg-[#00b06f] hover:bg-[#10c984] text-white flex items-center justify-center shadow-lg transition cursor-pointer"
                      >
                        <PlayTriangleIcon className="w-5 h-5" />
                      </button>
                    </div>

                    <div className="p-2.5 flex-1 flex flex-col justify-between gap-1.5">
                      <div className="font-bold text-xs text-white truncate" title={game.name}>
                        {game.name}
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-white/55 tabular-nums">
                        <span className="flex items-center gap-0.5">
                          <span className="material-symbols-rounded text-[13px] text-emerald-400">
                            thumb_up
                          </span>
                          <span>{ratio !== null ? `${ratio}%` : '—'}</span>
                        </span>
                        <span className="flex items-center gap-0.5">
                          <span className="material-symbols-rounded text-[13px]">group</span>
                          <span>{formatCompactCount(game.playing)}</span>
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Auth Modal (.ROBLOSECURITY Session ID OR Proxy Login) */}
      {showAuthModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-[#191b21] border border-white/15 p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="font-bold text-sm">
                {isJa ? 'Roblox アカウント認証' : 'Roblox Account Sign In'}
              </div>
              <button
                type="button"
                onClick={() => setShowAuthModal(false)}
                className="w-7 h-7 rounded-lg hover:bg-white/10 flex items-center justify-center text-white/60 hover:text-white cursor-pointer"
              >
                <span className="material-symbols-rounded text-[17px]">close</span>
              </button>
            </div>

            <form onSubmit={handleSubmitSessionId} className="space-y-3">
              <label className="block text-xs font-semibold text-white/80">
                {isJa ? '1. セッションID (.ROBLOSECURITY)' : '1. Session ID (.ROBLOSECURITY)'}
              </label>
              <div className="flex items-center gap-2 bg-[#111216] border border-white/15 rounded-xl px-3 py-2 focus-within:border-white/40">
                <input
                  type={showCookieText ? 'text' : 'password'}
                  value={sessionIdInput}
                  onChange={(e) => setSessionIdInput(e.target.value)}
                  placeholder="_|WARNING:-DO-NOT-SHARE-THIS..."
                  className="flex-1 bg-transparent text-xs text-white font-mono outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowCookieText((v) => !v)}
                  className="text-white/50 hover:text-white cursor-pointer"
                >
                  <span className="material-symbols-rounded text-[16px]">
                    {showCookieText ? 'visibility_off' : 'visibility'}
                  </span>
                </button>
              </div>
              {authError && <div className="text-xs text-rose-400">{authError}</div>}
              <button
                type="submit"
                disabled={authLoading || !sessionIdInput.trim()}
                className="w-full py-2.5 rounded-xl bg-white hover:bg-white/90 disabled:opacity-40 text-[#111216] font-bold text-xs cursor-pointer"
              >
                {authLoading
                  ? isJa
                    ? '確認中...'
                    : 'Verifying...'
                  : isJa
                    ? 'Session ID でログイン'
                    : 'Sign In with Session ID'}
              </button>
            </form>

            <div className="pt-3 border-t border-white/10 space-y-2">
              <div className="text-xs font-semibold text-white/80">
                {isJa ? '2. Proxy でログイン' : '2. Sign In via Proxy'}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowAuthModal(false);
                    setShowProxyLoginFrame(true);
                  }}
                  className="py-2.5 px-3 rounded-xl bg-white/10 hover:bg-white/15 text-white font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <span className="material-symbols-rounded text-[16px]">public</span>
                  <span>{isJa ? 'アプリ内 Proxy' : 'In-App Proxy'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowAuthModal(false);
                    openApp('browser', { payload: { url: 'https://www.roblox.com/login' } });
                  }}
                  className="py-2.5 px-3 rounded-xl bg-white/10 hover:bg-white/15 text-white font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <span className="material-symbols-rounded text-[16px]">open_in_new</span>
                  <span>{isJa ? 'ブラウザで開く' : 'Open in Browser'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default GlassbloxApp;
