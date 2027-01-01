import React from 'react';
import { Loader2, Music, Search } from 'lucide-react';
import { MonochromeTrack } from '../proxyService';
import { useAnimatedPopoverPresence, useLiquidGlassSurfaceStyle } from './MusicLiquidMenu';
import { RoundedPlayPauseIcon } from './MusicTransportIcons';

export interface MusicSearchDropdownProps {
  open: boolean;
  query: string;
  tracks: MonochromeTrack[];
  loading: boolean;
  isDark: boolean;
  isJa: boolean;
  liteMode: boolean;
  accentHex: string;
  resolveArtwork?: (track: MonochromeTrack) => string | undefined;
  onSelectTrack: (track: MonochromeTrack) => void;
  onPlayTrack: (track: MonochromeTrack) => void;
  onSubmitAll: () => void;
}

export const MusicSearchDropdown: React.FC<MusicSearchDropdownProps> = ({
  open,
  query,
  tracks,
  loading,
  isDark,
  isJa,
  liteMode,
  accentHex,
  resolveArtwork,
  onSelectTrack,
  onPlayTrack,
  onSubmitAll,
}) => {
  const glassStyle = useLiquidGlassSurfaceStyle(isDark, liteMode, 520, 360, 22);
  const shouldOpen = open && query.trim().length >= 2;
  const { rendered, phase } = useAnimatedPopoverPresence(shouldOpen, liteMode ? 10 : 175);

  if (!rendered) return null;

  return (
    <div
      role="listbox"
      aria-label={isJa ? '検索候補' : 'Search suggestions'}
      style={{ ...glassStyle, transformOrigin: 'top center' }}
      onMouseDown={(e) => {
        // Prevent input blur before click registers
        e.preventDefault();
      }}
      className={`absolute left-0 right-0 top-[calc(100%+10px)] rounded-2xl border overflow-hidden z-50 ${
        !liteMode
          ? phase === 'enter'
            ? 'music-glass-pop-enter'
            : 'music-glass-pop-exit'
          : ''
      } ${
        isDark
          ? 'bg-[#111218]/80 border-white/[0.15] text-white'
          : 'bg-white/84 border-slate-900/[0.11] text-slate-900'
      }`}
    >
      {/* Top Liquid Glass specular glint */}
      <div
        aria-hidden="true"
        className={`pointer-events-none h-px w-full ${
          isDark
            ? 'bg-gradient-to-r from-transparent via-white/35 to-transparent'
            : 'bg-gradient-to-r from-transparent via-white/95 to-transparent'
        }`}
      />

      {loading && tracks.length === 0 ? (
        <div className="px-4 py-5 flex items-center gap-2.5 text-xs opacity-70">
          <Loader2 size={15} className="animate-spin shrink-0" />
          <span>{isJa ? '候補を検索中...' : 'Searching...'}</span>
        </div>
      ) : tracks.length === 0 ? (
        <div className="px-4 py-5 text-xs opacity-60">
          {isJa ? `「${query}」に一致する曲が見つかりません` : `No matches for "${query}"`}
        </div>
      ) : (
        <div className="py-1.5 max-h-[380px] overflow-y-auto overscroll-contain">
          {tracks.slice(0, 7).map((tr) => {
            const art = resolveArtwork ? resolveArtwork(tr) : tr.artworkUrl;
            return (
              <div
                key={tr.id}
                role="option"
                aria-selected={false}
                onClick={() => onSelectTrack(tr)}
                className={`group flex items-center gap-3 px-3.5 py-2 mx-1.5 rounded-xl cursor-pointer transition-colors ${
                  isDark ? 'hover:bg-white/[0.10]' : 'hover:bg-slate-900/[0.06]'
                }`}
              >
                <div className="relative w-10 h-10 rounded-lg overflow-hidden bg-black/25 shrink-0 ring-1 ring-white/10">
                  {art ? (
                    <img src={art} alt={tr.title} className="w-full h-full object-cover" loading="lazy" />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center opacity-50">
                      <Music size={16} />
                    </div>
                  )}
                  <button
                    type="button"
                    aria-label={isJa ? '再生' : 'Play'}
                    onClick={(e) => {
                      e.stopPropagation();
                      onPlayTrack(tr);
                    }}
                    className="music-transport-press absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 flex items-center justify-center text-white transition-opacity cursor-pointer"
                  >
                    <RoundedPlayPauseIcon isPlaying={false} size={16} />
                  </button>
                </div>

                <div className="min-w-0 flex-1">
                  <div className="text-[13.5px] font-semibold truncate">{tr.title}</div>
                  <div className={`text-[12px] truncate ${isDark ? 'text-white/55' : 'text-slate-500'}`}>
                    {tr.artist}
                  </div>
                </div>
              </div>
            );
          })}

          <div
            className={`mt-1 pt-1 border-t px-1.5 ${
              isDark ? 'border-white/[0.08]' : 'border-slate-900/[0.08]'
            }`}
          >
            <button
              type="button"
              onClick={onSubmitAll}
              className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                isDark ? 'hover:bg-white/[0.09] text-white/80' : 'hover:bg-slate-900/[0.05] text-slate-700'
              }`}
            >
              <span className="inline-flex items-center gap-2 truncate">
                <Search size={13} style={{ color: accentHex }} />
                <span className="truncate">
                  {isJa ? `「${query}」のすべての検索結果を表示` : `View all results for "${query}"`}
                </span>
              </span>
              {loading && <Loader2 size={13} className="animate-spin shrink-0 opacity-60" />}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
