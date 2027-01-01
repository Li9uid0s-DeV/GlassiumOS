import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ClipboardCopy, Sun } from 'lucide-react';
import { useOS } from './OSContext';
import { formatWakeLockReasonLabel } from './wakeLockManager';
import { TASKBAR_APPS, AppId, getLocalizedAppTitle } from './types';
import { Icon } from './Icon';
import { MaterialSymbol } from './MaterialSymbols';
import { AIAssistant } from './AIAssistant';
import { AppLogo } from './AppLogo';
import { requestAIChat } from './aiClient';
import {
  getMusicState,
  subscribeMusicState,
  nextMusicTrack,
  prevMusicTrack,
  MusicPlayerState,
} from './musicBridge';
import { globalAudio } from './globalAudioManager';
import { Glassium6BetaConfig, loadGlassium6BetaConfig } from './glasispectMaterialEngine';
import { Glassium6TaskbarRenderer } from './Glassium6BetaOverlay';
import { NextGenTaskbar, TaskbarEdgePosition } from './NextGenTaskbar';
import { LiveClipTrayModal } from './LiveClipTrayModal';
import {
  loadStealthCloakConfig,
  launchStealthAboutBlank,
  isStealthNoticeAcknowledged,
} from './stealthLaunch';
import { StealthNoticeModal } from './StealthNoticeModal';
import { doesWindowOverlapShellEdge } from './shellLayout';
import { useShellEdgeReveal, getEdgeSensorPositionClass } from './useShellEdgeReveal';

interface TaskbarProps {
  onLock?: () => void;
}

const SEARCHABLE_APPS: { appId: AppId; keywords: string; icon: string }[] = [
  { appId: 'browser', keywords: 'web internet search browser ブラウザ', icon: 'Globe' },
  { appId: 'notepad', keywords: 'text code note editor メモ エディタ', icon: 'FileText' },
  { appId: 'terminal', keywords: 'shell console bash terminal 端末 ターミナル', icon: 'SquareTerminal' },
  { appId: 'explorer', keywords: 'folder directory explorer files ファイル', icon: 'FolderOpen' },
  { appId: 'calculator', keywords: 'math calc calculator 電卓 計算', icon: 'Calculator' },
  { appId: 'settings', keywords: 'config preferences theme settings 設定', icon: 'Settings' },
  { appId: 'game', keywords: 'play arcade 2048 snake tetris games ゲーム', icon: 'Gamepad2' },
  { appId: 'synth', keywords: 'audio synth player music 音楽 曲 歌', icon: 'Music' },
  { appId: 'entertainment', keywords: 'video movie anime tv youtube shorts prime shows streamex flixhd maple entertainment 動画 映画 アニメ ショーツ', icon: 'Tv' },
  { appId: 'chat', keywords: 'chat voice video webrtc discord message チャット 通話', icon: 'MessageSquare' },
  { appId: 'glassblox', keywords: 'roblox wasm game glassblox ゲーム ロブロックス', icon: 'glassblox' },
  { appId: 'calendar', keywords: 'date schedule tasks calendar カレンダー', icon: 'Calendar' },
  { appId: 'weather', keywords: 'forecast temperature weather 天気', icon: 'CloudSun' },
  { appId: 'clock', keywords: 'time alarm timer clock 時計', icon: 'Clock' },
  { appId: 'ai', keywords: 'gemini chat copilot assistant ai アシスタント', icon: 'Sparkles' },
  { appId: 'taskmanager', keywords: 'processes windows cpu memory task manager タスク', icon: 'Cpu' },
  { appId: 'appstore', keywords: 'install store app store ストア', icon: 'Store' },
  { appId: 'paint', keywords: 'draw canvas art paint studio ペイント お絵かき', icon: 'Palette' },
  { appId: 'pomodoro', keywords: 'focus study timer pomodoro ポモドーロ 集中', icon: 'Clock' },
  { appId: 'unitconverter', keywords: 'length weight temp unit converter 単位変換', icon: 'SlidersHorizontal' },
  { appId: 'colorpicker', keywords: 'rgb hex palette color studio カラー 色', icon: 'Palette' },
  { appId: 'passgen', keywords: 'security key password generator パスワード', icon: 'Key' },
  { appId: 'qrcode', keywords: 'qr barcode matrix QRコード', icon: 'Grid3x3' },
  { appId: 'jsonformat', keywords: 'json format validate formatter 整形', icon: 'Code2' },
  { appId: 'regex', keywords: 'regexp pattern regex tester 正規表現', icon: 'Search' },
  { appId: 'markdown', keywords: 'md preview markdown reader マークダウン', icon: 'FileText' },
  { appId: 'kanban', keywords: 'todo project task kanban board カンバン', icon: 'LayoutGrid' },
  { appId: 'habit', keywords: 'routine streak habit tracker 習慣', icon: 'CheckCircle2' },
  { appId: 'expense', keywords: 'budget money expense ledger 家計簿 収支', icon: 'Calculator' },
  { appId: 'bmi', keywords: 'weight health bmi 健康', icon: 'Activity' },
  { appId: 'worldclock', keywords: 'timezone global world clock 世界時計', icon: 'Globe' },
  { appId: 'morse', keywords: 'morse code cipher モールス 暗号', icon: 'Zap' },
  { appId: 'base64', keywords: 'encode decode base64 エンコード', icon: 'Code2' },
  { appId: 'diff', keywords: 'compare difference diff viewer 差分', icon: 'Layers' },
  { appId: 'wordcount', keywords: 'character count word analyzer 文字数', icon: 'FileText' },
  { appId: 'flashcards', keywords: 'study quiz flashcards 暗記 カード', icon: 'BookOpen' },
  { appId: 'whiteboard', keywords: 'sticky brainstorm idea board アイデア 付箋', icon: 'PenTool' },
  { appId: 'drumpad', keywords: 'beat drum music 808 drum pad ドラム', icon: 'Music' },
  { appId: 'tuner', keywords: 'hz pitch audio frequency synth 周波数', icon: 'Volume2' },
  { appId: 'minesweeper', keywords: 'mine puzzle minesweeper マインスイーパー', icon: 'Gamepad2' },
  { appId: 'tictactoe', keywords: 'ox game tic tac toe マルバツ 〇×', icon: 'Grid3x3' },
  { appId: 'memory', keywords: 'cards match memory 神経衰弱', icon: 'Sparkles' },
  { appId: 'typing', keywords: 'wpm keyboard typing trainer タイピング', icon: 'SquareTerminal' },
  { appId: 'sudoku', keywords: 'number puzzle sudoku ナンプレ 数独', icon: 'Grid3x3' },
  { appId: 'periodic', keywords: 'chemistry elements periodic table 元素周期表', icon: 'Sparkles' },
  { appId: 'dictionary', keywords: 'words lexicon tech dictionary 辞典 辞書', icon: 'BookOpen' },
  { appId: 'sysinfo', keywords: 'hardware specs system diagnostics システム診断', icon: 'Cpu' },
];

export function Taskbar(_props?: TaskbarProps) {
  void _props;
  const {
    windows,
    openApp,
    focusWindow,
    minimizeWindow,
    restoreWindow,
    closeWindow,
    quickSettings,
    toggleQuick,
    taskbarAlign,
    shellLayout,
    setDockEdge,
    setDockFloating,
    setShellBarHidden,
    startOpen,
    setStartOpen,
    setStartMenuAnchor,
    installedApps,
    launchInstalledApp,
    shellMode,
    uiStyle,
    setShellMode,
    setTheme,
    setWallpaper,
    setAuroraColor,
    volume,
    setVolume,
    brightness,
    setBrightness,
    soundEnabled,
    setSoundEnabled,
    activeDesktopId,
    taskViewOpen,
    setTaskViewOpen,
    toggleTaskView,
    theme,
    language,
    lockSystem,
    snapAllWindows5050,
    closeAllWindows,
    autoLockMinutes,
    setAutoLockMinutes,
    wakeLockState,
    setWakeLockManualHold,
    addNotification,
  } = useOS();
  const isLight = theme === 'light';
  const isJa = language === 'ja';
  const wakeLockReasonsLabel = wakeLockState.activeReasons
    .map((r) => formatWakeLockReasonLabel(r, isJa))
    .join(isJa ? '・' : ', ');
  const wakeLockTooltip = isJa
    ? `画面スリープ防止中（${wakeLockReasonsLabel || '有効'}）${
        wakeLockState.mode === 'fallback-video' ? ' [無音動画フォールバック]' : ''
      } — クリックで設定を開く`
    : `Screen Wake Lock Active (${wakeLockReasonsLabel || 'Active'})${
        wakeLockState.mode === 'fallback-video' ? ' [Silent Video Fallback]' : ''
      } — Click to open Settings`;

  const currentDesktopWindows = windows.filter(
    (w) => !w.closed && (!w.desktopId || w.desktopId === activeDesktopId)
  );

  const activeBarEdge: TaskbarEdgePosition = shellLayout.dockEdge;

  const handleLegacyCtrlDragToSideDock = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!e.ctrlKey || e.button !== 0) return;
    e.preventDefault();
    const onUp = (ev: PointerEvent) => {
      window.removeEventListener('pointerup', onUp);
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const targetEdge: TaskbarEdgePosition =
        ev.clientX < vw * 0.25
          ? 'left'
          : ev.clientX > vw * 0.75
          ? 'right'
          : ev.clientY < vh * 0.3
          ? 'top'
          : 'bottom';
      setDockEdge(targetEdge);
      if (targetEdge === 'left' || targetEdge === 'right') {
        setDockFloating(true);
      }
      setShellMode('windows');
    };
    window.addEventListener('pointerup', onUp);
  };

  const [trayOpen, setTrayOpen] = useState(false);
  const [liveClipOpen, setLiveClipOpen] = useState(false);
  const [stealthNoticeOpen, setStealthNoticeOpen] = useState(false);
  const [calendarFlyoutOpen, setCalendarFlyoutOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [now, setNow] = useState(new Date());
  const [hoveredApp, setHoveredApp] = useState<string | null>(null);
  const [hoverPos, setHoverPos] = useState<{ x: number } | null>(null);
  const startBtnRef = useRef<HTMLButtonElement>(null);
  const searchContainerRef = useRef<HTMLDivElement>(null);
  const searchDropdownRef = useRef<HTMLDivElement>(null);

  // Live Music State for Quick Controls
  const [musicState, setMusicState] = useState<MusicPlayerState | null>(() => getMusicState());

  useEffect(() => {
    return subscribeMusicState((st) => {
      setMusicState(st);
    });
  }, []);

  // OS-Level Integrated AI Omnibar state (GlassiumOS 5)
  const [aiOmniInput, setAiOmniInput] = useState('');
  const [aiOmniReply, setAiOmniReply] = useState<string | null>(null);
  const [aiOmniLoading, setAiOmniLoading] = useState(false);
  const [aiOmniOpen, setAiOmniOpen] = useState(false);

  const handleRunOmniAI = async () => {
    const q = aiOmniInput.trim();
    if (!q || aiOmniLoading) return;
    setAiOmniLoading(true);
    setAiOmniOpen(true);
    try {
      const res = await requestAIChat({ message: q });
      const act = res.action || res.osAction;
      if (act && act.type) {
        const target = String(act.target ?? act.value ?? '');
        if (act.type === 'open_app' || act.type === 'open') {
          openApp(target as AppId);
        } else if (act.type === 'set_shell' || act.type === 'shell') {
          setShellMode(target as Parameters<typeof setShellMode>[0]);
        } else if (act.type === 'set_theme' || act.type === 'theme') {
          if (target === 'light' || target === 'dark') setTheme(target);
        } else if (act.type === 'set_wallpaper' || act.type === 'wallpaper') {
          setWallpaper(target as Parameters<typeof setWallpaper>[0]);
        } else if (act.type === 'set_aurora') {
          setWallpaper('live2d');
          setAuroraColor(target as Parameters<typeof setAuroraColor>[0]);
        } else if (act.type === 'set_volume' || act.type === 'volume') {
          const v = Number(target);
          if (Number.isFinite(v)) setVolume(Math.max(0, Math.min(100, v)));
        } else if (act.type === 'lock_screen' || act.type === 'lock') {
          lockSystem();
        } else if (act.type === 'snap_windows') {
          snapAllWindows5050();
        } else if (act.type === 'close_all') {
          closeAllWindows();
        }
      }
      setAiOmniReply(res.reply);
      setAiOmniInput('');
    } catch {
      setAiOmniReply(isJa ? '応答を取得できませんでした。' : 'Failed to get a response.');
    } finally {
      setAiOmniLoading(false);
    }
  };

  const handleMouseEnterIcon = (e: React.MouseEvent<HTMLDivElement>, appId: string) => {
    const rect = e.currentTarget.getBoundingClientRect();
    setHoverPos({ x: rect.left + rect.width / 2 });
    setHoveredApp(appId);
  };

  const updateStartPos = useCallback((btnEl?: HTMLButtonElement | null) => {
    const target = btnEl ?? startBtnRef.current;
    if (target) {
      const rect = target.getBoundingClientRect();
      if (rect.width > 0 || rect.height > 0) {
        setStartMenuAnchor({
          x: rect.left,
          y: rect.top,
          width: rect.width,
          height: rect.height,
          top: rect.top,
          bottom: rect.bottom,
          left: rect.left,
          right: rect.right,
        });
      }
    }
  }, [setStartMenuAnchor]);

  // Legacy hover state replaced by unified useShellEdgeReveal below

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    const onResize = () => updateStartPos();
    window.addEventListener('resize', onResize);
    updateStartPos();
    return () => {
      clearInterval(t);
      window.removeEventListener('resize', onResize);
    };
  }, [updateStartPos, taskbarAlign]);

  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        searchContainerRef.current &&
        !searchContainerRef.current.contains(target) &&
        (!searchDropdownRef.current || !searchDropdownRef.current.contains(target))
      ) {
        setSearchFocused(false);
      }
    };
    window.addEventListener('mousedown', handleOutsideClick);
    return () => window.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const filteredSearchApps = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const mapped = SEARCHABLE_APPS.map((a) => ({
      ...a,
      label: getLocalizedAppTitle(a.appId, language),
    }));
    if (!q) return mapped.slice(0, 6);
    return mapped.filter(
      (a) => a.label.toLowerCase().includes(q) || a.keywords.toLowerCase().includes(q)
    ).slice(0, 6);
  }, [searchQuery, language]);

  const handleStartClick = (btnEl?: HTMLButtonElement | React.MouseEvent<HTMLButtonElement> | null) => {
    const el =
      btnEl instanceof HTMLButtonElement
        ? btnEl
        : btnEl && 'currentTarget' in btnEl && btnEl.currentTarget instanceof HTMLButtonElement
        ? btnEl.currentTarget
        : undefined;
    updateStartPos(el);
    setSearchFocused(false);
    setTrayOpen(false);
    setTaskViewOpen(false);
    setAiOmniOpen(false);
    setStartOpen(!startOpen);
  };

  const handleAppClick = (rawAppId: AppId) => {
    const appId: AppId = rawAppId === 'sysmon' ? 'taskmanager' : rawAppId;
    setStartOpen(false);
    setTrayOpen(false);
    setSearchFocused(false);
    setCalendarFlyoutOpen(false);
    setLiveClipOpen(false);
    const wins = currentDesktopWindows.filter((w) => w.appId === appId);
    if (wins.length === 0) {
      openApp(appId);
    } else {
      const top = wins.reduce((a, b) => (a.zIndex > b.zIndex ? a : b));
      if (top.minimized) restoreWindow(top.id);
      else {
        const visibleWins = currentDesktopWindows.filter((w) => !w.minimized);
        const isTopmost =
          visibleWins.length > 0 &&
          visibleWins.reduce((a, b) => (a.zIndex > b.zIndex ? a : b)).id === top.id;
        if (isTopmost) minimizeWindow(top.id);
        else focusWindow(top.id);
      }
    }
  };

  const handleInstalledAppClick = (appId: string) => {
    setStartOpen(false);
    setTrayOpen(false);
    setSearchFocused(false);
    setCalendarFlyoutOpen(false);
    setLiveClipOpen(false);
    const wins = currentDesktopWindows.filter((w) => w.appId === appId);
    if (wins.length === 0) {
      launchInstalledApp(appId);
    } else {
      const top = wins.reduce((a, b) => (a.zIndex > b.zIndex ? a : b));
      if (top.minimized) restoreWindow(top.id);
      else {
        const visibleWins = currentDesktopWindows.filter((w) => !w.minimized);
        const isTopmost =
          visibleWins.length > 0 &&
          visibleWins.reduce((a, b) => (a.zIndex > b.zIndex ? a : b)).id === top.id;
        if (isTopmost) minimizeWindow(top.id);
        else focusWindow(top.id);
      }
    }
  };

  const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const jpWeekdays = ['日', '月', '火', '水', '木', '金', '土'];
  const dateStr = isJa
    ? `${now.getMonth() + 1}/${now.getDate()}(${jpWeekdays[now.getDay()]})`
    : now.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

  const [betaCfg, setBetaCfg] = useState<Glassium6BetaConfig>(() => loadGlassium6BetaConfig());

  useEffect(() => {
    const onBetaChanged = () => setBetaCfg(loadGlassium6BetaConfig());
    window.addEventListener('glassium6-beta-config-changed', onBetaChanged);
    return () => window.removeEventListener('glassium6-beta-config-changed', onBetaChanged);
  }, []);

  const isWin10 = shellMode === 'windows10';
  const isWin8 = shellMode === 'windows8' || shellMode === 'metro';
  const isDeX = shellMode === 'dex';
  const isChromeOS = shellMode === 'chromeos';
  const useBetaTaskbar =
    betaCfg.taskbarVariant === 'cloud-fog' &&
    !isWin10 &&
    !isWin8 &&
    !isDeX &&
    !isChromeOS;
  const isGlasispectGen1 = shellMode === 'windows' && uiStyle === 'glassium' && !useBetaTaskbar;
  const isGlassium5 = shellMode === 'windows' && !isGlasispectGen1 && !useBetaTaskbar;
  const ownsLegacyBar = !isGlassium5 && !useBetaTaskbar;

  const legacyHasWindowOverlap = useMemo(() => {
    if (!ownsLegacyBar || shellLayout.hideMode !== 'smart-hide') return false;
    return currentDesktopWindows.some((w) =>
      doesWindowOverlapShellEdge(
        w,
        'bottom',
        shellLayout.barThickness + 4,
        shellLayout.viewportWidth,
        shellLayout.viewportHeight
      )
    );
  }, [
    ownsLegacyBar,
    shellLayout.hideMode,
    shellLayout.barThickness,
    shellLayout.viewportWidth,
    shellLayout.viewportHeight,
    currentDesktopWindows,
  ]);

  const legacyShouldAutoHide =
    ownsLegacyBar &&
    (shellLayout.hasMaximizedWindow ||
      shellLayout.hideMode === 'auto-hide' ||
      (shellLayout.hideMode === 'smart-hide' && legacyHasWindowOverlap));

  const legacyAnyFlyoutOpen =
    startOpen ||
    trayOpen ||
    calendarFlyoutOpen ||
    liveClipOpen ||
    aiOmniOpen ||
    searchFocused ||
    taskViewOpen;

  const legacyEdgeReveal = useShellEdgeReveal({
    edge: 'bottom',
    shouldAutoHide: legacyShouldAutoHide,
    lockVisible: legacyAnyFlyoutOpen,
    barThickness: shellLayout.barThickness,
    enabled: ownsLegacyBar,
  });

  const legacyBarVisible = legacyEdgeReveal.isVisible;
  const legacyBarHideClass = legacyBarVisible
    ? 'translate-y-0 opacity-100'
    : 'translate-y-full opacity-0 pointer-events-none';

  // Publish live auto-hide visibility to unified shellLayout when legacy bars own rendering
  useEffect(() => {
    if (!ownsLegacyBar) return;
    setShellBarHidden(!legacyBarVisible);
    return () => setShellBarHidden(false);
  }, [ownsLegacyBar, legacyBarVisible, setShellBarHidden]);

  return (
    <>
      {/* Shared non-intrusive centered edge sensor for all legacy bars when hidden */}
      {ownsLegacyBar && legacyShouldAutoHide && !legacyBarVisible && (
        <div
          aria-label={isJa ? 'タスクバーを表示' : 'Reveal taskbar'}
          {...legacyEdgeReveal.sensorProps}
          className={getEdgeSensorPositionClass('bottom')}
        />
      )}

      {/* ==============================================================
          0. 【BETA】GLASSIUMOS 6 FUTURE TASKBAR / DOCK VARIANTS
             (Cloud/Fog, Dock, Side Dock, Taskbar, Sidebar)
         ============================================================== */}
      {useBetaTaskbar && (
        <Glassium6TaskbarRenderer
          cfg={betaCfg}
          onStartClick={handleStartClick}
          startOpen={startOpen}
          onToggleTray={() => setTrayOpen((v) => !v)}
          trayOpen={trayOpen}
          timeStr={timeStr}
          dateStr={dateStr}
        />
      )}

      {/* ==============================================================
          0.5. GLASISPECT UI (GEN 1) REVIVED CLASSIC TASKBAR
         ============================================================== */}
      {isGlasispectGen1 && (
        <div
          className={`fixed bottom-0 inset-x-0 h-12 w-screen z-[600] backdrop-blur-2xl flex items-center justify-between px-3 select-none transition-all duration-200 border-t ${legacyBarHideClass} ${
            isLight
              ? 'bg-white/62 border-cyan-500/35 text-slate-900 shadow-[0_-10px_30px_rgba(6,182,212,0.12),inset_0_1px_0_rgba(255,255,255,0.85)]'
              : 'bg-slate-950/66 border-cyan-400/35 text-white shadow-[0_-12px_36px_rgba(0,0,0,0.52),inset_0_1px_0_rgba(165,243,252,0.3)]'
          }`}
          {...legacyEdgeReveal.barProps}
        >
            {/* Left: Gen 1 Glowing Start Orb + Compact Search Pill + Task View */}
            <div className="flex items-center gap-2 min-w-0" ref={searchContainerRef}>
              <button
                ref={startBtnRef}
                type="button"
                onClick={handleStartClick}
                className={`h-9 w-9 rounded-full flex items-center justify-center transition-all duration-150 shrink-0 border ${
                  startOpen
                    ? 'bg-cyan-500/30 border-cyan-300/80 shadow-[0_0_18px_rgba(34,211,238,0.55)] scale-95'
                    : isLight
                    ? 'bg-cyan-500/12 hover:bg-cyan-500/20 border-cyan-500/35 active:scale-95'
                    : 'bg-cyan-400/12 hover:bg-cyan-400/22 border-cyan-300/35 shadow-[0_0_14px_rgba(6,182,212,0.22)] active:scale-95'
                }`}
                title={isJa ? 'Glasispect 初代スタート' : 'Glasispect Gen 1 Start'}
              >
                <AppLogo size={20} glow={startOpen} />
              </button>

              <div className="relative hidden sm:block">
                <div
                  className={`flex items-center gap-2 h-8 px-3 rounded-full border transition-all duration-200 ${
                    searchFocused
                      ? isLight
                        ? 'w-52 bg-white border-cyan-500/60 shadow-sm'
                        : 'w-52 bg-slate-900/90 border-cyan-400/60 shadow-[0_0_14px_rgba(34,211,238,0.2)]'
                      : isLight
                      ? 'w-36 bg-slate-900/5 hover:bg-slate-900/8 border-slate-900/12'
                      : 'w-36 bg-white/[0.07] hover:bg-white/[0.12] border-cyan-300/20'
                  }`}
                >
                  <Icon name="Search" size={13} className="text-cyan-400 shrink-0" />
                  <input
                    type="text"
                    value={searchQuery}
                    onFocus={() => {
                      setStartOpen(false);
                      setTrayOpen(false);
                      setTaskViewOpen(false);
                      setSearchFocused(true);
                    }}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      setSearchFocused(true);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && filteredSearchApps.length > 0) {
                        openApp(filteredSearchApps[0].appId);
                        setSearchQuery('');
                        setSearchFocused(false);
                      } else if (e.key === 'Escape') {
                        setSearchFocused(false);
                      }
                    }}
                    placeholder={isJa ? '検索...' : 'Search...'}
                    className={`w-full bg-transparent border-0 outline-none text-xs ${
                      isLight ? 'text-slate-900 placeholder:text-slate-500' : 'text-white placeholder:text-white/55'
                    }`}
                  />
                </div>
              </div>

              <button
                type="button"
                onClick={toggleTaskView}
                className={`h-8 w-8 rounded-full flex items-center justify-center transition shrink-0 ${
                  taskViewOpen
                    ? 'bg-cyan-500/25 text-cyan-300 border border-cyan-300/50'
                    : isLight
                    ? 'hover:bg-slate-900/10 text-slate-700'
                    : 'hover:bg-white/10 text-white/80'
                }`}
                title={isJa ? 'タスクビュー' : 'Task View'}
              >
                <Icon name="Layers" size={15} />
              </button>
            </div>

            {/* Center: Classic Gen 1 Glass App Strip */}
            <div
              className={`flex items-center gap-1 ${
                taskbarAlign === 'left' ? 'justify-start pl-3' : 'justify-center'
              } flex-1 max-w-2xl px-2 overflow-x-auto no-scrollbar`}
            >
              {TASKBAR_APPS.map((app) => {
                const wins = currentDesktopWindows.filter((w) => w.appId === app.appId);
                const active = wins.length > 0;
                const anyVisible = wins.some((w) => !w.minimized);
                return (
                  <button
                    key={app.appId}
                    type="button"
                    onClick={() => handleAppClick(app.appId)}
                    className={`relative h-9 px-2.5 rounded-xl flex items-center justify-center transition-all duration-150 shrink-0 ${
                      anyVisible
                        ? isLight
                          ? 'bg-cyan-500/18 border border-cyan-500/35'
                          : 'bg-cyan-400/18 border border-cyan-300/35 shadow-[0_0_12px_rgba(34,211,238,0.2)]'
                        : isLight
                        ? 'hover:bg-slate-900/8'
                        : 'hover:bg-white/10'
                    }`}
                    title={getLocalizedAppTitle(app.appId, language, app.label)}
                  >
                    <Icon name={app.appId} size={22} />
                    {active && (
                      <span
                        className={`absolute bottom-0.5 left-1/2 -translate-x-1/2 h-[2.5px] rounded-full bg-cyan-300 shadow-[0_0_8px_rgba(34,211,238,0.9)] transition-all ${
                          anyVisible ? 'w-5' : 'w-2 opacity-65'
                        }`}
                      />
                    )}
                  </button>
                );
              })}

              {currentDesktopWindows
                .filter(
                  (w, idx, arr) =>
                    !TASKBAR_APPS.some((t) => t.appId === w.appId) &&
                    arr.findIndex((x) => x.appId === w.appId) === idx
                )
                .map((win) => {
                  const anyVisible = !win.minimized;
                  return (
                    <button
                      key={win.id}
                      type="button"
                      onClick={() => handleAppClick(win.appId as AppId)}
                      className={`relative h-9 px-2.5 rounded-xl flex items-center justify-center transition shrink-0 ${
                        anyVisible
                          ? isLight
                            ? 'bg-cyan-500/18 border border-cyan-500/35'
                            : 'bg-cyan-400/18 border border-cyan-300/35'
                          : isLight
                          ? 'hover:bg-slate-900/8'
                          : 'hover:bg-white/10'
                      }`}
                      title={getLocalizedAppTitle(win.appId, language, win.title)}
                    >
                      <Icon name={win.appId} size={21} />
                      <span
                        className={`absolute bottom-0.5 left-1/2 -translate-x-1/2 h-[2.5px] rounded-full bg-cyan-300 ${
                          anyVisible ? 'w-5' : 'w-2 opacity-65'
                        }`}
                      />
                    </button>
                  );
                })}
            </div>

            {/* Right: Classic Tray + Clock */}
            <div className="flex items-center gap-1.5 shrink-0">
              <AIAssistant />
              <button
                type="button"
                onClick={() => {
                  setTrayOpen(false);
                  setCalendarFlyoutOpen(false);
                  setLiveClipOpen((v) => !v);
                }}
                className={`p-1.5 rounded-lg transition cursor-pointer ${
                  liveClipOpen
                    ? 'bg-cyan-500/25 text-cyan-300'
                    : isLight
                    ? 'hover:bg-slate-900/10 text-slate-700'
                    : 'hover:bg-white/10 text-white/80'
                }`}
                title={isJa ? 'LiveClip マルチデバイス同期' : 'LiveClip Cross-Device Sync'}
              >
                <ClipboardCopy size={14} />
              </button>
              {wakeLockState.active && (
                <button
                  type="button"
                  onClick={() => openApp('settings')}
                  title={wakeLockTooltip}
                  className={`flex items-center gap-1 px-2 py-1 rounded-xl border transition cursor-pointer ${
                    isLight
                      ? 'bg-amber-500/15 border-amber-500/35 text-amber-700 hover:bg-amber-500/25'
                      : 'bg-amber-400/18 border-amber-300/35 text-amber-200 hover:bg-amber-400/25'
                  }`}
                >
                  <Sun size={12} />
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setCalendarFlyoutOpen(false);
                  setTrayOpen((v) => !v);
                }}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-xl border transition ${
                  isLight
                    ? 'bg-slate-900/5 border-slate-900/10 hover:bg-slate-900/10'
                    : 'bg-white/[0.06] border-cyan-300/20 hover:bg-white/[0.12]'
                }`}
                title={isJa ? 'クイックコントロール' : 'Quick Controls'}
              >
                <Icon name="Wifi" size={13} className="text-cyan-400" />
                <Icon
                  name={soundEnabled && volume > 0 ? 'Volume2' : 'VolumeX'}
                  size={13}
                  className={soundEnabled && volume > 0 ? 'text-cyan-300' : 'opacity-45'}
                />
              </button>
              <button
                type="button"
                onClick={() => {
                  setTrayOpen(false);
                  setCalendarFlyoutOpen((v) => !v);
                }}
                className={`px-2 py-0.5 rounded-lg text-right leading-tight transition ${
                  isLight ? 'hover:bg-slate-900/8' : 'hover:bg-white/10'
                }`}
              >
                <div className="text-[11.5px] font-semibold tabular-nums font-mono whitespace-nowrap">{timeStr}</div>
                <div className="text-[10px] opacity-75 whitespace-nowrap">{dateStr}</div>
              </button>
            </div>
          </div>
      )}

      {/* ==============================================================
          2.5. WINDOWS 8 / 8.1 METRO FLAT DESKTOP TASKBAR
         ============================================================== */}
      {isWin8 && (
        <div
          {...legacyEdgeReveal.barProps}
          className={`fixed bottom-0 inset-x-0 h-10 w-screen z-[600] flex items-center justify-between select-none font-sans bg-[#0a192f]/92 backdrop-blur-xl border-t border-[#00aba9]/45 text-white shadow-[0_-6px_24px_rgba(0,0,0,0.45)] transition-all duration-200 ${legacyBarHideClass}`}
        >
          <div className="flex items-center h-full min-w-0">
            <button
              ref={startBtnRef}
              type="button"
              onClick={handleStartClick}
              className="h-10 w-12 flex items-center justify-center bg-[#0078d7] hover:bg-[#198ce6] transition shrink-0 cursor-pointer"
              title={isJa ? 'スタート画面 / ランチャー' : 'Start Screen / Launcher'}
            >
              <Icon name="LayoutGrid" size={16} className="text-white" />
            </button>

            <div className="flex items-center h-full overflow-x-auto no-scrollbar">
              {TASKBAR_APPS.slice(0, 5).map((app) => {
                const wins = currentDesktopWindows.filter((w) => w.appId === app.appId);
                const active = wins.length > 0;
                const anyVisible = wins.some((w) => !w.minimized);
                return (
                  <button
                    key={app.appId}
                    type="button"
                    onClick={() => handleAppClick(app.appId)}
                    className={`relative h-10 w-11 flex items-center justify-center transition shrink-0 ${
                      anyVisible ? 'bg-white/18' : 'hover:bg-white/10'
                    }`}
                    title={getLocalizedAppTitle(app.appId, language, app.label)}
                  >
                    <Icon name={app.appId} size={17} className="text-white" />
                    {active && (
                      <span
                        className={`absolute bottom-0 inset-x-0.5 h-[3px] bg-[#00aba9] ${
                          anyVisible ? 'opacity-100' : 'opacity-50'
                        }`}
                      />
                    )}
                  </button>
                );
              })}

              {currentDesktopWindows
                .filter(
                  (w, idx, arr) =>
                    !TASKBAR_APPS.slice(0, 5).some((t) => t.appId === w.appId) &&
                    arr.findIndex((x) => x.appId === w.appId) === idx
                )
                .map((win) => (
                  <button
                    key={win.id}
                    type="button"
                    onClick={() => handleAppClick(win.appId as AppId)}
                    className={`relative h-10 px-2.5 flex items-center gap-1.5 text-xs transition shrink-0 max-w-[130px] ${
                      !win.minimized ? 'bg-[#0078d7]/40' : 'hover:bg-white/10'
                    }`}
                    title={getLocalizedAppTitle(win.appId, language, win.title)}
                  >
                    <Icon name={win.appId} size={15} className="shrink-0" />
                    <span className="truncate">{getLocalizedAppTitle(win.appId, language, win.title)}</span>
                    <span className="absolute bottom-0 inset-x-0.5 h-[3px] bg-[#00aba9]" />
                  </button>
                ))}
            </div>
          </div>

          <div className="flex items-center h-full gap-1 shrink-0">
            {wakeLockState.active && (
              <button
                type="button"
                onClick={() => openApp('settings')}
                title={wakeLockTooltip}
                className="flex items-center gap-1 px-2 h-full bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 transition cursor-pointer"
              >
                <Sun size={12} />
                <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setTrayOpen((v) => !v)}
              className="flex items-center gap-1.5 px-2.5 h-full hover:bg-white/10 transition"
            >
              <Icon name="Wifi" size={13} />
              <Icon name="Volume2" size={13} />
            </button>
            <button
              type="button"
              onClick={() => setCalendarFlyoutOpen((v) => !v)}
              className="px-2.5 h-full hover:bg-white/10 text-right leading-tight flex flex-col justify-center"
            >
              <span className="text-[11px] font-mono">{timeStr}</span>
              <span className="text-[10px] text-white/75">{dateStr}</span>
            </button>
            <button
              type="button"
              onClick={() => currentDesktopWindows.forEach((w) => minimizeWindow(w.id))}
              className="w-2 h-full border-l border-white/20 hover:bg-white/20 transition"
              title={isJa ? 'スタート画面を表示' : 'Show Start Screen'}
            />
          </div>
        </div>
      )}

      {/* ==============================================================
          3. WINDOWS 10 TASKBAR
         ============================================================== */}
      {isWin10 && (
        <div
          {...legacyEdgeReveal.barProps}
          className={`fixed bottom-0 inset-x-0 h-10 w-screen z-[600] flex items-center justify-between select-none shadow-2xl font-sans bg-[#10131a]/94 backdrop-blur-xl border-t border-white/10 text-white transition-all duration-200 ${legacyBarHideClass}`}
        >
          <div className="flex items-center h-full min-w-0" ref={searchContainerRef}>
            <button
              ref={startBtnRef}
              onClick={handleStartClick}
              className={`h-10 w-12 flex items-center justify-center hover:bg-white/12 transition shrink-0 ${
                startOpen ? 'bg-[#0078d7]/40' : ''
              }`}
              title={isJa ? 'Windows 10 スタート' : 'Windows 10 Start'}
            >
              <AppLogo size={18} glow={startOpen} />
            </button>

            {/* Authentic Windows 10 Flat Search Box */}
            <div className="hidden sm:flex items-center h-full px-2.5 w-48 md:w-56 bg-white/95 text-slate-900 border-r border-slate-300/60">
              <Icon name="Search" size={13} className="text-slate-600 shrink-0 mr-2" />
              <input
                type="text"
                value={searchQuery}
                onFocus={() => {
                  setStartOpen(false);
                  setTrayOpen(false);
                  setSearchFocused(true);
                }}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setSearchFocused(true);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && filteredSearchApps.length > 0) {
                    openApp(filteredSearchApps[0].appId);
                    setSearchQuery('');
                    setSearchFocused(false);
                  }
                }}
                placeholder={isJa ? 'ここに入力して検索' : 'Type here to search'}
                className="w-full bg-transparent text-xs text-slate-900 placeholder:text-slate-500 outline-none"
              />
            </div>

            <button
              type="button"
              onClick={toggleTaskView}
              className={`h-10 w-10 flex items-center justify-center hover:bg-white/12 transition shrink-0 ${
                taskViewOpen ? 'bg-white/20' : ''
              }`}
              title={isJa ? 'タスクビュー' : 'Task View'}
            >
              <Icon name="Layers" size={15} className="text-white/90" />
            </button>

            <div className="flex items-center h-full overflow-x-auto no-scrollbar">
              {TASKBAR_APPS.map((app) => {
                const wins = currentDesktopWindows.filter((w) => w.appId === app.appId);
                const active = wins.length > 0;
                const anyVisible = wins.some((w) => !w.minimized);
                return (
                  <button
                    key={app.appId}
                    onClick={() => handleAppClick(app.appId)}
                    className={`relative h-10 w-11 flex items-center justify-center hover:bg-white/12 transition shrink-0 ${
                      anyVisible ? 'bg-white/16' : ''
                    }`}
                    title={getLocalizedAppTitle(app.appId, language, app.label)}
                  >
                    <Icon name={app.appId} size={18} className="text-white" />
                    {active && (
                      <span
                        className={`absolute bottom-0 left-1 right-1 h-[2.5px] bg-[#38bdf8] ${
                          anyVisible ? 'opacity-100' : 'opacity-50'
                        }`}
                      />
                    )}
                  </button>
                );
              })}

              {currentDesktopWindows
                .filter(
                  (w, idx, arr) =>
                    !TASKBAR_APPS.some((t) => t.appId === w.appId) &&
                    arr.findIndex((x) => x.appId === w.appId) === idx
                )
                .map((win) => (
                  <button
                    key={win.id}
                    onClick={() => handleAppClick(win.appId as AppId)}
                    className={`relative h-10 w-11 flex items-center justify-center hover:bg-white/12 transition shrink-0 ${
                      !win.minimized ? 'bg-white/16' : ''
                    }`}
                    title={getLocalizedAppTitle(win.appId, language, win.title)}
                  >
                    <Icon name={win.appId} size={18} className="text-white" />
                    <span className="absolute bottom-0 left-1 right-1 h-[2.5px] bg-[#38bdf8]" />
                  </button>
                ))}
            </div>
          </div>

          <div className="flex items-center h-full gap-0.5 text-white shrink-0">
            <AIAssistant />
            <button
              type="button"
              onClick={() => {
                setTrayOpen(false);
                setLiveClipOpen((v) => !v);
              }}
              className={`px-2 h-full flex items-center justify-center transition cursor-pointer ${
                liveClipOpen ? 'bg-cyan-500/25 text-cyan-300' : 'hover:bg-white/10'
              }`}
              title={isJa ? 'LiveClip マルチデバイス同期' : 'LiveClip Cross-Device Sync'}
            >
              <ClipboardCopy size={13} />
            </button>
            <div className="flex items-center gap-1.5 px-2 hover:bg-white/10 h-full cursor-pointer" onClick={() => setTrayOpen(!trayOpen)}>
              <Icon name="Wifi" size={13} />
              <Icon name="Volume2" size={13} />
            </div>
            <div className="px-2.5 hover:bg-white/10 h-full flex flex-col justify-center text-right leading-tight cursor-pointer" onClick={() => setCalendarFlyoutOpen(!calendarFlyoutOpen)}>
              <div className="text-[11px] font-mono">{timeStr}</div>
              <div className="text-[10px] text-white/80 whitespace-nowrap">{dateStr}</div>
            </div>
            {/* Authentic Windows 10 Show Desktop vertical sliver */}
            <button
              type="button"
              onClick={() => currentDesktopWindows.forEach((w) => minimizeWindow(w.id))}
              className="w-1.5 h-full border-l border-white/20 hover:bg-white/20 transition"
              title={isJa ? 'デスクトップを表示' : 'Show Desktop'}
            />
          </div>
        </div>
      )}

      {/* ==============================================================
          4A. SAMSUNG DEX SHELL (One UI Desktop Bar)
         ============================================================== */}
      {isDeX && (
        <div
          {...legacyEdgeReveal.barProps}
          className={`fixed bottom-0 inset-x-0 h-11 w-screen z-[600] flex items-center justify-between px-2.5 select-none font-sans bg-[#0c1018]/90 backdrop-blur-2xl border-t border-white/12 shadow-[0_-8px_32px_rgba(0,0,0,0.5)] text-white transition-all duration-200 ${legacyBarHideClass}`}
        >
          {/* Left: 9-dot App Drawer + Android 3-button DeX nav + left-aligned apps */}
          <div className="flex items-center gap-1.5 min-w-0">
            <button
              ref={startBtnRef}
              onClick={handleStartClick}
              className={`h-8 w-8 rounded-xl flex items-center justify-center transition shrink-0 ${
                startOpen ? 'bg-blue-500/35 text-blue-200' : 'hover:bg-white/12 text-white/90'
              }`}
              title={isJa ? 'Samsung DeX アプリ一覧' : 'Samsung DeX Apps'}
            >
              <Icon name="Grip" size={17} />
            </button>
            <button
              type="button"
              onClick={() => setSearchFocused((v) => !v)}
              className="h-8 w-8 rounded-xl flex items-center justify-center hover:bg-white/12 text-white/80 transition shrink-0"
              title={isJa ? 'Finder 検索' : 'Finder Search'}
            >
              <Icon name="Search" size={14} />
            </button>

            <div className="h-5 w-px bg-white/15 mx-1 shrink-0" />

            <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
              {TASKBAR_APPS.map((app) => {
                const wins = currentDesktopWindows.filter((w) => w.appId === app.appId);
                const active = wins.length > 0;
                const anyVisible = wins.some((w) => !w.minimized);
                return (
                  <button
                    key={app.appId}
                    onClick={() => handleAppClick(app.appId)}
                    className={`relative h-8 w-9 rounded-xl flex items-center justify-center transition shrink-0 ${
                      anyVisible ? 'bg-white/18' : 'hover:bg-white/10'
                    }`}
                    title={getLocalizedAppTitle(app.appId, language, app.label)}
                  >
                    <Icon name={app.appId} size={18} />
                    {active && (
                      <span
                        className={`absolute bottom-0.5 h-[2.5px] rounded-full bg-blue-400 transition-all ${
                          anyVisible ? 'w-4' : 'w-1.5 opacity-60'
                        }`}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right: DeX Quick Panel Pill + Android Navigation Controls */}
          <div className="flex items-center gap-1.5 shrink-0">
            <AIAssistant />
            <button
              type="button"
              onClick={() => {
                setTrayOpen(false);
                setLiveClipOpen((v) => !v);
              }}
              className={`p-1.5 rounded-xl transition cursor-pointer ${
                liveClipOpen ? 'bg-blue-500/30 text-blue-200' : 'hover:bg-white/12 text-white/80'
              }`}
              title={isJa ? 'LiveClip マルチデバイス同期' : 'LiveClip Cross-Device Sync'}
            >
              <ClipboardCopy size={13} />
            </button>
            {wakeLockState.active && (
              <button
                type="button"
                onClick={() => openApp('settings')}
                title={wakeLockTooltip}
                className="flex items-center gap-1 px-2 py-1 rounded-full bg-amber-400/20 border border-amber-300/35 text-amber-200 hover:bg-amber-400/30 transition cursor-pointer"
              >
                <Sun size={12} />
                <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setTrayOpen((v) => !v)}
              className="flex items-center gap-2 px-3 py-1 rounded-full bg-white/[0.08] hover:bg-white/[0.15] border border-white/10 text-xs transition"
            >
              <Icon name="Wifi" size={13} className="text-blue-300" />
              <Icon name="Volume2" size={13} className="text-white/85" />
              <Icon name="Battery" size={13} className="text-emerald-400" />
              <span className="font-semibold font-mono">{timeStr}</span>
            </button>
            <div className="hidden sm:flex items-center gap-0.5 pl-1 border-l border-white/15">
              <button
                type="button"
                onClick={toggleTaskView}
                className="h-7 w-7 rounded-lg hover:bg-white/12 flex items-center justify-center text-white/75"
                title={isJa ? '最近のアプリ' : 'Recents'}
              >
                <Icon name="Square" size={11} />
              </button>
              <button
                type="button"
                onClick={() => currentDesktopWindows.forEach((w) => minimizeWindow(w.id))}
                className="h-7 w-7 rounded-lg hover:bg-white/12 flex items-center justify-center text-white/75"
                title={isJa ? 'ホーム' : 'Home'}
              >
                <Icon name="Circle" size={11} />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==============================================================
          4B. CHROMEOS SHELF
         ============================================================== */}
      {isChromeOS && (
        <div
          {...legacyEdgeReveal.barProps}
          className={`fixed bottom-0 inset-x-0 h-12 w-screen z-[600] flex items-center justify-between px-3 select-none font-sans bg-[#171a23]/86 backdrop-blur-2xl border-t border-white/12 shadow-[0_-8px_32px_rgba(0,0,0,0.45)] text-white transition-all duration-200 ${legacyBarHideClass}`}
        >
          {/* Left: Iconic Concentric Circular ChromeOS Launcher Button */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              ref={startBtnRef}
              onClick={handleStartClick}
              className={`h-9 w-9 rounded-full flex items-center justify-center transition ${
                startOpen ? 'bg-white/25' : 'bg-white/10 hover:bg-white/18'
              }`}
              title={isJa ? 'ChromeOS ランチャー' : 'ChromeOS Launcher'}
            >
              <span className="w-4 h-4 rounded-full border-2 border-white flex items-center justify-center">
                <span className="w-1.5 h-1.5 rounded-full bg-white" />
              </span>
            </button>
          </div>

          {/* Center: Circular Shelf Icons with White Active Dots */}
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar px-2">
            {TASKBAR_APPS.map((app) => {
              const wins = currentDesktopWindows.filter((w) => w.appId === app.appId);
              const active = wins.length > 0;
              const anyVisible = wins.some((w) => !w.minimized);
              return (
                <button
                  key={app.appId}
                  onClick={() => handleAppClick(app.appId)}
                  className={`relative h-9 w-9 rounded-full flex items-center justify-center transition shrink-0 ${
                    anyVisible ? 'bg-white/20' : 'hover:bg-white/12'
                  }`}
                  title={getLocalizedAppTitle(app.appId, language, app.label)}
                >
                  <Icon name={app.appId} size={20} />
                  {active && (
                    <span
                      className={`absolute bottom-0.5 rounded-full bg-white transition-all ${
                        anyVisible ? 'w-3 h-1' : 'w-1 h-1 opacity-70'
                      }`}
                    />
                  )}
                </button>
              );
            })}
          </div>

          {/* Right: Unified ChromeOS Status Pill */}
          <div className="flex items-center gap-1.5 shrink-0">
            <AIAssistant />
            <button
              type="button"
              onClick={() => {
                setTrayOpen(false);
                setLiveClipOpen((v) => !v);
              }}
              className={`h-8 w-8 rounded-full flex items-center justify-center transition cursor-pointer ${
                liveClipOpen ? 'bg-sky-500/30 text-sky-200' : 'bg-white/10 hover:bg-white/18 text-white/85'
              }`}
              title={isJa ? 'LiveClip マルチデバイス同期' : 'LiveClip Cross-Device Sync'}
            >
              <ClipboardCopy size={13} />
            </button>
            {wakeLockState.active && (
              <button
                type="button"
                onClick={() => openApp('settings')}
                title={wakeLockTooltip}
                className="flex items-center gap-1 px-2 h-8 rounded-full bg-amber-400/20 border border-amber-300/35 text-amber-200 hover:bg-amber-400/30 transition cursor-pointer"
              >
                <Sun size={12} />
                <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setCalendarFlyoutOpen((v) => !v)}
              className="px-3 h-8 rounded-full bg-white/10 hover:bg-white/18 text-xs font-medium transition hidden sm:flex items-center"
            >
              {dateStr}
            </button>
            <button
              type="button"
              onClick={() => setTrayOpen((v) => !v)}
              className="flex items-center gap-2 px-3.5 h-8 rounded-full bg-white/12 hover:bg-white/20 text-xs font-medium transition"
            >
              <span className="font-mono font-semibold">{timeStr}</span>
              <Icon name="Wifi" size={13} className="text-sky-300" />
              <Icon name="Battery" size={13} className="text-emerald-300" />
            </button>
          </div>
        </div>
      )}

      {/* ==============================================================
          5. GLASSIUMOS 6 NEXT-GEN TASKBAR (Glasispect UI / Glass 2 / Material 2)
             Built from scratch · 4-Edge Placement · Auto-Hide & Smart Hide
         ============================================================== */}
      {isGlassium5 && (
        <NextGenTaskbar
          betaCfg={betaCfg}
          startBtnRef={startBtnRef}
          startOpen={startOpen}
          onStartClick={handleStartClick}
          trayOpen={trayOpen}
          onToggleTray={() => {
            setCalendarFlyoutOpen(false);
            setLiveClipOpen(false);
            setTrayOpen((v) => !v);
          }}
          calendarOpen={calendarFlyoutOpen}
          onToggleCalendar={() => {
            setTrayOpen(false);
            setLiveClipOpen(false);
            setCalendarFlyoutOpen((v) => !v);
          }}
          liveClipOpen={liveClipOpen}
          onToggleLiveClip={() => {
            setTrayOpen(false);
            setCalendarFlyoutOpen(false);
            setLiveClipOpen((v) => !v);
          }}
          searchQuery={searchQuery}
          onSearchQueryChange={setSearchQuery}
          searchFocused={searchFocused}
          onSearchFocusChange={setSearchFocused}
          filteredSearchApps={filteredSearchApps}
          aiOmniInput={aiOmniInput}
          onAiOmniInputChange={setAiOmniInput}
          onRunOmniAI={handleRunOmniAI}
          aiOmniOpen={aiOmniOpen}
          aiOmniLoading={aiOmniLoading}
          aiOmniReply={aiOmniReply}
          onCloseAiOmni={() => setAiOmniOpen(false)}
          timeStr={timeStr}
          dateStr={dateStr}
          onAppClick={handleAppClick}
          onInstalledAppClick={handleInstalledAppClick}
          musicPlaying={Boolean(musicState?.isPlaying)}
          musicTrackTitle={musicState?.currentTrack?.title}
        />
      )}

      {/* ==============================================================
          6. WINDOWS 11 TASKBAR (shellMode === 'windows11')
         ============================================================== */}
      {!isWin10 && !isWin8 && !isDeX && !isChromeOS && !isGlassium5 && !isGlasispectGen1 && !useBetaTaskbar && (
        <div
          className={`fixed bottom-0 inset-x-0 h-12 w-screen z-[600] backdrop-blur-2xl flex items-center justify-between px-3 select-none transition-all duration-200 border-t ${legacyBarHideClass} ${
            isLight
              ? 'bg-slate-100/72 border-slate-900/10 text-slate-900 shadow-[0_-8px_32px_rgba(0,0,0,0.08)]'
              : 'bg-[#181b24]/80 border-white/10 text-white shadow-[0_-8px_32px_rgba(0,0,0,0.35)]'
          }`}
          style={{ position: 'fixed', bottom: 0, left: 0, right: 0, width: '100vw', borderRadius: 0 }}
          onPointerDown={handleLegacyCtrlDragToSideDock}
          {...legacyEdgeReveal.barProps}
          title={isJa ? 'Ctrl を押しながらドラッグしてサイドドックへ切り替え' : 'Hold Ctrl + Drag to switch to Side Dock'}
        >
          {/* Left: Authentic Windows 11 Weather / Widgets Pill */}
          <div className="hidden md:flex items-center min-w-[120px]">
            <button
              type="button"
              onClick={() => openApp('weather')}
              className={`flex items-center gap-2 px-2.5 py-1 rounded-lg transition text-left ${
                isLight ? 'hover:bg-slate-900/8 text-slate-800' : 'hover:bg-white/10 text-white/90'
              }`}
              title={isJa ? 'ウィジェット / 天気' : 'Widgets / Weather'}
            >
              <Icon name="CloudSun" size={16} className="text-sky-400 shrink-0" />
              <div className="leading-tight">
                <div className="text-[11px] font-semibold">21°C</div>
                <div className="text-[9.5px] opacity-70">{isJa ? '晴れ' : 'Clear'}</div>
              </div>
            </button>
          </div>

          {/* Center (Authentic Windows 11): Start + Pill Search + Task View + App Icons */}
          <div
            ref={searchContainerRef}
            className={`flex items-center gap-1 ${
              taskbarAlign === 'left' ? 'justify-start pl-1' : 'justify-center'
            } flex-1 max-w-3xl px-2`}
          >
            <button
              ref={startBtnRef}
              type="button"
              onClick={handleStartClick}
              className={`h-9 w-9 rounded-lg flex items-center justify-center transition-all duration-150 shrink-0 ${
                startOpen
                  ? 'os-accent-soft border scale-95'
                  : isLight
                  ? 'hover:bg-slate-900/10 active:scale-95'
                  : 'hover:bg-white/[0.12] active:scale-95'
              }`}
              title={isJa ? 'Windows 11 スタート' : 'Windows 11 Start'}
            >
              <AppLogo size={20} />
            </button>

            {/* Windows 11 Pill Search Bar */}
            <div className="relative hidden sm:block">
              <div
                className={`flex items-center gap-2 h-8 px-3 rounded-full border transition-all duration-200 ${
                  searchFocused
                    ? isLight
                      ? 'w-44 sm:w-52 bg-white border-sky-400/70 shadow-sm'
                      : 'w-44 sm:w-52 bg-slate-950/85 border-sky-400/60 shadow-sm'
                    : isLight
                    ? 'w-32 sm:w-40 bg-white/75 hover:bg-white border-slate-900/12'
                    : 'w-32 sm:w-40 bg-white/[0.08] hover:bg-white/[0.12] border-white/12'
                }`}
              >
                <Icon
                  name="Search"
                  size={13}
                  className={searchFocused ? 'os-accent-text shrink-0' : 'opacity-60 shrink-0'}
                />
                <input
                  type="text"
                  value={searchQuery}
                  onFocus={() => {
                    setStartOpen(false);
                    setTrayOpen(false);
                    setTaskViewOpen(false);
                    setSearchFocused(true);
                  }}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setSearchFocused(true);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && filteredSearchApps.length > 0) {
                      openApp(filteredSearchApps[0].appId);
                      setSearchQuery('');
                      setSearchFocused(false);
                    } else if (e.key === 'Escape') {
                      setSearchFocused(false);
                    }
                  }}
                  placeholder={isJa ? '検索' : 'Search'}
                  className={`w-full bg-transparent border-0 outline-none text-xs ${
                    isLight ? 'text-slate-900 placeholder:text-slate-500' : 'text-white/95 placeholder:text-white/55'
                  }`}
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="opacity-45 hover:opacity-90 transition"
                  >
                    <Icon name="X" size={12} />
                  </button>
                )}
              </div>
            </div>

            {/* Windows 11 Task View / Virtual Desktops Button */}
            <button
              type="button"
              onClick={toggleTaskView}
              className={`h-9 w-9 rounded-lg flex items-center justify-center transition-all duration-150 shrink-0 ${
                taskViewOpen
                  ? 'os-accent-soft border'
                  : isLight
                  ? 'hover:bg-slate-900/10 text-slate-700 hover:text-slate-900 active:scale-95'
                  : 'hover:bg-white/[0.12] text-white/80 hover:text-white active:scale-95'
              }`}
              title={isJa ? 'タスクビューと仮想デスクトップ' : 'Task View & Virtual Desktops'}
            >
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none">
                <rect x="2.5" y="4.5" width="13" height="11" rx="2" stroke="currentColor" strokeWidth="1.8" fill="currentColor" fillOpacity="0.15" />
                <path d="M8.5 19.5H19C20.3807 19.5 21.5 18.3807 21.5 17V8.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
              </svg>
            </button>
            {TASKBAR_APPS.map((app) => {
              const wins = currentDesktopWindows.filter((w) => w.appId === app.appId);
              const active = wins.length > 0;
              const anyVisible = wins.some((w) => !w.minimized);
              return (
                <div
                  key={app.appId}
                  className="relative group shrink-0"
                  onMouseEnter={(e) => handleMouseEnterIcon(e, app.appId)}
                  onMouseLeave={() => { setHoveredApp(null); setHoverPos(null); }}
                >
                  <button
                    onClick={() => handleAppClick(app.appId)}
                    className={`relative h-9 w-9 rounded-lg flex items-center justify-center transition-all duration-150 group ${
                      anyVisible
                        ? isLight
                          ? 'bg-slate-900/10'
                          : 'bg-white/15'
                        : isLight
                        ? 'hover:bg-slate-900/6 active:scale-95'
                        : 'hover:bg-white/10 active:scale-95'
                    }`}
                    title={getLocalizedAppTitle(app.appId, language, app.label)}
                  >
                    <Icon
                      name={app.appId}
                      size={22}
                      className="transition-transform duration-150 group-hover:scale-105"
                    />
                    {active && (
                      <span
                        className={`absolute bottom-0.5 left-1/2 -translate-x-1/2 h-0.5 rounded-full os-accent-bg transition-all ${
                          anyVisible ? 'w-4' : 'w-1.5 opacity-70'
                        }`}
                      />
                    )}
                  </button>

                  {/* Windows 11 Interactive Taskbar Window Hover Preview Card */}
                  <AnimatePresence>
                    {hoveredApp === app.appId && hoverPos && wins.length > 0 && (
                      <motion.div
                        initial={{ opacity: 0, y: 8, scale: 0.96 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 6, scale: 0.96 }}
                        transition={{ duration: 0.12 }}
                        style={{
                          left: Math.max(120, Math.min((typeof window !== 'undefined' ? window.innerWidth : 1280) - 120, hoverPos.x)),
                          transform: 'translateX(-50%)',
                        }}
                        onMouseEnter={() => setHoveredApp(app.appId)}
                        onMouseLeave={() => { setHoveredApp(null); setHoverPos(null); }}
                        className="fixed bottom-14 z-[760] flex items-center gap-2 p-2 rounded-xl bg-slate-900/95 backdrop-blur-2xl border border-white/15 shadow-2xl pointer-events-auto text-white font-sans max-w-[90vw] overflow-x-auto"
                      >
                        {wins.map((win) => {
                          const displayWinTitle = getLocalizedAppTitle(win.appId, language, win.title);
                          return (
                            <div
                              key={win.id}
                              className="w-48 flex flex-col gap-1.5 p-1.5 rounded-lg bg-white/[0.03] hover:bg-white/[0.07] border border-white/10 hover:border-cyan-400/40 transition group shrink-0"
                            >
                              <div className="flex items-center justify-between gap-1 px-1">
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <Icon name={app.appId} size={13} className="text-cyan-400 shrink-0" />
                                  <span className="text-[11px] font-medium text-white/90 truncate">{displayWinTitle}</span>
                                </div>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    closeWindow(win.id);
                                    if (wins.length <= 1) {
                                      setHoveredApp(null);
                                      setHoverPos(null);
                                    }
                                  }}
                                  className="w-5 h-5 rounded flex items-center justify-center text-white/50 hover:text-white hover:bg-rose-600 transition shrink-0"
                                  title={isJa ? '閉じる' : 'Close'}
                                >
                                  <Icon name="X" size={12} />
                                </button>
                              </div>

                              <button
                                type="button"
                                onClick={() => {
                                  if (win.minimized) restoreWindow(win.id);
                                  else focusWindow(win.id);
                                  setHoveredApp(null);
                                  setHoverPos(null);
                                }}
                                className="h-28 w-full bg-black/60 rounded border border-white/10 group-hover:border-cyan-400/30 overflow-hidden relative flex flex-col justify-between p-2 text-left transition cursor-pointer"
                              >
                                <div className="w-full h-4 bg-white/10 rounded-sm flex items-center px-1.5 gap-1 shrink-0">
                                  <div className="w-1.5 h-1.5 rounded-full bg-white/30" />
                                  <div className="w-1.5 h-1.5 rounded-full bg-white/30" />
                                  <div className="w-1.5 h-1.5 rounded-full bg-white/30" />
                                  <span className="text-[9px] text-white/50 truncate ml-1 font-mono">{displayWinTitle}</span>
                                </div>

                                <div className="flex-1 my-1 flex items-center justify-center">
                                  <Icon name={app.appId} size={28} className="text-white/30 group-hover:scale-110 group-hover:text-cyan-400/70 transition-all" />
                                </div>

                                <div className="text-[9px] text-white/40 font-mono truncate text-center">
                                  {win.minimized
                                    ? isJa
                                      ? '最小化中 · クリックで再開'
                                      : 'Minimized · Click to restore'
                                    : isJa
                                    ? 'クリックでアクティブ化'
                                    : 'Click to focus'}
                                </div>
                              </button>
                            </div>
                          );
                        })}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })}

            {/* Open non-pinned windows */}
            {currentDesktopWindows
              .filter(
                (w, idx, arr) =>
                  !TASKBAR_APPS.some((t) => t.appId === w.appId) &&
                  !installedApps.some((i) => i.appId === w.appId) &&
                  arr.findIndex((x) => x.appId === w.appId) === idx
              )
              .map((win) => {
                const anyVisible = !win.minimized;
                const wins = currentDesktopWindows.filter((w) => w.appId === win.appId);
                const displayWinTitle = getLocalizedAppTitle(win.appId, language, win.title);
                return (
                  <div
                    key={win.id}
                    className="relative group shrink-0"
                    onMouseEnter={(e) => handleMouseEnterIcon(e, win.appId)}
                    onMouseLeave={() => { setHoveredApp(null); setHoverPos(null); }}
                  >
                    <button
                      onClick={() => handleAppClick(win.appId as AppId)}
                      className={`relative h-9 w-9 rounded-lg flex items-center justify-center transition-all duration-150 group ${
                        anyVisible
                          ? isLight
                            ? 'bg-slate-900/10'
                            : 'bg-white/15'
                          : isLight
                          ? 'hover:bg-slate-900/6 active:scale-95'
                          : 'hover:bg-white/10 active:scale-95'
                      }`}
                      title={displayWinTitle}
                    >
                      <Icon name={win.appId} size={22} className="transition-transform duration-150 group-hover:scale-105" />
                      <span
                        className={`absolute bottom-0.5 left-1/2 -translate-x-1/2 h-0.5 rounded-full os-accent-bg transition-all ${
                          anyVisible ? 'w-4' : 'w-1.5 opacity-70'
                        }`}
                      />
                    </button>

                    {/* Windows 11 Live Preview Card */}
                    <AnimatePresence>
                      {hoveredApp === win.appId && hoverPos && wins.length > 0 && (
                        <motion.div
                          initial={{ opacity: 0, y: 8, scale: 0.96 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          exit={{ opacity: 0, y: 6, scale: 0.96 }}
                          transition={{ duration: 0.12 }}
                          style={{
                            left: Math.max(120, Math.min((typeof window !== 'undefined' ? window.innerWidth : 1280) - 120, hoverPos.x)),
                            transform: 'translateX(-50%)',
                          }}
                          onMouseEnter={() => setHoveredApp(win.appId)}
                          onMouseLeave={() => { setHoveredApp(null); setHoverPos(null); }}
                          className="fixed bottom-14 z-[760] flex items-center gap-2 p-2 rounded-xl bg-slate-900/95 backdrop-blur-2xl border border-white/15 shadow-2xl pointer-events-auto text-white font-sans max-w-[90vw] overflow-x-auto"
                        >
                          {wins.map((w) => {
                            const wTitle = getLocalizedAppTitle(w.appId, language, w.title);
                            return (
                              <div
                                key={w.id}
                                className="w-48 flex flex-col gap-1.5 p-1.5 rounded-lg bg-white/[0.03] hover:bg-white/[0.07] border border-white/10 hover:border-cyan-400/40 transition group shrink-0"
                              >
                                <div className="flex items-center justify-between gap-1 px-1">
                                  <div className="flex items-center gap-1.5 min-w-0">
                                    <Icon name={w.appId} size={13} className="text-cyan-400 shrink-0" />
                                    <span className="text-[11px] font-medium text-white/90 truncate">{wTitle}</span>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      closeWindow(w.id);
                                      if (wins.length <= 1) {
                                        setHoveredApp(null);
                                        setHoverPos(null);
                                      }
                                    }}
                                    className="w-5 h-5 rounded flex items-center justify-center text-white/50 hover:text-white hover:bg-rose-600 transition shrink-0"
                                    title={isJa ? '閉じる' : 'Close'}
                                  >
                                    <Icon name="X" size={12} />
                                  </button>
                                </div>

                                <button
                                  type="button"
                                  onClick={() => {
                                    if (w.minimized) restoreWindow(w.id);
                                    else focusWindow(w.id);
                                    setHoveredApp(null);
                                    setHoverPos(null);
                                  }}
                                  className="h-28 w-full bg-black/60 rounded border border-white/10 group-hover:border-cyan-400/30 overflow-hidden relative flex flex-col justify-between p-2 text-left transition cursor-pointer"
                                >
                                  <div className="w-full h-4 bg-white/10 rounded-sm flex items-center px-1.5 gap-1 shrink-0">
                                    <div className="w-1.5 h-1.5 rounded-full bg-white/30" />
                                    <div className="w-1.5 h-1.5 rounded-full bg-white/30" />
                                    <div className="w-1.5 h-1.5 rounded-full bg-white/30" />
                                    <span className="text-[9px] text-white/50 truncate ml-1 font-mono">{wTitle}</span>
                                  </div>

                                  <div className="flex-1 my-1 flex items-center justify-center">
                                    <Icon name={w.appId} size={28} className="text-white/30 group-hover:scale-110 group-hover:text-cyan-400/70 transition-all" />
                                  </div>

                                  <div className="text-[9px] text-white/40 font-mono truncate text-center">
                                    {w.minimized
                                      ? isJa
                                        ? '最小化中 · クリックで再開'
                                        : 'Minimized · Click to restore'
                                      : isJa
                                      ? 'クリックでアクティブ化'
                                      : 'Click to focus'}
                                  </div>
                                </button>
                              </div>
                            );
                          })}
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                );
              })}

            {/* Installed apps */}
            {installedApps.length > 0 && (
              <div className={`h-4 w-px mx-0.5 shrink-0 ${isLight ? 'bg-slate-900/15' : 'bg-white/10'}`} />
            )}
            {installedApps
              .filter(
                (app, idx, arr) =>
                  !TASKBAR_APPS.some((t) => t.appId === app.appId) &&
                  arr.findIndex((x) => (x.id || x.appId) === (app.id || app.appId)) === idx
              )
              .slice(0, 3)
              .map((app, idx) => {
                const wins = currentDesktopWindows.filter((w) => w.appId === app.appId);
                const active = wins.length > 0;
                const anyVisible = wins.some((w) => !w.minimized);
                return (
                  <div
                    key={`${app.id || app.appId}-${idx}`}
                    className="relative group shrink-0"
                    onMouseEnter={(e) => handleMouseEnterIcon(e, app.id || app.appId)}
                    onMouseLeave={() => { setHoveredApp(null); setHoverPos(null); }}
                  >
                    <button
                      onClick={() => handleInstalledAppClick(app.id || app.appId)}
                      className={`relative h-9 w-9 rounded-lg flex items-center justify-center transition-all duration-150 group ${
                        anyVisible
                          ? isLight
                            ? 'bg-slate-900/10'
                            : 'bg-white/15'
                          : isLight
                          ? 'hover:bg-slate-900/6 active:scale-95'
                          : 'hover:bg-white/10 active:scale-95'
                      }`}
                      title={app.name}
                    >
                      <Icon name={app.icon} size={22} className="transition-transform duration-150 group-hover:scale-105" />
                      {active && (
                        <span
                          className={`absolute bottom-0.5 left-1/2 -translate-x-1/2 h-0.5 rounded-full os-accent-bg transition-all ${
                            anyVisible ? 'w-4' : 'w-1.5 opacity-60'
                          }`}
                        />
                      )}
                    </button>

                    {/* Live Preview Card for Installed Apps */}
                    <AnimatePresence>
                      {hoveredApp === (app.id || app.appId) && hoverPos && wins.length > 0 && (
                        <motion.div
                          initial={{ opacity: 0, y: 8, scale: 0.96 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          exit={{ opacity: 0, y: 6, scale: 0.96 }}
                          transition={{ duration: 0.12 }}
                          style={{
                            left: Math.max(120, Math.min((typeof window !== 'undefined' ? window.innerWidth : 1280) - 120, hoverPos.x)),
                            transform: 'translateX(-50%)',
                          }}
                          onMouseEnter={() => setHoveredApp(app.id || app.appId)}
                          onMouseLeave={() => { setHoveredApp(null); setHoverPos(null); }}
                          className="fixed bottom-14 z-[760] flex items-center gap-2 p-2 rounded-xl bg-slate-900/95 backdrop-blur-2xl border border-white/15 shadow-2xl pointer-events-auto text-white font-sans max-w-[90vw] overflow-x-auto"
                        >
                          {wins.map((w) => {
                            const wTitle = getLocalizedAppTitle(w.appId, language, w.title);
                            return (
                              <div
                                key={w.id}
                                className="w-48 flex flex-col gap-1.5 p-1.5 rounded-lg bg-white/[0.03] hover:bg-white/[0.07] border border-white/10 hover:border-cyan-400/40 transition group shrink-0"
                              >
                                <div className="flex items-center justify-between gap-1 px-1">
                                  <div className="flex items-center gap-1.5 min-w-0">
                                    <Icon name={app.icon} size={13} className="text-cyan-400 shrink-0" />
                                    <span className="text-[11px] font-medium text-white/90 truncate">{wTitle}</span>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      closeWindow(w.id);
                                      if (wins.length <= 1) {
                                        setHoveredApp(null);
                                        setHoverPos(null);
                                      }
                                    }}
                                    className="w-5 h-5 rounded flex items-center justify-center text-white/50 hover:text-white hover:bg-rose-600 transition shrink-0"
                                    title={isJa ? '閉じる' : 'Close'}
                                  >
                                    <Icon name="X" size={12} />
                                  </button>
                                </div>

                                <button
                                  type="button"
                                  onClick={() => {
                                    if (w.minimized) restoreWindow(w.id);
                                    else focusWindow(w.id);
                                    setHoveredApp(null);
                                    setHoverPos(null);
                                  }}
                                  className="h-28 w-full bg-black/60 rounded border border-white/10 group-hover:border-cyan-400/30 overflow-hidden relative flex flex-col justify-between p-2 text-left transition cursor-pointer"
                                >
                                  <div className="w-full h-4 bg-white/10 rounded-sm flex items-center px-1.5 gap-1 shrink-0">
                                    <div className="w-1.5 h-1.5 rounded-full bg-white/30" />
                                    <div className="w-1.5 h-1.5 rounded-full bg-white/30" />
                                    <div className="w-1.5 h-1.5 rounded-full bg-white/30" />
                                    <span className="text-[9px] text-white/50 truncate ml-1 font-mono">{wTitle}</span>
                                  </div>

                                  <div className="flex-1 my-1 flex items-center justify-center">
                                    <Icon name={app.icon} size={28} className="text-white/30 group-hover:scale-110 group-hover:text-cyan-400/70 transition-all" />
                                  </div>

                                  <div className="text-[9px] text-white/40 font-mono truncate text-center">
                                    {w.minimized
                                      ? isJa
                                        ? '最小化中 · クリックで再開'
                                        : 'Minimized · Click to restore'
                                      : isJa
                                      ? 'クリックでアクティブ化'
                                      : 'Click to focus'}
                                  </div>
                                </button>
                              </div>
                            );
                          })}
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                );
              })}
          </div>

          {/* Right: Flat System Tray */}
          <div className="flex items-center gap-1.5 min-w-0 justify-end">
            <AIAssistant />
            <button
              type="button"
              onClick={() => {
                setTrayOpen(false);
                setCalendarFlyoutOpen(false);
                setLiveClipOpen((v) => !v);
              }}
              className={`p-1.5 rounded-lg transition cursor-pointer ${
                liveClipOpen
                  ? 'bg-cyan-500/25 text-cyan-300'
                  : isLight
                  ? 'hover:bg-slate-900/10 text-slate-700'
                  : 'hover:bg-white/10 text-white/80'
              }`}
              title={isJa ? 'LiveClip マルチデバイス同期' : 'LiveClip Cross-Device Sync'}
            >
              <ClipboardCopy size={14} />
            </button>
            {wakeLockState.active && (
              <button
                type="button"
                onClick={() => openApp('settings')}
                title={wakeLockTooltip}
                className={`flex items-center gap-1 px-2 py-1 rounded-lg border transition cursor-pointer ${
                  isLight
                    ? 'bg-amber-500/15 border-amber-500/35 text-amber-700 hover:bg-amber-500/25'
                    : 'bg-amber-400/18 border-amber-300/35 text-amber-200 hover:bg-amber-400/25'
                }`}
              >
                <Sun size={12} />
                <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
              </button>
            )}
            <div className={`h-4 w-px mx-0.5 shrink-0 ${isLight ? 'bg-slate-900/15' : 'bg-white/10'}`} />
            <button
              onClick={() => setTrayOpen((v) => !v)}
              className={`flex items-center gap-2 px-2.5 py-1 rounded-lg transition ${
                isLight
                  ? 'bg-slate-900/5 hover:bg-slate-900/10 text-slate-900'
                  : 'bg-white/[0.05] hover:bg-white/[0.12] text-white'
              }`}
              title={isJa ? 'システムコントロール' : 'System Controls'}
            >
              <div className="flex items-center gap-1.5">
                <Icon name="Wifi" size={13} className={quickSettings.wifi ? 'os-accent-text' : 'opacity-40'} />
                <Icon
                  name={soundEnabled && volume > 0 ? 'Volume2' : 'VolumeX'}
                  size={13}
                  className={soundEnabled && volume > 0 ? 'os-accent-text' : 'opacity-40'}
                />
              </div>
              <div className="text-right leading-tight hidden sm:block shrink-0">
                <div className="text-[11.5px] font-semibold tabular-nums font-mono whitespace-nowrap">{timeStr}</div>
                <div className="text-[10.5px] opacity-80 whitespace-nowrap">{dateStr}</div>
              </div>
            </button>
          </div>
        </div>
    )}

      {/* Instant App Search Dropdown */}
      <AnimatePresence>
        {searchFocused && (
          <motion.div
            ref={searchDropdownRef}
            initial={{
              opacity: 0,
              x: activeBarEdge === 'left' ? -10 : activeBarEdge === 'right' ? 10 : 0,
              y: activeBarEdge === 'top' ? -10 : activeBarEdge === 'bottom' ? 10 : 0,
              scale: 0.98,
            }}
            animate={{ opacity: 1, x: 0, y: 0, scale: 1 }}
            exit={{
              opacity: 0,
              x: activeBarEdge === 'left' ? -10 : activeBarEdge === 'right' ? 10 : 0,
              y: activeBarEdge === 'top' ? -10 : activeBarEdge === 'bottom' ? 10 : 0,
              scale: 0.98,
            }}
            transition={{ duration: 0.14 }}
            style={
              activeBarEdge === 'left'
                ? { left: Math.max(12, shellLayout.snapWorkArea.insets.left + 10), top: Math.max(12, shellLayout.snapWorkArea.insets.top + 12) }
                : activeBarEdge === 'right'
                ? { right: Math.max(12, shellLayout.snapWorkArea.insets.right + 10), top: Math.max(12, shellLayout.snapWorkArea.insets.top + 12) }
                : activeBarEdge === 'top'
                ? { left: Math.max(12, shellLayout.snapWorkArea.insets.left + 12), top: Math.max(12, shellLayout.snapWorkArea.insets.top + 10) }
                : { left: Math.max(12, shellLayout.snapWorkArea.insets.left + 12), bottom: Math.max(12, shellLayout.snapWorkArea.insets.bottom + 10) }
            }
            className={`liquid-glass-menu fixed z-[750] w-64 p-2 overflow-hidden transition-[left,right,top,bottom] duration-200 ${
              isLight ? 'text-slate-900' : 'text-white'
            }`}
          >
            <div className="px-2.5 py-1 text-[10px] font-medium uppercase tracking-wider opacity-45">
              {isJa ? 'アプリケーション' : 'Applications'}
            </div>
            <div className="space-y-0.5">
              {filteredSearchApps.length > 0 ? (
                filteredSearchApps.map((item) => (
                  <button
                    key={item.appId}
                    type="button"
                    onClick={() => {
                      openApp(item.appId);
                      setSearchQuery('');
                      setSearchFocused(false);
                    }}
                    className={`w-full flex items-center gap-3 px-2.5 py-2 rounded-lg text-left transition group ${
                      isLight ? 'hover:bg-slate-900/5' : 'hover:bg-white/10'
                    }`}
                  >
                    <div className="w-7 h-7 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                      <Icon name={item.appId} size={22} />
                    </div>
                    <span className="text-xs font-medium truncate">
                      {item.label}
                    </span>
                  </button>
                ))
              ) : (
                <div className="px-3 py-4 text-center text-xs opacity-45">
                  {isJa ? '該当するアプリがありません' : 'No matching apps found'}
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Redesigned Liquid Glass Quick Controls Center + Live Now Playing Music Player */}
      <AnimatePresence>
        {trayOpen && (
          <>
            <div className="fixed inset-0 z-[690]" onClick={() => setTrayOpen(false)} />
            <motion.div
              initial={{
                opacity: 0,
                x: activeBarEdge === 'left' ? -14 : activeBarEdge === 'right' ? 14 : 0,
                y: activeBarEdge === 'top' ? -14 : activeBarEdge === 'bottom' ? 14 : 0,
                scale: 0.96,
              }}
              animate={{ opacity: 1, x: 0, y: 0, scale: 1 }}
              exit={{
                opacity: 0,
                x: activeBarEdge === 'left' ? -14 : activeBarEdge === 'right' ? 14 : 0,
                y: activeBarEdge === 'top' ? -14 : activeBarEdge === 'bottom' ? 14 : 0,
                scale: 0.96,
              }}
              transition={{ type: 'spring', stiffness: 420, damping: 30 }}
              style={
                activeBarEdge === 'left'
                  ? {
                      left: Math.max(12, shellLayout.snapWorkArea.insets.left + 10),
                      top: Math.max(12, shellLayout.snapWorkArea.insets.top + 12),
                      bottom: Math.max(12, shellLayout.snapWorkArea.insets.bottom + 12),
                    }
                  : activeBarEdge === 'right'
                  ? {
                      right: Math.max(12, shellLayout.snapWorkArea.insets.right + 10),
                      top: Math.max(12, shellLayout.snapWorkArea.insets.top + 12),
                      bottom: Math.max(12, shellLayout.snapWorkArea.insets.bottom + 12),
                    }
                  : activeBarEdge === 'top'
                  ? {
                      top: Math.max(12, shellLayout.snapWorkArea.insets.top + 10),
                      right: Math.max(12, shellLayout.snapWorkArea.insets.right + 12),
                      maxHeight: `calc(100vh - ${Math.max(24, shellLayout.snapWorkArea.insets.top + shellLayout.snapWorkArea.insets.bottom + 24)}px)`,
                    }
                  : {
                      bottom: Math.max(12, shellLayout.snapWorkArea.insets.bottom + 10),
                      right: Math.max(12, shellLayout.snapWorkArea.insets.right + 12),
                      maxHeight: `calc(100vh - ${Math.max(24, shellLayout.snapWorkArea.insets.top + shellLayout.snapWorkArea.insets.bottom + 24)}px)`,
                    }
              }
              className={`liquid-glass-menu fixed z-[750] p-4 space-y-3.5 select-none overflow-y-auto no-scrollbar transition-[left,right,top,bottom] duration-200 ${
                activeBarEdge === 'left' || activeBarEdge === 'right'
                  ? 'w-[min(88vw,348px)]'
                  : 'w-[360px] sm:w-[390px] max-w-[calc(100vw-24px)]'
              } ${
                isLight ? 'text-slate-900' : 'text-white'
              }`}
            >
              {/* Top Header */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 shrink-0">
                  <Icon name="Sliders" size={14} className="text-cyan-400 shrink-0" />
                  <span className="text-xs font-bold tracking-wide whitespace-nowrap">
                    {isJa ? 'クイックコントロール' : 'Quick Controls'}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0 ml-auto">
                  <button
                    type="button"
                    onClick={() => {
                      if (!isStealthNoticeAcknowledged()) {
                        setStealthNoticeOpen(true);
                        return;
                      }
                      const res = launchStealthAboutBlank(loadStealthCloakConfig());
                      addNotification({
                        title: isJa ? 'ステルス起動' : 'Stealth Launch',
                        message: isJa ? res.messageJa : res.messageEn,
                        icon: res.ok ? 'Shield' : 'AlertCircle',
                      });
                    }}
                    className={`px-2 py-1 rounded-xl text-[10.5px] font-bold flex items-center gap-1 transition cursor-pointer whitespace-nowrap ${
                      isLight
                        ? 'bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-700'
                        : 'bg-indigo-500/20 hover:bg-indigo-500/30 border border-indigo-400/30 text-indigo-200'
                    }`}
                    title={isJa ? 'about:blank ステルスタブで起動' : 'Launch in stealth about:blank tab'}
                  >
                    <Icon name="Shield" size={12} />
                    <span>{isJa ? 'ステルス' : 'Stealth'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTrayOpen(false);
                      lockSystem();
                    }}
                    className={`px-2 py-1 rounded-xl text-[10.5px] font-bold flex items-center gap-1 transition cursor-pointer whitespace-nowrap ${
                      isLight
                        ? 'bg-slate-900/5 hover:bg-slate-900/10 text-slate-700'
                        : 'bg-white/10 hover:bg-white/20 text-white/85'
                    }`}
                    title={isJa ? '今すぐ画面をロック' : 'Lock screen now'}
                  >
                    <Icon name="Lock" size={12} />
                    <span>{isJa ? 'ロック' : 'Lock'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTrayOpen(false);
                      openApp('settings');
                    }}
                    className="px-2.5 py-1 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/30 text-[11px] text-cyan-300 font-bold flex items-center gap-1 transition cursor-pointer whitespace-nowrap"
                  >
                    <Icon name="Settings" size={12} />
                    <span>{getLocalizedAppTitle('settings', language)}</span>
                  </button>
                </div>
              </div>

              {/* LIVE NOW PLAYING MUSIC CARD (Shown prominently when music is playing or loaded) */}
              {musicState?.currentTrack ? (
                <div
                  className={`p-3.5 rounded-2xl border relative overflow-hidden transition-all ${
                    musicState.isPlaying
                      ? 'bg-gradient-to-br from-cyan-950/80 via-slate-900/90 to-fuchsia-950/60 border-cyan-400/40 shadow-lg text-white'
                      : isLight
                      ? 'bg-slate-900/5 border-slate-900/10'
                      : 'bg-white/[0.05] border-white/10'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div
                      onClick={() => {
                        setTrayOpen(false);
                        openApp('synth');
                      }}
                      className="relative w-12 h-12 rounded-xl overflow-hidden shrink-0 border border-white/20 shadow-md cursor-pointer group"
                      style={{
                        background:
                          musicState.coverGradient ||
                          'linear-gradient(135deg, #06b6d4, #6366f1)',
                      }}
                    >
                      {(musicState.artworkUrl || musicState.currentTrack.cover) ? (
                        <img
                          src={musicState.artworkUrl || musicState.currentTrack.cover}
                          alt={musicState.currentTrack.title}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-white">
                          <Icon name="Music" size={20} />
                        </div>
                      )}
                      {musicState.isPlaying && (
                        <div className="absolute bottom-1 right-1 px-1 py-0.5 rounded bg-black/70 text-[8px] font-mono text-cyan-300 font-bold">
                          LIVE
                        </div>
                      )}
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[10px] font-mono uppercase tracking-wider text-cyan-300 font-bold flex items-center gap-1">
                          <Icon name="Music" size={10} />
                          <span>
                            {musicState.isPlaying
                              ? isJa
                                ? '再生中'
                                : 'NOW PLAYING'
                              : isJa
                              ? '一時停止中'
                              : 'PAUSED'}
                          </span>
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setTrayOpen(false);
                            openApp('synth');
                          }}
                          className="inline-flex items-center gap-1 text-[10px] text-cyan-300 hover:underline font-bold cursor-pointer whitespace-nowrap shrink-0"
                          title={isJa ? 'ミュージックを開く' : 'Open Music'}
                          aria-label={isJa ? 'ミュージックを開く' : 'Open Music'}
                        >
                          <MaterialSymbol name="open_in_new" size={13} />
                        </button>
                      </div>
                      <div className="text-xs font-black truncate mt-0.5">
                        {musicState.currentTrack.title}
                      </div>
                      <div className="text-[11px] opacity-70 truncate">
                        {musicState.currentTrack.artist}
                      </div>
                    </div>

                    {/* Playback Controls */}
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => prevMusicTrack()}
                        className="w-7 h-7 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center transition cursor-pointer"
                        title={isJa ? '前の曲' : 'Previous Track'}
                      >
                        <Icon name="SkipBack" size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={() => globalAudio.togglePlay()}
                        className="w-8 h-8 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 flex items-center justify-center shadow-md transition cursor-pointer"
                        title={musicState.isPlaying ? (isJa ? '一時停止' : 'Pause') : isJa ? '再生' : 'Play'}
                      >
                        <Icon name={musicState.isPlaying ? 'Pause' : 'Play'} size={14} />
                      </button>
                      <button
                        type="button"
                        onClick={() => nextMusicTrack()}
                        className="w-7 h-7 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center transition cursor-pointer"
                        title={isJa ? '次の曲' : 'Next Track'}
                      >
                        <Icon name="SkipForward" size={13} />
                      </button>
                    </div>
                  </div>

                  {/* Interactive Seek Bar */}
                  <div className="mt-2.5 flex items-center gap-2 text-[10px] font-mono opacity-85">
                    <span>
                      {Math.floor((musicState.currentTime || 0) / 60)}:
                      {Math.floor((musicState.currentTime || 0) % 60)
                        .toString()
                        .padStart(2, '0')}
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={Math.max(1, musicState.duration || 180)}
                      value={Math.min(
                        musicState.currentTime || 0,
                        musicState.duration || 180
                      )}
                      onChange={(e) => globalAudio.seek(Number(e.target.value))}
                      className="flex-1 h-1 accent-cyan-400 cursor-pointer"
                    />
                    <span>
                      {Math.floor(
                        (musicState.duration || 180) / 60
                      )}
                      :
                      {Math.floor(
                        (musicState.duration || 180) % 60
                      )
                        .toString()
                        .padStart(2, '0')}
                    </span>
                  </div>
                </div>
              ) : (
                <div
                  onClick={() => {
                    setTrayOpen(false);
                    openApp('synth');
                  }}
                  className={`p-3 rounded-2xl border flex items-center justify-between cursor-pointer transition ${
                    isLight
                      ? 'bg-slate-900/5 hover:bg-slate-900/10 border-slate-900/10'
                      : 'bg-white/[0.04] hover:bg-white/[0.08] border-white/10'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-cyan-500/20 text-cyan-400 flex items-center justify-center">
                      <Icon name="Music" size={16} />
                    </div>
                    <div>
                      <div className="text-xs font-bold">{getLocalizedAppTitle('synth', language)}</div>
                      <div className="text-[10px] opacity-60">
                        {isJa ? 'クリックして音楽を再生' : 'Click to play music'}
                      </div>
                    </div>
                  </div>
                  <Icon name="Play" size={14} className="text-cyan-400" />
                </div>
              )}

              {/* Quick Toggle Tiles Grid (2x3) */}
              <div className="grid grid-cols-3 gap-2">
                {[
                  {
                    key: 'wifi' as const,
                    label: 'Wi-Fi',
                    sub: quickSettings.wifi ? (isJa ? '接続済み' : 'Connected') : isJa ? 'オフ' : 'Off',
                    icon: 'Wifi',
                  },
                  {
                    key: 'bluetooth' as const,
                    label: 'Bluetooth',
                    sub: quickSettings.bluetooth ? (isJa ? 'オン' : 'On') : isJa ? 'オフ' : 'Off',
                    icon: 'Bluetooth',
                  },
                  {
                    key: 'darkMode' as const,
                    label: isJa ? 'ダークモード' : 'Dark Mode',
                    sub: quickSettings.darkMode ? (isJa ? 'ダーク' : 'Dark') : isJa ? 'ライト' : 'Light',
                    icon: 'Moon',
                  },
                  {
                    key: 'dnd' as const,
                    label: isJa ? '集中モード' : 'Do Not Disturb',
                    sub: quickSettings.dnd ? (isJa ? 'オン' : 'On') : isJa ? 'オフ' : 'Off',
                    icon: 'BellOff',
                  },
                  {
                    key: 'liteMode' as const,
                    label: isJa ? '軽量モード' : 'Lite Mode',
                    sub: quickSettings.liteMode ? (isJa ? '省負荷' : 'Eco') : isJa ? 'フル GPU' : 'Full GPU',
                    icon: 'Zap',
                  },
                  {
                    key: 'batterySaver' as const,
                    label: isJa ? '省電力' : 'Battery Saver',
                    sub: quickSettings.batterySaver ? (isJa ? '有効' : 'Active') : isJa ? '標準' : 'Standard',
                    icon: 'BatteryCharging',
                  },
                ].map((q) => (
                  <button
                    key={q.key}
                    type="button"
                    onClick={() => toggleQuick(q.key)}
                    className={`flex flex-col items-start gap-1 p-2.5 rounded-2xl border text-left transition cursor-pointer ${
                      quickSettings[q.key]
                        ? 'os-accent-bg border-transparent shadow-md'
                        : isLight
                        ? 'bg-slate-900/5 border-slate-900/10 text-slate-700 hover:bg-slate-900/10'
                        : 'bg-white/[0.05] border-white/10 text-white/75 hover:bg-white/10'
                    }`}
                  >
                    <Icon name={q.icon} size={15} />
                    <div className="min-w-0 w-full">
                      <div className="text-[11px] font-bold truncate">{q.label}</div>
                      <div className="text-[9px] opacity-75 truncate">{q.sub}</div>
                    </div>
                  </button>
                ))}
              </div>

              {/* Screen Wake Lock Quick Status & Manual Hold */}
              <div
                className={`flex items-center justify-between gap-2 rounded-2xl px-3 py-2 border ${
                  wakeLockState.active
                    ? isLight
                      ? 'bg-amber-500/12 border-amber-500/30 text-amber-900'
                      : 'bg-amber-400/12 border-amber-300/30 text-amber-100'
                    : isLight
                    ? 'bg-slate-900/[0.03] border-slate-900/10 text-slate-700'
                    : 'bg-white/[0.04] border-white/10 text-white/80'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Sun
                    size={15}
                    className={wakeLockState.active ? 'text-amber-400 shrink-0' : 'opacity-50 shrink-0'}
                  />
                  <div className="min-w-0">
                    <div className="text-[11px] font-bold truncate">
                      {isJa ? '画面スリープ防止 (Wake Lock)' : 'Screen Wake Lock'}
                    </div>
                    <div className="text-[9.5px] opacity-75 truncate">
                      {wakeLockState.active
                        ? isJa
                          ? `保持中: ${wakeLockReasonsLabel || '有効'}`
                          : `Active: ${wakeLockReasonsLabel || 'On'}`
                        : !wakeLockState.secureContext
                        ? isJa
                          ? 'HTTPS 接続が必要'
                          : 'HTTPS required'
                        : !wakeLockState.supported
                        ? isJa
                          ? 'ブラウザ非対応'
                          : 'Browser unsupported'
                        : wakeLockState.policy.enabled
                        ? isJa
                          ? '待機中（自動制御）'
                          : 'Standby (Auto)'
                        : isJa
                        ? '設定でオフ'
                        : 'Disabled'}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setWakeLockManualHold(!wakeLockState.manualHold)}
                  className={`shrink-0 px-2.5 py-1 rounded-xl text-[10.5px] font-bold transition cursor-pointer ${
                    wakeLockState.manualHold
                      ? 'bg-amber-500 text-black shadow-sm'
                      : isLight
                      ? 'bg-slate-900/10 hover:bg-slate-900/15 text-slate-800'
                      : 'bg-white/10 hover:bg-white/15 text-white'
                  }`}
                >
                  {wakeLockState.manualHold
                    ? isJa
                      ? '手動保持中'
                      : 'Held'
                    : isJa
                    ? '常時ON'
                    : 'Hold'}
                </button>
              </div>

              {/* Volume & Brightness Sliders */}
              <div
                className={`rounded-2xl p-3 border space-y-3 ${
                  isLight ? 'bg-slate-900/[0.03] border-slate-900/10' : 'bg-white/[0.04] border-white/10'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between text-xs mb-1">
                    <button
                      type="button"
                      onClick={() => setSoundEnabled(!soundEnabled)}
                      className="flex items-center gap-1.5 font-bold hover:opacity-80 transition cursor-pointer"
                    >
                      <Icon
                        name={soundEnabled && volume > 0 ? 'Volume2' : 'VolumeX'}
                        size={13}
                        className="os-accent-text"
                      />
                      <span>{isJa ? 'システム音量' : 'System Volume'}</span>
                    </button>
                    <span className="font-mono text-[11px] font-bold opacity-75">
                      {soundEnabled ? `${volume}%` : isJa ? 'ミュート' : 'Muted'}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={soundEnabled ? volume : 0}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setVolume(val);
                      globalAudio.setVolume(val / 100);
                      if (val > 0 && !soundEnabled) setSoundEnabled(true);
                    }}
                    style={{
                      background: `linear-gradient(to right, var(--os-accent) 0%, var(--os-accent) ${
                        soundEnabled ? volume : 0
                      }%, ${isLight ? 'rgba(15,23,42,0.18)' : 'rgba(255,255,255,0.22)'} ${
                        soundEnabled ? volume : 0
                      }%, ${isLight ? 'rgba(15,23,42,0.18)' : 'rgba(255,255,255,0.22)'} 100%)`,
                    }}
                    className="glass-slider w-full"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="flex items-center gap-1.5 font-bold">
                      <Icon name="Sun" size={13} className="text-amber-400" />
                      <span>{isJa ? '画面の明るさ' : 'Display Brightness'}</span>
                    </span>
                    <span className="font-mono text-[11px] font-bold opacity-85">
                      {brightness}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={30}
                    max={100}
                    value={brightness}
                    onChange={(e) => setBrightness(Number(e.target.value))}
                    style={{
                      background: `linear-gradient(to right, #f59e0b 0%, #f59e0b ${Math.round(
                        ((brightness - 30) / 70) * 100
                      )}%, ${isLight ? 'rgba(15,23,42,0.18)' : 'rgba(255,255,255,0.22)'} ${Math.round(
                        ((brightness - 30) / 70) * 100
                      )}%, ${isLight ? 'rgba(15,23,42,0.18)' : 'rgba(255,255,255,0.22)'} 100%)`,
                    }}
                    className="glass-slider w-full"
                  />
                </div>
              </div>

              {/* Auto-Lock Timeout Quick Selector */}
              <div
                className={`rounded-2xl p-3 border space-y-2 ${
                  isLight ? 'bg-slate-900/[0.03] border-slate-900/10' : 'bg-white/[0.04] border-white/10'
                }`}
              >
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-bold flex items-center gap-1.5">
                    <Icon name="Clock" size={12} className="text-cyan-400" />
                    <span>{isJa ? '自動画面ロック時間' : 'Auto Screen Lock'}</span>
                  </span>
                  <span className="font-mono text-[10px] text-cyan-400 font-bold">
                    {autoLockMinutes === 0
                      ? isJa
                        ? 'オフ'
                        : 'Off'
                      : isJa
                      ? `${autoLockMinutes}分後`
                      : `${autoLockMinutes}m`}
                  </span>
                </div>
                <div className="grid grid-cols-5 gap-1">
                  {[
                    { m: 0, label: isJa ? 'オフ' : 'Off' },
                    { m: 1, label: isJa ? '1分' : '1m' },
                    { m: 5, label: isJa ? '5分' : '5m' },
                    { m: 15, label: isJa ? '15分' : '15m' },
                    { m: 30, label: isJa ? '30分' : '30m' },
                  ].map((opt) => (
                    <button
                      key={opt.m}
                      type="button"
                      onClick={() => setAutoLockMinutes(opt.m)}
                      className={`py-1 rounded-lg text-[10px] font-bold transition cursor-pointer ${
                        autoLockMinutes === opt.m
                          ? 'bg-cyan-400 text-slate-950 shadow'
                          : isLight
                          ? 'bg-slate-900/5 hover:bg-slate-900/10 text-slate-700'
                          : 'bg-white/5 hover:bg-white/15 text-white/75'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Standalone Calendar Flyout Popup */}
      <AnimatePresence>
        {calendarFlyoutOpen && (
          <>
            <div className="fixed inset-0 z-[690]" onClick={() => setCalendarFlyoutOpen(false)} />
            <motion.div
              initial={{
                opacity: 0,
                x: activeBarEdge === 'left' ? -16 : activeBarEdge === 'right' ? 16 : 0,
                y: activeBarEdge === 'top' ? -16 : activeBarEdge === 'bottom' ? 16 : 0,
                scale: 0.95,
              }}
              animate={{ opacity: 1, x: 0, y: 0, scale: 1 }}
              exit={{
                opacity: 0,
                x: activeBarEdge === 'left' ? -16 : activeBarEdge === 'right' ? 16 : 0,
                y: activeBarEdge === 'top' ? -16 : activeBarEdge === 'bottom' ? 16 : 0,
                scale: 0.95,
              }}
              transition={{ type: 'spring', damping: 25, stiffness: 300 }}
              style={
                activeBarEdge === 'left'
                  ? {
                      left: Math.max(12, shellLayout.snapWorkArea.insets.left + 10),
                      bottom: Math.max(12, shellLayout.snapWorkArea.insets.bottom + 12),
                    }
                  : activeBarEdge === 'right'
                  ? {
                      right: Math.max(12, shellLayout.snapWorkArea.insets.right + 10),
                      bottom: Math.max(12, shellLayout.snapWorkArea.insets.bottom + 12),
                    }
                  : activeBarEdge === 'top'
                  ? {
                      right: Math.max(12, shellLayout.snapWorkArea.insets.right + 12),
                      top: Math.max(12, shellLayout.snapWorkArea.insets.top + 10),
                    }
                  : {
                      right: Math.max(12, shellLayout.snapWorkArea.insets.right + 12),
                      bottom: Math.max(12, shellLayout.snapWorkArea.insets.bottom + 10),
                    }
              }
              className={`liquid-glass-menu fixed z-[760] w-80 max-w-[calc(100vw-24px)] max-h-[calc(100vh-112px)] overflow-y-auto p-4 select-none flex flex-col gap-3 transition-[left,right,top,bottom] duration-200 ${
                isLight ? 'text-slate-900' : 'text-white'
              }`}
            >
              <div className="flex items-center justify-between pb-2">
                <div className="text-sm font-bold flex items-center gap-2">
                  <Icon name="Calendar" size={16} className="text-cyan-400" />
                  <span>{now.toLocaleDateString(isJa ? 'ja-JP' : 'en-US', { month: 'long', year: 'numeric' })}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setCalendarFlyoutOpen(false)}
                  className={`p-1 rounded-full transition cursor-pointer ${
                    isLight ? 'hover:bg-slate-900/10 text-slate-600' : 'hover:bg-white/10 text-white/70 hover:text-white'
                  }`}
                >
                  <Icon name="X" size={14} />
                </button>
              </div>

              {/* Mini Month Grid */}
              <div className="grid grid-cols-7 gap-1 text-center text-xs">
                {(isJa ? ['日', '月', '火', '水', '木', '金', '土'] : ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa']).map((d, i) => (
                  <div
                    key={d}
                    className={`font-semibold py-1 ${
                      i === 0
                        ? 'text-rose-400'
                        : i === 6
                        ? 'text-sky-400'
                        : isLight
                        ? 'text-slate-600'
                        : 'text-white/65'
                    }`}
                  >
                    {d}
                  </div>
                ))}
                {(() => {
                  const firstDay = new Date(now.getFullYear(), now.getMonth(), 1).getDay();
                  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
                  return (
                    <>
                      {Array.from({ length: firstDay }, (_, i) => (
                        <div key={`pad-${i}`} className="h-7" />
                      ))}
                      {Array.from({ length: daysInMonth }, (_, i) => {
                        const day = i + 1;
                        const isToday = day === now.getDate();
                        return (
                          <div
                            key={day}
                            className={`h-7 rounded-xl flex items-center justify-center text-xs font-medium transition ${
                              isToday
                                ? 'bg-cyan-500 text-black font-bold shadow-md'
                                : isLight
                                ? 'hover:bg-slate-900/10 text-slate-800'
                                : 'hover:bg-white/10 text-white/90'
                            }`}
                          >
                            {day}
                          </div>
                        );
                      })}
                    </>
                  );
                })()}
              </div>

              <div
                className={`pt-2 border-t flex items-center justify-between text-[11px] ${
                  isLight ? 'border-slate-900/10 text-slate-600' : 'border-white/10 text-white/75'
                }`}
              >
                <span className="font-mono">
                  {now.toLocaleDateString(isJa ? 'ja-JP' : 'en-US', {
                    year: 'numeric',
                    month: 'short',
                    day: 'numeric',
                  })}{' '}
                  {timeStr}
                </span>
                <span className="text-cyan-400 font-semibold">{isJa ? '今日' : 'Today'}</span>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* LiveClip Multi-Device Realtime Clipboard Popup (edge-adaptive shape & layout) */}
      <LiveClipTrayModal
        isOpen={liveClipOpen}
        onClose={() => setLiveClipOpen(false)}
        edge={activeBarEdge}
      />

      <StealthNoticeModal
        open={stealthNoticeOpen}
        mode="about-blank"
        isJa={isJa}
        isLight={isLight}
        onCancel={() => setStealthNoticeOpen(false)}
        onConfirm={() => {
          setStealthNoticeOpen(false);
          const res = launchStealthAboutBlank(loadStealthCloakConfig());
          addNotification({
            title: isJa ? 'ステルス起動' : 'Stealth Launch',
            message: isJa ? res.messageJa : res.messageEn,
            icon: res.ok ? 'Shield' : 'AlertCircle',
          });
        }}
      />
    </>
  );
}
