import React, { Component, useRef, useState, useEffect, ReactNode } from 'react';
import { WindowState, AppId, OSLanguage, getLocalizedAppTitle } from './types';
import { useOS } from './OSContext';
import { Icon } from './Icon';
import { MaterialSymbolIcon } from './materialSymbolMap';
import { triggerLiquidGlassWave } from './LiquidGlassWaveEngine';
import { WindowMorphProvider } from './WindowMorphDock';
import { MaterialPhysicsSurface, playMaterialPhysicsSound } from './MaterialPhysicsEngine';

interface Props {
  win: WindowState;
  isHidden?: boolean;
  children: ReactNode;
}

interface BoundaryProps {
  appId: AppId | string;
  title: string;
  language: OSLanguage;
  onClose: () => void;
  children: ReactNode;
}

interface BoundaryState {
  hasError: boolean;
  message: string;
}

class WindowAppErrorBoundary extends Component<BoundaryProps, BoundaryState> {
  state: BoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): BoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Unexpected application error.',
    };
  }

  componentDidCatch(error: Error) {
    console.warn(`[WindowAppErrorBoundary:${this.props.appId}]`, error);
  }

  render() {
    if (this.state.hasError) {
      const isJa = this.props.language === 'ja';
      return (
        <div className="h-full w-full flex items-center justify-center p-6 bg-slate-950/90 text-white select-none">
          <div className="max-w-md w-full rounded-2xl border border-white/15 bg-white/[0.06] backdrop-blur-xl p-6 space-y-4 shadow-2xl">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-500/20 border border-rose-400/35 flex items-center justify-center text-rose-300 shrink-0">
                <MaterialSymbolIcon name="warning" size={22} />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold truncate">
                  {isJa
                    ? `${this.props.title} の描画中にエラーが発生しました`
                    : `An error occurred while rendering ${this.props.title}`}
                </div>
                <div className="text-[11px] text-white/60">
                  {isJa
                    ? 'OS全体は正常に稼働しています'
                    : 'The rest of the OS continues running normally'}
                </div>
              </div>
            </div>
            <div className="p-3 rounded-xl bg-black/40 border border-white/10 text-[11px] font-mono text-rose-200/90 break-words max-h-28 overflow-y-auto">
              {this.state.message}
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={this.props.onClose}
                className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold transition cursor-pointer whitespace-nowrap"
              >
                {isJa ? 'ウィンドウを閉じる' : 'Close Window'}
              </button>
              <button
                type="button"
                onClick={() => this.setState({ hasError: false, message: '' })}
                className="px-4 py-2 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 text-xs font-bold transition cursor-pointer whitespace-nowrap"
              >
                {isJa ? '再読み込み' : 'Reload'}
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const MIN_W = 320;
const MIN_H = 220;

type ResizeDir = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

type SnapZone =
  | 'left'
  | 'right'
  | 'maximize'
  | 'top-left'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-right'
  | 'three-left'
  | 'three-center'
  | 'three-right'
  | null;

export const WindowFrame: React.FC<Props> = ({ win, isHidden, children }) => {
  const {
    focusWindow,
    closeWindow,
    minimizeWindow,
    toggleMaximize,
    updateWindowRect,
    getTopWindowId,
    shellMode,
    uiStyle,
    theme,
    language,
    volume,
    soundEnabled,
    liteMode,
    shellLayout,
    isMobileClient: isMobileFromOS,
  } = useOS();

  const isMobileClient = Boolean(isMobileFromOS || shellMode === 'android' || shellMode === 'ios');
  const isGlasispect2Glass = uiStyle === 'glasispect2-glass';
  const isGlasispect2Material = uiStyle === 'glasispect2-material';

  const isJa = language === 'ja';
  const displayTitle = getLocalizedAppTitle(win.appId, language, win.title);
  const isLight = theme === 'light';
  const isFocused = getTopWindowId() === win.id;
  const [dragging, setDragging] = useState(false);
  const [resizing, setResizing] = useState<ResizeDir | null>(null);
  const [snapPreview, setSnapPreview] = useState<SnapZone>(null);
  const snapPreviewRef = useRef<SnapZone>(null);
  const [showSnapFlyout, setShowSnapFlyout] = useState(false);
  const snapFlyoutTimer = useRef<number | null>(null);
  const [altLensHeld, setAltLensHeld] = useState(false);
  const [lensLocked, setLensLocked] = useState(false);
  const [lensCoords, setLensCoords] = useState<{
    x: number;
    y: number;
    angle: number;
    px: number;
    py: number;
  }>({ x: 50, y: 50, angle: 135, px: 180, py: 120 });

  const glassLensActive = !liteMode && isGlasispect2Glass && (lensLocked || (altLensHeld && isFocused));

  const handleToggleGlassLens = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    const nextLocked = !lensLocked;
    setLensLocked(nextLocked);
    if (nextLocked && !liteMode) {
      triggerLiquidGlassWave({
        originX: e.clientX,
        originY: e.clientY,
        colorHex: '#38bdf8',
        secondaryHex: '#f472b6',
        durationMs: 780,
        intensity: 0.72,
      });
    }
  };

  useEffect(() => {
    if (!isGlasispect2Glass) {
      setAltLensHeld(false);
      setLensLocked(false);
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Alt') setAltLensHeld(true);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Alt') setAltLensHeld(false);
    };
    const onBlur = () => setAltLensHeld(false);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [isGlasispect2Glass]);

  const frameRef = useRef<HTMLDivElement>(null);
  const liveRectRef = useRef({
    x: win.x,
    y: win.y,
    width: win.width,
    height: win.height,
  });

  useEffect(() => {
    liveRectRef.current = {
      x: win.x,
      y: win.y,
      width: win.width,
      height: win.height,
    };
  }, [win.x, win.y, win.width, win.height]);

  const dragStart = useRef<{
    mouseX: number;
    mouseY: number;
    winX: number;
    winY: number;
    winW: number;
    winH: number;
  }>({ mouseX: 0, mouseY: 0, winX: 0, winY: 0, winW: 0, winH: 0 });

  const shellLayoutRef = useRef(shellLayout);
  shellLayoutRef.current = shellLayout;

  const computeSnapRect = (zone: SnapZone) => {
    const wa = shellLayoutRef.current.snapWorkArea;
    const leftOffset = wa.x;
    const topOffset = wa.y;
    const usableW = Math.max(320, wa.width);
    const usableH = Math.max(220, wa.height);

    switch (zone) {
      case 'left':
        return { x: leftOffset, y: topOffset, width: Math.floor(usableW / 2), height: usableH };
      case 'right':
        return { x: leftOffset + Math.floor(usableW / 2), y: topOffset, width: Math.ceil(usableW / 2), height: usableH };
      case 'top-left':
        return { x: leftOffset, y: topOffset, width: Math.floor(usableW / 2), height: Math.floor(usableH / 2) };
      case 'top-right':
        return { x: leftOffset + Math.floor(usableW / 2), y: topOffset, width: Math.ceil(usableW / 2), height: Math.floor(usableH / 2) };
      case 'bottom-left':
        return { x: leftOffset, y: topOffset + Math.floor(usableH / 2), width: Math.floor(usableW / 2), height: Math.ceil(usableH / 2) };
      case 'bottom-right':
        return {
          x: leftOffset + Math.floor(usableW / 2),
          y: topOffset + Math.floor(usableH / 2),
          width: Math.ceil(usableW / 2),
          height: Math.ceil(usableH / 2),
        };
      case 'three-left':
        return { x: leftOffset, y: topOffset, width: Math.floor(usableW / 3), height: usableH };
      case 'three-center':
        return { x: leftOffset + Math.floor(usableW / 3), y: topOffset, width: Math.floor(usableW / 3), height: usableH };
      case 'three-right':
        return { x: leftOffset + Math.floor((usableW / 3) * 2), y: topOffset, width: Math.ceil(usableW / 3), height: usableH };
      default:
        return null;
    }
  };

  const applySnapLayout = (zone: SnapZone) => {
    setShowSnapFlyout(false);
    snapPreviewRef.current = null;
    setSnapPreview(null);
    if (!zone) return;
    if (zone === 'maximize') {
      if (!win.maximized) toggleMaximize(win.id);
      return;
    }
    const rect = computeSnapRect(zone);
    if (rect) {
      if (win.maximized) toggleMaximize(win.id);
      updateWindowRect(win.id, rect);
      focusWindow(win.id);
    }
  };

  useEffect(() => {
    if (!dragging && !resizing) return;

    let rafId: number | null = null;

    const handleMove = (e: PointerEvent) => {
      const dx = e.clientX - dragStart.current.mouseX;
      const dy = e.clientY - dragStart.current.mouseY;

      if (dragging) {
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const EDGE = 14;
        const CORNER = 48;

        const bottomGuard = shellLayoutRef.current.snapWorkArea.insets.bottom;
        let detectedZone: SnapZone = null;
        if (e.clientY <= EDGE) {
          if (e.clientX <= CORNER) detectedZone = 'top-left';
          else if (e.clientX >= vw - CORNER) detectedZone = 'top-right';
          else detectedZone = 'maximize';
        } else if (e.clientX <= EDGE) {
          if (e.clientY <= CORNER) detectedZone = 'top-left';
          else if (e.clientY >= vh - bottomGuard - CORNER) detectedZone = 'bottom-left';
          else detectedZone = 'left';
        } else if (e.clientX >= vw - EDGE) {
          if (e.clientY <= CORNER) detectedZone = 'top-right';
          else if (e.clientY >= vh - bottomGuard - CORNER) detectedZone = 'bottom-right';
          else detectedZone = 'right';
        }
        if (win.appId === 'calculator' && ( detectedZone === 'left' || detectedZone === 'right')) {
          detectedZone = null;
        }
        if (snapPreviewRef.current !== detectedZone) {
          snapPreviewRef.current = detectedZone;
          setSnapPreview(detectedZone);
        }

        // Free drag across taskbar/dock regions (windows slide cleanly behind z-[600] taskbar/dock)
        // while keeping minimal top/left/right grab area so windows never vanish off-screen
        const minY = 0;
        const maxY = Math.max(minY, vh - 36);
        const w = dragStart.current.winW;
        const minVisibleEdge = Math.min(140, Math.max(88, w * 0.35));
        const minX = -w + minVisibleEdge;
        const maxX = vw - minVisibleEdge;
        const nextX = Math.max(minX, Math.min(maxX, dragStart.current.winX + dx));
        const nextY = Math.max(minY, Math.min(maxY, dragStart.current.winY + dy));

        if (isGlasispect2Material && (Math.abs(nextX - liveRectRef.current.x) + Math.abs(nextY - liveRectRef.current.y)) > 6) {
          playMaterialPhysicsSound(
            'drag',
            volume / 100,
            soundEnabled,
            Math.hypot(nextX - liveRectRef.current.x, nextY - liveRectRef.current.y)
          );
        }

        liveRectRef.current.x = nextX;
        liveRectRef.current.y = nextY;

        if (rafId === null) {
          rafId = requestAnimationFrame(() => {
            rafId = null;
            if (frameRef.current) {
              frameRef.current.style.left = `${liveRectRef.current.x}px`;
              frameRef.current.style.top = `${liveRectRef.current.y}px`;
            }
          });
        }
      } else if (resizing) {
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const liveInsets = shellLayoutRef.current.insets;
        const minLeft = liveInsets.left;
        const minTop = liveInsets.top;
        const maxRight = Math.max(minLeft + 240, vw - liveInsets.right);
        const maxBottom = vh;
        const usableW = Math.max(240, maxRight - minLeft);
        const usableH = Math.max(180, maxBottom - minTop);
        const effMinW = Math.min(MIN_W, usableW);
        const effMinH = Math.min(MIN_H, usableH);

        const origLeft = dragStart.current.winX;
        const origTop = dragStart.current.winY;
        const origRight = origLeft + dragStart.current.winW;
        const origBottom = origTop + dragStart.current.winH;

        let { winX: x, winY: y, winW: width, winH: height } = dragStart.current;

        if (resizing.includes('e')) {
          const maxEastW = Math.max(effMinW, Math.min(usableW, maxRight - x));
          width = Math.max(effMinW, Math.min(maxEastW, dragStart.current.winW + dx));
        }
        if (resizing.includes('s')) {
          const maxSouthH = Math.max(effMinH, Math.min(usableH, maxBottom - y));
          height = Math.max(effMinH, Math.min(maxSouthH, dragStart.current.winH + dy));
        }
        if (resizing.includes('w')) {
          const minWestX = Math.max(minLeft, origRight - usableW);
          const maxWestX = origRight - effMinW;
          const clampedX = Math.max(minWestX, Math.min(maxWestX, origLeft + dx));
          x = clampedX;
          width = Math.max(effMinW, Math.min(usableW, origRight - clampedX));
        }
        if (resizing.includes('n')) {
          const minNorthY = Math.max(minTop, origBottom - usableH);
          const maxNorthY = origBottom - effMinH;
          const clampedY = Math.max(minNorthY, Math.min(maxNorthY, origTop + dy));
          y = clampedY;
          height = Math.max(effMinH, Math.min(usableH, origBottom - clampedY));
        }

        liveRectRef.current = { x, y, width, height };
        if (rafId === null) {
          rafId = requestAnimationFrame(() => {
            rafId = null;
            if (frameRef.current) {
              frameRef.current.style.left = `${liveRectRef.current.x}px`;
              frameRef.current.style.top = `${liveRectRef.current.y}px`;
              frameRef.current.style.width = `${liveRectRef.current.width}px`;
              frameRef.current.style.height = `${liveRectRef.current.height}px`;
            }
          });
        }
      }
    };

    const handleUp = () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      if (dragging && win.appId === 'calculator') {
        const vw = window.innerWidth;
        if (liveRectRef.current.x <= 36) {
          updateWindowRect(win.id, { x: 10, y: Math.max(48, liveRectRef.current.y), width: 320, height: 460 });
          window.dispatchEvent(new CustomEvent('glasispect-calc-edge-dock', { detail: { side: 'left', docked: true } }));
          setDragging(false);
          setResizing(null);
          snapPreviewRef.current = null;
          setSnapPreview(null);
          return;
        } else if (liveRectRef.current.x + liveRectRef.current.width >= vw - 36) {
          updateWindowRect(win.id, { x: vw - 330, y: Math.max(48, liveRectRef.current.y), width: 320, height: 460 });
          window.dispatchEvent(new CustomEvent('glasispect-calc-edge-dock', { detail: { side: 'right', docked: true } }));
          setDragging(false);
          setResizing(null);
          snapPreviewRef.current = null;
          setSnapPreview(null);
          return;
        }
      }
      if (dragging && snapPreviewRef.current) {
        applySnapLayout(snapPreviewRef.current);
      } else if (dragging || resizing) {
        updateWindowRect(win.id, { ...liveRectRef.current });
      }
      setDragging(false);
      setResizing(null);
      snapPreviewRef.current = null;
      setSnapPreview(null);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
    };
  }, [dragging, resizing, win.id, updateWindowRect, shellMode]);

  const hiddenWindow = Boolean(isHidden || win.minimized || win.closed);

  const startDrag = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('button')) return;
    if ((e.target as HTMLElement).closest('.snap-flyout-panel')) return;
    e.preventDefault();
    focusWindow(win.id);
    if (win.maximized) return;
    dragStart.current = {
      mouseX: e.clientX,
      mouseY: e.clientY,
      winX: win.x,
      winY: win.y,
      winW: win.width,
      winH: win.height,
    };
    setDragging(true);
  };

  const startResize = (dir: ResizeDir) => (e: React.PointerEvent) => {
    e.stopPropagation();
    e.preventDefault();
    focusWindow(win.id);
    if (win.maximized) return;
    dragStart.current = {
      mouseX: e.clientX,
      mouseY: e.clientY,
      winX: win.x,
      winY: win.y,
      winW: win.width,
      winH: win.height,
    };
    setResizing(dir);
  };

  const getMaximizedBounds = () => shellLayout.maximizedBounds;

  const style: React.CSSProperties = (win.maximized || isMobileClient)
    ? {
        left: 0,
        top: 0,
        width: '100dvw',
        height: '100dvh',
        zIndex: win.zIndex,
        borderRadius: 0,
        display: hiddenWindow ? 'none' : 'flex',
      }
    : {
        left: win.x,
        top: win.y,
        width: win.width,
        height: win.height,
        zIndex: win.zIndex,
        display: hiddenWindow ? 'none' : 'flex',
      };

  const isMacMode = shellMode === 'mac';
  const isUbuntuMode = shellMode === 'ubuntu';
  const isGlassium5Mode = shellMode === 'windows';
  const isWin10Mode = shellMode === 'windows10';
  const isWin8Mode = shellMode === 'windows8' || shellMode === 'metro';
  const isWin11Mode = shellMode === 'windows11';
  const isDexMode = shellMode === 'dex';
  const isChromeOSMode = shellMode === 'chromeos';
  const isDexOrChrome = isDexMode || isChromeOSMode;

  const previewRect = snapPreview === 'maximize' ? getMaximizedBounds() : computeSnapRect(snapPreview);

  const handleMaxMouseEnter = () => {
    if (snapFlyoutTimer.current) window.clearTimeout(snapFlyoutTimer.current);
    snapFlyoutTimer.current = window.setTimeout(() => {
      setShowSnapFlyout(true);
    }, 320);
  };

  const handleMaxMouseLeave = () => {
    if (snapFlyoutTimer.current) window.clearTimeout(snapFlyoutTimer.current);
    snapFlyoutTimer.current = window.setTimeout(() => {
      setShowSnapFlyout(false);
    }, 240);
  };

  // Determine window frame shape & border per shellMode
  const getWindowShapeClass = () => {
    if (win.maximized) return '!rounded-none';
    if (isGlasispect2Material) {
      return isFocused
        ? 'shadow-[0_26px_68px_rgba(0,0,0,0.62)]'
        : 'opacity-95';
    }
    if (isGlassium5Mode) {
      return `!rounded-2xl border-t ${isFocused ? 'border-t-[var(--os-accent)]/80 shadow-[0_24px_60px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.25)]' : 'border-t-white/20'}`;
    }
    if (isWin8Mode) {
      return `!rounded-none border-2 ${isFocused ? 'border-[#0078d7] shadow-2xl' : 'border-slate-500/60'}`;
    }
    if (isWin10Mode) {
      return `!rounded-none border ${isFocused ? 'border-[var(--os-accent)]/60' : isLight ? 'border-slate-300' : 'border-white/15'}`;
    }
    if (isUbuntuMode) {
      return '!rounded-t-xl !rounded-b-md border border-white/12 shadow-[0_22px_52px_rgba(0,0,0,0.58)]';
    }
    if (isMacMode) {
      return '!rounded-[14px] border border-white/18 shadow-[0_24px_64px_rgba(0,0,0,0.55)]';
    }
    if (isDexOrChrome) {
      return '!rounded-2xl border border-white/15 shadow-[0_20px_54px_rgba(0,0,0,0.48)]';
    }
    return '!rounded-xl';
  };

  // Determine titlebar height & background per shellMode
  const getTitleBarClass = () => {
    if (isGlasispect2Material) {
      return isLight
        ? 'h-10 bg-white/40 text-slate-900 border-b border-black/10 pl-4 pr-0 backdrop-blur-md'
        : 'h-10 bg-slate-950/38 text-white border-b border-white/18 pl-4 pr-0 backdrop-blur-md';
    }
    if (isGlasispect2Glass) {
      return isLight
        ? 'h-10 bg-white/50 text-slate-900 border-b border-white/60 pl-3.5 pr-0'
        : 'h-10 bg-slate-950/48 text-white border-b border-white/18 pl-3.5 pr-0';
    }
    if (isWin8Mode) {
      return isFocused
        ? 'h-9 bg-[#0078d7] text-white border-b border-white/15 pl-3 pr-0'
        : isLight
        ? 'h-9 bg-[#dbe3ee] text-slate-800 border-b border-slate-300 pl-3 pr-0'
        : 'h-9 bg-[#2c3442] text-white/85 border-b border-white/10 pl-3 pr-0';
    }
    if (isUbuntuMode) {
      return isLight
        ? 'h-10 bg-[#eceff4] text-slate-800 border-b border-slate-200 px-3'
        : 'h-10 bg-[#2b292d] text-white border-b border-white/10 px-3';
    }
    if (isWin10Mode) {
      return isLight
        ? 'h-9 bg-white text-slate-900 border-b border-slate-200 pl-3 pr-0'
        : 'h-9 bg-[#121722] text-white border-b border-white/10 pl-3 pr-0';
    }
    if (isGlassium5Mode) {
      return isLight
        ? 'h-10 bg-[#f4f6fa] text-slate-900 border-b border-slate-200/80 pl-3.5 pr-0'
        : 'h-10 bg-[#111725] text-white border-b border-white/10 pl-3.5 pr-0';
    }
    if (isMacMode) {
      return isLight
        ? 'h-10 bg-[#f2f3f5]/95 text-slate-900 border-b border-black/10 px-3.5'
        : 'h-10 bg-[#23252c]/95 text-white border-b border-white/10 px-3.5';
    }
    if (isChromeOSMode) {
      return isLight
        ? 'h-10 bg-[#e8eef7] text-slate-900 border-b border-slate-300/80 px-3.5'
        : 'h-10 bg-[#1b2029] text-white border-b border-white/10 px-3.5';
    }
    if (isDexMode) {
      return isLight
        ? 'h-11 bg-[#f5f7fb] text-slate-900 border-b border-slate-200/80 px-4'
        : 'h-11 bg-[#141926] text-white border-b border-white/10 px-4';
    }
    // Windows 11 default
    return isLight
      ? 'h-10 bg-[#f4f6fa] text-slate-900 border-b border-slate-200/80 pl-3.5 pr-0'
      : 'h-10 bg-[#111725] text-white border-b border-white/10 pl-3.5 pr-0';
  };

  return (
    <>
      {/* Edge Drag Snap Preview Ghost Overlay */}
      {dragging && snapPreview && previewRect && (
        <div
          className="pointer-events-none fixed z-[9998] bg-cyan-500/15 backdrop-blur-md transition-[left,top,width,height,opacity] duration-180 ease-[cubic-bezier(0.22,1,0.36,1)]"
          style={
            snapPreview === 'maximize'
              ? { ...getMaximizedBounds() }
              : {
                  left: (previewRect as { x: number }).x + 6,
                  top: (previewRect as { y: number }).y + 6,
                  width: (previewRect as { width: number }).width - 12,
                  height: (previewRect as { height: number }).height - 12,
                }
          }
        />
      )}

      <div
        ref={frameRef}
        onPointerDown={() => {
          focusWindow(win.id);
          if (isGlasispect2Material) {
            playMaterialPhysicsSound('click', volume / 100, soundEnabled);
          }
        }}
        onPointerMove={(e) => {
          if (liteMode || !isGlasispect2Glass || !frameRef.current) return;
          const r = frameRef.current.getBoundingClientRect();
          if (r.width > 0 && r.height > 0) {
            const px = e.clientX - r.left;
            const py = e.clientY - r.top;
            const cx = r.width * 0.5;
            const cy = r.height * 0.5;
            const angle = Math.round(((Math.atan2(py - cy, px - cx) * 180) / Math.PI + 450) % 360);
            setLensCoords({
              x: Math.round((px / r.width) * 100),
              y: Math.round((py / r.height) * 100),
              angle,
              px: Math.round(px),
              py: Math.round(py),
            });
          }
        }}
        style={{
          ...style,
          ...(isGlasispect2Glass && !liteMode
            ? ({
                '--lens-x': `${lensCoords.x}%`,
                '--lens-y': `${lensCoords.y}%`,
                '--lens-angle': `${lensCoords.angle}deg`,
              } as React.CSSProperties)
            : {}),
        }}
        data-window-shell={shellMode}
        className={`liquid-glass-window fixed flex flex-col overflow-hidden select-none ${getWindowShapeClass()} ${
          dragging || resizing || liteMode
            ? 'is-dragging transition-none'
            : 'transition-[left,top,width,height,box-shadow,background-color] duration-220 ease-[cubic-bezier(0.22,1,0.36,1)]'
        } ${isFocused ? 'is-focused' : 'opacity-95'} ${glassLensActive ? 'glass-lens-active' : ''}`}
      >
        {/* Glasispect UI 2: Material Real-Time WebGL 13-Material Physics Shader Layer (disabled in Lite Mode) */}
        {isGlasispect2Material && !liteMode && (
          <MaterialPhysicsSurface
            focused={isFocused}
            isLight={isLight}
            bevelPx={win.maximized ? 3 : 9}
            className="z-[0]"
          />
        )}

        {/* Glasispect UI 2: Glass Optical Caustic Sheen & Sharp 1px Top Edge Highlight (disabled in Lite Mode) */}
        {isGlasispect2Glass && !liteMode && (
          <>
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 z-[1]"
              style={{
                background: isLight
                  ? `radial-gradient(360px circle at ${lensCoords.x}% ${lensCoords.y}%, rgba(255,255,255,0.34), rgba(56,189,248,0.06) 44%, transparent 72%)`
                  : `radial-gradient(380px circle at ${lensCoords.x}% ${lensCoords.y}%, rgba(255,255,255,0.12), rgba(56,189,248,0.06) 44%, transparent 72%)`,
              }}
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 z-[3] h-px"
              style={{
                background: 'rgba(255, 255, 255, 0.35)',
              }}
            />
          </>
        )}
        {/* Optional Alt-Hold Glass Lens Aperture Ring (only when explicitly activated) */}
        {isGlasispect2Glass && glassLensActive && (
          <div
            aria-hidden="true"
            style={{
              left: `${lensCoords.px - 96}px`,
              top: `${lensCoords.py - 96}px`,
              width: '192px',
              height: '192px',
              boxShadow:
                '0 0 0 1.5px rgba(255,255,255,0.88), -2.5px 0 14px rgba(56,189,248,0.82), 2.5px 0 14px rgba(244,114,182,0.78), inset 0 0 28px rgba(186,230,253,0.38)',
              background:
                'radial-gradient(circle at 35% 30%, rgba(255,255,255,0.26) 0%, rgba(56,189,248,0.06) 52%, transparent 78%)',
            }}
            className="pointer-events-none absolute z-30 rounded-full transition-transform duration-75"
          />
        )}
        {/* Resize Handles */}
        {!win.maximized && (
          <>
            <div onPointerDown={startResize('n')} className="absolute -top-1 left-3 right-3 z-30 h-2.5 cursor-ns-resize" />
            <div onPointerDown={startResize('s')} className="absolute -bottom-1 left-3 right-3 z-30 h-2.5 cursor-ns-resize" />
            <div onPointerDown={startResize('w')} className="absolute top-3 bottom-3 -left-1 z-30 w-2.5 cursor-ew-resize" />
            <div onPointerDown={startResize('e')} className="absolute top-3 bottom-3 -right-1 z-30 w-2.5 cursor-ew-resize" />
            <div onPointerDown={startResize('nw')} className="absolute -top-1 -left-1 z-30 h-4 w-4 cursor-nwse-resize" />
            <div onPointerDown={startResize('ne')} className="absolute -top-1 -right-1 z-30 h-4 w-4 cursor-nesw-resize" />
            <div onPointerDown={startResize('sw')} className="absolute -bottom-1 -left-1 z-30 h-4 w-4 cursor-nesw-resize" />
            <div onPointerDown={startResize('se')} className="absolute -bottom-1 -right-1 z-30 h-4 w-4 cursor-nwse-resize" />
          </>
        )}

        <WindowMorphProvider
          windowId={win.id}
          appId={win.appId}
          title={displayTitle}
          icon={win.icon}
          maximized={win.maximized}
          onMinimize={() => minimizeWindow(win.id)}
          onToggleMaximize={() => toggleMaximize(win.id)}
          onSnapLeft={() => applySnapLayout('left')}
        >
        {/* Title Bar */}
        <div
          onPointerDown={startDrag}
          onDoubleClick={() => toggleMaximize(win.id)}
          className={`relative flex shrink-0 items-center justify-between select-none transition-colors duration-200 ${getTitleBarClass()}`}
        >
          {/* Left Side: macOS Traffic Lights OR App Title */}
          {isMacMode ? (
            <div className="window-controls-container group flex items-center gap-2 z-20">
              {/* Close (Red) */}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  closeWindow(win.id);
                }}
                aria-label="Close"
                title="Close"
                className="flex h-3.5 w-3.5 items-center justify-center rounded-full bg-[#FF5F56] border border-[#E0443E] text-[#4D0000] transition-transform active:scale-90"
              >
                <svg
                  viewBox="0 0 10 10"
                  className="h-2 w-2 opacity-0 transition-opacity group-hover:opacity-100"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.75"
                  strokeLinecap="round"
                >
                  <path d="M2.2 2.2L7.8 7.8M7.8 2.2L2.2 7.8" />
                </svg>
              </button>
              {/* Minimize (Yellow) */}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  minimizeWindow(win.id);
                }}
                aria-label="Minimize"
                title="Minimize"
                className="flex h-3.5 w-3.5 items-center justify-center rounded-full bg-[#FFBD2E] border border-[#DEA123] text-[#5A3E00] transition-transform active:scale-90"
              >
                <svg
                  viewBox="0 0 10 10"
                  className="h-2 w-2 opacity-0 transition-opacity group-hover:opacity-100"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.75"
                  strokeLinecap="round"
                >
                  <path d="M2 5H8" />
                </svg>
              </button>
              {/* Maximize / Zoom (Green) */}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  toggleMaximize(win.id);
                }}
                aria-label="Zoom"
                title="Zoom"
                className="flex h-3.5 w-3.5 items-center justify-center rounded-full bg-[#27C93F] border border-[#1AAB29] text-[#004D0D] transition-transform active:scale-90"
              >
                <svg
                  viewBox="0 0 10 10"
                  className="h-2 w-2 opacity-0 transition-opacity group-hover:opacity-100"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.65"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M2.2 5.5V7.8H4.5M7.8 4.5V2.2H5.5" />
                </svg>
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2.5 overflow-hidden">
              <div
                className={`flex items-center justify-center text-[var(--os-accent)] ${
                  isWin10Mode ? 'h-4 w-4' : 'h-5 w-5'
                }`}
              >
                <Icon name={win.icon} size={14} />
              </div>
              <span
                className={`truncate text-xs font-medium tracking-wide ${
                  isWin8Mode && isFocused
                    ? 'text-white'
                    : isLight
                    ? 'text-slate-900'
                    : 'text-white/95'
                }`}
              >
                {displayTitle}
              </span>
            </div>
          )}

          {/* Authentic centered macOS window title */}
          {isMacMode && (
            <div className="pointer-events-none absolute inset-x-20 flex items-center justify-center gap-1.5 overflow-hidden">
              <Icon name={win.icon} size={13} className="shrink-0 opacity-85" />
              <span
                className={`truncate text-xs font-semibold tracking-tight ${
                  isLight ? 'text-slate-800' : 'text-white/90'
                }`}
              >
                {displayTitle}
              </span>
            </div>
          )}

          {/* Right Side Window Controls */}
          {isMacMode ? (
            <div className="flex items-center justify-end w-14 shrink-0">
              {isGlasispect2Glass && (
                <button
                  type="button"
                  onClick={handleToggleGlassLens}
                  title={isJa ? 'Glass Lens（透過レンズ / Altキー長押し）' : 'Glass Lens (See-through / Hold Alt)'}
                  className={`flex h-6 w-6 items-center justify-center rounded-full transition cursor-pointer ${
                    glassLensActive
                      ? 'bg-sky-400/35 text-sky-200 ring-1 ring-sky-400/70'
                      : isLight
                        ? 'text-slate-600 hover:bg-black/10 hover:text-slate-900'
                        : 'text-white/60 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <Icon name="Eye" size={12} />
                </button>
              )}
            </div>
          ) : isUbuntuMode ? (
            <div className="window-controls-container flex items-center gap-1.5">
              {isGlasispect2Glass && (
                <button
                  type="button"
                  onClick={handleToggleGlassLens}
                  aria-label="Glass Lens"
                  title={isJa ? 'Glass Lens（透過レンズ / Altキー長押し）' : 'Glass Lens (See-through / Hold Alt)'}
                  className={`flex h-6 w-6 items-center justify-center rounded-full transition-colors cursor-pointer ${
                    glassLensActive
                      ? 'bg-sky-400/35 text-sky-200 ring-1 ring-sky-400/70'
                      : isLight
                        ? 'hover:bg-black/10 text-slate-700'
                        : 'hover:bg-white/10 text-white/80'
                  }`}
                >
                  <Icon name="Eye" size={12} />
                </button>
              )}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  minimizeWindow(win.id);
                }}
                aria-label="Minimize"
                className={`flex h-6 w-6 items-center justify-center rounded-full transition-colors ${
                  isLight ? 'hover:bg-black/10 text-slate-700' : 'hover:bg-white/10 text-white/80'
                }`}
              >
                <Icon name="Minus" size={12} />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  toggleMaximize(win.id);
                }}
                aria-label="Maximize"
                className={`flex h-6 w-6 items-center justify-center rounded-full transition-colors ${
                  isLight ? 'hover:bg-black/10 text-slate-700' : 'hover:bg-white/10 text-white/80'
                }`}
              >
                <Icon name="Maximize2" size={11} />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  closeWindow(win.id);
                }}
                aria-label="Close"
                className="flex h-6 w-6 items-center justify-center rounded-full bg-[#E95420] text-white hover:bg-[#d84615] transition-colors"
              >
                <Icon name="X" size={12} />
              </button>
            </div>
          ) : isDexOrChrome ? (
            <div className="window-controls-container flex items-center gap-1">
              {isGlasispect2Glass && (
                <button
                  type="button"
                  onClick={handleToggleGlassLens}
                  aria-label="Glass Lens"
                  title={isJa ? 'Glass Lens（透過レンズ / Altキー長押し）' : 'Glass Lens (See-through / Hold Alt)'}
                  className={`flex h-7 w-7 items-center justify-center rounded-full transition-colors cursor-pointer ${
                    glassLensActive
                      ? 'bg-sky-400/35 text-sky-200 ring-1 ring-sky-400/70'
                      : isLight
                        ? 'hover:bg-slate-200 text-slate-700'
                        : 'hover:bg-white/10 text-white/80'
                  }`}
                >
                  <Icon name="Eye" size={13} />
                </button>
              )}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  minimizeWindow(win.id);
                }}
                aria-label="Minimize"
                className={`flex h-7 w-7 items-center justify-center rounded-full transition-colors ${
                  isLight ? 'hover:bg-slate-200 text-slate-700' : 'hover:bg-white/10 text-white/80'
                }`}
              >
                <Icon name="Minus" size={13} />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  toggleMaximize(win.id);
                }}
                aria-label="Maximize"
                className={`flex h-7 w-7 items-center justify-center rounded-full transition-colors ${
                  isLight ? 'hover:bg-slate-200 text-slate-700' : 'hover:bg-white/10 text-white/80'
                }`}
              >
                <Icon name="Maximize2" size={12} />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  closeWindow(win.id);
                }}
                aria-label="Close"
                className="flex h-7 w-7 items-center justify-center rounded-full hover:bg-rose-500 hover:text-white transition-colors"
              >
                <Icon name="X" size={13} />
              </button>
            </div>
          ) : (
            /* GlassiumOS 6 / Windows 11 / Windows 10 Caption Buttons */
            <div className="window-controls-container relative flex h-full items-stretch">
              {isGlasispect2Glass && (
                <button
                  type="button"
                  onClick={handleToggleGlassLens}
                  aria-label="Glass Lens"
                  title={isJa ? 'Glass Lens（Altキー長押しで透過レンズ）' : 'Glass Lens (Hold Alt to see through)'}
                  className={`win-caption-btn ${
                    glassLensActive ? '!bg-sky-500/30 !text-sky-300' : ''
                  }`}
                >
                  <Icon name="Eye" size={13} />
                </button>
              )}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  minimizeWindow(win.id);
                }}
                aria-label="Minimize"
                title={isJa ? '最小化' : 'Minimize'}
                className="win-caption-btn"
              >
                <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                  <path d="M1 5H9" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
                </svg>
              </button>

              <div
                className="relative flex h-full items-stretch"
                onMouseEnter={handleMaxMouseEnter}
                onMouseLeave={handleMaxMouseLeave}
              >
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleMaximize(win.id);
                  }}
                  aria-label="Maximize"
                  title={isJa ? '最大化 / スナップ' : 'Maximize / Snap Layouts'}
                  className="win-caption-btn"
                >
                  {win.maximized ? (
                    <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                      <rect x="1.5" y="3" width="5.5" height="5.5" stroke="currentColor" strokeWidth="1.1" />
                      <path d="M3 3V1.5H8.5V7H7" stroke="currentColor" strokeWidth="1.1" />
                    </svg>
                  ) : (
                    <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                      <rect x="1.5" y="1.5" width="7" height="7" stroke="currentColor" strokeWidth="1.1" />
                    </svg>
                  )}
                </button>

                {/* Snap Layouts Flyout */}
                {showSnapFlyout && (isWin11Mode || isGlassium5Mode) && (
                  <div
                    onMouseEnter={handleMaxMouseEnter}
                    onMouseLeave={handleMaxMouseLeave}
                    onClick={(e) => e.stopPropagation()}
                    className={`snap-flyout-panel absolute top-10 right-0 z-[9999] flex w-60 flex-col gap-2.5 p-3 shadow-2xl backdrop-blur-2xl ${
                      isLight ? 'bg-white/95 text-slate-700 border border-slate-200' : 'bg-slate-900/95 text-white border border-white/10'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[10px] font-medium opacity-60">
                      <span>{isJa ? 'スナップレイアウト' : 'Snap Layouts'}</span>
                      <span>GlassiumOS 6</span>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {/* 50 / 50 Split */}
                      <div className="grid h-12 grid-cols-2 gap-1 bg-black/20 p-1">
                        <button
                          type="button"
                          onClick={() => applySnapLayout('left')}
                          className="bg-white/15 transition-colors hover:bg-cyan-400/60"
                          title="Snap Left 50%"
                          aria-label="Snap Left 50%"
                        />
                        <button
                          type="button"
                          onClick={() => applySnapLayout('right')}
                          className="bg-white/15 transition-colors hover:bg-cyan-400/60"
                          title="Snap Right 50%"
                          aria-label="Snap Right 50%"
                        />
                      </div>

                      {/* 3 Columns */}
                      <div className="grid h-12 grid-cols-3 gap-1 bg-black/20 p-1">
                        <button
                          type="button"
                          onClick={() => applySnapLayout('three-left')}
                          className="bg-white/15 transition-colors hover:bg-cyan-400/60"
                          title="Left Column"
                          aria-label="Snap Left Column"
                        />
                        <button
                          type="button"
                          onClick={() => applySnapLayout('three-center')}
                          className="bg-white/15 transition-colors hover:bg-cyan-400/60"
                          title="Center Column"
                          aria-label="Snap Center Column"
                        />
                        <button
                          type="button"
                          onClick={() => applySnapLayout('three-right')}
                          className="bg-white/15 transition-colors hover:bg-cyan-400/60"
                          title="Right Column"
                          aria-label="Snap Right Column"
                        />
                      </div>

                      {/* 4 Quadrants */}
                      <div className="grid h-12 grid-cols-2 grid-rows-2 gap-1 bg-black/20 p-1">
                        <button
                          type="button"
                          onClick={() => applySnapLayout('top-left')}
                          className="bg-white/15 transition-colors hover:bg-cyan-400/60"
                          title="Top Left"
                          aria-label="Snap Top Left"
                        />
                        <button
                          type="button"
                          onClick={() => applySnapLayout('top-right')}
                          className="bg-white/15 transition-colors hover:bg-cyan-400/60"
                          title="Top Right"
                          aria-label="Snap Top Right"
                        />
                        <button
                          type="button"
                          onClick={() => applySnapLayout('bottom-left')}
                          className="bg-white/15 transition-colors hover:bg-cyan-400/60"
                          title="Bottom Left"
                          aria-label="Snap Bottom Left"
                        />
                        <button
                          type="button"
                          onClick={() => applySnapLayout('bottom-right')}
                          className="bg-white/15 transition-colors hover:bg-cyan-400/60"
                          title="Bottom Right"
                          aria-label="Snap Bottom Right"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  closeWindow(win.id);
                }}
                aria-label="Close"
                title={isJa ? '閉じる' : 'Close'}
                className="win-caption-close"
              >
                <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                  <path d="M1.5 1.5L8.5 8.5M8.5 1.5L1.5 8.5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
                </svg>
              </button>
            </div>
          )}
        </div>

        {/* Window Content Container: Translucent crystal pass-through in Material 2 & high-legibility smoke glass in Glass 2 */}
        <div
          style={{
            backgroundColor: glassLensActive
              ? 'transparent'
              : isGlasispect2Material
              ? isLight
                ? 'rgba(248, 250, 254, 0.68)'
                : 'rgba(12, 16, 28, 0.56)'
              : isGlasispect2Glass
              ? isLight
                ? 'rgba(248, 250, 254, 0.66)'
                : 'rgba(15, 20, 35, 0.48)'
              : 'var(--os-surface-solid)',
          }}
          className={`glass-lens-body window-body-shell-${shellMode} relative z-[2] flex-1 overflow-hidden transition-colors duration-200`}
        >
          <WindowAppErrorBoundary
            appId={win.appId}
            title={displayTitle}
            language={language}
            onClose={() => closeWindow(win.id)}
          >
            {children}
          </WindowAppErrorBoundary>
        </div>
        </WindowMorphProvider>
      </div>
    </>
  );
};
