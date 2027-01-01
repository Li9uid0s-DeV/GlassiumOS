import React, { useEffect, useId, useState } from 'react';
import {
  ArrowLeftRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Flame,
  Heart,
  History,
  Home,
  Info,
  Library,
  ListMusic,
  Plus,
  Settings,
  X,
} from 'lucide-react';

import { DEFAULT_SIDEBAR_ORDER, SidebarNavItemId } from '../musicPreferencesStore';

export const MUSIC_APP_VERSION = '6.0.0';

export type MusicSidebarPage =
  | 'browse'
  | 'search'
  | 'library'
  | 'recent'
  | 'monthly-top'
  | 'import-export'
  | 'settings';

export interface SidebarPlaylistSummary {
  id: string;
  name: string;
  trackCount: number;
  coverUrl?: string;
}

export interface MusicSidebarProps {
  isDark: boolean;
  isJa: boolean;
  compact: boolean;
  onToggleCompact: () => void;
  libraryExpanded: boolean;
  onToggleLibraryExpanded: () => void;
  activePage: MusicSidebarPage;
  activeLibraryTab: 'songs' | 'albums' | 'artists' | 'playlists' | 'local' | 'downloaded';
  activePlaylistId: string | null;
  settingsOpen: boolean;
  favoriteCount: number;
  favoriteCoverUrl?: string;
  monthlyTopCount: number;
  monthlyTopCoverUrl?: string;
  playlists: SidebarPlaylistSummary[];
  onSelectHome: () => void;
  onSelectLibrary: () => void;
  onSelectFavorites: () => void;
  onSelectMonthlyTop: () => void;
  onSelectPlaylist: (playlistId: string) => void;
  onCreatePlaylist: () => void;
  onSelectRecent: () => void;
  onSelectImportExport: () => void;
  onToggleSettings: () => void;
  onOpenAbout: () => void;
  itemOrder?: SidebarNavItemId[];
  itemVisibility?: Partial<Record<SidebarNavItemId, boolean>>;
}

/**
 * Flat monochrome vector mark faithful to Glassium Music's app icon
 * (rounded album sleeve with punched-out beamed eighth note + peeking vinyl record).
 * Uses `currentColor` so it renders solid pure white in dark mode and dark ink in light mode.
 */
export const FlatMusicAppMark: React.FC<{
  size?: number;
  className?: string;
}> = ({ size = 24, className = '' }) => {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const maskId = `flat-music-mark-${uid}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <defs>
        <mask id={maskId}>
          <rect width="48" height="48" fill="black" />
          {/* Vinyl record peeking out on the right */}
          <circle cx="32.2" cy="24.5" r="12.2" fill="white" />
          {/* Center spindle hole */}
          <circle cx="32.2" cy="24.5" r="4.1" fill="black" />
          {/* Crisp separation slit between vinyl disc and album sleeve */}
          <rect x="3.5" y="8.2" width="30.6" height="33.2" rx="9" fill="black" />
          {/* Front rounded album sleeve */}
          <rect x="5.2" y="10" width="26.8" height="29.6" rx="7.2" fill="white" />
          {/* Punched-out beamed eighth note */}
          <path
            d="M16.5 29.2 V19.6 L25.5 17.2 V26.8"
            stroke="black"
            strokeWidth="2.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />
          <circle cx="14.4" cy="29.6" r="2.9" fill="black" />
          <circle cx="23.4" cy="27.2" r="2.9" fill="black" />
        </mask>
      </defs>
      <rect width="48" height="48" fill="currentColor" mask={`url(#${maskId})`} />
    </svg>
  );
};

const SidebarArtworkTile: React.FC<{
  src?: string;
  alt: string;
  fallbackKind: 'favorites' | 'monthly-top' | 'playlist';
  sizeClass: string;
  iconSize: number;
  isDark: boolean;
}> = ({ src, alt, fallbackKind, sizeClass, iconSize, isDark }) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (src && !failed) {
    return (
      <img
        src={src}
        alt={alt}
        referrerPolicy="no-referrer"
        loading="lazy"
        onError={() => setFailed(true)}
        className={`${sizeClass} rounded-lg object-cover shrink-0 ring-1 ${
          isDark ? 'ring-white/15 bg-white/[0.06]' : 'ring-slate-900/12 bg-slate-900/[0.06]'
        }`}
      />
    );
  }

  if (fallbackKind === 'favorites') {
    return (
      <span
        className={`${sizeClass} rounded-lg shrink-0 flex items-center justify-center bg-gradient-to-br from-rose-500 to-pink-600 text-white shadow-xs`}
        aria-hidden="true"
      >
        <Heart size={iconSize} fill="currentColor" strokeWidth={2} />
      </span>
    );
  }

  if (fallbackKind === 'monthly-top') {
    return (
      <span
        className={`${sizeClass} rounded-lg shrink-0 flex items-center justify-center bg-gradient-to-br from-amber-500 to-orange-600 text-white shadow-xs`}
        aria-hidden="true"
      >
        <Flame size={iconSize} fill="currentColor" strokeWidth={1.8} />
      </span>
    );
  }

  return (
    <span
      className={`${sizeClass} rounded-lg shrink-0 flex items-center justify-center ${
        isDark
          ? 'bg-white/[0.10] text-white/80 ring-1 ring-white/12'
          : 'bg-slate-900/[0.08] text-slate-700 ring-1 ring-slate-900/10'
      }`}
      aria-hidden="true"
    >
      <ListMusic size={iconSize} strokeWidth={2} />
    </span>
  );
};

interface CompactArtworkItem {
  key: string;
  label: string;
  coverUrl?: string;
  fallbackKind: 'favorites' | 'monthly-top' | 'playlist';
  active: boolean;
  onClick: () => void;
}

export const MusicSidebar: React.FC<MusicSidebarProps> = ({
  isDark,
  isJa,
  compact,
  onToggleCompact,
  libraryExpanded,
  onToggleLibraryExpanded,
  activePage,
  activeLibraryTab,
  activePlaylistId,
  settingsOpen,
  favoriteCount,
  favoriteCoverUrl,
  monthlyTopCount,
  monthlyTopCoverUrl,
  playlists,
  onSelectHome,
  onSelectLibrary,
  onSelectFavorites,
  onSelectMonthlyTop,
  onSelectPlaylist,
  onCreatePlaylist,
  onSelectRecent,
  onSelectImportExport,
  onToggleSettings,
  onOpenAbout,
  itemOrder,
  itemVisibility,
}) => {
  const orderedNavItems: SidebarNavItemId[] = (itemOrder && itemOrder.length > 0 ? itemOrder : DEFAULT_SIDEBAR_ORDER).filter(
    (id) => id === 'settings' || itemVisibility?.[id] !== false
  );
  const isHomeActive = (activePage === 'browse' || activePage === 'search') && !activePlaylistId && !settingsOpen;
  const isFavoritesActive =
    activePage === 'library' && activeLibraryTab === 'songs' && !activePlaylistId && !settingsOpen;
  const isMonthlyTopActive = activePage === 'monthly-top' && !activePlaylistId && !settingsOpen;
  const isLibraryMainActive =
    activePage === 'library' &&
    activeLibraryTab !== 'songs' &&
    !activePlaylistId &&
    !settingsOpen;
  const isRecentActive = activePage === 'recent' && !activePlaylistId && !settingsOpen;
  const isImportExportActive =
    activePage === 'import-export' && !activePlaylistId && !settingsOpen;

  // Liquid Glass surface tokens tailored for Dark & Light modes
  const sidebarSurface = isDark
    ? 'bg-gradient-to-b from-white/[0.09] via-[#12141c]/78 to-[#0a0c12]/88 border-white/[0.12] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.16),12px_0_36px_rgba(0,0,0,0.34)]'
    : 'bg-gradient-to-b from-white/82 via-slate-50/76 to-slate-100/72 border-slate-900/[0.10] text-slate-900 shadow-[inset_0_1px_0_rgba(255,255,255,0.92),8px_0_28px_rgba(15,23,42,0.06)]';

  const activeNavClass =
    'music-accent-surface music-alive-btn font-semibold shadow-[0_6px_18px_rgba(0,0,0,0.22)]';

  const inactiveNavClass = isDark
    ? 'music-alive-btn text-white/72 hover:text-white hover:bg-white/[0.08]'
    : 'music-alive-btn text-slate-600 hover:text-slate-950 hover:bg-slate-900/[0.06]';

  const subItemActiveClass = isDark
    ? 'music-alive-btn bg-white/[0.14] text-white font-semibold ring-1 ring-white/15'
    : 'music-alive-btn bg-slate-900/[0.10] text-slate-950 font-semibold ring-1 ring-slate-900/12';

  const subItemInactiveClass = isDark
    ? 'text-white/70 hover:text-white hover:bg-white/[0.07]'
    : 'text-slate-600 hover:text-slate-950 hover:bg-slate-900/[0.05]';

  const dividerClass = isDark ? 'border-white/[0.10]' : 'border-slate-900/[0.09]';
  const mutedTextClass = isDark ? 'text-white/48' : 'text-slate-500';
  const collapseBtnClass = isDark
    ? 'bg-white/[0.08] hover:bg-white/[0.16] text-white/80 hover:text-white border border-white/[0.10]'
    : 'bg-slate-900/[0.06] hover:bg-slate-900/[0.12] text-slate-700 hover:text-slate-950 border border-slate-900/[0.08]';

  // Top 5 artwork-only items shown when sidebar is compact & library sub-items are visible
  const compactArtworkItems: CompactArtworkItem[] = [
    {
      key: 'favorites',
      label: isJa
        ? `お気に入りした曲 (${favoriteCount})`
        : `Favorite Songs (${favoriteCount})`,
      coverUrl: favoriteCoverUrl,
      fallbackKind: 'favorites' as const,
      active: isFavoritesActive,
      onClick: onSelectFavorites,
    },
    {
      key: 'monthly-top',
      label: isJa
        ? `月間TOP (${monthlyTopCount})`
        : `Monthly Top (${monthlyTopCount})`,
      coverUrl: monthlyTopCoverUrl,
      fallbackKind: 'monthly-top' as const,
      active: isMonthlyTopActive,
      onClick: onSelectMonthlyTop,
    },
    ...playlists.map((pl) => ({
      key: `pl-${pl.id}`,
      label: `${pl.name} (${pl.trackCount})`,
      coverUrl: pl.coverUrl,
      fallbackKind: 'playlist' as const,
      active: activePlaylistId === pl.id && !settingsOpen,
      onClick: () => onSelectPlaylist(pl.id),
    })),
  ].slice(0, 5);

  return (
    <aside
      aria-label={isJa ? 'Music ナビゲーション' : 'Music navigation'}
      className={`relative shrink-0 border-r flex flex-col backdrop-blur-2xl backdrop-saturate-180 os-hyper-sidebar-panel overflow-hidden select-none z-20 ${sidebarSurface} ${
        compact ? 'w-[68px]' : 'w-[240px]'
      }`}
    >
      {/* Subtle vertical Liquid Glass rim shimmer */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-x-0 top-0 h-28 ${
          isDark
            ? 'bg-gradient-to-b from-white/[0.06] to-transparent'
            : 'bg-gradient-to-b from-white/55 to-transparent'
        }`}
      />

      {/* ====================================================================
          HEADER: Flat Monochrome Music App Mark + Title + Collapse Toggle
         ==================================================================== */}
      {compact ? (
        <div className="relative z-10 pt-3.5 pb-2.5 px-2 flex flex-col items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onSelectHome}
            title="Music"
            aria-label="Music"
            className="w-10 h-10 rounded-xl flex items-center justify-center transition-transform duration-150 hover:scale-105 cursor-pointer"
          >
            <FlatMusicAppMark size={26} className={isDark ? 'text-white' : 'text-slate-900'} />
          </button>
          <button
            type="button"
            onClick={onToggleCompact}
            title={isJa ? 'サイドバーを展開' : 'Expand sidebar'}
            aria-label={isJa ? 'サイドバーを展開' : 'Expand sidebar'}
            aria-expanded={false}
            className={`os-hyper-dock-btn w-8 h-8 rounded-xl flex items-center justify-center cursor-pointer ${collapseBtnClass}`}
          >
            <ChevronRight size={16} strokeWidth={2.2} />
          </button>
        </div>
      ) : (
        <div className="relative z-10 px-4 pt-4 pb-3 flex items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={onSelectHome}
            className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer group"
          >
            <FlatMusicAppMark
              size={25}
              className={`transition-transform duration-150 group-hover:scale-105 ${
                isDark ? 'text-white' : 'text-slate-900'
              }`}
            />
            <span className="text-[18px] font-bold tracking-tight leading-none whitespace-nowrap truncate">
              Music
            </span>
          </button>
          <button
            type="button"
            onClick={onToggleCompact}
            title={isJa ? 'サイドバーをコンパクトにする' : 'Collapse sidebar'}
            aria-label={isJa ? 'サイドバーをコンパクトにする' : 'Collapse sidebar'}
            aria-expanded={true}
            className={`os-hyper-dock-btn w-8 h-8 rounded-lg flex items-center justify-center cursor-pointer shrink-0 ${
              isDark
                ? 'text-white/55 hover:text-white hover:bg-white/[0.10]'
                : 'text-slate-500 hover:text-slate-900 hover:bg-slate-900/[0.08]'
            }`}
          >
            <ChevronLeft size={16} strokeWidth={2.2} />
          </button>
        </div>
      )}

      {/* ====================================================================
          PRIMARY NAVIGATION + EXPANDABLE LIBRARY SUB-ITEMS
         ==================================================================== */}
      <nav
        className={`relative z-10 flex-1 min-h-0 overflow-y-auto overflow-x-hidden ${
          compact ? 'px-2 py-1 space-y-1.5' : 'px-3 py-1 space-y-1'
        }`}
      >
        {orderedNavItems.map((navId) => {
          if (navId === 'home') {
            return (
              <button
                key="home"
                type="button"
                onClick={onSelectHome}
                title={isJa ? 'ホーム' : 'Home'}
                aria-label={isJa ? 'ホーム' : 'Home'}
                aria-current={isHomeActive ? 'page' : undefined}
                className={`w-full rounded-xl transition-colors duration-150 cursor-pointer flex items-center ${
                  compact
                    ? 'h-11 justify-center px-0'
                    : 'h-11 px-3.5 gap-3.5 text-[14px]'
                } ${isHomeActive ? activeNavClass : inactiveNavClass}`}
              >
                <Home size={19} strokeWidth={isHomeActive ? 2.2 : 1.85} className="shrink-0" />
                {!compact && <span className="whitespace-nowrap truncate">{isJa ? 'ホーム' : 'Home'}</span>}
              </button>
            );
          }

          if (navId === 'library') {
            return compact ? (
              <div key="library" className="flex flex-col items-center gap-1">
                <button
                  type="button"
                  onClick={onSelectLibrary}
                  title={isJa ? 'ライブラリ' : 'Library'}
                  aria-label={isJa ? 'ライブラリ' : 'Library'}
                  aria-current={isLibraryMainActive ? 'page' : undefined}
                  className={`w-full h-11 rounded-xl transition-colors duration-150 cursor-pointer flex items-center justify-center ${
                    isLibraryMainActive ? activeNavClass : inactiveNavClass
                  }`}
                >
                  <Library size={19} strokeWidth={isLibraryMainActive ? 2.2 : 1.85} />
                </button>
                <button
                  type="button"
                  onClick={onToggleLibraryExpanded}
                  title={
                    libraryExpanded
                      ? isJa
                        ? 'ライブラリ項目を隠す'
                        : 'Hide library shortcuts'
                      : isJa
                      ? 'ライブラリ項目を表示'
                      : 'Show library shortcuts'
                  }
                  aria-label={
                    libraryExpanded
                      ? isJa
                        ? 'ライブラリ項目を隠す'
                        : 'Hide library shortcuts'
                      : isJa
                      ? 'ライブラリ項目を表示'
                      : 'Show library shortcuts'
                  }
                  aria-expanded={libraryExpanded}
                  className={`w-8 h-5 rounded-md flex items-center justify-center transition-colors duration-150 cursor-pointer ${
                    isDark
                      ? 'text-white/45 hover:text-white hover:bg-white/[0.08]'
                      : 'text-slate-400 hover:text-slate-800 hover:bg-slate-900/[0.06]'
                  }`}
                >
                  <ChevronDown
                    size={13}
                    strokeWidth={2.2}
                    className={`transition-transform duration-150 ${libraryExpanded ? 'rotate-0' : '-rotate-90'}`}
                  />
                </button>
                {libraryExpanded && compactArtworkItems.length > 0 && (
                  <div
                    className="w-full flex flex-col items-center gap-1.5 py-1"
                    aria-label={isJa ? 'ライブラリ クイックアクセス' : 'Library shortcuts'}
                  >
                    {compactArtworkItems.map((item) => (
                      <button
                        key={item.key}
                        type="button"
                        onClick={item.onClick}
                        title={item.label}
                        aria-label={item.label}
                        className={`w-10 h-10 rounded-xl flex items-center justify-center transition-transform duration-150 hover:scale-105 cursor-pointer ${
                          item.active
                            ? isDark
                              ? 'ring-2 ring-white bg-white/12'
                              : 'ring-2 ring-slate-900 bg-slate-900/10'
                            : ''
                        }`}
                      >
                        <SidebarArtworkTile
                          src={item.coverUrl}
                          alt={item.label}
                          fallbackKind={item.fallbackKind}
                          sizeClass="w-8 h-8"
                          iconSize={15}
                          isDark={isDark}
                        />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div key="library">
                <div
                  className={`w-full h-11 rounded-xl transition-colors duration-150 flex items-center ${
                    isLibraryMainActive ? activeNavClass : inactiveNavClass
                  }`}
                >
                  <button
                    type="button"
                    onClick={onSelectLibrary}
                    aria-current={isLibraryMainActive ? 'page' : undefined}
                    className="flex-1 min-w-0 h-full pl-3.5 pr-1 flex items-center gap-3.5 text-[14px] text-left cursor-pointer"
                  >
                    <Library size={19} strokeWidth={isLibraryMainActive ? 2.2 : 1.85} className="shrink-0" />
                    <span className="whitespace-nowrap truncate">
                      {isJa ? 'ライブラリ' : 'Library'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={onToggleLibraryExpanded}
                    title={
                      libraryExpanded
                        ? isJa
                          ? 'ライブラリ一覧を閉じる'
                          : 'Collapse library list'
                        : isJa
                        ? 'ライブラリ一覧を開く'
                        : 'Expand library list'
                    }
                    aria-label={
                      libraryExpanded
                        ? isJa
                          ? 'ライブラリ一覧を閉じる'
                          : 'Collapse library list'
                        : isJa
                        ? 'ライブラリ一覧を開く'
                        : 'Expand library list'
                    }
                    aria-expanded={libraryExpanded}
                    className={`w-9 h-9 mr-1 rounded-lg flex items-center justify-center transition-colors duration-150 cursor-pointer shrink-0 ${
                      isLibraryMainActive
                        ? isDark
                          ? 'hover:bg-black/10 text-zinc-900'
                          : 'hover:bg-white/15 text-white'
                        : isDark
                        ? 'hover:bg-white/10 text-white/60 hover:text-white'
                        : 'hover:bg-slate-900/10 text-slate-500 hover:text-slate-900'
                    }`}
                  >
                    <ChevronDown
                      size={15}
                      strokeWidth={2.2}
                      className={`transition-transform duration-150 ${libraryExpanded ? 'rotate-0' : '-rotate-90'}`}
                    />
                  </button>
                </div>
                {libraryExpanded && (
                  <div
                    className={`mt-1 ml-2.5 pl-2.5 border-l space-y-0.5 ${dividerClass}`}
                    aria-label={isJa ? 'ライブラリ項目' : 'Library items'}
                  >
                    <button
                      type="button"
                      onClick={onSelectFavorites}
                      className={`w-full h-10 px-2 rounded-lg flex items-center gap-2.5 text-[13px] transition-colors duration-150 cursor-pointer ${
                        isFavoritesActive ? subItemActiveClass : subItemInactiveClass
                      }`}
                    >
                      <SidebarArtworkTile
                        src={favoriteCoverUrl}
                        alt={isJa ? 'お気に入りした曲' : 'Favorite Songs'}
                        fallbackKind="favorites"
                        sizeClass="w-6 h-6"
                        iconSize={12}
                        isDark={isDark}
                      />
                      <span className="flex-1 text-left whitespace-nowrap truncate">
                        {isJa ? 'お気に入りした曲' : 'Favorite Songs'}
                      </span>
                      <span className={`text-[11px] font-mono tabular-nums ${mutedTextClass}`}>
                        {favoriteCount}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={onSelectMonthlyTop}
                      className={`w-full h-10 px-2 rounded-lg flex items-center gap-2.5 text-[13px] transition-colors duration-150 cursor-pointer ${
                        isMonthlyTopActive ? subItemActiveClass : subItemInactiveClass
                      }`}
                    >
                      <SidebarArtworkTile
                        src={monthlyTopCoverUrl}
                        alt={isJa ? '月間TOP' : 'Monthly Top'}
                        fallbackKind="monthly-top"
                        sizeClass="w-6 h-6"
                        iconSize={12}
                        isDark={isDark}
                      />
                      <span className="flex-1 text-left whitespace-nowrap truncate">
                        {isJa ? '月間TOP' : 'Monthly Top'}
                      </span>
                      <span className={`text-[11px] font-mono tabular-nums ${mutedTextClass}`}>
                        {monthlyTopCount}
                      </span>
                    </button>
                    {playlists.map((pl) => {
                      const active = activePlaylistId === pl.id && !settingsOpen;
                      return (
                        <button
                          key={pl.id}
                          type="button"
                          onClick={() => onSelectPlaylist(pl.id)}
                          className={`w-full h-10 px-2 rounded-lg flex items-center gap-2.5 text-[13px] transition-colors duration-150 cursor-pointer ${
                            active ? subItemActiveClass : subItemInactiveClass
                          }`}
                        >
                          <SidebarArtworkTile
                            src={pl.coverUrl}
                            alt={pl.name}
                            fallbackKind="playlist"
                            sizeClass="w-6 h-6"
                            iconSize={12}
                            isDark={isDark}
                          />
                          <span className="flex-1 text-left whitespace-nowrap truncate">
                            {pl.name}
                          </span>
                          <span className={`text-[11px] font-mono tabular-nums ${mutedTextClass}`}>
                            {pl.trackCount}
                          </span>
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      onClick={onCreatePlaylist}
                      className={`w-full h-9 px-2 rounded-lg flex items-center gap-2.5 text-[12px] transition-colors duration-150 cursor-pointer ${
                        isDark
                          ? 'text-white/50 hover:text-white hover:bg-white/[0.06]'
                          : 'text-slate-500 hover:text-slate-900 hover:bg-slate-900/[0.05]'
                      }`}
                    >
                      <span
                        className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 border border-dashed ${
                          isDark ? 'border-white/25' : 'border-slate-900/20'
                        }`}
                      >
                        <Plus size={12} strokeWidth={2.2} />
                      </span>
                      <span className="whitespace-nowrap truncate">
                        {isJa ? 'プレイリストを作成' : 'New Playlist'}
                      </span>
                    </button>
                  </div>
                )}
              </div>
            );
          }

          if (navId === 'recent') {
            return (
              <button
                key="recent"
                type="button"
                onClick={onSelectRecent}
                title={isJa ? '最近再生' : 'Recently Played'}
                aria-label={isJa ? '最近再生' : 'Recently Played'}
                aria-current={isRecentActive ? 'page' : undefined}
                className={`w-full rounded-xl transition-colors duration-150 cursor-pointer flex items-center ${
                  compact
                    ? 'h-11 justify-center px-0'
                    : 'h-11 px-3.5 gap-3.5 text-[14px]'
                } ${isRecentActive ? activeNavClass : inactiveNavClass}`}
              >
                <History size={19} strokeWidth={isRecentActive ? 2.2 : 1.85} className="shrink-0" />
                {!compact && (
                  <span className="whitespace-nowrap truncate">
                    {isJa ? '最近再生' : 'Recently Played'}
                  </span>
                )}
              </button>
            );
          }

          if (navId === 'import-export') {
            return (
              <button
                key="import-export"
                type="button"
                onClick={onSelectImportExport}
                title={isJa ? 'インポート / エクスポート' : 'Import / Export'}
                aria-label={isJa ? 'インポート / エクスポート' : 'Import / Export'}
                aria-current={isImportExportActive ? 'page' : undefined}
                className={`w-full rounded-xl transition-colors duration-150 cursor-pointer flex items-center ${
                  compact
                    ? 'h-11 justify-center px-0'
                    : 'h-11 px-3.5 gap-3.5 text-[14px]'
                } ${isImportExportActive ? activeNavClass : inactiveNavClass}`}
              >
                <ArrowLeftRight
                  size={19}
                  strokeWidth={isImportExportActive ? 2.2 : 1.85}
                  className="shrink-0"
                />
                {!compact && (
                  <span className="whitespace-nowrap truncate">
                    {isJa ? 'インポート / 出力' : 'Import / Export'}
                  </span>
                )}
              </button>
            );
          }

          return (
            <button
              key="settings"
              type="button"
              onClick={onToggleSettings}
              title={isJa ? '設定' : 'Settings'}
              aria-label={isJa ? '設定' : 'Settings'}
              aria-current={settingsOpen || activePage === 'settings' ? 'page' : undefined}
              className={`w-full rounded-xl transition-colors duration-150 cursor-pointer flex items-center ${
                compact
                  ? 'h-11 justify-center px-0'
                  : 'h-11 px-3.5 gap-3.5 text-[14px]'
              } ${settingsOpen || activePage === 'settings' ? activeNavClass : inactiveNavClass}`}
            >
              <Settings size={19} strokeWidth={settingsOpen || activePage === 'settings' ? 2.2 : 1.85} className="shrink-0" />
              {!compact && (
                <span className="whitespace-nowrap truncate">{isJa ? '設定' : 'Settings'}</span>
              )}
            </button>
          );
        })}
      </nav>

      {/* ====================================================================
          FOOTER: About + Version
         ==================================================================== */}
      <div
        className={`relative z-10 shrink-0 ${
          compact ? 'px-2 pt-2 pb-3 flex flex-col items-center gap-1.5' : 'px-3.5 pt-2 pb-3.5'
        }`}
      >
        {compact ? (
          <>
            <div className={`w-8 border-t mb-0.5 ${dividerClass}`} />
            <button
              type="button"
              onClick={onOpenAbout}
              title={isJa ? `概要 · Glassium Music v${MUSIC_APP_VERSION}` : `About · Glassium Music v${MUSIC_APP_VERSION}`}
              aria-label={isJa ? '概要' : 'About'}
              className={`w-10 h-10 rounded-xl flex items-center justify-center transition-colors duration-150 cursor-pointer ${inactiveNavClass}`}
            >
              <Info size={18} strokeWidth={1.85} />
            </button>
            <div
              className={`text-[10px] font-mono tabular-nums leading-none ${mutedTextClass}`}
              title={`Glassium Music v${MUSIC_APP_VERSION}`}
            >
              v{MUSIC_APP_VERSION}
            </div>
          </>
        ) : (
          <div className="space-y-2">
            <div className={`pt-2 border-t ${dividerClass}`}>
              <button
                type="button"
                onClick={onOpenAbout}
                className={`w-full h-10 px-2.5 rounded-xl flex items-center gap-3 text-[13.5px] transition-colors duration-150 cursor-pointer ${inactiveNavClass}`}
              >
                <Info size={18} strokeWidth={1.85} className="shrink-0" />
                <span className="whitespace-nowrap truncate">{isJa ? '概要' : 'About'}</span>
              </button>
            </div>
            <div className={`px-2.5 pt-1.5 border-t ${dividerClass}`}>
              <div className={`text-[11px] font-mono tabular-nums ${mutedTextClass}`}>
                Glassium Music v{MUSIC_APP_VERSION}
              </div>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};

export const MusicAboutModal: React.FC<{
  open: boolean;
  onClose: () => void;
  isDark: boolean;
  isJa: boolean;
}> = ({ open, onClose, isDark, isJa }) => {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isJa ? 'Music について' : 'About Music'}
      onClick={onClose}
      className="absolute inset-0 z-[90] bg-black/55 backdrop-blur-md flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-sm rounded-2xl border p-6 space-y-5 backdrop-blur-2xl backdrop-saturate-180 shadow-2xl ${
          isDark
            ? 'bg-zinc-950/88 border-white/15 text-white'
            : 'bg-white/92 border-slate-900/12 text-slate-900'
        }`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3.5">
            <div
              className={`w-12 h-12 rounded-2xl flex items-center justify-center border ${
                isDark
                  ? 'bg-white/[0.08] border-white/15 text-white'
                  : 'bg-slate-900/[0.06] border-slate-900/10 text-slate-900'
              }`}
            >
              <FlatMusicAppMark size={30} />
            </div>
            <div>
              <h2 className="text-lg font-bold tracking-tight leading-tight">Music</h2>
              <p
                className={`text-xs font-mono tabular-nums mt-0.5 ${
                  isDark ? 'text-white/55' : 'text-slate-500'
                }`}
              >
                Version {MUSIC_APP_VERSION}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isJa ? '閉じる' : 'Close'}
            className={`w-8 h-8 rounded-lg flex items-center justify-center transition cursor-pointer ${
              isDark
                ? 'text-white/60 hover:text-white hover:bg-white/10'
                : 'text-slate-500 hover:text-slate-900 hover:bg-slate-900/8'
            }`}
          >
            <X size={16} />
          </button>
        </div>

        <p
          className={`text-[13px] leading-relaxed ${
            isDark ? 'text-white/75' : 'text-slate-600'
          }`}
        >
          {isJa
            ? 'GlassiumOS 向けの Liquid Glass 音楽プレーヤー。高音質ストリーミング再生、リアルタイム同期歌詞、ローカル集計による月間TOP・プレイリスト管理を備えています。'
            : 'Liquid Glass music player for GlassiumOS featuring Hi-Fi streaming, real-time synced lyrics, local Monthly Top rankings, and playlist management.'}
        </p>

        <div
          className={`pt-4 border-t space-y-2.5 text-xs ${
            isDark ? 'border-white/10 text-white/60' : 'border-slate-900/10 text-slate-500'
          }`}
        >
          <div className="flex items-center justify-between gap-3">
            <span>{isJa ? 'アプリ' : 'Application'}</span>
            <span className={isDark ? 'text-white font-semibold' : 'text-slate-900 font-semibold'}>
              Glassium Music
            </span>
          </div>
          <div className="flex items-center justify-between gap-3 text-[11px]">
            <span>{isJa ? '歌詞同期コンポーネント' : 'Lyrics Sync Component'}</span>
            <span className={isDark ? 'text-white/75 font-mono' : 'text-slate-700 font-mono'}>
              @uimaxbai/am-lyrics (MPL-2.0)
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
