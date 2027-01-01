import React, { useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Icon } from './Icon';
import type { DockEdge, ShellWorkArea } from './shellLayout';
import type { StartMenuAnchor } from './OSContext';
import {
  useStartLauncher,
  type StartAppEntry,
  type LauncherActionItem,
} from './useStartLauncher';

export type { StartMenuAnchor };

interface Props {
  open: boolean;
  onClose: () => void;
  startPos?: StartMenuAnchor | null;
}

/**
 * Computes fixed viewport coordinates, CSS transformOrigin, and slide offset directly from
 * the active 4-edge dock placement, snapWorkArea, and Start button anchor so docked Start Menus
 * always open beside the active edge without overlapping the dock or top system bar.
 */
function computeMenuPlacement(
  anchor: StartMenuAnchor | null | undefined,
  dockEdge: DockEdge,
  workArea: ShellWorkArea,
  options?: { preferWidth?: number; preferHeight?: number; centerHorizontal?: boolean }
): {
  style: React.CSSProperties;
  transformOrigin: string;
  enterOffset: { x: number; y: number };
} {
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const gap = 10;
  const minX = Math.max(12, workArea.x + 8);
  const minY = Math.max(12, workArea.y + 8);
  const maxRight = Math.min(vw - 12, workArea.x + workArea.width - 8);
  const maxBottom = Math.min(vh - 12, workArea.y + workArea.height - 8);
  const availW = Math.max(296, maxRight - minX);
  const availH = Math.max(280, maxBottom - minY);
  const menuW = Math.min(options?.preferWidth ?? 760, availW);
  const menuH = Math.min(options?.preferHeight ?? 540, availH);

  const hasAnchor = Boolean(anchor && Number.isFinite(anchor.x));
  const btnLeft = hasAnchor ? anchor!.left ?? anchor!.x : minX;
  const btnWidth = hasAnchor ? Math.max(24, anchor!.width || 40) : 40;
  const btnRight = hasAnchor ? anchor!.right ?? btnLeft + btnWidth : btnLeft + btnWidth;
  const btnHeight = hasAnchor ? Math.max(24, anchor!.height || 40) : 40;
  const btnTop = hasAnchor ? anchor!.top ?? anchor!.y ?? maxBottom - btnHeight : minY;
  const btnBottom = hasAnchor ? anchor!.bottom ?? btnTop + btnHeight : btnTop + btnHeight;
  const btnCenterX = btnLeft + btnWidth / 2;
  const btnCenterY = btnTop + btnHeight / 2;

  if (dockEdge === 'left') {
    const left = Math.min(maxRight - menuW, Math.max(minX, hasAnchor ? Math.max(minX, btnRight + gap) : minX));
    const top = Math.max(minY, Math.min(maxBottom - menuH, hasAnchor ? btnTop : minY));
    const originY = Math.max(16, Math.min(menuH - 16, btnCenterY - top));
    return {
      style: { position: 'fixed', left, top, width: menuW, maxHeight: availH },
      transformOrigin: `0px ${Math.round(originY)}px`,
      enterOffset: { x: -14, y: 0 },
    };
  }

  if (dockEdge === 'right') {
    const anchorLeft = hasAnchor ? btnLeft - menuW - gap : maxRight - menuW;
    const left = Math.max(minX, Math.min(maxRight - menuW, anchorLeft));
    const top = Math.max(minY, Math.min(maxBottom - menuH, hasAnchor ? btnTop : minY));
    const originY = Math.max(16, Math.min(menuH - 16, btnCenterY - top));
    return {
      style: { position: 'fixed', left, top, width: menuW, maxHeight: availH },
      transformOrigin: `${Math.round(menuW)}px ${Math.round(originY)}px`,
      enterOffset: { x: 14, y: 0 },
    };
  }

  // Horizontal bar (Top or Bottom)
  const centeredLeft = minX + Math.max(0, (availW - menuW) / 2);
  const targetLeft = options?.centerHorizontal ? centeredLeft : hasAnchor ? btnLeft : minX;
  const left = Math.max(minX, Math.min(maxRight - menuW, targetLeft));
  const originX = options?.centerHorizontal
    ? menuW / 2
    : Math.max(16, Math.min(menuW - 16, btnCenterX - left));

  if (dockEdge === 'top') {
    const top = Math.min(maxBottom - menuH, Math.max(minY, hasAnchor ? Math.max(minY, btnBottom + gap) : minY));
    return {
      style: { position: 'fixed', left, top, width: menuW, maxHeight: availH },
      transformOrigin: `${Math.round(originX)}px 0px`,
      enterOffset: { x: 0, y: -14 },
    };
  }

  const minBottomOffset = Math.max(12, workArea.insets.bottom + gap);
  const bottom = Math.max(
    minBottomOffset,
    Math.min(vh - minY - 120, hasAnchor ? vh - btnTop + gap : minBottomOffset)
  );
  return {
    style: { position: 'fixed', left, bottom, width: menuW, maxHeight: availH },
    transformOrigin: `${Math.round(originX)}px 100%`,
    enterOffset: { x: 0, y: 14 },
  };
}

interface SearchResultsProps {
  items: LauncherActionItem[];
  selectedIndex: number;
  onHoverIndex: (idx: number) => void;
  onExecute: (item: LauncherActionItem) => void;
  isLight: boolean;
  isJa: boolean;
  useInlineChat: boolean;
  compact?: boolean;
  square?: boolean;
}

/** Shared keyboard-navigable unified search results (Apps + Files + Web + Ask AI) */
const SharedSearchResults: React.FC<SearchResultsProps> = ({
  items,
  selectedIndex,
  onHoverIndex,
  onExecute,
  isLight,
  isJa,
  useInlineChat,
  compact = false,
  square = false,
}) => {
  const radius = square ? 'rounded-sm' : 'rounded-2xl';
  const idleRow = isLight
    ? 'bg-slate-900/[0.04] hover:bg-slate-900/[0.09] border border-slate-900/10 text-slate-900'
    : 'bg-white/[0.05] hover:bg-white/[0.11] border border-white/10 text-slate-100';
  const activeRow = isLight
    ? 'bg-sky-600/14 border border-sky-600/45 text-slate-950 shadow-sm'
    : 'bg-sky-400/20 border border-sky-300/45 text-white shadow-sm';
  const muted = isLight ? 'text-slate-600' : 'text-slate-300/75';

  if (items.length === 0) {
    return (
      <div className={`py-8 text-center text-xs ${muted}`}>
        {isJa ? '一致する候補がありません' : 'No matching results'}
      </div>
    );
  }

  return (
    <div className="space-y-1.5" role="listbox" aria-label={isJa ? '検索結果' : 'Search results'}>
      {items.map((item, idx) => {
        const isActive = idx === selectedIndex;
        const rowCls = `w-full flex items-center justify-between gap-2.5 ${
          compact ? 'px-2.5 py-2' : 'px-3 py-2.5'
        } ${radius} text-left transition cursor-pointer ${isActive ? activeRow : idleRow}`;

        if (item.kind === 'app') {
          return (
            <button
              key={item.key}
              type="button"
              role="option"
              aria-selected={isActive}
              onMouseEnter={() => onHoverIndex(idx)}
              onClick={() => onExecute(item)}
              className={rowCls}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <Icon name={item.app.icon} size={22} />
                <div className="min-w-0 leading-tight">
                  <div className="text-xs font-semibold truncate">{item.app.label}</div>
                  <div className={`text-[10px] truncate ${muted}`}>
                    {isJa ? 'アプリを起動' : 'Launch app'}
                  </div>
                </div>
              </div>
              <span className={`text-[10px] font-mono shrink-0 ${muted}`}>Enter ↵</span>
            </button>
          );
        }

        if (item.kind === 'file') {
          return (
            <button
              key={item.key}
              type="button"
              role="option"
              aria-selected={isActive}
              onMouseEnter={() => onHoverIndex(idx)}
              onClick={() => onExecute(item)}
              className={rowCls}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <Icon name="FileText" size={16} fluent={false} className="text-sky-400 shrink-0" />
                <div className="min-w-0 leading-tight">
                  <div className="text-xs font-medium truncate">{item.file.name}</div>
                  <div className={`text-[10px] truncate ${muted}`}>
                    {item.file.path.slice(0, -1).join('/') || '/'}
                  </div>
                </div>
              </div>
              <span className={`text-[10px] shrink-0 ${muted}`}>{isJa ? 'ファイル' : 'File'}</span>
            </button>
          );
        }

        if (item.kind === 'web') {
          return (
            <button
              key={item.key}
              type="button"
              role="option"
              aria-selected={isActive}
              onMouseEnter={() => onHoverIndex(idx)}
              onClick={() => onExecute(item)}
              className={rowCls}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <Icon name="Globe" size={16} fluent={false} className="text-cyan-400 shrink-0" />
                <span className="text-xs font-medium truncate">
                  {item.isDirectUrl
                    ? isJa
                      ? `「${item.query}」をブラウザで開く`
                      : `Open "${item.query}" in Browser`
                    : isJa
                    ? `「${item.query}」をブラウザで検索`
                    : `Search "${item.query}" on the Web`}
                </span>
              </div>
              <Icon name="ArrowUpRight" size={14} fluent={false} className="opacity-70 shrink-0" />
            </button>
          );
        }

        return (
          <button
            key={item.key}
            type="button"
            role="option"
            aria-selected={isActive}
            onMouseEnter={() => onHoverIndex(idx)}
            onClick={() => onExecute(item)}
            className={rowCls}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <Icon name="Sparkles" size={16} fluent={false} className="text-violet-400 shrink-0" />
              <span className="text-xs font-medium truncate">
                {useInlineChat
                  ? isJa
                    ? `「${item.query}」を右の AI に聞く`
                    : `Ask side AI about "${item.query}"`
                  : isJa
                  ? `「${item.query}」を AI アシスタントに聞く`
                  : `Ask AI Assistant about "${item.query}"`}
              </span>
            </div>
            <Icon name="ArrowRight" size={14} fluent={false} className="opacity-70 shrink-0" />
          </button>
        );
      })}
    </div>
  );
};

export function StartMenu({ open, onClose, startPos }: Props) {
  const L = useStartLauncher(open, onClose);
  const {
    user,
    isLight,
    isJa,
    shellMode,
    uiStyle,
    shellLayout,
    calendarTasks,
    lockSystem,
    openApp,
    setShellMode,
    query,
    setQuery,
    trimmedQuery,
    showAllApps,
    setShowAllApps,
    selectedIndex,
    setSelectedIndex,
    pinnedApps,
    allApps,
    sortedAllApps,
    recentApps,
    matchedFiles,
    searchActionItems,
    launchAppEntry,
    openFileCandidate,
    executeActionItem,
    createKeyboardHandler,
    chatInput,
    setChatInput,
    chatLoading,
    messages,
    setMessages,
    sendToAIChat,
    searchInputRef,
    chatEndRef,
  } = L;

  // Android bottom-sheet swipe-down gesture ref
  const androidTouchStartYRef = useRef<number | null>(null);
  // iOS App Library active folder modal state
  const [iosOpenFolder, setIosOpenFolder] = useState<string | null>(null);

  const isGen1 = shellMode === 'windows' && uiStyle === 'glassium';
  const isFullScreenMode =
    shellMode === 'mac' ||
    shellMode === 'ubuntu' ||
    shellMode === 'windows8' ||
    shellMode === 'metro' ||
    shellMode === 'android' ||
    shellMode === 'ios';

  const placement = useMemo(() => {
    if (shellMode === 'windows11') {
      return computeMenuPlacement(startPos, shellLayout.dockEdge, shellLayout.snapWorkArea, {
        preferWidth: 620,
        preferHeight: 580,
        centerHorizontal: true,
      });
    }
    if (shellMode === 'windows10') {
      return computeMenuPlacement(startPos, shellLayout.dockEdge, shellLayout.snapWorkArea, {
        preferWidth: 690,
        preferHeight: 540,
      });
    }
    if (shellMode === 'dex') {
      return computeMenuPlacement(startPos, shellLayout.dockEdge, shellLayout.snapWorkArea, {
        preferWidth: 520,
        preferHeight: 540,
      });
    }
    if (shellMode === 'chromeos') {
      return computeMenuPlacement(startPos, shellLayout.dockEdge, shellLayout.snapWorkArea, {
        preferWidth: 560,
        preferHeight: 560,
        centerHorizontal: false,
      });
    }
    // Default 'windows' (Glassium side-by-side AI Start)
    return computeMenuPlacement(startPos, shellLayout.dockEdge, shellLayout.snapWorkArea, {
      preferWidth: 760,
      preferHeight: 570,
    });
  }, [shellMode, startPos, shellLayout.dockEdge, shellLayout.snapWorkArea]);

  // Material Design 3 adaptive tonal surface tokens
  const m3Surface = isLight
    ? 'bg-[#f4f6fb]/92 border border-slate-900/12 text-slate-900 shadow-[0_24px_64px_rgba(15,23,42,0.18)]'
    : 'bg-[#131722]/92 border border-white/14 text-slate-100 shadow-[0_24px_64px_rgba(0,0,0,0.58)]';
  const m3Container = isLight
    ? 'bg-slate-900/[0.045] hover:bg-slate-900/[0.09] border border-slate-900/[0.08]'
    : 'bg-white/[0.055] hover:bg-white/[0.11] border border-white/[0.09]';
  const m3SelectedTile = isLight
    ? 'bg-sky-500/15 ring-2 ring-sky-500/60 border-sky-500/40'
    : 'bg-sky-400/20 ring-2 ring-sky-400/70 border-sky-300/45';
  const m3Input = isLight
    ? 'bg-white/90 border-slate-900/15 text-slate-900 placeholder:text-slate-500 focus-within:border-sky-500/70 focus-within:ring-2 focus-within:ring-sky-500/20'
    : 'bg-[#1c2231]/90 border-white/15 text-slate-100 placeholder:text-slate-400 focus-within:border-sky-400/70 focus-within:ring-2 focus-within:ring-sky-400/20';
  const subtleDivider = isLight ? 'border-slate-900/10' : 'border-white/12';
  const labelMuted = isLight ? 'text-slate-700' : 'text-slate-200/85';
  const subMuted = isLight ? 'text-slate-500' : 'text-slate-400';

  const insets = shellLayout.snapWorkArea.insets;

  // Group apps alphabetically for Windows 10 A-Z list
  const win10GroupedApps = useMemo(() => {
    const groups: { letter: string; items: StartAppEntry[] }[] = [];
    const map = new Map<string, StartAppEntry[]>();
    for (const app of sortedAllApps) {
      const ch = (app.label.trim()[0] || '#').toUpperCase();
      const bucket = /[A-Z0-9\u3040-\u30ff\u4e00-\u9faf]/.test(ch) ? ch : '#';
      const arr = map.get(bucket) ?? [];
      arr.push(app);
      map.set(bucket, arr);
    }
    for (const [letter, items] of map.entries()) {
      groups.push({ letter, items });
    }
    return groups;
  }, [sortedAllApps]);

  // Categorized folders for iOS App Library & Metro panorama
  const categorizedFolders = useMemo(() => {
    const defs: {
      id: StartAppEntry['category'];
      titleJa: string;
      titleEn: string;
      accent: string;
    }[] = [
      { id: 'productivity', titleJa: '仕事・ユーティリティ', titleEn: 'Productivity', accent: '#0050ef' },
      { id: 'media', titleJa: '音楽・クリエイティブ', titleEn: 'Media & Create', accent: '#d80073' },
      { id: 'games', titleJa: 'ゲーム・エンタメ', titleEn: 'Games', accent: '#e67e22' },
      { id: 'system', titleJa: 'システム・ファイル', titleEn: 'System', accent: '#00aba9' },
      { id: 'custom', titleJa: 'インストール済み', titleEn: 'Installed', accent: '#7158e2' },
    ];
    return defs
      .map((d) => ({
        ...d,
        title: isJa ? d.titleJa : d.titleEn,
        apps: allApps.filter((a) => a.category === d.id),
      }))
      .filter((f) => f.apps.length > 0);
  }, [allApps, isJa]);

  // Shared Search Input renderer
  const renderSearchBar = (opts: {
    placeholderJa?: string;
    placeholderEn?: string;
    roundedCls?: string;
    gridItems: StartAppEntry[];
    gridCols: number;
    useInlineChat?: boolean;
    className?: string;
  }) => {
    const onKeyDown = createKeyboardHandler(opts.gridItems, opts.gridCols, Boolean(opts.useInlineChat));
    return (
      <div
        className={`flex items-center gap-2.5 h-11 px-3.5 border transition ${m3Input} ${
          opts.roundedCls ?? 'rounded-full'
        } ${opts.className ?? ''}`}
      >
        <Icon
          name="Search"
          size={16}
          fluent={false}
          className={isLight ? 'text-slate-600 shrink-0' : 'text-slate-300 shrink-0'}
        />
        <input
          ref={searchInputRef}
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder={
            isJa
              ? opts.placeholderJa ?? 'アプリ・ファイル・Web を検索...'
              : opts.placeholderEn ?? 'Search apps, files, or web...'
          }
          className="flex-1 bg-transparent text-xs sm:text-[13px] font-medium outline-none min-w-0"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery('')}
            className="opacity-70 hover:opacity-100 p-1 rounded-full cursor-pointer"
            aria-label={isJa ? 'クリア' : 'Clear'}
          >
            <Icon name="X" size={14} fluent={false} />
          </button>
        )}
      </div>
    );
  };

  // =========================================================================
  // 1. WINDOWS (Glassium Default — Glasispect + M3 Side-by-Side AI Start)
  // =========================================================================
  const renderWindowsDefault = () => {
    const visibleGrid = showAllApps ? sortedAllApps : pinnedApps;
    return (
      <div className="flex flex-col sm:flex-row max-h-[min(590px,calc(100dvh-96px))]">
        {/* Left Column: M3 Search + Pinned Grid + Files + Footer */}
        <div className="flex-[1.22] min-w-0 flex flex-col p-4 gap-3.5">
          {isGen1 && (
            <div className={`px-3 py-1 rounded-xl text-[10.5px] font-semibold flex items-center justify-between border ${subtleDivider} bg-gradient-to-r from-cyan-500/18 via-sky-500/10 to-indigo-500/15 text-cyan-200`}>
              <span>{isJa ? 'Glasispect UI 初代 · スタート' : 'Glasispect UI Gen 1 · Start'}</span>
              <span className="opacity-70 font-mono text-[9.5px]">GlassiumOS 6</span>
            </div>
          )}

          {renderSearchBar({
            gridItems: visibleGrid,
            gridCols: showAllApps ? 2 : 4,
            useInlineChat: true,
            roundedCls: 'rounded-full',
          })}

          <div className="relative flex-1 min-h-0 flex flex-col">
            <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar space-y-3.5 pr-1 pb-4 max-h-[390px]">
              {trimmedQuery ? (
                <SharedSearchResults
                  items={searchActionItems}
                  selectedIndex={selectedIndex}
                  onHoverIndex={setSelectedIndex}
                  onExecute={(item) => executeActionItem(item, true)}
                  isLight={isLight}
                  isJa={isJa}
                  useInlineChat={true}
                />
              ) : showAllApps ? (
                <div className="space-y-2">
                  <div className="flex items-center justify-between px-1">
                    <span className={`text-[11px] font-semibold ${labelMuted}`}>
                      {isJa ? 'すべてのアプリ' : 'All Apps'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowAllApps(false)}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-semibold cursor-pointer ${m3Container}`}
                    >
                      {isJa ? '‹ 戻る' : '‹ Back'}
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {sortedAllApps.map((app, idx) => (
                      <button
                        key={app.uid}
                        type="button"
                        onMouseEnter={() => setSelectedIndex(idx)}
                        onClick={() => launchAppEntry(app)}
                        className={`flex items-center gap-2.5 px-2.5 py-2 rounded-2xl text-left transition cursor-pointer ${
                          idx === selectedIndex ? m3SelectedTile : m3Container
                        }`}
                      >
                        <Icon name={app.icon} size={22} />
                        <span className="text-xs font-medium truncate">{app.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <>
                  <div className="space-y-2">
                    <div className="flex items-center justify-between px-1">
                      <span className={`text-[11px] font-semibold ${labelMuted}`}>
                        {isJa ? 'ピン留め済み' : 'Pinned'}
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowAllApps(true)}
                        className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full transition cursor-pointer ${m3Container}`}
                      >
                        {isJa ? 'すべて ›' : 'All ›'}
                      </button>
                    </div>
                    <div className="grid grid-cols-4 gap-1.5">
                      {pinnedApps.map((app, idx) => (
                        <button
                          key={app.uid}
                          type="button"
                          title={app.label}
                          onMouseEnter={() => setSelectedIndex(idx)}
                          onClick={() => launchAppEntry(app)}
                          className={`flex flex-col items-center justify-start gap-1.5 py-2.5 px-1 rounded-2xl transition cursor-pointer ${
                            idx === selectedIndex ? m3SelectedTile : m3Container
                          }`}
                        >
                          <Icon name={app.icon} size={28} />
                          <span className="text-[10.5px] leading-tight font-semibold line-clamp-2 [word-break:keep-all] [overflow-wrap:anywhere] w-full text-center">
                            {app.label}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {matchedFiles.length > 0 && (
                    <div className={`pt-3 border-t space-y-1.5 ${subtleDivider}`}>
                      <span className={`text-[11px] font-semibold px-1 block ${labelMuted}`}>
                        {isJa ? '最近のファイル' : 'Recent Files'}
                      </span>
                      <div className="space-y-1">
                        {matchedFiles.slice(0, 4).map((file) => (
                          <button
                            key={file.path.join('/')}
                            type="button"
                            onClick={() => openFileCandidate(file)}
                            className={`w-full flex items-center justify-between gap-3 px-3 py-2 rounded-2xl text-left transition cursor-pointer ${m3Container}`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <Icon name="FileText" size={14} fluent={false} className="text-sky-400 shrink-0" />
                              <span className="text-xs font-medium truncate">{file.name}</span>
                            </div>
                            <span className={`text-[10px] truncate max-w-[110px] ${subMuted}`}>
                              {file.path.slice(0, -1).join('/') || '/'}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>

          {/* M3 User & Power Footer */}
          <div className={`pt-2.5 border-t flex items-center justify-between gap-2 ${subtleDivider}`}>
            <div className="flex items-center gap-2.5 min-w-0">
              <div className={`w-8 h-8 rounded-full border border-sky-400/60 flex items-center justify-center shrink-0 ${isLight ? 'bg-sky-500/12' : 'bg-sky-500/20'}`}>
                <Icon name="User" size={14} fluent={false} className="text-sky-400" />
              </div>
              <div className="min-w-0 leading-tight">
                <div className="text-xs font-semibold truncate">{user?.name || 'Glassium User'}</div>
                <div className={`text-[10px] truncate ${subMuted}`}>GlassiumOS 6</div>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  openApp('settings');
                  onClose();
                }}
                className={`h-9 px-3 rounded-full flex items-center gap-1.5 text-xs font-semibold transition cursor-pointer ${m3Container}`}
              >
                <Icon name="Settings" size={14} fluent={false} />
                <span>{isJa ? '設定' : 'Settings'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  lockSystem();
                }}
                title={isJa ? 'ロック' : 'Lock'}
                className={`w-9 h-9 rounded-full flex items-center justify-center transition cursor-pointer ${m3Container}`}
              >
                <Icon name="Lock" size={14} fluent={false} />
              </button>
            </div>
          </div>
        </div>

        {/* Right Column: Side-by-Side Integrated AI Chat */}
        <div
          className={`flex-[0.95] min-w-0 flex flex-col p-4 gap-3 border-t sm:border-t-0 sm:border-l ${subtleDivider} ${
            isLight ? 'bg-slate-200/35' : 'bg-black/25'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className={`w-7 h-7 rounded-xl flex items-center justify-center shrink-0 ${isLight ? 'bg-sky-500/15 text-sky-600' : 'bg-sky-500/20 text-sky-300'}`}>
                <Icon name="Sparkles" size={14} fluent={false} />
              </div>
              <div className="min-w-0 leading-tight">
                <div className="text-xs font-bold truncate">{isJa ? 'AI チャット' : 'AI Chat'}</div>
                <div className={`text-[10px] truncate ${subMuted}`}>
                  {isJa ? '質問・OS操作を直接実行' : 'Ask & control OS'}
                </div>
              </div>
            </div>
            {messages.length > 0 && (
              <button
                type="button"
                onClick={() => setMessages([])}
                className={`px-2.5 py-1 rounded-full text-[10px] font-semibold cursor-pointer ${m3Container}`}
              >
                {isJa ? '消去' : 'Clear'}
              </button>
            )}
          </div>

          <div className="flex-1 min-h-[180px] max-h-[390px] overflow-y-auto custom-scrollbar space-y-2 pr-1">
            {messages.length === 0 ? (
              <div className="h-full flex flex-col justify-center items-center text-center gap-3 py-4 px-2">
                <div className={`rounded-2xl px-3.5 py-2.5 text-xs font-medium leading-relaxed ${isLight ? 'bg-white/80 text-slate-800' : 'bg-white/[0.06] text-slate-100'}`}>
                  {isJa
                    ? '調べものや OS の操作を話しかけるだけで実行できます。'
                    : 'Ask a question or type an OS command right here.'}
                </div>
                <div className="flex flex-wrap justify-center gap-1.5">
                  {(isJa
                    ? ['設定を開いて', 'ブラウザを開いて', 'ライトモードにして', '音量を50にして']
                    : ['Open Settings', 'Open Browser', 'Light mode', 'Volume 50']
                  ).map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => void sendToAIChat(preset)}
                      className={`px-2.5 py-1.5 rounded-full text-[11px] font-medium cursor-pointer transition ${m3Container}`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((m) => (
                <div key={m.id} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                  <div
                    className={`max-w-[88%] rounded-2xl px-3 py-2 text-xs leading-relaxed whitespace-pre-wrap ${
                      m.role === 'user'
                        ? isLight
                          ? 'bg-sky-600 text-white font-medium'
                          : 'bg-sky-500/35 border border-sky-300/30 text-white font-medium'
                        : isLight
                        ? 'bg-white/90 border border-slate-900/10 text-slate-900'
                        : 'bg-white/[0.08] border border-white/12 text-slate-100'
                    }`}
                  >
                    {m.text}
                  </div>
                </div>
              ))
            )}
            {chatLoading && (
              <div className="flex justify-start">
                <div className={`rounded-2xl px-3 py-2 text-xs ${isLight ? 'bg-white/80 text-slate-700' : 'bg-white/[0.08] text-slate-200'}`}>
                  {isJa ? '考え中...' : 'Thinking...'}
                </div>
              </div>
            )}
            <div ref={chatEndRef} />
          </div>

          <div className="flex items-center gap-1.5 pt-1">
            <input
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void sendToAIChat(chatInput);
                }
              }}
              placeholder={isJa ? 'AI にメッセージ...' : 'Message AI...'}
              className={`flex-1 h-9 px-3 rounded-full border text-xs font-medium outline-none min-w-0 ${m3Input}`}
            />
            <button
              type="button"
              disabled={chatLoading || !chatInput.trim()}
              onClick={() => void sendToAIChat(chatInput)}
              className="h-9 px-3.5 rounded-full bg-sky-500 hover:bg-sky-400 text-white font-semibold text-xs disabled:opacity-50 whitespace-nowrap transition cursor-pointer"
            >
              {isJa ? '送信' : 'Send'}
            </button>
          </div>
        </div>
      </div>
    );
  };

  // =========================================================================
  // 2. WINDOWS 11 (Centered Pinned Grid + Recommended + Tinted Bottom User Bar)
  // =========================================================================
  const renderWindows11 = () => {
    const visibleGrid = showAllApps ? sortedAllApps : pinnedApps;
    return (
      <div className="flex flex-col max-h-[min(590px,calc(100dvh-96px))]">
        <div className="p-5 pb-3 space-y-4 flex-1 min-h-0 overflow-y-auto custom-scrollbar">
          {renderSearchBar({
            gridItems: visibleGrid,
            gridCols: showAllApps ? 2 : 6,
            roundedCls: 'rounded-full',
            placeholderJa: 'アプリ・設定・ドキュメントを検索',
            placeholderEn: 'Search for apps, settings, and documents',
          })}

          {trimmedQuery ? (
            <SharedSearchResults
              items={searchActionItems}
              selectedIndex={selectedIndex}
              onHoverIndex={setSelectedIndex}
              onExecute={(item) => executeActionItem(item, false)}
              isLight={isLight}
              isJa={isJa}
              useInlineChat={false}
            />
          ) : showAllApps ? (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between px-1">
                <span className={`text-xs font-bold ${labelMuted}`}>
                  {isJa ? 'すべてのアプリ' : 'All apps'}
                </span>
                <button
                  type="button"
                  onClick={() => setShowAllApps(false)}
                  className={`px-3 py-1 rounded-full text-[11px] font-semibold cursor-pointer ${m3Container}`}
                >
                  {isJa ? '‹ 戻る' : '‹ Back'}
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {sortedAllApps.map((app, idx) => (
                  <button
                    key={app.uid}
                    type="button"
                    onMouseEnter={() => setSelectedIndex(idx)}
                    onClick={() => launchAppEntry(app)}
                    className={`flex items-center gap-3 px-3 py-2 rounded-xl text-left transition cursor-pointer ${
                      idx === selectedIndex ? m3SelectedTile : m3Container
                    }`}
                  >
                    <Icon name={app.icon} size={22} />
                    <span className="text-xs font-medium truncate">{app.label}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <>
              <div className="space-y-2.5">
                <div className="flex items-center justify-between px-1">
                  <span className={`text-xs font-bold ${labelMuted}`}>
                    {isJa ? 'ピン留め済み' : 'Pinned'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowAllApps(true)}
                    className={`px-3 py-1 rounded-full text-[11px] font-semibold cursor-pointer transition ${m3Container}`}
                  >
                    {isJa ? 'すべてのアプリ ›' : 'All apps ›'}
                  </button>
                </div>
                <div className="grid grid-cols-4 sm:grid-cols-6 gap-1.5">
                  {pinnedApps.map((app, idx) => (
                    <button
                      key={app.uid}
                      type="button"
                      onMouseEnter={() => setSelectedIndex(idx)}
                      onClick={() => launchAppEntry(app)}
                      className={`flex flex-col items-center justify-start gap-1.5 py-2.5 px-1 rounded-2xl transition cursor-pointer ${
                        idx === selectedIndex ? m3SelectedTile : 'hover:bg-white/[0.08] border border-transparent'
                      }`}
                    >
                      <Icon name={app.icon} size={28} />
                      <span className="text-[10.5px] font-medium text-center line-clamp-2 leading-tight w-full">
                        {app.label}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              <div className={`pt-3 border-t space-y-2 ${subtleDivider}`}>
                <span className={`text-xs font-bold px-1 block ${labelMuted}`}>
                  {isJa ? 'おすすめ（最近使った項目）' : 'Recommended'}
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {recentApps.slice(0, 4).map((app) => (
                    <button
                      key={`rec-${app.uid}`}
                      type="button"
                      onClick={() => launchAppEntry(app)}
                      className={`flex items-center gap-3 px-3 py-2 rounded-xl text-left transition cursor-pointer ${m3Container}`}
                    >
                      <Icon name={app.icon} size={22} />
                      <div className="min-w-0 leading-tight">
                        <div className="text-xs font-semibold truncate">{app.label}</div>
                        <div className={`text-[10px] truncate ${subMuted}`}>
                          {isJa ? '最近起動' : 'Recently used'}
                        </div>
                      </div>
                    </button>
                  ))}
                  {matchedFiles.slice(0, 2).map((file) => (
                    <button
                      key={`rec-file-${file.path.join('/')}`}
                      type="button"
                      onClick={() => openFileCandidate(file)}
                      className={`flex items-center gap-3 px-3 py-2 rounded-xl text-left transition cursor-pointer ${m3Container}`}
                    >
                      <Icon name="FileText" size={18} fluent={false} className="text-sky-400 shrink-0" />
                      <div className="min-w-0 leading-tight">
                        <div className="text-xs font-semibold truncate">{file.name}</div>
                        <div className={`text-[10px] truncate ${subMuted}`}>
                          {file.path.slice(0, -1).join('/') || '/'}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>

        {/* Full-bleed Tinted Bottom User Bar */}
        <div
          className={`px-5 py-3 border-t flex items-center justify-between gap-2 ${subtleDivider} ${
            isLight ? 'bg-slate-900/[0.04]' : 'bg-black/30'
          }`}
        >
          <button
            type="button"
            onClick={() => {
              openApp('settings');
              onClose();
            }}
            className="flex items-center gap-2.5 px-2 py-1 rounded-xl hover:bg-white/10 transition cursor-pointer min-w-0"
          >
            <div className="w-8 h-8 rounded-full bg-sky-500/20 border border-sky-400/50 flex items-center justify-center shrink-0">
              <Icon name="User" size={14} fluent={false} className="text-sky-400" />
            </div>
            <span className="text-xs font-semibold truncate">{user?.name || 'Glassium User'}</span>
          </button>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                openApp('settings');
                onClose();
              }}
              className="w-9 h-9 rounded-xl hover:bg-white/10 flex items-center justify-center transition cursor-pointer"
              title={isJa ? '設定' : 'Settings'}
            >
              <Icon name="Settings" size={15} fluent={false} />
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                lockSystem();
              }}
              className="w-9 h-9 rounded-xl hover:bg-white/10 flex items-center justify-center transition cursor-pointer"
              title={isJa ? 'ロック' : 'Lock'}
            >
              <Icon name="Power" size={15} fluent={false} />
            </button>
          </div>
        </div>
      </div>
    );
  };

  // =========================================================================
  // 3. WINDOWS 10 (Slim Rail + Left A-Z List + Right Live Tile Grid)
  // =========================================================================
  const renderWindows10 = () => {
    const tileColors = [
      'bg-[#0078d7]/90 hover:bg-[#1084e0] text-white',
      'bg-[#008272]/90 hover:bg-[#009684] text-white',
      'bg-[#5c2d91]/90 hover:bg-[#6d39a8] text-white',
      'bg-[#d83b01]/90 hover:bg-[#e64a12] text-white',
      'bg-[#107c10]/90 hover:bg-[#148f14] text-white',
      'bg-[#b4009e]/90 hover:bg-[#c80eb0] text-white',
    ];
    return (
      <div className="flex flex-col max-h-[min(560px,calc(100dvh-96px))]">
        {/* Crisp Low-Radius Search Header */}
        <div className={`p-3 border-b ${subtleDivider}`}>
          {renderSearchBar({
            gridItems: sortedAllApps,
            gridCols: 1,
            roundedCls: 'rounded-sm',
            placeholderJa: 'ここに入力して検索...',
            placeholderEn: 'Type here to search...',
          })}
        </div>

        {trimmedQuery ? (
          <div className="p-3 overflow-y-auto custom-scrollbar max-h-[450px]">
            <SharedSearchResults
              items={searchActionItems}
              selectedIndex={selectedIndex}
              onHoverIndex={setSelectedIndex}
              onExecute={(item) => executeActionItem(item, false)}
              isLight={isLight}
              isJa={isJa}
              useInlineChat={false}
              square={true}
            />
          </div>
        ) : (
          <div className="flex flex-1 min-h-0 overflow-hidden">
            {/* Slim Far-Left Action Rail */}
            <div
              className={`w-12 shrink-0 flex flex-col items-center justify-end py-2 gap-1 border-r ${subtleDivider} ${
                isLight ? 'bg-slate-900/[0.04]' : 'bg-black/30'
              }`}
            >
              <button
                type="button"
                onClick={() => {
                  openApp('explorer');
                  onClose();
                }}
                title={isJa ? 'ファイル' : 'Files'}
                className="w-10 h-10 rounded-sm hover:bg-sky-500/20 flex items-center justify-center cursor-pointer transition"
              >
                <Icon name="FolderOpen" size={16} fluent={false} />
              </button>
              <button
                type="button"
                onClick={() => {
                  openApp('settings');
                  onClose();
                }}
                title={isJa ? '設定' : 'Settings'}
                className="w-10 h-10 rounded-sm hover:bg-sky-500/20 flex items-center justify-center cursor-pointer transition"
              >
                <Icon name="Settings" size={16} fluent={false} />
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  lockSystem();
                }}
                title={isJa ? 'ロック' : 'Lock'}
                className="w-10 h-10 rounded-sm hover:bg-rose-500/25 flex items-center justify-center cursor-pointer transition"
              >
                <Icon name="Power" size={16} fluent={false} />
              </button>
            </div>

            {/* Middle A-Z App List */}
            <div className={`w-48 sm:w-56 shrink-0 overflow-y-auto custom-scrollbar p-2 space-y-2 border-r ${subtleDivider} max-h-[460px]`}>
              {win10GroupedApps.map((grp) => (
                <div key={grp.letter} className="space-y-0.5">
                  <div className="px-2 py-0.5 text-[10px] font-bold text-sky-400 uppercase tracking-wider">
                    {grp.letter}
                  </div>
                  {grp.items.map((app) => {
                    const flatIdx = sortedAllApps.findIndex((x) => x.uid === app.uid);
                    return (
                      <button
                        key={app.uid}
                        type="button"
                        onMouseEnter={() => setSelectedIndex(flatIdx)}
                        onClick={() => launchAppEntry(app)}
                        className={`w-full flex items-center gap-2.5 px-2 py-1.5 rounded-sm text-left transition cursor-pointer ${
                          flatIdx === selectedIndex
                            ? 'bg-[#0078d7] text-white'
                            : isLight
                            ? 'hover:bg-slate-900/10'
                            : 'hover:bg-white/10'
                        }`}
                      >
                        <Icon name={app.icon} size={18} />
                        <span className="text-xs font-medium truncate">{app.label}</span>
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>

            {/* Right Live Tile Grid */}
            <div className="flex-1 min-w-0 overflow-y-auto custom-scrollbar p-3 space-y-3 max-h-[460px]">
              <div className={`text-[11px] font-semibold tracking-wide ${labelMuted}`}>
                {isJa ? '生産性 ＆ ライブタイル' : 'Productivity & Live Tiles'}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                {pinnedApps.slice(0, 9).map((app, idx) => {
                  const isWide = idx === 0 || idx === 4;
                  return (
                    <button
                      key={`tile-${app.uid}`}
                      type="button"
                      onClick={() => launchAppEntry(app)}
                      className={`${
                        isWide ? 'col-span-2' : 'col-span-1'
                      } h-20 p-2.5 rounded-sm flex flex-col justify-between text-left transition active:scale-[0.98] cursor-pointer shadow-sm ${
                        tileColors[idx % tileColors.length]
                      }`}
                    >
                      <Icon name={app.icon} size={22} className="text-white" />
                      <span className="text-[11px] font-semibold truncate w-full">{app.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  };

  // =========================================================================
  // 4. DEX (Compact Taskbar-Anchored App Drawer)
  // =========================================================================
  const renderDeX = () => {
    const visibleGrid = showAllApps ? sortedAllApps : pinnedApps;
    return (
      <div className="flex flex-col max-h-[min(560px,calc(100dvh-96px))] p-4 gap-3.5">
        {renderSearchBar({
          gridItems: visibleGrid,
          gridCols: 4,
          roundedCls: 'rounded-full',
          placeholderJa: 'アプリを検索...',
          placeholderEn: 'Search apps...',
        })}

        {trimmedQuery ? (
          <div className="overflow-y-auto custom-scrollbar max-h-[400px]">
            <SharedSearchResults
              items={searchActionItems}
              selectedIndex={selectedIndex}
              onHoverIndex={setSelectedIndex}
              onExecute={(item) => executeActionItem(item, false)}
              isLight={isLight}
              isJa={isJa}
              useInlineChat={false}
            />
          </div>
        ) : (
          <>
            {/* Recent App Chips Strip */}
            <div className="space-y-1.5">
              <div className={`text-[10.5px] font-semibold px-1 ${subMuted}`}>
                {isJa ? '最近使ったアプリ' : 'Recent'}
              </div>
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                {recentApps.slice(0, 5).map((app) => (
                  <button
                    key={`dex-rec-${app.uid}`}
                    type="button"
                    onClick={() => launchAppEntry(app)}
                    className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-full shrink-0 text-[11px] font-medium transition cursor-pointer ${m3Container}`}
                  >
                    <Icon name={app.icon} size={16} />
                    <span>{app.label}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* App Drawer Icon Grid */}
            <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar max-h-[340px]">
              <div className="grid grid-cols-4 sm:grid-cols-5 gap-2">
                {visibleGrid.map((app, idx) => (
                  <button
                    key={`dex-${app.uid}`}
                    type="button"
                    onMouseEnter={() => setSelectedIndex(idx)}
                    onClick={() => launchAppEntry(app)}
                    className={`flex flex-col items-center gap-1.5 p-2 rounded-2xl transition cursor-pointer ${
                      idx === selectedIndex ? m3SelectedTile : 'hover:bg-white/[0.08]'
                    }`}
                  >
                    <div className={`w-12 h-12 rounded-[18px] flex items-center justify-center ${isLight ? 'bg-blue-500/10' : 'bg-blue-500/15'}`}>
                      <Icon name={app.icon} size={26} />
                    </div>
                    <span className="text-[10.5px] font-medium text-center line-clamp-2 leading-tight w-full">
                      {app.label}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            <div className={`pt-2.5 border-t flex items-center justify-between ${subtleDivider}`}>
              <button
                type="button"
                onClick={() => setShowAllApps((v) => !v)}
                className={`px-3 py-1 rounded-full text-[11px] font-semibold cursor-pointer ${m3Container}`}
              >
                {showAllApps ? (isJa ? 'ピン留め表示' : 'Pinned') : isJa ? 'すべてのアプリ' : 'All Apps'}
              </button>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    openApp('settings');
                    onClose();
                  }}
                  className={`w-9 h-9 rounded-full flex items-center justify-center cursor-pointer ${m3Container}`}
                  title={isJa ? '設定' : 'Settings'}
                >
                  <Icon name="Settings" size={14} fluent={false} />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    lockSystem();
                  }}
                  className={`w-9 h-9 rounded-full flex items-center justify-center cursor-pointer ${m3Container}`}
                  title={isJa ? 'ロック' : 'Lock'}
                >
                  <Icon name="Lock" size={14} fluent={false} />
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    );
  };

  // =========================================================================
  // 5. CHROMEOS (Search-First Shelf Launcher + Continue Strip + Circular Grid)
  // =========================================================================
  const renderChromeOS = () => {
    const visibleGrid = sortedAllApps;
    return (
      <div className="flex flex-col max-h-[min(580px,calc(100dvh-96px))] p-4 gap-3.5">
        {renderSearchBar({
          gridItems: visibleGrid,
          gridCols: 5,
          roundedCls: 'rounded-full',
          placeholderJa: 'ショートカット・ファイル・アプリ・Web を検索...',
          placeholderEn: 'Search your tabs, files, apps, and more...',
        })}

        <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar space-y-4 max-h-[450px]">
          {trimmedQuery ? (
            <SharedSearchResults
              items={searchActionItems}
              selectedIndex={selectedIndex}
              onHoverIndex={setSelectedIndex}
              onExecute={(item) => executeActionItem(item, false)}
              isLight={isLight}
              isJa={isJa}
              useInlineChat={false}
            />
          ) : (
            <>
              {/* Continue where you left off */}
              <div className="space-y-2">
                <span className={`text-[11px] font-semibold px-1 block ${subMuted}`}>
                  {isJa ? '最近の項目' : 'Continue where you left off'}
                </span>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                  {recentApps.slice(0, 3).map((app) => (
                    <button
                      key={`cos-rec-${app.uid}`}
                      type="button"
                      onClick={() => launchAppEntry(app)}
                      className={`flex items-center gap-2 px-3 py-2 rounded-full text-left transition cursor-pointer ${m3Container}`}
                    >
                      <Icon name={app.icon} size={18} />
                      <span className="text-xs font-medium truncate">{app.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Circular Icon App Grid */}
              <div className={`pt-3 border-t ${subtleDivider}`}>
                <div className="grid grid-cols-4 sm:grid-cols-5 gap-2">
                  {visibleGrid.map((app, idx) => (
                    <button
                      key={`cos-${app.uid}`}
                      type="button"
                      onMouseEnter={() => setSelectedIndex(idx)}
                      onClick={() => launchAppEntry(app)}
                      className={`flex flex-col items-center gap-1.5 py-2 px-1 rounded-2xl transition cursor-pointer ${
                        idx === selectedIndex ? m3SelectedTile : 'hover:bg-white/[0.08]'
                      }`}
                    >
                      <div className={`w-12 h-12 rounded-full flex items-center justify-center ${isLight ? 'bg-white shadow-sm border border-slate-900/10' : 'bg-white/10 border border-white/10'}`}>
                        <Icon name={app.icon} size={24} />
                      </div>
                      <span className="text-[10.5px] font-medium text-center line-clamp-2 leading-tight w-full">
                        {app.label}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    );
  };

  // =========================================================================
  // 6. MAC (Launchpad + Spotlight Fullscreen Overlay)
  // =========================================================================
  const renderMacLaunchpad = () => (
    <motion.div
      key="start-mac-launchpad"
      initial={{ opacity: 0, scale: 1.03 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 1.03 }}
      transition={{ duration: 0.2, ease: 'easeOut' }}
      onClick={onClose}
      style={{
        paddingTop: Math.max(24, insets.top + 16),
        paddingBottom: Math.max(24, insets.bottom + 16),
        paddingLeft: Math.max(16, insets.left + 16),
        paddingRight: Math.max(16, insets.right + 16),
      }}
      className={`fixed inset-0 z-[720] backdrop-blur-3xl flex flex-col items-center select-none ${
        isLight ? 'bg-white/78 text-slate-900' : 'bg-slate-950/76 text-white'
      }`}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-4xl flex flex-col gap-6 flex-1 min-h-0"
      >
        <div className="flex items-center justify-center gap-3">
          <div className="w-full max-w-lg">
            {renderSearchBar({
              gridItems: sortedAllApps,
              gridCols: 6,
              roundedCls: 'rounded-2xl',
              placeholderJa: 'Spotlight / Launchpad を検索...',
              placeholderEn: 'Spotlight Search & Launchpad...',
            })}
          </div>
          <button
            type="button"
            onClick={onClose}
            className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 cursor-pointer ${m3Container}`}
            aria-label={isJa ? '閉じる' : 'Close'}
          >
            <Icon name="X" size={16} fluent={false} />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar px-2">
          {trimmedQuery ? (
            <div className={`max-w-lg mx-auto p-3 rounded-3xl ${m3Surface}`}>
              <SharedSearchResults
                items={searchActionItems}
                selectedIndex={selectedIndex}
                onHoverIndex={setSelectedIndex}
                onExecute={(item) => executeActionItem(item, false)}
                isLight={isLight}
                isJa={isJa}
                useInlineChat={false}
              />
            </div>
          ) : (
            <div className="grid grid-cols-3 sm:grid-cols-5 md:grid-cols-6 gap-5 py-4">
              {sortedAllApps.map((app, idx) => (
                <button
                  key={`mac-${app.uid}`}
                  type="button"
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={() => launchAppEntry(app)}
                  className={`flex flex-col items-center gap-2 p-2.5 rounded-3xl transition cursor-pointer ${
                    idx === selectedIndex
                      ? m3SelectedTile
                      : 'hover:scale-105 hover:bg-white/[0.08]'
                  }`}
                >
                  <div className={`w-16 h-16 rounded-[20px] flex items-center justify-center shadow-lg ${isLight ? 'bg-white/90 border border-slate-900/10' : 'bg-white/12 border border-white/15'}`}>
                    <Icon name={app.icon} size={34} />
                  </div>
                  <span className="text-xs font-medium text-center line-clamp-2 leading-tight w-full">
                    {app.label}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </motion.div>
  );

  // =========================================================================
  // 7. UBUNTU (Activities / GNOME App Grid Overlay)
  // =========================================================================
  const renderUbuntuActivities = () => (
    <motion.div
      key="start-ubuntu-activities"
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 12 }}
      transition={{ duration: 0.2 }}
      onClick={onClose}
      style={{
        paddingTop: Math.max(20, insets.top + 16),
        paddingBottom: Math.max(20, insets.bottom + 16),
        paddingLeft: Math.max(16, insets.left + 16),
        paddingRight: Math.max(16, insets.right + 16),
      }}
      className={`fixed inset-0 z-[720] backdrop-blur-2xl flex flex-col items-center select-none ${
        isLight ? 'bg-[#f6f3f1]/92 text-slate-900' : 'bg-[#18161d]/92 text-white'
      }`}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-4xl flex flex-col gap-5 flex-1 min-h-0"
      >
        {/* GNOME Centered Search Pill with Yaru Orange Focus */}
        <div className="flex items-center justify-center gap-3">
          <div className="w-full max-w-md">
            {renderSearchBar({
              gridItems: sortedAllApps,
              gridCols: 5,
              roundedCls: 'rounded-full focus-within:!border-[#e95420] focus-within:!ring-[#e95420]/25',
              placeholderJa: '入力してアプリケーションを検索...',
              placeholderEn: 'Type to search activities & apps...',
            })}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-10 h-10 rounded-full bg-[#e95420]/20 hover:bg-[#e95420]/35 text-[#e95420] flex items-center justify-center shrink-0 cursor-pointer transition"
            aria-label={isJa ? '閉じる' : 'Close'}
          >
            <Icon name="X" size={16} fluent={false} />
          </button>
        </div>

        {/* Recent / Quick Workspace Row */}
        {!trimmedQuery && (
          <div className="flex items-center justify-center gap-2 flex-wrap">
            {recentApps.slice(0, 5).map((app) => (
              <button
                key={`ubu-rec-${app.uid}`}
                type="button"
                onClick={() => launchAppEntry(app)}
                className={`flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-medium transition cursor-pointer ${m3Container}`}
              >
                <Icon name={app.icon} size={16} />
                <span>{app.label}</span>
              </button>
            ))}
          </div>
        )}

        <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar px-2">
          {trimmedQuery ? (
            <div className={`max-w-lg mx-auto p-3 rounded-3xl ${m3Surface}`}>
              <SharedSearchResults
                items={searchActionItems}
                selectedIndex={selectedIndex}
                onHoverIndex={setSelectedIndex}
                onExecute={(item) => executeActionItem(item, false)}
                isLight={isLight}
                isJa={isJa}
                useInlineChat={false}
              />
            </div>
          ) : (
            <div className="grid grid-cols-3 sm:grid-cols-5 gap-4 py-2">
              {sortedAllApps.map((app, idx) => (
                <button
                  key={`ubu-${app.uid}`}
                  type="button"
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={() => launchAppEntry(app)}
                  className={`flex flex-col items-center gap-2 p-3 rounded-2xl transition cursor-pointer ${
                    idx === selectedIndex
                      ? 'bg-[#e95420]/25 ring-2 ring-[#e95420]'
                      : isLight
                      ? 'hover:bg-slate-900/[0.07]'
                      : 'hover:bg-white/[0.09]'
                  }`}
                >
                  <div className={`w-14 h-14 rounded-2xl flex items-center justify-center ${isLight ? 'bg-white shadow-sm' : 'bg-white/10'}`}>
                    <Icon name={app.icon} size={30} />
                  </div>
                  <span className="text-xs font-medium text-center line-clamp-2 leading-tight w-full">
                    {app.label}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </motion.div>
  );

  // =========================================================================
  // 8. WINDOWS 8 (8.1 Fullscreen Translucent Live Tiles + Charm Search + All Apps)
  // =========================================================================
  const renderWindows8 = () => {
    const visibleGrid = sortedAllApps;
    return (
      <motion.div
        key="start-windows8"
        initial={{ opacity: 0, scale: 0.98 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.98 }}
        transition={{ duration: 0.2 }}
        style={{
          paddingTop: Math.max(20, insets.top + 16),
          paddingBottom: Math.max(20, insets.bottom + 16),
          paddingLeft: Math.max(16, insets.left + 16),
          paddingRight: Math.max(16, insets.right + 16),
        }}
        className={`fixed inset-0 z-[720] backdrop-blur-2xl flex flex-col justify-between select-none ${
          isLight ? 'bg-[#e8f0fa]/92 text-slate-900' : 'bg-[#062447]/90 text-white'
        }`}
      >
        {/* Top Header + Charm Search */}
        <div className="flex flex-wrap items-center justify-between gap-3 max-w-7xl w-full mx-auto">
          <div className="flex items-center gap-3">
            <h2 className="text-2xl sm:text-3xl font-light tracking-wide">
              {showAllApps ? (isJa ? 'アプリ一覧' : 'Apps') : isJa ? 'スタート' : 'Start'}
            </h2>
            <button
              type="button"
              onClick={() => setShowAllApps((v) => !v)}
              className={`px-3 py-1 rounded-sm text-xs font-semibold cursor-pointer transition ${m3Container}`}
            >
              {showAllApps ? (isJa ? '↑ ライブタイル' : '↑ Live Tiles') : isJa ? '↓ すべてのアプリ' : '↓ All Apps'}
            </button>
          </div>
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <div className="flex-1 sm:w-72">
              {renderSearchBar({
                gridItems: visibleGrid,
                gridCols: 4,
                roundedCls: 'rounded-sm',
                placeholderJa: 'チャーム検索（アプリ・ファイル・Web）',
                placeholderEn: 'Charm Search (apps, files, web)',
              })}
            </div>
            <button
              type="button"
              onClick={onClose}
              className={`h-11 px-3 rounded-sm text-xs font-semibold cursor-pointer ${m3Container}`}
            >
              {isJa ? 'デスクトップ' : 'Desktop'}
            </button>
          </div>
        </div>

        {/* Main Tile Panorama / Search Results / All Apps */}
        <div className="flex-1 min-h-0 max-w-7xl w-full mx-auto py-4 overflow-y-auto custom-scrollbar">
          {trimmedQuery ? (
            <div className={`max-w-xl mx-auto p-3 rounded-sm ${m3Surface}`}>
              <SharedSearchResults
                items={searchActionItems}
                selectedIndex={selectedIndex}
                onHoverIndex={setSelectedIndex}
                onExecute={(item) => executeActionItem(item, false)}
                isLight={isLight}
                isJa={isJa}
                useInlineChat={false}
                square={true}
              />
            </div>
          ) : showAllApps ? (
            <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-2">
              {sortedAllApps.map((app, idx) => (
                <button
                  key={`w8-all-${app.uid}`}
                  type="button"
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={() => launchAppEntry(app)}
                  className={`flex items-center gap-2.5 p-2.5 rounded-sm text-left transition cursor-pointer ${
                    idx === selectedIndex ? 'bg-[#0078d7] text-white' : m3Container
                  }`}
                >
                  <Icon name={app.icon} size={22} />
                  <span className="text-xs font-medium truncate">{app.label}</span>
                </button>
              ))}
            </div>
          ) : (
            <div
              className="flex gap-6 overflow-x-auto pb-4 touch-pan-x"
              onWheel={(e) => {
                if (e.deltaY) e.currentTarget.scrollLeft += e.deltaY;
              }}
            >
              {/* Group 1: Core Live Widgets */}
              <div className="shrink-0 w-72 sm:w-80 space-y-2">
                <div className={`text-xs font-bold uppercase tracking-wider ${subMuted}`}>
                  {isJa ? 'ライブ＆生産性' : 'Live & Productivity'}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      openApp('weather');
                      onClose();
                    }}
                    className="col-span-2 h-28 bg-[#1ba1e2] hover:brightness-110 p-3 flex flex-col justify-between text-white text-left cursor-pointer transition"
                  >
                    <div className="flex justify-between items-start w-full">
                      <Icon name="CloudSun" size={26} />
                      <span className="text-xl font-light font-mono">21°C</span>
                    </div>
                    <div className="text-xs font-bold">{isJa ? '天気 · ライブ更新' : 'Weather · Live'}</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      openApp('calendar');
                      onClose();
                    }}
                    className="h-28 bg-[#00a300] hover:brightness-110 p-3 flex flex-col justify-between text-white text-left cursor-pointer transition"
                  >
                    <Icon name="Calendar" size={24} />
                    <div>
                      <div className="text-xs font-bold">{isJa ? 'カレンダー' : 'Calendar'}</div>
                      <div className="text-[10px] opacity-85">
                        {isJa ? `${calendarTasks.length} 件の予定` : `${calendarTasks.length} tasks`}
                      </div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      openApp('browser');
                      onClose();
                    }}
                    className="h-28 bg-[#00aba9] hover:brightness-110 p-3 flex flex-col justify-between text-white text-left cursor-pointer transition"
                  >
                    <Icon name="Globe" size={24} />
                    <span className="text-xs font-bold">{isJa ? 'ブラウザ' : 'Browser'}</span>
                  </button>
                </div>
              </div>

              {/* Group 2: Pinned Apps */}
              <div className="shrink-0 w-72 sm:w-80 space-y-2">
                <div className={`text-xs font-bold uppercase tracking-wider ${subMuted}`}>
                  {isJa ? 'よく使うアプリ' : 'Pinned Apps'}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {pinnedApps.slice(0, 4).map((app, i) => {
                    const bg = ['#0050ef', '#d80073', '#f0a30a', '#7158e2'][i % 4];
                    return (
                      <button
                        key={`w8-pin-${app.uid}`}
                        type="button"
                        onClick={() => launchAppEntry(app)}
                        style={{ backgroundColor: bg }}
                        className="h-28 hover:brightness-110 p-3 flex flex-col justify-between text-white text-left cursor-pointer transition"
                      >
                        <Icon name={app.icon} size={24} />
                        <span className="text-xs font-bold truncate w-full">{app.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Group 3: Media & Tools */}
              <div className="shrink-0 w-72 sm:w-80 space-y-2">
                <div className={`text-xs font-bold uppercase tracking-wider ${subMuted}`}>
                  {isJa ? 'メディア ＆ ツール' : 'Media & Tools'}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {pinnedApps.slice(4, 8).map((app, i) => {
                    const bg = ['#e67e22', '#008272', '#5c2d91', '#b4009e'][i % 4];
                    return (
                      <button
                        key={`w8-med-${app.uid}`}
                        type="button"
                        onClick={() => launchAppEntry(app)}
                        style={{ backgroundColor: bg }}
                        className="h-28 hover:brightness-110 p-3 flex flex-col justify-between text-white text-left cursor-pointer transition"
                      >
                        <Icon name={app.icon} size={24} />
                        <span className="text-xs font-bold truncate w-full">{app.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className={`flex items-center justify-between max-w-7xl w-full mx-auto pt-2 border-t ${subtleDivider}`}>
          <span className={`text-xs ${subMuted}`}>{user?.name || 'Glassium User'}</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setShellMode('windows');
                onClose();
              }}
              className={`px-3 py-1.5 rounded-sm text-xs font-medium cursor-pointer ${m3Container}`}
            >
              {isJa ? '標準モードへ' : 'Standard Shell'}
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                lockSystem();
              }}
              className={`px-3 py-1.5 rounded-sm text-xs font-medium cursor-pointer ${m3Container}`}
            >
              {isJa ? 'ロック' : 'Lock'}
            </button>
          </div>
        </div>
      </motion.div>
    );
  };

  // =========================================================================
  // 9. METRO (Pure Flat Geometric Category Panorama — Zero-Radius Editorial)
  // =========================================================================
  const renderMetroPanorama = () => (
    <motion.div
      key="start-metro-panorama"
      initial={{ opacity: 0, x: -24 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -24 }}
      transition={{ duration: 0.18 }}
      style={{
        paddingTop: Math.max(20, insets.top + 16),
        paddingBottom: Math.max(20, insets.bottom + 16),
        paddingLeft: Math.max(16, insets.left + 16),
        paddingRight: Math.max(16, insets.right + 16),
      }}
      className={`fixed inset-0 z-[720] flex flex-col justify-between select-none ${
        isLight ? 'bg-[#f3f3f3] text-slate-950' : 'bg-[#0b0d12] text-white'
      }`}
    >
      <div className="flex flex-wrap items-end justify-between gap-4 max-w-7xl w-full mx-auto pb-4 border-b border-current/15">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#00aba9]">
            METRO PANORAMA
          </div>
          <h2 className="text-3xl sm:text-5xl font-extralight tracking-tight leading-none mt-1">
            {isJa ? 'すべてのタイル' : 'start'}
          </h2>
        </div>
        <div className="flex items-center gap-2 w-full sm:w-auto">
          <div className="flex-1 sm:w-72">
            {renderSearchBar({
              gridItems: sortedAllApps,
              gridCols: 4,
              roundedCls: 'rounded-none',
              placeholderJa: 'タイルを絞り込み...',
              placeholderEn: 'Filter panorama...',
            })}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="h-11 px-4 bg-[#00aba9] hover:brightness-110 text-white text-xs font-bold uppercase tracking-wider cursor-pointer"
          >
            {isJa ? '閉じる' : 'Close'}
          </button>
        </div>
      </div>

      <div className="flex-1 min-h-0 max-w-7xl w-full mx-auto py-5 overflow-y-auto custom-scrollbar">
        {trimmedQuery ? (
          <div className="max-w-xl mx-auto">
            <SharedSearchResults
              items={searchActionItems}
              selectedIndex={selectedIndex}
              onHoverIndex={setSelectedIndex}
              onExecute={(item) => executeActionItem(item, false)}
              isLight={isLight}
              isJa={isJa}
              useInlineChat={false}
              square={true}
            />
          </div>
        ) : (
          <div
            className="flex gap-8 overflow-x-auto pb-4 touch-pan-x"
            onWheel={(e) => {
              if (e.deltaY) e.currentTarget.scrollLeft += e.deltaY;
            }}
          >
            {categorizedFolders.map((cat) => (
              <div key={`metro-${cat.id}`} className="shrink-0 w-72 space-y-3">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5" style={{ backgroundColor: cat.accent }} />
                  <h3 className="text-sm font-light uppercase tracking-widest opacity-80">
                    {cat.title}
                  </h3>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {cat.apps.map((app) => (
                    <button
                      key={`mt-${app.uid}`}
                      type="button"
                      onClick={() => launchAppEntry(app)}
                      style={{ backgroundColor: cat.accent }}
                      className="h-24 p-3 flex flex-col justify-between text-white text-left hover:brightness-115 active:scale-[0.98] transition cursor-pointer"
                    >
                      <Icon name={app.icon} size={22} />
                      <span className="text-xs font-semibold truncate w-full">{app.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </motion.div>
  );

  // =========================================================================
  // 10. ANDROID (Material Design 3 Bottom App Drawer Sheet + Swipe-Down)
  // =========================================================================
  const renderAndroidDrawer = () => (
    <motion.div
      key="start-android-drawer"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onClose}
      className="fixed inset-0 z-[720] bg-black/45 backdrop-blur-sm flex items-end justify-center select-none"
    >
      <motion.div
        initial={{ y: '100%' }}
        animate={{ y: 0 }}
        exit={{ y: '100%' }}
        transition={{ type: 'spring', stiffness: 500, damping: 36, mass: 0.72 }}
        onClick={(e) => e.stopPropagation()}
        onTouchStart={(e) => {
          androidTouchStartYRef.current = e.touches[0]?.clientY ?? null;
        }}
        onTouchEnd={(e) => {
          const startY = androidTouchStartYRef.current;
          const endY = e.changedTouches[0]?.clientY ?? null;
          androidTouchStartYRef.current = null;
          if (startY !== null && endY !== null && endY - startY > 70) {
            onClose();
          }
        }}
        className={`w-full max-w-2xl h-[86dvh] rounded-t-[28px] border-t flex flex-col overflow-hidden ${m3Surface}`}
      >
        {/* M3 Bottom Sheet Drag Handle */}
        <div className="pt-3 pb-2 flex justify-center cursor-pointer" onClick={onClose}>
          <div className={`w-10 h-1 rounded-full ${isLight ? 'bg-slate-900/25' : 'bg-white/30'}`} />
        </div>

        <div className="px-4 pb-3 space-y-3">
          {renderSearchBar({
            gridItems: sortedAllApps,
            gridCols: 4,
            roundedCls: 'rounded-full',
            placeholderJa: 'アプリ・ファイル・Web を検索',
            placeholderEn: 'Search apps, files & web',
          })}
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar px-4 pb-6 space-y-4">
          {trimmedQuery ? (
            <SharedSearchResults
              items={searchActionItems}
              selectedIndex={selectedIndex}
              onHoverIndex={setSelectedIndex}
              onExecute={(item) => executeActionItem(item, false)}
              isLight={isLight}
              isJa={isJa}
              useInlineChat={false}
            />
          ) : (
            <>
              <div className="space-y-2">
                <div className={`text-[11px] font-semibold px-1 ${subMuted}`}>
                  {isJa ? 'おすすめのアプリ' : 'Suggested'}
                </div>
                <div className="grid grid-cols-4 sm:grid-cols-5 gap-2">
                  {recentApps.slice(0, 4).map((app) => (
                    <button
                      key={`and-sug-${app.uid}`}
                      type="button"
                      onClick={() => launchAppEntry(app)}
                      className="flex flex-col items-center gap-1.5 p-2 rounded-2xl hover:bg-white/[0.08] active:scale-95 transition cursor-pointer"
                    >
                      <div className={`w-13 h-13 rounded-full flex items-center justify-center ${isLight ? 'bg-sky-500/15' : 'bg-sky-400/20'}`}>
                        <Icon name={app.icon} size={26} />
                      </div>
                      <span className="text-[11px] font-medium text-center line-clamp-1 w-full">
                        {app.label}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              <div className={`pt-3 border-t space-y-2 ${subtleDivider}`}>
                <div className={`text-[11px] font-semibold px-1 ${subMuted}`}>
                  {isJa ? 'すべてのアプリ' : 'All Apps'}
                </div>
                <div className="grid grid-cols-4 sm:grid-cols-5 gap-2.5">
                  {sortedAllApps.map((app, idx) => (
                    <button
                      key={`and-${app.uid}`}
                      type="button"
                      onMouseEnter={() => setSelectedIndex(idx)}
                      onClick={() => launchAppEntry(app)}
                      className={`flex flex-col items-center gap-1.5 p-2 rounded-2xl transition active:scale-95 cursor-pointer ${
                        idx === selectedIndex ? m3SelectedTile : 'hover:bg-white/[0.08]'
                      }`}
                    >
                      <div className={`w-12 h-12 rounded-2xl flex items-center justify-center ${isLight ? 'bg-slate-900/[0.06]' : 'bg-white/10'}`}>
                        <Icon name={app.icon} size={25} />
                      </div>
                      <span className="text-[11px] font-medium text-center line-clamp-2 leading-tight w-full">
                        {app.label}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      </motion.div>
    </motion.div>
  );

  // =========================================================================
  // 11. iOS (Integrated App Library Categorized Folders + Spotlight Search)
  // =========================================================================
  const renderIOSAppLibrary = () => {
    const activeFolder = iosOpenFolder
      ? categorizedFolders.find((f) => f.id === iosOpenFolder) ?? null
      : null;

    return (
      <motion.div
        key="start-ios-library"
        initial={{ opacity: 0, scale: 0.97 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.97 }}
        transition={{ duration: 0.2 }}
        onClick={onClose}
        className={`fixed inset-0 z-[720] backdrop-blur-3xl flex flex-col items-center p-4 sm:p-6 select-none ${
          isLight ? 'bg-white/82 text-slate-900' : 'bg-slate-950/82 text-white'
        }`}
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-md flex flex-col gap-4 flex-1 min-h-0"
        >
          <div className="flex items-center gap-2">
            <div className="flex-1">
              {renderSearchBar({
                gridItems: sortedAllApps,
                gridCols: 4,
                roundedCls: 'rounded-2xl',
                placeholderJa: 'App ライブラリ・Spotlight 検索',
                placeholderEn: 'App Library & Spotlight',
              })}
            </div>
            <button
              type="button"
              onClick={() => {
                setIosOpenFolder(null);
                onClose();
              }}
              className="text-xs font-semibold text-sky-400 px-2 py-2 cursor-pointer shrink-0"
            >
              {isJa ? '完了' : 'Done'}
            </button>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar pb-4">
            {trimmedQuery ? (
              <SharedSearchResults
                items={searchActionItems}
                selectedIndex={selectedIndex}
                onHoverIndex={setSelectedIndex}
                onExecute={(item) => executeActionItem(item, false)}
                isLight={isLight}
                isJa={isJa}
                useInlineChat={false}
              />
            ) : activeFolder ? (
              <div className="space-y-4">
                <div className="flex items-center justify-between px-1">
                  <h3 className="text-lg font-bold tracking-tight">{activeFolder.title}</h3>
                  <button
                    type="button"
                    onClick={() => setIosOpenFolder(null)}
                    className={`px-3 py-1 rounded-full text-xs font-semibold cursor-pointer ${m3Container}`}
                  >
                    {isJa ? '‹ 戻る' : '‹ Back'}
                  </button>
                </div>
                <div className="grid grid-cols-4 gap-3.5">
                  {activeFolder.apps.map((app) => (
                    <button
                      key={`ios-f-${app.uid}`}
                      type="button"
                      onClick={() => launchAppEntry(app)}
                      className="flex flex-col items-center gap-1.5 cursor-pointer active:scale-90 transition"
                    >
                      <div className={`w-14 h-14 rounded-[16px] flex items-center justify-center shadow ${isLight ? 'bg-white border border-slate-900/10' : 'bg-white/15 border border-white/15'}`}>
                        <Icon name={app.icon} size={28} />
                      </div>
                      <span className="text-[10.5px] font-medium text-center line-clamp-2 leading-tight w-full">
                        {app.label}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-4">
                {categorizedFolders.map((folder) => {
                  const topThree = folder.apps.slice(0, 3);
                  const rest = folder.apps.slice(3, 7);
                  return (
                    <div key={`ios-lib-${folder.id}`} className="flex flex-col items-center gap-1.5">
                      <div
                        className={`w-full aspect-square rounded-[26px] p-3 grid grid-cols-2 grid-rows-2 gap-2.5 border ${
                          isLight
                            ? 'bg-slate-900/[0.06] border-slate-900/10'
                            : 'bg-white/[0.10] border-white/12'
                        }`}
                      >
                        {topThree.map((app) => (
                          <button
                            key={`ios-card-${app.uid}`}
                            type="button"
                            onClick={() => launchAppEntry(app)}
                            title={app.label}
                            className={`rounded-[14px] flex items-center justify-center transition active:scale-90 cursor-pointer ${
                              isLight ? 'bg-white shadow-sm' : 'bg-white/15 hover:bg-white/22'
                            }`}
                          >
                            <Icon name={app.icon} size={26} />
                          </button>
                        ))}
                        {rest.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setIosOpenFolder(folder.id)}
                            title={isJa ? `${folder.title} を開く` : `Open ${folder.title}`}
                            className={`rounded-[14px] p-1.5 grid grid-cols-2 grid-rows-2 gap-1 transition active:scale-90 cursor-pointer ${
                              isLight ? 'bg-white/70' : 'bg-white/10 hover:bg-white/18'
                            }`}
                          >
                            {rest.map((sub) => (
                              <div key={`ios-mini-${sub.uid}`} className="flex items-center justify-center">
                                <Icon name={sub.icon} size={14} />
                              </div>
                            ))}
                          </button>
                        )}
                      </div>
                      <span className="text-[11px] font-semibold opacity-90">{folder.title}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </motion.div>
    );
  };

  return (
    <AnimatePresence mode="wait">
      {open && isFullScreenMode && (
        <React.Fragment key={`fs-${shellMode}`}>
          {shellMode === 'mac' && renderMacLaunchpad()}
          {shellMode === 'ubuntu' && renderUbuntuActivities()}
          {shellMode === 'windows8' && renderWindows8()}
          {shellMode === 'metro' && renderMetroPanorama()}
          {shellMode === 'android' && renderAndroidDrawer()}
          {shellMode === 'ios' && renderIOSAppLibrary()}
        </React.Fragment>
      )}

      {open && !isFullScreenMode && (
        <React.Fragment key={`docked-${shellMode}`}>
          {/* Click-outside dismiss backdrop */}
          <div className="fixed inset-0 z-[690]" onClick={onClose} />

          <motion.div
            key={`glassium-start-${shellMode}`}
            initial={{ opacity: 0, scale: 0.95, x: placement.enterOffset.x, y: placement.enterOffset.y }}
            animate={{ opacity: 1, scale: 1, x: 0, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, x: placement.enterOffset.x, y: placement.enterOffset.y }}
            transition={{ type: 'spring', stiffness: 500, damping: 36, mass: 0.72 }}
            style={{
              ...placement.style,
              transformOrigin: placement.transformOrigin,
            }}
            className={`z-[720] select-none overflow-hidden backdrop-blur-2xl transition-[left,right,top,bottom] duration-200 ${m3Surface} ${
              shellMode === 'windows10'
                ? 'rounded-sm border-sky-400/35'
                : shellMode === 'windows11'
                ? 'rounded-[24px]'
                : shellMode === 'dex' || shellMode === 'chromeos'
                ? 'rounded-[28px]'
                : isGen1
                ? 'rounded-[22px] border-cyan-300/35 shadow-[0_24px_64px_rgba(6,182,212,0.22)]'
                : 'rounded-[26px]'
            }`}
          >
            {shellMode === 'windows11'
              ? renderWindows11()
              : shellMode === 'windows10'
              ? renderWindows10()
              : shellMode === 'dex'
              ? renderDeX()
              : shellMode === 'chromeos'
              ? renderChromeOS()
              : renderWindowsDefault()}
          </motion.div>
        </React.Fragment>
      )}
    </AnimatePresence>
  );
}
