import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ClipboardCopy, Newspaper, Plus, Check, RotateCcw, ArrowLeft, ArrowRight, ArrowUp, ArrowDown, Trash2, Pin, Sun } from 'lucide-react';
import { useOS } from './OSContext';
import { formatWakeLockReasonLabel } from './wakeLockManager';
import { AppId, TASKBAR_APPS, WindowState, getLocalizedAppTitle } from './types';
import { Icon } from './Icon';
import { AppLogo } from './AppLogo';
import { AIAssistant } from './AIAssistant';
import {
  GLASISPECT_MATERIALS,
  Glassium6BetaConfig,
  buildGlasispectSurfaceStyle,
  isGemstoneMaterial,
  materialAcousticSynth,
  saveGlassium6BetaConfig,
} from './glasispectMaterialEngine';
import { PINNABLE_APPS_CATALOG } from './Glassium6BetaOverlay';
import { MaterialPhysicsSurface } from './MaterialPhysicsEngine';
import {
  DockEdge,
  DockHideMode,
  loadAndMigrateShellLayout,
  saveShellLayoutPersisted,
} from './shellLayout';
import {
  useShellEdgeReveal,
  getEdgeSensorPositionClass,
} from './useShellEdgeReveal';

export type TaskbarEdgePosition = DockEdge;
export type TaskbarHideMode = DockHideMode;

export interface NextGenTaskbarLayoutConfig {
  position: TaskbarEdgePosition;
  hideMode: TaskbarHideMode;
  floating: boolean;
}

export const NEXTGEN_BAR_EVENT = 'glassium-nextgen-bar-layout-changed';

const DOCK_PINNED_APPS_KEY = 'glassium_os6_dock_pinned_apps_v2';
export const DOCK_PINNED_APPS_EVENT = 'glassium-dock-pinned-apps-changed';

export const DEFAULT_NEXTGEN_BAR_CONFIG: NextGenTaskbarLayoutConfig = {
  position: 'bottom',
  hideMode: 'always',
  floating: true,
};

const ALL_DOCK_CATALOG: { appId: AppId; icon: string }[] = [
  { appId: 'browser', icon: 'browser' },
  { appId: 'explorer', icon: 'explorer' },
  { appId: 'notepad', icon: 'notepad' },
  { appId: 'terminal', icon: 'terminal' },
  { appId: 'synth', icon: 'synth' },
  { appId: 'entertainment', icon: 'entertainment' },
  { appId: 'game', icon: 'game' },
  { appId: 'glassblox', icon: 'glassblox' },
  { appId: 'chat', icon: 'chat' },
  { appId: 'ai', icon: 'ai' },
  { appId: 'calendar', icon: 'calendar' },
  { appId: 'weather', icon: 'weather' },
  { appId: 'clock', icon: 'clock' },
  { appId: 'calculator', icon: 'calculator' },
  { appId: 'paint', icon: 'paint' },
  { appId: 'studio', icon: 'studio' },
  { appId: 'appstore', icon: 'appstore' },
  { appId: 'taskmanager', icon: 'taskmanager' },
  { appId: 'settings', icon: 'settings' },
  { appId: 'retrocade', icon: 'game' },
];

export function loadDockPinnedApps(fallbackBetaPins?: AppId[]): AppId[] {
  try {
    const raw = localStorage.getItem(DOCK_PINNED_APPS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.filter((id): id is AppId => typeof id === 'string') as AppId[];
      }
    }
  } catch {
    // ignore storage errors
  }
  if (Array.isArray(fallbackBetaPins) && fallbackBetaPins.length > 0) {
    return [...fallbackBetaPins];
  }
  return TASKBAR_APPS.map((a) => a.appId);
}

export function saveDockPinnedApps(apps: AppId[]): void {
  try {
    localStorage.setItem(DOCK_PINNED_APPS_KEY, JSON.stringify(apps));
  } catch {
    // ignore storage errors
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(DOCK_PINNED_APPS_EVENT, { detail: apps }));
  }
}

export function loadNextGenTaskbarConfig(): NextGenTaskbarLayoutConfig {
  const canonical = loadAndMigrateShellLayout();
  return {
    position: canonical.dockEdge,
    hideMode: canonical.hideMode,
    floating: canonical.floating,
  };
}

export function saveNextGenTaskbarConfig(next: NextGenTaskbarLayoutConfig): void {
  saveShellLayoutPersisted({
    dockEdge: next.position,
    hideMode: next.hideMode,
    floating: next.floating,
    migratedFromLegacy: true,
  });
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
  startBtnRef: React.RefObject<HTMLButtonElement>;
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

function detectTargetEdge(clientX: number, clientY: number): TaskbarEdgePosition {
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const normLeft = clientX / Math.max(1, vw);
  const normRight = (vw - clientX) / Math.max(1, vw);
  const normTop = clientY / Math.max(1, vh);
  const normBottom = (vh - clientY) / Math.max(1, vh);

  // Give side edges a natural 24% snap corridor so dragging left/right effortlessly creates a Side Dock
  if (normLeft <= 0.24 && normLeft <= normTop && normLeft <= normBottom) return 'left';
  if (normRight <= 0.24 && normRight <= normTop && normRight <= normBottom) return 'right';
  if (normTop <= normBottom) return 'top';
  return 'bottom';
}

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
    shellLayout,
    setDockEdge,
    setDockFloating,
    setShellBarHidden,
    reportShellBarThickness,
    quickSettings,
    volume,
    soundEnabled,
    openApp,
    focusWindow,
    restoreWindow,
    closeWindow,
    taskViewOpen,
    toggleTaskView,
    triggerDynamicIsland,
    wakeLockState,
  } = useOS();

  const isJa = language === 'ja';
  const isLight = theme === 'light';
  const isGlass2 = uiStyle === 'glasispect2-glass';
  const isMaterial2 = uiStyle === 'glasispect2-material';

  const layoutCfg = useMemo<NextGenTaskbarLayoutConfig>(
    () => ({
      position: shellLayout.dockEdge,
      hideMode: shellLayout.hideMode,
      floating: shellLayout.floating,
    }),
    [shellLayout.dockEdge, shellLayout.hideMode, shellLayout.floating]
  );
  const [pinnedAppIds, setPinnedAppIds] = useState<AppId[]>(() =>
    loadDockPinnedApps(isMaterial2 ? betaCfg.pinnedApps : undefined)
  );
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [addSearch, setAddSearch] = useState('');
  const [draggedAppId, setDraggedAppId] = useState<AppId | null>(null);
  const [dragOverAppId, setDragOverAppId] = useState<AppId | null>(null);
  const [iconContextMenu, setIconContextMenu] = useState<{
    appId: AppId;
    x: number;
    y: number;
    isPinned: boolean;
  } | null>(null);

  // Ctrl + Drag to relocate Dock / Taskbar to Side Dock (Left / Right) or Top / Bottom
  const [ctrlDragTarget, setCtrlDragTarget] = useState<TaskbarEdgePosition | null>(null);
  const ctrlDragActiveRef = useRef(false);
  const pointerReorderSuppressClickRef = useRef(false);

  const [hoveredAppId, setHoveredAppId] = useState<string | null>(null);
  const [newsOpen, setNewsOpen] = useState(false);
  const [barMouse, setBarMouse] = useState<{ x: number; y: number }>({ x: 50, y: 50 });
  const barRef = useRef<HTMLDivElement | null>(null);
  const appStripRef = useRef<HTMLDivElement | null>(null);
  const searchBoxRef = useRef<HTMLDivElement | null>(null);
  const addMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onPinsChange = () => setPinnedAppIds(loadDockPinnedApps());
    window.addEventListener(DOCK_PINNED_APPS_EVENT, onPinsChange);
    return () => {
      window.removeEventListener(DOCK_PINNED_APPS_EVENT, onPinsChange);
    };
  }, []);

  // Close icon context menu / add-app popover on outside click
  useEffect(() => {
    if (!iconContextMenu && !addMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (iconContextMenu) setIconContextMenu(null);
      if (
        addMenuOpen &&
        addMenuRef.current &&
        !addMenuRef.current.contains(target) &&
        barRef.current &&
        !barRef.current.contains(target)
      ) {
        setAddMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [iconContextMenu, addMenuOpen]);

  const effectiveEdge: TaskbarEdgePosition = shellLayout.dockEdge;

  const effectiveFloating = useMemo(() => {
    // Side docks are sleek floating rails unless explicitly full-height sidebar
    if (effectiveEdge === 'left' || effectiveEdge === 'right') {
      return layoutCfg.floating;
    }
    if (isMaterial2 && betaCfg.taskbarVariant === 'taskbar') {
      return false;
    }
    return layoutCfg.floating;
  }, [effectiveEdge, isMaterial2, betaCfg.taskbarVariant, layoutCfg.floating]);

  const effectiveHideMode: TaskbarHideMode = shellLayout.hideMode;

  const isVertical = effectiveEdge === 'left' || effectiveEdge === 'right';

  // Report live measured bar thickness to single-source shellLayout via ResizeObserver
  useEffect(() => {
    const el = barRef.current;
    if (!el) return;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      const thickness = isVertical ? rect.width : rect.height;
      if (thickness >= 24 && thickness <= 140) {
        reportShellBarThickness(thickness);
      }
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => {
      ro.disconnect();
    };
  }, [isVertical, reportShellBarThickness]);

  // Filter out closed windows so apps always reopen cleanly
  const currentDesktopWindows = useMemo(
    () =>
      windows.filter(
        (w) => !w.closed && (!w.desktopId || w.desktopId === activeDesktopId)
      ),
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

  // Shared 4-edge dock relocation flow (used by Ctrl+Drag and Touch Long-Press on empty bar area)
  const beginEdgeRelocationDrag = (
    initialClientX: number,
    initialClientY: number,
    activePointerId?: number
  ) => {
    ctrlDragActiveRef.current = true;
    let latestEdge = detectTargetEdge(initialClientX, initialClientY);
    setCtrlDragTarget(latestEdge);

    const onMove = (ev: PointerEvent) => {
      if (activePointerId !== undefined && ev.pointerId !== activePointerId) return;
      latestEdge = detectTargetEdge(ev.clientX, ev.clientY);
      setCtrlDragTarget(latestEdge);
    };

    const cleanup = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
    };

    const onCancel = (ev: PointerEvent) => {
      if (activePointerId !== undefined && ev.pointerId !== activePointerId) return;
      cleanup();
      ctrlDragActiveRef.current = false;
      setCtrlDragTarget(null);
    };

    const onUp = (ev: PointerEvent) => {
      if (activePointerId !== undefined && ev.pointerId !== activePointerId) return;
      cleanup();
      ctrlDragActiveRef.current = false;
      setCtrlDragTarget(null);

      const isSideTarget = latestEdge === 'left' || latestEdge === 'right';
      setDockEdge(latestEdge);
      if (isSideTarget) {
        setDockFloating(true);
      }
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent(NEXTGEN_BAR_EVENT, {
            detail: {
              position: latestEdge,
              hideMode: effectiveHideMode,
              floating: isSideTarget ? true : layoutCfg.floating,
            },
          })
        );
      }

      if (isMaterial2) {
        saveGlassium6BetaConfig({
          ...betaCfg,
          taskbarVariant: isSideTarget
            ? 'side-dock'
            : betaCfg.taskbarVariant === 'side-dock' || betaCfg.taskbarVariant === 'sidebar'
            ? 'dock'
            : betaCfg.taskbarVariant,
        });
      }

      const edgeLabelsJa: Record<TaskbarEdgePosition, string> = {
        left: '左サイドドックへ切り替えました',
        right: '右サイドドックへ切り替えました',
        top: '上部ドックへ移動しました',
        bottom: '下部ドックへ移動しました',
      };
      const edgeLabelsEn: Record<TaskbarEdgePosition, string> = {
        left: 'Switched to Left Side Dock',
        right: 'Switched to Right Side Dock',
        top: 'Moved Dock to Top Edge',
        bottom: 'Moved Dock to Bottom Edge',
      };
      triggerDynamicIsland(
        isJa ? 'ドック配置を更新' : 'Dock Position Updated',
        isJa ? edgeLabelsJa[latestEdge] : edgeLabelsEn[latestEdge],
        'LayoutGrid',
        2600
      );
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
  };

  // Ctrl + Drag gesture OR Touch Long-Press (550ms) on empty bar background
  const startCtrlDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.ctrlKey && e.button === 0) {
      e.preventDefault();
      e.stopPropagation();
      beginEdgeRelocationDrag(e.clientX, e.clientY, e.pointerId);
      return;
    }

    if (e.pointerType !== 'touch') return;
    const targetEl = e.target as HTMLElement | null;
    if (targetEl?.closest('button, input, textarea, select, a, [data-dock-pinned-app-id]')) {
      return;
    }

    const pointerId = e.pointerId;
    const startX = e.clientX;
    const startY = e.clientY;
    let lastX = startX;
    let lastY = startY;
    let triggered = false;

    const cleanupHold = () => {
      window.clearTimeout(holdTimer);
      window.removeEventListener('pointermove', onHoldMove);
      window.removeEventListener('pointerup', onHoldEnd);
      window.removeEventListener('pointercancel', onHoldEnd);
    };

    const onHoldMove = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId || triggered) return;
      lastX = ev.clientX;
      lastY = ev.clientY;
      if (Math.hypot(ev.clientX - startX, ev.clientY - startY) > 12) {
        cleanupHold();
      }
    };

    const onHoldEnd = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      cleanupHold();
    };

    const holdTimer = window.setTimeout(() => {
      triggered = true;
      cleanupHold();
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        try {
          navigator.vibrate(18);
        } catch {
          // ignore unsupported vibration errors
        }
      }
      beginEdgeRelocationDrag(lastX, lastY, pointerId);
    }, 550);

    window.addEventListener('pointermove', onHoldMove);
    window.addEventListener('pointerup', onHoldEnd);
    window.addEventListener('pointercancel', onHoldEnd);
  };

  // Pin / Unpin / Reorder helpers
  const commitPinnedApps = (next: AppId[]) => {
    const deduped = Array.from(new Set(next));
    setPinnedAppIds(deduped);
    saveDockPinnedApps(deduped);
    if (isMaterial2) {
      saveGlassium6BetaConfig({
        ...betaCfg,
        pinnedApps: deduped.slice(0, 18),
      });
    }
  };

  const togglePinApp = (appId: AppId) => {
    if (pinnedAppIds.includes(appId)) {
      if (pinnedAppIds.length <= 1) return;
      commitPinnedApps(pinnedAppIds.filter((id) => id !== appId));
    } else {
      commitPinnedApps([...pinnedAppIds, appId]);
    }
  };

  const movePinnedApp = (appId: AppId, delta: -1 | 1) => {
    const idx = pinnedAppIds.indexOf(appId);
    if (idx === -1) return;
    const nextIdx = idx + delta;
    if (nextIdx < 0 || nextIdx >= pinnedAppIds.length) return;
    const copy = [...pinnedAppIds];
    const [removed] = copy.splice(idx, 1);
    copy.splice(nextIdx, 0, removed);
    commitPinnedApps(copy);
  };

  const reorderPinnedApps = (fromId: AppId, toId: AppId) => {
    if (fromId === toId) return;
    const fromIdx = pinnedAppIds.indexOf(fromId);
    const toIdx = pinnedAppIds.indexOf(toId);
    if (fromIdx === -1 || toIdx === -1) return;
    const copy = [...pinnedAppIds];
    const [moved] = copy.splice(fromIdx, 1);
    copy.splice(toIdx, 0, moved);
    commitPinnedApps(copy);
  };

  const anyFlyoutOpen =
    startOpen ||
    trayOpen ||
    calendarOpen ||
    liveClipOpen ||
    searchFocused ||
    aiOmniOpen ||
    newsOpen ||
    addMenuOpen ||
    Boolean(iconContextMenu);

  // Auto-hide whenever a maximized fullscreen window is active, in auto-hide mode,
  // or in smart-hide mode with a window overlapping the dock band.
  const shouldAutoHide =
    shellLayout.hasMaximizedWindow ||
    effectiveHideMode === 'auto-hide' ||
    (effectiveHideMode === 'smart-hide' && hasWindowOverlap);

  const edgeReveal = useShellEdgeReveal({
    edge: effectiveEdge,
    shouldAutoHide,
    lockVisible: anyFlyoutOpen || Boolean(ctrlDragTarget),
    barThickness: shellLayout.barThickness,
  });

  const isVisible = edgeReveal.isVisible;

  // Publish live auto-hide visibility to unified shellLayout store
  useEffect(() => {
    setShellBarHidden(!isVisible);
    return () => setShellBarHidden(false);
  }, [isVisible, setShellBarHidden]);

  const pinnedAppItems = useMemo(() => {
    return pinnedAppIds.map((id) => {
      const found = PINNABLE_APPS_CATALOG.find((a) => a.appId === id);
      return {
        appId: id,
        label: found ? (isJa ? found.labelJa : found.labelEn) : getLocalizedAppTitle(id, language),
        icon: found?.icon || id,
      };
    });
  }, [pinnedAppIds, isJa, language]);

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

  const catalogForPicker = useMemo(() => {
    const q = addSearch.trim().toLowerCase();
    const list = ALL_DOCK_CATALOG.map((item) => ({
      appId: item.appId,
      icon: item.icon,
      label: getLocalizedAppTitle(item.appId, language),
      isPinned: pinnedAppIds.includes(item.appId),
    }));
    if (!q) return list;
    return list.filter(
      (item) =>
        item.label.toLowerCase().includes(q) || item.appId.toLowerCase().includes(q)
    );
  }, [addSearch, language, pinnedAppIds]);

  const playTactileClick = () => {
    if (isMaterial2 && soundEnabled && betaCfg.materialSoundEnabled) {
      materialAcousticSynth.playClick(betaCfg.activeMaterial, volume / 100);
    }
  };

  // Surface styling per flagship UI model
  const activeMaterial = GLASISPECT_MATERIALS[betaCfg.activeMaterial] || GLASISPECT_MATERIALS.ruby;
  const isActiveGemstone = isMaterial2 && isGemstoneMaterial(activeMaterial.id);
  const barSurfaceStyle: React.CSSProperties = useMemo(() => {
    if (isMaterial2) {
      const refW = isVertical ? 60 : 620;
      const refH = isVertical ? 480 : 58;
      const localX = Math.round((barMouse.x / 100) * refW);
      const localY = Math.round((barMouse.y / 100) * refH);
      return {
        ...buildGlasispectSurfaceStyle(
          activeMaterial,
          localX,
          localY,
          betaCfg.diffuseLightIntensity,
          isLight
        ),
        backdropFilter: isActiveGemstone
          ? 'blur(26px) saturate(195%) contrast(1.06)'
          : 'blur(22px) saturate(155%)',
        WebkitBackdropFilter: isActiveGemstone
          ? 'blur(26px) saturate(195%) contrast(1.06)'
          : 'blur(22px) saturate(155%)',
      };
    }
    if (isGlass2) {
      return {
        '--lens-x': `${barMouse.x}%`,
        '--lens-y': `${barMouse.y}%`,
      } as React.CSSProperties;
    }
    return {
      background: isLight
        ? 'linear-gradient(180deg, rgba(255,255,255,0.82) 0%, rgba(236,240,246,0.78) 100%)'
        : 'linear-gradient(180deg, rgba(24,28,38,0.8) 0%, rgba(15,18,26,0.88) 100%)',
      backdropFilter: 'blur(24px) saturate(180%)',
      WebkitBackdropFilter: 'blur(24px) saturate(180%)',
      boxShadow: isLight
        ? '0 14px 36px rgba(15,23,42,0.12), inset 0 1px 0 rgba(255,255,255,0.9)'
        : '0 16px 42px rgba(0,0,0,0.52), inset 0 1px 0 rgba(255,255,255,0.16)',
    };
  }, [
    isMaterial2,
    isGlass2,
    isLight,
    isVertical,
    isActiveGemstone,
    activeMaterial,
    betaCfg.diffuseLightIntensity,
    barMouse,
  ]);

  // Positioning & hide-slide animation offsets per edge (auto-expands to max viewport width/height, then scrolls)
  const containerPosClass = useMemo(() => {
    if (effectiveEdge === 'bottom') {
      return effectiveFloating
        ? 'fixed bottom-3 left-1/2 -translate-x-1/2 z-[600] max-w-[calc(100vw-24px)]'
        : 'fixed bottom-0 inset-x-0 z-[600] w-screen';
    }
    if (effectiveEdge === 'top') {
      return effectiveFloating
        ? 'fixed top-3 left-1/2 -translate-x-1/2 z-[600] max-w-[calc(100vw-24px)]'
        : 'fixed top-0 inset-x-0 z-[600] w-screen';
    }
    if (effectiveEdge === 'left') {
      return effectiveFloating
        ? 'fixed left-3 top-1/2 -translate-y-1/2 z-[600] max-h-[calc(100vh-24px)]'
        : 'fixed left-0 inset-y-0 z-[600] h-screen';
    }
    return effectiveFloating
      ? 'fixed right-3 top-1/2 -translate-y-1/2 z-[600] max-h-[calc(100vh-24px)]'
      : 'fixed right-0 inset-y-0 z-[600] h-screen';
  }, [effectiveEdge, effectiveFloating]);

  const hiddenTransform = useMemo(() => {
    if (effectiveEdge === 'bottom') return { y: 84, x: 0, opacity: 0 };
    if (effectiveEdge === 'top') return { y: -84, x: 0, opacity: 0 };
    if (effectiveEdge === 'left') return { x: -84, y: 0, opacity: 0 };
    return { x: 84, y: 0, opacity: 0 };
  }, [effectiveEdge]);

  const popoverAnchorClass = useMemo(() => {
    const base = 'fixed transition-[left,right,top,bottom] duration-200';
    if (effectiveEdge === 'top') return `${base} top-20 left-1/2 -translate-x-1/2`;
    if (effectiveEdge === 'left') return `${base} left-[80px] top-1/2 -translate-y-1/2`;
    if (effectiveEdge === 'right') return `${base} right-[80px] top-1/2 -translate-y-1/2`;
    return `${base} bottom-20 left-1/2 -translate-x-1/2`;
  }, [effectiveEdge]);

  const showSearch = !isMaterial2 || betaCfg.showSearchUI;
  const showAI = !isMaterial2 || betaCfg.showAIButton;
  const showNews = isMaterial2 && betaCfg.showNewsButton;

  const [hoursStr, minsStr] = timeStr.split(':');

  const handleStripWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (!isVertical && appStripRef.current && Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
      appStripRef.current.scrollLeft += e.deltaY;
    }
  };

  const renderAppTile = (
    appId: string,
    iconName: string,
    label: string,
    isInstalled: boolean,
    isPinned: boolean
  ) => {
    const wins = currentDesktopWindows.filter((w) => w.appId === appId);
    const isRunning = wins.length > 0;
    const anyVisible = wins.some((w) => !w.minimized);
    const isHovered = hoveredAppId === appId;
    const isDropTarget = dragOverAppId === appId && draggedAppId !== appId;

    const handleTilePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
      if (!isPinned || isInstalled || e.ctrlKey || e.button !== 0 || ctrlDragTarget) return;
      const pointerId = e.pointerId;
      const startX = e.clientX;
      const startY = e.clientY;
      let dragging = false;
      let targetAppId: AppId | null = null;

      const cleanup = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onCancel);
      };

      const onMove = (ev: PointerEvent) => {
        if (ev.pointerId !== pointerId) return;
        const dist = Math.hypot(ev.clientX - startX, ev.clientY - startY);
        if (!dragging && dist >= 12) {
          dragging = true;
          pointerReorderSuppressClickRef.current = true;
          setDraggedAppId(appId as AppId);
        }
        if (dragging) {
          const el = document.elementFromPoint(ev.clientX, ev.clientY);
          const tile = el?.closest('[data-dock-pinned-app-id]') as HTMLElement | null;
          const hoveredId = tile?.getAttribute('data-dock-pinned-app-id') as AppId | null;
          targetAppId = hoveredId && hoveredId !== appId ? hoveredId : null;
          setDragOverAppId(targetAppId);
        }
      };

      const onUp = (ev: PointerEvent) => {
        if (ev.pointerId !== pointerId) return;
        cleanup();
        if (dragging) {
          if (targetAppId && targetAppId !== appId) {
            reorderPinnedApps(appId as AppId, targetAppId);
          }
          setDraggedAppId(null);
          setDragOverAppId(null);
          window.setTimeout(() => {
            pointerReorderSuppressClickRef.current = false;
          }, 120);
        }
      };

      const onCancel = (ev: PointerEvent) => {
        if (ev.pointerId !== pointerId) return;
        cleanup();
        if (dragging) {
          setDraggedAppId(null);
          setDragOverAppId(null);
          window.setTimeout(() => {
            pointerReorderSuppressClickRef.current = false;
          }, 120);
        }
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onCancel);
    };

    return (
      <div
        key={`${isInstalled ? 'inst-' : ''}${appId}`}
        data-dock-pinned-app-id={isPinned && !isInstalled ? appId : undefined}
        onPointerDown={handleTilePointerDown}
        onContextMenu={(e) => {
          if (isInstalled) return;
          e.preventDefault();
          e.stopPropagation();
          const vw = window.innerWidth;
          const vh = window.innerHeight;
          const menuW = 200;
          const menuH = 172;
          setIconContextMenu({
            appId: appId as AppId,
            isPinned,
            x: Math.max(12, Math.min(vw - menuW - 12, e.clientX)),
            y: Math.max(12, Math.min(vh - menuH - 12, e.clientY - (effectiveEdge === 'bottom' ? menuH : 0))),
          });
        }}
        className={`relative flex items-center justify-center shrink-0 transition-transform ${
          isDropTarget
            ? isVertical
              ? 'ring-2 ring-cyan-400/80 rounded-xl scale-105'
              : 'ring-2 ring-cyan-400/80 rounded-xl scale-105'
            : ''
        } ${draggedAppId === appId ? 'opacity-45 scale-95' : ''}`}
        onMouseEnter={() => setHoveredAppId(appId)}
        onMouseLeave={() => setHoveredAppId((prev) => (prev === appId ? null : prev))}
      >
        <button
          type="button"
          draggable={false}
          onClick={(e) => {
            if (e.ctrlKey || pointerReorderSuppressClickRef.current) return;
            playTactileClick();
            if (isInstalled) onInstalledAppClick(appId);
            else onAppClick(appId as AppId);
          }}
          title={
            isPinned && !isInstalled
              ? isJa
                ? `${label}（ドラッグで並び替え / 右クリックで削除）`
                : `${label} (Drag to reorder · Right-click to edit)`
              : label
          }
          className={`group relative flex items-center justify-center rounded-xl transition-all duration-150 cursor-pointer h-11 w-11 ${
            anyVisible
              ? isLight
                ? 'bg-slate-900/12'
                : 'bg-white/16'
              : isLight
              ? 'hover:bg-slate-900/8'
              : 'hover:bg-white/10'
          }`}
        >
          <Icon name={iconName} size={28} />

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
          {isHovered && wins.length > 0 && !draggedAppId && !iconContextMenu && (
            <motion.div
              initial={{ opacity: 0, scale: 0.94, y: effectiveEdge === 'top' ? -6 : 6 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94 }}
              transition={{ duration: 0.14 }}
              className={`liquid-glass-menu absolute z-[780] flex gap-2 p-2 ${
                isLight ? 'text-slate-900' : 'text-white'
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
                        ? 'bg-white/75 border-slate-900/10'
                        : 'bg-slate-900/65 border-white/12'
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
                        className="w-5 h-5 rounded-md flex items-center justify-center opacity-70 hover:opacity-100 hover:bg-rose-500 hover:text-white transition cursor-pointer shrink-0"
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
                      <span className="text-[9px] opacity-75 font-mono">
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
      {/* Ctrl + Drag Edge Drop-Zone Preview Overlay */}
      {typeof document !== 'undefined' &&
        ctrlDragTarget &&
        createPortal(
          <div className="fixed inset-0 z-[9990] pointer-events-none select-none">
            <div className="absolute inset-0 bg-slate-950/25 backdrop-blur-[2px]" />
            <div
              className={`fixed rounded-3xl border-2 border-cyan-300/80 bg-cyan-400/20 backdrop-blur-xl shadow-[0_0_48px_rgba(34,211,238,0.35)] flex items-center justify-center transition-all duration-150 ${
                ctrlDragTarget === 'left'
                  ? 'left-3 top-1/2 -translate-y-1/2 w-[68px] h-[min(78vh,620px)]'
                  : ctrlDragTarget === 'right'
                  ? 'right-3 top-1/2 -translate-y-1/2 w-[68px] h-[min(78vh,620px)]'
                  : ctrlDragTarget === 'top'
                  ? 'top-3 left-1/2 -translate-x-1/2 h-[60px] w-[min(86vw,780px)]'
                  : 'bottom-3 left-1/2 -translate-x-1/2 h-[60px] w-[min(86vw,780px)]'
              }`}
            >
              <span
                className={`px-3 py-1 rounded-full bg-slate-950/80 text-white text-xs font-bold whitespace-nowrap shadow-lg ${
                  ctrlDragTarget === 'left' || ctrlDragTarget === 'right'
                    ? 'absolute left-1/2 -translate-x-1/2'
                    : ''
                }`}
              >
                {ctrlDragTarget === 'left'
                  ? isJa
                    ? '左サイドドックへ配置'
                    : 'Drop for Left Side Dock'
                  : ctrlDragTarget === 'right'
                  ? isJa
                    ? '右サイドドックへ配置'
                    : 'Drop for Right Side Dock'
                  : ctrlDragTarget === 'top'
                  ? isJa
                    ? '上部へ配置'
                    : 'Drop for Top Bar'
                  : isJa
                  ? '下部へ配置'
                  : 'Drop for Bottom Dock'}
              </span>
            </div>
          </div>,
          document.body
        )}

      {/* Dock Icon Right-Click Context Menu */}
      {typeof document !== 'undefined' &&
        iconContextMenu &&
        createPortal(
          <div
            style={{ position: 'fixed', left: iconContextMenu.x, top: iconContextMenu.y, zIndex: 9995 }}
            onMouseDown={(e) => e.stopPropagation()}
            className={`liquid-glass-menu w-52 p-2 text-xs select-none ${
              isLight ? 'text-slate-900' : 'text-white'
            }`}
          >
            <div className="px-2.5 py-1.5 text-[11px] font-bold opacity-80 truncate border-b border-current/10 mb-1">
              {getLocalizedAppTitle(iconContextMenu.appId, language)}
            </div>

            <button
              type="button"
              onClick={() => {
                onAppClick(iconContextMenu.appId);
                setIconContextMenu(null);
              }}
              className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-xl text-left transition cursor-pointer ${
                isLight ? 'hover:bg-slate-900/10' : 'hover:bg-white/12'
              }`}
            >
              <Icon name="ExternalLink" size={13} fluent={false} />
              <span>{isJa ? 'アプリを開く' : 'Open App'}</span>
            </button>

            {iconContextMenu.isPinned && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    movePinnedApp(iconContextMenu.appId, -1);
                    setIconContextMenu(null);
                  }}
                  className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-xl text-left transition cursor-pointer ${
                    isLight ? 'hover:bg-slate-900/10' : 'hover:bg-white/12'
                  }`}
                >
                  {isVertical ? <ArrowUp size={13} /> : <ArrowLeft size={13} />}
                  <span>{isVertical ? (isJa ? '上へ移動' : 'Move Up') : isJa ? '左へ移動' : 'Move Left'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    movePinnedApp(iconContextMenu.appId, 1);
                    setIconContextMenu(null);
                  }}
                  className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-xl text-left transition cursor-pointer ${
                    isLight ? 'hover:bg-slate-900/10' : 'hover:bg-white/12'
                  }`}
                >
                  {isVertical ? <ArrowDown size={13} /> : <ArrowRight size={13} />}
                  <span>{isVertical ? (isJa ? '下へ移動' : 'Move Down') : isJa ? '右へ移動' : 'Move Right'}</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => {
                togglePinApp(iconContextMenu.appId);
                setIconContextMenu(null);
              }}
              className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-xl text-left transition cursor-pointer mt-0.5 ${
                iconContextMenu.isPinned
                  ? 'text-rose-400 hover:bg-rose-500/15'
                  : 'text-cyan-400 hover:bg-cyan-500/15'
              }`}
            >
              {iconContextMenu.isPinned ? <Trash2 size={13} /> : <Pin size={13} />}
              <span>
                {iconContextMenu.isPinned
                  ? isJa
                    ? 'ドックから削除'
                    : 'Remove from Dock'
                  : isJa
                  ? 'ドックに追加'
                  : 'Pin to Dock'}
              </span>
            </button>
          </div>,
          document.body
        )}

      {/* Dock App Picker Popover (+ Button: Add / Remove / Reset Dock Apps) */}
      <AnimatePresence>
        {addMenuOpen && (
          <motion.div
            ref={addMenuRef}
            initial={{ opacity: 0, scale: 0.95, y: effectiveEdge === 'top' ? -8 : 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95 }}
            transition={{ duration: 0.16 }}
            className={`liquid-glass-menu ${popoverAnchorClass} z-[760] w-[min(92vw,420px)] p-4 ${
              isLight ? 'text-slate-900' : 'text-white'
            }`}
          >
            <div className="flex items-center justify-between gap-2 mb-3">
              <div>
                <div className="text-xs font-bold">
                  {isJa ? 'ドックのアプリを編集' : 'Customize Dock Apps'}
                </div>
                <div className="text-[10px] opacity-70">
                  {isJa
                    ? 'クリックで追加/削除 · アイコンはドラッグで並び替え可能'
                    : 'Click to pin/unpin · Drag dock icons to reorder'}
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => commitPinnedApps(TASKBAR_APPS.map((a) => a.appId))}
                  title={isJa ? '初期構成に戻す' : 'Reset to Defaults'}
                  className="liquid-glass-menu-btn h-7 px-2 text-[10px] flex items-center gap-1"
                >
                  <RotateCcw size={11} />
                  <span>{isJa ? '戻す' : 'Reset'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setAddMenuOpen(false)}
                  className="p-1 rounded-lg opacity-75 hover:opacity-100 cursor-pointer"
                >
                  <Icon name="X" size={14} fluent={false} />
                </button>
              </div>
            </div>

            <div
              className={`flex items-center gap-2 px-3 h-9 rounded-xl border mb-3 ${
                isLight
                  ? 'bg-white/80 border-slate-900/15 text-slate-900'
                  : 'bg-slate-900/65 border-white/15 text-white'
              }`}
            >
              <Icon name="Search" size={13} fluent={false} className="opacity-70 shrink-0" />
              <input
                type="text"
                value={addSearch}
                onChange={(e) => setAddSearch(e.target.value)}
                placeholder={isJa ? '追加するアプリを検索...' : 'Filter apps...'}
                className="flex-1 bg-transparent text-xs outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-1.5 max-h-64 overflow-y-auto no-scrollbar pr-0.5">
              {catalogForPicker.map((item) => (
                <button
                  key={item.appId}
                  type="button"
                  onClick={() => togglePinApp(item.appId)}
                  className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl border text-left transition cursor-pointer ${
                    item.isPinned
                      ? isLight
                        ? 'bg-sky-500/18 border-sky-500/45 text-slate-900'
                        : 'bg-cyan-500/20 border-cyan-400/45 text-white'
                      : isLight
                      ? 'bg-white/65 hover:bg-white/90 border-slate-900/10 text-slate-800'
                      : 'bg-slate-900/55 hover:bg-slate-800/75 border-white/10 text-slate-100'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Icon name={item.icon} size={20} />
                    <span className="text-xs font-semibold truncate">{item.label}</span>
                  </div>
                  <span
                    className={`w-5 h-5 rounded-md flex items-center justify-center shrink-0 ${
                      item.isPinned
                        ? 'bg-cyan-400 text-slate-950'
                        : isLight
                        ? 'bg-slate-900/10 text-slate-600'
                        : 'bg-white/10 text-white/65'
                    }`}
                  >
                    {item.isPinned ? <Check size={12} /> : <Plus size={12} />}
                  </span>
                </button>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Non-intrusive centered screen-edge wake sensor (only mounted when hidden) */}
      {shouldAutoHide && !isVisible && (
        <div
          aria-label={isJa ? 'タスクバーを表示' : 'Reveal taskbar'}
          {...edgeReveal.sensorProps}
          className={getEdgeSensorPositionClass(effectiveEdge)}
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
            className={`liquid-glass-menu ${popoverAnchorClass} z-[750] w-[min(92vw,440px)] p-4 ${
              isLight ? 'text-slate-900' : 'text-white'
            }`}
          >
            <div
              className={`flex items-center gap-2.5 px-3 py-2 rounded-2xl border ${
                isLight
                  ? 'bg-white/80 border-slate-900/15'
                  : 'bg-slate-900/70 border-white/18'
              }`}
            >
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
                className="w-full bg-transparent text-xs font-medium outline-none"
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
                    isLight
                      ? 'bg-white/60 hover:bg-white/90'
                      : 'bg-slate-900/50 hover:bg-slate-800/75'
                  }`}
                >
                  <Icon name={app.appId} size={24} />
                  <span className="text-xs font-semibold truncate">{app.label}</span>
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
            className={`liquid-glass-menu ${popoverAnchorClass} z-[755] w-[min(92vw,420px)] p-4 ${
              isLight ? 'text-slate-900' : 'text-white'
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
                className="opacity-70 hover:opacity-100 cursor-pointer"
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
            className={`liquid-glass-menu ${popoverAnchorClass} z-[755] w-[min(92vw,380px)] p-4 ${
              isLight ? 'text-slate-900' : 'text-white'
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
                className="opacity-70 hover:opacity-100 cursor-pointer"
              >
                <Icon name="X" size={14} />
              </button>
            </div>
            <div className="space-y-2 text-xs">
              <div
                className={`p-2.5 rounded-xl border ${
                  isLight ? 'bg-white/70 border-slate-900/10' : 'bg-slate-900/55 border-white/12'
                }`}
              >
                <div className="font-bold">
                  {isJa ? 'Glasispect UI 2: Material — ルビー標準＆完全統合' : 'Glasispect UI 2: Material — Ruby Flagship Studio'}
                </div>
                <p className="text-[11px] opacity-80 mt-1">
                  {isJa
                    ? 'Ctrl+ドラッグでドックやタスクバーを左右サイドドックへ自由に移動できます。'
                    : 'Hold Ctrl and drag the Dock or Taskbar to snap into a Left or Right Side Dock.'}
                </p>
              </div>
              <div
                className={`p-2.5 rounded-xl border ${
                  isLight ? 'bg-white/70 border-slate-900/10' : 'bg-slate-900/55 border-white/12'
                }`}
              >
                <div className="font-bold">
                  {isJa ? '2.5D すりガラスアイコン標準搭載' : '2.5D Frosted Glass Icons Across All Modes'}
                </div>
                <p className="text-[11px] opacity-80 mt-1">
                  {isJa
                    ? '設定のパーソナライズから、いつでも旧クラシックアイコンへ切り替えることも可能です。'
                    : 'Switch effortlessly between 2.5D Frosted Glass and Classic icons anytime in Personalization.'}
                </p>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Next-Gen Dock / Side Dock / Taskbar Container */}
      <div className={containerPosClass}>
        <motion.div
          ref={barRef}
          initial={false}
          animate={isVisible ? { x: 0, y: 0, opacity: 1 } : hiddenTransform}
          transition={{ type: 'spring', stiffness: 360, damping: 32, mass: 0.85 }}
          onPointerDown={startCtrlDrag}
          onPointerEnter={edgeReveal.barProps.onPointerEnter}
          onPointerLeave={() => {
            edgeReveal.barProps.onPointerLeave();
            setHoveredAppId(null);
          }}
          onFocusCapture={edgeReveal.barProps.onFocusCapture}
          onBlurCapture={edgeReveal.barProps.onBlurCapture}
          onMouseMove={(e) => {
            if ((!isGlass2 && !isMaterial2) || !barRef.current) return;
            const rect = barRef.current.getBoundingClientRect();
            setBarMouse({
              x: ((e.clientX - rect.left) / Math.max(1, rect.width)) * 100,
              y: ((e.clientY - rect.top) / Math.max(1, rect.height)) * 100,
            });
          }}
          title={
            isJa
              ? 'Ctrl+ドラッグ または空き領域の長押しで上下左右のドックへ移動'
              : 'Hold Ctrl + Drag or long-press empty bar to move Dock to any edge'
          }
          style={{
            ...barSurfaceStyle,
            borderRadius: isMaterial2 && effectiveFloating ? 0 : effectiveFloating ? 26 : 0,
            pointerEvents: isVisible ? 'auto' : 'none',
          }}
          className={`relative flex items-center select-none overflow-hidden ${
            isGlass2 ? 'glass2-liquid-surface' : ''
          } ${isMaterial2 && effectiveFloating ? 'material2-bevel-bar' : ''} ${
            isVertical
              ? `flex-col py-2.5 px-1.5 gap-2 ${
                  effectiveFloating ? 'rounded-[26px] w-[64px] max-h-[calc(100vh-24px)]' : 'w-[64px] h-full'
                }`
              : `flex-row px-3 py-1.5 gap-2 ${
                  effectiveFloating ? 'rounded-[26px] h-[62px] max-w-[calc(100vw-24px)]' : 'h-[58px] w-full'
                }`
          } ${isLight ? 'text-slate-900' : 'text-white'}`}
        >
          {/* Glasispect UI 2: Material Real-Time WebGL 13-Material Shader Layer on Taskbar/Dock */}
          {isMaterial2 && (
            <MaterialPhysicsSurface
              materialId={activeMaterial.id}
              focused={edgeReveal.isRevealed || startOpen || trayOpen}
              isLight={isLight}
              bevelPx={effectiveFloating ? 6 : 4}
              className="z-[0]"
            />
          )}

          {/* Left / Top Section: Start + Search + TaskView (M3 Tonal Controls) */}
          <div className={`relative z-[2] flex items-center gap-1.5 shrink-0 ${isVertical ? 'flex-col' : 'flex-row'}`}>
            <button
              ref={startBtnRef}
              type="button"
              onClick={(e) => {
                if (e.ctrlKey) return;
                playTactileClick();
                onStartClick(e);
              }}
              title={isJa ? 'GlassiumOS 6 スタート' : 'GlassiumOS 6 Start'}
              className={`h-11 w-11 rounded-2xl flex items-center justify-center transition-all duration-150 cursor-pointer ${
                startOpen
                  ? isLight
                    ? 'bg-sky-500/18 ring-1 ring-sky-500/45 scale-95'
                    : 'bg-sky-400/22 ring-1 ring-sky-300/45 scale-95'
                  : isLight
                  ? 'hover:bg-slate-900/8'
                  : 'hover:bg-white/12'
              }`}
            >
              <AppLogo size={24} glow={startOpen} />
            </button>

            {showSearch && (
              <button
                type="button"
                onClick={(e) => {
                  if (e.ctrlKey) return;
                  playTactileClick();
                  onSearchFocusChange(!searchFocused);
                }}
                title={isJa ? '検索 / AI コマンド' : 'Search / AI'}
                className={`flex items-center justify-center gap-2 rounded-full transition cursor-pointer whitespace-nowrap ${
                  isVertical ? 'h-10 w-10' : 'h-10 px-3.5'
                } ${
                  searchFocused
                    ? isLight
                      ? 'bg-sky-500/18 text-sky-700 ring-1 ring-sky-500/45'
                      : 'bg-sky-400/22 text-sky-200 ring-1 ring-sky-300/45'
                    : isLight
                    ? 'bg-slate-900/[0.06] hover:bg-slate-900/10 text-slate-700'
                    : 'bg-white/[0.08] hover:bg-white/[0.14] text-white/85'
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
              onClick={(e) => {
                if (e.ctrlKey) return;
                playTactileClick();
                toggleTaskView();
              }}
              title={isJa ? '仮想デスクトップ' : 'Virtual Desktops'}
              className={`h-10 w-10 rounded-full flex items-center justify-center transition cursor-pointer ${
                taskViewOpen
                  ? isLight
                    ? 'bg-sky-500/18 text-sky-700 ring-1 ring-sky-500/40'
                    : 'bg-sky-400/22 text-sky-200 ring-1 ring-sky-300/40'
                  : isLight
                  ? 'hover:bg-slate-900/8 text-slate-700'
                  : 'hover:bg-white/10 text-white/80'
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

          {/* Center Section: Expandable & Scrollable Pinned + Running + Installed Apps */}
          <div
            ref={appStripRef}
            onWheel={handleStripWheel}
            className={`flex items-center gap-1 flex-1 min-w-0 min-h-0 ${
              isVertical
                ? 'flex-col overflow-y-auto no-scrollbar max-h-[calc(100vh-280px)]'
                : 'flex-row overflow-x-auto no-scrollbar max-w-[calc(100vw-320px)]'
            }`}
          >
            {pinnedAppItems.map((app) => renderAppTile(app.appId, app.icon, app.label, false, true))}

            {extraOpenWindows.map((win) =>
              renderAppTile(
                win.appId,
                win.appId,
                getLocalizedAppTitle(win.appId, language, win.title),
                false,
                false
              )
            )}

            {installedApps
              .filter(
                (app, idx, arr) =>
                  !pinnedAppItems.some((p) => p.appId === app.appId) &&
                  arr.findIndex((x) => (x.id || x.appId) === (app.id || app.appId)) === idx
              )
              .slice(0, 4)
              .map((app) => renderAppTile(app.id || app.appId, app.icon, app.name, true, false))}
          </div>

          {/* Add / Manage Dock Apps Button */}
          <button
            type="button"
            onClick={(e) => {
              if (e.ctrlKey) return;
              playTactileClick();
              setAddMenuOpen((v) => !v);
            }}
            title={isJa ? 'アプリをドックに追加・削除' : 'Add or Remove Dock Apps'}
            className={`h-8 w-8 rounded-xl flex items-center justify-center shrink-0 transition cursor-pointer ${
              addMenuOpen
                ? 'bg-cyan-500/25 text-cyan-300 ring-1 ring-cyan-400/45'
                : isLight
                ? 'bg-slate-900/[0.06] hover:bg-slate-900/12 text-slate-700'
                : 'bg-white/[0.08] hover:bg-white/[0.16] text-white/85'
            }`}
          >
            <Plus size={15} />
          </button>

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
                onClick={(e) => {
                  if (e.ctrlKey) return;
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
              onClick={(e) => {
                if (e.ctrlKey) return;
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

            {wakeLockState.active && (
              <button
                type="button"
                onClick={(e) => {
                  if (e.ctrlKey) return;
                  playTactileClick();
                  openApp('settings');
                }}
                title={
                  isJa
                    ? `画面スリープ防止中（${wakeLockState.activeReasons
                        .map((r) => formatWakeLockReasonLabel(r, true))
                        .join(' / ')}）${
                        wakeLockState.mode === 'fallback-video' ? ' [無音動画フォールバック]' : ''
                      } — クリックで設定を開く`
                    : `Screen Wake Lock Active (${wakeLockState.activeReasons
                        .map((r) => formatWakeLockReasonLabel(r, false))
                        .join(' / ')})${
                        wakeLockState.mode === 'fallback-video' ? ' [Silent Video Fallback]' : ''
                      } — Click to open Settings`
                }
                aria-label={isJa ? '画面スリープ防止中' : 'Screen Wake Lock Active'}
                className={`relative flex items-center justify-center gap-1 rounded-xl border transition cursor-pointer ${
                  isVertical ? 'w-10 h-9' : 'h-9 px-2'
                } ${
                  isLight
                    ? 'bg-amber-500/15 border-amber-500/35 text-amber-700 hover:bg-amber-500/25'
                    : 'bg-amber-400/18 border-amber-300/35 text-amber-200 hover:bg-amber-400/25'
                }`}
              >
                <Sun size={13} className="shrink-0" />
                <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse shrink-0" />
              </button>
            )}

            <button
              type="button"
              onClick={(e) => {
                if (e.ctrlKey) return;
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
              onClick={(e) => {
                if (e.ctrlKey) return;
                playTactileClick();
                onToggleCalendar();
              }}
              title={isJa ? '時計・カレンダー' : 'Clock & Calendar'}
              className={`shrink-0 rounded-xl transition cursor-pointer tabular-nums font-mono ${
                isVertical
                  ? 'w-11 py-1.5 flex flex-col items-center leading-tight text-[11px] font-bold'
                  : 'h-10 px-3 flex flex-col items-end justify-center leading-tight'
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
                  <span className="opacity-80">{minsStr || ''}</span>
                </>
              ) : (
                <>
                  <span className="text-[12px] font-bold whitespace-nowrap">{timeStr}</span>
                  <span className="text-[10.5px] opacity-85 whitespace-nowrap">{dateStr}</span>
                </>
              )}
            </button>
          </div>
        </motion.div>
      </div>
    </>
  );
};
