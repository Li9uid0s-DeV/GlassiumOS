import React, { Component, ErrorInfo, ReactNode, Suspense, lazy, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useOS, Theme } from './OSContext';
import { MaterialSymbol } from './MaterialSymbols';
import { DesktopUniqueIcon } from './DesktopUniqueIcons';
import { WindowFrame } from './WindowFrame';
import { Taskbar } from './Taskbar';
import { StartMenu } from './StartMenu';
import { NotificationCenter } from './NotificationCenter';
import { WALLPAPERS, WallpaperOrbs } from './wallpapers';
import { LiquidShader } from './LiquidShader';
import { SpaceWallpaper } from './SpaceWallpaper';
import { Live2DWallpaper } from './Live2DWallpaper';
import { DynamicWorldWallpaper } from './DynamicWorldWallpaper';
import { LockScreen } from './LockScreen';
import {
  DEFAULT_BING_WALLPAPERS,
  BingWallpaperItem,
  fetchBingWallpapers,
  getDesktopBingIndex,
  setDesktopBingIndex,
  makeFallbackNatureSvgDataUri,
} from './bingWallpaperService';
import { renderExtraApp } from './apps/ExtraAppsSuite';
import { Icon } from './Icon';
import {
  AppId,
  TASKBAR_APPS,
  DESKTOP_ICON_SIZE_PRESETS,
  DesktopIconSize,
  UIStyle,
  UserProfile,
  OSLanguage,
  getLocalizedAppTitle,
} from './types';
import { resolveBackendUrl } from './backendConfig';
import { AppLogo } from './AppLogo';
import { GlasiusCard } from './GlasiusCard';
import {
  SharedStickyNote,
  subscribeSharedStickyNotes,
  upsertSharedStickyNote,
  removeSharedStickyNote,
  transferStickyToNewNote,
} from './cloudSyncService';
import { InitialSetupWizard, InitialSetupResult } from './InitialSetupWizard';
import { DesktopOverlaySuite } from './DesktopOverlaySuite';
import { Glassium6MaterialLightOverlay } from './Glassium6BetaOverlay';
import { doesWindowOverlapShellEdge } from './shellLayout';
import { useShellEdgeReveal, getEdgeSensorPositionClass } from './useShellEdgeReveal';
import { GlasispectGenUIDesktopSurface } from './genui/GlasispectGenUIDesktopSurface';
import {
  auth,
  onAuthStateChanged,
  ensureUserDocument,
  consumeRedirectSignInResult,
} from './firebaseService';
import { glassiumConnect } from './glassiumConnectService';
import { globalAudio } from './globalAudioManager';
import { isMusicAppMounted } from './musicBridge';
import { getSavedLiteModeDecision, saveLiteModeDecision } from './devicePerformance';

// Automatic multi-retry for dynamic chunks so transient network/SW hiccups never break app launch
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function lazyWithRetry<T extends React.ComponentType<any>>(
  factory: () => Promise<{ default: T }>
) {
  return lazy(async () => {
    const delays = [300, 700, 1200];
    let lastError: unknown;
    for (let attempt = 0; attempt <= delays.length; attempt += 1) {
      try {
        return await factory();
      } catch (err) {
        lastError = err;
        if (attempt < delays.length) {
          await new Promise((r) => setTimeout(r, delays[attempt]));
        }
      }
    }
    throw lastError;
  });
}

const TerminalApp = lazyWithRetry(() => import('./apps/Terminal').then((m) => ({ default: m.TerminalApp })));
const NotepadApp = lazyWithRetry(() => import('./apps/Notepad').then((m) => ({ default: m.NotepadApp })));
const FileExplorerApp = lazyWithRetry(() => import('./apps/FileExplorer').then((m) => ({ default: m.FileExplorerApp })));
const AppStoreApp = lazyWithRetry(() => import('./apps/AppStore').then((m) => ({ default: m.AppStoreApp })));
const CalendarApp = lazyWithRetry(() => import('./apps/CalendarApp').then((m) => ({ default: m.CalendarApp })));
const WeatherApp = lazyWithRetry(() => import('./apps/Weather').then((m) => ({ default: m.WeatherApp })));
const ClockApp = lazyWithRetry(() => import('./apps/ClockApp').then((m) => ({ default: m.ClockApp })));
const AIAssistantApp = lazyWithRetry(() => import('./apps/AIAssistantApp').then((m) => ({ default: m.AIAssistantApp })));
const Calculator = lazyWithRetry(() => import('./apps/Calculator').then((m) => ({ default: m.Calculator })));
const TaskManager = lazyWithRetry(() => import('./apps/TaskManager').then((m) => ({ default: m.TaskManager })));
const SettingsApp = lazyWithRetry(() => import('./apps/Settings').then((m) => ({ default: m.SettingsApp })));
const BrowserApp = lazyWithRetry(() => import('./apps/Browser').then((m) => ({ default: m.BrowserApp })));
const SynthVisualizerApp = lazyWithRetry(() => import('./apps/SynthVisualizer').then((m) => ({ default: m.SynthVisualizerApp })));
const MobileShell = lazyWithRetry(() => import('./mobile/MobileShell').then((m) => ({ default: m.MobileShell })));
const GameApp = lazyWithRetry(() => import('./apps/Game').then((m) => ({ default: m.GameApp })));
const EntertainmentApp = lazyWithRetry(() =>
  import('./apps/Entertainment').then((m) => ({ default: m.EntertainmentApp }))
);
const GlassiumStudioApp = lazyWithRetry(() =>
  import('./apps/GlassiumStudio').then((m) => ({ default: m.GlassiumStudioApp }))
);
const RetroCadeApp = lazyWithRetry(() =>
  import('./apps/RetroCade').then((m) => ({ default: m.RetroCadeApp }))
);
const GlassiumSonicStudio = lazyWithRetry(() =>
  import('./apps/GlassiumOfficeSuite').then((m) => ({ default: m.GlassiumSonicStudio }))
);
const GlassiumSheetApp = lazyWithRetry(() =>
  import('./apps/GlassiumOfficeSuite').then((m) => ({ default: m.GlassiumSheetApp }))
);
const GlassiumStageApp = lazyWithRetry(() =>
  import('./apps/GlassiumOfficeSuite').then((m) => ({ default: m.GlassiumStageApp }))
);
const GlassiumNoteApp = lazyWithRetry(() =>
  import('./apps/GlassiumOfficeSuite').then((m) => ({ default: m.GlassiumNoteApp }))
);
const GlassiumTsxRunnerApp = lazyWithRetry(() =>
  import('./apps/GlassiumOfficeSuite').then((m) => ({ default: m.GlassiumTsxRunnerApp }))
);
const GarageBandApp = lazyWithRetry(() =>
  import('./apps/GarageBand').then((m) => ({ default: m.GarageBandApp }))
);
const GlassiumChatApp = lazyWithRetry(() => import('./apps/GlassiumChat'));
const GlassbloxApp = lazyWithRetry(() =>
  import('./apps/Glassblox').then((m) => ({ default: m.GlassbloxApp }))
);

function renderApp(appId: string, payload?: unknown) {
  switch (appId) {
    case 'terminal':
      return <TerminalApp />;
    case 'notepad':
    case 'markdown':
    case 'diff':
    case 'wordcount':
      return <NotepadApp initialTab={appId} payload={payload as { fileName?: string; content?: string }} />;
    case 'explorer':
      return <FileExplorerApp payload={payload as { folderPath?: string[] }} />;
    case 'browser':
      return <BrowserApp payload={payload as { url?: string; isImage?: boolean }} />;
    case 'settings':
      return <SettingsApp />;
    case 'game':
    case 'minesweeper':
    case 'tictactoe':
    case 'memory':
    case 'typing':
    case 'sudoku':
      return <GameApp initialTab={appId} payload={payload as { gameId?: string }} />;
    case 'appstore':
      return <AppStoreApp />;
    case 'calculator':
    case 'unitconverter':
    case 'bmi':
    case 'expense':
      return <Calculator initialTab={appId} />;
    case 'taskmanager':
    case 'sysmon':
    case 'sysinfo':
      return <TaskManager initialTab={appId} />;
    case 'calendar':
    case 'kanban':
    case 'habit':
    case 'whiteboard':
      return <CalendarApp initialTab={appId} />;
    case 'synth':
    case 'drumpad':
    case 'tuner':
      return <SynthVisualizerApp initialTab={appId} />;
    case 'entertainment':
      return <EntertainmentApp initialTab={appId} payload={payload as { videoId?: string; mode?: string }} />;
    case 'weather':
      return <WeatherApp />;
    case 'clock':
    case 'pomodoro':
    case 'worldclock':
      return <ClockApp initialTab={(payload as { tab?: string } | undefined)?.tab || appId} />;
    case 'ai':
      return <AIAssistantApp />;
    case 'studio':
    case 'jsonformat':
    case 'regex':
    case 'base64':
    case 'morse':
    case 'passgen':
      return <GlassiumStudioApp initialTab={appId} />;
    case 'retrocade':
      return <RetroCadeApp />;
    case 'sonicstudio':
      return <GlassiumSonicStudio />;
    case 'glassexcel':
      return <GlassiumSheetApp />;
    case 'glassppt':
      return <GlassiumStageApp />;
    case 'glassnote':
      return <GlassiumNoteApp />;
    case 'tsxrunner': {
      const tsxPayload = payload as { tsxSource?: string; title?: string } | undefined;
      return <GlassiumTsxRunnerApp initialCode={tsxPayload?.tsxSource} initialTitle={tsxPayload?.title} />;
    }
    case 'garageband':
      return <GarageBandApp />;
    case 'chat':
      return <GlassiumChatApp />;
    case 'glassblox':
      return <GlassbloxApp />;
    default: {
      const extra = renderExtraApp(appId);
      if (extra) return extra;
      return <CustomAppView payload={payload as { url?: string; isCustomApp?: boolean }} />;
    }
  }
}

class WindowErrorBoundary extends Component<
  { children: ReactNode; appTitle?: string; language?: OSLanguage; resetKey?: number },
  { hasError: boolean; errorMsg: string; isChunkError: boolean }
> {
  constructor(props: { children: ReactNode; appTitle?: string; language?: OSLanguage; resetKey?: number }) {
    super(props);
    this.state = { hasError: false, errorMsg: '', isChunkError: false };
  }

  static getDerivedStateFromError(error: Error) {
    const msg = error?.message || 'Unexpected application error';
    const isChunkError = /dynamically imported module|loading chunk|failed to fetch|importing a module/i.test(msg);
    return { hasError: true, errorMsg: msg, isChunkError };
  }

  componentDidUpdate(prevProps: { resetKey?: number }) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, errorMsg: '', isChunkError: false });
    }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Window app error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      const isJa = this.props.language === 'ja';
      return (
        <div className="flex h-full w-full flex-col items-center justify-center gap-3 bg-slate-950/92 p-6 text-center text-white">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-rose-500/15 border border-rose-400/25 text-rose-400">
            <Icon name="XCircle" size={22} />
          </div>
          <div className="text-sm font-semibold">
            {isJa
              ? `${this.props.appTitle || 'アプリ'}の読み込み中に問題が発生しました`
              : `${this.props.appTitle || 'Application'} encountered an issue`}
          </div>
          <div className="max-w-md text-xs text-white/55 break-words">{this.state.errorMsg}</div>
          <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, errorMsg: '', isChunkError: false })}
              className="rounded-xl bg-white/12 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-white/20 transition cursor-pointer whitespace-nowrap"
            >
              {isJa ? 'アプリを再試行' : 'Retry App'}
            </button>
            {this.state.isChunkError && (
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="rounded-xl bg-cyan-400 px-3.5 py-1.5 text-xs font-bold text-slate-950 hover:bg-cyan-300 transition cursor-pointer whitespace-nowrap"
              >
                {isJa ? 'OSを再読み込み' : 'Reload OS'}
              </button>
            )}
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function CustomAppView({
  payload,
  language,
}: {
  payload?: { url?: string; isCustomApp?: boolean; appInfo?: { url?: string; name?: string } };
  language?: OSLanguage;
}) {
  const rawUrl = payload?.url || payload?.appInfo?.url;
  const isJa = language === 'ja';
  if (!rawUrl) {
    return (
      <div className="flex h-full w-full items-center justify-center text-white/40 text-sm">
        {isJa ? 'アプリを読み込めませんでした。' : 'Unable to load app.'}
      </div>
    );
  }
  const src = resolveBackendUrl(
    rawUrl.startsWith('/api/proxy') ? rawUrl : `/api/proxy?url=${encodeURIComponent(rawUrl)}`
  );
  return (
    <div className="h-full w-full min-w-0 min-h-0 bg-zinc-950">
      <iframe
        src={src}
        className="h-full w-full border-0"
        title={payload?.appInfo?.name || 'custom app'}
        sandbox="allow-scripts allow-forms allow-popups allow-modals"
      />
    </div>
  );
}

export function Desktop() {
  const {
    windows,
    mountedWindows,
    wallpaper,
    setWallpaper,
    customWallpapers,
    selectedCustomId,
    setSelectedCustomId,
    theme,
    accentColor,
    uiStyle,
    liteMode,
    setLiteMode,
    devicePerformance,
    transparency,
    locked,
    lockSystem,
    unlockSystem,
    user,
    setUser,
    setTheme,
    setAccentColor,
    setUiStyle,
    triggerDynamicIsland,
    showWelcome,
    setWelcome,
    shellMode,
    setShellMode,
    designEngine,
    setDesignEngine,
    setSetupWizardActive,
    nebulaPreset,
    openApp,
    focusWindow,
    restoreWindow,
    installedApps,
    launchInstalledApp,
    calendarTasks,
    dynamicIslandEvent,
    androidQuickSettings,
    toggleAndroidQuick,
    closeWindow,
    desktops,
    activeDesktopId,
    taskViewOpen,
    setTaskViewOpen,
    toggleTaskView,
    switchDesktop,
    createDesktop,
    removeDesktop,
    moveWindowToDesktop,
    desktopIconPositions,
    updateDesktopIconPosition,
    resetDesktopIconPositions,
    desktopIconSize,
    setDesktopIconSize,
    gridSnapEnabled,
    setGridSnapEnabled,
    isWallpaperBright,
    resolvedAccentHex,
    resolvedAccentRgb,
    shellLayout,
    setShellBarHidden,
    setTopSystemBarHidden,
    startOpen,
    setStartOpen,
    startMenuAnchor,
    deskNotes,
    addDeskNote,
    updateDeskNote,
    deleteDeskNote,
    snapAllWindows5050,
    language,
    addNotification,
    isMobileUI,
    isRealMobileDevice,
  } = useOS();

  const isJa = language === 'ja';
  const [time, setTime] = useState(new Date());
  const [notifCenterOpen, setNotifCenterOpen] = useState(false);
  const [setupWizardOpen, setSetupWizardOpen] = useState<boolean>(() => {
    if (isRealMobileDevice) return false;
    const done = localStorage.getItem('glassium_setup_completed');
    return !done || !user;
  });

  // Step 11-2 & 11-3: Auto-hide & 4-edge layout for macOS & Ubuntu top system bars and docks
  const isMacOrUbuntu = (shellMode === 'mac' || shellMode === 'ubuntu') && !setupWizardOpen;
  const macUbuntuDockEdge = shellLayout.dockEdge;
  const macUbuntuHasDockOverlap =
    isMacOrUbuntu &&
    shellLayout.hideMode === 'smart-hide' &&
    windows.some(
      (w) =>
        (!w.desktopId || w.desktopId === activeDesktopId) &&
        doesWindowOverlapShellEdge(
          w,
          macUbuntuDockEdge,
          shellLayout.barThickness + (shellLayout.floating ? shellLayout.floatingGap * 2 : 0),
          shellLayout.viewportWidth,
          shellLayout.viewportHeight
        )
    );
  const topBarShouldAutoHide = isMacOrUbuntu && shellLayout.hasMaximizedWindow;
  const macUbuntuDockShouldHide =
    isMacOrUbuntu &&
    (shellLayout.hasMaximizedWindow ||
      shellLayout.hideMode === 'auto-hide' ||
      (shellLayout.hideMode === 'smart-hide' && macUbuntuHasDockOverlap));

  const topBarEdgeReveal = useShellEdgeReveal({
    edge: 'top',
    shouldAutoHide: topBarShouldAutoHide,
    lockVisible: notifCenterOpen || taskViewOpen || startOpen,
    barThickness: shellLayout.topSystemBarHeight || 28,
    enabled: isMacOrUbuntu,
  });
  const macUbuntuDockEdgeReveal = useShellEdgeReveal({
    edge: macUbuntuDockEdge,
    shouldAutoHide: macUbuntuDockShouldHide,
    lockVisible: notifCenterOpen || taskViewOpen || startOpen,
    barThickness: shellLayout.barThickness,
    enabled: isMacOrUbuntu,
  });

  const topBarVisible = topBarEdgeReveal.isVisible;
  const macUbuntuDockVisible = macUbuntuDockEdgeReveal.isVisible;

  useEffect(() => {
    if (!isMacOrUbuntu) {
      setTopSystemBarHidden(false);
      return;
    }
    setTopSystemBarHidden(!topBarVisible);
    return () => setTopSystemBarHidden(false);
  }, [isMacOrUbuntu, topBarVisible, setTopSystemBarHidden]);

  useEffect(() => {
    if (!isMacOrUbuntu) return;
    setShellBarHidden(!macUbuntuDockVisible);
    return () => setShellBarHidden(false);
  }, [isMacOrUbuntu, macUbuntuDockVisible, setShellBarHidden]);

  // Switch 2-style Staged Startup Choreography:
  // 'wallpaper' (0.0s) -> 'dock' (0.5s) -> 'icons' (0.7s staggered 55ms) -> 'ready' (1.3s + device detection)
  const [startupStage, setStartupStage] = useState<'ready' | 'black' | 'wallpaper' | 'dock' | 'icons'>('ready');
  const [startupSequenceId, setStartupSequenceId] = useState(0);
  const startupTimersRef = useRef<number[]>([]);

  const runDeviceDetectionNotification = () => {
    try {
      const ua = navigator.userAgent || '';
      const isTouch =
        (typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches) ||
        (navigator.maxTouchPoints || 0) > 1;

      let deviceLabel = '';
      let actionLabelJa = '';
      let actionLabelEn = '';
      let actionPayload: { type: 'set-shell-mode' | 'set-touch-mode'; value: string } | null = null;

      if (isTouch) {
        deviceLabel = isJa ? 'タッチパネル / タブレット端末' : 'Touchscreen / Tablet Device';
        actionLabelJa = 'タブレットモードに切替';
        actionLabelEn = 'Enable Tablet Mode';
        actionPayload = { type: 'set-touch-mode', value: 'true' };
      } else if (/CrOS/i.test(ua)) {
        deviceLabel = 'ChromeOS';
        actionLabelJa = 'ChromeOSモードに切替';
        actionLabelEn = 'Switch to ChromeOS Mode';
        actionPayload = { type: 'set-shell-mode', value: 'chromeos' };
      } else if (/Macintosh|Mac OS X/i.test(ua)) {
        deviceLabel = 'macOS';
        actionLabelJa = 'macOSモードに切替';
        actionLabelEn = 'Switch to macOS Mode';
        actionPayload = { type: 'set-shell-mode', value: 'mac' };
      } else if (/Windows/i.test(ua)) {
        deviceLabel = 'Windows';
        actionLabelJa = 'Windows 11モードに切替';
        actionLabelEn = 'Switch to Windows 11 Mode';
        actionPayload = { type: 'set-shell-mode', value: 'windows11' };
      } else if (/Linux/i.test(ua)) {
        deviceLabel = 'Linux';
        actionLabelJa = 'Ubuntuモードに切替';
        actionLabelEn = 'Switch to Ubuntu Mode';
        actionPayload = { type: 'set-shell-mode', value: 'ubuntu' };
      }

      if (actionPayload) {
        addNotification({
          title: isJa ? `${deviceLabel} を検出しました` : `${deviceLabel} Detected`,
          message: isJa
            ? `お使いの環境（${deviceLabel}）に合わせてワンクリックで操作モードを最適化できます。`
            : `We detected ${deviceLabel}. Switch to the matching interface mode with one click.`,
          icon: isTouch ? 'Smartphone' : 'Monitor',
          app: isJa ? 'デバイス最適化' : 'Device Optimizer',
          actionLabel: isJa ? actionLabelJa : actionLabelEn,
          actionPayload,
        });
        triggerDynamicIsland(
          isJa ? `${deviceLabel} を検出` : `${deviceLabel} Detected`,
          isJa ? '通知センターから対応モードへ切替可能' : 'Open Notification Center to switch mode',
          isTouch ? 'Smartphone' : 'Monitor',
          5200
        );
      }
    } catch {
      // Ignore userAgent/matchMedia inspection failures
    }
  };

  const triggerStagedDesktopStartup = () => {
    startupTimersRef.current.forEach((id) => window.clearTimeout(id));
    startupTimersRef.current = [];
    setStartupSequenceId((n) => n + 1);
    setStartupStage('icons');

    const t1 = window.setTimeout(() => {
      setStartupStage('ready');
      runDeviceDetectionNotification();
    }, 260);

    startupTimersRef.current = [t1];
  };

  useEffect(() => {
    return () => {
      startupTimersRef.current.forEach((id) => window.clearTimeout(id));
    };
  }, []);

  const [litePromptDismissed, setLitePromptDismissed] = useState<boolean>(
    () => getSavedLiteModeDecision() !== null
  );

  const handleOobeComplete = (result: InitialSetupResult) => {
    setUser(result.user);
    setUiStyle(result.uiStyle);
    setDesignEngine(result.designEngine);
    if (result.shellMode) {
      setShellMode(result.shellMode);
    }
    setTheme(result.theme);
    setAccentColor(result.accentColor);
    setLiteMode(result.liteMode);
    setLitePromptDismissed(true);
    localStorage.setItem('glassium_setup_completed', 'true');
    setSetupWizardOpen(false);
    unlockSystem();
    triggerStagedDesktopStartup();
  };

  useEffect(() => {
    setSetupWizardActive(setupWizardOpen);
    return () => setSetupWizardActive(false);
  }, [setupWizardOpen, setSetupWizardActive]);

  useEffect(() => {
    const handleReopenSetup = () => setSetupWizardOpen(true);
    window.addEventListener('open-glassium-setup', handleReopenSetup);
    return () => window.removeEventListener('open-glassium-setup', handleReopenSetup);
  }, []);

  // Restore saved Firebase account settings (and provision users/{uid} for new accounts) when signed in
  useEffect(() => {
    void consumeRedirectSignInResult();
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) return;
      try {
        const ensured = await ensureUserDocument(fbUser);
        const data = ensured.data as {
          profile?: UserProfile;
          settings?: { uiStyle?: UIStyle; theme?: Theme; accentColor?: string };
        };
        if (data.profile) setUser(data.profile);
        if (data.settings) {
          if (data.settings.uiStyle) setUiStyle(data.settings.uiStyle);
          if (data.settings.theme) setTheme(data.settings.theme);
          if (data.settings.accentColor) setAccentColor(data.settings.accentColor as string);
        }
        localStorage.setItem('glassium_setup_completed', 'true');
        setSetupWizardOpen(false);
      } catch {
        // Fallback to wizard or cached user
      }
    });
    return () => unsub();
  }, [setAccentColor, setTheme, setUiStyle, setUser]);
  const [draggingIcon, setDraggingIcon] = useState<{ id: string; x: number; y: number } | null>(null);
  const [selectedIconId, setSelectedIconId] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number } | null>(null);
  const [draggingNote, setDraggingNote] = useState<{ id: string; x: number; y: number } | null>(null);
  const [sharedStickies, setSharedStickies] = useState<SharedStickyNote[]>([]);
  const [draggingSharedSticky, setDraggingSharedSticky] = useState<{ id: string; x: number; y: number } | null>(null);
  const [showGlasiusWidget, setShowGlasiusWidget] = useState<boolean>(() => {
    return localStorage.getItem('glassium_show_desktop_widget') === 'true';
  });
  const [showWhatsNewModal, setShowWhatsNewModal] = useState<boolean>(() => {
    return localStorage.getItem('glassium_v6.1_u1_fix1_whats_new_dismissed') !== 'true';
  });

  useEffect(() => subscribeSharedStickyNotes(setSharedStickies), []);

  useEffect(() => {
    const handleOpenReleaseNotes = () => setShowWhatsNewModal(true);
    window.addEventListener('open-glassium-u3-notes', handleOpenReleaseNotes);
    window.addEventListener('open-glassium-u4-notes', handleOpenReleaseNotes);
    window.addEventListener('open-glassium-u5-notes', handleOpenReleaseNotes);
    window.addEventListener('open-glassium-v6-notes', handleOpenReleaseNotes);
    return () => {
      window.removeEventListener('open-glassium-u3-notes', handleOpenReleaseNotes);
      window.removeEventListener('open-glassium-u4-notes', handleOpenReleaseNotes);
      window.removeEventListener('open-glassium-u5-notes', handleOpenReleaseNotes);
      window.removeEventListener('open-glassium-v6-notes', handleOpenReleaseNotes);
    };
  }, []);

  // Global OS Music State & Floating Bottom Liquid Glass Dock State
  const [musicState, setMusicState] = useState<{
    trackId?: string;
    isPlaying: boolean;
    title?: string;
    artist?: string;
    album?: string;
    artworkUrl?: string;
    coverGradient?: string;
    currentTime?: number;
    duration?: number;
    volume?: number;
    lyricLine?: string;
    nextLyricLine?: string;
    palette?: { c1: string; c2: string; c3: string; c4: string };
  } | null>(null);
  const [pillDismissed, setPillDismissed] = useState(false);
  const [topMusicPillDismissed, setTopMusicPillDismissed] = useState(false);
  const [musicPillExpanded, setMusicPillExpanded] = useState(false);
  const [islandEventExpanded, setIslandEventExpanded] = useState(false);
  const [desktopPillMinimized, setDesktopPillMinimized] = useState(false);
  const [desktopPillOffset, setDesktopPillOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDraggingDesktopPill, setIsDraggingDesktopPill] = useState(false);
  const [isMouseNearTop, setIsMouseNearTop] = useState(false);
  const [isHoveringTopBar, setIsHoveringTopBar] = useState(false);
  const topBarHideTimerRef = useRef<number | null>(null);
  const lastMusicTrackKeyRef = useRef<string>('');
  const wasMusicPlayingRef = useRef<boolean>(false);
  const wasTimerRunningRef = useRef<boolean>(false);
  const desktopPillDragRef = useRef<{
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);

  const handleDesktopPillPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (target.closest('button, [data-no-dock-drag="true"]')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDraggingDesktopPill(true);
    desktopPillDragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: desktopPillOffset.x,
      origY: desktopPillOffset.y,
    };
  };

  const handleDesktopPillPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!desktopPillDragRef.current) return;
    const dx = e.clientX - desktopPillDragRef.current.startX;
    const dy = e.clientY - desktopPillDragRef.current.startY;
    setDesktopPillOffset({
      x: Math.max(-520, Math.min(520, desktopPillDragRef.current.origX + dx)),
      y: Math.max(-680, Math.min(40, desktopPillDragRef.current.origY + dy)),
    });
  };

  const handleDesktopPillPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!desktopPillDragRef.current) return;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    desktopPillDragRef.current = null;
    setIsDraggingDesktopPill(false);
  };

  // OS-Level Top Timer Pill / Dock State
  const [timerPillState, setTimerPillState] = useState<{
    running: boolean;
    remaining: number;
    duration: number;
    formatted: string;
    remainingPercent: number;
    progressPercent: number;
    isLowTime: boolean;
  } | null>(null);
  const [timerPillDismissed, setTimerPillDismissed] = useState(false);
  const [timerPillExpanded, setTimerPillExpanded] = useState(false);

  // OS-Level Top Weather Alert Pill & GarageBand Recording Pill State (#2)
  const [weatherPillState, setWeatherPillState] = useState<{
    active: boolean;
    locationLabel: string;
    weatherLabel: string;
    condition: string;
    temperatureC: number;
    snowAccumulation: number;
    alertMessage: string;
  } | null>(null);
  const [weatherPillDismissed, setWeatherPillDismissed] = useState(false);

  const [garageBandPillState, setGarageBandPillState] = useState<{
    isPlaying: boolean;
    isRecording: boolean;
    bpm: number;
    currentBar: number;
    instrumentName: string;
    trackCount: number;
  } | null>(null);
  const [garageBandPillDismissed, setGarageBandPillDismissed] = useState(false);

  // Auto-show Top Pill Bar when user moves mouse cursor near the top of the screen
  useEffect(() => {
    const handleTopMouseMove = (e: MouseEvent) => {
      if (e.clientY <= 52) {
        if (topBarHideTimerRef.current) {
          window.clearTimeout(topBarHideTimerRef.current);
          topBarHideTimerRef.current = null;
        }
        setIsMouseNearTop(true);
      } else if (e.clientY > 145) {
        if (!topBarHideTimerRef.current) {
          topBarHideTimerRef.current = window.setTimeout(() => {
            setIsMouseNearTop(false);
            topBarHideTimerRef.current = null;
          }, 320);
        }
      }
    };
    window.addEventListener('mousemove', handleTopMouseMove, { passive: true });
    return () => {
      window.removeEventListener('mousemove', handleTopMouseMove);
      if (topBarHideTimerRef.current) {
        window.clearTimeout(topBarHideTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!dynamicIslandEvent) {
      setIslandEventExpanded(false);
    }
  }, [dynamicIslandEvent]);

  const isSuperIslandExpanded = musicPillExpanded || timerPillExpanded || islandEventExpanded;

  useEffect(() => {
    const onTimerState = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (detail) {
        setTimerPillState(detail);
        if (detail.running && !wasTimerRunningRef.current) {
          setTimerPillDismissed(false);
        }
        wasTimerRunningRef.current = Boolean(detail.running);
      }
    };
    window.addEventListener('glassium-timer-state', onTimerState);
    return () => window.removeEventListener('glassium-timer-state', onTimerState);
  }, []);

  useEffect(() => {
    const onMusicState = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (detail) {
        setMusicState(detail);
        const trackKey = `${detail.trackId || ''}::${detail.title || ''}::${detail.artist || ''}`;
        const isNewTrack = trackKey !== lastMusicTrackKeyRef.current;
        const justStartedPlaying = Boolean(detail.isPlaying) && !wasMusicPlayingRef.current;
        if (detail.isPlaying && (isNewTrack || justStartedPlaying)) {
          setPillDismissed(false);
          setTopMusicPillDismissed(false);
        }
        lastMusicTrackKeyRef.current = trackKey;
        wasMusicPlayingRef.current = Boolean(detail.isPlaying);
      }
    };
    window.addEventListener('glassium-music-state', onMusicState);
    return () => window.removeEventListener('glassium-music-state', onMusicState);
  }, []);

  // OS-level resident Glassium Connect & background music command handler
  // Ensures device stays discoverable, receives Cast transfers even when Music app is closed,
  // and handles Dynamic Island / Taskbar / MediaSession commands when SynthVisualizer is unmounted.
  useEffect(() => {
    glassiumConnect.start();

    let lastBgConnectPub = 0;
    const unsubAudio = globalAudio.subscribe((st) => {
      if (isMusicAppMounted()) return;
      const now = Date.now();
      if (!st.isPlaying || now - lastBgConnectPub >= 800) {
        lastBgConnectPub = now;
        glassiumConnect.publishPlaybackState({
          isPlaying: st.isPlaying,
          track: st.track,
          currentTime: st.currentTime,
          duration: st.duration,
          volume: st.volume,
        });
      }
      window.dispatchEvent(
        new CustomEvent('glassium-music-state', {
          detail: st.track
            ? {
                isPlaying: st.isPlaying,
                title: st.track.title,
                artist: st.track.artist,
                album: st.track.album,
                artworkUrl: st.track.artworkUrl,
                coverGradient: st.track.coverGradient,
                currentTime: st.currentTime,
                duration: st.duration || st.track.duration || 0,
                volume: st.volume,
                lyricLine: '',
              }
            : {
                isPlaying: false,
                title: '',
                artist: '',
                currentTime: 0,
                duration: 0,
                volume: st.volume,
                lyricLine: '',
              },
        })
      );
    });

    const unsubTransfer = glassiumConnect.onTransferReceived((payload) => {
      if (isMusicAppMounted()) return;
      glassiumConnect.setPendingTransfer(payload);
      if (typeof payload.volume === 'number') {
        globalAudio.setVolume(payload.volume);
      }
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
              glassiumConnect.setPendingTransfer(null);
              glassiumConnect.sendTransferAck(
                payload.fromDeviceId,
                payload.msgId,
                false,
                st.playbackFailure?.messageJa || st.error || 'playback_failed'
              );
              return;
            }
            if (!payload.isPlaying) {
              globalAudio.pause();
            }
            glassiumConnect.sendTransferAck(payload.fromDeviceId, payload.msgId, true);
            openApp('synth');
          } catch (err) {
            glassiumConnect.setPendingTransfer(null);
            glassiumConnect.sendTransferAck(
              payload.fromDeviceId,
              payload.msgId,
              false,
              err instanceof Error ? err.message : 'playback_failed'
            );
          }
        })();
      } else {
        glassiumConnect.sendTransferAck(payload.fromDeviceId, payload.msgId, true);
        openApp('synth');
      }
    });

    const unsubRemote = glassiumConnect.onRemoteCommandReceived((cmd) => {
      if (isMusicAppMounted()) return;
      if (cmd.action === 'play') void globalAudio.resume();
      else if (cmd.action === 'pause') globalAudio.pause();
      else if (cmd.action === 'toggle-play') void globalAudio.togglePlay();
      else if (cmd.action === 'seek' && typeof cmd.value === 'number') globalAudio.seek(cmd.value);
      else if (cmd.action === 'set-volume' && typeof cmd.value === 'number') globalAudio.setVolume(cmd.value);
      else if (cmd.action === 'load-track' && cmd.track) {
        void globalAudio.playTrack(cmd.track, cmd.value || 0);
        openApp('synth');
      }
    });

    const onFallbackMusicCmd = (e: Event) => {
      if (isMusicAppMounted()) return;
      const detail = (e as CustomEvent<{ action?: string; time?: number; volume?: number }>).detail;
      if (!detail?.action) return;
      const st = globalAudio.getState();
      if (detail.action === 'toggle-play') {
        if (st.track) void globalAudio.togglePlay();
        else openApp('synth');
      } else if (detail.action === 'seek' && typeof detail.time === 'number') {
        globalAudio.seek(detail.time);
      } else if (detail.action === 'set-volume' && typeof detail.volume === 'number') {
        globalAudio.setVolume(detail.volume);
      } else if (detail.action === 'next' || detail.action === 'prev') {
        openApp('synth');
      }
    };
    window.addEventListener('glassium-music-command', onFallbackMusicCmd);

    return () => {
      unsubAudio();
      unsubTransfer();
      unsubRemote();
      window.removeEventListener('glassium-music-command', onFallbackMusicCmd);
    };
  }, [openApp]);

  useEffect(() => {
    const onWeatherPill = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (detail) {
        setWeatherPillState({
          active: Boolean(detail.active),
          locationLabel: String(detail.locationLabel ?? detail.location ?? ''),
          weatherLabel: String(detail.weatherLabel ?? detail.weather ?? ''),
          condition: String(detail.condition ?? detail.weather ?? ''),
          temperatureC: Number(detail.temperatureC ?? detail.tempC ?? 0),
          snowAccumulation: Number(detail.snowAccumulation ?? 0),
          alertMessage: String(detail.alertMessage ?? detail.alertText ?? detail.weatherLabel ?? ''),
        });
      }
    };
    const onGarageBandPill = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (detail) {
        setGarageBandPillState(detail);
        if (detail.isPlaying || detail.isRecording) {
          setGarageBandPillDismissed(false);
        }
      }
    };
    window.addEventListener('glassium-weather-pill-state', onWeatherPill);
    window.addEventListener('glassium-garageband-pill-state', onGarageBandPill);
    return () => {
      window.removeEventListener('glassium-weather-pill-state', onWeatherPill);
      window.removeEventListener('glassium-garageband-pill-state', onGarageBandPill);
    };
  }, []);

  useEffect(() => {
    const timer = setInterval(() => setTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const timeStr = time.toLocaleTimeString(isJa ? 'ja-JP' : 'en-US', { hour: '2-digit', minute: '2-digit' });
  const dateStr = time.toLocaleDateString(isJa ? 'ja-JP' : 'en-US', { weekday: 'short', month: 'short', day: 'numeric' });

  const customWallpaper = customWallpapers.find((c) => c.id === selectedCustomId);
  const useBingDesktop = wallpaper === 'bing' && !customWallpaper;
  const useDynamicWorld = wallpaper === 'dynamic-world' && !liteMode;
  const useLive2D = (wallpaper === 'live2d' || wallpaper === 'golden-sparkle') && !liteMode;
  const useShader = wallpaper === 'shader' && !liteMode;
  const useSpace = wallpaper === 'space' && !liteMode;
  const shaderOpacity = transparency / 100;

  const [desktopBingImages, setDesktopBingImages] = useState<BingWallpaperItem[]>(
    DEFAULT_BING_WALLPAPERS
  );
  const [desktopBingIdx, setDesktopBingIdx] = useState<number>(() => getDesktopBingIndex());
  const [desktopBingFallbackTier, setDesktopBingFallbackTier] = useState<number>(0);

  useEffect(() => {
    if (!useBingDesktop) return;
    let cancelled = false;
    fetchBingWallpapers()
      .then((items) => {
        if (!cancelled && Array.isArray(items) && items.length > 0) {
          setDesktopBingImages(items);
          setDesktopBingFallbackTier(0);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [useBingDesktop]);

  useEffect(() => {
    const onDesktopBingChanged = (e: Event) => {
      const idx = (e as CustomEvent<{ index?: number }>).detail?.index;
      setDesktopBingIdx(typeof idx === 'number' ? idx : getDesktopBingIndex());
      setDesktopBingFallbackTier(0);
    };
    window.addEventListener('glassium-desktop-bing-changed', onDesktopBingChanged);
    return () => window.removeEventListener('glassium-desktop-bing-changed', onDesktopBingChanged);
  }, []);

  const activeDesktopBing =
    desktopBingImages[Math.abs(desktopBingIdx) % Math.max(1, desktopBingImages.length)] ||
    desktopBingImages[0] ||
    DEFAULT_BING_WALLPAPERS[0];

  const resolvedDesktopBingSrc = (() => {
    if (!activeDesktopBing) return makeFallbackNatureSvgDataUri(desktopBingIdx);
    const primary = activeDesktopBing.rawUrl || activeDesktopBing.url;
    const backup =
      activeDesktopBing.backupUrl ||
      `https://wsrv.nl/?url=${encodeURIComponent(primary)}&w=1920&output=jpg`;
    const proxy =
      activeDesktopBing.proxyUrl ||
      `https://wsrv.nl/?url=${encodeURIComponent(primary)}&w=1920&output=jpg`;
    if (desktopBingFallbackTier === 0) return primary;
    if (desktopBingFallbackTier === 1) return backup;
    if (desktopBingFallbackTier === 2) return proxy;
    return makeFallbackNatureSvgDataUri(desktopBingIdx);
  })();

  const activeDesktopWindows = windows.filter(
    (w) => !w.desktopId || w.desktopId === activeDesktopId
  );

  const handleAppClick = (rawAppId: string) => {
    const appId = rawAppId === 'sysmon' ? 'taskmanager' : rawAppId;
    if (appId === 'recycle') {
      openApp('explorer', { payload: { folderPath: ['Recycle Bin'] } });
      return;
    }
    const installedMatch = installedApps.find((a) => a.id === appId || a.appId === appId);
    if (installedMatch && (installedMatch.isCustom || installedMatch.tsxSource || installedMatch.url || installedMatch.builtInAppId)) {
      launchInstalledApp(installedMatch.id);
      return;
    }
    const wins = windows.filter((w) => w.appId === appId);
    if (wins.length === 0) {
      openApp(appId as AppId);
    } else {
      const top = wins.reduce((a, b) => (a.zIndex > b.zIndex ? a : b));
      if (top.desktopId && top.desktopId !== activeDesktopId) {
        moveWindowToDesktop(top.id, activeDesktopId);
      }
      restoreWindow(top.id);
      focusWindow(top.id);
    }
  };

  const iconPreset = DESKTOP_ICON_SIZE_PRESETS[desktopIconSize] ?? DESKTOP_ICON_SIZE_PRESETS.medium;
  const useDarkDesktopText = isWallpaperBright;

  const desktopIconDraggedRef = useRef(false);
  const androidSwipeStartYRef = useRef<number | null>(null);

  const handleIconPointerDown = (
    e: React.PointerEvent<HTMLButtonElement>,
    appId: string,
    initialX: number,
    initialY: number
  ) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.stopPropagation();
    setSelectedIconId(appId);
    setContextMenu(null);
    desktopIconDraggedRef.current = false;

    const activePointerId = e.pointerId;
    const dragThreshold = e.pointerType === 'touch' ? 18 : 14;
    const startClientX = e.clientX;
    const startClientY = e.clientY;
    let moved = false;
    let latestX = initialX;
    let latestY = initialY;

    const cleanup = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
    };

    const onMove = (ev: PointerEvent) => {
      if (ev.pointerId !== activePointerId) return;
      const dx = ev.clientX - startClientX;
      const dy = ev.clientY - startClientY;
      if (!moved && Math.hypot(dx, dy) > dragThreshold) {
        moved = true;
        desktopIconDraggedRef.current = true;
      }
      if (moved) {
        const wa = shellLayout.snapWorkArea;
        const minX = wa.x + 8;
        const maxX = Math.max(minX, wa.x + wa.width - iconPreset.boxW - 8);
        const minY = wa.y + 8;
        const maxY = Math.max(minY, wa.y + wa.height - iconPreset.boxH - 8);
        latestX = Math.max(minX, Math.min(maxX, initialX + dx));
        latestY = Math.max(minY, Math.min(maxY, initialY + dy));
        setDraggingIcon({ id: appId, x: latestX, y: latestY });
      }
    };

    const onUp = (ev: PointerEvent) => {
      if (ev.pointerId !== activePointerId) return;
      cleanup();
      setDraggingIcon(null);
      if (moved) {
        updateDesktopIconPosition(appId, latestX, latestY);
        window.setTimeout(() => {
          desktopIconDraggedRef.current = false;
        }, 140);
      }
    };

    const onCancel = (ev: PointerEvent) => {
      if (ev.pointerId !== activePointerId) return;
      cleanup();
      setDraggingIcon(null);
      if (moved) {
        window.setTimeout(() => {
          desktopIconDraggedRef.current = false;
        }, 140);
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
  };

  const handleNotePointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    noteId: string,
    initialX: number,
    initialY: number
  ) => {
    if ((e.target as HTMLElement).closest('button, textarea')) return;
    e.stopPropagation();
    const startX = e.clientX;
    const startY = e.clientY;
    let curX = initialX;
    let curY = initialY;

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      const wa = shellLayout.snapWorkArea;
      const minX = wa.x + 12;
      const maxX = Math.max(minX, wa.x + wa.width - 220);
      const minY = wa.y + 12;
      const maxY = Math.max(minY, wa.y + wa.height - 180);
      curX = Math.max(minX, Math.min(maxX, initialX + dx));
      curY = Math.max(minY, Math.min(maxY, initialY + dy));
      setDraggingNote({ id: noteId, x: curX, y: curY });
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      setDraggingNote(null);
      updateDeskNote(noteId, { x: curX, y: curY });
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const CORE_DESKTOP_APPS = [
    { id: 'browser', label: getLocalizedAppTitle('browser', language, 'Browser'), icon: 'browser' },
    { id: 'notepad', label: getLocalizedAppTitle('notepad', language, 'Editor'), icon: 'notepad' },
    { id: 'terminal', label: getLocalizedAppTitle('terminal', language, 'Terminal'), icon: 'terminal' },
    { id: 'calculator', label: getLocalizedAppTitle('calculator', language, 'Calculator'), icon: 'calculator' },
    { id: 'explorer', label: getLocalizedAppTitle('explorer', language, 'Files'), icon: 'explorer' },
    { id: 'settings', label: getLocalizedAppTitle('settings', language, 'Settings'), icon: 'settings' },
    { id: 'game', label: getLocalizedAppTitle('game', language, 'Games'), icon: 'game' },
    { id: 'synth', label: getLocalizedAppTitle('synth', language, 'Music'), icon: 'synth' },
    { id: 'entertainment', label: getLocalizedAppTitle('entertainment', language, 'Entertainment'), icon: 'entertainment' },
    { id: 'chat', label: getLocalizedAppTitle('chat', language, 'Glassium Chat'), icon: 'chat' },
    { id: 'glassblox', label: getLocalizedAppTitle('glassblox', language, 'Glassblox'), icon: 'glassblox' },
    { id: 'calendar', label: getLocalizedAppTitle('calendar', language, 'Calendar'), icon: 'calendar' },
    { id: 'weather', label: getLocalizedAppTitle('weather', language, 'Weather'), icon: 'weather' },
    { id: 'clock', label: getLocalizedAppTitle('clock', language, 'Clock'), icon: 'clock' },
    { id: 'ai', label: getLocalizedAppTitle('ai', language, 'AI Assistant'), icon: 'ai' },
    { id: 'studio', label: getLocalizedAppTitle('studio', language, 'Glassium Studio'), icon: 'studio' },
    { id: 'paint', label: getLocalizedAppTitle('paint', language, 'Spect Studio'), icon: 'paint' },
    { id: 'taskmanager', label: getLocalizedAppTitle('taskmanager', language, 'Task Manager'), icon: 'taskmanager' },
    { id: 'appstore', label: getLocalizedAppTitle('appstore', language, 'App Store'), icon: 'appstore' },
  ];

  const coreIds = new Set(CORE_DESKTOP_APPS.map((a) => a.id));
  const downloadedDesktopApps = (installedApps || [])
    .filter((a) => a && a.id !== 'glassword' && a.appId !== 'glassword' && !coreIds.has(a.id) && !coreIds.has(a.appId))
    .map((a) => {
      const resolvedId = a.builtInAppId || a.id;
      return {
        id: resolvedId,
        label: getLocalizedAppTitle(resolvedId as AppId, language, a.name.replace(/\s*\(.*?\)\s*/g, '')),
        icon: a.builtInAppId || a.icon || a.id,
      };
    });

  const DESKTOP_APPS_LIST = [
    ...CORE_DESKTOP_APPS,
    ...downloadedDesktopApps,
    { id: 'recycle', label: isJa ? 'ゴミ箱' : 'Trash', icon: 'recycle' },
  ];

  if (isMobileUI) {
    return (
      <Suspense fallback={<div className="fixed inset-0 bg-slate-950" />}>
        <MobileShell renderApp={renderApp} musicState={musicState} />
      </Suspense>
    );
  }

  if (locked) {
    return (
      <div
        data-theme={theme}
        data-accent={accentColor}
        data-ui-style={uiStyle}
        data-design-engine={designEngine}
        style={
          {
            '--os-accent': resolvedAccentHex,
            '--os-accent-rgb': resolvedAccentRgb,
          } as React.CSSProperties
        }
        className={`relative h-full w-full overflow-hidden select-none engine-${designEngine}`}
      >
        <LockScreen
          locked={locked}
          onUnlock={unlockSystem}
          expectedPassword={user?.password}
          expectedPin={user?.pin}
          onMigratePinHash={(hashedPin) => {
            if (user) setUser({ ...user, pin: hashedPin });
          }}
          onMigratePasswordHash={(hashedPassword) => {
            if (user) setUser({ ...user, password: hashedPassword });
          }}
          userName={user?.name}
          userEmail={user?.email}
          userAvatar={user?.avatar}
        />
        <AnimatePresence>
          {setupWizardOpen && (
            <InitialSetupWizard
              initialUser={user}
              initialUiStyle={uiStyle}
              initialDesignEngine={designEngine}
              initialTheme={theme}
              initialAccent={accentColor}
              onComplete={handleOobeComplete}
              onCancel={
                localStorage.getItem('glassium_setup_completed') === 'true'
                  ? () => setSetupWizardOpen(false)
                  : undefined
              }
            />
          )}
        </AnimatePresence>
      </div>
    );
  }

  return (
    <div
      data-theme={theme}
      data-accent={accentColor}
      data-ui-style={uiStyle}
      data-design-engine={designEngine}
      style={
        {
          '--os-accent': resolvedAccentHex,
          '--os-accent-rgb': resolvedAccentRgb,
        } as React.CSSProperties
      }
      className={`relative h-full w-full overflow-hidden select-none engine-${designEngine} ${liteMode ? 'lite-mode' : ''}`}
      onPointerDown={() => {
        setSelectedIconId(null);
        setContextMenu(null);
      }}
      onContextMenu={(e) => {
        if ((e.target as HTMLElement).closest('.liquid-glass-window')) return;
        e.preventDefault();
        const x = Math.max(8, Math.min(e.clientX, window.innerWidth - 252));
        const y = Math.max(8, Math.min(e.clientY, window.innerHeight - 360));
        setContextMenu({ x, y });
      }}
    >
      {/* Base wallpaper gradient with Switch 2-style 0.0s zoom-in reveal */}
      <motion.div
        key={`wallpaper-stage-${startupSequenceId}`}
        initial={startupStage === 'black' ? { opacity: 0, scale: 1.09 } : false}
        animate={{
          opacity: startupStage === 'black' ? 0 : 1,
          scale: startupStage === 'black' ? 1.09 : 1,
        }}
        transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
        className="absolute inset-0 animated-gradient bg-black"
        style={{ background: (WALLPAPERS[wallpaper] ?? WALLPAPERS.live2d).style }}
      />

      {/* Custom wallpaper image overlay */}
      {customWallpaper && (
        <div
          className="absolute inset-0 z-0"
          style={{ backgroundImage: `url(${customWallpaper.dataUrl})`, backgroundSize: 'cover', backgroundPosition: 'center' }}
        />
      )}

      {/* Bing Daily Nature Wallpaper overlay */}
      {useBingDesktop && activeDesktopBing && (
        <div className="absolute inset-0 z-0 overflow-hidden pointer-events-none">
          <img
            key={`${activeDesktopBing.url}-${desktopBingFallbackTier}`}
            src={resolvedDesktopBingSrc}
            alt={activeDesktopBing.title}
            referrerPolicy="no-referrer"
            onError={() => {
              setDesktopBingFallbackTier((prev) => (prev < 3 ? prev + 1 : prev));
            }}
            className="w-full h-full object-cover object-center transition-opacity duration-700"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/35 via-transparent to-black/15" />
          <div
            style={{
              bottom: Math.max(16, shellLayout.snapWorkArea.insets.bottom + 12),
              right: Math.max(16, shellLayout.snapWorkArea.insets.right + 16),
            }}
            className="pointer-events-auto fixed z-10 flex items-center gap-2 px-3 py-1 rounded-full bg-slate-950/75 backdrop-blur-xl border border-white/25 text-[10.5px] font-medium text-white shadow-lg transition-[bottom,right] duration-200"
          >
            <Icon name="Globe" size={11} className="text-cyan-300 shrink-0" />
            <span className="truncate max-w-[200px] sm:max-w-[280px] [text-shadow:0_1px_2px_rgba(0,0,0,0.8)]" title={activeDesktopBing.copyright}>
              Bing: {activeDesktopBing.title}
            </span>
            {desktopBingImages.length > 1 && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  const next = (desktopBingIdx + 1) % desktopBingImages.length;
                  setDesktopBingIndex(next);
                }}
                className="px-1.5 py-0.5 rounded bg-white/15 hover:bg-white/25 text-cyan-200 font-bold cursor-pointer"
                title={isJa ? '次のBing日替わり壁紙に切替' : 'Switch to next Bing daily wallpaper'}
              >
                {isJa ? '切替' : 'Next'}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Dynamic World Live Wallpaper (Location, Terrain, Weather, Snow Accumulation, Time, Wind, Season, Events) */}
      {useDynamicWorld && !customWallpaper && <DynamicWorldWallpaper showControllerHud={true} />}

      {/* 2D Interactive Aurora Silk & PS5 Golden Sparkle Live Wallpaper */}
      {useLive2D && !customWallpaper && (
        <Live2DWallpaper
          lite={false}
          auroraColor={wallpaper === 'golden-sparkle' ? 'golden-sparkle' : undefined}
        />
      )}

      {/* 3D Black Hole Raymarching Space live wallpaper */}
      {useSpace && !customWallpaper && <SpaceWallpaper lite={false} preset={nebulaPreset} />}

      {/* WebGL liquid shader overlay */}
      {useShader && !customWallpaper && <LiquidShader lite={false} opacity={shaderOpacity} />}

      {/* Floating orbs */}
      {!liteMode && !useBingDesktop && !useDynamicWorld && !useLive2D && !useShader && !useSpace && !customWallpaper && <WallpaperOrbs />}

      {/* ========================================================
          1. MAC DESKTOP SHELL: Top Menu Bar + Magnified Bottom Dock
         ======================================================== */}
      {shellMode === 'mac' && !setupWizardOpen && (
        <>
          {/* Non-intrusive centered edge sensors when top bar or dock is hidden */}
          {topBarShouldAutoHide && !topBarVisible && (
            <div
              aria-label={isJa ? 'メニューバーを表示' : 'Reveal menu bar'}
              {...topBarEdgeReveal.sensorProps}
              className={getEdgeSensorPositionClass('top')}
            />
          )}
          {macUbuntuDockShouldHide && !macUbuntuDockVisible && (
            <div
              aria-label={isJa ? 'ドックを表示' : 'Reveal dock'}
              {...macUbuntuDockEdgeReveal.sensorProps}
              className={getEdgeSensorPositionClass(macUbuntuDockEdge)}
            />
          )}

          {/* Mac Top Global Bar (Always above windows at z-[600], auto-hides on maximize) */}
          <motion.div
            initial={startupStage !== 'ready' ? { y: -32, opacity: 0 } : false}
            animate={
              startupStage === 'ready' && topBarVisible
                ? { y: 0, opacity: 1 }
                : { y: -34, opacity: 0 }
            }
            transition={{ type: 'spring', stiffness: 340, damping: 30 }}
            {...topBarEdgeReveal.barProps}
            style={{ pointerEvents: startupStage === 'ready' && topBarVisible ? 'auto' : 'none' }}
            className="fixed top-0 inset-x-0 h-7 bg-slate-950/55 backdrop-blur-2xl border-b border-white/10 shadow-[0_4px_20px_rgba(0,0,0,0.35)] z-[600] px-4 flex items-center justify-between text-xs text-white/95 select-none"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <button
                type="button"
                className="cursor-pointer hover:opacity-80 flex items-center shrink-0"
                onClick={() => openApp('settings')}
                title="GlassiumOS 6 U1 FIX 1"
              >
                <AppLogo size={15} />
              </button>
              <span className="font-bold tracking-tight truncate max-w-[140px]">
                {(() => {
                  const topWin = windows
                    .filter((w) => !w.closed && !w.minimized)
                    .sort((a, b) => b.zIndex - a.zIndex)[0];
                  return topWin ? getLocalizedAppTitle(topWin.appId, language, topWin.title) : 'Finder';
                })()}
              </span>
              <span className="text-white/70 hover:text-white cursor-pointer hidden sm:inline" onClick={() => openApp('explorer')}>
                {isJa ? 'ファイル' : 'File'}
              </span>
              <span className="text-white/70 hover:text-white cursor-pointer hidden sm:inline" onClick={() => openApp('notepad')}>
                {isJa ? '編集' : 'Edit'}
              </span>
              <span className="text-white/70 hover:text-white cursor-pointer hidden md:inline" onClick={() => setShellMode('windows')}>
                {isJa ? '表示' : 'View'}
              </span>
              <span className="text-white/70 hover:text-white cursor-pointer hidden md:inline" onClick={() => openApp('settings')}>
                {isJa ? '設定' : 'Settings'}
              </span>
              <span className="text-white/70 hover:text-white cursor-pointer hidden lg:inline" onClick={() => openApp('terminal')}>
                {isJa ? 'ターミナル' : 'Terminal'}
              </span>
            </div>

            <div className="flex items-center gap-2.5 font-medium text-[11px] shrink-0">
              <button
                type="button"
                onClick={() => setStartOpen(!startOpen)}
                className={`p-1 rounded transition cursor-pointer ${
                  startOpen ? 'bg-white/25 text-cyan-200' : 'hover:bg-white/15'
                }`}
                title={isJa ? 'Spotlight / Launchpad' : 'Spotlight / Launchpad'}
              >
                <Icon name="Search" size={12} />
              </button>
              <Icon name="Wifi" size={13} className="opacity-90" />
              <Icon name="Battery" size={13} className="opacity-90" />
              <button
                type="button"
                onClick={() => openApp('settings')}
                className="p-1 rounded hover:bg-white/15 transition"
                title={isJa ? 'コントロールセンター' : 'Control Center'}
              >
                <Icon name="SlidersHorizontal" size={12} />
              </button>
              <button
                type="button"
                onClick={() => setNotifCenterOpen(!notifCenterOpen)}
                className="flex items-center gap-1.5 rounded-md px-1.5 py-0.5 hover:bg-white/15 transition"
              >
                <span className="hidden sm:inline opacity-80">{dateStr}</span>
                <span className="tabular-nums font-mono">{timeStr}</span>
              </button>
            </div>
          </motion.div>

          {/* Mac Magnified 4-Edge Dock (Auto-hides on maximize/overlap; stacks cleanly below top menu bar when on top edge) */}
          {(() => {
            const isMacVertical = macUbuntuDockEdge === 'left' || macUbuntuDockEdge === 'right';
            const topOffset = topBarVisible ? shellLayout.topSystemBarHeight || 28 : 0;
            const dockContainerPos =
              macUbuntuDockEdge === 'left'
                ? 'fixed left-2.5 bottom-0 flex items-center py-2'
                : macUbuntuDockEdge === 'right'
                ? 'fixed right-2.5 bottom-0 flex items-center py-2'
                : macUbuntuDockEdge === 'top'
                ? 'fixed inset-x-0 flex justify-center px-2'
                : 'fixed bottom-2.5 inset-x-0 flex justify-center px-2';
            const dockContainerStyle: React.CSSProperties =
              macUbuntuDockEdge === 'top'
                ? { top: topOffset + 8 }
                : isMacVertical
                ? { top: topOffset }
                : {};
            const dockHiddenCls =
              macUbuntuDockEdge === 'left'
                ? '-translate-x-24 opacity-0'
                : macUbuntuDockEdge === 'right'
                ? 'translate-x-24 opacity-0'
                : macUbuntuDockEdge === 'top'
                ? '-translate-y-24 opacity-0'
                : 'translate-y-24 opacity-0';
            return (
              <div
                style={dockContainerStyle}
                className={`${dockContainerPos} z-[600] pointer-events-none transition-all duration-200 ${
                  macUbuntuDockVisible ? 'translate-x-0 translate-y-0 opacity-100' : dockHiddenCls
                }`}
              >
                <div
                  {...macUbuntuDockEdgeReveal.barProps}
                  className={`liquid-glass-card px-2.5 py-2 rounded-[22px] border border-white/25 bg-slate-950/45 backdrop-blur-2xl flex items-center gap-2 shadow-[0_18px_48px_rgba(0,0,0,0.5)] no-scrollbar ${
                    isMacVertical
                      ? 'flex-col max-h-full overflow-y-auto'
                      : 'flex-row max-w-full overflow-x-auto'
                  } ${macUbuntuDockVisible ? 'pointer-events-auto' : 'pointer-events-none'}`}
                >
                  <button
                    type="button"
                    onClick={() => setStartOpen(!startOpen)}
                    className={`mac-dock-item relative h-11 w-11 rounded-2xl glass-panel flex items-center justify-center text-white shrink-0 cursor-pointer ${
                      startOpen ? 'ring-2 ring-sky-400/75 bg-sky-500/25' : 'hover:border-white/50'
                    }`}
                    title={isJa ? 'Launchpad / すべてのアプリ' : 'Launchpad / All Apps'}
                  >
                    <Icon name="LayoutGrid" size={22} className="text-sky-300" />
                  </button>

                  {TASKBAR_APPS.map((app) => {
                    const wins = windows.filter((w) => !w.closed && w.appId === app.appId);
                    const active = wins.length > 0;
                    return (
                      <button
                        key={app.appId}
                        onClick={() => handleAppClick(app.appId)}
                        className="mac-dock-item relative h-11 w-11 rounded-2xl glass-panel flex items-center justify-center text-white hover:border-white/50 shrink-0"
                        title={getLocalizedAppTitle(app.appId, language, app.label)}
                      >
                        <Icon name={app.appId} size={26} className="text-white" />
                        {active && <span className="app-active-pip" />}
                      </button>
                    );
                  })}

                  {/* Running non-pinned macOS windows */}
                  {windows
                    .filter(
                      (w, idx, arr) =>
                        !w.closed &&
                        !TASKBAR_APPS.some((t) => t.appId === w.appId) &&
                        !['calculator', 'taskmanager'].includes(w.appId) &&
                        arr.findIndex((x) => x.appId === w.appId) === idx
                    )
                    .map((win) => (
                      <button
                        key={win.id}
                        onClick={() => handleAppClick(win.appId)}
                        className="mac-dock-item relative h-11 w-11 rounded-2xl glass-panel flex items-center justify-center text-white shrink-0"
                        title={getLocalizedAppTitle(win.appId, language, win.title)}
                      >
                        <Icon name={win.appId} size={24} className="text-white" />
                        <span className="app-active-pip" />
                      </button>
                    ))}

                  <div
                    className={`${
                      isMacVertical ? 'w-7 h-px my-0.5' : 'h-7 w-px mx-0.5'
                    } bg-white/20 shrink-0`}
                  />

                  <button
                    onClick={() => handleAppClick('calculator')}
                    className="mac-dock-item relative h-11 w-11 rounded-2xl glass-panel flex items-center justify-center text-white shrink-0"
                    title={getLocalizedAppTitle('calculator', language)}
                  >
                    <Icon name="Calculator" size={22} className="text-amber-400" />
                  </button>

                  <button
                    onClick={() => handleAppClick('taskmanager')}
                    className="mac-dock-item relative h-11 w-11 rounded-2xl glass-panel flex items-center justify-center text-white shrink-0"
                    title={getLocalizedAppTitle('taskmanager', language)}
                  >
                    <Icon name="Cpu" size={22} className="text-sky-400" />
                  </button>

                  {installedApps.map((app) => (
                    <button
                      key={app.id}
                      onClick={() => launchInstalledApp(app.id)}
                      className="mac-dock-item relative h-11 w-11 rounded-2xl glass-panel flex items-center justify-center text-white hover:border-orange-400 shrink-0"
                      title={getLocalizedAppTitle(app.builtInAppId || app.appId, language, app.name)}
                    >
                      <Icon name={app.icon} size={22} className="text-white" />
                      <span className="app-active-pip" />
                    </button>
                  ))}
                </div>
              </div>
            );
          })()}
        </>
      )}

      {/* ========================================================
          2. UBUNTU LINUX SHELL: Left Vertical Launcher + Top Activity Bar
         ======================================================== */}
      {shellMode === 'ubuntu' && !setupWizardOpen && (
        <>
          {/* Non-intrusive centered edge sensors when Ubuntu top bar or left launcher is hidden */}
          {topBarShouldAutoHide && !topBarVisible && (
            <div
              aria-label={isJa ? 'トップバーを表示' : 'Reveal top bar'}
              {...topBarEdgeReveal.sensorProps}
              className={getEdgeSensorPositionClass('top')}
            />
          )}
          {macUbuntuDockShouldHide && !macUbuntuDockVisible && (
            <div
              aria-label={isJa ? 'ランチャーを表示' : 'Reveal launcher'}
              {...macUbuntuDockEdgeReveal.sensorProps}
              className={getEdgeSensorPositionClass(macUbuntuDockEdge)}
            />
          )}

          {/* GNOME / Ubuntu Top Activity Bar (z-[600], auto-hides on maximize) */}
          <div
            {...topBarEdgeReveal.barProps}
            className={`fixed top-0 inset-x-0 h-7 bg-[#141318]/92 backdrop-blur-xl border-b border-white/10 z-[600] px-3 grid grid-cols-3 items-center text-xs text-white select-none transition-all duration-200 ${
              topBarVisible ? 'translate-y-0 opacity-100' : '-translate-y-full opacity-0 pointer-events-none'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={() => setStartOpen(!startOpen)}
                className={`px-2 py-0.5 rounded-full font-semibold text-white flex items-center gap-1.5 transition cursor-pointer ${
                  startOpen ? 'bg-[#e95420]/35 ring-1 ring-[#e95420]' : 'hover:bg-white/10'
                }`}
              >
                <span className="w-3 h-1.5 rounded-full bg-[#e95420]" />
                <span>{isJa ? 'アクティビティ' : 'Activities'}</span>
              </button>
              <button
                type="button"
                onClick={() => toggleTaskView()}
                className="p-1 rounded-full hover:bg-white/10 text-white/75 hover:text-white transition cursor-pointer"
                title={isJa ? 'ワークスペース切替' : 'Workspaces'}
              >
                <Icon name="Layers" size={12} />
              </button>
              <span className="text-white/65 truncate hidden sm:inline">
                {(() => {
                  const topWin = windows
                    .filter((w) => !w.closed && !w.minimized)
                    .sort((a, b) => b.zIndex - a.zIndex)[0];
                  return topWin ? getLocalizedAppTitle(topWin.appId, language, topWin.title) : 'Ubuntu Desktop';
                })()}
              </span>
            </div>

            <div className="flex justify-center">
              <button
                type="button"
                onClick={() => setNotifCenterOpen(!notifCenterOpen)}
                className="px-2.5 py-0.5 rounded-full hover:bg-white/10 font-mono text-[11px] font-semibold transition flex items-center gap-1.5"
              >
                <span>{dateStr}</span>
                <span>{timeStr}</span>
              </button>
            </div>

            <div className="flex items-center justify-end gap-1.5">
              <div className="flex items-center gap-2 px-2 py-0.5 rounded-full hover:bg-white/10 transition">
                <Icon name="Wifi" size={12} className="text-white/85" />
                <Icon name="Volume2" size={12} className="text-white/85" />
                <button
                  type="button"
                  onClick={() => setNotifCenterOpen(!notifCenterOpen)}
                  className="hover:text-orange-300 transition"
                  title={isJa ? '通知' : 'Notifications'}
                >
                  <Icon name="Bell" size={12} />
                </button>
                <button
                  type="button"
                  onClick={lockSystem}
                  className="hover:text-rose-400 transition"
                  title={isJa ? '電源 / ロック' : 'Power / Lock'}
                >
                  <Icon name="Power" size={12} className="text-rose-400" />
                </button>
              </div>
            </div>
          </div>

          {/* 4-Edge Yaru Launcher (z-[600], auto-hides on maximize/overlap; stacks below top bar if placed on top) */}
          {(() => {
            const isUbuntuVertical = macUbuntuDockEdge === 'left' || macUbuntuDockEdge === 'right';
            const topOffset = topBarVisible ? shellLayout.topSystemBarHeight || 28 : 0;
            const ubuntuPosCls =
              macUbuntuDockEdge === 'right'
                ? 'fixed right-0 bottom-0 w-16 border-l flex-col py-3'
                : macUbuntuDockEdge === 'bottom'
                ? 'fixed bottom-0 inset-x-0 h-16 border-t flex-row px-3'
                : macUbuntuDockEdge === 'top'
                ? 'fixed inset-x-0 h-16 border-b flex-row px-3'
                : 'fixed left-0 bottom-0 w-16 border-r flex-col py-3';
            const ubuntuStyle: React.CSSProperties =
              isUbuntuVertical || macUbuntuDockEdge === 'top' ? { top: topOffset } : {};
            const ubuntuHiddenCls =
              macUbuntuDockEdge === 'right'
                ? 'translate-x-full opacity-0 pointer-events-none'
                : macUbuntuDockEdge === 'bottom'
                ? 'translate-y-full opacity-0 pointer-events-none'
                : macUbuntuDockEdge === 'top'
                ? '-translate-y-full opacity-0 pointer-events-none'
                : '-translate-x-full opacity-0 pointer-events-none';
            const activeDotCls =
              macUbuntuDockEdge === 'right'
                ? 'absolute -right-2 top-1/2 -translate-y-1/2 w-1.5 h-1.5 rounded-full bg-[#e95420] shadow-[0_0_8px_#e95420]'
                : macUbuntuDockEdge === 'bottom'
                ? 'absolute -bottom-1.5 left-1/2 -translate-x-1/2 w-1.5 h-1.5 rounded-full bg-[#e95420] shadow-[0_0_8px_#e95420]'
                : macUbuntuDockEdge === 'top'
                ? 'absolute -top-1.5 left-1/2 -translate-x-1/2 w-1.5 h-1.5 rounded-full bg-[#e95420] shadow-[0_0_8px_#e95420]'
                : 'absolute -left-2 top-1/2 -translate-y-1/2 w-1.5 h-1.5 rounded-full bg-[#e95420] shadow-[0_0_8px_#e95420]';

            return (
              <div
                {...macUbuntuDockEdgeReveal.barProps}
                style={ubuntuStyle}
                className={`${ubuntuPosCls} bg-[#1c1a21]/82 backdrop-blur-2xl border-white/10 z-[600] flex items-center justify-between select-none transition-all duration-200 ${
                  macUbuntuDockVisible ? 'translate-x-0 translate-y-0 opacity-100' : ubuntuHiddenCls
                }`}
              >
                <div
                  className={`flex items-center gap-2 ${
                    isUbuntuVertical
                      ? 'flex-col w-full overflow-y-auto no-scrollbar'
                      : 'flex-row h-full overflow-x-auto no-scrollbar'
                  }`}
                >
                  <button
                    onClick={() => openApp('settings')}
                    className={`h-10 w-10 rounded-xl bg-[#e95420] hover:bg-[#f26535] flex items-center justify-center text-white shadow-lg shadow-orange-600/35 shrink-0 transition ${
                      isUbuntuVertical ? 'mb-1.5' : 'mr-1.5'
                    }`}
                    title={isJa ? '設定' : 'Settings'}
                  >
                    <Icon name="SlidersHorizontal" size={19} />
                  </button>

                  {TASKBAR_APPS.map((app) => {
                    const wins = windows.filter((w) => !w.closed && w.appId === app.appId);
                    const active = wins.length > 0;
                    return (
                      <button
                        key={app.appId}
                        onClick={() => handleAppClick(app.appId)}
                        className={`relative h-11 w-11 rounded-xl flex items-center justify-center shrink-0 transition ${
                          active ? 'bg-white/15' : 'hover:bg-white/10'
                        }`}
                        title={getLocalizedAppTitle(app.appId, language, app.label)}
                      >
                        {active && <span className={activeDotCls} />}
                        <Icon name={app.appId} size={22} className="text-white" />
                      </button>
                    );
                  })}

                  <button
                    onClick={() => handleAppClick('calculator')}
                    className="relative h-11 w-11 rounded-xl flex items-center justify-center hover:bg-white/10 text-amber-400 shrink-0 transition"
                    title={getLocalizedAppTitle('calculator', language)}
                  >
                    <Icon name="Calculator" size={20} />
                  </button>

                  <button
                    onClick={() => handleAppClick('taskmanager')}
                    className="relative h-11 w-11 rounded-xl flex items-center justify-center hover:bg-white/10 text-sky-400 shrink-0 transition"
                    title={getLocalizedAppTitle('taskmanager', language)}
                  >
                    <Icon name="Cpu" size={20} />
                  </button>
                </div>

                <div
                  className={`flex items-center gap-2.5 shrink-0 ${
                    isUbuntuVertical ? 'flex-col' : 'flex-row'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setShellMode('windows')}
                    className="h-10 w-10 rounded-xl hover:bg-white/12 flex items-center justify-center text-white/80 hover:text-white transition"
                    title={isJa ? '標準デスクトップへ切替' : 'Switch to Desktop Shell'}
                  >
                    <Icon name="Monitor" size={16} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setStartOpen(!startOpen)}
                    className={`h-10 w-10 rounded-xl border flex items-center justify-center text-white transition cursor-pointer ${
                      startOpen
                        ? 'bg-[#e95420] border-orange-300/60 shadow-lg shadow-orange-600/35'
                        : 'bg-white/[0.06] hover:bg-[#e95420]/30 border-white/10'
                    }`}
                    title={isJa ? 'アプリケーションを表示' : 'Show Applications'}
                  >
                    <Icon name="Grip" size={18} />
                  </button>
                  <button
                    type="button"
                    onClick={lockSystem}
                    className="p-2 text-white/60 hover:text-white transition"
                    title={isJa ? 'ロック' : 'Lock'}
                  >
                    <Icon name="Lock" size={15} />
                  </button>
                </div>
              </div>
            );
          })()}
        </>
      )}

      {/* ========================================================
          3. ANDROID SHELL: Top Status Bar + Material You App Grid + Bottom Nav Pill
         ======================================================== */}
      {shellMode === 'android' && (
        <div
          onTouchStart={(e) => {
            androidSwipeStartYRef.current = e.touches[0]?.clientY ?? null;
          }}
          onTouchEnd={(e) => {
            const startY = androidSwipeStartYRef.current;
            const endY = e.changedTouches[0]?.clientY ?? null;
            androidSwipeStartYRef.current = null;
            if (startY !== null && endY !== null && startY - endY > 65) {
              setStartOpen(true);
            }
          }}
          className="fixed inset-0 z-30 flex flex-col justify-between bg-black/40 backdrop-blur-md select-none p-4"
        >
          {/* Android Status Bar */}
          <div className="flex items-center justify-between text-xs text-white px-2">
            <span className="font-semibold">{timeStr}</span>
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-bold text-sky-400">5G</span>
              <Icon name="Wifi" size={14} />
              <Icon name="BatteryCharging" size={14} className="text-emerald-400" />
            </div>
          </div>

          {/* Android Material You Search Pill (Opens M3 App Drawer & Search) */}
          <button
            type="button"
            onClick={() => setStartOpen(true)}
            className="mx-auto mt-3 flex w-full max-w-md cursor-pointer items-center justify-between rounded-full bg-white/12 px-4 py-2.5 backdrop-blur-xl ring-1 ring-white/18 hover:bg-white/18 transition text-left"
          >
            <div className="flex items-center gap-2 text-white/80 text-xs">
              <Icon name="Search" size={15} className="text-sky-400" />
              <span>{isJa ? 'アプリ・ファイル・Web を検索...' : 'Search apps, files & web...'}</span>
            </div>
            <Icon name="Mic" size={15} className="text-white/60" />
          </button>

          {/* Android Quick Settings Pill Row */}
          <div className="mx-auto mt-2 flex w-full max-w-md items-center justify-between gap-1.5 px-1">
            <button
              onClick={() => toggleAndroidQuick('wifi')}
              className={`flex-1 py-1.5 rounded-xl text-[10px] font-medium flex items-center justify-center gap-1 transition ${
                androidQuickSettings.wifi ? 'bg-sky-500/30 text-sky-300 ring-1 ring-sky-400/40' : 'bg-white/5 text-white/50'
              }`}
            >
              <Icon name="Wifi" size={12} />
              <span>Wi-Fi</span>
            </button>
            <button
              onClick={() => toggleAndroidQuick('bluetooth')}
              className={`flex-1 py-1.5 rounded-xl text-[10px] font-medium flex items-center justify-center gap-1 transition ${
                androidQuickSettings.bluetooth ? 'bg-sky-500/30 text-sky-300 ring-1 ring-sky-400/40' : 'bg-white/5 text-white/50'
              }`}
            >
              <Icon name="Bluetooth" size={12} />
              <span>Bluetooth</span>
            </button>
            <button
              onClick={() => toggleAndroidQuick('flashlight')}
              className={`flex-1 py-1.5 rounded-xl text-[10px] font-medium flex items-center justify-center gap-1 transition ${
                androidQuickSettings.flashlight ? 'bg-amber-500/30 text-amber-300 ring-1 ring-amber-400/40' : 'bg-white/5 text-white/50'
              }`}
            >
              <Icon name="Flashlight" size={12} />
              <span>{isJa ? 'ライト' : 'Torch'}</span>
            </button>
            <button
              onClick={() => toggleAndroidQuick('doNotDisturb')}
              className={`flex-1 py-1.5 rounded-xl text-[10px] font-medium flex items-center justify-center gap-1 transition ${
                androidQuickSettings.doNotDisturb ? 'bg-rose-500/30 text-rose-300 ring-1 ring-rose-400/40' : 'bg-white/5 text-white/50'
              }`}
            >
              <Icon name="Moon" size={12} />
              <span>{isJa ? 'おやすみ' : 'DND'}</span>
            </button>
          </div>

          {/* Android Material You App Grid */}
          <div className="my-auto grid grid-cols-4 sm:grid-cols-5 gap-4 max-w-xl mx-auto w-full py-4">
            {DESKTOP_APPS_LIST.map((item) => (
              <button
                key={item.id}
                onClick={() => handleAppClick(item.id as AppId)}
                className="flex flex-col items-center gap-1.5 p-2 rounded-2xl transition active:scale-90 hover:bg-white/10"
              >
                <div className="h-14 w-14 rounded-2xl bg-gradient-to-tr from-sky-500/20 to-purple-500/30 flex items-center justify-center ring-1 ring-white/20 shadow-lg shadow-sky-500/10">
                  <Icon name={item.icon} size={26} className="text-sky-300" />
                </div>
                <span className="text-[11px] font-medium text-white/90 text-center line-clamp-2 break-words leading-tight max-w-[76px]">
                  {item.label}
                </span>
              </button>
            ))}
          </div>

          {/* Android App Drawer Handle + Bottom Navigation Gesture Bar */}
          <div className="flex flex-col items-center gap-2 pb-1">
            <button
              type="button"
              onClick={() => setStartOpen(true)}
              className="flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-white/12 hover:bg-white/20 text-[11px] font-semibold text-white/90 backdrop-blur-md ring-1 ring-white/15 transition cursor-pointer"
            >
              <Icon name="ChevronUp" size={14} />
              <span>{isJa ? 'アプリドロワー' : 'App Drawer'}</span>
            </button>
            <div className="flex items-center justify-center gap-12">
              <button onClick={() => setShellMode('windows')} className="p-2 text-white/70 hover:text-white cursor-pointer" title={isJa ? '戻る / デスクトップ' : 'Back / Desktop'}>
                <Icon name="ChevronLeft" size={20} />
              </button>
              <button onClick={() => setStartOpen(true)} className="h-1.5 w-32 rounded-full bg-white/60 hover:bg-white transition cursor-pointer" title={isJa ? '上にスワイプしてアプリドロワーを開く' : 'Open App Drawer'} />
              <button onClick={() => openApp('taskmanager')} className="p-2 text-white/70 hover:text-white cursor-pointer" title={isJa ? '履歴アプリ' : 'Recent Apps'}>
                <Icon name="Square" size={16} />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================
          4. iOS SPRINGBOARD SHELL: Dynamic Island + 4x6 App Grid + Home Bar
         ======================================================== */}
      {shellMode === 'ios' && (
        <div className="fixed inset-0 z-30 flex flex-col justify-between bg-black/40 backdrop-blur-md select-none p-4">
          {/* iOS Dynamic Island Status Bar */}
          <div className="flex items-center justify-between text-xs text-white px-3">
            <span className="font-semibold">{timeStr}</span>
            {/* Dynamic Island Pill */}
            <div
              onClick={() => {
                if (dynamicIslandEvent) {
                  setIslandEventExpanded((v) => !v);
                } else if (musicState?.isPlaying) {
                  openApp('synth');
                } else {
                  setNotifCenterOpen(!notifCenterOpen);
                }
              }}
              className="relative z-[4510] flex cursor-pointer items-center gap-2 rounded-full bg-black/90 px-4 py-1.5 text-white ring-1 ring-white/25 shadow-2xl hover:scale-105 transition"
            >
              {musicState?.isPlaying && !dynamicIslandEvent ? (
                <>
                  <MaterialSymbol name="music_note" size={14} filled className="text-cyan-400 animate-pulse" />
                  <span className="text-[11px] font-medium font-sans truncate max-w-[140px] sm:max-w-[190px]">
                    {musicState.title || (isJa ? '再生中' : 'Now Playing')}
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      window.dispatchEvent(
                        new CustomEvent('glassium-music-command', { detail: { action: 'toggle-play' } })
                      );
                    }}
                    title={isJa ? '一時停止' : 'Pause'}
                    aria-label={isJa ? '一時停止' : 'Pause'}
                    className="ml-0.5 text-white/80 hover:text-cyan-300 flex items-center justify-center"
                  >
                    <MaterialSymbol name="pause" size={14} filled />
                  </button>
                </>
              ) : (
                <>
                  <span className={`h-2 w-2 rounded-full ${dynamicIslandEvent ? 'bg-cyan-400 animate-ping' : 'bg-emerald-400 animate-pulse'}`} />
                  <span className="text-[11px] font-medium font-sans">
                    {dynamicIslandEvent
                      ? `${dynamicIslandEvent.title}${dynamicIslandEvent.subtitle ? ` · ${dynamicIslandEvent.subtitle}` : ''}`
                      : isJa
                      ? 'GlassiumOS 6 稼働中'
                      : 'GlassiumOS 6 Active'}
                  </span>
                </>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              <Icon name="Wifi" size={13} />
              <Icon name="Battery" size={13} />
            </div>
          </div>

          {/* iOS SpringBoard Grid */}
          <div className="my-auto grid grid-cols-4 sm:grid-cols-4 gap-4 max-w-sm mx-auto w-full py-4">
            {DESKTOP_APPS_LIST.map((item) => (
              <button
                key={item.id}
                onClick={() => handleAppClick(item.id as AppId)}
                className="flex flex-col items-center gap-1.5 p-1 rounded-2xl transition active:scale-85 hover:opacity-80"
              >
                <div className="h-14 w-14 rounded-2xl bg-white/15 backdrop-blur-xl flex items-center justify-center ring-1 ring-white/20 shadow-xl">
                  <Icon name={item.icon} size={26} className="text-white" />
                </div>
                <span className="text-[10px] font-medium text-white/90 text-center line-clamp-2 break-words leading-tight max-w-[72px]">
                  {item.label}
                </span>
              </button>
            ))}
          </div>

          {/* iOS Integrated Search / App Library Pill above Dock (avoids duplicating SpringBoard) */}
          <div className="flex justify-center pb-2">
            <button
              type="button"
              onClick={() => setStartOpen(true)}
              className="flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-white/16 hover:bg-white/24 backdrop-blur-2xl ring-1 ring-white/20 text-[11px] font-semibold text-white/95 shadow-lg transition cursor-pointer"
            >
              <Icon name="Search" size={12} />
              <span>{isJa ? '検索 · App ライブラリ' : 'Search · App Library'}</span>
            </button>
          </div>

          {/* iOS Bottom Dock */}
          <div className="mx-auto w-full max-w-sm rounded-3xl bg-white/10 backdrop-blur-2xl p-2.5 flex items-center justify-around ring-1 ring-white/15 shadow-2xl">
            <button onClick={() => openApp('browser')} className="h-12 w-12 rounded-xl bg-sky-500 flex items-center justify-center text-white shadow-md">
              <Icon name="Globe" size={24} />
            </button>
            <button onClick={() => openApp('notepad')} className="h-12 w-12 rounded-xl bg-amber-500 flex items-center justify-center text-white shadow-md">
              <Icon name="FileText" size={24} />
            </button>
            <button onClick={() => openApp('terminal')} className="h-12 w-12 rounded-xl bg-slate-800 flex items-center justify-center text-white shadow-md">
              <Icon name="SquareTerminal" size={24} />
            </button>
            <button onClick={() => openApp('settings')} className="h-12 w-12 rounded-xl bg-slate-600 flex items-center justify-center text-white shadow-md">
              <Icon name="Settings" size={24} />
            </button>
          </div>

          {/* iOS Bottom Home Bar */}
          <div className="flex justify-center pt-2">
            <div
              onClick={() => setShellMode('windows')}
              className="h-1 w-36 rounded-full bg-white/70 hover:bg-white cursor-pointer transition"
              title={isJa ? 'デスクトップモードへ切替' : 'Swipe Up to Switch Shell'}
            />
          </div>
        </div>
      )}

      {/* ========================================================
          5. AUTHENTIC WINDOWS 8 METRO START SCREEN (FLAT LIVE TILES)
         ======================================================== */}
      {(shellMode === 'metro' || shellMode === 'windows8') && (
        <div className="fixed inset-0 z-30 p-6 sm:p-10 overflow-x-auto overflow-y-auto flex flex-col justify-between bg-[#001f3f]/85 backdrop-blur-2xl select-none font-sans">
          {/* Windows 8 Top Header */}
          <div className="flex items-center justify-between shrink-0 mb-6 max-w-7xl w-full mx-auto">
            <div className="flex items-center gap-4">
              <span className="text-3xl sm:text-4xl font-light text-white tracking-wide">
                {isJa ? 'スタート' : 'Start'}
              </span>
              <span className="text-xs px-2.5 py-1 rounded bg-[#00aba9]/30 text-[#00aba9] font-mono border border-[#00aba9]/40 font-bold">
                Windows 8.1 Metro
              </span>
            </div>

            <div className="flex items-center gap-2 sm:gap-3">
              <button
                type="button"
                onClick={() => setStartOpen(true)}
                className="px-3.5 py-2 bg-[#0078d7] hover:bg-[#198ce6] text-xs text-white font-semibold flex items-center gap-2 transition active:scale-95 cursor-pointer"
              >
                <Icon name="Search" size={14} />
                <span>{isJa ? '検索 / すべて' : 'Search / All'}</span>
              </button>
              <button
                onClick={() => setShellMode('windows')}
                className="px-4 py-2 bg-white/10 hover:bg-white/20 text-xs text-white font-medium flex items-center gap-2 transition active:scale-95 border border-white/10 cursor-pointer"
              >
                <Icon name="Monitor" size={14} className="text-cyan-300" />
                <span>{isJa ? 'デスクトップモード' : 'Desktop Mode'}</span>
              </button>

              <div className="flex items-center gap-2 pl-3 border-l border-white/20">
                <div className="w-8 h-8 rounded-full bg-[#0050ef] flex items-center justify-center text-white text-xs font-bold">
                  {user?.name?.[0] || 'U'}
                </div>
                <span className="text-xs text-white/90 font-medium hidden sm:inline">{user?.name || 'Administrator'}</span>
              </div>
            </div>
          </div>

          {/* Windows 8 Live Tiles Groups (Horizontally & Vertically Scrollable) */}
          <div className="my-auto max-w-7xl w-full mx-auto py-2">
            <div
              className="flex gap-8 overflow-x-auto pb-4 pt-1 touch-pan-x scrollbar-thin scroll-smooth"
              onWheel={(e) => {
                if (e.deltaY) {
                  e.currentTarget.scrollLeft += e.deltaY;
                }
              }}
            >
              {/* GROUP 1: Productivity & AI */}
              <div className="shrink-0 space-y-2">
                <div className="text-xs uppercase font-bold tracking-wider text-white/60 mb-2 pl-1">
                  {isJa ? '生産性 ＆ AI' : 'Productivity & AI'}
                </div>
                <div className="grid grid-cols-2 gap-2.5 w-72 sm:w-80">
                  <div
                    onClick={() => { openApp('ai'); }}
                    className="col-span-2 h-28 bg-[#0050ef] hover:brightness-110 active:scale-98 p-3 flex flex-col justify-between text-white cursor-pointer transition shadow-lg group relative overflow-hidden"
                  >
                    <div className="flex justify-between items-start">
                      <Icon name="Bot" size={26} className="text-white group-hover:scale-110 transition" />
                      <span className="text-[10px] font-mono bg-black/20 px-1.5 py-0.5 uppercase tracking-wider">AI</span>
                    </div>
                    <div>
                      <div className="text-base font-bold leading-tight">
                        {getLocalizedAppTitle('ai', language)}
                      </div>
                      <div className="text-[11px] text-white/80">
                        {isJa ? '統合OSアシスタント' : 'Integrated OS Assistant'}
                      </div>
                    </div>
                  </div>

                  <div
                    onClick={() => { openApp('browser'); }}
                    className="h-28 bg-[#00aba9] hover:brightness-110 active:scale-98 p-3 flex flex-col justify-between text-white cursor-pointer transition shadow-lg group"
                  >
                    <Icon name="Globe" size={24} className="group-hover:scale-110 transition" />
                    <span className="text-xs font-bold">{getLocalizedAppTitle('browser', language)}</span>
                  </div>

                  <div
                    onClick={() => { openApp('explorer'); }}
                    className="h-28 bg-[#f0a30a] hover:brightness-110 active:scale-98 p-3 flex flex-col justify-between text-white cursor-pointer transition shadow-lg group"
                  >
                    <Icon name="FolderOpen" size={24} className="group-hover:scale-110 transition" />
                    <span className="text-xs font-bold">{getLocalizedAppTitle('explorer', language)}</span>
                  </div>
                </div>
              </div>

              {/* GROUP 2: Orbital Glance & Alarms */}
              <div className="shrink-0 space-y-2">
                <div className="text-xs uppercase font-bold tracking-wider text-white/60 mb-2 pl-1">
                  {isJa ? '天気・時刻・予定' : 'Glance & Time'}
                </div>
                <div className="grid grid-cols-2 gap-2.5 w-72 sm:w-80">
                  <div
                    onClick={() => { openApp('weather'); }}
                    className="col-span-2 h-28 bg-[#1ba1e2] hover:brightness-110 active:scale-98 p-3 flex flex-col justify-between text-white cursor-pointer transition shadow-lg group"
                  >
                    <div className="flex justify-between items-start">
                      <Icon name="CloudSun" size={28} className="text-white" />
                      <div className="text-right">
                        <span className="text-2xl font-light font-mono">21°C</span>
                        <div className="text-[10px] text-white/80">{isJa ? '東京 · 晴れ' : 'Tokyo · Sunny'}</div>
                      </div>
                    </div>
                    <div className="text-xs font-bold flex justify-between items-center">
                      <span>{getLocalizedAppTitle('weather', language)}</span>
                      <span className="text-[10px] font-mono opacity-80">{isJa ? '最高:24° 最低:15°' : 'H:24° L:15°'}</span>
                    </div>
                  </div>

                  <div
                    onClick={() => { openApp('clock'); }}
                    className="h-28 bg-[#7158e2] hover:brightness-110 active:scale-98 p-3 flex flex-col justify-between text-white cursor-pointer transition shadow-lg group"
                  >
                    <Icon name="Clock" size={24} />
                    <div>
                      <div className="text-xs font-bold">{getLocalizedAppTitle('clock', language)}</div>
                      <div className="text-[10px] font-mono opacity-80">{timeStr}</div>
                    </div>
                  </div>

                  <div
                    onClick={() => { openApp('calendar'); }}
                    className="h-28 bg-[#00a300] hover:brightness-110 active:scale-98 p-3 flex flex-col justify-between text-white cursor-pointer transition shadow-lg group"
                  >
                    <Icon name="Calendar" size={24} />
                    <div>
                      <div className="text-xs font-bold">{getLocalizedAppTitle('calendar', language)}</div>
                      <div className="text-[10px] opacity-80">
                        {isJa ? `${calendarTasks.length} 件の予定` : `${calendarTasks.length} Tasks`}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* GROUP 3: Gaming & Audio */}
              <div className="shrink-0 space-y-2">
                <div className="text-xs uppercase font-bold tracking-wider text-white/60 mb-2 pl-1">
                  {isJa ? 'ゲーム ＆ メディア' : 'Games & Media'}
                </div>
                <div className="grid grid-cols-2 gap-2.5 w-72 sm:w-80">
                  <div
                    onClick={() => { openApp('game'); }}
                    className="col-span-2 h-28 bg-[#d80073] hover:brightness-110 active:scale-98 p-3 flex flex-col justify-between text-white cursor-pointer transition shadow-lg group"
                  >
                    <div className="flex justify-between items-start">
                      <Icon name="Flame" size={26} className="text-white group-hover:rotate-12 transition" />
                      <span className="text-[10px] font-mono bg-black/20 px-1.5 py-0.5 uppercase tracking-wider">3D</span>
                    </div>
                    <div>
                      <div className="text-base font-bold">{getLocalizedAppTitle('game', language)}</div>
                      <div className="text-[11px] text-white/80">
                        {isJa ? 'ブラウザゲーム・クラウドプレイ' : 'Browser & Cloud Games'}
                      </div>
                    </div>
                  </div>

                  <div
                    onClick={() => { openApp('synth'); }}
                    className="h-28 bg-[#e67e22] hover:brightness-110 active:scale-98 p-3 flex flex-col justify-between text-white cursor-pointer transition shadow-lg group"
                  >
                    <Icon name="Music" size={24} />
                    <span className="text-xs font-bold">{getLocalizedAppTitle('synth', language)}</span>
                  </div>

                  <div
                    onClick={() => { openApp('appstore'); }}
                    className="h-28 bg-[#0050ef] hover:brightness-110 active:scale-98 p-3 flex flex-col justify-between text-white cursor-pointer transition shadow-lg group"
                  >
                    <Icon name="Store" size={24} />
                    <span className="text-xs font-bold">{getLocalizedAppTitle('appstore', language)}</span>
                  </div>
                </div>
              </div>

              {/* GROUP 4: System Tools */}
              <div className="shrink-0 space-y-2">
                <div className="text-xs uppercase font-bold tracking-wider text-white/60 mb-2 pl-1">
                  {isJa ? 'システム ＆ ツール' : 'System & Tools'}
                </div>
                <div className="grid grid-cols-2 gap-2.5 w-72 sm:w-80">
                  <div
                    onClick={() => { openApp('taskmanager'); }}
                    className="h-28 bg-[#2d89ef] hover:brightness-110 active:scale-98 p-3 flex flex-col justify-between text-white cursor-pointer transition shadow-lg group"
                  >
                    <Icon name="Cpu" size={24} />
                    <span className="text-xs font-bold">{getLocalizedAppTitle('taskmanager', language)}</span>
                  </div>

                  <div
                    onClick={() => { openApp('calculator'); }}
                    className="h-28 bg-[#a200ff] hover:brightness-110 active:scale-98 p-3 flex flex-col justify-between text-white cursor-pointer transition shadow-lg group"
                  >
                    <Icon name="Calculator" size={24} />
                    <span className="text-xs font-bold">{getLocalizedAppTitle('calculator', language)}</span>
                  </div>

                  <div
                    onClick={() => { openApp('terminal'); }}
                    className="h-28 bg-[#333333] hover:brightness-110 active:scale-98 p-3 flex flex-col justify-between text-white cursor-pointer transition shadow-lg group"
                  >
                    <Icon name="SquareTerminal" size={24} />
                    <span className="text-xs font-bold">{getLocalizedAppTitle('terminal', language)}</span>
                  </div>

                  <div
                    onClick={() => { openApp('settings'); }}
                    className="h-28 bg-[#00a300] hover:brightness-110 active:scale-98 p-3 flex flex-col justify-between text-white cursor-pointer transition shadow-lg group"
                  >
                    <Icon name="Settings" size={24} />
                    <span className="text-xs font-bold">{getLocalizedAppTitle('settings', language)}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Windows 8 All Apps Section */}
          <div className="border-t border-white/10 pt-4 max-w-7xl w-full mx-auto">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs uppercase font-bold tracking-widest text-white/50 flex items-center gap-1.5">
                <Icon name="ChevronDown" size={14} className="text-cyan-400" /> {isJa ? 'すべてのアプリ' : 'All Apps'}
              </span>
              <span className="text-[11px] text-white/40 font-mono">
                {isJa ? 'アイコンをタップして起動' : 'Tap any icon to launch'}
              </span>
            </div>

            <div className="flex items-center gap-3 overflow-x-auto pb-2 scrollbar-thin">
              {DESKTOP_APPS_LIST.map((item) => (
                <button
                  key={item.id}
                  onClick={() => handleAppClick(item.id as AppId)}
                  className="flex flex-col items-center gap-1.5 p-2 rounded hover:bg-white/10 active:scale-95 transition shrink-0 w-20"
                >
                  <div className="w-10 h-10 bg-white/15 flex items-center justify-center text-white shadow">
                    <Icon name={item.icon} size={20} className="text-cyan-300" />
                  </div>
                  <span className="text-[10px] text-white/80 font-medium text-center line-clamp-2 break-words leading-tight max-w-full">
                    {item.label}
                  </span>
                </button>
              ))}

              {installedApps.map((app) => (
                <button
                  key={app.id}
                  onClick={() => launchInstalledApp(app.id)}
                  className="flex flex-col items-center gap-1.5 p-2 rounded hover:bg-white/10 active:scale-95 transition shrink-0 w-20"
                >
                  <div className="w-10 h-10 bg-orange-500/20 border border-orange-400/30 flex items-center justify-center text-white shadow">
                    <Icon name={app.icon} size={20} className="text-orange-300" />
                  </div>
                  <span className="text-[10px] text-white/80 font-medium text-center line-clamp-2 break-words leading-tight max-w-full">
                    {getLocalizedAppTitle(app.builtInAppId || app.appId, language, app.name)}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Footer */}
          <div className="flex items-center justify-between text-xs text-white/40 font-mono shrink-0 pt-3 max-w-7xl w-full mx-auto border-t border-white/5">
            <div className="flex items-center gap-2">
              <AppLogo size={16} />
              <span>GlassiumOS 6 Metro</span>
            </div>
            <div>{isJa ? '横スワイプまたはタップでタイルを起動' : 'Swipe horizontally or tap to launch tiles'}</div>
          </div>
        </div>
      )}

      {/* ========================================================
          GRID-SNAPPED DESKTOP ICONS & DESK WORKSPACE CONTROLS
         ======================================================== */}
      {['windows', 'windows11', 'windows10', 'dex', 'chromeos'].includes(shellMode) && (
        <>
          <div className="absolute inset-0 z-10 pointer-events-none">
            {/* Visual Grid Overlay & Target Slot ("規定の場所") while dragging */}
            {draggingIcon && gridSnapEnabled && (() => {
              const wa = shellLayout.snapWorkArea;
              const padX = wa.x + 16;
              const padY = wa.y + 16;
              const maxCols = Math.max(1, Math.floor((wa.width - 32) / iconPreset.cellW));
              const maxRows = Math.max(1, Math.floor((wa.height - 32) / iconPreset.cellH));
              const targetCol = Math.max(0, Math.min(maxCols - 1, Math.round((draggingIcon.x - padX) / iconPreset.cellW)));
              const targetRow = Math.max(0, Math.min(maxRows - 1, Math.round((draggingIcon.y - padY) / iconPreset.cellH)));
              const slotLeft = padX + targetCol * iconPreset.cellW;
              const slotTop = padY + targetRow * iconPreset.cellH;

              return (
                <>
                  {/* Subtle desktop grid lines while dragging so user sees defined slots */}
                  <div
                    className="absolute inset-0 pointer-events-none transition-opacity duration-150"
                    style={{
                      backgroundImage: useDarkDesktopText
                        ? `linear-gradient(to right, rgba(15,23,42,0.08) 1px, transparent 1px), linear-gradient(to bottom, rgba(15,23,42,0.08) 1px, transparent 1px)`
                        : `linear-gradient(to right, rgba(255,255,255,0.08) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.08) 1px, transparent 1px)`,
                      backgroundSize: `${iconPreset.cellW}px ${iconPreset.cellH}px`,
                      backgroundPosition: `${padX}px ${padY}px`,
                    }}
                  />
                  {/* Highlighted Target Grid Slot ("規定の場所") */}
                  <div
                    style={{
                      position: 'absolute',
                      left: slotLeft,
                      top: slotTop,
                      width: iconPreset.boxW,
                      height: iconPreset.boxH,
                    }}
                    className={`rounded-xl border-2 border-dashed transition-all duration-100 flex items-end justify-center pb-1 ${
                      useDarkDesktopText
                        ? 'border-slate-900/55 bg-slate-900/10'
                        : 'border-cyan-400/75 bg-cyan-400/15'
                    }`}
                  >
                    <span
                      className={`text-[9px] font-mono px-1 rounded ${
                        useDarkDesktopText ? 'text-slate-900/80 bg-white/75' : 'text-cyan-200 bg-slate-950/70'
                      }`}
                    >
                      {targetCol + 1},{targetRow + 1}
                    </span>
                  </div>
                </>
              );
            })()}

            {DESKTOP_APPS_LIST.map((item, idx) => {
              const wa = shellLayout.snapWorkArea;
              const defaultRows = Math.max(1, Math.floor((wa.height - 32) / iconPreset.cellH));
              const savedPos = desktopIconPositions[item.id] ?? {
                x: wa.x + 16 + Math.floor(idx / defaultRows) * iconPreset.cellW,
                y: wa.y + 16 + (idx % defaultRows) * iconPreset.cellH,
              };
              // Non-destructive safe-inset clamping: preserve user's saved manual coordinates
              // while smoothly shifting any icon protruding into the active dock/top-bar band
              const minSafeX = wa.x + 8;
              const maxSafeX = Math.max(minSafeX, wa.x + wa.width - iconPreset.boxW - 8);
              const minSafeY = wa.y + 8;
              const maxSafeY = Math.max(minSafeY, wa.y + wa.height - iconPreset.boxH - 8);
              const safeX = Math.max(minSafeX, Math.min(maxSafeX, savedPos.x));
              const safeY = Math.max(minSafeY, Math.min(maxSafeY, savedPos.y));

              const isDraggingThis = draggingIcon?.id === item.id;
              const x = isDraggingThis ? draggingIcon.x : safeX;
              const y = isDraggingThis ? draggingIcon.y : safeY;
              const isSelected = selectedIconId === item.id;

              const iconsVisible = startupStage === 'icons' || startupStage === 'ready';

              return (
                <motion.button
                  key={`${item.id}-${startupSequenceId}`}
                  type="button"
                  initial={startupSequenceId > 0 ? { opacity: 0, scale: 0.72, y: 18 } : false}
                  animate={
                    iconsVisible
                      ? { opacity: 1, scale: 1, y: 0 }
                      : { opacity: 0, scale: 0.72, y: 18 }
                  }
                  transition={{
                    type: 'spring',
                    stiffness: 460,
                    damping: 26,
                    delay: startupSequenceId > 0 && startupStage === 'icons' ? Math.min(idx * 0.015, 0.14) : 0,
                  }}
                  draggable={false}
                  onPointerDown={(e) => handleIconPointerDown(e, item.id, safeX, safeY)}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (desktopIconDraggedRef.current) return;
                    handleAppClick(item.id);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handleAppClick(item.id);
                    }
                  }}
                  style={{
                    position: 'absolute',
                    left: x,
                    top: y,
                    width: iconPreset.boxW,
                    height: iconPreset.boxH,
                    zIndex: isDraggingThis ? 50 : isSelected ? 20 : 10,
                    touchAction: 'none',
                  }}
                  className={`pointer-events-auto flex flex-col items-center justify-start pt-1.5 gap-1 pb-1 px-1 rounded-xl cursor-pointer active:cursor-grabbing ${
                    isDraggingThis
                      ? 'transition-[background-color,box-shadow,transform] duration-150'
                      : 'transition-[left,top,background-color,box-shadow,transform] duration-200 ease-out'
                  } group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/75 ${
                    isDraggingThis
                      ? useDarkDesktopText
                        ? 'bg-white/85 backdrop-blur-md shadow-lg scale-105 ring-1 ring-slate-900/30'
                        : 'bg-slate-900/75 backdrop-blur-md shadow-xl scale-105 ring-1 ring-cyan-400/55'
                      : isSelected
                      ? useDarkDesktopText
                        ? 'bg-slate-900/15 backdrop-blur-sm ring-1 ring-slate-900/35'
                        : 'bg-white/16 backdrop-blur-sm ring-1 ring-white/35 shadow-sm'
                      : useDarkDesktopText
                      ? 'hover:bg-slate-900/10'
                      : 'hover:bg-white/10'
                  }`}
                  title={
                    isJa
                      ? `${item.label} ドラッグで移動 / クリックで起動`
                      : `${item.label} — Drag to move / Click to open`
                  }
                >
                  <div
                    style={{ width: iconPreset.iconPx + 6, height: iconPreset.iconPx + 6 }}
                    className="flex items-center justify-center group-hover:scale-105 transition-transform duration-150 shrink-0 pointer-events-none"
                  >
                    <Icon name={item.icon || item.id} size={iconPreset.iconPx} />
                  </div>
                  <span
                    className={`${iconPreset.fontClass} text-center line-clamp-2 [word-break:keep-all] [overflow-wrap:anywhere] max-w-full px-1.5 py-0.5 rounded-md leading-tight select-none pointer-events-none transition-colors duration-150 ${
                      useDarkDesktopText
                        ? 'text-slate-900 font-semibold bg-white/75 backdrop-blur-xs shadow-xs drop-shadow-[0_1px_1px_rgba(255,255,255,0.9)]'
                        : isSelected
                        ? 'text-white font-semibold bg-slate-950/60 backdrop-blur-[2px] drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]'
                        : 'text-white font-medium bg-slate-950/42 backdrop-blur-[2px] group-hover:bg-slate-950/58 [text-shadow:0_1px_3px_rgba(0,0,0,0.92),0_0_8px_rgba(0,0,0,0.55)]'
                    }`}
                  >
                    {item.label}
                  </span>
                </motion.button>
              );
            })}

            {/* Desk Sticky Notes ("デスク付箋") */}
            {deskNotes.map((note) => {
              const isDraggingThis = draggingNote?.id === note.id;
              const nx = isDraggingThis ? draggingNote.x : note.x;
              const ny = isDraggingThis ? draggingNote.y : note.y;
              const colorMapDark: Record<typeof note.color, string> = {
                cyan: 'bg-slate-900/80 border-cyan-400/40 text-white',
                violet: 'bg-slate-900/80 border-violet-400/40 text-white',
                amber: 'bg-slate-900/80 border-amber-400/40 text-white',
                emerald: 'bg-slate-900/80 border-emerald-400/40 text-white',
                rose: 'bg-slate-900/80 border-rose-400/40 text-white',
              };
              const colorMapLight: Record<typeof note.color, string> = {
                cyan: 'bg-cyan-50/95 border-cyan-400/60 text-slate-900',
                violet: 'bg-violet-50/95 border-violet-400/60 text-slate-900',
                amber: 'bg-amber-50/95 border-amber-400/60 text-slate-900',
                emerald: 'bg-emerald-50/95 border-emerald-400/60 text-slate-900',
                rose: 'bg-rose-50/95 border-rose-400/60 text-slate-900',
              };
              const noteStyle = (theme === 'light' || useDarkDesktopText)
                ? colorMapLight[note.color]
                : colorMapDark[note.color];

              return (
                <div
                  key={note.id}
                  onPointerDown={(e) => handleNotePointerDown(e, note.id, note.x, note.y)}
                  style={{
                    position: 'absolute',
                    left: nx,
                    top: ny,
                    zIndex: isDraggingThis ? 45 : 15,
                    touchAction: 'none',
                  }}
                  className={`pointer-events-auto w-56 rounded-xl ${noteStyle} backdrop-blur-xl border shadow-lg p-3 flex flex-col gap-2`}
                >
                  <div className="flex items-center justify-between cursor-grab active:cursor-grabbing">
                    <div className="flex items-center gap-1.5">
                      {(['cyan', 'violet', 'amber', 'emerald', 'rose'] as const).map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => updateDeskNote(note.id, { color: c })}
                          className={`w-3 h-3 rounded-full border border-black/20 transition ${
                            c === 'cyan'
                              ? 'bg-cyan-400'
                              : c === 'violet'
                              ? 'bg-violet-400'
                              : c === 'amber'
                              ? 'bg-amber-400'
                              : c === 'emerald'
                              ? 'bg-emerald-400'
                              : 'bg-rose-400'
                          } ${note.color === c ? 'scale-125 ring-1 ring-current' : 'opacity-60 hover:opacity-100'}`}
                        />
                      ))}
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={async (e) => {
                          e.stopPropagation();
                          const created = await transferStickyToNewNote({
                            id: note.id,
                            title: note.text.split('\n')[0]?.slice(0, 32) || (isJa ? 'デスク付箋' : 'Desk Sticky'),
                            text: note.text,
                            color: note.color,
                            x: note.x,
                            y: note.y,
                            updatedAt: Date.now(),
                          });
                          deleteDeskNote(note.id);
                          openApp('notepad', { payload: { noteId: created.id } });
                        }}
                        className="px-1.5 py-0.5 rounded-md bg-white/10 hover:bg-white/20 text-[10px] font-medium transition flex items-center gap-1 cursor-pointer"
                        title={isJa ? 'GlassiumOS Note に転送して開く' : 'Transfer to GlassiumOS Note'}
                      >
                        <Icon name="PenTool" size={10} fluent={false} />
                        <span>{isJa ? 'Noteへ' : 'To Note'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteDeskNote(note.id)}
                        className="opacity-60 hover:opacity-100 hover:text-rose-500 transition p-0.5"
                        title={isJa ? '付箋を削除' : 'Delete note'}
                      >
                        <Icon name="X" size={13} />
                      </button>
                    </div>
                  </div>
                  <textarea
                    value={note.text}
                    onChange={(e) => updateDeskNote(note.id, { text: e.target.value })}
                    rows={4}
                    className="w-full bg-transparent border-0 outline-none resize-none text-xs text-current placeholder:opacity-45 leading-relaxed select-text"
                    placeholder={isJa ? 'メモを入力...' : 'Type a note...'}
                  />
                </div>
              );
            })}

            {/* Synced Liquid Glass Sticky Notes (Bidirectional GlassiumOS Note ⇔ Desktop) */}
            {sharedStickies.map((sticky) => {
              const isDraggingThis = draggingSharedSticky?.id === sticky.id;
              const sx = isDraggingThis ? draggingSharedSticky.x : sticky.x;
              const sy = isDraggingThis ? draggingSharedSticky.y : sticky.y;
              const glowByColor: Record<SharedStickyNote['color'], string> = {
                cyan: 'rgba(56,189,248,0.22)',
                violet: 'rgba(167,139,250,0.22)',
                amber: 'rgba(251,191,36,0.22)',
                emerald: 'rgba(52,211,153,0.22)',
                rose: 'rgba(251,113,133,0.22)',
              };
              return (
                <div
                  key={`shared-sticky-${sticky.id}`}
                  onPointerDown={(e) => {
                    if ((e.target as HTMLElement).closest('button, textarea, input')) return;
                    const startX = e.clientX;
                    const startY = e.clientY;
                    const origX = sticky.x;
                    const origY = sticky.y;
                    let lastX = origX;
                    let lastY = origY;
                    setDraggingSharedSticky({ id: sticky.id, x: origX, y: origY });
                    const onMove = (ev: PointerEvent) => {
                      lastX = Math.max(16, Math.min(window.innerWidth - 260, origX + (ev.clientX - startX)));
                      lastY = Math.max(48, Math.min(window.innerHeight - 220, origY + (ev.clientY - startY)));
                      setDraggingSharedSticky({ id: sticky.id, x: lastX, y: lastY });
                    };
                    const onUp = () => {
                      window.removeEventListener('pointermove', onMove);
                      window.removeEventListener('pointerup', onUp);
                      setDraggingSharedSticky(null);
                      upsertSharedStickyNote({ ...sticky, x: lastX, y: lastY });
                    };
                    window.addEventListener('pointermove', onMove);
                    window.addEventListener('pointerup', onUp);
                  }}
                  style={{
                    position: 'absolute',
                    left: sx,
                    top: sy,
                    zIndex: isDraggingThis ? 48 : 18,
                    touchAction: 'none',
                    background: `linear-gradient(155deg, ${glowByColor[sticky.color]}, rgba(12,17,29,0.78))`,
                    backdropFilter: 'blur(24px) saturate(185%)',
                    boxShadow:
                      'inset 0 1px 0 rgba(255,255,255,0.22), 0 18px 40px -12px rgba(0,0,0,0.72)',
                  }}
                  className="pointer-events-auto w-60 rounded-2xl p-3 flex flex-col gap-2 text-white"
                >
                  <div className="flex items-center justify-between gap-2 cursor-grab active:cursor-grabbing">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <Icon name="Pin" size={12} fluent={false} className="text-white/75 shrink-0" />
                      <span className="text-[11px] font-semibold truncate text-white/95">
                        {sticky.title || (isJa ? '付箋メモ' : 'Sticky Note')}
                      </span>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={async (e) => {
                          e.stopPropagation();
                          if (sticky.noteId) {
                            openApp('notepad', { payload: { noteId: sticky.noteId } });
                          } else {
                            const created = await transferStickyToNewNote(sticky);
                            openApp('notepad', { payload: { noteId: created.id } });
                          }
                        }}
                        className="px-1.5 py-0.5 rounded-lg bg-white/12 hover:bg-white/25 text-[10px] font-medium flex items-center gap-1 transition cursor-pointer"
                        title={sticky.noteId ? (isJa ? '元のNoteを開く' : 'Open linked Note') : (isJa ? 'Noteへ転送' : 'Transfer to Note')}
                      >
                        <Icon name="PenTool" size={10} fluent={false} />
                        <span>{sticky.noteId ? 'Note' : isJa ? 'Noteへ転送' : 'To Note'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => removeSharedStickyNote(sticky.id)}
                        className="p-0.5 text-white/60 hover:text-rose-400 transition cursor-pointer"
                        title={isJa ? '付箋を閉じる' : 'Close sticky'}
                      >
                        <Icon name="X" size={12} fluent={false} />
                      </button>
                    </div>
                  </div>
                  {sticky.sketchThumb && (
                    <img
                      src={sticky.sketchThumb}
                      alt={sticky.title}
                      className="w-full h-24 object-cover rounded-xl bg-black/30"
                    />
                  )}
                  <textarea
                    value={sticky.text}
                    onChange={(e) => upsertSharedStickyNote({ ...sticky, text: e.target.value })}
                    rows={3}
                    className="w-full bg-transparent border-0 outline-none resize-none text-xs text-white/90 placeholder:text-white/40 leading-relaxed select-text"
                    placeholder={isJa ? '付箋メモを入力...' : 'Write sticky note...'}
                  />
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* Desktop Right-Click Context Menu */}
      <AnimatePresence>
        {contextMenu && (
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            transition={{ duration: 0.12 }}
            style={{ position: 'fixed', left: contextMenu.x, top: contextMenu.y, zIndex: 9999 }}
            onPointerDown={(e) => e.stopPropagation()}
            className={`liquid-glass-menu w-60 p-2 text-xs ${
              theme === 'light' ? 'text-slate-900' : 'text-white'
            }`}
          >
            {/* Quick Icon Size Selector */}
            <div className="px-2.5 py-1.5">
              <div className="text-[10px] font-semibold uppercase tracking-wider opacity-55 mb-1.5">
                {isJa ? 'アプリアイコンのサイズ' : 'Desktop Icon Size'}
              </div>
              <div className="grid grid-cols-3 gap-1">
                {(['small', 'medium', 'large'] as DesktopIconSize[]).map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => {
                      setDesktopIconSize(sz);
                    }}
                    className={`py-1 rounded-md text-[11px] font-medium border transition ${
                      desktopIconSize === sz
                        ? 'os-accent-soft border font-semibold'
                        : theme === 'light'
                        ? 'bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200'
                        : 'bg-white/5 border-white/10 text-white/75 hover:bg-white/10'
                    }`}
                  >
                    {isJa ? DESKTOP_ICON_SIZE_PRESETS[sz].labelJa : DESKTOP_ICON_SIZE_PRESETS[sz].label}
                  </button>
                ))}
              </div>
            </div>

            <div className={`my-1 border-t ${theme === 'light' ? 'border-slate-200' : 'border-white/10'}`} />

            <button
              type="button"
              onClick={() => {
                setGridSnapEnabled(!gridSnapEnabled);
              }}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-left transition ${
                theme === 'light' ? 'hover:bg-slate-100' : 'hover:bg-white/10'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Icon name="Grid3x3" size={14} className="os-accent-text" />
                <span>{isJa ? 'グリッドに自動スナップ' : 'Auto-Snap to Grid'}</span>
              </span>
              <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${gridSnapEnabled ? 'os-accent-soft' : 'opacity-45'}`}>
                {gridSnapEnabled ? 'ON' : 'OFF'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                resetDesktopIconPositions(false);
                setContextMenu(null);
              }}
              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-left transition ${
                theme === 'light' ? 'hover:bg-slate-100' : 'hover:bg-white/10'
              }`}
            >
              <Icon name="LayoutGrid" size={14} className="text-cyan-500" />
              <span>{isJa ? 'アイコンを規定位置に整列' : 'Reset Icon Positions'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                resetDesktopIconPositions(true);
                setContextMenu(null);
              }}
              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-left transition ${
                theme === 'light' ? 'hover:bg-slate-100' : 'hover:bg-white/10'
              }`}
            >
              <Icon name="Grid3x3" size={14} className="text-violet-500" />
              <span>{isJa ? '現在の位置をグリッドに揃える' : 'Align Icons to Grid'}</span>
            </button>
            <div className={`my-1 border-t ${theme === 'light' ? 'border-slate-200' : 'border-white/10'}`} />
            <button
              type="button"
              onClick={() => {
                addDeskNote();
                setContextMenu(null);
              }}
              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-left transition ${
                theme === 'light' ? 'hover:bg-slate-100' : 'hover:bg-white/10'
              }`}
            >
              <Icon name="FileText" size={14} className="text-amber-500" />
              <span>{isJa ? 'デスク付箋を追加' : 'Add Desktop Note'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                toggleTaskView();
                setContextMenu(null);
              }}
              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-left transition ${
                theme === 'light' ? 'hover:bg-slate-100' : 'hover:bg-white/10'
              }`}
            >
              <Icon name="Monitor" size={14} className="text-emerald-500" />
              <span>{isJa ? '仮想デスクトップ / タスクビュー' : 'Virtual Desktops / Task View'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                snapAllWindows5050();
                setContextMenu(null);
              }}
              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-left transition ${
                theme === 'light' ? 'hover:bg-slate-100' : 'hover:bg-white/10'
              }`}
            >
              <Icon name="Columns" size={14} className="text-sky-500" />
              <span>{isJa ? 'ウィンドウを左右に並べる' : 'Snap Windows Side by Side'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                const next = !showGlasiusWidget;
                setShowGlasiusWidget(next);
                localStorage.setItem('glassium_show_desktop_widget', next ? 'true' : 'false');
                setContextMenu(null);
              }}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-left transition ${
                theme === 'light' ? 'hover:bg-slate-100' : 'hover:bg-white/10'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Icon name="Clock" size={14} className="text-cyan-400" />
                <span>{isJa ? 'デスクトップ時計ウィジェット' : 'Desktop Clock Widget'}</span>
              </span>
              <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${showGlasiusWidget ? 'os-accent-soft' : 'opacity-45'}`}>
                {showGlasiusWidget ? 'ON' : 'OFF'}
              </span>
            </button>
            <div className={`my-1 border-t ${theme === 'light' ? 'border-slate-200' : 'border-white/10'}`} />
            <button
              type="button"
              onClick={() => {
                setSelectedCustomId(null);
                setWallpaper('dynamic-world');
                setContextMenu(null);
              }}
              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-left transition ${
                theme === 'light' ? 'hover:bg-slate-100' : 'hover:bg-white/10'
              }`}
            >
              <DesktopUniqueIcon id="desktop-live-world" size={15} />
              <span>{isJa ? '季節のライブ壁紙' : 'Dynamic World Wallpaper'}</span>
            </button>
            <div className={`my-1 border-t ${theme === 'light' ? 'border-slate-200' : 'border-white/10'}`} />
            <button
              type="button"
              onClick={() => {
                openApp('settings');
                setContextMenu(null);
              }}
              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-left transition ${
                theme === 'light' ? 'hover:bg-slate-100' : 'hover:bg-white/10'
              }`}
            >
              <Icon name="Settings" size={14} className="text-cyan-400" />
              <span>{isJa ? 'OS設定' : 'OS Settings'}</span>
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Signature GlasiusCard Spatial HUD */}
      {showGlasiusWidget && (
        <GlasiusCard
          onClose={() => {
            setShowGlasiusWidget(false);
            localStorage.setItem('glassium_show_desktop_widget', 'false');
          }}
        />
      )}

      {/* ========================================================
          ACTIVE FLOATING WINDOWS (Filtered by Current Virtual Desktop)
         ======================================================== */}
      {mountedWindows.map((win) => {
        const localizedTitle = getLocalizedAppTitle(win.appId, language, win.title);
        const isLightTheme = theme === 'light';
        return (
          <WindowErrorBoundary key={win.id} appTitle={localizedTitle} language={language} resetKey={win.zIndex}>
            <WindowFrame
              win={win}
              isHidden={Boolean(win.closed || win.minimized || ((win.desktopId || 'desk-1') !== activeDesktopId))}
            >
              <Suspense
                fallback={
                  <div
                    className={`flex h-full w-full flex-col gap-4 p-6 ${
                      isLightTheme ? 'bg-slate-50/90 text-slate-700' : 'bg-slate-950/75 text-white/70'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div
                        className={`h-9 w-9 rounded-xl flex items-center justify-center shrink-0 ${
                          isLightTheme ? 'bg-slate-200/90' : 'bg-white/10'
                        }`}
                      >
                        <Icon name={win.icon || win.appId} size={18} />
                      </div>
                      <div className="space-y-1.5 flex-1 max-w-xs">
                        <div className={`h-3 w-36 rounded-md animate-pulse ${isLightTheme ? 'bg-slate-200' : 'bg-white/12'}`} />
                        <div className={`h-2.5 w-24 rounded-md animate-pulse ${isLightTheme ? 'bg-slate-200/80' : 'bg-white/8'}`} />
                      </div>
                      <span className="text-[11px] opacity-60 whitespace-nowrap">
                        {isJa ? '読み込み中...' : 'Loading...'}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-3 flex-1 min-h-0">
                      <div className={`rounded-2xl animate-pulse ${isLightTheme ? 'bg-slate-200/75' : 'bg-white/[0.06]'}`} />
                      <div className={`col-span-2 rounded-2xl animate-pulse ${isLightTheme ? 'bg-slate-200/60' : 'bg-white/[0.05]'}`} />
                    </div>
                  </div>
                }
              >
                {win.appId && (['terminal','notepad','markdown','diff','wordcount','explorer','browser','settings','game','minesweeper','tictactoe','memory','typing','sudoku','appstore','calculator','unitconverter','bmi','expense','taskmanager','sysmon','sysinfo','calendar','kanban','habit','whiteboard','synth','drumpad','tuner','entertainment','weather','clock','pomodoro','worldclock','ai','studio','jsonformat','regex','base64','morse','passgen','retrocade','sonicstudio','glassexcel','glassppt','glassnote','tsxrunner','garageband','chat','glassblox'].includes(win.appId) || renderExtraApp(win.appId))
                  ? renderApp(win.appId, win.payload)
                  : <CustomAppView payload={win.payload as { url?: string; isCustomApp?: boolean; appInfo?: { url?: string; name?: string } }} language={language} />}
              </Suspense>
            </WindowFrame>
          </WindowErrorBoundary>
        );
      })}

      {/* ========================================================
          WINDOWS 11 TASK VIEW / VIRTUAL DESKTOPS OVERLAY ("デスク機能")
         ======================================================== */}
      <AnimatePresence>
        {taskViewOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={() => setTaskViewOpen(false)}
            style={{
              top: shellLayout.snapWorkArea.insets.top,
              right: shellLayout.snapWorkArea.insets.right,
              bottom: shellLayout.snapWorkArea.insets.bottom,
              left: shellLayout.snapWorkArea.insets.left,
            }}
            className="fixed z-[4900] bg-slate-950/70 backdrop-blur-2xl flex flex-col justify-between p-6 sm:p-10 select-none transition-[top,right,bottom,left] duration-200"
          >
            {/* Top Header */}
            <div
              onClick={(e) => e.stopPropagation()}
              className="flex items-center justify-between max-w-6xl w-full mx-auto"
            >
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-2xl bg-gradient-to-br from-fuchsia-500/30 via-violet-500/25 to-cyan-500/30 border border-white/15 flex items-center justify-center text-cyan-300 shadow-lg">
                  <Icon name="LayoutGrid" size={18} />
                </div>
                <div>
                  <h2 className="text-base font-bold text-white tracking-tight">
                    {isJa ? 'タスクビュー ＆ 仮想デスクトップ' : 'Task View & Virtual Desktops'}
                  </h2>
                  <p className="text-xs text-white/50">
                    {desktops.find((d) => d.id === activeDesktopId)?.name} —{' '}
                    {isJa
                      ? '実行中のウィンドウを管理・別のデスクへ移動できます'
                      : 'Manage running windows and move them across desktops'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setTaskViewOpen(false)}
                className="px-3.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-medium text-white flex items-center gap-1.5 transition"
              >
                <Icon name="X" size={14} />
                <span>{isJa ? '閉じる' : 'Close'}</span>
              </button>
            </div>

            {/* Center: Open Windows Grid on Current Desktop */}
            <div
              onClick={(e) => e.stopPropagation()}
              className="my-auto max-w-6xl w-full mx-auto py-6 overflow-y-auto max-h-[56vh]"
            >
              {activeDesktopWindows.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-16 text-center rounded-3xl bg-slate-900/45 border border-white/10 shadow-[inset_0_1px_1px_rgba(255,255,255,0.18)]">
                  <Icon name="Monitor" size={36} className="text-white/30 mb-3" />
                  <div className="text-sm font-semibold text-white/80">
                    {isJa ? 'このデスクトップで開いているウィンドウはありません' : 'No open windows on this desktop'}
                  </div>
                  <div className="text-xs text-white/45 mt-1">
                    {isJa
                      ? 'デスクトップアイコンまたは下のタスクバーからアプリを起動できます'
                      : 'Launch any app from the desktop or taskbar below'}
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {activeDesktopWindows.map((win) => (
                    <div
                      key={win.id}
                      onClick={() => {
                        restoreWindow(win.id);
                        setTaskViewOpen(false);
                      }}
                      className="group relative rounded-2xl bg-slate-900/65 hover:bg-slate-900/85 border border-white/15 hover:border-cyan-400/50 p-4 shadow-[inset_0_1px_1px_rgba(255,255,255,0.22),0_16px_40px_rgba(0,0,0,0.5)] cursor-pointer transition-all flex flex-col justify-between h-44"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Icon name={win.appId || win.icon} size={22} />
                          <span className="text-xs font-semibold text-white truncate">
                            {getLocalizedAppTitle(win.appId, language, win.title)}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            closeWindow(win.id);
                          }}
                          className="h-6 w-6 rounded-lg bg-white/10 hover:bg-rose-600 text-white/70 hover:text-white flex items-center justify-center transition"
                          title={isJa ? 'ウィンドウを閉じる' : 'Close window'}
                        >
                          <Icon name="X" size={13} />
                        </button>
                      </div>

                      <div className="my-auto flex items-center justify-center py-3 rounded-xl bg-black/30 border border-white/5">
                        <Icon name={win.appId || win.icon} size={42} />
                      </div>

                      {/* Move Window to Another Desktop */}
                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/10 text-[11px]">
                        <span className="text-white/45">
                          {win.minimized
                            ? isJa ? '最小化中' : 'Minimized'
                            : win.maximized
                            ? isJa ? '最大化中' : 'Maximized'
                            : isJa ? '表示中' : 'Active'}
                        </span>
                        {desktops.length > 1 && (
                          <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                            <span className="text-[10px] text-white/40 mr-1">{isJa ? '移動:' : 'Move:'}</span>
                            {desktops
                              .filter((d) => d.id !== activeDesktopId)
                              .map((d) => (
                                <button
                                  key={d.id}
                                  type="button"
                                  onClick={() => moveWindowToDesktop(win.id, d.id)}
                                  className="px-2 py-0.5 rounded-md bg-white/10 hover:bg-cyan-500/30 text-cyan-200 text-[10px] transition"
                                >
                                  {d.name}
                                </button>
                              ))}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Bottom: Virtual Desktops Bar */}
            <div
              onClick={(e) => e.stopPropagation()}
              className="max-w-6xl w-full mx-auto rounded-2xl bg-slate-900/75 backdrop-blur-2xl border border-white/15 p-3 shadow-[inset_0_1px_1px_rgba(255,255,255,0.22),0_20px_50px_rgba(0,0,0,0.6)] flex items-center gap-3 overflow-x-auto"
            >
              {desktops.map((desk) => {
                const isCurrent = desk.id === activeDesktopId;
                const count = windows.filter(
                  (w) => (!w.desktopId && desk.id === 'desk-1') || w.desktopId === desk.id
                ).length;
                return (
                  <div
                    key={desk.id}
                    onClick={() => switchDesktop(desk.id)}
                    className={`relative shrink-0 w-44 h-24 rounded-xl p-3 flex flex-col justify-between cursor-pointer transition-all border ${
                      isCurrent
                        ? 'bg-gradient-to-br from-fuchsia-500/25 via-violet-500/20 to-cyan-500/25 border-cyan-400/60 shadow-[0_0_20px_rgba(6,182,212,0.25)]'
                        : 'bg-white/5 hover:bg-white/10 border-white/10'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-white truncate">
                        {desk.name}
                      </span>
                      {desktops.length > 1 && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            removeDesktop(desk.id);
                          }}
                          className="h-5 w-5 rounded-md hover:bg-rose-500/80 text-white/50 hover:text-white flex items-center justify-center transition"
                          title={isJa ? 'このデスクトップを削除' : 'Remove this desktop'}
                        >
                          <Icon name="X" size={11} />
                        </button>
                      )}
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-white/60">
                      <span>{isJa ? `${count} 個のウィンドウ` : `${count} windows`}</span>
                      {isCurrent && (
                        <span className="px-1.5 py-0.5 rounded bg-cyan-400/20 text-cyan-300 text-[10px] font-medium">
                          {isJa ? '現在' : 'Current'}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}

              <button
                type="button"
                onClick={createDesktop}
                className="shrink-0 w-44 h-24 rounded-xl border border-dashed border-white/25 hover:border-cyan-400/60 bg-white/[0.03] hover:bg-white/[0.08] flex flex-col items-center justify-center gap-1.5 text-white/75 hover:text-white transition"
              >
                <div className="w-8 h-8 rounded-xl bg-white/10 flex items-center justify-center">
                  <Icon name="Plus" size={16} className="text-cyan-300" />
                </div>
                <span className="text-xs font-medium">{isJa ? '新しいデスクトップ' : 'New Desktop'}</span>
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Welcome Banner */}
      <AnimatePresence>
        {showWelcome && user && (
          <motion.div
            initial={{ opacity: 0, y: -40 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -40 }}
            transition={{ type: 'spring', stiffness: 300, damping: 25 }}
            onAnimationComplete={() => {
              setTimeout(() => setWelcome(false), 5000);
            }}
            className="liquid-glass-taskbar fixed top-4 left-1/2 -translate-x-1/2 z-[100] rounded-2xl px-6 py-3 flex items-center gap-3"
          >
            <Icon name="Sparkles" size={17} className="text-cyan-400" />
            <span className="text-sm text-white/90 font-medium">
              {isJa ? `おかえりなさい、${user.name}さん。` : `Welcome back, ${user.name}.`}
            </span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* What's New Release Notes Modal (GlassiumOS 6 U1 FIX 1 + U1 + FIX 2 + FIX 1 + OS 6 Highlights) */}
      <AnimatePresence>
        {showWhatsNewModal && !setupWizardOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[9999] bg-black/75 backdrop-blur-2xl flex items-center justify-center p-4 sm:p-6"
            onClick={() => {
              localStorage.setItem('glassium_v6.1_u1_fix1_whats_new_dismissed', 'true');
              setShowWhatsNewModal(false);
            }}
          >
            <motion.div
              initial={{ scale: 0.96, y: 12 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.96, y: 12 }}
              transition={{ duration: 0.18 }}
              onClick={(e) => e.stopPropagation()}
              style={{
                background: 'rgba(13, 19, 32, 0.88)',
                backdropFilter: 'blur(34px) saturate(190%)',
                boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.18), 0 32px 84px rgba(0,0,0,0.8)',
              }}
              className="w-full max-w-3xl max-h-[88vh] rounded-[28px] p-6 sm:p-8 flex flex-col gap-5 overflow-hidden relative text-white"
            >
              {/* Header */}
              <div className="flex items-center justify-between pb-4" style={{ boxShadow: 'inset 0 -1px 0 rgba(255,255,255,0.1)' }}>
                <div className="flex items-center gap-3">
                  <AppLogo size={32} />
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-lg sm:text-xl font-bold tracking-tight">
                        {isJa ? 'GlassiumOS 6 U1 FIX 1 ＆ 新機能' : 'GlassiumOS 6 U1 FIX 1 & Highlights'}
                      </h2>
                      <span
                        className="px-2.5 py-0.5 rounded-lg text-[10px] font-mono font-bold"
                        style={{
                          backgroundColor: `rgba(${resolvedAccentRgb}, 0.22)`,
                          color: resolvedAccentHex,
                          boxShadow: `inset 0 1px 0 rgba(255,255,255,0.16)`,
                        }}
                      >
                        OS 6 U1 FIX 1 · BUILD 631
                      </span>
                    </div>
                    <p className="text-xs text-white/60 font-mono mt-0.5">
                      GameHub 7-Source · Ruffle 0.8.0 Flash · GlassBlox Proxy/TGLSC · Inline SVG Icons
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => {
                    localStorage.setItem('glassium_v6.1_u1_fix1_whats_new_dismissed', 'true');
                    setShowWhatsNewModal(false);
                  }}
                  aria-label={isJa ? '閉じる' : 'Close'}
                  className="w-8 h-8 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center text-white/75 hover:text-white transition cursor-pointer"
                >
                  <Icon name="X" size={16} fluent={false} />
                </button>
              </div>

              {/* Release Notes Content List */}
              <div className="flex-1 overflow-y-auto pr-1 text-xs space-y-3">
                {/* SECTION 0: OS 6 U1 FIX 1 */}
                <div className="text-[10px] uppercase tracking-widest font-bold text-emerald-300/95 px-1">
                  {isJa ? 'OS 6 U1 FIX 1 新機能・修正内容' : 'NEW & FIXED IN OS 6 U1 FIX 1'}
                </div>

                {/* U1 FIX 1 - 1: GameHub 7-Source Unification & Real Artwork */}
                <div
                  className="p-4 rounded-2xl flex flex-col gap-2"
                  style={{
                    background: 'rgba(16,185,129,0.09)',
                    boxShadow: 'inset 0 1px 0 rgba(110,231,183,0.28)',
                  }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-emerald-300 text-sm flex items-center gap-2">
                      <Icon name="Gamepad2" size={16} fluent={false} />
                      <span>
                        {isJa
                          ? '【U1 FIX 1】GameHub 全7ソース統合・内蔵実画像97.9% ＆ Flash/Ruffle 0.8.0'
                          : 'U1 FIX 1 — GameHub 7-Source Unification, 97.9% Artwork & Ruffle 0.8.0'}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        localStorage.setItem('glassium_v6.1_u1_fix1_whats_new_dismissed', 'true');
                        setShowWhatsNewModal(false);
                        openApp('game');
                      }}
                      className="px-3 py-1 rounded-xl bg-emerald-400 text-slate-950 text-[11px] font-bold hover:brightness-110 transition cursor-pointer"
                    >
                      {isJa ? 'GameHub を開く →' : 'Open GameHub →'}
                    </button>
                  </div>
                  <p className="text-white/80 leading-relaxed">
                    {isJa
                      ? '全7ソースを統合（4,858 → 3,836 カード・642 グループ・最大6ミラー自動切替／手動選択）し、内蔵ゲームの実画像カバーを 93/95 (97.9%) まで拡充。さらにバージョン固定 jsDelivr CDN による Ruffle 0.8.0 隔離プレイヤーを追加し、検証済み直接 SWF 14 本を allow-same-origin 無効・Click-to-Play・HTML5 優先で遊べるようにしました。'
                      : 'Unified 7 game sources (4,858 → 3,836 cards, 642 groups, up to 6 mirrors with auto/manual failover) and reached 93/95 (97.9%) real artwork coverage for built-in titles. Added a lazy-loaded, version-pinned Ruffle 0.8.0 isolated sandbox player for 14 verified direct SWF games with Click-to-Play and HTML5-outranks-Flash rules.'}
                  </p>
                </div>

                {/* U1 FIX 1 - 2: GlassBlox Official Web Play Proxy & TGLSC Mode */}
                <div
                  className="p-4 rounded-2xl flex flex-col gap-2"
                  style={{
                    background: 'rgba(245,158,11,0.08)',
                    boxShadow: 'inset 0 1px 0 rgba(251,191,36,0.28)',
                  }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-amber-300 text-sm flex items-center gap-2">
                      <Icon name="ShieldCheck" size={16} fluent={false} />
                      <span>
                        {isJa
                          ? '【U1 FIX 1】GlassBlox Proxy 起動対応・TGLSC モード ＆ 暗号化セッション管理'
                          : 'U1 FIX 1 — GlassBlox Proxy Launch, TGLSC Mode & Encrypted Session Vault'}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        localStorage.setItem('glassium_v6.1_u1_fix1_whats_new_dismissed', 'true');
                        setShowWhatsNewModal(false);
                        openApp('glassblox');
                      }}
                      className="px-3 py-1 rounded-xl bg-amber-400 text-slate-950 text-[11px] font-bold hover:brightness-110 transition cursor-pointer"
                    >
                      {isJa ? 'GlassBlox を開く →' : 'Open GlassBlox →'}
                    </button>
                  </div>
                  <p className="text-white/80 leading-relaxed">
                    {isJa
                      ? '公式 Web Play を OS 内蔵 Proxy ブラウザ（Scramjet / Ultraviolet）経由で開く導線へ更新（従来の新規タブ起動も「直接開く」として保持）。また任意の TGLSC 隔離起動モード切替、利用規約グレーゾーン同意モーダル、メモリ既定 / AES-GCM 256bit 暗号化セッション管理と完全消去ボタンを追加しました。'
                      : 'Updated Official Web Play to launch via the built-in OS Proxy Browser (Scramjet / Ultraviolet) while keeping a Direct new-tab fallback. Added opt-in TGLSC isolated sandbox mode switching, a ToS gray-area consent modal, memory-default / AES-GCM 256-bit session vault controls, and one-click complete logout purge.'}
                  </p>
                </div>

                {/* U1 FIX 1 - 3: Material Symbols 3 Inline SVG Refresh & Stability */}
                <div
                  className="p-4 rounded-2xl flex flex-col gap-2"
                  style={{
                    background: 'rgba(56,189,248,0.08)',
                    boxShadow: 'inset 0 1px 0 rgba(125,211,252,0.28)',
                  }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-sky-300 text-sm flex items-center gap-2">
                      <Icon name="Sparkles" size={16} fluent={false} />
                      <span>
                        {isJa
                          ? '【U1 FIX 1】Material Symbols 3 インライン SVG 刷新 ＆ 安定性修正'
                          : 'U1 FIX 1 — Inline SVG Material Symbols & Stability Fixes'}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        localStorage.setItem('glassium_v6.1_u1_fix1_whats_new_dismissed', 'true');
                        setShowWhatsNewModal(false);
                        openApp('browser');
                      }}
                      className="px-3 py-1 rounded-xl bg-sky-400 text-slate-950 text-[11px] font-bold hover:brightness-110 transition cursor-pointer"
                    >
                      {isJa ? 'ブラウザを開く →' : 'Open Browser →'}
                    </button>
                  </div>
                  <p className="text-white/80 leading-relaxed">
                    {isJa
                      ? 'Browser（29件）および WindowFrame（1件）に残っていた生リガチャ文字列を src/os/materialSymbolMap.tsx 経由のインライン SVG へ全面置換し、不要な Google Fonts 読込を削除してオフライン時のテキスト漏れを完全にゼロ化。さらに LiveClipTrayModal の isSideDock 未定義エラーを修正し、プロジェクト全体の型・ビルド・Lint をエラー 0 件化しました。'
                      : 'Replaced all 30 remaining raw Material Symbols ligature spans (Browser & WindowFrame) with inline SVGs via src/os/materialSymbolMap.tsx and dropped the unused webfont link for zero offline text leaks. Also fixed the undefined isSideDock error in LiveClipTrayModal, reaching 0 TypeScript, build, and lint errors project-wide.'}
                  </p>
                </div>

                {/* SECTION 1: OS 6 U1 */}
                <div className="text-[10px] uppercase tracking-widest font-bold text-cyan-300/90 px-1 pt-2">
                  {isJa ? 'OS 6 U1 デスクトップ刷新・新機能' : 'NEW IN OS 6 U1 — DESKTOP REFRESH'}
                </div>

                {/* U1 - 1: GLSL Cloud / Fog Condensation Taskbar */}
                <div
                  className="p-4 rounded-2xl flex flex-col gap-2"
                  style={{
                    background: 'rgba(255,255,255,0.065)',
                    boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.16)',
                  }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-cyan-300 text-sm flex items-center gap-2">
                      <Icon name="Cloud" size={16} fluent={false} />
                      <span>{isJa ? '【OS 6 U1】GLSL クラウド / フォグ凝結タスクバー刷新' : 'OS 6 U1 — Volumetric GLSL Cloud / Fog Taskbar'}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        localStorage.setItem('glassium_v6.1_u1_fix1_whats_new_dismissed', 'true');
                        setShowWhatsNewModal(false);
                        openApp('settings');
                      }}
                      style={{ backgroundColor: resolvedAccentHex }}
                      className="px-3 py-1 rounded-xl text-slate-950 text-[11px] font-bold hover:brightness-110 transition cursor-pointer"
                    >
                      {isJa ? '個人用設定で試す →' : 'Try in Settings →'}
                    </button>
                  </div>
                  <p className="text-white/80 leading-relaxed">
                    {isJa
                      ? 'タスクバー特殊エフェクト「クラウド / フォグ」を GLSL Fragment Shader（フラクタル・ブラウン運動 FBM ノイズ＋メタボール融合）で抜本刷新。カーソルが上下左右の配置辺へ近づくと漂う霧と雲の渦が吸い寄せられるように凝結して立体タスクバーを形成し、離れると端から滑らかに霧散します。最大9個のピン留めアプリや検索・AI・ニュースウィジェットも凝結に合わせて浮かび上がります。'
                      : 'Rebuilt the Cloud / Fog taskbar special effect using a real-time GLSL Fragment Shader (FBM noise + metaball fusion). Moving the cursor near any configured edge draws drifting mist into a volumetric cloud taskbar with up to 9 pinned apps and Search/AI/News widgets, smoothly dissipating into smoke as you move away.'}
                  </p>
                </div>

                {/* U1 - 2: Glasispect UI 2: Material 13-Material WebGL Optical & Acoustic Engine */}
                <div
                  className="p-4 rounded-2xl flex flex-col gap-2"
                  style={{
                    background: 'rgba(255,255,255,0.065)',
                    boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.16)',
                  }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-fuchsia-300 text-sm flex items-center gap-2">
                      <Icon name="Sparkles" size={16} fluent={false} />
                      <span>{isJa ? '【OS 6 U1】Glasispect UI 2: Material — 13種 WebGL 光学シェーダー ＆ 素材サウンド' : 'OS 6 U1 — Glasispect UI 2: Material 13-Material WebGL Optics & Acoustics'}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        localStorage.setItem('glassium_v6.1_u1_fix1_whats_new_dismissed', 'true');
                        setShowWhatsNewModal(false);
                        openApp('settings');
                      }}
                      className="px-3 py-1 rounded-xl bg-fuchsia-500/25 hover:bg-fuchsia-500/40 text-fuchsia-200 text-[11px] font-bold transition cursor-pointer"
                    >
                      {isJa ? 'マテリアル設定へ →' : 'Material Settings →'}
                    </button>
                  </div>
                  <p className="text-white/80 leading-relaxed">
                    {isJa
                      ? '背景が透けるクリスタル透過と八角形面取りベベルを備えた Material 2 へ全面進化。単一共有 WebGL コンテキストで全ウィンドウ＋タスクバーに13種の物理マテリアル（宝石6種：ルビー・サファイア・エメラルド・アメジスト・ダイヤモンド・アンバーのボロノイ多面体ファセット・屈折率 n・RGB色収差プリズム・マウス連動十字スパークル、自然素材7種：鉄・革・石材・水・氷・葉・木）を描画し、0%〜100% 乱反射スライダーと Web Audio API 物理素材サウンドに連動します。'
                      : 'Upgraded Glasispect UI 2: Material to translucent crystal surfaces with octagonal bevel cuts. A single shared WebGL optical engine renders 13 physical materials (6 Voronoi gemstones with IOR, RGB prism dispersion & mouse-linked star sparkles + 7 natural materials: Steel, Leather, Basalt, Water, Ice, Leaf, Wood) across all windows and the taskbar, paired with a 0–100% diffuse light slider and synthesized Web Audio click/drag acoustics.'}
                  </p>
                </div>

                {/* U1 - 3: Glasispect UI 2: Glass Legibility & Settings Header Fix */}
                <div
                  className="p-4 rounded-2xl flex flex-col gap-2"
                  style={{
                    background: 'rgba(255,255,255,0.065)',
                    boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.16)',
                  }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-sky-300 text-sm flex items-center gap-2">
                      <Icon name="Layers" size={16} fluent={false} />
                      <span>{isJa ? '【OS 6 U1】Glasispect UI 2: Glass 視認性向上・上部歪み修正 ＆ 設定UI改善' : 'OS 6 U1 — Glass 2 Legibility, Rim-Only Refraction & Settings Header Fix'}</span>
                    </span>
                  </div>
                  <p className="text-white/80 leading-relaxed">
                    {isJa
                      ? 'Glass 2 ウィンドウに高視認スモークティントと精細な 1px 上端ハイライトを導入し、光学屈折フィルタを外周ベゼルのみへ限定することで上部タイトルバーの歪み（伸び）を解消。さらに設定アプリのスティッキーヘッダーを不透明ベースへ改善し、「←」戻るボタンとサブ画面タイトルの重なりバグを修正しました。'
                      : 'Enhanced Glass 2 readability with refined smoke tinting and crisp 1px top rim highlights, restricted optical distortion to outer edges to eliminate titlebar stretching artifacts, and fixed sticky Settings headers so back buttons never overlap sub-view titles.'}
                  </p>
                </div>

                {/* U1 - 4: Gen 1 Revival, Multi-OS Skins & Free Window Drag */}
                <div
                  className="p-4 rounded-2xl flex flex-col gap-2"
                  style={{
                    background: 'rgba(255,255,255,0.065)',
                    boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.16)',
                  }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-emerald-300 text-sm flex items-center gap-2">
                      <Icon name="Monitor" size={16} fluent={false} />
                      <span>{isJa ? '【OS 6 U1】初代 Glasispect UI 復活・マルチOSスキン刷新 ＆ ウィンドウ自由移動' : 'OS 6 U1 — Gen 1 Revival, Multi-OS Shell Refresh & Free Window Drag'}</span>
                    </span>
                  </div>
                  <p className="text-white/80 leading-relaxed">
                    {isJa
                      ? '初代 Glasispect UI のクラシックなタスクバー＆スタートメニューを復活させるとともに、Samsung DeX と ChromeOS を明確分離し、Windows 8/8.1 フラットタスクバーを追加。Windows 10/11・macOS・Ubuntu のシェル装飾と Z-index 階層を全モードで統一し、タスクバー・ドック背面への自由なウィンドウドラッグ（画面外消失防止付き）に対応しました。'
                      : 'Revived the classic Gen 1 Glasispect UI taskbar & Start Menu, separated Samsung DeX from ChromeOS, added Windows 8/8.1 flat shell styling, refined Windows 10/11, macOS, and Ubuntu chrome, unified Z-index layering across all shells, and enabled free window dragging behind taskbars/docks while preventing off-screen loss.'}
                  </p>
                </div>

                {/* SECTION 2: OS 6 FIX 2 */}
                <div className="text-[10px] uppercase tracking-widest font-bold text-white/45 px-1 pt-2">
                  {isJa ? 'OS 6 FIX 2 新機能・全面修正' : 'NEW & FIXED IN OS 6 FIX 2'}
                </div>

                {/* FIX 2 - 1: 9-Tier AI Fallback Chain & GenUI Separation */}
                <div
                  className="p-4 rounded-2xl flex flex-col gap-2"
                  style={{
                    background: 'rgba(255,255,255,0.055)',
                    boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.14)',
                  }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-cyan-300 text-sm flex items-center gap-2">
                      <Icon name="Bot" size={16} fluent={false} />
                      <span>{isJa ? '【OS 6 FIX 2】9段AIフォールバックチェーン ＆ GenUI分離・安全プレビュー' : 'OS 6 FIX 2 — 9-Tier AI Fallback Chain & Safe Preview'}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        localStorage.setItem('glassium_v6.1_u1_fix1_whats_new_dismissed', 'true');
                        setShowWhatsNewModal(false);
                        openApp('ai');
                      }}
                      style={{ backgroundColor: resolvedAccentHex }}
                      className="px-3 py-1 rounded-xl text-slate-950 text-[11px] font-bold hover:brightness-110 transition cursor-pointer"
                    >
                      {isJa ? 'AIアシスタントを開く →' : 'Open AI Assistant →'}
                    </button>
                  </div>
                  <p className="text-white/75 leading-relaxed">
                    {isJa
                      ? 'BYOK（OpenRouter含む）→ バックエンド Gemini → g4f / LLM7 / Pollinations / Kilo・OVH → OpenRouter共有枠 → Puter.js → Chrome Gemini Nano → WebLLM の9経路自動フォールバック（優先順変更・ON/OFF・手動モデル選択・8秒タイムアウト・SSEストリーミング・Think Level制御・日次Usage集計）を実装。GenUI はデフォルトOFF＋失敗時通常チャット自動切替へ改善し、HTML/SVG の隔離ライブプレビューも搭載しました。'
                      : 'Implemented a configurable 9-tier AI fallback chain (BYOK/OpenRouter, Backend Gemini, g4f, LLM7, Pollinations, Kilo/OVH, Shared OpenRouter, Puter.js, Chrome Gemini Nano, and WebLLM) with 8s timeout, SSE streaming, Think Level capability gating, manual model selector, daily Usage stats, automatic GenUI-to-chat fallback, and sandboxed HTML/SVG live preview.'}
                  </p>
                </div>

                {/* FIX 2 - 2: Security Hardening & GlassBlox Official Web Play */}
                <div
                  className="p-4 rounded-2xl flex flex-col gap-2"
                  style={{
                    background: 'rgba(255,255,255,0.055)',
                    boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.14)',
                  }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-emerald-300 text-sm flex items-center gap-2">
                      <Icon name="ShieldCheck" size={16} fluent={false} />
                      <span>{isJa ? '【OS 6 FIX 2】セキュリティ基盤強化 ＆ GlassBlox 公式 Web Play ランチャー刷新' : 'OS 6 FIX 2 — Security Hardening & GlassBlox Official Web Play'}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        localStorage.setItem('glassium_v6.1_u1_fix1_whats_new_dismissed', 'true');
                        setShowWhatsNewModal(false);
                        openApp('glassblox');
                      }}
                      className="px-3 py-1 rounded-xl bg-emerald-500/25 hover:bg-emerald-500/40 text-emerald-200 text-[11px] font-bold transition cursor-pointer"
                    >
                      {isJa ? 'GlassBlox を開く →' : 'Open GlassBlox →'}
                    </button>
                  </div>
                  <p className="text-white/75 leading-relaxed">
                    {isJa
                      ? '内蔵HTMLゲーム・AIプレビューの隔離サンドボックス化（allow-same-origin 除外）、ブラウザ postMessage の送信元オリジン厳密検証、PIN のソルト付き SHA-256 ハッシュ自動移行、バックエンドURL保存前の到達性テストを導入。GlassBlox は生 Cookie 入力・平文保存を完全撤去（起動時に既存データ自動消去）し、公式ゲーム検索から安全に公式 Web Play へ案内するランチャーへ刷新しました。'
                      : 'Hardened iframe sandboxes (no allow-same-origin), enforced strict browser postMessage origin validation, migrated PINs to salted SHA-256 hashes, added reachability checks before saving backend URLs, and rebuilt GlassBlox as a zero-cookie Official Web Play launcher with automatic cleanup of legacy sessions.'}
                  </p>
                </div>

                {/* FIX 2 - 3: Music, Lyrics, OS-Resident Cast & Entertainment */}
                <div
                  className="p-4 rounded-2xl flex flex-col gap-2"
                  style={{
                    background: 'rgba(255,255,255,0.055)',
                    boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.14)',
                  }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-rose-300 text-sm flex items-center gap-2">
                      <Icon name="Music" size={16} fluent={false} />
                      <span>{isJa ? '【OS 6 FIX 2】音楽（公式音源照合・OS常駐Cast）＆ エンタメ全面修正' : 'OS 6 FIX 2 — Music Official Matching, OS-Resident Cast & Entertainment'}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        localStorage.setItem('glassium_v6.1_u1_fix1_whats_new_dismissed', 'true');
                        setShowWhatsNewModal(false);
                        openApp('synth');
                      }}
                      className="px-3 py-1 rounded-xl bg-rose-500/25 hover:bg-rose-500/40 text-rose-200 text-[11px] font-bold transition cursor-pointer"
                    >
                      {isJa ? 'ミュージックを開く →' : 'Open Music →'}
                    </button>
                  </div>
                  <p className="text-white/75 leading-relaxed">
                    {isJa
                      ? '検索確定ID＋実尺照合（±4秒）＆カバー除外を全画面へ徹底し、同期/非同期歌詞の分離とシーク・プログレスバー跳びを解消。Cast を OS 常駐化して受信時の音楽自動起動・重複排除・ack 確認後停止に対応しました。エンタメは検索時のジャンル絞り込み切離し、Shorts 整理と YouTube 検索/URL 再生統一、再生エラー診断UIを実装しています。'
                      : 'Enforced exact track ID and duration matching (±4s) with cover filtering, separated synced vs unsynced lyrics, fixed seek/progress glitches, made Cast OS-resident with auto-launch and ack-verified handoff, and rebuilt Entertainment search, YouTube playback, and error diagnostics.'}
                  </p>
                </div>

                {/* FIX 2 - 4: Chat, GlassiumStudio GitHub Push & Standard Apps */}
                <div
                  className="p-4 rounded-2xl flex flex-col gap-2"
                  style={{
                    background: 'rgba(255,255,255,0.055)',
                    boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.14)',
                  }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-violet-300 text-sm flex items-center gap-2">
                      <Icon name="MessageSquare" size={16} fluent={false} />
                      <span>{isJa ? '【OS 6 FIX 2】チャット・GitHub実プッシュ ＆ 標準アプリ一括修正' : 'OS 6 FIX 2 — Chat Auth, Real GitHub Push & Core App Fixes'}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        localStorage.setItem('glassium_v6.1_u1_fix1_whats_new_dismissed', 'true');
                        setShowWhatsNewModal(false);
                        openApp('chat');
                      }}
                      className="px-3 py-1 rounded-xl bg-violet-500/25 hover:bg-violet-500/40 text-violet-200 text-[11px] font-bold transition cursor-pointer"
                    >
                      {isJa ? 'チャットを開く →' : 'Open Chat →'}
                    </button>
                  </div>
                  <p className="text-white/75 leading-relaxed">
                    {isJa
                      ? 'チャット専用ログイン（ポップアップ失敗時のリダイレクト移行・新規プロフィール作成・最新50件取得・送信失敗時入力保持）と、GlassiumStudio の GitHub Contents API 実プッシュ＋自動保存・ダウンロードを実装。さらに実 QR コード生成、ブラウザ世代管理・タブ履歴分離、ファイル管理のモバイル移動＆容量超過通知、GameHub 事前疎通チェック、天気ジオコーディング/24h統一、電卓背面入力遮断、お絵かき座標補正＆自動保存を一括修正しました。'
                      : 'Added dedicated Chat login with redirect fallback and latest-50 message sync, real GitHub Contents API push & auto-save in GlassiumStudio, scannable QR code generation, Browser history isolation, mobile File move & quota alerts, GameHub reachability checks, 24h Weather geocoding, Calculator background input guard, and Paint coordinate scaling + auto-save.'}
                  </p>
                </div>

                {/* FIX 2 - 5: Typography, Icons, Window/Mobile UX, Backend & Build Optimization */}
                <div
                  className="p-4 rounded-2xl flex flex-col gap-2"
                  style={{
                    background: 'rgba(255,255,255,0.055)',
                    boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.14)',
                  }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-amber-300 text-sm flex items-center gap-2">
                      <Icon name="Server" size={16} fluent={false} />
                      <span>{isJa ? '【OS 6 FIX 2】UI/モバイル操作性・バックエンド統一 ＆ ビルド最適化' : 'OS 6 FIX 2 — UI/Mobile UX, Unified Backend & Build Optimization'}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        localStorage.setItem('glassium_v6.1_u1_fix1_whats_new_dismissed', 'true');
                        setShowWhatsNewModal(false);
                        openApp('settings');
                      }}
                      className="px-3 py-1 rounded-xl bg-amber-500/25 hover:bg-amber-500/40 text-amber-200 text-[11px] font-bold transition cursor-pointer"
                    >
                      {isJa ? '設定を開く →' : 'Open Settings →'}
                    </button>
                  </div>
                  <p className="text-white/75 leading-relaxed">
                    {isJa
                      ? '未登録アイコンの生テキスト漏れ修復・和文フォント＆ラベル視認性向上、ウィンドウ移動クランプと最大化セーフエリア計算（トップバー/ドック除外）で電卓下段やドックの見切れを解消。旧バックエンドURLのバージョン付き自動リセット＆Service Worker厳格検証に加え、本番ビルドの軽量化・高速化とコンテナ起動安定化を実施しました。'
                      : 'Fixed broken icon names, improved Japanese typography & label contrast, added window drag clamping and work-area safe maximization, unified backend URL migration with strict Service Worker host validation, and optimized production bundle size and build speed.'}
                  </p>
                </div>

                {/* SECTION 2: OS 6 FIX 1 HIGHLIGHTS */}
                <div className="text-[10px] uppercase tracking-widest font-bold text-white/45 px-1 pt-2">
                  {isJa ? 'OS 6 FIX 1 アップデートハイライト' : 'OS 6 FIX 1 HIGHLIGHTS'}
                </div>

                {/* 1. GlassiumOS Game Hub */}
                <div
                  className="p-4 rounded-2xl flex flex-col gap-2"
                  style={{
                    background: 'rgba(255,255,255,0.04)',
                    boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.11)',
                  }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-cyan-300 text-sm flex items-center gap-2">
                      <Icon name="Gamepad2" size={16} fluent={false} />
                      <span>{isJa ? '【OS 6 FIX 1】GlassiumOS Game Hub ＆ 10バンドEQ / 立体音響' : 'OS 6 FIX 1 — GlassiumOS Game Hub & 10-Band EQ'}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        localStorage.setItem('glassium_v6.1_u1_fix1_whats_new_dismissed', 'true');
                        setShowWhatsNewModal(false);
                        openApp('game');
                      }}
                      className="px-3 py-1 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/35 text-cyan-200 text-[11px] font-bold transition cursor-pointer"
                    >
                      {isJa ? 'Game Hub を開く →' : 'Open Game Hub →'}
                    </button>
                  </div>
                  <p className="text-white/75 leading-relaxed">
                    {isJa
                      ? 'Liquid Glass デザインで刷新。3列無限スクロールマーキー、ホバー展開＆スクリーンショット付き詳細モーダル、曲線ライン型10バンドEQ（10プリセット＋カスタム保存）＆HRTF 3D立体音響・VC個別ミキサー、8種ウィジェット搭載のゲーム内オーバーレイ（録画・チャット・ミニブラウザ・ピン留め付箋）、Firebase 評価/お気に入り/履歴/セーブ同期を統合しました。'
                      : 'Rebuilt in Liquid Glass with a 3-column infinite marquee, hover-expand cards & detail modals, draggable cubic-Bézier 10-band EQ with HRTF 3D audio & VC mixer, an 8-widget in-game overlay, and Firebase cloud sync.'}
                  </p>
                </div>

                {/* 2. GlassiumOS Note */}
                <div
                  className="p-4 rounded-2xl flex flex-col gap-2"
                  style={{
                    background: 'rgba(255,255,255,0.04)',
                    boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.11)',
                  }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-violet-300 text-sm flex items-center gap-2">
                      <Icon name="PenTool" size={16} fluent={false} />
                      <span>{isJa ? '【OS 6 FIX 1】GlassiumOS Note — スマートシェイプ手書き ＆ 付箋双方向連携' : 'OS 6 FIX 1 — GlassiumOS Note & Smart Shape Ink'}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        localStorage.setItem('glassium_v6.1_u1_fix1_whats_new_dismissed', 'true');
                        setShowWhatsNewModal(false);
                        openApp('notepad');
                      }}
                      className="px-3 py-1 rounded-xl bg-violet-500/20 hover:bg-violet-500/35 text-violet-200 text-[11px] font-bold transition cursor-pointer"
                    >
                      {isJa ? 'Note を開く →' : 'Open Note →'}
                    </button>
                  </div>
                  <p className="text-white/75 leading-relaxed">
                    {isJa
                      ? 'ダッシュボード初期表示＆ハイブリッド編集へ進化。筆圧対応万年筆/蛍光ペン、円・四角・矢印・星を自動整形するスマートシェイプ（1ステップUndo対応）、投げ縄移動/拡縮、PDF・画像への直接注釈、音声メモ、AES-GCM パスワードロック、デスクトップ付箋との双方向転送に対応しました。'
                      : 'Upgraded with a Dashboard home, pressure-sensitive ink, automatic Smart Shape beautification (with 1-step Undo), lasso editing, PDF/image annotation, voice memos, AES-GCM password lock, and bidirectional desktop sticky sync.'}
                  </p>
                </div>

                {/* 3. GlassiumOS Files */}
                <div
                  className="p-4 rounded-2xl flex flex-col gap-2"
                  style={{
                    background: 'rgba(255,255,255,0.04)',
                    boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.11)',
                  }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-emerald-300 text-sm flex items-center gap-2">
                      <Icon name="FolderOpen" size={16} fluent={false} />
                      <span>{isJa ? '【OS 6 FIX 1】GlassiumOS Files — 開閉式サイドバードック ＆ アプリ直接連携' : 'OS 6 FIX 1 — GlassiumOS Files & Collapsible Dock'}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        localStorage.setItem('glassium_v6.1_u1_fix1_whats_new_dismissed', 'true');
                        setShowWhatsNewModal(false);
                        openApp('explorer');
                      }}
                      className="px-3 py-1 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/35 text-emerald-200 text-[11px] font-bold transition cursor-pointer"
                    >
                      {isJa ? 'Files を開く →' : 'Open Files →'}
                    </button>
                  </div>
                  <p className="text-white/75 leading-relaxed">
                    {isJa
                      ? 'フル幅⇔コンパクトに滑らか切替する Liquid Glass 垂直サイドバードック（フォルダタブ間ドラッグ移動・円形ストレージゲージ）を新搭載。4表示モード（リスト列幅調整・グリッド・ギャラリー・プレビュー）＆フォルダ別記憶、Spaceキー Quick Look、PDF/画像を Note へ・HTML/ZIP を Game Hub へ直接登録、一括リネーム＆Firebase/IndexedDB自動フォールバック同期に対応しました。'
                      : 'Features a collapsible Liquid Glass vertical Sidebar Dock with drag-and-drop folder tabs, 4 view modes with per-folder memory, Spacebar Quick Look, direct Note & Game Hub integration, inline Batch Rename, and hybrid Firebase/IndexedDB sync.'}
                  </p>
                </div>

                {/* SECTION 3: OS 6 MAJOR FEATURES */}
                <div className="text-[10px] uppercase tracking-widest font-bold text-white/45 px-1 pt-2">
                  {isJa ? 'GlassiumOS 6 メジャー新機能' : 'GLASSIUMOS 6 FLAGSHIP FEATURES'}
                </div>

                {/* 4. Glasispect UI 2 + Generative UI */}
                <div
                  className="p-4 rounded-2xl flex flex-col gap-2"
                  style={{
                    background: 'rgba(255,255,255,0.035)',
                    boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.10)',
                  }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-sky-300 text-sm flex items-center gap-2">
                      <Icon name="Sparkles" size={16} fluent={false} />
                      <span>{isJa ? '【OS 6】Glasispect UI 2（Glass / Material）＆ Glasispect UI: Generative' : 'OS 6 — Glasispect UI 2 & Glasispect UI: Generative'}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        localStorage.setItem('glassium_v6.1_u1_fix1_whats_new_dismissed', 'true');
                        setShowWhatsNewModal(false);
                        openApp('settings');
                      }}
                      className="px-3 py-1 rounded-xl bg-sky-500/20 hover:bg-sky-500/35 text-sky-200 text-[11px] font-bold transition cursor-pointer"
                    >
                      {isJa ? 'UIスタイルを変更 →' : 'Customize UI →'}
                    </button>
                  </div>
                  <p className="text-white/75 leading-relaxed">
                    {isJa
                      ? 'Three.js 3Dクリスタル起動、光学屈折＆Glass Lens対応の「Glasispect UI 2: Glass」、4辺スマート自動非表示ドックの「Glasispect UI 2: Material」に加え、初代 Glasispect UI ベースのジェネレーティブUIスタイル「Glasispect UI: Generative」を搭載しました。'
                      : 'Includes the Three.js 3D crystalline boot, Glasispect UI 2 (Glass & Material with 4-edge auto-hide dock), and Glasispect UI: Generative built upon the original Glasispect UI.'}
                  </p>
                </div>

                {/* 5. Physilyrics + Tidal Proxy Official Hi-Fi Audio */}
                <div
                  className="p-4 rounded-2xl flex flex-col gap-2"
                  style={{
                    background: 'rgba(255,255,255,0.035)',
                    boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.10)',
                  }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-rose-300 text-sm flex items-center gap-2">
                      <Icon name="Music" size={16} fluent={false} />
                      <span>{isJa ? '【OS 6】Glassium Physilyrics™ ＆ Tidal Proxy 公式Hi-Fi音源' : 'OS 6 — Glassium Physilyrics™ & Tidal Proxy Hi-Fi Audio'}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        localStorage.setItem('glassium_v6.1_u1_fix1_whats_new_dismissed', 'true');
                        setShowWhatsNewModal(false);
                        openApp('synth');
                      }}
                      className="px-3 py-1 rounded-xl bg-rose-500/20 hover:bg-rose-500/35 text-rose-200 text-[11px] font-bold transition cursor-pointer"
                    >
                      {isJa ? 'ミュージックを開く →' : 'Open Music →'}
                    </button>
                  </div>
                  <p className="text-white/75 leading-relaxed">
                    {isJa
                      ? '物理演出付き同期歌詞エンジン「Physilyrics™」と、複数公開ノード自動切替・カスタムURL対応・320kbps標準/FLACロスレス切替・Invidious/Piped自動フォールバックを備えた Tidal Proxy Hi-Fi 再生を搭載しました。'
                      : 'Delivers Physilyrics™ synchronized physics lyrics plus Tidal Proxy Hi-Fi streaming with automatic multi-node failover, custom URLs, 320kbps/FLAC switching, and Invidious/Piped fallback.'}
                  </p>
                </div>

                {/* 6. Stealth Launch + Hybrid AI + Cloud Sync */}
                <div
                  className="p-4 rounded-2xl flex flex-col gap-2"
                  style={{
                    background: 'rgba(255,255,255,0.035)',
                    boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.10)',
                  }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-amber-300 text-sm flex items-center gap-2">
                      <Icon name="ShieldCheck" size={16} fluent={false} />
                      <span>{isJa ? '【OS 6】ステルス起動・Hybrid AI ＆ Firebase/IndexedDB クラウド同期' : 'OS 6 — Stealth Launch, Hybrid AI & Cloud Sync'}</span>
                    </span>
                  </div>
                  <p className="text-white/75 leading-relaxed">
                    {isJa
                      ? 'about:blank / blob:// ステルス起動とタブ偽装、BYOK（OpenRouter/Groq/Gemini）＋Puter.js ハイブリッドAI、Firebase Auth・Firestore と IndexedDB 自動フォールバックによるシームレスなユーザーデータ同期を備えています。'
                      : 'Combines about:blank/blob:// Stealth Launch with Tab Cloaking, Hybrid BYOK + Puter.js AI, and seamless Firebase Auth/Firestore sync with automatic IndexedDB fallback.'}
                  </p>
                </div>
              </div>

              {/* Modal Footer */}
              <div className="pt-3 flex items-center justify-between" style={{ boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.1)' }}>
                <span className="text-[11px] text-white/50 font-mono">
                  GlassiumOS 6 U1 FIX 1 · v6.3.1
                </span>
                <button
                  onClick={() => {
                    localStorage.setItem('glassium_v6.1_u1_fix1_whats_new_dismissed', 'true');
                    setShowWhatsNewModal(false);
                  }}
                  style={{ backgroundColor: resolvedAccentHex }}
                  className="px-5 py-2 rounded-xl text-slate-950 font-black text-xs hover:brightness-110 transition cursor-pointer shadow-lg"
                >
                  {isJa ? 'GlassiumOS 6 U1 FIX 1 をはじめる' : 'Launch GlassiumOS 6 U1 FIX 1'}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ========================================================
          OS-LEVEL TOP FLOATING PILL / DOCK BAR
          Auto-reveals smoothly when moving the mouse cursor to the top edge
         ======================================================== */}
      {/* Dimmed Backdrop behind expanded Super Island */}
      <AnimatePresence>
        {isSuperIslandExpanded && (
          <motion.div
            key="super-island-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={() => {
              setMusicPillExpanded(false);
              setTimerPillExpanded(false);
              setIslandEventExpanded(false);
            }}
            className="fixed inset-0 z-[4490] backdrop-brightness-75 bg-black/15 transition-all"
          />
        )}
      </AnimatePresence>

      {/* Subtle Top Edge Sensor Indicator (hidden during OOBE & before 1.3s status reveal; clears top dock/bar) */}
      {!setupWizardOpen && startupStage === 'ready' && (
        <div
          onMouseEnter={() => setIsMouseNearTop(true)}
          style={{ top: shellLayout.snapWorkArea.insets.top }}
          className={`fixed left-1/2 -translate-x-1/2 z-[4499] h-3 w-48 flex items-start justify-center pt-1 cursor-pointer transition-[opacity,top] duration-300 ${
            isMouseNearTop || isHoveringTopBar || Boolean(dynamicIslandEvent) || islandEventExpanded
              ? 'opacity-0 pointer-events-none'
              : 'opacity-75 hover:opacity-100'
          }`}
          title={isJa ? 'マウスを上に移動してトップバーを表示' : 'Move cursor to top to reveal top bar'}
        >
          <div className="h-1 w-20 rounded-full bg-white/35 shadow-[0_0_10px_rgba(255,255,255,0.4)]" />
        </div>
      )}

      <div
        onMouseEnter={() => {
          if (topBarHideTimerRef.current) {
            window.clearTimeout(topBarHideTimerRef.current);
            topBarHideTimerRef.current = null;
          }
          setIsHoveringTopBar(true);
          setIsMouseNearTop(true);
        }}
        onMouseLeave={() => {
          setIsHoveringTopBar(false);
          setMusicPillExpanded(false);
          setTimerPillExpanded(false);
          setIslandEventExpanded(false);
        }}
        style={{ top: Math.max(10, shellLayout.snapWorkArea.insets.top + 8) }}
        className={`fixed left-1/2 -translate-x-1/2 z-[4500] flex flex-wrap items-start justify-center gap-2 max-w-[96vw] select-none transition-all duration-300 ease-out ${
          !setupWizardOpen &&
          startupStage === 'ready' &&
          (isMouseNearTop || isHoveringTopBar || Boolean(dynamicIslandEvent) || islandEventExpanded)
            ? 'translate-y-0 opacity-100 pointer-events-auto'
            : '-translate-y-16 opacity-0 pointer-events-none'
        }`}
      >
        {/* 0. SUPER ISLAND LIVE EVENT PILL (OTA Updates & OS System Events) */}
        <AnimatePresence>
          {dynamicIslandEvent && (
            <motion.div
              key="os-super-island-event-pill"
              initial={{ y: -45, opacity: 0, scale: 0.92 }}
              animate={{ y: 0, opacity: 1, scale: 1 }}
              exit={{ y: -40, opacity: 0, scale: 0.9 }}
              transition={{ type: 'spring', stiffness: 380, damping: 28 }}
              onMouseEnter={() => setIslandEventExpanded(true)}
              onMouseLeave={() => setIslandEventExpanded(false)}
              className="pointer-events-auto"
            >
              <div
                onClick={() => setIslandEventExpanded((v) => !v)}
                className="cursor-pointer px-4 py-1.5 rounded-3xl bg-slate-950/92 backdrop-blur-2xl border border-cyan-400/50 shadow-[0_12px_36px_rgba(6,182,212,0.3)] flex flex-col gap-2 text-white transition-all duration-300 max-w-[92vw]"
              >
                <div className="flex items-center gap-2.5">
                  <div className="w-6 h-6 rounded-full bg-cyan-500/20 border border-cyan-400/40 flex items-center justify-center shrink-0">
                    <Icon name={dynamicIslandEvent.icon || 'Sparkles'} size={13} className="text-cyan-300" />
                  </div>
                  <div className="min-w-0 flex flex-col">
                    <span className="text-xs font-bold text-white truncate max-w-[260px] sm:max-w-[360px]">
                      {dynamicIslandEvent.title}
                    </span>
                    {dynamicIslandEvent.subtitle && (
                      <span className="text-[10px] text-cyan-200/80 font-mono truncate max-w-[260px] sm:max-w-[360px]">
                        {dynamicIslandEvent.subtitle}
                      </span>
                    )}
                  </div>
                  {(dynamicIslandEvent.icon === 'Download' ||
                    dynamicIslandEvent.title.includes('アップデート') ||
                    dynamicIslandEvent.title.toLowerCase().includes('update')) && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setIslandEventExpanded(false);
                        openApp('settings');
                        window.setTimeout(() => {
                          window.dispatchEvent(new CustomEvent('glassium-open-system-update'));
                        }, 80);
                      }}
                      className="ml-1 px-2.5 py-1 rounded-full bg-cyan-400 hover:bg-cyan-300 text-slate-950 text-[10px] font-black whitespace-nowrap shrink-0 cursor-pointer transition"
                    >
                      {isJa ? '確認する' : 'View'}
                    </button>
                  )}
                </div>

                {islandEventExpanded && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="pt-2 border-t border-white/10 flex items-center justify-between gap-3 text-[11px]"
                  >
                    <span className="text-white/75">
                      {dynamicIslandEvent.icon === 'Download' ||
                      dynamicIslandEvent.title.includes('アップデート') ||
                      dynamicIslandEvent.title.toLowerCase().includes('update')
                        ? isJa
                          ? '設定の「システムアップデート」から最新版へ更新できます。'
                          : 'Open System Update in Settings to install the latest release.'
                        : dynamicIslandEvent.subtitle || 'Super Island'}
                    </span>
                    {(dynamicIslandEvent.icon === 'Download' ||
                      dynamicIslandEvent.title.includes('アップデート') ||
                      dynamicIslandEvent.title.toLowerCase().includes('update')) && (
                      <button
                        type="button"
                        onClick={() => {
                          setIslandEventExpanded(false);
                          openApp('settings');
                          window.setTimeout(() => {
                            window.dispatchEvent(new CustomEvent('glassium-open-system-update'));
                          }, 80);
                        }}
                        className="px-3 py-1 rounded-lg bg-cyan-500/25 hover:bg-cyan-500/40 border border-cyan-400/40 text-cyan-200 font-bold whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {isJa ? 'システムアップデートを開く →' : 'Open System Update →'}
                      </button>
                    )}
                  </div>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Quick Spotlight (Ctrl+K) & Window Tile Group Memory Trigger Pill */}
        <div
          style={{ background: 'var(--os-glass-taskbar-bg)', borderColor: 'var(--os-glass-border)' }}
          className="pointer-events-auto flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-slate-950/75 hover:bg-slate-950/85 backdrop-blur-2xl border border-white/15 hover:border-white/30 shadow-xl transition shrink-0 whitespace-nowrap"
        >
          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent('glassium-open-spotlight'))}
            className="flex items-center gap-1.5 text-[11px] font-bold text-white/85 hover:text-cyan-300 transition cursor-pointer px-1 whitespace-nowrap shrink-0"
            title={isJa ? '検索・コマンドパレット (⌘K)' : 'Open Spotlight Command Palette (⌘K)'}
          >
            <Icon name="Search" size={12} className="text-cyan-400 shrink-0" />
            <span className="hidden lg:inline">{isJa ? '検索・コマンド' : 'Search & Run'}</span>
            <span className="text-[9px] font-mono px-1 py-0.2 rounded bg-white/10 text-white/70 hidden sm:inline">
              ⌘K
            </span>
          </button>
          <span className="h-3.5 w-px bg-white/15 shrink-0" />
          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent('glassium-toggle-tile-manager'))}
            className="flex items-center gap-1 text-[11px] font-bold text-white/85 hover:text-violet-300 transition cursor-pointer px-1 whitespace-nowrap shrink-0"
            title={isJa ? 'タイル記憶（ウィンドウ配置グループ）' : 'Window Tile Groups'}
          >
            <Icon name="Columns" size={12} className="text-violet-400 shrink-0" />
            <span className="hidden lg:inline">{isJa ? 'タイル記憶' : 'Tile Groups'}</span>
          </button>
          {musicState && (pillDismissed || topMusicPillDismissed) && (
            <>
              <span className="h-3.5 w-px bg-white/15 shrink-0" />
              <button
                type="button"
                onClick={() => {
                  setPillDismissed(false);
                  setTopMusicPillDismissed(false);
                }}
                className="flex items-center gap-1 text-[11px] font-bold text-rose-300 hover:text-rose-200 transition cursor-pointer px-1 whitespace-nowrap shrink-0"
                title={isJa ? '非表示にした音楽ピルを再表示' : 'Restore Music Player Pill'}
              >
                <Icon name="Music" size={11} className="text-rose-400 shrink-0" />
                <span className="hidden md:inline">{isJa ? '音楽ピル復帰' : 'Restore Player'}</span>
              </button>
            </>
          )}
        </div>

        {/* 1. EXPANDABLE TOP TIMER PILL (#1) */}
        <AnimatePresence>
          {timerPillState &&
            !timerPillDismissed &&
            (timerPillState.running ||
              timerPillState.remaining < timerPillState.duration ||
              windows.some((w) => w.appId === 'clock')) && (
              <motion.div
                key="os-top-timer-pill"
                initial={{ y: -50, opacity: 0, scale: 0.92 }}
                animate={{ y: 0, opacity: 1, scale: 1 }}
                exit={{ y: -40, opacity: 0, scale: 0.9 }}
                transition={{ type: 'spring', stiffness: 380, damping: 28 }}
                onMouseEnter={() => setTimerPillExpanded(true)}
                onMouseLeave={() => setTimerPillExpanded(false)}
                className="pointer-events-auto"
              >
                <div
                  onClick={() => setTimerPillExpanded((v) => !v)}
                  className={`cursor-pointer px-4 py-1.5 rounded-3xl backdrop-blur-2xl border transition-all duration-300 flex flex-col gap-2 shadow-2xl ${
                    timerPillState.isLowTime && timerPillState.running
                      ? 'bg-rose-950/90 border-rose-400/65 clock-timer-low-card'
                      : timerPillState.running
                      ? 'bg-slate-950/88 border-cyan-400/50 shadow-[0_10px_30px_rgba(6,182,212,0.28)]'
                      : 'bg-slate-950/82 border-white/20 hover:border-white/35'
                  }`}
                  title={isJa ? 'ホバーまたはクリックでタイマー操作を展開' : 'Hover or click to expand timer controls'}
                >
                  <div className="flex items-center gap-3">
                    {/* Smooth Circular Progress Ring */}
                    <div
                      onClick={(e) => {
                        e.stopPropagation();
                        openApp('clock', { payload: { tab: 'timer' } });
                      }}
                      className="relative w-7 h-7 flex items-center justify-center shrink-0"
                      title={isJa ? '時計を開く' : 'Open Clock'}
                    >
                      <svg className="w-full h-full -rotate-90" viewBox="0 0 36 36">
                        <circle
                          cx="18"
                          cy="18"
                          r="14"
                          stroke="rgba(255,255,255,0.14)"
                          strokeWidth="3.2"
                          fill="transparent"
                        />
                        <circle
                          cx="18"
                          cy="18"
                          r="14"
                          stroke={timerPillState.isLowTime ? '#fb7185' : '#22d3ee'}
                          strokeWidth="3.2"
                          fill="transparent"
                          strokeDasharray="87.96"
                          strokeDashoffset={
                            87.96 - (87.96 * timerPillState.remainingPercent) / 100
                          }
                          strokeLinecap="round"
                          className={`clock-timer-progress-circle ${
                            timerPillState.running
                              ? timerPillState.isLowTime
                                ? 'is-low-time'
                                : 'is-running'
                              : ''
                          }`}
                        />
                      </svg>
                      <Icon
                        name="Clock"
                        size={12}
                        className={
                          timerPillState.isLowTime ? 'text-rose-300' : 'text-cyan-300'
                        }
                      />
                    </div>

                    {/* Countdown Readout */}
                    <div
                      onClick={(e) => {
                        e.stopPropagation();
                        openApp('clock', { payload: { tab: 'timer' } });
                      }}
                      className="flex items-center gap-2"
                    >
                      <span
                        className={`text-[10px] font-mono font-bold uppercase tracking-wider ${
                          timerPillState.isLowTime && timerPillState.running
                            ? 'text-rose-300 animate-pulse'
                            : 'text-cyan-300'
                        }`}
                      >
                        {isJa ? 'タイマー' : 'TIMER'}
                      </span>
                      <span
                        className={`text-sm sm:text-base font-black font-mono tabular-nums tracking-tight ${
                          timerPillState.isLowTime && timerPillState.running
                            ? 'text-rose-200'
                            : 'text-white'
                        }`}
                      >
                        {timerPillState.formatted}
                      </span>
                    </div>

                    {/* Quick Controls inside Top Pill */}
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="flex items-center gap-1 border-l border-white/15 pl-2.5"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          window.dispatchEvent(
                            new CustomEvent('glassium-timer-command', {
                              detail: { action: 'toggle' },
                            })
                          )
                        }
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-black transition cursor-pointer ${
                          timerPillState.running
                            ? 'bg-amber-400 text-slate-950 hover:bg-amber-300'
                            : timerPillState.isLowTime
                            ? 'bg-rose-500 text-white hover:bg-rose-400'
                            : 'bg-cyan-400 text-slate-950 hover:bg-cyan-300'
                        }`}
                      >
                        {timerPillState.running ? (isJa ? '一時停止' : 'Pause') : isJa ? '開始' : 'Start'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          window.dispatchEvent(
                            new CustomEvent('glassium-timer-command', {
                              detail: { action: 'add-seconds', seconds: 60 },
                            })
                          )
                        }
                        className="px-2 py-0.5 rounded-full bg-white/10 hover:bg-white/20 text-[10px] font-mono font-bold text-white/85 cursor-pointer"
                        title={isJa ? '1分追加' : 'Add 1 minute'}
                      >
                        +1m
                      </button>
                      <button
                        type="button"
                        onClick={() => setTimerPillDismissed(true)}
                        className="w-5 h-5 rounded-full hover:bg-white/15 text-white/50 hover:text-white flex items-center justify-center transition cursor-pointer"
                        title={isJa ? 'ピルを隠す' : 'Hide pill'}
                      >
                        <Icon name="X" size={11} />
                      </button>
                    </div>
                  </div>

                  {/* Hover/Click Expanded Timer Controls */}
                  {timerPillExpanded && (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="pt-1.5 border-t border-white/10 flex items-center justify-between gap-1.5 text-[10px]"
                    >
                      <div className="flex items-center gap-1">
                        {[
                          { label: '+30s', secs: 30 },
                          { label: '+1m', secs: 60 },
                          { label: '+5m', secs: 300 },
                        ].map((preset) => (
                          <button
                            key={preset.label}
                            type="button"
                            onClick={() =>
                              window.dispatchEvent(
                                new CustomEvent('glassium-timer-command', {
                                  detail: { action: 'add-seconds', seconds: preset.secs },
                                })
                              )
                            }
                            className="px-2 py-0.5 rounded-md bg-white/10 hover:bg-cyan-500/30 text-white font-mono font-bold cursor-pointer transition"
                          >
                            {preset.label}
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={() =>
                            window.dispatchEvent(
                              new CustomEvent('glassium-timer-command', {
                                detail: { action: 'reset' },
                              })
                            )
                          }
                          className="px-2 py-0.5 rounded-md bg-white/10 hover:bg-rose-500/30 text-white/80 hover:text-rose-200 font-bold cursor-pointer transition"
                        >
                          {isJa ? 'リセット' : 'Reset'}
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => openApp('clock', { payload: { tab: 'timer' } })}
                        className="px-2 py-0.5 rounded-md bg-cyan-500/20 hover:bg-cyan-500/35 text-cyan-200 font-bold cursor-pointer"
                      >
                        {isJa ? '時計を開く →' : 'Open Clock →'}
                      </button>
                    </div>
                  )}
                </div>
              </motion.div>
            )}
        </AnimatePresence>

        {/* 2. EXPANDABLE TOP MUSIC PILL (#1: Hover/Click Expansion with Seek, Volume, 2-Line Lyrics & Waveform) */}
        <AnimatePresence>
          {musicState &&
            !topMusicPillDismissed &&
            (musicState.isPlaying || windows.some((w) => w.appId === 'synth')) && (
              <motion.div
                key="os-top-music-pill"
                initial={{ y: -50, opacity: 0, scale: 0.92 }}
                animate={{ y: 0, opacity: 1, scale: 1 }}
                exit={{ y: -40, opacity: 0, scale: 0.9 }}
                transition={{ type: 'spring', stiffness: 380, damping: 28 }}
                onMouseEnter={() => setMusicPillExpanded(true)}
                onMouseLeave={() => setMusicPillExpanded(false)}
                className="pointer-events-auto"
              >
                <div
                  onClick={() => setMusicPillExpanded((v) => !v)}
                  style={{ background: 'var(--os-glass-taskbar-bg)', borderColor: 'var(--os-glass-border)' }}
                  className={`relative overflow-hidden cursor-pointer px-4 py-1.5 rounded-3xl backdrop-blur-2xl border transition-all duration-300 flex flex-col gap-2 shadow-2xl ${
                    musicState.isPlaying
                      ? 'bg-slate-950/80 border-white/25 shadow-[0_10px_32px_rgba(244,63,94,0.28)]'
                      : 'bg-slate-950/72 border-white/15 hover:border-white/30'
                  }`}
                  title={isJa ? 'ホバーまたはクリックでシークバー・音量・2行歌詞を展開' : 'Hover or click to expand scrubber, volume & lyrics'}
                >
                  {/* Subtle Artwork Ambient Glow Inside Top Pill */}
                  <div
                    className="pointer-events-none absolute inset-0 opacity-35 blur-xl transition-all duration-700"
                    style={{
                      background: `linear-gradient(90deg, ${
                        musicState.palette?.c1 || '#fa243c'
                      } 0%, ${musicState.palette?.c2 || '#8b5cf6'} 50%, ${
                        musicState.palette?.c3 || '#06b6d4'
                      } 100%)`,
                    }}
                  />

                  <div className="relative z-10 flex items-center gap-3">
                    {/* Smooth Circular Progress Ring + Album Artwork */}
                    <div
                      onClick={(e) => {
                        e.stopPropagation();
                        openApp('synth');
                      }}
                      className="relative w-8 h-8 flex items-center justify-center shrink-0"
                      title={isJa ? 'ミュージックを開く' : 'Open Music'}
                    >
                      <svg className="w-full h-full -rotate-90" viewBox="0 0 36 36">
                        <circle
                          cx="18"
                          cy="18"
                          r="15.5"
                          stroke="rgba(255,255,255,0.16)"
                          strokeWidth="2.8"
                          fill="transparent"
                        />
                        <circle
                          cx="18"
                          cy="18"
                          r="15.5"
                          stroke={musicState.palette?.c1 || resolvedAccentHex}
                          strokeWidth="2.8"
                          fill="transparent"
                          strokeDasharray="97.39"
                          strokeDashoffset={
                            97.39 -
                            (97.39 *
                              Math.min(
                                100,
                                ((musicState.currentTime || 0) /
                                  Math.max(1, musicState.duration || 210)) *
                                  100
                              )) /
                              100
                          }
                          strokeLinecap="round"
                          className="clock-timer-progress-circle is-running"
                        />
                      </svg>
                      <div className="absolute inset-[4px] rounded-full overflow-hidden bg-slate-800 flex items-center justify-center">
                        {musicState.artworkUrl ? (
                          <img
                            src={musicState.artworkUrl}
                            alt=""
                            className={`w-full h-full object-cover ${
                              musicState.isPlaying ? 'animate-[spin_12s_linear_infinite]' : ''
                            }`}
                          />
                        ) : (
                          <Icon name="Music" size={11} className="text-rose-300" />
                        )}
                      </div>
                    </div>

                    {/* Track Title, Artist & Synchronized Live Lyric Snippet */}
                    <div
                      onClick={(e) => {
                        e.stopPropagation();
                        openApp('synth');
                      }}
                      className="min-w-0 max-w-[175px] sm:max-w-[250px] flex flex-col justify-center"
                    >
                      <div className="flex items-center gap-1.5 truncate">
                        <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-rose-300 shrink-0">
                          {isJa ? '音楽' : 'MUSIC'}
                        </span>
                        <span className="text-xs font-extrabold text-white truncate">
                          {musicState.title || (isJa ? '再生中' : 'Now Playing')}
                        </span>
                        <span className="text-[10px] text-white/60 truncate">
                          · {musicState.artist || (isJa ? 'アーティスト' : 'Artist')}
                        </span>
                      </div>
                      {musicState.lyricLine ? (
                        <span className="text-[10px] text-white/90 font-semibold truncate inline-flex items-center gap-1">
                          <DesktopUniqueIcon id="desktop-lyric-ribbon" size={12} />
                          <span className="truncate">{musicState.lyricLine}</span>
                        </span>
                      ) : (
                        <span className="text-[10px] text-white/55 font-mono tabular-nums truncate">
                          {Math.floor((musicState.currentTime || 0) / 60)}:
                          {String(Math.floor((musicState.currentTime || 0) % 60)).padStart(2, '0')} /{' '}
                          {Math.floor((musicState.duration || 210) / 60)}:
                          {String(Math.floor((musicState.duration || 210) % 60)).padStart(2, '0')}
                        </span>
                      )}
                    </div>

                    {/* Animated Mini Equalizer Waveform Bars */}
                    <div className="hidden sm:flex items-end gap-0.5 h-3.5 px-1">
                      {[0, 1, 2, 3, 4].map((barIdx) => (
                        <span
                          key={barIdx}
                          style={{
                            height: musicState.isPlaying
                              ? `${35 + ((Math.floor((musicState.currentTime || 0) * 10) + barIdx * 3) % 65)}%`
                              : '25%',
                            backgroundColor: musicState.palette?.c1 || resolvedAccentHex,
                          }}
                          className="w-0.5 rounded-full transition-all duration-150"
                        />
                      ))}
                    </div>

                    {/* Quick Transport Controls inside Top Music Pill */}
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="flex items-center gap-1 border-l border-white/15 pl-2.5"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          window.dispatchEvent(
                            new CustomEvent('glassium-music-command', { detail: { action: 'prev' } })
                          )
                        }
                        className="w-6 h-6 rounded-full hover:bg-white/15 text-white/80 hover:text-white flex items-center justify-center transition cursor-pointer"
                        title={isJa ? '前の曲' : 'Previous'}
                        aria-label={isJa ? '前の曲' : 'Previous'}
                      >
                        <MaterialSymbol name="skip_previous" size={16} filled />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          window.dispatchEvent(
                            new CustomEvent('glassium-music-command', {
                              detail: { action: 'toggle-play' },
                            })
                          )
                        }
                        className="w-7 h-7 rounded-full bg-white text-slate-950 hover:bg-white/90 transition cursor-pointer flex items-center justify-center"
                        title={musicState.isPlaying ? (isJa ? '一時停止' : 'Pause') : isJa ? '再生' : 'Play'}
                        aria-label={musicState.isPlaying ? (isJa ? '一時停止' : 'Pause') : isJa ? '再生' : 'Play'}
                      >
                        <MaterialSymbol name={musicState.isPlaying ? 'pause' : 'play_arrow'} size={16} filled />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          window.dispatchEvent(
                            new CustomEvent('glassium-music-command', { detail: { action: 'next' } })
                          )
                        }
                        className="w-6 h-6 rounded-full hover:bg-white/15 text-white/80 hover:text-white flex items-center justify-center transition cursor-pointer"
                        title={isJa ? '次の曲' : 'Next'}
                        aria-label={isJa ? '次の曲' : 'Next'}
                      >
                        <MaterialSymbol name="skip_next" size={16} filled />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setTopMusicPillDismissed(true);
                          setMusicPillExpanded(false);
                        }}
                        className="w-5 h-5 rounded-full hover:bg-rose-500/40 text-white/50 hover:text-white flex items-center justify-center transition cursor-pointer"
                        title={isJa ? '音楽ピルを隠す' : 'Hide music pill'}
                        aria-label={isJa ? '音楽ピルを隠す' : 'Hide music pill'}
                      >
                        <MaterialSymbol name="close" size={12} />
                      </button>
                    </div>
                  </div>

                  {/* Expanded Top Music Pill Panel */}
                  {musicPillExpanded && (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="relative z-10 pt-2 border-t border-white/15 flex flex-col gap-2 min-w-[290px] sm:min-w-[360px]"
                    >
                      {/* 2-Line Synchronized Live Lyrics Display */}
                      <div className="px-2.5 py-1.5 rounded-xl bg-black/40 border border-white/10 space-y-0.5">
                        <div className="text-[11px] font-extrabold text-white truncate flex items-center gap-1.5">
                          <MaterialSymbol name="lyrics" size={13} className="text-rose-400 shrink-0" />
                          <span className="truncate">
                            {musicState.lyricLine
                              ? musicState.lyricLine
                              : `${musicState.title || (isJa ? '再生中' : 'Now Playing')} — ${musicState.artist || ''}`}
                          </span>
                        </div>
                        <div className="text-[10px] text-white/55 truncate">
                          {musicState.nextLyricLine || (isJa ? 'ライブ歌詞同期中' : 'Live lyrics synced')}
                        </div>
                      </div>

                      {/* Interactive Seek Bar */}
                      <div className="flex items-center gap-2 text-[10px] font-mono text-white/75">
                        <span className="w-8 text-right tabular-nums">
                          {Math.floor((musicState.currentTime || 0) / 60)}:
                          {String(Math.floor((musicState.currentTime || 0) % 60)).padStart(2, '0')}
                        </span>
                        <input
                          type="range"
                          min={0}
                          max={Math.max(1, Math.round(musicState.duration || 210))}
                          value={Math.round(musicState.currentTime || 0)}
                          onChange={(e) =>
                            window.dispatchEvent(
                              new CustomEvent('glassium-music-command', {
                                detail: { action: 'seek', time: Number(e.target.value) },
                              })
                            )
                          }
                          style={{ accentColor: musicState.palette?.c1 || resolvedAccentHex }}
                          className="flex-1 h-1.5 cursor-pointer"
                        />
                        <span className="w-8 tabular-nums">
                          {Math.floor((musicState.duration || 210) / 60)}:
                          {String(Math.floor((musicState.duration || 210) % 60)).padStart(2, '0')}
                        </span>
                      </div>

                      {/* Volume Slider & Quick Lyrics/Sing Shortcut */}
                      <div className="flex items-center justify-between gap-3 text-[10px]">
                        <div className="flex items-center gap-1.5 flex-1">
                          <MaterialSymbol name="volume_up" size={14} className="text-white/70" />
                          <input
                            type="range"
                            min={0}
                            max={1}
                            step={0.02}
                            value={musicState.volume ?? 0.8}
                            onChange={(e) =>
                              window.dispatchEvent(
                                new CustomEvent('glassium-music-command', {
                                  detail: { action: 'set-volume', volume: Number(e.target.value) },
                                })
                              )
                            }
                            style={{ accentColor: resolvedAccentHex }}
                            className="w-24 h-1 cursor-pointer"
                          />
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openApp('synth', { payload: { tab: 'lyrics' } })}
                            title={isJa ? '歌詞・カラオケを開く' : 'Open Lyrics & Sing'}
                            className="px-2 py-1 rounded-md bg-rose-500/25 hover:bg-rose-500/40 text-rose-200 font-bold cursor-pointer inline-flex items-center gap-1"
                          >
                            <MaterialSymbol name="lyrics" size={13} />
                            <span>{isJa ? '歌詞' : 'Lyrics'}</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </motion.div>
            )}
        </AnimatePresence>

        {/* 3. TOP WEATHER & PRECIPITATION ALERT PILL */}
        <AnimatePresence>
          {weatherPillState?.active && !weatherPillDismissed && (
            <motion.div
              key="os-top-weather-pill"
              initial={{ y: -45, opacity: 0, scale: 0.92 }}
              animate={{ y: 0, opacity: 1, scale: 1 }}
              exit={{ y: -35, opacity: 0, scale: 0.9 }}
              className="pointer-events-auto"
            >
              <div
                onClick={() => openApp('weather')}
                className="cursor-pointer px-3.5 py-1.5 rounded-full bg-slate-950/85 hover:bg-slate-950/95 backdrop-blur-2xl border border-sky-400/45 shadow-[0_8px_24px_rgba(56,189,248,0.22)] flex items-center gap-2 text-xs text-white transition"
                title={isJa ? 'クリックして天気・雨雲レーダーを開く' : 'Open Weather & Radar'}
              >
                <Icon name="CloudRain" size={13} className="text-sky-300 shrink-0" />
                <span className="text-[11px] font-bold text-sky-100 truncate max-w-[230px]">
                  {weatherPillState.alertMessage}
                </span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setWeatherPillDismissed(true);
                  }}
                  className="w-4 h-4 rounded-full hover:bg-white/15 text-white/50 hover:text-white flex items-center justify-center"
                  title={isJa ? '閉じる' : 'Close'}
                >
                  <Icon name="X" size={10} />
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* 4. TOP GARAGEBAND RECORDING / PLAYBACK PILL */}
        <AnimatePresence>
          {garageBandPillState &&
            !garageBandPillDismissed &&
            (garageBandPillState.isPlaying ||
              garageBandPillState.isRecording ||
              windows.some((w) => w.appId === 'garageband')) && (
              <motion.div
                key="os-top-garageband-pill"
                initial={{ y: -45, opacity: 0, scale: 0.92 }}
                animate={{ y: 0, opacity: 1, scale: 1 }}
                exit={{ y: -35, opacity: 0, scale: 0.9 }}
                className="pointer-events-auto"
              >
                <div
                  onClick={() => openApp('garageband')}
                  className={`cursor-pointer px-3.5 py-1.5 rounded-full backdrop-blur-2xl border flex items-center gap-2.5 text-xs text-white shadow-2xl transition ${
                    garageBandPillState.isRecording
                      ? 'bg-rose-950/90 border-rose-400/70 shadow-[0_8px_28px_rgba(244,63,94,0.35)]'
                      : 'bg-slate-950/85 border-amber-400/45'
                  }`}
                  title={isJa ? 'クリックして GarageBand スタジオを開く' : 'Open GarageBand Studio'}
                >
                  <span
                    className={`w-2.5 h-2.5 rounded-full ${
                      garageBandPillState.isRecording
                        ? 'bg-rose-500 animate-ping'
                        : garageBandPillState.isPlaying
                        ? 'bg-emerald-400 animate-pulse'
                        : 'bg-amber-400'
                    }`}
                  />
                  <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-amber-300">
                    {garageBandPillState.isRecording ? 'GB REC' : 'GARAGEBAND'}
                  </span>
                  <span className="text-[11px] font-bold text-white truncate max-w-[130px]">
                    {garageBandPillState.instrumentName} · {isJa ? `${garageBandPillState.currentBar}小節` : `Bar ${garageBandPillState.currentBar}`}
                  </span>
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="flex items-center gap-1 border-l border-white/15 pl-2"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        window.dispatchEvent(
                          new CustomEvent('glassium-garageband-command', {
                            detail: { action: 'toggle-play' },
                          })
                        )
                      }
                      className="px-2 py-0.5 rounded-full bg-white text-slate-950 text-[10px] font-black cursor-pointer"
                    >
                      {garageBandPillState.isPlaying ? (isJa ? '停止' : 'Stop') : isJa ? '再生' : 'Play'}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        window.dispatchEvent(
                          new CustomEvent('glassium-garageband-command', {
                            detail: { action: 'export-to-music' },
                          })
                        )
                      }
                      className="px-2 py-0.5 rounded-full bg-rose-500 hover:bg-rose-400 text-white text-[10px] font-bold cursor-pointer inline-flex items-center gap-1"
                      title={isJa ? '作成した曲をミュージックへ書き出し' : 'Export track to Music'}
                    >
                      <DesktopUniqueIcon id="desktop-export-track" size={12} />
                      <span>{isJa ? '音楽へ送る' : 'Send to Music'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setGarageBandPillDismissed(true)}
                      className="w-4 h-4 rounded-full hover:bg-white/15 text-white/50 hover:text-white flex items-center justify-center"
                    >
                      <Icon name="X" size={10} />
                    </button>
                  </div>
                </div>
              </motion.div>
            )}
        </AnimatePresence>
      </div>

      {/* ========================================================
          OS-LEVEL FLOATING BOTTOM DOCK MUSIC BAR
         ======================================================== */}
      <AnimatePresence>
        {musicState?.isPlaying && !pillDismissed && (
          <motion.div
            initial={{ y: 60, opacity: 0, scale: 0.94 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 50, opacity: 0, scale: 0.92 }}
            transition={{ type: 'spring', stiffness: 380, damping: 28 }}
            className="fixed left-1/2 z-[4200] max-w-[94vw] w-auto pointer-events-auto"
            style={{
              bottom: Math.max(16, shellLayout.snapWorkArea.insets.bottom + 12),
              transform: `translate3d(calc(-50% + ${desktopPillOffset.x}px), ${desktopPillOffset.y}px, 0)`,
              transition: isDraggingDesktopPill ? 'none' : 'bottom 200ms ease-out',
            }}
          >
            {desktopPillMinimized ? (
              <div
                onPointerDown={handleDesktopPillPointerDown}
                onPointerMove={handleDesktopPillPointerMove}
                onPointerUp={handleDesktopPillPointerUp}
                onPointerCancel={handleDesktopPillPointerUp}
                className="relative group px-3 py-1.5 rounded-2xl liquid-glass-music-dock liquid-glass-window overflow-hidden flex items-center gap-2.5 cursor-grab active:cursor-grabbing shadow-2xl"
                title={isJa ? 'ドラッグして移動 / 展開ボタンで元のサイズへ' : 'Drag to move / Expand'}
              >
                <MaterialSymbol name="drag_indicator" size={15} className="text-white/50 select-none" />
                <button
                  type="button"
                  data-no-dock-drag="true"
                  onClick={() => openApp('synth')}
                  className="w-7 h-7 rounded-lg overflow-hidden bg-slate-800 border border-white/25 shrink-0 flex items-center justify-center"
                >
                  {musicState.artworkUrl ? (
                    <img src={musicState.artworkUrl} alt="" className="w-full h-full object-cover" />
                  ) : (
                    <MaterialSymbol name="music_note" size={15} filled className="text-cyan-400" />
                  )}
                </button>
                <span className="text-xs font-bold text-white truncate max-w-[130px]">
                  {musicState.title || (isJa ? '再生中' : 'Playing')}
                </span>
                <button
                  type="button"
                  data-no-dock-drag="true"
                  onClick={() =>
                    window.dispatchEvent(
                      new CustomEvent('glassium-music-command', { detail: { action: 'toggle-play' } })
                    )
                  }
                  title={musicState.isPlaying ? (isJa ? '一時停止' : 'Pause') : isJa ? '再生' : 'Play'}
                  aria-label={musicState.isPlaying ? 'Pause' : 'Play'}
                  className="w-7 h-7 rounded-lg bg-white text-slate-950 flex items-center justify-center"
                >
                  <MaterialSymbol name={musicState.isPlaying ? 'pause' : 'play_arrow'} size={17} filled />
                </button>
                <button
                  type="button"
                  data-no-dock-drag="true"
                  onClick={() => setDesktopPillMinimized(false)}
                  className="w-6 h-6 rounded-lg bg-white/15 hover:bg-white/25 text-white flex items-center justify-center"
                  title={isJa ? '展開' : 'Expand'}
                  aria-label={isJa ? '展開' : 'Expand'}
                >
                  <MaterialSymbol name="open_in_full" size={13} />
                </button>
                <button
                  type="button"
                  data-no-dock-drag="true"
                  onClick={() => setPillDismissed(true)}
                  className="w-6 h-6 rounded-lg bg-white/10 hover:bg-rose-500/40 text-white/70 hover:text-white flex items-center justify-center"
                  title={isJa ? 'ピルを隠す' : 'Hide pill'}
                  aria-label={isJa ? 'ピルを隠す' : 'Hide pill'}
                >
                  <MaterialSymbol name="close" size={13} />
                </button>
              </div>
            ) : (
              <div
                onPointerDown={handleDesktopPillPointerDown}
                onPointerMove={handleDesktopPillPointerMove}
                onPointerUp={handleDesktopPillPointerUp}
                onPointerCancel={handleDesktopPillPointerUp}
                className="relative group px-4 py-2.5 rounded-2xl liquid-glass-music-dock liquid-glass-window overflow-hidden flex flex-col gap-1.5 transition cursor-grab active:cursor-grabbing"
              >
                {/* Real-Time Moving Artwork-Pattern Gradient Behind the Liquid Glass Dock */}
                <div className="absolute inset-0 pointer-events-none overflow-hidden z-0 opacity-70">
                  <div
                    className="absolute -inset-6 blur-2xl opacity-60 artwork-dock-underglow transition-all duration-1000"
                    style={{
                      background: `linear-gradient(125deg, ${
                        musicState.palette?.c1 || '#fa243c'
                      } 0%, ${musicState.palette?.c2 || '#8b5cf6'} 35%, ${
                        musicState.palette?.c3 || '#06b6d4'
                      } 70%, ${musicState.palette?.c4 || '#f59e0b'} 100%)`,
                    }}
                  />
                  {musicState.artworkUrl && (
                    <>
                      <img
                        src={musicState.artworkUrl}
                        alt=""
                        className="absolute -top-1/2 -left-1/4 w-[85%] h-[220%] object-cover blur-[32px] saturate-[2.4] opacity-45 artwork-fluid-orb-1"
                      />
                      <img
                        src={musicState.artworkUrl}
                        alt=""
                        className="absolute -bottom-1/2 -right-1/4 w-[85%] h-[220%] object-cover blur-[36px] saturate-[2.4] opacity-40 artwork-fluid-orb-2 mix-blend-screen"
                      />
                    </>
                  )}
                  <div className="absolute inset-0 bg-slate-950/45" />
                </div>

                <div className="relative z-10 flex items-center gap-3">
                  <span
                    className="text-white/45 select-none inline-flex items-center"
                    title={isJa ? 'ドラッグして移動' : 'Drag to move'}
                  >
                    <MaterialSymbol name="drag_indicator" size={16} />
                  </span>

                  {/* Artwork Thumbnail */}
                  <button
                    type="button"
                    data-no-dock-drag="true"
                    onClick={() => openApp('synth')}
                    title={isJa ? 'ミュージックを開く' : 'Open Music Player'}
                    className="relative z-10 w-10 h-10 rounded-xl overflow-hidden bg-slate-800 border border-white/25 shrink-0 shadow-[0_6px_16px_rgba(0,0,0,0.5)] group-hover:scale-105 transition flex items-center justify-center cursor-pointer"
                  >
                    {musicState.artworkUrl ? (
                      <img
                        src={musicState.artworkUrl}
                        alt={musicState.title || 'Track Artwork'}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <MaterialSymbol name="music_note" size={19} filled className="text-cyan-400" />
                    )}
                  </button>

                  {/* Title, Artist, & Realtime Synchronized Lyric Line */}
                  <div
                    data-no-dock-drag="true"
                    onClick={() => openApp('synth')}
                    className="relative z-10 min-w-0 max-w-[180px] sm:max-w-[290px] cursor-pointer flex flex-col justify-center"
                  >
                    <div className="flex items-center gap-1.5 truncate">
                      <span className="text-xs font-bold text-white tracking-tight truncate">
                        {musicState.title || (isJa ? '再生中の曲' : 'Playing Track')}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openApp('synth', { payload: { tab: 'artist' } });
                          setTimeout(() => {
                            window.dispatchEvent(
                              new CustomEvent('glassium-music-command', {
                                detail: {
                                  action: 'open-artist',
                                  artist: musicState.artist || 'YOASOBI',
                                },
                              })
                            );
                          }, 80);
                        }}
                        className="text-[11px] text-white/85 hover:text-[#fa243c] hover:underline truncate font-semibold"
                        title={isJa ? 'アーティストページを開く' : 'Open artist page'}
                      >
                        · {musicState.artist || (isJa ? 'アーティスト' : 'Artist')}
                      </button>
                    </div>
                    {musicState.lyricLine ? (
                      <span className="text-[10.5px] text-white/85 font-medium truncate flex items-center gap-1">
                        <MaterialSymbol name="lyrics" size={13} className="text-rose-400" />
                        <span className="truncate">{musicState.lyricLine}</span>
                      </span>
                    ) : (
                      <span className="text-[10.5px] text-white/50 truncate block">
                        {musicState.album || (isJa ? '高音質ストリーミング' : 'Lossless Hi-Fi Stream')}
                      </span>
                    )}
                  </div>

                  {/* Quick MV / Artist / Transport Buttons inside Liquid Glass Dock */}
                  <div
                    data-no-dock-drag="true"
                    className="relative z-10 flex items-center gap-1 shrink-0 border-l border-white/15 pl-2.5"
                  >
                    <button
                      type="button"
                      onClick={() => openApp('synth', { payload: { tab: 'mv' } })}
                      title={isJa ? 'MVを開く' : 'Open MV'}
                      aria-label={isJa ? 'MVを開く' : 'Open MV'}
                      className="hidden sm:flex w-7 h-7 rounded-lg items-center justify-center text-white/70 hover:text-white hover:bg-white/15 transition cursor-pointer"
                    >
                      <MaterialSymbol name="smart_display" size={17} />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        openApp('synth', { payload: { tab: 'artist' } });
                        setTimeout(() => {
                          window.dispatchEvent(
                            new CustomEvent('glassium-music-command', {
                              detail: {
                                action: 'open-artist',
                                artist: musicState.artist || 'YOASOBI',
                              },
                            })
                          );
                        }, 80);
                      }}
                      title={isJa ? 'アーティストページ' : 'Artist Page'}
                      aria-label={isJa ? 'アーティストページ' : 'Artist Page'}
                      className="hidden sm:flex w-7 h-7 rounded-lg items-center justify-center text-white/70 hover:text-white hover:bg-white/15 transition cursor-pointer"
                    >
                      <MaterialSymbol name="person" size={17} />
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        window.dispatchEvent(
                          new CustomEvent('glassium-music-command', { detail: { action: 'prev' } })
                        )
                      }
                      title={isJa ? '前の曲' : 'Previous'}
                      aria-label={isJa ? '前の曲' : 'Previous'}
                      className="w-8 h-8 rounded-xl flex items-center justify-center text-white/85 hover:text-white hover:bg-white/15 active:scale-90 transition cursor-pointer"
                    >
                      <MaterialSymbol name="skip_previous" size={20} filled />
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        window.dispatchEvent(
                          new CustomEvent('glassium-music-command', { detail: { action: 'toggle-play' } })
                        )
                      }
                      title={musicState.isPlaying ? (isJa ? '一時停止' : 'Pause') : isJa ? '再生' : 'Play'}
                      aria-label={musicState.isPlaying ? 'Pause' : 'Play'}
                      className="w-8 h-8 rounded-xl bg-white text-slate-950 flex items-center justify-center font-bold shadow-[0_6px_18px_rgba(255,255,255,0.3)] hover:scale-105 active:scale-95 transition cursor-pointer"
                    >
                      <MaterialSymbol name={musicState.isPlaying ? 'pause' : 'play_arrow'} size={20} filled />
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        window.dispatchEvent(
                          new CustomEvent('glassium-music-command', { detail: { action: 'next' } })
                        )
                      }
                      title={isJa ? '次の曲' : 'Next'}
                      aria-label={isJa ? '次の曲' : 'Next'}
                      className="w-8 h-8 rounded-xl flex items-center justify-center text-white/85 hover:text-white hover:bg-white/15 active:scale-90 transition cursor-pointer"
                    >
                      <MaterialSymbol name="skip_next" size={20} filled />
                    </button>

                    <button
                      type="button"
                      onClick={() => setDesktopPillMinimized(true)}
                      title={isJa ? 'ミニピルに最小化' : 'Minimize pill'}
                      aria-label={isJa ? 'ミニピルに最小化' : 'Minimize pill'}
                      className="ml-0.5 w-6 h-6 rounded-lg flex items-center justify-center text-white/65 hover:text-white hover:bg-white/15 transition cursor-pointer"
                    >
                      <MaterialSymbol name="close_fullscreen" size={15} />
                    </button>

                    <button
                      type="button"
                      onClick={() => setPillDismissed(true)}
                      title={isJa ? 'ドックを隠す' : 'Hide dock'}
                      aria-label={isJa ? 'ドックを隠す' : 'Hide dock'}
                      className="w-6 h-6 rounded-lg flex items-center justify-center text-white/50 hover:text-white hover:bg-white/15 transition cursor-pointer"
                    >
                      <MaterialSymbol name="close" size={15} />
                    </button>
                  </div>
                </div>

                {/* Liquid Glass Dock Progress Bar */}
                <div className="relative z-10 w-full h-1 rounded-full bg-white/15 overflow-hidden">
                  <div
                    className="h-full transition-all duration-150"
                    style={{
                      width: `${Math.min(
                        100,
                        ((musicState.currentTime || 0) / Math.max(1, musicState.duration || 210)) * 100
                      )}%`,
                      background: `linear-gradient(90deg, ${
                        musicState.palette?.c1 || '#fa243c'
                      }, ${musicState.palette?.c2 || '#a855f7'}, ${
                        musicState.palette?.c3 || '#06b6d4'
                      })`,
                    }}
                  />
                </div>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Desktop Shell Mode Taskbar (Hidden completely during OOBE; springs up at 0.5s during staged boot) */}
      {!setupWizardOpen &&
        ['windows', 'windows11', 'windows10', 'windows8', 'metro', 'dex', 'chromeos'].includes(shellMode) && (
          <motion.div
            key={`taskbar-stage-${startupSequenceId}`}
            initial={startupSequenceId > 0 ? { y: 76, opacity: 0 } : false}
            animate={
              startupStage === 'dock' || startupStage === 'icons' || startupStage === 'ready'
                ? { y: 0, opacity: 1 }
                : { y: 76, opacity: 0 }
            }
            transition={{ type: 'spring', stiffness: 320, damping: 26 }}
            style={startupStage === 'ready' ? { transform: 'none' } : undefined}
            className="fixed inset-0 pointer-events-none z-[600] [&>*]:pointer-events-auto"
          >
            <Taskbar onLock={lockSystem} />
          </motion.div>
        )}

      {/* Unified Global Start / Launcher UI for all 11 ShellModes */}
      {!setupWizardOpen && !locked && (
        <StartMenu
          open={startOpen}
          onClose={() => setStartOpen(false)}
          startPos={startMenuAnchor}
        />
      )}

      {/* Notification Center Overlay */}
      <NotificationCenter isOpen={notifCenterOpen} onClose={() => setNotifCenterOpen(false)} />

      {/* Lock screen overlay */}
      <LockScreen
        locked={locked}
        onUnlock={unlockSystem}
        expectedPassword={user?.password}
        expectedPin={user?.pin}
        onMigratePinHash={(hashedPin) => {
          if (user) setUser({ ...user, pin: hashedPin });
        }}
        onMigratePasswordHash={(hashedPassword) => {
          if (user) setUser({ ...user, password: hashedPassword });
        }}
        userName={user?.name}
        userEmail={user?.email}
        userAvatar={user?.avatar}
      />

      {/* Initial Setup Wizard (Pure Pitch-Black OOBE) */}
      <AnimatePresence>
        {setupWizardOpen && (
          <InitialSetupWizard
            initialUser={user}
            initialUiStyle={uiStyle}
            initialDesignEngine={designEngine}
            initialTheme={theme}
            initialAccent={accentColor}
            onComplete={handleOobeComplete}
            onCancel={
              localStorage.getItem('glassium_setup_completed') === 'true'
                ? () => setSetupWizardOpen(false)
                : undefined
            }
          />
        )}
      </AnimatePresence>

      {/* One-time non-blocking Lite Mode suggestion for existing users on low-spec / reduced-motion devices */}
      {!setupWizardOpen &&
        !locked &&
        !liteMode &&
        devicePerformance.recommendLite &&
        !litePromptDismissed && (
          <div
            role="status"
            style={{
              bottom: Math.max(16, shellLayout.snapWorkArea.insets.bottom + 14),
              right: Math.max(16, shellLayout.snapWorkArea.insets.right + 16),
            }}
            className={`fixed z-[8500] w-[min(340px,calc(100vw-2rem))] rounded-2xl border p-3.5 shadow-2xl transition-[bottom,right] duration-200 ${
              theme === 'light'
                ? 'bg-white/95 border-slate-300 text-slate-900'
                : 'bg-slate-950/95 border-emerald-400/35 text-white'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="space-y-1">
                <div className="flex items-center gap-1.5 text-xs font-bold">
                  <span className="inline-block h-2 w-2 rounded-full bg-emerald-400" />
                  <span>
                    {language === 'ja' ? 'Liteモードのご提案（省負荷）' : 'Try Lite Mode'}
                  </span>
                </div>
                <p
                  className={`text-[11px] leading-relaxed ${
                    theme === 'light' ? 'text-slate-600' : 'text-white/70'
                  }`}
                >
                  {language === 'ja' ? devicePerformance.summaryJa : devicePerformance.summaryEn}
                </p>
              </div>
              <button
                type="button"
                aria-label={language === 'ja' ? '閉じる' : 'Dismiss'}
                onClick={() => {
                  saveLiteModeDecision('standard');
                  setLitePromptDismissed(true);
                }}
                className={`p-1 rounded-lg transition cursor-pointer ${
                  theme === 'light'
                    ? 'text-slate-500 hover:bg-slate-200/70'
                    : 'text-white/60 hover:bg-white/10'
                }`}
              >
                <Icon name="X" size={14} fluent={false} />
              </button>
            </div>
            <div className="mt-3 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  saveLiteModeDecision('standard');
                  setLitePromptDismissed(true);
                }}
                className={`px-3 py-1.5 rounded-xl text-[11px] font-semibold transition cursor-pointer ${
                  theme === 'light'
                    ? 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                    : 'bg-white/10 hover:bg-white/15 text-white/80'
                }`}
              >
                {language === 'ja' ? '通常モードのまま' : 'Keep Standard'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setLiteMode(true);
                  setLitePromptDismissed(true);
                }}
                className="px-3.5 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-[11px] font-bold transition cursor-pointer"
              >
                {language === 'ja' ? 'Liteモードをオン' : 'Enable Lite Mode'}
              </button>
            </div>
          </div>
        )}

      {/* Glasispect UI: Generative Desktop Surface (1st-Gen Base + vercel-labs/json-render) */}
      {!setupWizardOpen && <GlasispectGenUIDesktopSurface />}

      {/* 【BETA】GlassiumOS 6 future: Glasispect UI 2: Material Mouse-Light Diffuse Reflection & Material Acoustics (disabled in Lite Mode) */}
      {!liteMode && <Glassium6MaterialLightOverlay />}

      {/* Spotlight Command Palette (Ctrl+K), Tile Group Memory & Always-on-Top PiP Video Player */}
      <DesktopOverlaySuite />
    </div>
  );
}
