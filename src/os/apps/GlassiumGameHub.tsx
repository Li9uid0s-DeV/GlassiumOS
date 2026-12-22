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
  toggleCloudGameFavorite,
  recordGameHistory,
  getLocalGameHistory,
  syncGameCloudSave,
  restoreGameCloudSave,
} from '../cloudSyncService';
import {
  GameHubItem,
  GameCategory,
  GameSourceType,
  getMergedGameCatalog,
} from './gameHubCatalog';
import {
  configureServiceWorkerWisp,
  ensureServiceWorkerReady,
  fetchHtmlViaProxyCascade,
  getDefaultBareUrl,
  getDefaultWispUrl,
  getServiceWorkerProxyUrl,
} from '../proxyService';
import { backendFetch } from '../backendConfig';
import { gameAudioEngine, GameAudioState } from './gameAudioEngine';
import { GameHubAudioPanel } from './GameHubAudioPanel';
import { GameHubOverlay } from './GameHubOverlay';

type HubScreen = 'home' | 'catalog' | 'play';
type SidebarFilter = 'All' | 'Recommended' | 'Favorite' | GameCategory;
type SourceFilter = 'All' | GameSourceType;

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

const liquidSurface: React.CSSProperties = {
  background: 'linear-gradient(155deg, rgba(16,22,38,0.72), rgba(8,12,24,0.82))',
  backdropFilter: 'blur(26px) saturate(180%)',
  boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.14), 0 18px 42px rgba(0,0,0,0.45)',
};

function GameCoverImage({
  src,
  title,
  category,
  icon,
  className = '',
}: {
  src?: string;
  title: string;
  category?: string;
  icon?: string;
  className?: string;
}) {
  const [failed, setFailed] = useState(!src);

  useEffect(() => {
    setFailed(!src);
  }, [src]);

  if (!src || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center gap-1.5 bg-gradient-to-br from-slate-800 via-indigo-950/90 to-slate-900 text-slate-100 select-none p-3 text-center ${className}`}
      >
        <div className="w-10 h-10 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center text-sky-300">
          {icon ? (
            <span className="material-symbols-rounded text-[20px]">{icon}</span>
          ) : (
            <Icon name="Gamepad2" size={20} fluent={false} />
          )}
        </div>
        <span className="text-xs font-bold text-white/90 line-clamp-1 max-w-full px-1">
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
      src={src}
      alt={title}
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
  const { language, resolvedAccentHex, resolvedAccentRgb, triggerDynamicIsland } = useOS();
  const isJa = language === 'ja';

  const [catalog, setCatalog] = useState<GameHubItem[]>(() => getMergedGameCatalog());
  const [screen, setScreen] = useState<HubScreen>('home');
  const [sidebarFilter, setSidebarFilter] = useState<SidebarFilter>('All');
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDetailGame, setSelectedDetailGame] = useState<GameHubItem | null>(null);
  const [activeShotIdx, setActiveShotIdx] = useState(0);

  // Active Playing Game + Multi-Mirror & OS Proxy Failover State
  const [playingGame, setPlayingGame] = useState<GameHubItem | null>(null);
  const [iframeKey, setIframeKey] = useState(0);
  const [mirrorIdx, setMirrorIdx] = useState(0);
  const [useOsProxy, setUseOsProxy] = useState(false);
  const [proxyResolvedUrl, setProxyResolvedUrl] = useState<string | null>(null);
  const [proxySrcDoc, setProxySrcDoc] = useState<string | null>(null);
  const [proxyLoading, setProxyLoading] = useState(false);
  const [probingMirror, setProbingMirror] = useState(false);
  const [verifiedExternalUrl, setVerifiedExternalUrl] = useState<string | null>(null);
  const [launchError, setLaunchError] = useState<string | null>(null);
  const [frameLoaded, setFrameLoaded] = useState(false);
  const [showSlowMirrorHint, setShowSlowMirrorHint] = useState(false);
  const [unityProgress, setUnityProgress] = useState(100);
  const [isUnityLoading, setIsUnityLoading] = useState(false);
  const launchGenRef = useRef(0);
  const probeAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      probeAbortRef.current?.abort();
    };
  }, []);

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

  // Listen for custom games registered from Files app
  useEffect(() => {
    const refresh = () => setCatalog(getMergedGameCatalog());
    window.addEventListener('glassium:custom-games-updated', refresh);
    return () => window.removeEventListener('glassium:custom-games-updated', refresh);
  }, []);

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

  // Active mirror list for external games
  const activeMirrorList = useMemo(() => {
    if (!playingGame || playingGame.nativeMode || playingGame.htmlContent) return [];
    return playingGame.mirrorUrls && playingGame.mirrorUrls.length > 0
      ? playingGame.mirrorUrls
      : [playingGame.url];
  }, [playingGame]);

  const activeExternalUrl = activeMirrorList[mirrorIdx] || playingGame?.url || '';

  // Pre-flight mirror reachability & status probe before putting an external URL into an iframe
  const probeMirrorUrl = useCallback(async (url: string, signal: AbortSignal): Promise<boolean> => {
    try {
      const timeoutSignal = AbortSignal.timeout(5500);
      const combinedSignal =
        typeof AbortSignal.any === 'function' ? AbortSignal.any([signal, timeoutSignal]) : signal;
      const res = await backendFetch(`/api/proxy?url=${encodeURIComponent(url)}&raw=1`, {
        method: 'GET',
        signal: combinedSignal,
      });
      if (!res.ok || res.status >= 400) {
        return false;
      }
      const xFrame = (res.headers.get('x-frame-options') || '').toLowerCase();
      if (xFrame.includes('deny') || xFrame.includes('sameorigin')) {
        return false;
      }
      const ct = (res.headers.get('content-type') || '').toLowerCase();
      if (ct.includes('text/html')) {
        const snippet = (await res.text()).slice(0, 1200).toLowerCase();
        if (
          snippet.includes('<title>404') ||
          snippet.includes('page not found') ||
          snippet.includes('site not found') ||
          snippet.includes('there isn\'t a github pages site here')
        ) {
          return false;
        }
      }
      return true;
    } catch {
      if (signal.aborted) return false;
      // If backend proxy probe itself failed due to network/CORS, fall back to a lightweight direct reachability check
      try {
        await fetch(url, { mode: 'no-cors', signal: AbortSignal.timeout(4000) });
        return true;
      } catch {
        return false;
      }
    }
  }, []);

  // Activate GlassiumOS Proxy Fallback (configure SW Wisp first -> SW Proxy -> HTML Cascade srcDoc)
  const activateOsProxyFallback = useCallback(
    async (targetUrl: string, gameTitle: string, gen?: number) => {
      if (!targetUrl || targetUrl.startsWith('native://') || targetUrl.startsWith('local://')) return;
      const expectedGen = gen ?? launchGenRef.current;
      setUseOsProxy(true);
      setProbingMirror(false);
      setVerifiedExternalUrl(null);
      setLaunchError(null);
      setProxyLoading(true);
      setProxySrcDoc(null);
      setProxyResolvedUrl(null);
      setFrameLoaded(false);
      try {
        // Send Wisp / Bare server configuration to Service Worker before verifying readiness
        configureServiceWorkerWisp(getDefaultWispUrl(), 'scramjet', 'auto', getDefaultBareUrl());
        const swReady = await ensureServiceWorkerReady();
        if (expectedGen !== launchGenRef.current) return;
        if (swReady) {
          setProxyResolvedUrl(getServiceWorkerProxyUrl(targetUrl, 'scramjet'));
          setProxyLoading(false);
          setIframeKey((k) => k + 1);
          triggerDynamicIsland(
            isJa ? 'OSプロキシ経由で読み込み中' : 'Loading via OS Proxy',
            gameTitle,
            'Shield'
          );
          return;
        }
      } catch {
        if (expectedGen !== launchGenRef.current) return;
      }
      try {
        const res = await fetchHtmlViaProxyCascade(targetUrl, 'auto');
        if (expectedGen !== launchGenRef.current) return;
        if (!res.html || res.html.trim().length < 40) {
          throw new Error('Empty proxy response');
        }
        const baseHref = res.finalUrl || targetUrl;
        const injected = res.html.includes('<base ')
          ? res.html
          : res.html.replace(/<head([^>]*)>/i, `<head$1><base href="${baseHref}">`);
        setProxySrcDoc(injected);
        setIframeKey((k) => k + 1);
        triggerDynamicIsland(
          isJa ? 'リレープロキシへ切替完了' : 'Relay Proxy Active',
          gameTitle,
          'Globe'
        );
      } catch {
        if (expectedGen !== launchGenRef.current) return;
        setLaunchError(
          isJa
            ? 'すべてのミラーおよび OS プロキシからの読み込みに失敗しました。回線状況を確認するか、別のミラー・新しいタブで開くをお試しください。'
            : 'Failed to load this game across all mirrors and OS Proxy. Check your connection or try opening it in a new tab.'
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
    async (game: GameHubItem, mirrors: string[], startIdx: number, gen: number) => {
      probeAbortRef.current?.abort();
      const controller = new AbortController();
      probeAbortRef.current = controller;

      setProbingMirror(true);
      setLaunchError(null);
      setVerifiedExternalUrl(null);
      setUseOsProxy(false);
      setProxyResolvedUrl(null);
      setProxySrcDoc(null);
      setFrameLoaded(false);
      setShowSlowMirrorHint(false);

      for (let idx = startIdx; idx < mirrors.length; idx++) {
        if (gen !== launchGenRef.current || controller.signal.aborted) return;
        setMirrorIdx(idx);
        const candidateUrl = mirrors[idx];
        const reachable = await probeMirrorUrl(candidateUrl, controller.signal);
        if (gen !== launchGenRef.current || controller.signal.aborted) return;

        if (reachable) {
          setProbingMirror(false);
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
      }

      if (gen !== launchGenRef.current || controller.signal.aborted) return;
      setProbingMirror(false);
      // All direct mirrors failed pre-flight probe -> automatically fall back to OS Proxy
      void activateOsProxyFallback(mirrors[0] || game.url, game.title, gen);
    },
    [activateOsProxyFallback, isJa, probeMirrorUrl, triggerDynamicIsland]
  );

  // Advance to next mirror or OS Proxy automatically / manually
  const switchToNextMirrorOrProxy = useCallback(
    (isAuto = false) => {
      if (!playingGame || activeMirrorList.length === 0) return;
      const gen = ++launchGenRef.current;
      probeAbortRef.current?.abort();

      if (!useOsProxy && mirrorIdx + 1 < activeMirrorList.length) {
        const nextIdx = mirrorIdx + 1;
        if (isAuto) {
          triggerDynamicIsland(
            isJa ? `ミラー ${nextIdx + 1} へ自動切替` : `Auto-switched to Mirror ${nextIdx + 1}`,
            playingGame.title,
            'RefreshCw'
          );
        }
        void probeAndMountMirror(playingGame, activeMirrorList, nextIdx, gen);
      } else if (!useOsProxy) {
        void activateOsProxyFallback(activeMirrorList[0], playingGame.title, gen);
      } else if (isAuto) {
        // Proxy mode itself timed out or failed -> surface explicit error instead of silent blank screen
        setProxyLoading(false);
        setLaunchError(
          isJa
            ? 'OSプロキシ経由での読み込みがタイムアウトしました。再試行するか、新しいタブで開いてください。'
            : 'Loading via OS Proxy timed out. Please retry or open the game in a new tab.'
        );
      } else {
        // Manual retry starting again from Mirror 1
        void probeAndMountMirror(playingGame, activeMirrorList, 0, gen);
      }
    },
    [activateOsProxyFallback, activeMirrorList, isJa, mirrorIdx, playingGame, probeAndMountMirror, triggerDynamicIsland, useOsProxy]
  );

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

  // Launch game handler (with Unity WebGL blur loader + Pre-flight mirror probe + Firestore cloud save restore)
  const launchGame = useCallback(
    async (game: GameHubItem) => {
      const gen = ++launchGenRef.current;
      probeAbortRef.current?.abort();

      setSelectedDetailGame(null);
      setPlayingGame(game);
      setScreen('play');
      setOverlayOpen(false);
      setChatOnlyOpen(false);
      setAudioPanelOpen(false);
      setMirrorIdx(0);
      setUseOsProxy(false);
      setProxyResolvedUrl(null);
      setProxySrcDoc(null);
      setProxyLoading(false);
      setProbingMirror(false);
      setVerifiedExternalUrl(null);
      setLaunchError(null);
      setFrameLoaded(Boolean(game.nativeMode || game.htmlContent));
      setShowSlowMirrorHint(false);
      setIframeKey((k) => k + 1);
      playStartTimeRef.current = Date.now();

      if (game.nativeMode) {
        onLaunchNativeMode(game.nativeMode);
      } else {
        onLaunchNativeMode(null);
      }

      if (game.engineType === 'Unity') {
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

      // For external iframe games, pre-flight probe mirrors before mounting iframe
      if (!game.nativeMode && !game.htmlContent) {
        const mirrors =
          game.mirrorUrls && game.mirrorUrls.length > 0 ? game.mirrorUrls : [game.url];
        void probeAndMountMirror(game, mirrors, 0, gen);
      }

      void recordGameHistory(game.id, game.title, 0, true).then(() => setHistoryMap(getLocalGameHistory()));
      const restored = await restoreGameCloudSave(game.id);
      if (restored) {
        triggerDynamicIsland(
          isJa ? 'クラウドセーブを復元しました' : 'Cloud Save Restored',
          game.title,
          'Cloud'
        );
      }
    },
    [isJa, onLaunchNativeMode, probeAndMountMirror, triggerDynamicIsland]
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
    if (playingGame && playStartTimeRef.current > 0) {
      const elapsedSec = Math.max(1, Math.round((Date.now() - playStartTimeRef.current) / 1000));
      void recordGameHistory(playingGame.id, playingGame.title, elapsedSec, false).then(() =>
        setHistoryMap(getLocalGameHistory())
      );
      void syncGameCloudSave(playingGame.id, {
        lastExitAt: Date.now(),
        elapsedSec,
      });
    }
    onLaunchNativeMode(null);
    setPlayingGame(null);
    setOverlayOpen(false);
    setChatOnlyOpen(false);
    setAudioPanelOpen(false);
    setScreen('home');
  }, [onLaunchNativeMode, playingGame]);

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
    const c0: GameHubItem[] = [];
    const c1: GameHubItem[] = [];
    const c2: GameHubItem[] = [];
    recommendedGames.forEach((g, idx) => {
      if (idx % 3 === 0) c0.push(g);
      else if (idx % 3 === 1) c1.push(g);
      else c2.push(g);
    });
    const pad = (arr: GameHubItem[]) => (arr.length >= 3 ? arr : [...arr, ...recommendedGames.slice(0, 3)]);
    return [pad(c0), pad(c1), pad(c2)];
  }, [recommendedGames]);

  // Filtered catalog items (Category + Source + Instant Search)
  const filteredGames = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return catalog.filter((g) => {
      if (sourceFilter !== 'All' && g.source !== sourceFilter) return false;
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
      const hay = `${g.title} ${g.titleJa || ''} ${g.category} ${g.source} ${g.tags.join(' ')} ${g.shortDescription} ${g.shortDescriptionJa}`.toLowerCase();
      return hay.includes(q);
    });
  }, [catalog, sidebarFilter, sourceFilter, favorites, searchQuery]);

  const recentGames = useMemo(() => {
    return Object.values(historyMap)
      .sort((a, b) => b.lastPlayedAt - a.lastPlayedAt)
      .slice(0, 3)
      .map((h) => catalog.find((g) => g.id === h.gameId))
      .filter((g): g is GameHubItem => Boolean(g));
  }, [historyMap, catalog]);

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
                        icon={g.icon}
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
                          icon={item.icon}
                          className="w-full h-full object-cover opacity-90 group-hover:opacity-100 transition-all duration-300"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/95 via-slate-950/35 to-transparent" />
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
            className="px-5 py-3.5 flex items-center justify-between gap-4 shrink-0"
            style={{
              background: 'rgba(10, 14, 26, 0.72)',
              backdropFilter: 'blur(24px) saturate(180%)',
              boxShadow: 'inset 0 -1px 0 rgba(255,255,255,0.08)',
            }}
          >
            <div className="flex items-center gap-3">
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

            <div className="flex-1 max-w-md relative">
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

            <div className="flex items-center gap-1.5 hidden lg:flex">
              {(['All', '3kh0', 'Fancade', 'Original'] as SourceFilter[]).map((src) => {
                const active = sourceFilter === src;
                const label =
                  src === 'All' ? (isJa ? '全ソース' : 'All Sources') : src;
                return (
                  <button
                    key={src}
                    type="button"
                    onClick={() => setSourceFilter(src)}
                    className="px-2.5 py-1 rounded-lg text-[11px] font-medium transition cursor-pointer whitespace-nowrap"
                    style={
                      active
                        ? {
                            background: `rgba(${resolvedAccentRgb}, 0.24)`,
                            color: '#ffffff',
                            boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.2)',
                          }
                        : {
                            background: 'rgba(255,255,255,0.05)',
                            color: 'rgba(255,255,255,0.6)',
                          }
                    }
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            <div className="text-xs font-mono tabular-nums text-white/50 hidden md:block whitespace-nowrap">
              {filteredGames.length} / {catalog.length}
            </div>
          </div>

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
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4 sm:gap-5 pb-12">
                  {filteredGames.map((game) => {
                    const isFav = favorites.includes(game.id);
                    const displayTitle = isJa ? game.titleJa || game.title : game.title;
                    return (
                      <div
                        key={game.id}
                        onClick={() => {
                          setSelectedDetailGame(game);
                          setActiveShotIdx(0);
                        }}
                        className="group relative rounded-2xl overflow-hidden cursor-pointer transition-all duration-300 hover:-translate-y-1 border border-white/12"
                        style={{
                          background: 'linear-gradient(160deg, rgba(20,27,46,0.92), rgba(10,14,26,0.96))',
                          backdropFilter: 'blur(24px) saturate(175%)',
                          boxShadow:
                            'inset 0 1px 0 rgba(255,255,255,0.16), 0 14px 32px rgba(0,0,0,0.45)',
                        }}
                      >
                        {/* Top 16:10 Cover with graceful placeholder */}
                        <div className="relative aspect-[16/10] w-full overflow-hidden bg-slate-900">
                          <GameCoverImage
                            src={game.coverImage}
                            title={displayTitle}
                            category={game.category}
                            icon={game.icon}
                            className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/20 to-transparent" />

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

                        {/* Bottom Row: Square Icon + High-Contrast Title + Category/Engine */}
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
                              <span className="material-symbols-rounded text-[18px]">{game.icon}</span>
                            </div>
                            <div className="min-w-0 flex-1">
                              <h3 className="text-sm font-bold text-white leading-snug line-clamp-2">
                                {displayTitle}
                              </h3>
                              <div className="text-[11px] text-slate-300 mt-0.5 truncate">
                                {game.category} · {game.source} · {game.engineType}
                              </div>
                            </div>
                          </div>

                          {/* Description + Instant Play Button */}
                          <div className="pt-2.5 mt-2.5 border-t border-white/10 space-y-2">
                            <p className="text-xs text-slate-300 leading-relaxed line-clamp-2">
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
                  <span className="material-symbols-rounded text-[24px]">{selectedDetailGame.icon}</span>
                </div>
                <div className="min-w-0">
                  <h2 className="text-xl font-bold tracking-tight truncate">
                    {isJa ? selectedDetailGame.titleJa || selectedDetailGame.title : selectedDetailGame.title}
                  </h2>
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

            {/* Multi-Screenshot Gallery */}
            <div className="space-y-2.5 mb-5">
              <div className="relative aspect-[16/9] w-full rounded-2xl overflow-hidden bg-black/40">
                <img
                  src={selectedDetailGame.screenshots[activeShotIdx] || selectedDetailGame.coverImage}
                  alt={selectedDetailGame.title}
                  referrerPolicy="no-referrer"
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

            {/* Bottom Row with Bottom-Right --os-accent Play Button with ▶ Triangle Icon */}
            <div className="flex items-center justify-between gap-4 pt-3 border-t border-white/[0.08]">
              <div className="text-xs text-white/45">
                {selectedDetailGame.tags.join(' · ')}
              </div>
              <button
                type="button"
                onClick={() => void launchGame(selectedDetailGame)}
                className="px-7 py-3 rounded-2xl text-sm font-bold text-black flex items-center gap-2.5 transition-transform duration-150 hover:scale-[1.03] active:scale-[0.98] cursor-pointer"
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
          ) : playingGame.htmlContent ? (
            /* Security: srcDoc runs on the parent origin if allow-same-origin is granted, which would expose
               parent DOM and localStorage (PIN hashes / BYOK keys). Keep srcDoc opaque with minimal permissions. */
            <iframe
              key={`${playingGame.id}-${iframeKey}`}
              srcDoc={playingGame.htmlContent}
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
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => void launchGame(playingGame)}
                    className="px-4 py-2 rounded-xl text-xs font-bold text-slate-950 cursor-pointer hover:brightness-110"
                    style={{ background: resolvedAccentHex }}
                  >
                    {isJa ? '再試行' : 'Retry'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void activateOsProxyFallback(activeMirrorList[0] || playingGame.url, playingGame.title)}
                    className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-white/10 hover:bg-white/15 text-white cursor-pointer"
                  >
                    {isJa ? 'OSプロキシ再試行' : 'Retry OS Proxy'}
                  </button>
                  {activeExternalUrl && (
                    <a
                      href={activeExternalUrl}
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
                    ? isJa
                      ? `ミラー ${mirrorIdx + 1}/${Math.max(1, activeMirrorList.length)} の接続を確認中...`
                      : `Checking Mirror ${mirrorIdx + 1}/${Math.max(1, activeMirrorList.length)}...`
                    : isJa
                    ? 'OSプロキシ経由で取得しています...'
                    : 'Connecting via OS Proxy...'}
                </div>
                <p className="text-xs text-slate-400">
                  {isJa
                    ? '応答しないミラーは自動的に次へ切り替えます'
                    : 'Unreachable mirrors automatically fail over to the next route'}
                </p>
              </div>
            </div>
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
          ) : (useOsProxy && proxyResolvedUrl) || verifiedExternalUrl ? (
            <iframe
              key={`${playingGame.id}-${mirrorIdx}-${useOsProxy ? 'proxy' : 'direct'}-${iframeKey}`}
              src={useOsProxy && proxyResolvedUrl ? proxyResolvedUrl : verifiedExternalUrl || activeExternalUrl}
              title={playingGame.title}
              onLoad={() => {
                setFrameLoaded(true);
                setShowSlowMirrorHint(false);
              }}
              onError={() => switchToNextMirrorOrProxy(true)}
              allow="autoplay; fullscreen; gamepad; pointer-lock"
              className="w-full h-full border-0"
              sandbox="allow-scripts allow-pointer-lock allow-same-origin allow-forms allow-popups allow-modals"
            />
          ) : null}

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

            {isRecording && (
              <span className="px-2 py-0.5 rounded-full bg-rose-500/25 text-rose-300 text-[10px] font-mono tabular-nums font-bold">
                ● REC {String(Math.floor(recordElapsedSec / 60)).padStart(2, '0')}:{String(recordElapsedSec % 60).padStart(2, '0')}
              </span>
            )}

            {!activeNativeMode && !playingGame.htmlContent && (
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
    </div>
  );
}
