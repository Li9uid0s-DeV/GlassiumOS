import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Cloud,
  History,
  ListMusic,
  PanelLeft,
  Search,
  Settings,
  Sparkles,
  User,
  X,
} from 'lucide-react';
import { useLiquidGlassRegistry } from '../ui/liquidGlass';
import { MonochromeTrack } from '../proxyService';
import { useAnimatedPopoverPresence, useLiquidGlassSurfaceStyle } from './MusicLiquidMenu';
import { MusicSearchDropdown } from './MusicSearchDropdown';
import { computeReadableTextColor } from './musicThemeColor';

export interface MusicTopBarProps {
  isDark: boolean;
  isJa: boolean;
  liteMode: boolean;
  accentHex: string;
  sidebarCompact: boolean;
  onToggleSidebar: () => void;
  canGoBack: boolean;
  canGoForward: boolean;
  onGoBack: () => void;
  onGoForward: () => void;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  onSearchSubmit: () => void;
  onSearchClear: () => void;
  searchInputRef: React.RefObject<HTMLInputElement>;
  onSearchFocus?: () => void;
  queueCount: number;
  queueOpen: boolean;
  onToggleQueue: () => void;
  // Account & Sync Popover Data
  userName: string;
  userEmail?: string;
  userAvatar?: string;
  isCloudSignedIn: boolean;
  tasteSignalCount: number;
  favoriteCount: number;
  historyCount: number;
  topArtistNames: string[];
  tasteRerankEnabled: boolean;
  onToggleTasteRerank: (next: boolean) => void;
  tasteCloudSyncOptIn: boolean;
  onToggleTasteCloudSync: (next: boolean) => void;
  onOpenSettings: () => void;
  onOpenRecent: () => void;
  // Instant live search dropdown
  liveSuggestions?: MonochromeTrack[];
  liveSuggestionsLoading?: boolean;
  resolveArtwork?: (track: MonochromeTrack) => string | undefined;
  onSelectSuggestionTrack?: (track: MonochromeTrack) => void;
  onPlaySuggestionTrack?: (track: MonochromeTrack) => void;
}

export const MusicTopBar: React.FC<MusicTopBarProps> = ({
  isDark,
  isJa,
  liteMode,
  accentHex,
  sidebarCompact,
  onToggleSidebar,
  canGoBack,
  canGoForward,
  onGoBack,
  onGoForward,
  searchQuery,
  onSearchChange,
  onSearchSubmit,
  onSearchClear,
  searchInputRef,
  onSearchFocus,
  queueCount,
  queueOpen,
  onToggleQueue,
  userName,
  userEmail,
  userAvatar,
  isCloudSignedIn,
  tasteSignalCount,
  favoriteCount,
  historyCount,
  topArtistNames,
  tasteRerankEnabled,
  onToggleTasteRerank,
  tasteCloudSyncOptIn,
  onToggleTasteCloudSync,
  onOpenSettings,
  onOpenRecent,
  liveSuggestions = [],
  liveSuggestionsLoading = false,
  resolveArtwork,
  onSelectSuggestionTrack,
  onPlaySuggestionTrack,
}) => {
  const { capability, ensureFilter, setFilterScale } = useLiquidGlassRegistry();
  const [accountOpen, setAccountOpen] = useState(false);
  const [searchFocused, setSearchFocused] = useState(false);
  const accountWrapRef = useRef<HTMLDivElement | null>(null);
  const accountPopoverGlassStyle = useLiquidGlassSurfaceStyle(isDark, liteMode, 320, 340, 20);
  const { rendered: accountRendered, phase: accountPhase } = useAnimatedPopoverPresence(
    accountOpen,
    liteMode ? 10 : 175
  );
  const accentFgHex = useMemo(() => computeReadableTextColor(accentHex), [accentHex]);

  // Register shared Liquid Glass SDF displacement filters for top bar surfaces
  const useRealLiquidGlass = capability.mode === 'real-refraction' && !liteMode;
  const circleFilter = useMemo(
    () => (useRealLiquidGlass ? ensureFilter(40, 40, 20) : null),
    [useRealLiquidGlass, ensureFilter]
  );
  const searchFilter = useMemo(
    () => (useRealLiquidGlass ? ensureFilter(520, 42, 21) : null),
    [useRealLiquidGlass, ensureFilter]
  );

  useEffect(() => {
    if (!useRealLiquidGlass) return;
    if (circleFilter) setFilterScale(circleFilter.spec.key, 0.58);
    if (searchFilter) setFilterScale(searchFilter.spec.key, searchFocused ? 0.72 : 0.45);
  }, [useRealLiquidGlass, circleFilter, searchFilter, searchFocused, setFilterScale]);

  // Close account popover on outside click or Escape
  useEffect(() => {
    if (!accountOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (accountWrapRef.current && !accountWrapRef.current.contains(e.target as Node)) {
        setAccountOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAccountOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [accountOpen]);

  const liquidCircleStyle = useMemo<React.CSSProperties>(() => {
    const backdrop =
      useRealLiquidGlass && circleFilter
        ? `url(#${circleFilter.realFilterId}) blur(14px) saturate(185%) brightness(${isDark ? 1.08 : 1.04})`
        : liteMode
        ? 'none'
        : 'blur(18px) saturate(170%)';

    return {
      backdropFilter: backdrop,
      WebkitBackdropFilter: backdrop,
      boxShadow: isDark
        ? 'inset 0 1px 0 rgba(255,255,255,0.22), inset 0 -1px 0 rgba(255,255,255,0.06), 0 6px 20px rgba(0,0,0,0.34)'
        : 'inset 0 1px 0 rgba(255,255,255,0.88), inset 0 -1px 0 rgba(15,23,42,0.08), 0 6px 18px rgba(15,23,42,0.08)',
    };
  }, [useRealLiquidGlass, circleFilter, liteMode, isDark]);

  const liquidSearchStyle = useMemo<React.CSSProperties>(() => {
    const backdrop =
      useRealLiquidGlass && searchFilter
        ? `url(#${searchFilter.realFilterId}) blur(16px) saturate(190%) brightness(${isDark ? 1.07 : 1.03})`
        : liteMode
        ? 'none'
        : 'blur(20px) saturate(175%)';

    return {
      backdropFilter: backdrop,
      WebkitBackdropFilter: backdrop,
      boxShadow: isDark
        ? searchFocused
          ? `inset 0 1px 0 rgba(255,255,255,0.3), 0 0 0 1px ${accentHex}66, 0 10px 28px rgba(0,0,0,0.42)`
          : 'inset 0 1px 0 rgba(255,255,255,0.22), inset 0 -1px 0 rgba(255,255,255,0.05), 0 8px 24px rgba(0,0,0,0.34)'
        : searchFocused
        ? `inset 0 1px 0 rgba(255,255,255,0.95), 0 0 0 1.5px ${accentHex}88, 0 10px 24px rgba(15,23,42,0.12)`
        : 'inset 0 1px 0 rgba(255,255,255,0.9), inset 0 -1px 0 rgba(15,23,42,0.06), 0 8px 22px rgba(15,23,42,0.08)',
    };
  }, [useRealLiquidGlass, searchFilter, liteMode, isDark, searchFocused, accentHex]);

  const circleBaseClass = isDark
    ? 'bg-white/[0.08] hover:bg-white/[0.15] border border-white/[0.16] text-white'
    : 'bg-white/75 hover:bg-white/90 border border-slate-900/[0.1] text-slate-900';

  const isAvatarImage =
    typeof userAvatar === 'string' &&
    (userAvatar.startsWith('http://') ||
      userAvatar.startsWith('https://') ||
      userAvatar.startsWith('data:image/'));

  return (
    <header
      className={`sticky top-0 z-30 shrink-0 px-3 sm:px-5 py-2.5 flex items-center gap-2.5 sm:gap-3.5 transition-colors ${
        isDark
          ? 'bg-gradient-to-b from-[#0a0a0d]/92 via-[#0a0a0d]/72 to-transparent'
          : 'bg-gradient-to-b from-[#f5f6f8]/95 via-[#f5f6f8]/78 to-transparent'
      }`}
    >
      {/* Left: Sidebar Toggle + Liquid Glass Back / Forward Navigation */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        <button
          type="button"
          onClick={onToggleSidebar}
          style={liquidCircleStyle}
          title={
            sidebarCompact
              ? isJa
                ? 'サイドバーを展開'
                : 'Expand Sidebar'
              : isJa
              ? 'サイドバーをコンパクト表示'
              : 'Compact Sidebar'
          }
          aria-label={sidebarCompact ? 'Expand Sidebar' : 'Compact Sidebar'}
          className={`w-9 h-9 sm:w-10 sm:h-10 rounded-full flex items-center justify-center transition-all duration-150 active:scale-95 cursor-pointer shrink-0 ${circleBaseClass}`}
        >
          <PanelLeft size={17} />
        </button>

        <button
          type="button"
          onClick={onGoBack}
          disabled={!canGoBack}
          style={liquidCircleStyle}
          title={isJa ? '1ページ戻る（右スワイプでも可）' : 'Go Back (or swipe right)'}
          aria-label={isJa ? '1ページ戻る' : 'Go Back'}
          className={`w-9 h-9 sm:w-10 sm:h-10 rounded-full flex items-center justify-center transition-all duration-150 shrink-0 ${circleBaseClass} ${
            canGoBack
              ? 'cursor-pointer active:scale-95'
              : 'opacity-35 cursor-not-allowed pointer-events-none'
          }`}
        >
          <ChevronLeft size={19} />
        </button>

        <button
          type="button"
          onClick={onGoForward}
          disabled={!canGoForward}
          style={liquidCircleStyle}
          title={isJa ? '1ページ進む（左スワイプでも可）' : 'Go Forward (or swipe left)'}
          aria-label={isJa ? '1ページ進む' : 'Go Forward'}
          className={`w-9 h-9 sm:w-10 sm:h-10 rounded-full flex items-center justify-center transition-all duration-150 shrink-0 ${circleBaseClass} ${
            canGoForward
              ? 'cursor-pointer active:scale-95'
              : 'opacity-35 cursor-not-allowed pointer-events-none'
          }`}
        >
          <ChevronRight size={19} />
        </button>
      </div>

      {/* Center: Persistent Liquid Glass Search Bar (visible on every page) */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setSearchFocused(false);
          onSearchSubmit();
        }}
        className="relative flex-1 min-w-0 max-w-2xl"
      >
        <div
          style={liquidSearchStyle}
          className={`relative flex items-center gap-2.5 h-10 sm:h-[42px] px-3.5 sm:px-4 rounded-full border transition-all duration-200 ${
            isDark
              ? 'bg-white/[0.08] border-white/[0.16] text-white'
              : 'bg-white/75 border-slate-900/[0.11] text-slate-900'
          }`}
        >
          {/* Specular top rim glint */}
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute inset-x-4 top-0 h-px rounded-full ${
              isDark
                ? 'bg-gradient-to-r from-transparent via-white/35 to-transparent'
                : 'bg-gradient-to-r from-transparent via-white/95 to-transparent'
            }`}
          />
          <Search size={16} className="opacity-60 shrink-0" />
          <input
            ref={searchInputRef}
            type="text"
            value={searchQuery}
            onFocus={() => {
              setSearchFocused(true);
              onSearchFocus?.();
            }}
            onBlur={() => {
              window.setTimeout(() => setSearchFocused(false), 120);
            }}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={
              isJa
                ? '曲、アーティスト、アルバムを検索...'
                : 'Search songs, artists, albums...'
            }
            aria-label={isJa ? '曲、アーティスト、アルバムを検索' : 'Search music'}
            className="flex-1 min-w-0 bg-transparent text-xs sm:text-sm outline-none placeholder:opacity-50"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={onSearchClear}
              title={isJa ? '検索をクリア' : 'Clear search'}
              aria-label={isJa ? '検索をクリア' : 'Clear search'}
              className={`w-6 h-6 rounded-full flex items-center justify-center transition cursor-pointer shrink-0 ${
                isDark ? 'hover:bg-white/15 text-white/70' : 'hover:bg-slate-900/10 text-slate-600'
              }`}
            >
              <X size={14} />
            </button>
          )}
        </div>
        {onSelectSuggestionTrack && onPlaySuggestionTrack && (
          <MusicSearchDropdown
            open={searchFocused && searchQuery.trim().length >= 2}
            query={searchQuery}
            tracks={liveSuggestions}
            loading={liveSuggestionsLoading}
            isDark={isDark}
            isJa={isJa}
            liteMode={liteMode}
            accentHex={accentHex}
            resolveArtwork={resolveArtwork}
            onSelectTrack={(tr) => {
              setSearchFocused(false);
              onSelectSuggestionTrack(tr);
            }}
            onPlayTrack={(tr) => {
              setSearchFocused(false);
              onPlaySuggestionTrack(tr);
            }}
            onSubmitAll={() => {
              setSearchFocused(false);
              onSearchSubmit();
            }}
          />
        )}
      </form>

      {/* Right: Queue Quick Button + Liquid Glass Account & Sync Popover Trigger */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 ml-auto">
        <button
          type="button"
          onClick={onToggleQueue}
          style={liquidCircleStyle}
          title={isJa ? '再生キュー' : 'Play Queue'}
          aria-label={isJa ? '再生キュー' : 'Play Queue'}
          className={`music-alive-btn relative w-9 h-9 sm:w-10 sm:h-10 rounded-full flex items-center justify-center cursor-pointer shrink-0 ${circleBaseClass} ${
            queueOpen ? 'ring-2' : ''
          }`}
        >
          <ListMusic size={17} />
          {queueCount > 0 && (
            <span
              style={{ backgroundColor: accentHex, color: accentFgHex }}
              className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full text-[9px] font-bold flex items-center justify-center tabular-nums shadow-sm"
            >
              {queueCount > 99 ? '99+' : queueCount}
            </span>
          )}
        </button>

        {/* Account Button + Popover */}
        <div ref={accountWrapRef} className="relative">
          <button
            type="button"
            onClick={() => setAccountOpen((prev) => !prev)}
            style={liquidCircleStyle}
            title={isJa ? 'アカウントと同期設定' : 'Account & Sync'}
            aria-label={isJa ? 'アカウントと同期設定' : 'Account & Sync'}
            aria-expanded={accountOpen}
            className={`music-alive-btn w-9 h-9 sm:w-10 sm:h-10 rounded-full flex items-center justify-center overflow-hidden cursor-pointer shrink-0 ${circleBaseClass} ${
              accountOpen ? 'ring-2 ring-white/40' : ''
            }`}
          >
            {isAvatarImage ? (
              <img
                src={userAvatar}
                alt={userName}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            ) : (
              <User size={18} />
            )}
          </button>

          {accountRendered && (
            <div
              role="dialog"
              aria-label={isJa ? 'アカウントと同期設定' : 'Account and Sync Settings'}
              style={{ ...accountPopoverGlassStyle, transformOrigin: 'top right' }}
              className={`absolute right-0 mt-2.5 w-80 max-w-[calc(100vw-24px)] rounded-2xl border p-4 z-50 space-y-4 ${
                !liteMode
                  ? accountPhase === 'enter'
                    ? 'music-glass-pop-enter'
                    : 'music-glass-pop-exit'
                  : ''
              } ${
                isDark
                  ? 'bg-[#121319]/80 border-white/[0.16] text-white'
                  : 'bg-white/84 border-slate-900/[0.12] text-slate-900'
              }`}
            >
              {/* Profile Header */}
              <div className="flex items-center gap-3">
                <div
                  className={`w-11 h-11 rounded-full overflow-hidden flex items-center justify-center shrink-0 border ${
                    isDark
                      ? 'bg-white/10 border-white/15 text-white'
                      : 'bg-slate-100 border-slate-200 text-slate-700'
                  }`}
                >
                  {isAvatarImage ? (
                    <img
                      src={userAvatar}
                      alt={userName}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <User size={20} />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-bold truncate">{userName || 'Glassium User'}</div>
                  <div className="text-[11px] opacity-65 truncate">
                    {userEmail ||
                      (isCloudSignedIn
                        ? isJa
                          ? 'Firebase サインイン済み'
                          : 'Signed in with Firebase'
                        : isJa
                        ? '端末ローカルアカウント'
                        : 'Local device account')}
                  </div>
                </div>
              </div>

              {/* Clean unboxed listening summary */}
              <div
                className={`rounded-xl border px-3 py-2.5 space-y-1.5 ${
                  isDark ? 'border-white/10 bg-white/[0.04]' : 'border-slate-200/80 bg-slate-50/90'
                }`}
              >
                <div className="flex items-center justify-between text-[11px]">
                  <span className="opacity-65">{isJa ? 'ローカル統計' : 'Local stats'}</span>
                  <span className="font-mono tabular-nums font-semibold">
                    {isJa
                      ? `履歴 ${historyCount} · お気に入り ${favoriteCount}`
                      : `${historyCount} recent · ${favoriteCount} liked`}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="opacity-65">{isJa ? 'おすすめ学習シグナル' : 'Taste signals'}</span>
                  <span className="font-mono tabular-nums font-semibold">{tasteSignalCount}</span>
                </div>
                {topArtistNames.length > 0 && (
                  <div className="text-[11px] opacity-70 truncate pt-0.5">
                    {isJa ? 'よく聴く歌手: ' : 'Top artists: '}
                    {topArtistNames.slice(0, 3).join(' · ')}
                  </div>
                )}
              </div>

              {/* Sync & Taste Toggles */}
              <div className="space-y-2.5">
                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-xs font-semibold">
                      <Sparkles size={13} className="opacity-75 shrink-0" />
                      <span>{isJa ? 'おすすめ・検索の嗜好最適化' : 'Local taste personalization'}</span>
                    </div>
                    <p className="text-[10px] opacity-55 mt-0.5">
                      {isJa
                        ? '端末内の再生傾向でホームと検索順位を調整'
                        : 'Personalize home mix & search locally on device'}
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={tasteRerankEnabled}
                    onChange={(e) => onToggleTasteRerank(e.target.checked)}
                    className="w-4 h-4 accent-cyan-500 cursor-pointer shrink-0"
                  />
                </label>

                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-xs font-semibold">
                      <Cloud size={13} className="opacity-75 shrink-0" />
                      <span>{isJa ? '嗜好設定のクラウド同期' : 'Sync taste preference flag'}</span>
                    </div>
                    <p className="text-[10px] opacity-55 mt-0.5">
                      {isCloudSignedIn
                        ? isJa
                          ? '設定フラグのみ同期（再生履歴は外部送信しません）'
                          : 'Syncs opt-in flag only (history stays on device)'
                        : isJa
                        ? 'OS設定からサインインすると利用できます'
                        : 'Sign in via OS Settings to enable cloud sync'}
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={tasteCloudSyncOptIn}
                    disabled={!isCloudSignedIn}
                    onChange={(e) => onToggleTasteCloudSync(e.target.checked)}
                    className="w-4 h-4 accent-cyan-500 cursor-pointer shrink-0 disabled:opacity-40"
                  />
                </label>
              </div>

              {/* Quick Actions */}
              <div
                className={`pt-2.5 border-t flex items-center gap-2 ${
                  isDark ? 'border-white/10' : 'border-slate-200'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    setAccountOpen(false);
                    onOpenRecent();
                  }}
                  className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold transition cursor-pointer ${
                    isDark
                      ? 'bg-white/[0.08] hover:bg-white/[0.14] text-white'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-900'
                  }`}
                >
                  <History size={13} />
                  <span>{isJa ? '再生履歴' : 'History'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAccountOpen(false);
                    onOpenSettings();
                  }}
                  style={{ backgroundColor: accentHex, color: accentFgHex }}
                  className="music-alive-btn flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold hover:brightness-110 cursor-pointer"
                >
                  <Settings size={13} />
                  <span>{isJa ? '音楽設定' : 'Settings'}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
