import React, { Suspense, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useOS } from '../OSContext';
import { AppId, MOBILE_OS_MODES, MobileOSMode, WindowState, getLocalizedAppTitle } from '../types';
import { Icon } from '../Icon';
import { WALLPAPERS, WallpaperOrbs } from '../wallpapers';
import { Live2DWallpaper } from '../Live2DWallpaper';
import { SpaceWallpaper } from '../SpaceWallpaper';
import { DynamicWorldWallpaper } from '../DynamicWorldWallpaper';
import { LockScreen } from '../LockScreen';
import { MobileOOBE } from './MobileOOBE';

export interface MobileShellProps {
  renderApp: (appId: string, payload?: unknown) => React.ReactNode;
  musicState?: {
    isPlaying: boolean;
    title?: string;
    artist?: string;
    artworkUrl?: string;
  } | null;
}

interface MobileAppEntry {
  id: AppId;
  icon: string;
  accent: string;
  category: 'core' | 'media' | 'tools' | 'play';
}

const MOBILE_HOME_APPS: MobileAppEntry[] = [
  { id: 'ai', icon: 'Sparkles', accent: 'from-sky-500/85 to-indigo-600/90', category: 'core' },
  { id: 'browser', icon: 'Globe', accent: 'from-blue-500/85 to-cyan-500/90', category: 'core' },
  { id: 'synth', icon: 'Music', accent: 'from-rose-500/85 to-fuchsia-600/90', category: 'media' },
  { id: 'chat', icon: 'MessageSquare', accent: 'from-emerald-500/85 to-teal-600/90', category: 'core' },
  { id: 'explorer', icon: 'FolderOpen', accent: 'from-amber-500/85 to-orange-500/90', category: 'tools' },
  { id: 'notepad', icon: 'FileText', accent: 'from-yellow-500/85 to-amber-600/90', category: 'tools' },
  { id: 'calendar', icon: 'Calendar', accent: 'from-rose-500/85 to-red-600/90', category: 'tools' },
  { id: 'weather', icon: 'CloudSun', accent: 'from-sky-400/90 to-blue-600/90', category: 'core' },
  { id: 'clock', icon: 'Clock', accent: 'from-slate-700/90 to-slate-900/95', category: 'tools' },
  { id: 'calculator', icon: 'Calculator', accent: 'from-orange-500/85 to-amber-600/90', category: 'tools' },
  { id: 'entertainment', icon: 'Tv', accent: 'from-violet-500/85 to-purple-600/90', category: 'media' },
  { id: 'appstore', icon: 'Store', accent: 'from-cyan-500/85 to-blue-600/90', category: 'core' },
  { id: 'terminal', icon: 'SquareTerminal', accent: 'from-zinc-700/90 to-zinc-950/95', category: 'tools' },
  { id: 'game', icon: 'Gamepad2', accent: 'from-indigo-500/85 to-violet-600/90', category: 'play' },
  { id: 'glassblox', icon: 'glassblox', accent: 'from-blue-600/85 to-indigo-700/90', category: 'play' },
  { id: 'settings', icon: 'Settings', accent: 'from-slate-500/85 to-slate-700/90', category: 'core' },
];

const DOCK_APP_IDS: AppId[] = ['browser', 'ai', 'synth', 'settings'];

export const MobileShell: React.FC<MobileShellProps> = ({ renderApp, musicState }) => {
  const {
    windows,
    mountedWindows,
    openApp,
    focusWindow,
    closeWindow,
    minimizeWindow,
    restoreWindow,
    closeAllWindows,
    language,
    theme,
    setTheme,
    wallpaper,
    customWallpapers,
    selectedCustomId,
    nebulaPreset,
    liteMode,
    accentColor,
    resolvedAccentHex,
    resolvedAccentRgb,
    uiStyle,
    designEngine,
    user,
    setUser,
    locked,
    lockSystem,
    unlockSystem,
    mobileOsMode,
    setMobileOsMode,
    isRealMobileDevice,
    setMobilePreviewEnabled,
    mobileOobeOpen,
    setMobileOobeOpen,
    androidQuickSettings,
    toggleAndroidQuick,
    brightness,
    setBrightness,
    volume,
    setVolume,
    temperature,
    calendarTasks,
    notifications,
    clearNotifications,
    dismissNotification,
    dynamicIslandEvent,
    playSound,
  } = useOS();

  const isJa = language === 'ja';
  const [now, setNow] = useState<Date>(() => new Date());
  const [controlCenterOpen, setControlCenterOpen] = useState(false);
  const [notifShadeOpen, setNotifShadeOpen] = useState(false);
  const [recentsOpen, setRecentsOpen] = useState(false);
  const [appDrawerOpen, setAppDrawerOpen] = useState(false);
  const [drawerQuery, setDrawerQuery] = useState('');
  const [islandExpanded, setIslandExpanded] = useState(false);
  const [previewFrameMode, setPreviewFrameMode] = useState<'phone' | 'full'>('phone');

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 15000);
    return () => window.clearInterval(id);
  }, []);

  const timeStr = useMemo(
    () =>
      now.toLocaleTimeString(isJa ? 'ja-JP' : 'en-US', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }),
    [now, isJa]
  );

  const dateStr = useMemo(
    () =>
      now.toLocaleDateString(isJa ? 'ja-JP' : 'en-US', {
        month: 'short',
        day: 'numeric',
        weekday: 'short',
      }),
    [now, isJa]
  );

  const openWindows = useMemo(() => windows.filter((w) => !w.closed), [windows]);

  const activeWindow: WindowState | null = useMemo(() => {
    const visible = openWindows.filter((w) => !w.minimized);
    if (visible.length === 0) return null;
    return visible.reduce((top, cur) => (cur.zIndex > top.zIndex ? cur : top), visible[0]);
  }, [openWindows]);

  const customWallpaper = useMemo(
    () => customWallpapers.find((cw) => cw.id === selectedCustomId) || null,
    [customWallpapers, selectedCustomId]
  );

  const goHome = () => {
    playSound('click');
    setControlCenterOpen(false);
    setNotifShadeOpen(false);
    setRecentsOpen(false);
    setAppDrawerOpen(false);
    openWindows.forEach((w) => {
      if (!w.minimized) minimizeWindow(w.id);
    });
  };

  const handleLaunchApp = (appId: AppId) => {
    playSound('open');
    setControlCenterOpen(false);
    setNotifShadeOpen(false);
    setRecentsOpen(false);
    setAppDrawerOpen(false);
    const existing = openWindows.find((w) => w.appId === appId);
    if (existing) {
      if (existing.minimized) restoreWindow(existing.id);
      focusWindow(existing.id);
    } else {
      openApp(appId);
    }
  };

  const handleBackAction = () => {
    playSound('click');
    if (controlCenterOpen) {
      setControlCenterOpen(false);
      return;
    }
    if (notifShadeOpen) {
      setNotifShadeOpen(false);
      return;
    }
    if (recentsOpen) {
      setRecentsOpen(false);
      return;
    }
    if (appDrawerOpen) {
      setAppDrawerOpen(false);
      return;
    }
    if (activeWindow) {
      minimizeWindow(activeWindow.id);
    }
  };

  const filteredDrawerApps = useMemo(() => {
    const q = drawerQuery.trim().toLowerCase();
    if (!q) return MOBILE_HOME_APPS;
    return MOBILE_HOME_APPS.filter((entry) => {
      const localized = getLocalizedAppTitle(entry.id, language).toLowerCase();
      return localized.includes(q) || entry.id.toLowerCase().includes(q);
    });
  }, [drawerQuery, language]);

  const pendingTaskCount = useMemo(
    () => calendarTasks.filter((t) => !t.completed).length,
    [calendarTasks]
  );

  // Icon corner radius per OS mode
  const iconRadiusClass =
    mobileOsMode === 'android17'
      ? 'rounded-full'
      : mobileOsMode === 'hyperos3'
      ? 'rounded-[18px]'
      : mobileOsMode === 'ios26'
      ? 'rounded-[16px]'
      : 'rounded-[18px]';

  // Surface tint for active overlays per OS mode
  const sheetSurfaceClass =
    mobileOsMode === 'android17'
      ? 'bg-[#1a1826]/92 border border-violet-200/15 backdrop-blur-2xl'
      : mobileOsMode === 'hyperos3'
      ? 'bg-[#141720]/88 border border-white/15 backdrop-blur-3xl'
      : mobileOsMode === 'ios26'
      ? 'bg-slate-950/72 border border-white/22 backdrop-blur-3xl'
      : 'bg-slate-950/70 border border-cyan-200/20 backdrop-blur-3xl';

  const phoneViewportContent = (
    <div
      data-mobile-ui="true"
      data-mobile-os-mode={mobileOsMode}
      data-theme={theme}
      data-accent={accentColor}
      data-ui-style={uiStyle}
      data-design-engine={designEngine}
      style={
        {
          '--os-accent': resolvedAccentHex,
          '--os-accent-rgb': resolvedAccentRgb,
          filter: `brightness(${Math.max(0.45, Math.min(1.05, brightness / 100))})`,
        } as React.CSSProperties
      }
      className="mobile-os-root relative flex h-full w-full flex-col overflow-hidden bg-slate-950 text-white select-none font-sans"
    >
      {/* Live Wallpaper Layer */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{ background: (WALLPAPERS[wallpaper] ?? WALLPAPERS.live2d).style }}
      />
      {customWallpaper && (
        <div
          className="pointer-events-none absolute inset-0 bg-cover bg-center"
          style={{ backgroundImage: `url(${customWallpaper.dataUrl})` }}
        />
      )}
      {!customWallpaper && wallpaper === 'live2d' && <Live2DWallpaper lite={true} />}
      {!customWallpaper && wallpaper === 'space' && <SpaceWallpaper lite={true} preset={nebulaPreset} />}
      {!customWallpaper && wallpaper === 'dynamic-world' && <DynamicWorldWallpaper showControllerHud={false} />}
      {!customWallpaper && !liteMode && wallpaper !== 'live2d' && wallpaper !== 'space' && wallpaper !== 'dynamic-world' && (
        <WallpaperOrbs />
      )}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/25 via-transparent to-black/45" />

      {/* ================================================================
          STATUS BAR (Compact ~36px, adapts to all 4 Mobile OS Modes)
         ================================================================ */}
      <header
        className={`relative z-40 flex h-9 shrink-0 items-center justify-between px-4 text-[11px] font-semibold transition-colors ${
          activeWindow
            ? theme === 'light'
              ? 'bg-white/92 text-slate-900 border-b border-slate-200/80'
              : 'bg-slate-950/92 text-white border-b border-white/10'
            : 'text-white'
        }`}
      >
        {/* Left: Time / Notification Shade trigger (HyperOS split left) */}
        <button
          type="button"
          onClick={() => {
            playSound('click');
            setControlCenterOpen(false);
            setNotifShadeOpen((v) => !v);
          }}
          className="flex min-h-[36px] items-center gap-1.5 cursor-pointer tabular-nums"
          title={isJa ? '通知シェードを開く' : 'Open Notifications'}
        >
          <span>{timeStr}</span>
          {notifications.length > 0 && (
            <span className="text-[10px] opacity-75">· {notifications.length}</span>
          )}
        </button>

        {/* Center: iOS 26 Dynamic Island OR Active App Title */}
        {mobileOsMode === 'ios26' ? (
          <button
            type="button"
            onClick={() => {
              playSound('click');
              setIslandExpanded((v) => !v);
            }}
            className="flex items-center gap-1.5 rounded-full bg-black px-3 py-1 text-[10px] font-medium text-white border border-white/15 shadow-lg cursor-pointer max-w-[170px]"
          >
            {musicState?.isPlaying ? (
              <>
                <Icon name="Music" size={11} className="text-sky-400 shrink-0" />
                <span className="truncate">{musicState.title || (isJa ? '再生中' : 'Playing')}</span>
              </>
            ) : dynamicIslandEvent ? (
              <span className="truncate">{dynamicIslandEvent.title}</span>
            ) : activeWindow ? (
              <span className="truncate">{getLocalizedAppTitle(activeWindow.appId, language, activeWindow.title)}</span>
            ) : (
              <span className="h-1.5 w-8 rounded-full bg-white/25" />
            )}
          </button>
        ) : activeWindow ? (
          <div className="truncate max-w-[160px] text-[11px] font-semibold opacity-90">
            {getLocalizedAppTitle(activeWindow.appId, language, activeWindow.title)}
          </div>
        ) : (
          <div className="text-[10px] font-medium opacity-70">
            {mobileOsMode === 'android17'
              ? 'Android 17'
              : mobileOsMode === 'hyperos3'
              ? 'HyperOS 3'
              : 'Glassium Mobile'}
          </div>
        )}

        {/* Right: Quick Status + Control Center Trigger */}
        <button
          type="button"
          onClick={() => {
            playSound('click');
            setNotifShadeOpen(false);
            setControlCenterOpen((v) => !v);
          }}
          className="flex min-h-[36px] items-center gap-1.5 cursor-pointer"
          title={isJa ? 'コントロールセンター' : 'Control Center'}
        >
          <span className="text-[10px] font-bold opacity-85">5G</span>
          <Icon name="Wifi" size={12} className={androidQuickSettings.wifi ? 'opacity-95' : 'opacity-35'} />
          <div className="flex items-center gap-0.5 tabular-nums">
            <Icon name="BatteryCharging" size={13} className="text-emerald-400" />
          </div>
        </button>
      </header>

      {/* iOS 26 Expanded Dynamic Island Popover */}
      <AnimatePresence>
        {mobileOsMode === 'ios26' && islandExpanded && (
          <motion.div
            initial={{ opacity: 0, y: -12, scale: 0.92 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -12, scale: 0.92 }}
            transition={{ duration: 0.18 }}
            className="absolute left-3 right-3 top-10 z-50 rounded-[28px] bg-black/92 border border-white/20 p-4 text-white shadow-2xl backdrop-blur-2xl"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-sky-500/20 border border-sky-400/30 text-sky-300">
                  <Icon name={musicState?.isPlaying ? 'Music' : 'Sparkles'} size={20} />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-semibold truncate">
                    {musicState?.isPlaying
                      ? musicState.title || (isJa ? '音楽を再生中' : 'Now Playing')
                      : dynamicIslandEvent?.title || 'GlassiumOS 6 U1 FIX 1'}
                  </div>
                  <div className="text-[11px] text-white/60 truncate">
                    {musicState?.isPlaying
                      ? musicState.artist || 'Glassium Music'
                      : `${dateStr} · ${temperature}°C`}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {musicState?.isPlaying && (
                  <button
                    type="button"
                    onClick={() => {
                      window.dispatchEvent(
                        new CustomEvent('glassium-music-command', { detail: { action: 'toggle-play' } })
                      );
                    }}
                    className="flex h-10 w-10 items-center justify-center rounded-full bg-white/15 hover:bg-white/25 cursor-pointer"
                  >
                    <Icon name="Pause" size={16} />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setIslandExpanded(false)}
                  className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10 hover:bg-white/20 cursor-pointer"
                >
                  <Icon name="X" size={15} />
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ================================================================
          MAIN CONTENT AREA (Home Screen OR Full-Screen Active Mobile App)
         ================================================================ */}
      <main className="relative z-10 flex-1 min-h-0 overflow-hidden">
        {/* HOME SCREEN (Always underneath when no app is active) */}
        <div
          className={`flex h-full w-full flex-col justify-between px-4 pt-3 pb-3 overflow-y-auto transition-opacity duration-200 ${
            activeWindow ? 'opacity-0 pointer-events-none' : 'opacity-100'
          }`}
        >
          {/* Mode-Specific Top Hero Widget */}
          <div className="shrink-0 space-y-2.5">
            {mobileOsMode === 'hyperos3' ? (
              /* HyperOS 3 Alive Depth Clock Widget */
              <div className="px-1 pt-2 pb-1 text-center">
                <div className="text-[12px] font-medium text-white/80 tracking-wide">
                  {dateStr} · {temperature}°C
                </div>
                <div className="text-[56px] leading-none font-bold tracking-tight tabular-nums text-white drop-shadow-[0_8px_24px_rgba(0,0,0,0.45)]">
                  {timeStr}
                </div>
                <div className="mt-2 flex items-center justify-center gap-3 text-[11px] text-white/75">
                  <button
                    type="button"
                    onClick={() => handleLaunchApp('weather')}
                    className="cursor-pointer hover:text-white"
                  >
                    {isJa ? '天気を見る' : 'Weather'}
                  </button>
                  <span aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={() => handleLaunchApp('calendar')}
                    className="cursor-pointer hover:text-white"
                  >
                    {isJa ? `予定 ${pendingTaskCount}件` : `${pendingTaskCount} Tasks`}
                  </button>
                </div>
              </div>
            ) : mobileOsMode === 'android17' ? (
              /* Android 17 Material 3 Expressive At-a-Glance Header */
              <div className="px-1 pt-1 space-y-1">
                <div className="text-2xl font-bold tracking-tight text-white">
                  {dateStr}
                </div>
                <button
                  type="button"
                  onClick={() => handleLaunchApp('weather')}
                  className="flex items-center gap-2 text-xs text-white/85 cursor-pointer"
                >
                  <Icon name="CloudSun" size={16} className="text-amber-300" />
                  <span className="tabular-nums font-medium">{temperature}°C</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {pendingTaskCount > 0
                      ? isJa
                        ? `未完了タスク ${pendingTaskCount}件`
                        : `${pendingTaskCount} upcoming tasks`
                      : isJa
                      ? 'すべて完了しています'
                      : 'All caught up'}
                  </span>
                </button>
              </div>
            ) : mobileOsMode === 'ios26' ? (
              /* iOS 26 Liquid Glass Bento Widget Pair */
              <div className="grid grid-cols-2 gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => handleLaunchApp('weather')}
                  className="rounded-[24px] bg-white/14 backdrop-blur-2xl border border-white/25 p-3.5 text-left shadow-xl active:scale-[0.98] transition cursor-pointer"
                >
                  <div className="flex items-center justify-between text-[11px] text-white/75">
                    <span>{isJa ? '天気' : 'Weather'}</span>
                    <Icon name="CloudSun" size={16} className="text-amber-300" />
                  </div>
                  <div className="mt-1.5 text-3xl font-semibold tabular-nums text-white">{temperature}°</div>
                  <div className="mt-0.5 text-[11px] text-white/75 truncate">{dateStr}</div>
                </button>
                <button
                  type="button"
                  onClick={() => handleLaunchApp('ai')}
                  className="rounded-[24px] bg-white/14 backdrop-blur-2xl border border-white/25 p-3.5 text-left shadow-xl active:scale-[0.98] transition cursor-pointer"
                >
                  <div className="flex items-center justify-between text-[11px] text-white/75">
                    <span>{isJa ? 'AI アシスタント' : 'AI Assistant'}</span>
                    <Icon name="Sparkles" size={16} className="text-sky-300" />
                  </div>
                  <div className="mt-2 text-xs font-semibold leading-snug text-white">
                    {isJa ? 'すぐに質問・作成' : 'Ask or create anything'}
                  </div>
                  <div className="mt-1 text-[10px] text-white/65">Glasispect UI 2</div>
                </button>
              </div>
            ) : (
              /* Glassium Mobile: Glasispect UI 2 Translucent Glass Hero Card */
              <div className="rounded-[26px] bg-white/12 backdrop-blur-2xl border border-white/22 p-4 shadow-xl">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-[11px] font-medium text-white/75">{dateStr}</div>
                    <div className="text-4xl font-bold tracking-tight tabular-nums leading-tight mt-0.5">
                      {timeStr}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleLaunchApp('weather')}
                    className="flex flex-col items-end text-right cursor-pointer"
                  >
                    <Icon name="CloudSun" size={20} className="text-cyan-300" />
                    <span className="mt-1 text-base font-semibold tabular-nums">{temperature}°C</span>
                  </button>
                </div>
                <div className="mt-3 flex items-center justify-between gap-2 border-t border-white/12 pt-2.5 text-[11px] text-white/80">
                  <button
                    type="button"
                    onClick={() => handleLaunchApp('ai')}
                    className="flex items-center gap-1.5 font-medium text-cyan-200 hover:text-white cursor-pointer"
                  >
                    <Icon name="Sparkles" size={13} />
                    <span>{isJa ? 'AI に話しかける' : 'Open AI Assistant'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setControlCenterOpen(true)}
                    className="text-white/70 hover:text-white cursor-pointer"
                  >
                    {isJa ? 'クイック設定' : 'Controls'}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* 4-Column Home Screen App Icon Grid */}
          <div className="my-auto py-3 grid grid-cols-4 gap-x-2.5 gap-y-3.5">
            {MOBILE_HOME_APPS.slice(0, 12).map((entry) => {
              const label = getLocalizedAppTitle(entry.id, language);
              return (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => handleLaunchApp(entry.id)}
                  className="flex flex-col items-center gap-1.5 active:scale-90 transition-transform cursor-pointer"
                >
                  <div
                    className={`flex h-[54px] w-[54px] items-center justify-center bg-gradient-to-br ${entry.accent} ${iconRadiusClass} border border-white/25 shadow-[0_8px_20px_rgba(0,0,0,0.28)]`}
                  >
                    <Icon name={entry.icon} size={24} className="text-white" />
                  </div>
                  <span className="w-full truncate text-center text-[11px] font-medium text-white/95 drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]">
                    {label}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Bottom Home Controls (Android 17 Search Pill + Dock / All Apps Drawer Button) */}
          <div className="shrink-0 space-y-2.5 pb-1">
            {mobileOsMode === 'android17' && (
              <button
                type="button"
                onClick={() => setAppDrawerOpen(true)}
                className="flex h-12 w-full items-center justify-between rounded-full bg-[#242133]/88 border border-white/15 px-4 text-xs text-white/80 backdrop-blur-xl shadow-lg cursor-pointer"
              >
                <span className="flex items-center gap-2.5">
                  <Icon name="Search" size={16} className="text-violet-300" />
                  <span>{isJa ? 'アプリやWebを検索...' : 'Search apps or web...'}</span>
                </span>
                <Icon name="Sparkles" size={15} className="text-violet-300" />
              </button>
            )}

            {/* Floating Dock */}
            <div
              className={`flex items-center justify-around px-2.5 py-2 shadow-2xl ${
                mobileOsMode === 'android17'
                  ? 'rounded-[28px] bg-[#1e1b2c]/82 border border-white/12 backdrop-blur-2xl'
                  : mobileOsMode === 'ios26'
                  ? 'rounded-[30px] bg-white/16 border border-white/25 backdrop-blur-3xl'
                  : 'rounded-[28px] bg-white/14 border border-white/22 backdrop-blur-3xl'
              }`}
            >
              {DOCK_APP_IDS.map((appId) => {
                const entry = MOBILE_HOME_APPS.find((a) => a.id === appId)!;
                return (
                  <button
                    key={appId}
                    type="button"
                    onClick={() => handleLaunchApp(appId)}
                    title={getLocalizedAppTitle(appId, language)}
                    className={`flex h-12 w-12 items-center justify-center bg-gradient-to-br ${entry.accent} ${iconRadiusClass} border border-white/25 shadow-md active:scale-90 transition cursor-pointer`}
                  >
                    <Icon name={entry.icon} size={22} className="text-white" />
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => {
                  playSound('click');
                  setAppDrawerOpen(true);
                }}
                title={isJa ? 'すべてのアプリ' : 'All Apps'}
                className={`flex h-12 w-12 items-center justify-center bg-white/15 hover:bg-white/22 ${iconRadiusClass} border border-white/20 text-white active:scale-90 transition cursor-pointer`}
              >
                <Icon name="LayoutGrid" size={20} />
              </button>
            </div>
          </div>
        </div>

        {/* FULL-SCREEN ACTIVE MOBILE APPS HOST (Preserves mounted app state!) */}
        {mountedWindows.map((win) => {
          const isVisible = Boolean(activeWindow && activeWindow.id === win.id && !win.minimized && !win.closed);
          return (
            <div
              key={win.id}
              className={`mobile-app-surface absolute inset-0 z-20 flex flex-col overflow-hidden ${
                theme === 'light' ? 'bg-[#f6f7fb] text-slate-900' : 'bg-[#0b101b] text-slate-100'
              }`}
              style={{ display: isVisible ? 'flex' : 'none' }}
            >
              <Suspense
                fallback={
                  <div className="flex h-full w-full items-center justify-center text-xs opacity-65">
                    {isJa ? 'アプリを読み込み中...' : 'Loading app...'}
                  </div>
                }
              >
                <div className="h-full w-full min-h-0 min-w-0 overflow-hidden">
                  {renderApp(win.appId, win.payload)}
                </div>
              </Suspense>
            </div>
          );
        })}
      </main>

      {/* ================================================================
          BOTTOM NAVIGATION BAR (Compact 44px Thumb-Zone Navigation)
         ================================================================ */}
      <nav
        className={`relative z-40 flex h-11 shrink-0 items-center justify-around px-6 transition-colors ${
          activeWindow
            ? theme === 'light'
              ? 'bg-white/95 text-slate-800 border-t border-slate-200/80'
              : 'bg-slate-950/95 text-white border-t border-white/10'
            : 'bg-transparent text-white'
        }`}
      >
        {mobileOsMode === 'android17' ? (
          <>
            <button
              type="button"
              onClick={handleBackAction}
              className="flex h-11 w-14 items-center justify-center rounded-xl hover:bg-white/10 active:scale-90 transition cursor-pointer"
              aria-label={isJa ? '戻る' : 'Back'}
            >
              <Icon name="ChevronLeft" size={20} />
            </button>
            <button
              type="button"
              onClick={goHome}
              className="flex h-11 w-16 items-center justify-center rounded-xl hover:bg-white/10 active:scale-90 transition cursor-pointer"
              aria-label={isJa ? 'ホーム' : 'Home'}
            >
              <span className="h-3.5 w-3.5 rounded-full border-2 border-current" />
            </button>
            <button
              type="button"
              onClick={() => {
                playSound('click');
                setRecentsOpen((v) => !v);
              }}
              className="flex h-11 w-14 items-center justify-center rounded-xl hover:bg-white/10 active:scale-90 transition cursor-pointer"
              aria-label={isJa ? '最近のアプリ' : 'Recent Apps'}
            >
              <span className="h-3.5 w-3.5 rounded-[4px] border-2 border-current" />
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={handleBackAction}
              className="flex h-11 w-12 items-center justify-center rounded-xl opacity-75 hover:opacity-100 active:scale-90 transition cursor-pointer"
              aria-label={isJa ? '戻る' : 'Back'}
            >
              <Icon name="ChevronLeft" size={18} />
            </button>
            <button
              type="button"
              onClick={goHome}
              className="flex h-11 flex-1 max-w-[160px] items-center justify-center cursor-pointer group"
              aria-label={isJa ? 'ホームに戻る' : 'Home'}
            >
              <span className="h-[5px] w-28 rounded-full bg-current opacity-75 group-hover:opacity-100 transition" />
            </button>
            <button
              type="button"
              onClick={() => {
                playSound('click');
                setRecentsOpen((v) => !v);
              }}
              className="flex h-11 w-12 items-center justify-center rounded-xl opacity-75 hover:opacity-100 active:scale-90 transition cursor-pointer"
              aria-label={isJa ? 'アプリ切替' : 'App Switcher'}
            >
              <Icon name="Layers" size={16} />
            </button>
          </>
        )}
      </nav>

      {/* ================================================================
          ALL APPS DRAWER / APP LIBRARY SHEET
         ================================================================ */}
      <AnimatePresence>
        {appDrawerOpen && (
          <motion.div
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ type: 'spring', stiffness: 360, damping: 34 }}
            className={`absolute inset-x-0 bottom-0 top-9 z-50 flex flex-col rounded-t-[28px] p-4 text-white shadow-2xl ${sheetSurfaceClass}`}
          >
            <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-white/30" />
            <div className="flex items-center gap-2 mb-3">
              <div className="flex flex-1 items-center gap-2 rounded-2xl bg-white/10 border border-white/15 px-3 h-11">
                <Icon name="Search" size={16} className="text-white/60 shrink-0" />
                <input
                  type="text"
                  value={drawerQuery}
                  onChange={(e) => setDrawerQuery(e.target.value)}
                  placeholder={isJa ? 'アプリを検索...' : 'Search apps...'}
                  className="w-full bg-transparent text-sm text-white placeholder:text-white/45 outline-none"
                />
              </div>
              <button
                type="button"
                onClick={() => setAppDrawerOpen(false)}
                className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white/10 hover:bg-white/20 cursor-pointer shrink-0"
              >
                <Icon name="X" size={18} />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto grid grid-cols-4 gap-x-2.5 gap-y-4 content-start py-1">
              {filteredDrawerApps.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => handleLaunchApp(entry.id)}
                  className="flex flex-col items-center gap-1.5 active:scale-90 transition cursor-pointer"
                >
                  <div
                    className={`flex h-13 w-13 items-center justify-center bg-gradient-to-br ${entry.accent} ${iconRadiusClass} border border-white/20 shadow-md`}
                    style={{ width: 52, height: 52 }}
                  >
                    <Icon name={entry.icon} size={23} className="text-white" />
                  </div>
                  <span className="w-full truncate text-center text-[11px] font-medium text-white/90">
                    {getLocalizedAppTitle(entry.id, language)}
                  </span>
                </button>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ================================================================
          CONTROL CENTER / QUICK SETTINGS SHEET
         ================================================================ */}
      <AnimatePresence>
        {controlCenterOpen && (
          <motion.div
            initial={{ opacity: 0, y: -24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -24 }}
            transition={{ duration: 0.2 }}
            className={`absolute inset-x-2.5 top-10 z-50 max-h-[82%] overflow-y-auto rounded-[28px] p-4 text-white shadow-2xl ${sheetSurfaceClass}`}
          >
            <div className="flex items-center justify-between mb-3">
              <div className="text-xs font-semibold text-white/80">
                {mobileOsMode === 'android17'
                  ? isJa
                    ? 'クイック設定'
                    : 'Quick Settings'
                  : isJa
                  ? 'コントロールセンター'
                  : 'Control Center'}
              </div>
              <button
                type="button"
                onClick={() => setControlCenterOpen(false)}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 hover:bg-white/20 cursor-pointer"
              >
                <Icon name="X" size={15} />
              </button>
            </div>

            {/* Quick Toggle Tiles */}
            <div className="grid grid-cols-2 gap-2.5 mb-3">
              {[
                { key: 'wifi' as const, icon: 'Wifi', label: 'Wi-Fi', activeBg: 'bg-sky-500 text-white' },
                { key: 'bluetooth' as const, icon: 'Bluetooth', label: 'Bluetooth', activeBg: 'bg-blue-500 text-white' },
                {
                  key: 'doNotDisturb' as const,
                  icon: 'Moon',
                  label: isJa ? 'おやすみモード' : 'Do Not Disturb',
                  activeBg: 'bg-indigo-500 text-white',
                },
                {
                  key: 'flashlight' as const,
                  icon: 'Flashlight',
                  label: isJa ? 'ライト' : 'Flashlight',
                  activeBg: 'bg-amber-500 text-slate-950',
                },
              ].map((tile) => {
                const active = androidQuickSettings[tile.key];
                return (
                  <button
                    key={tile.key}
                    type="button"
                    onClick={() => {
                      playSound('click');
                      toggleAndroidQuick(tile.key);
                    }}
                    className={`flex min-h-[52px] items-center gap-2.5 rounded-2xl px-3.5 py-2.5 text-left text-xs font-semibold transition cursor-pointer ${
                      active ? tile.activeBg : 'bg-white/10 text-white/80 hover:bg-white/15'
                    }`}
                  >
                    <Icon name={tile.icon} size={17} className="shrink-0" />
                    <span className="truncate">{tile.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Sliders: Brightness & Volume */}
            <div className="space-y-2.5 rounded-2xl bg-white/8 border border-white/10 p-3 mb-3">
              <div className="flex items-center gap-2.5">
                <Icon name="Sun" size={15} className="text-amber-300 shrink-0" />
                <input
                  type="range"
                  min={45}
                  max={100}
                  value={brightness}
                  onChange={(e) => setBrightness(Number(e.target.value))}
                  className="flex-1 accent-sky-400 cursor-pointer"
                  aria-label={isJa ? '明るさ' : 'Brightness'}
                />
                <span className="w-8 text-right text-[11px] tabular-nums text-white/70">{brightness}%</span>
              </div>
              <div className="flex items-center gap-2.5">
                <Icon name="Volume2" size={15} className="text-sky-300 shrink-0" />
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={volume}
                  onChange={(e) => setVolume(Number(e.target.value))}
                  className="flex-1 accent-sky-400 cursor-pointer"
                  aria-label={isJa ? '音量' : 'Volume'}
                />
                <span className="w-8 text-right text-[11px] tabular-nums text-white/70">{volume}%</span>
              </div>
            </div>

            {/* Quick Mobile OS Mode Switcher */}
            <div className="mb-3 space-y-1.5">
              <div className="text-[11px] font-medium text-white/65 px-0.5">
                {isJa ? 'モバイル OS モード' : 'Mobile OS Mode'}
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {MOBILE_OS_MODES.map((m) => {
                  const active = mobileOsMode === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        playSound('click');
                        setMobileOsMode(m.id);
                      }}
                      className={`min-h-[40px] rounded-xl px-2.5 text-xs font-semibold transition cursor-pointer border ${
                        active
                          ? 'bg-white text-slate-950 border-white'
                          : 'bg-white/8 text-white/80 border-white/12 hover:bg-white/15'
                      }`}
                    >
                      {m.name}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Utility Row: Theme + Settings + Lock + Exit Preview (on PC) */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  playSound('click');
                  setTheme(theme === 'dark' ? 'light' : 'dark');
                }}
                className="flex-1 h-11 rounded-2xl bg-white/10 hover:bg-white/18 text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Icon name={theme === 'dark' ? 'Sun' : 'Moon'} size={15} />
                <span>{theme === 'dark' ? (isJa ? 'ライト' : 'Light') : isJa ? 'ダーク' : 'Dark'}</span>
              </button>
              <button
                type="button"
                onClick={() => handleLaunchApp('settings')}
                className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white/10 hover:bg-white/18 cursor-pointer"
                title={isJa ? '設定' : 'Settings'}
              >
                <Icon name="Settings" size={16} />
              </button>
              <button
                type="button"
                onClick={() => {
                  setControlCenterOpen(false);
                  lockSystem();
                }}
                className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white/10 hover:bg-white/18 cursor-pointer"
                title={isJa ? 'ロック' : 'Lock'}
              >
                <Icon name="Lock" size={16} />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ================================================================
          NOTIFICATION SHADE
         ================================================================ */}
      <AnimatePresence>
        {notifShadeOpen && (
          <motion.div
            initial={{ opacity: 0, y: -24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -24 }}
            transition={{ duration: 0.2 }}
            className={`absolute inset-x-2.5 top-10 z-50 max-h-[75%] overflow-y-auto rounded-[28px] p-4 text-white shadow-2xl ${sheetSurfaceClass}`}
          >
            <div className="flex items-center justify-between mb-3">
              <div className="text-xs font-semibold text-white/85">
                {isJa ? '通知センター' : 'Notifications'}
              </div>
              <div className="flex items-center gap-2">
                {notifications.length > 0 && (
                  <button
                    type="button"
                    onClick={() => clearNotifications()}
                    className="text-[11px] font-medium text-sky-300 hover:underline cursor-pointer"
                  >
                    {isJa ? 'すべて消去' : 'Clear all'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setNotifShadeOpen(false)}
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 hover:bg-white/20 cursor-pointer"
                >
                  <Icon name="X" size={14} />
                </button>
              </div>
            </div>
            {notifications.length === 0 ? (
              <div className="py-8 text-center text-xs text-white/55">
                {isJa ? '新しい通知はありません' : 'No new notifications'}
              </div>
            ) : (
              <div className="space-y-2">
                {notifications.map((n) => (
                  <div
                    key={n.id}
                    className="rounded-2xl bg-white/10 border border-white/12 p-3 flex items-start justify-between gap-2.5"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-white truncate">{n.title}</div>
                      <div className="mt-0.5 text-[11px] text-white/70 leading-snug">{n.message}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => dismissNotification(n.id)}
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/10 hover:bg-white/20 cursor-pointer"
                    >
                      <Icon name="X" size={12} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* ================================================================
          RECENT APPS MULTITASKING SWITCHER
         ================================================================ */}
      <AnimatePresence>
        {recentsOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="absolute inset-0 z-50 flex flex-col bg-black/78 backdrop-blur-2xl p-4 text-white"
          >
            <div className="flex items-center justify-between pt-2 pb-3">
              <div className="text-sm font-semibold">
                {isJa ? `起動中のアプリ (${openWindows.length})` : `Recent Apps (${openWindows.length})`}
              </div>
              <div className="flex items-center gap-2">
                {openWindows.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      playSound('click');
                      closeAllWindows();
                      setRecentsOpen(false);
                    }}
                    className="min-h-[36px] rounded-xl bg-white/12 hover:bg-white/20 px-3 text-xs font-medium cursor-pointer"
                  >
                    {isJa ? 'すべて閉じる' : 'Close all'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setRecentsOpen(false)}
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-white/12 hover:bg-white/20 cursor-pointer"
                >
                  <Icon name="X" size={16} />
                </button>
              </div>
            </div>

            {openWindows.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-2 text-xs text-white/60">
                <Icon name="Layers" size={28} className="opacity-50" />
                <span>{isJa ? '起動中のアプリはありません' : 'No recent apps'}</span>
              </div>
            ) : (
              <div className="flex-1 overflow-y-auto space-y-2.5 pb-4">
                {openWindows.map((win) => {
                  const isCurrent = activeWindow?.id === win.id;
                  return (
                    <div
                      key={win.id}
                      onClick={() => {
                        playSound('click');
                        if (win.minimized) restoreWindow(win.id);
                        focusWindow(win.id);
                        setRecentsOpen(false);
                      }}
                      className={`rounded-2xl border p-3.5 flex items-center justify-between gap-3 cursor-pointer transition ${
                        isCurrent
                          ? 'bg-white/18 border-white/40 shadow-lg'
                          : 'bg-white/10 border-white/12 hover:bg-white/15'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-white/15 border border-white/20">
                          <Icon name={win.icon || 'AppWindow'} size={20} />
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-semibold truncate">
                            {getLocalizedAppTitle(win.appId, language, win.title)}
                          </div>
                          <div className="text-[11px] text-white/60">
                            {isCurrent
                              ? isJa
                                ? '現在表示中'
                                : 'Active'
                              : isJa
                              ? 'タップして切り替え'
                              : 'Tap to switch'}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          playSound('click');
                          closeWindow(win.id);
                        }}
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/10 hover:bg-rose-500/35 cursor-pointer"
                        aria-label={isJa ? '閉じる' : 'Close'}
                      >
                        <Icon name="X" size={16} />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Mobile Lock Screen */}
      {locked && (
        <div className="absolute inset-0 z-[700]">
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
        </div>
      )}

      {/* Mobile OOBE Onboarding Flow */}
      <AnimatePresence>
        {mobileOobeOpen && (
          <MobileOOBE
            canCancel={!isRealMobileDevice || localStorage.getItem('glassium_mobile_setup_completed') === 'true'}
            onFinish={() => setMobileOobeOpen(false)}
          />
        )}
      </AnimatePresence>
    </div>
  );

  // Real Smartphone Device: Render 100% edge-to-edge full screen
  if (isRealMobileDevice) {
    return <div className="fixed inset-0 h-[100dvh] w-full overflow-hidden">{phoneViewportContent}</div>;
  }

  // PC Browser Manual Preview Mode: Render clean preview toolbar + centered 390x844 phone frame (or full-width toggle)
  return (
    <div className="fixed inset-0 z-[50] flex flex-col bg-[#080c16] text-white overflow-hidden">
      {/* Compact Preview Host Bar */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-slate-950/95 px-4 py-2.5">
        <div className="flex items-center gap-3 min-w-0">
          <span className="text-xs font-semibold text-white whitespace-nowrap">
            {isJa ? 'モバイル UI プレビュー' : 'Mobile UI Preview'}
          </span>
          <div className="flex items-center gap-1 rounded-xl bg-white/8 p-1">
            {MOBILE_OS_MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  playSound('click');
                  setMobileOsMode(m.id as MobileOSMode);
                }}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition cursor-pointer whitespace-nowrap ${
                  mobileOsMode === m.id
                    ? 'bg-white text-slate-950 font-semibold shadow-sm'
                    : 'text-white/70 hover:text-white'
                }`}
              >
                {m.name}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              playSound('click');
              setPreviewFrameMode((m) => (m === 'phone' ? 'full' : 'phone'));
            }}
            className="h-8 rounded-lg border border-white/15 bg-white/8 hover:bg-white/15 px-3 text-[11px] font-medium text-white/85 transition cursor-pointer whitespace-nowrap"
          >
            {previewFrameMode === 'phone'
              ? isJa
                ? '全画面表示'
                : 'Full Viewport'
              : isJa
              ? '端末フレーム (390px)'
              : 'Phone Frame (390px)'}
          </button>
          <button
            type="button"
            onClick={() => {
              playSound('click');
              setMobileOobeOpen(true);
            }}
            className="h-8 rounded-lg border border-white/15 bg-white/8 hover:bg-white/15 px-3 text-[11px] font-medium text-white/85 transition cursor-pointer whitespace-nowrap"
          >
            {isJa ? 'モバイル OOBE' : 'Mobile OOBE'}
          </button>
          <button
            type="button"
            onClick={() => {
              playSound('click');
              setMobileOobeOpen(false);
              setMobilePreviewEnabled(false);
            }}
            className="h-8 rounded-lg bg-white px-3.5 text-[11px] font-semibold text-slate-950 hover:bg-slate-200 transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap"
          >
            <Icon name="Monitor" size={13} />
            <span>{isJa ? 'PCデスクトップへ戻る' : 'Back to Desktop'}</span>
          </button>
        </div>
      </div>

      {/* Preview Stage */}
      <div className="flex flex-1 min-h-0 items-center justify-center overflow-hidden p-3 sm:p-5">
        {previewFrameMode === 'phone' ? (
          <div
            className="relative flex h-full max-h-[844px] w-full max-w-[396px] overflow-hidden rounded-[40px] border-[6px] border-slate-800 shadow-[0_32px_90px_rgba(0,0,0,0.75)] ring-1 ring-white/15"
            style={{ aspectRatio: '390 / 844' }}
          >
            {phoneViewportContent}
          </div>
        ) : (
          <div className="relative flex h-full w-full overflow-hidden rounded-2xl border border-white/12 shadow-2xl">
            {phoneViewportContent}
          </div>
        )}
      </div>
    </div>
  );
};
