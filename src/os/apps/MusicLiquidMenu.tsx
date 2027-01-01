import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronRight } from 'lucide-react';
import { useLiquidGlassRegistry } from '../ui/liquidGlass';

export type LiquidMenuEntry =
  | {
      type: 'item';
      id: string;
      label: string;
      sublabel?: string;
      icon?: React.ReactNode;
      danger?: boolean;
      active?: boolean;
      disabled?: boolean;
      external?: boolean;
      href?: string;
      onClick?: () => void;
      submenu?: LiquidMenuEntry[];
    }
  | {
      type: 'divider';
      id: string;
    }
  | {
      type: 'header';
      id: string;
      label: string;
    };

export function useAnimatedPopoverPresence(open: boolean, exitMs = 175): {
  rendered: boolean;
  phase: 'enter' | 'exit';
} {
  const [rendered, setRendered] = useState(open);
  const [phase, setPhase] = useState<'enter' | 'exit'>(open ? 'enter' : 'exit');

  useEffect(() => {
    if (open) {
      setRendered(true);
      setPhase('enter');
      return;
    }
    if (!rendered) return;
    setPhase('exit');
    const timer = window.setTimeout(() => {
      setRendered(false);
    }, exitMs);
    return () => window.clearTimeout(timer);
  }, [open, rendered, exitMs]);

  return { rendered, phase };
}

export interface MusicLiquidMenuProps {
  open: boolean;
  anchorRect?: { left: number; top: number; right: number; bottom: number; width: number; height: number } | null;
  anchorPoint?: { x: number; y: number } | null;
  items: LiquidMenuEntry[];
  isDark: boolean;
  liteMode?: boolean;
  minWidth?: number;
  maxHeight?: number;
  align?: 'left' | 'right';
  onClose: () => void;
  ariaLabel?: string;
}

export function useLiquidGlassSurfaceStyle(
  isDark: boolean,
  liteMode = false,
  width = 248,
  height = 320,
  radius = 18
): React.CSSProperties {
  const { capability, ensureFilter, setFilterScale } = useLiquidGlassRegistry();
  const useReal = capability.mode === 'real-refraction' && !liteMode;
  const filter = useMemo(
    () => (useReal ? ensureFilter(width, height, radius) : null),
    [useReal, ensureFilter, width, height, radius]
  );

  useEffect(() => {
    if (useReal && filter) {
      setFilterScale(filter.spec.key, 0.52);
    }
  }, [useReal, filter, setFilterScale]);

  return useMemo<React.CSSProperties>(() => {
    const backdrop =
      useReal && filter
        ? `url(#${filter.realFilterId}) blur(24px) saturate(190%) brightness(${isDark ? 1.04 : 1.02})`
        : liteMode
        ? 'none'
        : 'blur(26px) saturate(185%)';
    return {
      backdropFilter: backdrop,
      WebkitBackdropFilter: backdrop,
      boxShadow: isDark
        ? 'inset 0 1px 0 rgba(255,255,255,0.22), inset 0 -1px 0 rgba(255,255,255,0.06), 0 18px 48px rgba(0,0,0,0.58), 0 2px 10px rgba(0,0,0,0.35)'
        : 'inset 0 1px 0 rgba(255,255,255,0.92), inset 0 -1px 0 rgba(15,23,42,0.08), 0 16px 42px rgba(15,23,42,0.16), 0 2px 8px rgba(15,23,42,0.08)',
    };
  }, [useReal, filter, liteMode, isDark]);
}

const MenuPanelContent: React.FC<{
  entries: LiquidMenuEntry[];
  isDark: boolean;
  liteMode: boolean;
  onClose: () => void;
  depth?: number;
}> = ({ entries, isDark, liteMode, onClose, depth = 0 }) => {
  const [openSubId, setOpenSubId] = useState<string | null>(null);
  const subGlassStyle = useLiquidGlassSurfaceStyle(isDark, liteMode, 220, 220, 16);

  return (
    <div className="space-y-0.5 py-1">
      {entries.map((entry) => {
        if (entry.type === 'divider') {
          return (
            <div
              key={entry.id}
              className={`my-1.5 mx-2 h-px ${isDark ? 'bg-white/[0.10]' : 'bg-slate-900/[0.08]'}`}
            />
          );
        }
        if (entry.type === 'header') {
          return (
            <div
              key={entry.id}
              className={`px-3 pt-1.5 pb-1 text-[10px] font-bold uppercase tracking-wider select-none ${
                isDark ? 'text-white/45' : 'text-slate-500'
              }`}
            >
              {entry.label}
            </div>
          );
        }

        const hasSub = Array.isArray(entry.submenu) && entry.submenu.length > 0;
        const isSubOpen = hasSub && openSubId === entry.id;
        const rowClass = entry.disabled
          ? 'opacity-40 cursor-not-allowed'
          : entry.danger
          ? isDark
            ? 'text-rose-400 hover:bg-rose-500/18 hover:text-rose-300 cursor-pointer'
            : 'text-rose-600 hover:bg-rose-500/12 cursor-pointer'
          : entry.active
          ? isDark
            ? 'bg-white/[0.16] text-white font-semibold cursor-pointer'
            : 'bg-slate-900/[0.10] text-slate-950 font-semibold cursor-pointer'
          : isDark
          ? 'text-white/88 hover:bg-white/[0.11] hover:text-white cursor-pointer'
          : 'text-slate-800 hover:bg-slate-900/[0.07] hover:text-slate-950 cursor-pointer';

        if (entry.href && entry.external && !hasSub) {
          return (
            <a
              key={entry.id}
              href={entry.href}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => onClose()}
              className={`mx-1.5 px-2.5 py-2 rounded-xl flex items-center gap-2.5 text-[13px] leading-snug transition-colors ${rowClass}`}
            >
              {entry.icon && <span className="shrink-0 opacity-80 flex items-center">{entry.icon}</span>}
              <span className="flex-1 min-w-0 truncate">{entry.label}</span>
            </a>
          );
        }

        return (
          <div
            key={entry.id}
            className="relative"
            onMouseEnter={() => hasSub && setOpenSubId(entry.id)}
            onMouseLeave={() => hasSub && depth === 0 && setOpenSubId((cur) => (cur === entry.id ? null : cur))}
          >
            <button
              type="button"
              disabled={entry.disabled}
              onClick={(e) => {
                e.stopPropagation();
                if (entry.disabled) return;
                if (hasSub) {
                  setOpenSubId((cur) => (cur === entry.id ? null : entry.id));
                  return;
                }
                entry.onClick?.();
                onClose();
              }}
              className={`music-alive-btn w-[calc(100%-12px)] mx-1.5 px-2.5 py-2 rounded-xl flex items-center gap-2.5 text-[13px] leading-snug text-left ${rowClass}`}
            >
              {entry.icon && <span className="shrink-0 opacity-85 flex items-center">{entry.icon}</span>}
              <span className="flex-1 min-w-0">
                <span className="block truncate">{entry.label}</span>
                {entry.sublabel && (
                  <span
                    className={`block text-[10.5px] truncate mt-0.5 ${
                      isDark ? 'text-white/48' : 'text-slate-500'
                    }`}
                  >
                    {entry.sublabel}
                  </span>
                )}
              </span>
              {hasSub && <ChevronRight size={14} className="shrink-0 opacity-60" />}
            </button>

            {isSubOpen && entry.submenu && (
              <div
                style={{ ...subGlassStyle, transformOrigin: 'left top' }}
                className={`music-glass-pop-enter mt-1 mx-2 mb-1 sm:mb-0 sm:mx-0 sm:mt-0 sm:absolute sm:left-full sm:top-0 sm:ml-1.5 sm:min-w-[200px] rounded-2xl border overflow-hidden z-50 ${
                  isDark
                    ? 'bg-[#14151c]/82 border-white/[0.16] text-white'
                    : 'bg-white/86 border-slate-900/[0.12] text-slate-900'
                }`}
              >
                <MenuPanelContent
                  entries={entry.submenu}
                  isDark={isDark}
                  liteMode={liteMode}
                  onClose={onClose}
                  depth={depth + 1}
                />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};

export const MusicLiquidMenu: React.FC<MusicLiquidMenuProps> = ({
  open,
  anchorRect,
  anchorPoint,
  items,
  isDark,
  liteMode = false,
  minWidth = 248,
  maxHeight = 460,
  align = 'right',
  onClose,
  ariaLabel = 'Context menu',
}) => {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const glassStyle = useLiquidGlassSurfaceStyle(isDark, liteMode, minWidth, Math.min(maxHeight, 360), 20);
  const { rendered, phase } = useAnimatedPopoverPresence(open, liteMode ? 10 : 175);
  const [coords, setCoords] = useState<{ left: number; top: number; originX: number; originY: number }>({
    left: -9999,
    top: -9999,
    originX: minWidth - 20,
    originY: 0,
  });
  const lastAnchorRef = useRef<{
    rect?: MusicLiquidMenuProps['anchorRect'];
    point?: MusicLiquidMenuProps['anchorPoint'];
  }>({});
  const lastItemsRef = useRef<LiquidMenuEntry[]>(items);

  if (open) {
    lastAnchorRef.current = { rect: anchorRect, point: anchorPoint };
    lastItemsRef.current = items;
  }

  useEffect(() => {
    if (!rendered) return;
    const effectiveRect = open ? anchorRect : lastAnchorRef.current.rect;
    const effectivePoint = open ? anchorPoint : lastAnchorRef.current.point;

    const positionMenu = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const panelW = panelRef.current?.offsetWidth || minWidth;
      const panelH = Math.min(panelRef.current?.offsetHeight || 320, maxHeight);
      const pad = 12;

      let left = vw / 2 - panelW / 2;
      let top = vh / 2 - panelH / 2;
      let targetOriginX = panelW / 2;
      let targetOriginY = 0;

      if (effectivePoint) {
        left = effectivePoint.x;
        top = effectivePoint.y;
        targetOriginX = effectivePoint.x;
        targetOriginY = effectivePoint.y;
      } else if (effectiveRect) {
        left = align === 'right' ? effectiveRect.right - panelW : effectiveRect.left;
        top = effectiveRect.bottom + 8;
        if (top + panelH > vh - pad && effectiveRect.top - panelH - 8 >= pad) {
          top = effectiveRect.top - panelH - 8;
        }
        targetOriginX = effectiveRect.left + effectiveRect.width / 2;
        targetOriginY = effectiveRect.top + effectiveRect.height / 2;
      }

      if (left + panelW > vw - pad) left = vw - panelW - pad;
      if (left < pad) left = pad;
      if (top + panelH > vh - pad) top = vh - panelH - pad;
      if (top < pad) top = pad;

      const relX = Math.max(0, Math.min(panelW, targetOriginX - left));
      const relY = Math.max(0, Math.min(panelH, targetOriginY - top));
      setCoords({ left, top, originX: relX, originY: relY });
    };

    const raf = window.requestAnimationFrame(positionMenu);
    if (!open) {
      return () => window.cancelAnimationFrame(raf);
    }

    const handlePointer = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const handleScrollOrResize = () => {
      if (panelRef.current) positionMenu();
    };

    document.addEventListener('mousedown', handlePointer, true);
    document.addEventListener('keydown', handleKey);
    window.addEventListener('resize', handleScrollOrResize);
    return () => {
      window.cancelAnimationFrame(raf);
      document.removeEventListener('mousedown', handlePointer, true);
      document.removeEventListener('keydown', handleKey);
      window.removeEventListener('resize', handleScrollOrResize);
    };
  }, [rendered, open, anchorRect, anchorPoint, align, minWidth, maxHeight, onClose, items]);

  if (!rendered || typeof document === 'undefined') return null;

  const displayItems = open ? items : lastItemsRef.current;
  const positioned = coords.left > -9000;

  return createPortal(
    <div
      ref={panelRef}
      role="menu"
      aria-label={ariaLabel}
      style={{
        ...glassStyle,
        position: 'fixed',
        left: coords.left,
        top: coords.top,
        minWidth,
        maxWidth: 'calc(100vw - 24px)',
        maxHeight: `min(${maxHeight}px, calc(100vh - 24px))`,
        transformOrigin: `${coords.originX}px ${coords.originY}px`,
        visibility: positioned ? 'visible' : 'hidden',
        zIndex: 9999,
      }}
      onClick={(e) => e.stopPropagation()}
      className={`rounded-2xl border overflow-y-auto overscroll-contain ${
        !liteMode && positioned
          ? phase === 'enter'
            ? 'music-glass-pop-enter'
            : 'music-glass-pop-exit'
          : ''
      } ${
        isDark
          ? 'bg-[#121318]/78 border-white/[0.18] text-white'
          : 'bg-white/84 border-slate-900/[0.12] text-slate-900'
      }`}
    >
      {/* Top specular Liquid Glass rim */}
      <div
        aria-hidden="true"
        className={`pointer-events-none sticky top-0 h-px w-full ${
          isDark
            ? 'bg-gradient-to-r from-transparent via-white/40 to-transparent'
            : 'bg-gradient-to-r from-transparent via-white/95 to-transparent'
        }`}
      />
      <MenuPanelContent entries={displayItems} isDark={isDark} liteMode={liteMode} onClose={onClose} />
    </div>,
    document.body
  );
};
