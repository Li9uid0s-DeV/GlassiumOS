import React from 'react';
import { motion } from 'framer-motion';
import {
  ChevronRight,
  Disc,
  Heart,
  ListPlus,
  Music,
  Radio,
  RefreshCw,
  Shuffle,
} from 'lucide-react';
import type { MonochromeTrack, MusicAlbumCard } from '../proxyService';
import type { MixedHomeFeedItem } from '../musicTasteEngine';
import { RoundedPlayPauseIcon } from './MusicTransportIcons';

export interface MusicDiscoveryCategory {
  id: string;
  labelJa: string;
  labelEn: string;
  subtitleJa: string;
  subtitleEn: string;
  query: string;
  fallbackGradient: string;
}

export const MUSIC_DISCOVERY_CATEGORIES: MusicDiscoveryCategory[] = [
  {
    id: 'jpop',
    labelJa: 'J-Pop',
    labelEn: 'J-Pop',
    subtitleJa: 'いま注目の邦楽ヒット',
    subtitleEn: 'Top Japanese Pop Hits',
    query: 'YOASOBI',
    fallbackGradient: 'from-rose-600/80 via-fuchsia-700/70 to-slate-900',
  },
  {
    id: 'pop',
    labelJa: 'Pop',
    labelEn: 'Pop',
    subtitleJa: '世界の最新ポップチャート',
    subtitleEn: 'Global Pop Essentials',
    query: 'Ariana Grande',
    fallbackGradient: 'from-sky-600/80 via-indigo-700/70 to-slate-900',
  },
  {
    id: 'rock',
    labelJa: 'Rock',
    labelEn: 'Rock',
    subtitleJa: 'ギター＆オルタナティブ',
    subtitleEn: 'Modern & Classic Rock',
    query: 'Mrs. GREEN APPLE',
    fallbackGradient: 'from-amber-600/80 via-red-700/70 to-slate-900',
  },
  {
    id: 'hiphop',
    labelJa: 'Hip-Hop / Rap',
    labelEn: 'Hip-Hop / Rap',
    subtitleJa: 'ビートとリリックの最前線',
    subtitleEn: 'Top Rap & Hip-Hop',
    query: 'Kendrick Lamar',
    fallbackGradient: 'from-orange-600/80 via-zinc-800/80 to-slate-950',
  },
  {
    id: 'rnb',
    labelJa: 'R&B / Soul',
    labelEn: 'R&B / Soul',
    subtitleJa: 'メロウで心地よいグルーヴ',
    subtitleEn: 'Smooth R&B & Soul',
    query: 'Fujii Kaze',
    fallbackGradient: 'from-violet-600/80 via-purple-800/75 to-slate-950',
  },
  {
    id: 'dance',
    labelJa: 'Dance / Electronic',
    labelEn: 'Dance / Electronic',
    subtitleJa: 'クラブ＆エレクトロサウンド',
    subtitleEn: 'Electronic & Dance Floor',
    query: 'Daft Punk',
    fallbackGradient: 'from-cyan-600/80 via-blue-800/75 to-slate-950',
  },
  {
    id: 'anime',
    labelJa: 'アニメ / ボーカロイド',
    labelEn: 'Anime & Vocaloid',
    subtitleJa: '話題のアニソン・ボカロ曲',
    subtitleEn: 'Trending Anime & Vocaloid',
    query: 'Ado',
    fallbackGradient: 'from-pink-600/80 via-indigo-800/75 to-slate-950',
  },
  {
    id: 'chill',
    labelJa: 'Lo-Fi / Chill',
    labelEn: 'Lo-Fi / Chill',
    subtitleJa: '作業や夜に溶け込む音',
    subtitleEn: 'Focus, Study & Late Night',
    query: 'Nujabes',
    fallbackGradient: 'from-emerald-600/80 via-teal-800/75 to-slate-950',
  },
  {
    id: 'kpop',
    labelJa: 'K-Pop',
    labelEn: 'K-Pop',
    subtitleJa: '話題の韓国ポップ＆ダンス',
    subtitleEn: 'K-Pop Global Chart',
    query: 'NewJeans',
    fallbackGradient: 'from-blue-500/80 via-cyan-700/75 to-slate-950',
  },
  {
    id: 'citypop',
    labelJa: 'シティポップ',
    labelEn: 'City Pop',
    subtitleJa: '都会的なグルーヴと懐かしさ',
    subtitleEn: 'Urban Grooves & Retro',
    query: 'Tatsuro Yamashita',
    fallbackGradient: 'from-indigo-600/80 via-rose-700/70 to-slate-950',
  },
  {
    id: 'indie',
    labelJa: 'Indie / Alternative',
    labelEn: 'Indie / Alternative',
    subtitleJa: '感性を刺激するインディー',
    subtitleEn: 'Fresh Indie Picks',
    query: 'Vaundy',
    fallbackGradient: 'from-teal-600/80 via-slate-800/80 to-slate-950',
  },
  {
    id: 'acoustic',
    labelJa: 'ピアノ / インスト',
    labelEn: 'Piano & Acoustic',
    subtitleJa: '穏やかなアコースティック',
    subtitleEn: 'Instrumental & Piano',
    query: 'Joe Hisaishi',
    fallbackGradient: 'from-stone-600/80 via-amber-900/75 to-slate-950',
  },
];

export interface CategoryCacheEntry {
  tracks: MonochromeTrack[];
  albums: MusicAlbumCard[];
  topArtworkUrl?: string;
  topTrackTitle?: string;
  loading: boolean;
  loaded: boolean;
}

function formatSec(sec?: number): string {
  if (!sec || !Number.isFinite(sec) || sec <= 0) return '--:--';
  const total = Math.round(sec);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

/* ============================================================================
   Home Sub-Tab Bar (ホーム / 話題・新着 — Editorial Recommendations Removed)
   ============================================================================ */
export const MusicHomeSubTabs: React.FC<{
  activeSubTab: 'home' | 'trending';
  onSelectSubTab: (tab: 'home' | 'trending') => void;
  isDark: boolean;
  isJa: boolean;
}> = ({ activeSubTab, onSelectSubTab, isDark, isJa }) => {
  const tabs: Array<{ id: 'home' | 'trending'; label: string }> = [
    { id: 'home', label: isJa ? 'ホーム' : 'Home' },
    { id: 'trending', label: isJa ? '話題・新着' : 'Trending & New' },
  ];

  return (
    <div
      className={`inline-flex items-center gap-1 rounded-full p-1 backdrop-blur-xl backdrop-saturate-180 border ${
        isDark
          ? 'bg-white/[0.06] border-white/[0.12] shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_8px_24px_-12px_rgba(0,0,0,0.45)]'
          : 'bg-slate-900/[0.05] border-slate-900/[0.08] shadow-[inset_0_1px_0_rgba(255,255,255,0.75),0_8px_20px_-12px_rgba(15,23,42,0.18)]'
      }`}
      role="tablist"
      aria-label={isJa ? 'ホームセクション' : 'Home sections'}
    >
      {tabs.map((tab) => {
        const active = activeSubTab === tab.id;
        return (
          <motion.button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={active}
            whileTap={{ scale: 0.94 }}
            transition={{ type: 'spring', stiffness: 560, damping: 32 }}
            onClick={() => onSelectSubTab(tab.id)}
            className={`relative px-4 py-1.5 rounded-full text-xs sm:text-sm font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              active
                ? isDark
                  ? 'text-white'
                  : 'text-slate-950'
                : isDark
                ? 'text-white/58 hover:text-white/90'
                : 'text-slate-600 hover:text-slate-950'
            }`}
          >
            {active && (
              <motion.span
                layoutId="music-home-subtab-pill"
                transition={{ type: 'spring', stiffness: 500, damping: 34, mass: 0.65 }}
                className={`absolute inset-0 rounded-full ${
                  isDark
                    ? 'bg-white/[0.16] shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_4px_12px_-4px_rgba(0,0,0,0.35)]'
                    : 'bg-white shadow-[0_3px_10px_-3px_rgba(15,23,42,0.18),inset_0_1px_0_rgba(255,255,255,0.9)]'
                }`}
              />
            )}
            <span className="relative z-10">{tab.label}</span>
          </motion.button>
        );
      })}
    </div>
  );
};

/* ============================================================================
   Home Tab: Blended 2-Column Track Mix (Discovery + Same Artist + Collab)
   ============================================================================ */
export interface MusicHomeMixedFeedProps {
  items: MixedHomeFeedItem[];
  isLoading: boolean;
  isDark: boolean;
  isJa: boolean;
  accentHex: string;
  currentTrackId?: string;
  isPlaying: boolean;
  favoriteTrackIds: Set<string>;
  onPlayTrack: (track: MonochromeTrack, context: MonochromeTrack[]) => void;
  onStartInfiniteRadio: () => void;
  onRefreshMix: () => void;
  onToggleFavorite: (track: MonochromeTrack) => void;
  onAddToQueue: (track: MonochromeTrack) => void;
}

export const MusicHomeMixedFeed: React.FC<MusicHomeMixedFeedProps> = ({
  items,
  isLoading,
  isDark,
  isJa,
  accentHex,
  currentTrackId,
  isPlaying,
  favoriteTrackIds,
  onPlayTrack,
  onStartInfiniteRadio,
  onRefreshMix,
  onToggleFavorite,
  onAddToQueue,
}) => {
  const accentFgHex = React.useMemo(() => {
    const clean = (accentHex || '#fa243c').trim().replace('#', '');
    const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
    if (!/^[0-9a-fA-F]{6}$/.test(full)) return '#ffffff';
    const lin = (v: number) => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    };
    const lum = 0.2126 * lin(parseInt(full.slice(0, 2), 16)) + 0.7152 * lin(parseInt(full.slice(2, 4), 16)) + 0.0722 * lin(parseInt(full.slice(4, 6), 16));
    return (lum + 0.05) / 0.055 >= 1.05 / (lum + 0.05) ? '#09090b' : '#ffffff';
  }, [accentHex]);
  const allTracks = React.useMemo(() => items.map((it) => it.track), [items]);

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl sm:text-3xl font-black tracking-tight">
            {isJa ? 'おすすめの曲' : 'Songs for You'}
          </h2>
          <p className="text-xs opacity-60 mt-1">
            {isJa
              ? '雰囲気の近い新曲・同じ歌手の曲・コラボ曲を自然にミックス'
              : 'Blended mix of similar new discoveries, same-artist tracks & collaborations'}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onStartInfiniteRadio}
            disabled={allTracks.length === 0}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold border transition cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0 ${
              isDark
                ? 'bg-white/[0.07] hover:bg-white/[0.13] border-white/12 text-white'
                : 'bg-slate-900/[0.05] hover:bg-slate-900/[0.1] border-slate-300/80 text-slate-900'
            }`}
          >
            <Radio size={14} />
            <span>{isJa ? '無限ラジオ' : 'Infinite Radio'}</span>
          </button>

          <button
            type="button"
            onClick={onRefreshMix}
            disabled={isLoading}
            title={isJa ? 'ミックスを更新' : 'Refresh mix'}
            aria-label={isJa ? 'ミックスを更新' : 'Refresh mix'}
            className={`w-9 h-9 rounded-xl border flex items-center justify-center transition cursor-pointer disabled:opacity-45 shrink-0 ${
              isDark
                ? 'bg-white/[0.07] hover:bg-white/[0.13] border-white/12 text-white'
                : 'bg-slate-900/[0.05] hover:bg-slate-900/[0.1] border-slate-300/80 text-slate-900'
            }`}
          >
            <RefreshCw size={15} className={isLoading ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      {isLoading && items.length === 0 ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-6 gap-y-2">
          {Array.from({ length: 12 }).map((_, idx) => (
            <div
              key={idx}
              className={`flex items-center gap-3 p-2 rounded-xl animate-pulse ${
                isDark ? 'bg-white/[0.03]' : 'bg-slate-200/50'
              }`}
            >
              <div className="w-12 h-12 rounded-lg bg-white/10 shrink-0" />
              <div className="flex-1 space-y-2">
                <div className="h-3.5 w-3/5 rounded bg-white/10" />
                <div className="h-2.5 w-2/5 rounded bg-white/10" />
              </div>
              <div className="h-3 w-10 rounded bg-white/10" />
            </div>
          ))}
        </div>
      ) : items.length === 0 ? (
        <div
          className={`rounded-2xl border border-dashed p-10 text-center space-y-3 ${
            isDark ? 'border-white/15 text-white/65' : 'border-slate-300 text-slate-600'
          }`}
        >
          <p className="text-sm font-medium">
            {isJa
              ? '楽曲を取得できませんでした。再読み込みをお試しください。'
              : 'Could not load tracks right now. Try refreshing.'}
          </p>
          <button
            type="button"
            onClick={onRefreshMix}
            style={{ backgroundColor: accentHex, color: accentFgHex }}
            className="music-alive-btn px-4 py-2 rounded-xl text-xs font-bold cursor-pointer"
          >
            {isJa ? '再読み込み' : 'Retry'}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-6 gap-y-1">
          {items.map((item) => {
            const tr = item.track;
            const isCurrent = currentTrackId === tr.id;
            const isFav = favoriteTrackIds.has(tr.id);

            return (
              <div
                key={tr.id}
                onClick={() => onPlayTrack(tr, allTracks)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onPlayTrack(tr, allTracks);
                  }
                }}
                className={`group flex items-center gap-3 px-2.5 py-2 rounded-xl transition cursor-pointer ${
                  isCurrent
                    ? isDark
                      ? 'bg-white/[0.1]'
                      : 'bg-slate-900/[0.08]'
                    : isDark
                    ? 'hover:bg-white/[0.06]'
                    : 'hover:bg-slate-900/[0.045]'
                }`}
              >
                {/* Artwork */}
                <div className="relative w-12 h-12 rounded-lg overflow-hidden bg-white/10 shrink-0 flex items-center justify-center">
                  {tr.artworkUrl ? (
                    <img
                      src={tr.artworkUrl}
                      alt={tr.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <Music size={18} className="opacity-45" />
                  )}
                  <div
                    className={`absolute inset-0 bg-black/50 flex items-center justify-center transition-opacity ${
                      isCurrent ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                    }`}
                  >
                    <RoundedPlayPauseIcon isPlaying={Boolean(isCurrent && isPlaying)} size={17} className="text-white" />
                  </div>
                </div>

                {/* Title & Clean Inline Metadata */}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      style={isCurrent ? { color: accentHex } : undefined}
                      className="text-sm font-semibold truncate"
                    >
                      {tr.title}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 text-xs opacity-60 truncate mt-0.5">
                    <span className="truncate">{tr.artist}</span>
                    {tr.year > 1950 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums shrink-0">{tr.year}</span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span className="truncate opacity-85">
                      {isJa ? item.captionJa : item.captionEn}
                    </span>
                  </div>
                </div>

                {/* Duration & Quick Actions */}
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-xs font-mono tabular-nums opacity-55 w-10 text-right">
                    {formatSec(tr.duration)}
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleFavorite(tr);
                    }}
                    title={isFav ? (isJa ? 'お気に入り解除' : 'Remove favorite') : isJa ? 'お気に入り' : 'Favorite'}
                    aria-label={isJa ? 'お気に入り' : 'Favorite'}
                    className={`w-8 h-8 rounded-full flex items-center justify-center transition cursor-pointer ${
                      isFav
                        ? 'text-rose-500 opacity-100'
                        : 'opacity-0 group-hover:opacity-75 hover:!opacity-100'
                    }`}
                  >
                    <Heart size={15} className={isFav ? 'fill-rose-500' : ''} />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onAddToQueue(tr);
                    }}
                    title={isJa ? '次に再生' : 'Add to queue'}
                    aria-label={isJa ? '次に再生' : 'Add to queue'}
                    className="w-8 h-8 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-75 hover:!opacity-100 transition cursor-pointer"
                  >
                    <ListPlus size={15} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};

/* ============================================================================
   Trending & New Tab: Category Artwork Cards + Featured New Releases
   ============================================================================ */
export interface MusicTrendingCategoriesViewProps {
  categories: MusicDiscoveryCategory[];
  categoryCache: Record<string, CategoryCacheEntry>;
  featuredAlbums: MusicAlbumCard[];
  favoriteAlbumIds: Set<string>;
  isDark: boolean;
  isJa: boolean;
  accentHex: string;
  onOpenCategory: (categoryId: string) => void;
  onOpenAlbum: (album: MusicAlbumCard) => void;
  onToggleFavoriteAlbum: (album: MusicAlbumCard) => void;
}

export const MusicTrendingCategoriesView: React.FC<MusicTrendingCategoriesViewProps> = ({
  categories,
  categoryCache,
  featuredAlbums,
  favoriteAlbumIds,
  isDark,
  isJa,
  onOpenCategory,
  onOpenAlbum,
  onToggleFavoriteAlbum,
}) => {
  return (
    <div className="space-y-9">
      {/* Category Cards Grid — Each Card Displays #1 Top Track Artwork */}
      <section className="space-y-4">
        <div className="flex items-end justify-between gap-3">
          <div>
            <h2 className="text-2xl sm:text-3xl font-black tracking-tight">
              {isJa ? 'カテゴリ' : 'Categories'}
            </h2>
            <p className="text-xs opacity-60 mt-1">
              {isJa
                ? '各カテゴリのトップ曲アートワークから気になるジャンルを選択（タップで横スライド）'
                : 'Explore genres — each card displays the #1 track artwork'}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5 sm:gap-4">
          {categories.map((cat) => {
            const entry = categoryCache[cat.id];
            const artworkUrl = entry?.topArtworkUrl;
            const topTitle = entry?.topTrackTitle;
            const isLoading = entry?.loading && !artworkUrl;

            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => onOpenCategory(cat.id)}
                className={`group relative aspect-[16/11] rounded-2xl overflow-hidden text-left border transition-transform duration-200 active:scale-[0.98] cursor-pointer ${
                  isDark
                    ? 'border-white/12 bg-white/[0.04]'
                    : 'border-slate-200 bg-slate-100 shadow-sm'
                }`}
              >
                {/* Background #1 Top Track Artwork or Curated Gradient Fallback */}
                <div
                  className={`absolute inset-0 bg-gradient-to-br ${cat.fallbackGradient} ${
                    isLoading ? 'animate-pulse' : ''
                  }`}
                />
                {artworkUrl && (
                  <img
                    src={artworkUrl}
                    alt={`${isJa ? cat.labelJa : cat.labelEn} top track artwork`}
                    referrerPolicy="no-referrer"
                    loading="lazy"
                    className="absolute inset-0 w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                )}

                {/* Measured high-contrast scrim for legibility over any album art */}
                <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/40 to-black/15" />

                {/* Card Content */}
                <div className="relative z-10 h-full p-3.5 sm:p-4 flex flex-col justify-between text-white">
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-[11px] font-medium text-white/75 truncate">
                      {isJa ? cat.subtitleJa : cat.subtitleEn}
                    </span>
                    <ChevronRight
                      size={16}
                      className="text-white/70 shrink-0 transition-transform duration-200 group-hover:translate-x-0.5"
                    />
                  </div>

                  <div className="min-w-0">
                    <div className="text-base sm:text-lg font-extrabold tracking-tight leading-tight truncate">
                      {isJa ? cat.labelJa : cat.labelEn}
                    </div>
                    {topTitle && (
                      <div className="text-[11px] text-white/75 truncate mt-1">
                        #1 · {topTitle}
                      </div>
                    )}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Featured New Releases */}
      {featuredAlbums.length > 0 && (
        <section className="space-y-4">
          <h2 className="text-xl sm:text-2xl font-black tracking-tight">
            {isJa ? '注目の新作' : 'Featured New Releases'}
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
            {featuredAlbums.slice(0, 10).map((al) => {
              const isFavAlbum = favoriteAlbumIds.has(al.id);
              return (
                <div
                  key={al.id}
                  onClick={() => onOpenAlbum(al)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onOpenAlbum(al);
                    }
                  }}
                  className={`group rounded-2xl border p-3 text-left transition cursor-pointer ${
                    isDark
                      ? 'border-white/10 bg-white/[0.03] hover:bg-white/[0.06]'
                      : 'border-slate-200 bg-white hover:bg-slate-50 shadow-sm'
                  }`}
                >
                  <div className="relative w-full aspect-square rounded-xl overflow-hidden bg-white/10 mb-2.5">
                    {al.artworkUrl ? (
                      <img
                        src={al.artworkUrl}
                        alt={al.title}
                        referrerPolicy="no-referrer"
                        loading="lazy"
                        className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center">
                        <Disc size={34} className="opacity-40" />
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleFavoriteAlbum(al);
                      }}
                      title={
                        isFavAlbum
                          ? isJa
                            ? 'アルバムのお気に入りを解除'
                            : 'Remove album from library'
                          : isJa
                          ? 'アルバムをライブラリに保存'
                          : 'Save album to library'
                      }
                      aria-label={isJa ? 'アルバムを保存' : 'Save album'}
                      className={`absolute top-2 right-2 w-8 h-8 rounded-full bg-black/55 backdrop-blur-md flex items-center justify-center transition cursor-pointer ${
                        isFavAlbum
                          ? 'opacity-100 text-rose-400'
                          : 'opacity-0 group-hover:opacity-100 text-white hover:bg-black/75'
                      }`}
                    >
                      <Heart size={14} className={isFavAlbum ? 'fill-rose-400' : ''} />
                    </button>
                    <div className="absolute bottom-2 right-2 w-9 h-9 rounded-full bg-white text-black shadow-lg flex items-center justify-center opacity-0 translate-y-1 group-hover:opacity-100 group-hover:translate-y-0 transition-[transform,opacity] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]">
                      <RoundedPlayPauseIcon isPlaying={false} size={17} className="text-zinc-950" />
                    </div>
                  </div>
                  <div className="text-xs font-bold truncate">{al.title}</div>
                  <div className="text-[11px] opacity-60 truncate mt-0.5">{al.artist}</div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};

/* ============================================================================
   Category Detail Slide-In View
   ============================================================================ */
export interface MusicCategoryDetailViewProps {
  category: MusicDiscoveryCategory;
  entry?: CategoryCacheEntry;
  isDark: boolean;
  isJa: boolean;
  accentHex: string;
  currentTrackId?: string;
  isPlaying: boolean;
  favoriteTrackIds: Set<string>;
  onPlayTrack: (track: MonochromeTrack, context: MonochromeTrack[]) => void;
  onPlayAll: (tracks: MonochromeTrack[], shuffle: boolean) => void;
  onToggleFavorite: (track: MonochromeTrack) => void;
  onAddToQueue: (track: MonochromeTrack) => void;
}

export const MusicCategoryDetailView: React.FC<MusicCategoryDetailViewProps> = ({
  category,
  entry,
  isDark,
  isJa,
  accentHex,
  currentTrackId,
  isPlaying,
  favoriteTrackIds,
  onPlayTrack,
  onPlayAll,
  onToggleFavorite,
  onAddToQueue,
}) => {
  const tracks = entry?.tracks || [];
  const isLoading = !entry || (entry.loading && tracks.length === 0);

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {/* Category Hero Header */}
      <div className="relative rounded-3xl overflow-hidden border border-white/12 p-5 sm:p-7">
        <div className={`absolute inset-0 bg-gradient-to-br ${category.fallbackGradient}`} />
        {entry?.topArtworkUrl && (
          <img
            src={entry.topArtworkUrl}
            alt={isJa ? category.labelJa : category.labelEn}
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover scale-110 blur-xl opacity-45"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/45 to-black/25" />

        <div className="relative z-10 flex flex-col sm:flex-row sm:items-end gap-5 text-white">
          <div className="w-28 h-28 sm:w-36 sm:h-36 rounded-2xl overflow-hidden shadow-2xl border border-white/15 bg-black/30 shrink-0 flex items-center justify-center">
            {entry?.topArtworkUrl ? (
              <img
                src={entry.topArtworkUrl}
                alt={entry.topTrackTitle || category.labelEn}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            ) : (
              <Music size={36} className="opacity-50" />
            )}
          </div>

          <div className="min-w-0 flex-1 space-y-2">
            <div className="text-xs text-white/70">
              {isJa ? '話題・新着カテゴリ' : 'Trending Category'} ·{' '}
              <span className="font-mono tabular-nums">
                {isJa ? `${tracks.length} 曲` : `${tracks.length} tracks`}
              </span>
            </div>
            <h2 className="text-3xl sm:text-4xl font-black tracking-tight">
              {isJa ? category.labelJa : category.labelEn}
            </h2>
            <p className="text-xs sm:text-sm text-white/75">
              {isJa ? category.subtitleJa : category.subtitleEn}
              {' · '}
              <span className="opacity-75">
                {isJa ? '右スワイプで前のページへ戻る' : 'Swipe right to go back'}
              </span>
            </p>

            <div className="flex flex-wrap items-center gap-2 pt-2">
              <button
                type="button"
                disabled={tracks.length === 0}
                onClick={() => onPlayAll(tracks, false)}
                style={{ backgroundColor: accentHex, color: 'var(--music-accent-fg, #ffffff)' }}
                className="music-alive-btn music-transport-press inline-flex items-center gap-2 px-5 py-2.5 rounded-full text-xs font-bold shadow-lg hover:brightness-110 cursor-pointer disabled:opacity-40"
              >
                <RoundedPlayPauseIcon isPlaying={false} size={15} />
                <span>{isJa ? 'すべて再生' : 'Play All'}</span>
              </button>
              <button
                type="button"
                disabled={tracks.length === 0}
                onClick={() => onPlayAll(tracks, true)}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full text-xs font-bold bg-white/15 hover:bg-white/25 text-white backdrop-blur-md transition cursor-pointer disabled:opacity-40"
              >
                <Shuffle size={14} />
                <span>{isJa ? 'シャッフル' : 'Shuffle'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Category Track List */}
      {isLoading ? (
        <div className="space-y-2">
          {Array.from({ length: 8 }).map((_, idx) => (
            <div
              key={idx}
              className={`h-16 rounded-xl animate-pulse ${
                isDark ? 'bg-white/[0.04]' : 'bg-slate-200/70'
              }`}
            />
          ))}
        </div>
      ) : tracks.length === 0 ? (
        <div
          className={`rounded-2xl border border-dashed p-10 text-center text-sm opacity-65 ${
            isDark ? 'border-white/15' : 'border-slate-300'
          }`}
        >
          {isJa ? 'このカテゴリの楽曲を読み込めませんでした。' : 'No tracks found for this category.'}
        </div>
      ) : (
        <div className="space-y-1">
          {tracks.map((tr, index) => {
            const isCurrent = currentTrackId === tr.id;
            const isFav = favoriteTrackIds.has(tr.id);
            return (
              <div
                key={tr.id}
                onClick={() => onPlayTrack(tr, tracks)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onPlayTrack(tr, tracks);
                  }
                }}
                className={`group flex items-center gap-3 px-3 py-2.5 rounded-xl transition cursor-pointer ${
                  isCurrent
                    ? isDark
                      ? 'bg-white/[0.1]'
                      : 'bg-slate-900/[0.08]'
                    : isDark
                    ? 'hover:bg-white/[0.06]'
                    : 'hover:bg-slate-900/[0.04]'
                }`}
              >
                <span className="w-6 text-xs font-mono tabular-nums opacity-45 text-right shrink-0">
                  {index + 1}
                </span>
                <div className="relative w-11 h-11 rounded-lg overflow-hidden bg-white/10 shrink-0 flex items-center justify-center">
                  {tr.artworkUrl ? (
                    <img
                      src={tr.artworkUrl}
                      alt={tr.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <Music size={16} className="opacity-45" />
                  )}
                  <div
                    className={`absolute inset-0 bg-black/50 flex items-center justify-center transition-opacity ${
                      isCurrent ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                    }`}
                  >
                    <RoundedPlayPauseIcon isPlaying={Boolean(isCurrent && isPlaying)} size={16} className="text-white" />
                  </div>
                </div>
                <div className="min-w-0 flex-1">
                  <div
                    style={isCurrent ? { color: accentHex } : undefined}
                    className="text-sm font-semibold truncate"
                  >
                    {tr.title}
                  </div>
                  <div className="text-xs opacity-60 truncate mt-0.5">
                    {tr.artist}
                    {tr.year > 1950 ? ` · ${tr.year}` : ''}
                  </div>
                </div>
                <span className="text-xs font-mono tabular-nums opacity-55 shrink-0">
                  {formatSec(tr.duration)}
                </span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleFavorite(tr);
                  }}
                  aria-label={isJa ? 'お気に入り' : 'Favorite'}
                  className={`w-8 h-8 rounded-full flex items-center justify-center transition cursor-pointer ${
                    isFav ? 'text-rose-500' : 'opacity-0 group-hover:opacity-75 hover:!opacity-100'
                  }`}
                >
                  <Heart size={15} className={isFav ? 'fill-rose-500' : ''} />
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onAddToQueue(tr);
                  }}
                  aria-label={isJa ? '次に再生' : 'Add to queue'}
                  className="w-8 h-8 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-75 hover:!opacity-100 transition cursor-pointer"
                >
                  <ListPlus size={15} />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
