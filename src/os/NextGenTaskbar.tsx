import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ClipboardCopy, Newspaper } from 'lucide-react';
import { useOS } from './OSContext';
import { AppId, TASKBAR_APPS, WindowState, getLocalizedAppTitle } from './types';
import { Icon } from './Icon';
import { AppLogo } from './AppLogo';
import { AIAssistant } from './AIAssistant';
import {
  GLASISPECT_MATERIALS,
  Glassium6BetaConfig,
  buildGlasispectSurfaceStyle,
  materialAcousticSynth,
} from './glasispectMaterialEngine';
import { PINNABLE_APPS_CATALOG } from './Glassium6BetaOverlay';

export type TaskbarEdgePosition = 'bottom' | 'top' | 'left' | 'right';
export type TaskbarHideMode = 'always' | 'auto-hide' | 'smart-hide';

export interface NextGenTaskbarLayoutConfig {
  position: TaskbarEdgePosition;
  hideMode: TaskbarHideMode;
  floating: boolean;
}

const NEXTGEN_BAR_KEY = 'glassium_os6_nextgen_taskbar_layout_v1';
export const NEXTGEN_BAR_EVENT = 'glassium-nextgen-bar-layout-changed';

export const DEFAULT_NEXTGEN_BAR_CONFIG: NextGenTaskbarLayoutConfig = {
  position: 'bottom',
  hideMode: 'always',
  floating: true,
};

export function loadNextGenTaskbarConfig(): NextGenTaskbarLayoutConfig {
  try {
    const raw = localStorage.getItem(NEXTGEN_BAR_KEY);
    if (!raw) return DEFAULT_NEXTGEN_BAR_CONFIG;
    const parsed = JSON.parse(raw) as Partial<NextGenTaskbarLayoutConfig>;
    return {
      position:
        parsed.position === 'top' ||
        parsed.position === 'bottom' ||
        parsed.position === 'left' ||
        parsed.position === 'right'
          ? parsed.position
          : 'bottom',
      hideMode:
        parsed.hideMode === 'always' ||
        parsed.hideMode === 'auto-hide' ||
        parsed.hideMode === 'smart-hide'
          ? parsed.hideMode
          : 'always',
      floating: typeof parsed.floating === 'boolean' ? parsed.floating : true,
    };
  } catch {
    return DEFAULT_NEXTGEN_BAR_CONFIG;
  }
}

export function saveNextGenTaskbarConfig(next: NextGenTaskbarLayoutConfig): void {
  try {
    localStorage.setItem(NEXTGEN_BAR_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(NEXTGEN_BAR_EVENT, { detail: next }));
  }
}

interface SearchableAppEntry {
  appId: AppId;
  label: string;
  icon: string;
}

interface NextGenTaskbarProps {
  betaCfg: Glassium6BetaConfig;
  startBtnRef: React.RefObject<HTMLButtonElement | null>;
  startOpen: boolean;
  onStartClick: (btnEl?: HTMLButtonElement | React.MouseEvent<HTMLButtonElement> | null) => void;
  trayOpen: boolean;
  onToggleTray: () => void;
  calendarOpen: boolean;
  onToggleCalendar: () => void;
  liveClipOpen: boolean;
  onToggleLiveClip: () => void;
  searchQuery: string;
  onSearchQueryChange: (val: string) => void;
  searchFocused: boolean;
  onSearchFocusChange: (focused: boolean) => void;
  filteredSearchApps: SearchableAppEntry[];
  aiOmniInput: string;
  onAiOmniInputChange: (val: string) => void;
  onRunOmniAI: () => void;
  aiOmniOpen: boolean;
  aiOmniLoading: boolean;
  aiOmniReply: string | null;
  onCloseAiOmni: () => void;
  timeStr: string;
  dateStr: string;
  onAppClick: (appId: AppId) => void;
  onInstalledAppClick: (appId: string) => void;
  musicPlaying?: boolean;
  musicTrackTitle?: string;
}

function rectsOverlap(
  a: { x: number; y: number; w: number; h: number },
  b: { x: number; y: number; w: number; h: number }
): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function computeBarViewportRect(
  edge: TaskbarEdgePosition,
  vw: number,
  vh: number,
  floating: boolean
): { x: number; y: number; w: number; h: number } {
  const margin = floating ? 12 : 0;
  const barThickness = 58;
  if (edge === 'bottom') {
    const w = floating ? Math.min(vw - 24, 980) : vw;
    return { x: (vw - w) / 2, y: vh - barThickness - margin, w, h: barThickness + margin };
  }
  if (edge === 'top') {
    const w = floating ? Math.min(vw - 24, 980) : vw;
    return { x: (vw - w) / 2, y: 0, w, h: barThickness + margin };
  }
  if (edge === 'left') {
    const h = floating ? Math.min(vh - 24, 680) : vh;
    return { x: 0, y: (vh - h) / 2, w: barThickness + margin, h };
  }
  const h = floating ? Math.min(vh - 24, 680) : vh;
  return { x: vw - barThickness - margin, y: (vh - h) / 2, w: barThickness + margin, h };
}

/**
 * Built-from-scratch Next-Gen Commercial OS Taskbar for GlassiumOS 6.
 * Supports:
 * - Glasispect UI 2: Glass (curved-lens optics, RGB chromatic prism bezel, pointer specular caustic)
 * - Glasispect UI 2: Material (live PBR Ruby/Leather/Metal/12-material tactile surface + acoustics + pinned apps)
 * - Glasispect UI (Zero Border Line refined liquid bar)
 * - Full 4-Edge Placement (Top / Bottom / Left / Right) with orientation-aware icons, clock & popovers
 * - Real-time Auto-Hide (edge reveal) & Smart Hide (bounding-box window overlap detection)
 */
export const NextGenTaskbar: React.FC<NextGenTaskbarProps> = ({
  betaCfg,
  startBtnRef,
  startOpen,
  onStartClick,
  trayOpen,
  onToggleTray,
  calendarOpen,
  onToggleCalendar,
  liveClipOpen,
  onToggleLiveClip,
  searchQuery,
  onSearchQueryChange,
  searchFocused,
  onSearchFocusChange,
  filteredSearchApps,
  aiOmniInput,
  onAiOmniInputChange,
  onRunOmniAI,
  aiOmniOpen,
  aiOmniLoading,
  aiOmniReply,
  onCloseAiOmni,
  timeStr,
  dateStr,
  onAppClick,
  onInstalledAppClick,
  musicPlaying,
  musicTrackTitle,
}) => {
  const {
    uiStyle,
    theme,
    language,
    windows,
    activeDesktopId,
    installedApps,
    autoHideTaskbar,
    quickSettings,
    volume,
    soundEnabled,
    openApp,
    focusWindow,
    restoreWindow,
    closeWindow,
    taskViewOpen,
    toggleTaskView,
  } = useOS();

  const isJa = language === 'ja';
  const isLight = theme === 'light';
  const isGlass2 = uiStyle === 'glasispect2-glass';
  const isMaterial2 = uiStyle === 'glasispect2-material';

  const [layoutCfg, setLayoutCfg] = useState<NextGenTaskbarLayoutConfig>(() =>
    loadNextGenTaskbarConfig()
  );
  const [edgeHovered, setEdgeHovered] = useState(false);
  const [barHovered, setBarHovered] = useState(false);
  const [hoveredAppId, setHoveredAppId] = useState<string | null>(null);
  const [newsOpen, setNewsOpen] = useState(false);
  const [barMouse, setBarMouse] = useState<{ x: number; y: number }>({ x: 50, y: 50 });
  const barRef = useRef<HTMLDivElement | null>(null);
  const searchBoxRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onLayoutChange = () => setLayoutCfg(loadNextGenTaskbarConfig());
    window.addEventListener(NEXTGEN_BAR_EVENT, onLayoutChange);
    return () => window.removeEventListener(NEXTGEN_BAR_EVENT, onLayoutChange);
  }, []);

  // Resolve active edge: Material 2 supports full 4-edge placement + legacy side-dock/sidebar variants
  const effectiveEdge: TaskbarEdgePosition = useMemo(() => {
    if (isMaterial2) {
      if (betaCfg.taskbarVariant === 'side-dock' || betaCfg.taskbarVariant === 'sidebar') {
        return layoutCfg.position === 'right' ? 'right' : 'left';
      }
      return layoutCfg.position;
    }
    return layoutCfg.position;
  }, [isMaterial2, betaCfg.taskbarVariant, layoutCfg.position]);

  const effectiveFloating = useMemo(() => {
    if (isMaterial2 && (betaCfg.taskbarVariant === 'taskbar' || betaCfg.taskbarVariant === 'sidebar')) {
      return false;
    }
    return layoutCfg.floating;
  }, [isMaterial2, betaCfg.taskbarVariant, layoutCfg.floating]);

  const effectiveHideMode: TaskbarHideMode = useMemo(() => {
    if (layoutCfg.hideMode !== 'always') return layoutCfg.hideMode;
    if (autoHideTaskbar) return 'auto-hide';
    return 'always';
  }, [layoutCfg.hideMode, autoHideTaskbar]);

  const isVertical = effectiveEdge === 'left' || effectiveEdge === 'right';

  const currentDesktopWindows = useMemo(
    () => windows.filter((w) => !w.desktopId || w.desktopId === activeDesktopId),
    [windows, activeDesktopId]
  );

  // Smart Hide: real-time bounding-box overlap check against every visible desktop window
  const hasWindowOverlap = useMemo(() => {
    if (effectiveHideMode !== 'smart-hide') return false;
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 720;
    const barRect = computeBarViewportRect(effectiveEdge, vw, vh, effectiveFloating);
    return currentDesktopWindows.some((win: WindowState) => {
      if (win.minimized || win.closed) return false;
      if (win.maximized) return true;
      return rectsOverlap(
        { x: win.x, y: win.y, w: win.width, h: win.height },
        barRect
      );
    });
  }, [effectiveHideMode, effectiveEdge, effectiveFloating, currentDesktopWindows]);

  // Global screen-edge wake detector for Auto-Hide & Smart Hide
  useEffect(() => {
    if (effectiveHideMode === 'always') {
      setEdgeHovered(true);
      return;
    }
    const onPointerMove = (e: PointerEvent) => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const triggerPx = 14;
      const releasePx = 88;

      if (effectiveEdge === 'bottom') {
        if (e.clientY >= vh - triggerPx) setEdgeHovered(true);
        else if (e.clientY < vh - releasePx) setEdgeHovered(false);
      } else if (effectiveEdge === 'top') {
        if (e.clientY <= triggerPx) setEdgeHovered(true);
        else if (e.clientY > releasePx) setEdgeHovered(false);
      } else if (effectiveEdge === 'left') {
        if (e.clientX <= triggerPx) setEdgeHovered(true);
        else if (e.clientX > releasePx) setEdgeHovered(false);
      } else {
        if (e.clientX >= vw - triggerPx) setEdgeHovered(true);
        else if (e.clientX < vw - releasePx) setEdgeHovered(false);
      }
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    return () => window.removeEventListener('pointermove', onPointerMove);
  }, [effectiveHideMode, effectiveEdge]);

  // Close search popover when clicking outside
  useEffect(() => {
    if (!searchFocused) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        searchBoxRef.current &&
        !searchBoxRef.current.contains(e.target as Node) &&
        barRef.current &&
        !barRef.current.contains(e.target as Node)
      ) {
        onSearchFocusChange(false);
      }
    };
    window.addEventListener('mousedown', handleOutside);
    return () => window.removeEventListener('mousedown', handleOutside);
  }, [searchFocused, onSearchFocusChange]);

  const anyFlyoutOpen =
    startOpen || trayOpen || calendarOpen || liveClipOpen || searchFocused || aiOmniOpen || newsOpen;

  const isVisible = useMemo(() => {
    if (anyFlyoutOpen || barHovered || edgeHovered) return true;
    if (effectiveHideMode === 'always') return true;
    if (effectiveHideMode === 'auto-hide') return false;
    // smart-hide: visible when no window overlaps the bar rect
    return !hasWindowOverlap;
  }, [anyFlyoutOpen, barHovered, edgeHovered, effectiveHideMode, hasWindowOverlap]);

  // Pinned apps list: Material 2 honors customized pinnedApps (up to 9), others use TASKBAR_APPS
  const pinnedAppItems = useMemo(() => {
    if (isMaterial2 && betaCfg.pinnedApps && betaCfg.pinnedApps.length > 0) {
      return betaCfg.pinnedApps.slice(0, 9).map((id) => {
        const found = PINNABLE_APPS_CATALOG.find((a) => a.appId === id);
        return {
          appId: id,
          label: found ? (isJa ? found.labelJa : found.labelEn) : getLocalizedAppTitle(id, language),
          icon: found?.icon || id,
        };
      });
    }
    return TASKBAR_APPS.map((a) => ({
      appId: a.appId,
      label: getLocalizedAppTitle(a.appId, language, a.label),
      icon: a.appId,
    }));
  }, [isMaterial2, betaCfg.pinnedApps, isJa, language]);

  const extraOpenWindows = useMemo(
    () =>
      currentDesktopWindows.filter(
        (w, idx, arr) =>
          !pinnedAppItems.some((p) => p.appId === w.appId) &&
          !installedApps.some((i) => i.appId === w.appId) &&
          arr.findIndex((x) => x.appId === w.appId) === idx
      ),
    [currentDesktopWindows, pinnedAppItems, installedApps]
  );

  const playTactileClick = () => {
    if (isMaterial2 && soundEnabled && betaCfg.materialSoundEnabled) {
      materialAcousticSynth.playClick(betaCfg.activeMaterial, volume / 100);
    }
  };

  // Surface styling per flagship UI model
  const activeMaterial = GLASISPECT_MATERIALS[betaCfg.activeMaterial] || GLASISPECT_MATERIALS.ruby;
  const barSurfaceStyle: React.CSSProperties = useMemo(() => {
    if (isMaterial2) {
      return {
        ...buildGlasispectSurfaceStyle(betaCfg.activeMaterial, isLight, betaCfg.diffuseLightIntensity),
        backdropFilter: 'blur(24px) saturate(165%)',
        WebkitBackdropFilter: 'blur(24px) saturate(165%)',
      };
    }
    if (isGlass2) {
      return {
        backgroundImage: isLight
          ? `radial-gradient(240px circle at ${barMouse.x}% ${barMouse.y}%, rgba(255,255,255,0.88) 0%, rgba(186,230,253,0.34) 45%, transparent 72%), linear-gradient(155deg, rgba(255,255,255,0.72) 0%, rgba(241,245,249,0.52) 55%, rgba(224,242,254,0.56) 100%)`
          : `radial-gradient(240px circle at ${barMouse.x}% ${barMouse.y}%, rgba(255,255,255,0.28) 0%, rgba(56,189,248,0.16) 44%, transparent 74%), linear-gradient(155deg, rgba(255,255,255,0.18) 0%, rgba(12,20,38,0.46) 52%, rgba(56,189,248,0.14) 100%)`,
        backdropFilter: 'blur(28px) saturate(240%) contrast(1.08) brightness(1.06)',
        WebkitBackdropFilter: 'blur(28px) saturate(240%) contrast(1.08) brightness(1.06)',
        border: isLight
          ? '1px solid rgba(255,255,255,0.92)'
          : '1px solid rgba(255,255,255,0.40)',
        boxShadow: isLight
          ? '0 18px 46px rgba(15,23,42,0.16), -1.75px 0 0 rgba(56,189,248,0.56), 1.75px 0 0 rgba(244,114,182,0.50), inset 0 1.5px 1px rgba(255,255,255,0.98), inset 0 -1px 1px rgba(56,189,248,0.32)'
          : '0 22px 58px rgba(2,6,23,0.56), -1.85px 0 0 rgba(56,189,248,0.62), 1.85px 0 0 rgba(244,114,182,0.56), inset 0 1.5px 1px rgba(255,255,255,0.78), inset 0 -1.5px 1.5px rgba(56,189,248,0.36)',
      };
    }
    // Classic Glasispect UI (Zero Border Line)
    return {
      background: isLight
        ? 'linear-gradient(180deg, rgba(255,255,255,0.78) 0%, rgba(241,245,249,0.72) 100%)'
        : 'linear-gradient(180deg, rgba(15,23,42,0.76) 0%, rgba(8,13,26,0.84) 100%)',
      backdropFilter: 'blur(24px) saturate(180%)',
      WebkitBackdropFilter: 'blur(24px) saturate(180%)',
      boxShadow: isLight
        ? '0 14px 36px rgba(15,23,42,0.12), inset 0 1px 0 rgba(255,255,255,0.9)'
        : '0 16px 42px rgba(0,0,0,0.52), inset 0 1px 0 rgba(255,255,255,0.16)',
    };
  }, [isMaterial2, isGlass2, isLight, betaCfg.activeMaterial, betaCfg.diffuseLightIntensity, barMouse]);

  // Positioning & hide-slide animation offsets per edge
  const containerPosClass = useMemo(() => {
    if (effectiveEdge === 'bottom') {
      return effectiveFloating
        ? 'fixed bottom-3 left-1/2 -translate-x-1/2 z-[5000] max-w-[96vw]'
        : 'fixed bottom-0 inset-x-0 z-[5000] w-screen';
    }
    if (effectiveEdge === 'top') {
      return effectiveFloating
        ? 'fixed top-3 left-1/2 -translate-x-1/2 z-[5000] max-w-[96vw]'
        : 'fixed top-0 inset-x-0 z-[5000] w-screen';
    }
    if (effectiveEdge === 'left') {
      return effectiveFloating
        ? 'fixed left-3 top-1/2 -translate-y-1/2 z-[5000] max-h-[94vh]'
        : 'fixed left-0 inset-y-0 z-[5000] h-screen';
    }
    return effectiveFloating
      ? 'fixed right-3 top-1/2 -translate-y-1/2 z-[5000] max-h-[94vh]'
      : 'fixed right-0 inset-y-0 z-[5000] h-screen';
  }, [effectiveEdge, effectiveFloating]);

  const hiddenTransform = useMemo(() => {
    if (effectiveEdge === 'bottom') return { y: 84, x: 0, opacity: 0 };
    if (effectiveEdge === 'top') return { y: -84, x: 0, opacity: 0 };
    if (effectiveEdge === 'left') return { x: -84, y: 0, opacity: 0 };
    return { x: 84, y: 0, opacity: 0 };
  }, [effectiveEdge]);

  const popoverAnchorClass = useMemo(() => {
    if (effectiveEdge === 'top') return 'fixed top-20 left-1/2 -translate-x-1/2';
    if (effectiveEdge === 'left') return 'fixed left-20 top-1/2 -translate-y-1/2';
    if (effectiveEdge === 'right') return 'fixed right-20 top-1/2 -translate-y-1/2';
    return 'fixed bottom-20 left-1/2 -translate-x-1/2';
  }, [effectiveEdge]);

  const showSearch = !isMaterial2 || betaCfg.showSearchUI;
  const showAI = !isMaterial2 || betaCfg.showAIButton;
  const showNews = isMaterial2 && betaCfg.showNewsButton;

  const [hoursStr, minsStr] = timeStr.split(':');

  const renderAppTile = (
    appId: string,
    iconName: string,
    label: string,
    isInstalled: boolean
  ) => {
    const wins = currentDesktopWindows.filter((w) => w.appId === appId);
    const isRunning = wins.length > 0;
    const anyVisible = wins.some((w) => !w.minimized);
    const isHovered = hoveredAppId === appId;

    return (
      <div
        key={`${isInstalled ? 'inst-' : ''}${appId}`}
        className="relative flex items-center justify-center shrink-0"
        onMouseEnter={() => setHoveredAppId(appId)}
        onMouseLeave={() => setHoveredAppId((prev) => (prev === appId ? null : prev))}
      >
        <button
          type="button"
          onClick={() => {
            playTactileClick();
            if (isInstalled) onInstalledAppClick(appId);
            else onAppClick(appId as AppId);
          }}
          title={label}
          className={`group relative flex items-center justify-center rounded-xl transition-all duration-150 cursor-pointer ${
            isVertical ? 'h-10 w-10' : 'h-10 w-10'
          } ${
            anyVisible
              ? isLight
                ? 'bg-slate-900/10'
                : 'bg-white/14'
              : isLight
              ? 'hover:bg-slate-900/8'
              : 'hover:bg-white/10'
          }`}
        >
          <Icon name={iconName} size={26} />

          {/* Active / Running Indicator Bar adapted to 4-Edge Orientation */}
          {isRunning && (
            <span
              className={`absolute rounded-full transition-all duration-200 ${
                effectiveEdge === 'left'
                  ? `left-0.5 top-1/2 -translate-y-1/2 w-[3px] ${anyVisible ? 'h-4' : 'h-1.5 opacity-60'}`
                  : effectiveEdge === 'right'
                  ? `right-0.5 top-1/2 -translate-y-1/2 w-[3px] ${anyVisible ? 'h-4' : 'h-1.5 opacity-60'}`
                  : effectiveEdge === 'top'
                  ? `top-0.5 left-1/2 -translate-x-1/2 h-[3px] ${anyVisible ? 'w-4' : 'w-1.5 opacity-60'}`
                  : `bottom-0.5 left-1/2 -translate-x-1/2 h-[3px] ${anyVisible ? 'w-4' : 'w-1.5 opacity-60'}`
              }`}
              style={{
                background: isMaterial2
                  ? `rgb(${activeMaterial.secondaryRgb.join(',')})`
                  : isGlass2
                  ? 'linear-gradient(90deg, #38bdf8, #ffffff, #f472b6)'
                  : 'var(--os-accent)',
                boxShadow: isMaterial2
                  ? `0 0 8px rgba(${activeMaterial.secondaryRgb.join(',')}, 0.85)`
                  : '0 0 8px rgba(56, 189, 248, 0.8)',
              }}
            />
          )}
        </button>

        {/* Running Window Hover Preview Popover */}
        <AnimatePresence>
          {isHovered && wins.length > 0 && (
            <motion.div
              initial={{ opacity: 0, scale: 0.94, y: effectiveEdge === 'top' ? -6 : 6 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94 }}
              transition={{ duration: 0.14 }}
              className={`absolute z-[5600] flex gap-2 p-2 rounded-2xl border backdrop-blur-2xl shadow-2xl ${
                isLight
                  ? 'bg-white/94 border-slate-900/12 text-slate-900'
                  : 'bg-slate-950/92 border-white/18 text-white'
              } ${
                effectiveEdge === 'top'
                  ? 'top-14 left-1/2 -translate-x-1/2'
                  : effectiveEdge === 'left'
                  ? 'left-14 top-1/2 -translate-y-1/2'
                  : effectiveEdge === 'right'
                  ? 'right-14 top-1/2 -translate-y-1/2'
                  : 'bottom-14 left-1/2 -translate-x-1/2'
              }`}
            >
              {wins.map((w) => {
                const wTitle = getLocalizedAppTitle(w.appId, language, w.title);
                return (
                  <div
                    key={w.id}
                    className={`w-44 rounded-xl border p-2 flex flex-col gap-1.5 ${
                      isLight
                        ? 'bg-slate-900/[0.04] border-slate-900/10'
                        : 'bg-white/[0.05] border-white/12'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="text-[11px] font-semibold truncate">{wTitle}</span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          closeWindow(w.id);
                          setHoveredAppId(null);
                        }}
                        className="w-5 h-5 rounded-md flex items-center justify-center opacity-65 hover:opacity-100 hover:bg-rose-500 hover:text-white transition cursor-pointer shrink-0"
                        title={isJa ? '閉じる' : 'Close'}
                      >
                        <Icon name="X" size={11} />
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        if (w.minimized) restoreWindow(w.id);
                        else focusWindow(w.id);
                        setHoveredAppId(null);
                      }}
                      className={`h-20 rounded-lg border flex flex-col items-center justify-center gap-1.5 transition cursor-pointer ${
                        isLight
                          ? 'bg-slate-100 border-slate-300/70 hover:border-cyan-500/50'
                          : 'bg-black/45 border-white/10 hover:border-cyan-400/45'
                      }`}
                    >
                      <Icon name={iconName} size={28} />
                      <span className="text-[9px] opacity-65 font-mono">
                        {w.minimized
                          ? isJa
                            ? '最小化 · 再開'
                            : 'Minimized · Restore'
                          : isJa
                          ? 'アクティブ化'
                          : 'Focus Window'}
                      </span>
                    </button>
                  </div>
                );
              })}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    );
  };

  return (
    <>
      {/* Screen-Edge Wake Sensor Strip for Auto-Hide & Smart Hide */}
      {effectiveHideMode !== 'always' && (
        <div
          onMouseEnter={() => setEdgeHovered(true)}
          className={
            effectiveEdge === 'bottom'
              ? 'fixed bottom-0 inset-x-0 h-2.5 z-[5001]'
              : effectiveEdge === 'top'
              ? 'fixed top-0 inset-x-0 h-2.5 z-[5001]'
              : effectiveEdge === 'left'
              ? 'fixed left-0 inset-y-0 w-2.5 z-[5001]'
              : 'fixed right-0 inset-y-0 w-2.5 z-[5001]'
          }
        />
      )}

      {/* Search & AI Omnibar Popover */}
      <AnimatePresence>
        {searchFocused && (
          <motion.div
            ref={searchBoxRef}
            initial={{ opacity: 0, scale: 0.96, y: effectiveEdge === 'top' ? -10 : 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96 }}
            transition={{ duration: 0.16 }}
            className={`${popoverAnchorClass} z-[5400] w-[min(92vw,440px)] rounded-3xl p-4 border backdrop-blur-2xl shadow-2xl ${
              isLight
                ? 'bg-white/92 border-slate-900/12 text-slate-900'
                : 'bg-slate-950/90 border-white/18 text-white'
            }`}
          >
            <div className="flex items-center gap-2.5 px-3 py-2 rounded-2xl border border-white/15 bg-black/20">
              <Icon name="Search" size={15} className="text-cyan-400 shrink-0" />
              <input
                type="text"
                autoFocus
                value={searchQuery}
                onChange={(e) => onSearchQueryChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && filteredSearchApps.length > 0) {
                    openApp(filteredSearchApps[0].appId);
                    onSearchQueryChange('');
                    onSearchFocusChange(false);
                  } else if (e.key === 'Escape') {
                    onSearchFocusChange(false);
                  }
                }}
                placeholder={isJa ? 'アプリやシステム機能を検索...' : 'Search apps and OS tools...'}
                className="w-full bg-transparent text-xs outline-none"
              />
            </div>

            <div className="mt-3 grid grid-cols-2 gap-1.5">
              {filteredSearchApps.map((app) => (
                <button
                  key={app.appId}
                  type="button"
                  onClick={() => {
                    playTactileClick();
                    openApp(app.appId);
                    onSearchQueryChange('');
                    onSearchFocusChange(false);
                  }}
                  className={`flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-left transition cursor-pointer ${
                    isLight ? 'hover:bg-slate-900/8' : 'hover:bg-white/10'
                  }`}
                >
                  <Icon name={app.appId} size={24} />
                  <span className="text-xs font-medium truncate">{app.label}</span>
                </button>
              ))}
            </div>

            {showAI && (
              <div className="mt-3 pt-3 border-t border-white/12 flex items-center gap-2">
                <Icon name="Sparkles" size={14} className="text-cyan-400 shrink-0" />
                <input
                  type="text"
                  value={aiOmniInput}
                  onChange={(e) => onAiOmniInputChange(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      onSearchFocusChange(false);
                      onRunOmniAI();
                    }
                  }}
                  placeholder={isJa ? 'AI に質問・OS操作コマンドを実行...' : 'Ask AI or run OS command...'}
                  className="flex-1 bg-transparent text-xs outline-none"
                />
                {aiOmniInput.trim() && (
                  <button
                    type="button"
                    onClick={() => {
                      onSearchFocusChange(false);
                      onRunOmniAI();
                    }}
                    className="px-2.5 py-1 rounded-lg bg-cyan-500 text-slate-950 text-[11px] font-bold whitespace-nowrap cursor-pointer"
                  >
                    {isJa ? '実行' : 'Run'}
                  </button>
                )}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* AI Omnibar Response Card */}
      <AnimatePresence>
        {aiOmniOpen && (
          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.96 }}
            className={`${popoverAnchorClass} z-[5450] w-[min(92vw,420px)] rounded-2xl p-4 border backdrop-blur-2xl shadow-2xl ${
              isLight
                ? 'bg-white/95 border-slate-300 text-slate-900'
                : 'bg-slate-950/92 border-white/16 text-white'
            }`}
          >
            <div className="flex items-center justify-between pb-2 mb-2 border-b border-white/10">
              <div className="flex items-center gap-2 text-xs font-bold">
                <Icon name="Sparkles" size={14} className="text-cyan-400" />
                <span>{isJa ? 'GlassiumOS 6 AI コア応答' : 'GlassiumOS 6 AI Core'}</span>
              </div>
              <button
                type="button"
                onClick={onCloseAiOmni}
                className="opacity-60 hover:opacity-100 cursor-pointer"
              >
                <Icon name="X" size={14} />
              </button>
            </div>
            <div className="text-xs leading-relaxed whitespace-pre-wrap max-h-48 overflow-y-auto">
              {aiOmniLoading ? (isJa ? '処理中...' : 'Thinking...') : aiOmniReply}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Material 2 Integrated News Feed Popover */}
      <AnimatePresence>
        {newsOpen && (
          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.96 }}
            className={`${popoverAnchorClass} z-[5450] w-[min(92vw,380px)] rounded-3xl p-4 border backdrop-blur-2xl shadow-2xl ${
              isLight
                ? 'bg-white/95 border-slate-300 text-slate-900'
                : 'bg-slate-950/92 border-white/16 text-white'
            }`}
          >
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2 text-xs font-bold">
                <Newspaper size={14} className="text-rose-400" />
                <span>{isJa ? 'GlassiumOS 6 ニュースフィード' : 'GlassiumOS 6 News Feed'}</span>
              </div>
              <button
                type="button"
                onClick={() => setNewsOpen(false)}
                className="opacity-60 hover:opacity-100 cursor-pointer"
              >
                <Icon name="X" size={14} />
              </button>
            </div>
            <div className="space-y-2 text-xs">
              <div className="p-2.5 rounded-xl bg-white/[0.05] border border-white/10">
                <div className="font-bold">
                  {isJa ? 'Glasispect UI 2: Material — ルビー標準＆完全統合' : 'Glasispect UI 2: Material — Ruby Flagship Studio'}
                </div>
                <p className="text-[11px] opacity-70 mt-1">
                  {isJa
                    ? '12種マテリアル質感・物理音響・上下左右4辺ドック・Smart HideがMaterial 2へ一元化されました。'
                    : '12 tactile materials, procedural acoustics, 4-edge placement, and Smart Hide unified into Material 2.'}
                </p>
              </div>
              <div className="p-2.5 rounded-xl bg-white/[0.05] border border-white/10">
                <div className="font-bold">
                  {isJa ? '2.5D すりガラスアイコン標準搭載' : '2.5D Frosted Glass Icons Across All Modes'}
                </div>
                <p className="text-[11px] opacity-70 mt-1">
                  {isJa
                    ? '設定のパーソナライズから、いつでも旧クラシックアイコンへ切り替えることも可能です。'
                    : 'Switch effortlessly between 2.5D Frosted Glass and Classic icons anytime in Personalization.'}
                </p>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Next-Gen Taskbar Container */}
      <div className={containerPosClass}>
        <motion.div
          ref={barRef}
          initial={false}
          animate={
            isVisible
              ? { x: 0, y: 0, opacity: 1 }
              : hiddenTransform
          }
          transition={{ type: 'spring', stiffness: 360, damping: 32, mass: 0.85 }}
          onMouseEnter={() => setBarHovered(true)}
          onMouseLeave={() => {
            setBarHovered(false);
            setHoveredAppId(null);
          }}
          onMouseMove={(e) => {
            if (!isGlass2 || !barRef.current) return;
            const rect = barRef.current.getBoundingClientRect();
            setBarMouse({
              x: ((e.clientX - rect.left) / Math.max(1, rect.width)) * 100,
              y: ((e.clientY - rect.top) / Math.max(1, rect.height)) * 100,
            });
          }}
          style={{
            ...barSurfaceStyle,
            pointerEvents: isVisible ? 'auto' : 'none',
          }}
          className={`relative select-none flex items-center justify-between ${
            isVertical
              ? `flex-col py-2.5 px-1.5 gap-2 ${effectiveFloating ? 'rounded-[22px] w-[60px]' : 'w-[60px] h-full'}`
              : `flex-row px-3 py-1.5 gap-2.5 ${effectiveFloating ? 'rounded-[22px] h-[54px]' : 'h-[50px] w-full'}`
          } ${isLight ? 'text-slate-900' : 'text-white'}`}
        >
          {/* Left / Top Section: Start + Search + TaskView */}
          <div className={`flex items-center gap-1.5 shrink-0 ${isVertical ? 'flex-col' : 'flex-row'}`}>
            <button
              ref={startBtnRef}
              type="button"
              onClick={(e) => {
                playTactileClick();
                onStartClick(e);
              }}
              title={isJa ? 'GlassiumOS 6 スタート' : 'GlassiumOS 6 Start'}
              className={`h-10 w-10 rounded-xl flex items-center justify-center transition-all duration-150 cursor-pointer ${
                startOpen
                  ? isLight
                    ? 'bg-slate-900/12 scale-95'
                    : 'bg-white/18 scale-95'
                  : isLight
                  ? 'hover:bg-slate-900/8'
                  : 'hover:bg-white/12'
              }`}
            >
              <AppLogo size={22} glow={startOpen} />
            </button>

            {showSearch && (
              <button
                type="button"
                onClick={() => {
                  playTactileClick();
                  onSearchFocusChange(!searchFocused);
                }}
                title={isJa ? '検索 / AI コマンド' : 'Search / AI'}
                className={`flex items-center justify-center gap-2 rounded-xl transition cursor-pointer whitespace-nowrap ${
                  isVertical
                    ? 'h-9 w-9'
                    : 'h-9 px-3'
                } ${
                  searchFocused
                    ? 'bg-cyan-500/20 text-cyan-300 ring-1 ring-cyan-400/40'
                    : isLight
                    ? 'bg-slate-900/[0.06] hover:bg-slate-900/10 text-slate-700'
                    : 'bg-white/[0.08] hover:bg-white/[0.14] text-white/80'
                }`}
              >
                <Icon name="Search" size={14} className="shrink-0" />
                {!isVertical && (
                  <span className="text-xs font-medium hidden md:inline">
                    {isJa ? '検索' : 'Search'}
                  </span>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                playTactileClick();
                toggleTaskView();
              }}
              title={isJa ? '仮想デスクトップ' : 'Virtual Desktops'}
              className={`h-9 w-9 rounded-xl flex items-center justify-center transition cursor-pointer ${
                taskViewOpen
                  ? 'bg-cyan-500/20 text-cyan-300'
                  : isLight
                  ? 'hover:bg-slate-900/8 text-slate-700'
                  : 'hover:bg-white/10 text-white/75'
              }`}
            >
              <Icon name="Layers" size={15} />
            </button>
          </div>

          {/* Subtle Optical Divider */}
          <div
            className={`shrink-0 ${
              isVertical ? 'w-6 h-px' : 'h-6 w-px'
            } ${isLight ? 'bg-slate-900/12' : 'bg-white/15'}`}
          />

          {/* Center Section: Pinned + Running + Installed Apps */}
          <div
            className={`flex items-center gap-1 min-w-0 min-h-0 ${
              isVertical
                ? 'flex-col overflow-y-auto no-scrollbar max-h-[54vh]'
                : 'flex-row overflow-x-auto no-scrollbar'
            }`}
          >
            {pinnedAppItems.map((app) => renderAppTile(app.appId, app.icon, app.label, false))}

            {extraOpenWindows.map((win) =>
              renderAppTile(
                win.appId,
                win.appId,
                getLocalizedAppTitle(win.appId, language, win.title),
                false
              )
            )}

            {installedApps
              .filter(
                (app, idx, arr) =>
                  !pinnedAppItems.some((p) => p.appId === app.appId) &&
                  arr.findIndex((x) => (x.id || x.appId) === (app.id || app.appId)) === idx
              )
              .slice(0, 3)
              .map((app) => renderAppTile(app.id || app.appId, app.icon, app.name, true))}
          </div>

          {/* Subtle Optical Divider */}
          <div
            className={`shrink-0 ${
              isVertical ? 'w-6 h-px' : 'h-6 w-px'
            } ${isLight ? 'bg-slate-900/12' : 'bg-white/15'}`}
          />

          {/* Right / Bottom Section: AI, News, LiveClip, Quick Tray, Clock */}
          <div className={`flex items-center gap-1 shrink-0 ${isVertical ? 'flex-col' : 'flex-row'}`}>
            {showAI && !isVertical && <AIAssistant />}

            {showNews && (
              <button
                type="button"
                onClick={() => {
                  playTactileClick();
                  setNewsOpen((v) => !v);
                }}
                title={isJa ? 'ニュースフィード' : 'News Feed'}
                className={`h-9 w-9 rounded-xl flex items-center justify-center transition cursor-pointer ${
                  newsOpen
                    ? 'bg-rose-500/25 text-rose-300'
                    : isLight
                    ? 'hover:bg-slate-900/8 text-slate-700'
                    : 'hover:bg-white/10 text-white/80'
                }`}
              >
                <Newspaper size={14} />
              </button>
            )}

            {!isVertical && musicPlaying && musicTrackTitle && (
              <button
                type="button"
                onClick={() => openApp('synth')}
                className={`hidden xl:flex items-center gap-1.5 h-8 px-2.5 rounded-xl text-[11px] font-medium max-w-[130px] transition cursor-pointer ${
                  isLight
                    ? 'bg-slate-900/8 hover:bg-slate-900/12 text-slate-800'
                    : 'bg-white/10 hover:bg-white/16 text-white/90'
                }`}
                title={musicTrackTitle}
              >
                <Icon name="Music" size={12} className="text-cyan-400 shrink-0" />
                <span className="truncate">{musicTrackTitle}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                playTactileClick();
                onToggleLiveClip();
              }}
              title={isJa ? 'LiveClip 同期' : 'LiveClip Sync'}
              className={`h-9 w-9 rounded-xl flex items-center justify-center transition cursor-pointer ${
                liveClipOpen
                  ? 'bg-cyan-500/25 text-cyan-300'
                  : isLight
                  ? 'hover:bg-slate-900/8 text-slate-700'
                  : 'hover:bg-white/10 text-white/80'
              }`}
            >
              <ClipboardCopy size={14} />
            </button>

            <button
              type="button"
              onClick={() => {
                playTactileClick();
                onToggleTray();
              }}
              title={isJa ? 'クイック設定' : 'Quick Settings'}
              className={`flex items-center justify-center gap-1.5 rounded-xl transition cursor-pointer ${
                isVertical ? 'flex-col py-1.5 w-10' : 'h-9 px-2.5'
              } ${
                trayOpen
                  ? isLight
                    ? 'bg-slate-900/12'
                    : 'bg-white/18'
                  : isLight
                  ? 'hover:bg-slate-900/8'
                  : 'hover:bg-white/10'
              }`}
            >
              <Icon
                name="Wifi"
                size={13}
                className={quickSettings.wifi ? 'os-accent-text' : 'opacity-40'}
              />
              <Icon
                name={soundEnabled && volume > 0 ? 'Volume2' : 'VolumeX'}
                size={13}
                className={soundEnabled && volume > 0 ? 'os-accent-text' : 'opacity-40'}
              />
            </button>

            <button
              type="button"
              onClick={() => {
                playTactileClick();
                onToggleCalendar();
              }}
              title={isJa ? '時計・カレンダー' : 'Clock & Calendar'}
              className={`rounded-xl transition cursor-pointer tabular-nums font-mono ${
                isVertical
                  ? 'w-10 py-1.5 flex flex-col items-center leading-tight text-[11px] font-bold'
                  : 'h-9 px-2.5 flex flex-col items-end justify-center leading-tight'
              } ${
                calendarOpen
                  ? isLight
                    ? 'bg-slate-900/12'
                    : 'bg-white/18'
                  : isLight
                  ? 'hover:bg-slate-900/8'
                  : 'hover:bg-white/10'
              }`}
            >
              {isVertical ? (
                <>
                  <span>{hoursStr || timeStr}</span>
                  <span className="opacity-75">{minsStr || ''}</span>
                </>
              ) : (
                <>
                  <span className="text-[11px] font-semibold">{timeStr}</span>
                  <span className="text-[9px] opacity-60 hidden sm:inline">{dateStr}</span>
                </>
              )}
            </button>
          </div>
        </motion.div>
      </div>
    </>
  );
};
