import React, { useMemo, useRef, useState } from 'react';
import {
  Ban,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Disc,
  Download,
  ExternalLink,
  Globe,
  Heart,
  Image as ImageIcon,
  Info,
  Link2,
  ListMusic,
  ListPlus,
  Loader2,
  Mic,
  MoreHorizontal,
  Music2,
  Pin,
  Plus,
  Radio,
  Share2,
  Shuffle,
  Sliders,
  User,
} from 'lucide-react';
import {
  ArtistDetailData,
  ArtistOfficialLink,
  MonochromeTrack,
  MusicAlbumCard,
  deriveTrackQualityTier,
} from '../proxyService';
import { LiquidMenuEntry, MusicLiquidMenu } from './MusicLiquidMenu';
import { RoundedPlayPauseIcon } from './MusicTransportIcons';

export function formatTrackDuration(sec?: number): string {
  if (!sec || !Number.isFinite(sec) || sec <= 0) return '—:—';
  const rounded = Math.round(sec);
  const m = Math.floor(rounded / 60);
  const s = rounded % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function formatTotalMinutes(tracks: MonochromeTrack[], isJa: boolean): string {
  const totalSec = tracks.reduce((acc, t) => acc + (t.duration && t.duration > 0 ? t.duration : 0), 0);
  if (totalSec <= 0) return '';
  const mins = Math.max(1, Math.round(totalSec / 60));
  return isJa ? `約 ${mins} 分` : `~${mins} min`;
}

export function splitTrackArtists(artist: string): string[] {
  if (!artist) return [];
  return artist
    .split(/\s*(?:,|、|&|feat\.|ft\.|×|\/)\s*/i)
    .map((s) => s.trim())
    .filter(Boolean);
}

const PlayingEqBars: React.FC<{ isDark: boolean }> = ({ isDark }) => (
  <span className="inline-flex items-end gap-[2px] h-3.5 w-3.5 justify-center shrink-0" aria-hidden="true">
    <span className={`w-[2.5px] rounded-full animate-pulse h-2.5 ${isDark ? 'bg-white' : 'bg-slate-900'}`} />
    <span className={`w-[2.5px] rounded-full animate-bounce h-3.5 ${isDark ? 'bg-white' : 'bg-slate-900'}`} />
    <span className={`w-[2.5px] rounded-full animate-pulse h-2 ${isDark ? 'bg-white' : 'bg-slate-900'}`} />
  </span>
);

const QualityChip: React.FC<{ tier?: string; isDark: boolean }> = ({ tier, isDark }) => {
  const label = !tier ? 'FLAC' : tier === 'ULTRA HD' ? 'HI-RES' : tier === 'HD' ? 'FLAC' : tier;
  return (
    <span
      className={`inline-flex items-center px-1.5 py-[1px] rounded text-[9.5px] font-bold tracking-wide uppercase shrink-0 ${
        isDark ? 'bg-white/[0.12] text-white/75' : 'bg-slate-900/[0.08] text-slate-700'
      }`}
    >
      {label}
    </span>
  );
};

interface MenuAnchorState {
  rect: { left: number; top: number; right: number; bottom: number; width: number; height: number };
  items: LiquidMenuEntry[];
  ariaLabel: string;
}

function getButtonRect(e: React.MouseEvent<HTMLElement>) {
  const r = e.currentTarget.getBoundingClientRect();
  return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
}

export interface TrackMenuHandlers {
  isJa: boolean;
  isFavorite: boolean;
  isBlockedTrack?: boolean;
  onStartRadio: (track: MonochromeTrack) => void;
  onPlayNext: (track: MonochromeTrack) => void;
  onAddToQueue: (track: MonochromeTrack) => void;
  onAddToPlaylist: (track: MonochromeTrack) => void;
  onToggleFavorite: (track: MonochromeTrack) => void;
  onOpenArtist: (artistName: string) => void;
  onOpenAlbum: (track: MonochromeTrack) => void;
  onDownload: (track: MonochromeTrack) => void;
  onSelectSource?: (source: 'tidal-auto' | 'tidal-strict' | 'official-piped') => void;
  activeSource?: string;
  onCopyLink: (track: MonochromeTrack) => void;
  onShare: (track: MonochromeTrack) => void;
  onOpenNewTab: (track: MonochromeTrack) => void;
  onShowInfo: (track: MonochromeTrack) => void;
  onChangeCover: (track: MonochromeTrack) => void;
  onBlockTrack: (track: MonochromeTrack) => void;
  onBlockAlbum: (track: MonochromeTrack) => void;
  onBlockArtist: (artistName: string) => void;
}

export function buildTrackLiquidMenuItems(track: MonochromeTrack, h: TrackMenuHandlers): LiquidMenuEntry[] {
  const artists = splitTrackArtists(track.artist);
  const items: LiquidMenuEntry[] = [
    {
      type: 'item',
      id: 'radio',
      label: h.isJa ? '無限ラジオを開始' : 'Start Infinite Radio',
      icon: <Radio size={15} />,
      onClick: () => h.onStartRadio(track),
    },
    { type: 'divider', id: 'd1' },
    {
      type: 'item',
      id: 'play-next',
      label: h.isJa ? '次に再生' : 'Play Next',
      icon: <ListPlus size={15} />,
      onClick: () => h.onPlayNext(track),
    },
    {
      type: 'item',
      id: 'add-queue',
      label: h.isJa ? 'キューに追加' : 'Add to Queue',
      icon: <ListMusic size={15} />,
      onClick: () => h.onAddToQueue(track),
    },
    {
      type: 'item',
      id: 'add-playlist',
      label: h.isJa ? 'プレイリストに追加' : 'Add to Playlist',
      icon: <Plus size={15} />,
      onClick: () => h.onAddToPlaylist(track),
    },
    {
      type: 'item',
      id: 'favorite',
      label: h.isFavorite
        ? h.isJa
          ? 'お気に入りから削除'
          : 'Remove Favorite'
        : h.isJa
        ? 'お気に入りに追加'
        : 'Add to Favorites',
      icon: <Heart size={15} className={h.isFavorite ? 'fill-rose-500 text-rose-500' : ''} />,
      onClick: () => h.onToggleFavorite(track),
    },
    { type: 'divider', id: 'd2' },
    {
      type: 'header',
      id: 'hdr-artist',
      label: h.isJa ? 'アーティスト' : 'Artists',
    },
    ...(artists.length > 0 ? artists : [track.artist || 'Unknown']).map((aName, idx) => ({
      type: 'item' as const,
      id: `artist-${idx}`,
      label: aName,
      icon: <User size={14} />,
      onClick: () => h.onOpenArtist(aName),
    })),
    {
      type: 'item',
      id: 'go-album',
      label: h.isJa ? 'アルバムへ移動' : 'Go to Album',
      icon: <Disc size={15} />,
      onClick: () => h.onOpenAlbum(track),
    },
    { type: 'divider', id: 'd3' },
    {
      type: 'item',
      id: 'download',
      label: h.isJa ? 'ダウンロード' : 'Download',
      icon: <Download size={15} />,
      onClick: () => h.onDownload(track),
    },
    {
      type: 'item',
      id: 'download-offline',
      label: h.isJa ? 'オフライン用にダウンロード' : 'Download for Offline',
      icon: <Download size={15} />,
      onClick: () => h.onDownload(track),
    },
    {
      type: 'item',
      id: 'source-sub',
      label: h.isJa ? '音源' : 'Audio Source',
      icon: <Sliders size={15} />,
      submenu: [
        {
          type: 'item',
          id: 'src-auto',
          label: h.isJa ? '自動（推奨・高成功率）' : 'Auto (Recommended)',
          active: !h.activeSource || h.activeSource === 'tidal-auto',
          onClick: () => h.onSelectSource?.('tidal-auto'),
        },
        {
          type: 'item',
          id: 'src-tidal',
          label: h.isJa ? 'カスタム Tidal 専用' : 'Custom Tidal Only',
          active: h.activeSource === 'tidal-strict',
          onClick: () => h.onSelectSource?.('tidal-strict'),
        },
        {
          type: 'item',
          id: 'src-piped',
          label: 'Piped / Invidious',
          active: h.activeSource === 'official-piped',
          onClick: () => h.onSelectSource?.('official-piped'),
        },
      ],
    },
    { type: 'divider', id: 'd4' },
    {
      type: 'item',
      id: 'copy-link',
      label: h.isJa ? 'リンクをコピー' : 'Copy Link',
      icon: <Copy size={15} />,
      onClick: () => h.onCopyLink(track),
    },
    {
      type: 'item',
      id: 'share',
      label: h.isJa ? '共有' : 'Share',
      icon: <Share2 size={15} />,
      onClick: () => h.onShare(track),
    },
    {
      type: 'item',
      id: 'open-new-tab',
      label: h.isJa ? '新しいタブで開く' : 'Open in New Tab',
      icon: <ExternalLink size={15} />,
      onClick: () => h.onOpenNewTab(track),
    },
    { type: 'divider', id: 'd5' },
    {
      type: 'item',
      id: 'info',
      label: h.isJa ? '曲の情報' : 'Track Info',
      icon: <Info size={15} />,
      onClick: () => h.onShowInfo(track),
    },
    {
      type: 'item',
      id: 'change-cover',
      label: h.isJa ? 'カバーを変更' : 'Change Cover Art',
      icon: <ImageIcon size={15} />,
      onClick: () => h.onChangeCover(track),
    },
    { type: 'divider', id: 'd6' },
    {
      type: 'item',
      id: 'block-track',
      label: h.isJa ? '曲をブロック' : 'Block Track',
      icon: <Ban size={15} />,
      danger: true,
      onClick: () => h.onBlockTrack(track),
    },
    {
      type: 'item',
      id: 'block-album',
      label: h.isJa ? 'アルバムをブロック' : 'Block Album',
      icon: <Ban size={15} />,
      danger: true,
      onClick: () => h.onBlockAlbum(track),
    },
    {
      type: 'item',
      id: 'block-artist',
      label: h.isJa ? 'アーティストをブロック' : 'Block Artist',
      icon: <Ban size={15} />,
      danger: true,
      onClick: () => h.onBlockArtist(artists[0] || track.artist),
    },
  ];
  return items;
}

const HorizontalCarousel: React.FC<{
  title: string;
  isDark: boolean;
  children: React.ReactNode;
}> = ({ title, isDark, children }) => {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const scrollBy = (delta: number) => {
    scrollRef.current?.scrollBy({ left: delta, behavior: 'smooth' });
  };
  return (
    <section className="space-y-3.5">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-xl font-extrabold tracking-tight">{title}</h3>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => scrollBy(-420)}
            aria-label="Scroll left"
            className={`w-8 h-8 rounded-full border flex items-center justify-center transition cursor-pointer ${
              isDark
                ? 'bg-white/[0.06] hover:bg-white/[0.14] border-white/[0.12] text-white'
                : 'bg-white/80 hover:bg-white border-slate-900/[0.1] text-slate-900'
            }`}
          >
            <ChevronLeft size={16} />
          </button>
          <button
            type="button"
            onClick={() => scrollBy(420)}
            aria-label="Scroll right"
            className={`w-8 h-8 rounded-full border flex items-center justify-center transition cursor-pointer ${
              isDark
                ? 'bg-white/[0.06] hover:bg-white/[0.14] border-white/[0.12] text-white'
                : 'bg-white/80 hover:bg-white border-slate-900/[0.1] text-slate-900'
            }`}
          >
            <ChevronRight size={16} />
          </button>
        </div>
      </div>
      <div ref={scrollRef} className="flex gap-4 overflow-x-auto pb-2 scroll-smooth">
        {children}
      </div>
    </section>
  );
};

// ============================================================================
// 1. ARTIST DETAIL PAGE
// ============================================================================
export interface MusicArtistDetailPageProps {
  artist: ArtistDetailData | null;
  loading: boolean;
  isDark: boolean;
  isJa: boolean;
  liteMode: boolean;
  isFollowing: boolean;
  isPinned?: boolean;
  currentTrackId?: string;
  isPlaying: boolean;
  resolveArtwork?: (track: MonochromeTrack) => string | undefined;
  buildTrackMenu: (track: MonochromeTrack) => LiquidMenuEntry[];
  onPlayTrack: (track: MonochromeTrack, queue: MonochromeTrack[]) => void;
  onStartRadio: () => void;
  onShuffle: () => void;
  onDownloadArtist: () => void;
  onToggleFollow: () => void;
  onTogglePinArtist?: () => void;
  onCopyArtistLink: () => void;
  onOpenArtistNewTab: () => void;
  onBlockArtist: (artistName: string) => void;
  onOpenAlbum: (album: MusicAlbumCard) => void;
  onOpenTrack: (track: MonochromeTrack) => void;
  onOpenArtist: (artistName: string) => void;
}

function renderLinkBadgeText(link: ArtistOfficialLink): string {
  const map: Record<string, string> = {
    youtube: 'YT',
    x: 'X',
    instagram: 'IG',
    facebook: 'FB',
    tiktok: 'TT',
    spotify: 'SP',
    'apple-music': 'AM',
    deezer: 'DZ',
    soundcloud: 'SC',
    vk: 'VK',
    amazon: 'AZ',
    qobuz: 'QB',
    bandsintown: 'BT',
    songkick: 'SK',
    lastfm: 'FM',
    discogs: 'DC',
    website: 'WEB',
  };
  return map[link.key] || link.label.slice(0, 2).toUpperCase();
}

export const MusicArtistDetailPage: React.FC<MusicArtistDetailPageProps> = ({
  artist,
  loading,
  isDark,
  isJa,
  liteMode,
  isFollowing,
  isPinned = false,
  currentTrackId,
  isPlaying,
  resolveArtwork,
  buildTrackMenu,
  onPlayTrack,
  onStartRadio,
  onShuffle,
  onDownloadArtist,
  onToggleFollow,
  onTogglePinArtist,
  onCopyArtistLink,
  onOpenArtistNewTab,
  onBlockArtist,
  onOpenAlbum,
  onOpenTrack,
  onOpenArtist,
}) => {
  const [bioExpanded, setBioExpanded] = useState(false);
  const [showAllTracks, setShowAllTracks] = useState(false);
  const [menuAnchor, setMenuAnchor] = useState<MenuAnchorState | null>(null);

  if (loading) {
    return (
      <div className="max-w-6xl mx-auto py-20 flex items-center justify-center gap-3 opacity-70">
        <Loader2 size={20} className="animate-spin" />
        <span className="text-sm font-semibold">
          {isJa ? 'アーティスト情報を読み込み中...' : 'Loading artist profile...'}
        </span>
      </div>
    );
  }
  if (!artist) return null;

  const officialLinks = artist.officialLinks || [];
  const primaryLinks = officialLinks.slice(0, 7);
  const overflowLinks = officialLinks.slice(7);
  const similarArtists = artist.similarArtists || [];
  const visibleTracks = showAllTracks ? artist.topTracks : artist.topTracks.slice(0, 10);

  const openArtistMenu = (e: React.MouseEvent<HTMLElement>) => {
    e.stopPropagation();
    const items: LiquidMenuEntry[] = [
      {
        type: 'item',
        id: 'save-lib',
        label: isFollowing
          ? isJa
            ? 'ライブラリから削除'
            : 'Remove from Library'
          : isJa
          ? 'ライブラリに保存'
          : 'Save to Library',
        icon: isFollowing ? <Check size={15} /> : <Heart size={15} />,
        onClick: onToggleFollow,
      },
      {
        type: 'item',
        id: 'pin-sidebar',
        label: isPinned
          ? isJa
            ? 'サイドバーからピン解除'
            : 'Unpin from Sidebar'
          : isJa
          ? 'サイドバーにピン留め'
          : 'Pin to Sidebar',
        icon: <Pin size={15} />,
        onClick: () => onTogglePinArtist?.(),
      },
      {
        type: 'item',
        id: 'copy-link',
        label: isJa ? 'リンクをコピー' : 'Copy Link',
        icon: <Link2 size={15} />,
        onClick: onCopyArtistLink,
      },
      {
        type: 'item',
        id: 'new-tab',
        label: isJa ? '新しいタブで開く' : 'Open in New Tab',
        icon: <ExternalLink size={15} />,
        onClick: onOpenArtistNewTab,
      },
      { type: 'divider', id: 'div-block' },
      {
        type: 'item',
        id: 'block',
        label: isJa ? 'アーティストをブロック' : 'Block Artist',
        icon: <Ban size={15} />,
        danger: true,
        onClick: () => onBlockArtist(artist.name),
      },
    ];
    setMenuAnchor({ rect: getButtonRect(e), items, ariaLabel: artist.name });
  };

  const openLinksOverflowMenu = (e: React.MouseEvent<HTMLElement>) => {
    e.stopPropagation();
    const items: LiquidMenuEntry[] = overflowLinks.map((lnk) => ({
      type: 'item',
      id: `lnk-${lnk.key}`,
      label: lnk.label,
      icon: lnk.key === 'website' ? <Globe size={14} /> : <ExternalLink size={14} />,
      href: lnk.url,
      external: true,
    }));
    setMenuAnchor({
      rect: getButtonRect(e),
      items,
      ariaLabel: isJa ? '公式外部リンク' : 'Official Links',
    });
  };

  return (
    <div className="os-fps-layer music-glass-row-enter max-w-6xl mx-auto space-y-9 pb-12">
      {/* FULL-BLEED BLURRED HERO */}
      <section className="relative rounded-3xl overflow-hidden -mx-1 sm:mx-0">
        {(artist.bannerUrl || artist.avatarUrl) && (
          <img
            src={artist.bannerUrl || artist.avatarUrl}
            alt=""
            aria-hidden="true"
            className="absolute inset-0 w-full h-full object-cover scale-110 blur-2xl opacity-45"
          />
        )}
        <div
          aria-hidden="true"
          className={`absolute inset-0 ${
            isDark
              ? 'bg-gradient-to-b from-black/35 via-black/62 to-[#09090d]'
              : 'bg-gradient-to-b from-white/45 via-white/75 to-[#f5f6f8]'
          }`}
        />

        <div className="relative z-10 p-6 sm:p-9 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end gap-6 sm:gap-8">
            <div className="w-32 h-32 sm:w-44 sm:h-44 rounded-full overflow-hidden shrink-0 shadow-2xl ring-2 ring-white/20 bg-black/30">
              {artist.avatarUrl ? (
                <img
                  src={artist.avatarUrl}
                  alt={artist.name}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center opacity-50">
                  <User size={56} />
                </div>
              )}
            </div>

            <div className="min-w-0 flex-1 space-y-2.5">
              <div className={`text-xs font-semibold tracking-wider uppercase ${isDark ? 'text-white/65' : 'text-slate-600'}`}>
                {isJa ? 'アーティスト' : 'Artist'}
              </div>
              <h1 className="text-4xl sm:text-6xl font-black tracking-tight leading-none truncate">
                {artist.name}
              </h1>
              {artist.bio && (
                <p className={`text-xs sm:text-[13px] leading-relaxed max-w-2xl ${isDark ? 'text-white/72' : 'text-slate-700'}`}>
                  {bioExpanded || artist.bio.length <= 130 ? artist.bio : `${artist.bio.slice(0, 130)}…`}
                  {artist.bio.length > 130 && (
                    <button
                      type="button"
                      onClick={() => setBioExpanded((v) => !v)}
                      className={`ml-1.5 font-bold underline underline-offset-2 cursor-pointer ${
                        isDark ? 'text-white hover:text-white/80' : 'text-slate-900'
                      }`}
                    >
                      {bioExpanded ? (isJa ? '閉じる' : 'Less') : isJa ? '続きを読む' : 'Read more'}
                    </button>
                  )}
                </p>
              )}
              <div className={`text-xs font-medium ${isDark ? 'text-white/55' : 'text-slate-500'}`}>
                {artist.genre}
              </div>
            </div>
          </div>

          {/* Action Row */}
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={onStartRadio}
              disabled={artist.topTracks.length === 0}
              className={`inline-flex items-center gap-2 px-6 py-2.5 rounded-full text-sm font-bold transition shadow-lg cursor-pointer disabled:opacity-40 ${
                isDark ? 'bg-white text-zinc-950 hover:bg-white/90' : 'bg-slate-900 text-white hover:bg-slate-800'
              }`}
            >
              <Radio size={16} />
              <span>{isJa ? 'ラジオ' : 'Radio'}</span>
            </button>

            <button
              type="button"
              onClick={onShuffle}
              disabled={artist.topTracks.length === 0}
              aria-label={isJa ? 'シャッフル' : 'Shuffle'}
              className={`w-10 h-10 rounded-full border flex items-center justify-center transition cursor-pointer disabled:opacity-40 ${
                isDark
                  ? 'bg-white/[0.08] hover:bg-white/[0.16] border-white/[0.14] text-white'
                  : 'bg-white/75 hover:bg-white border-slate-900/[0.1] text-slate-900'
              }`}
            >
              <Shuffle size={16} />
            </button>

            <button
              type="button"
              onClick={onDownloadArtist}
              aria-label={isJa ? 'ダウンロード' : 'Download'}
              className={`w-10 h-10 rounded-full border flex items-center justify-center transition cursor-pointer ${
                isDark
                  ? 'bg-white/[0.08] hover:bg-white/[0.16] border-white/[0.14] text-white'
                  : 'bg-white/75 hover:bg-white border-slate-900/[0.1] text-slate-900'
              }`}
            >
              <Download size={16} />
            </button>

            <button
              type="button"
              onClick={onToggleFollow}
              aria-label={isFollowing ? (isJa ? 'お気に入り解除' : 'Unfollow') : isJa ? 'お気に入り' : 'Follow'}
              className={`w-10 h-10 rounded-full border flex items-center justify-center transition cursor-pointer ${
                isFollowing
                  ? 'bg-rose-500/20 border-rose-400/50 text-rose-400'
                  : isDark
                  ? 'bg-white/[0.08] hover:bg-white/[0.16] border-white/[0.14] text-white'
                  : 'bg-white/75 hover:bg-white border-slate-900/[0.1] text-slate-900'
              }`}
            >
              <Heart size={16} className={isFollowing ? 'fill-current' : ''} />
            </button>

            <button
              type="button"
              onClick={openArtistMenu}
              aria-label={isJa ? 'その他の操作' : 'More options'}
              className={`w-10 h-10 rounded-full border flex items-center justify-center transition cursor-pointer ${
                isDark
                  ? 'bg-white/[0.08] hover:bg-white/[0.16] border-white/[0.14] text-white'
                  : 'bg-white/75 hover:bg-white border-slate-900/[0.1] text-slate-900'
              }`}
            >
              <MoreHorizontal size={18} />
            </button>
          </div>

          {/* Official Links Row (STRICTLY MusicBrainz-verified real URLs only) */}
          {officialLinks.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {primaryLinks.map((lnk) => (
                <a
                  key={lnk.key}
                  href={lnk.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={lnk.label}
                  aria-label={lnk.label}
                  className={`h-8 px-2.5 rounded-full border inline-flex items-center gap-1.5 text-[11px] font-semibold transition ${
                    isDark
                      ? 'bg-white/[0.06] hover:bg-white/[0.14] border-white/[0.12] text-white/80 hover:text-white'
                      : 'bg-white/75 hover:bg-white border-slate-900/[0.1] text-slate-700 hover:text-slate-950'
                  }`}
                >
                  <span className="font-mono text-[10px] font-bold opacity-80">
                    {renderLinkBadgeText(lnk)}
                  </span>
                  <span>{lnk.label}</span>
                </a>
              ))}
              {overflowLinks.length > 0 && (
                <button
                  type="button"
                  onClick={openLinksOverflowMenu}
                  aria-label={isJa ? 'その他の公式リンク' : 'More official links'}
                  className={`w-8 h-8 rounded-full border flex items-center justify-center transition cursor-pointer ${
                    isDark
                      ? 'bg-white/[0.06] hover:bg-white/[0.14] border-white/[0.12] text-white/80'
                      : 'bg-white/75 hover:bg-white border-slate-900/[0.1] text-slate-700'
                  }`}
                >
                  <MoreHorizontal size={15} />
                </button>
              )}
            </div>
          )}
        </div>
      </section>

      {/* POPULAR TRACKS: 2-Column Compact Grid */}
      {artist.topTracks.length > 0 && (
        <section className="space-y-3.5">
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-xl font-extrabold tracking-tight">{isJa ? '人気の曲' : 'Popular Tracks'}</h3>
            {artist.topTracks.length > 10 && (
              <button
                type="button"
                onClick={() => setShowAllTracks((v) => !v)}
                className={`text-xs font-semibold px-3 py-1.5 rounded-full transition cursor-pointer ${
                  isDark ? 'text-white/65 hover:text-white hover:bg-white/[0.08]' : 'text-slate-600 hover:text-slate-950 hover:bg-slate-900/[0.06]'
                }`}
              >
                {showAllTracks ? (isJa ? '閉じる' : 'Show less') : isJa ? 'もっと見る' : 'Show more'}
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-1.5">
            {visibleTracks.map((tr) => {
              const art = resolveArtwork ? resolveArtwork(tr) : tr.artworkUrl;
              const isCurrent = tr.id === currentTrackId;
              const tier = deriveTrackQualityTier(tr).shortBadge;
              return (
                <div
                  key={tr.id}
                  onClick={() => onPlayTrack(tr, artist.topTracks)}
                  className={`group flex items-center gap-3 px-2.5 py-2 rounded-xl cursor-pointer transition-colors ${
                    isCurrent
                      ? isDark
                        ? 'bg-white/[0.11]'
                        : 'bg-slate-900/[0.08]'
                      : isDark
                      ? 'hover:bg-white/[0.06]'
                      : 'hover:bg-slate-900/[0.04]'
                  }`}
                >
                  <div className="relative w-11 h-11 rounded-lg overflow-hidden shrink-0 bg-black/25">
                    {art ? (
                      <img src={art} alt={tr.title} className="w-full h-full object-cover" loading="lazy" />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center opacity-45">
                        <Music2 size={16} />
                      </div>
                    )}
                    <div
                      className={`absolute inset-0 bg-black/45 flex items-center justify-center text-white transition-opacity ${
                        isCurrent && isPlaying ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                      }`}
                    >
                      {isCurrent && isPlaying ? <PlayingEqBars isDark /> : <RoundedPlayPauseIcon isPlaying={false} size={16} />}
                    </div>
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenTrack(tr);
                        }}
                        className="text-[13.5px] font-semibold truncate hover:underline text-left cursor-pointer"
                      >
                        {tr.title}
                      </button>
                      <QualityChip tier={tier} isDark={isDark} />
                    </div>
                    <div className={`text-[11.5px] truncate mt-0.5 ${isDark ? 'text-white/52' : 'text-slate-500'}`}>
                      {tr.artist}
                      {tr.year ? ` · ${tr.year}` : ''}
                    </div>
                  </div>

                  <span className={`text-[11.5px] font-mono tabular-nums shrink-0 ${isDark ? 'text-white/48' : 'text-slate-500'}`}>
                    {formatTrackDuration(tr.duration)}
                  </span>
                  <button
                    type="button"
                    aria-label={isJa ? 'メニュー' : 'Menu'}
                    onClick={(e) => {
                      e.stopPropagation();
                      setMenuAnchor({
                        rect: getButtonRect(e),
                        items: buildTrackMenu(tr),
                        ariaLabel: tr.title,
                      });
                    }}
                    className={`w-8 h-8 rounded-full flex items-center justify-center opacity-70 group-hover:opacity-100 transition cursor-pointer shrink-0 ${
                      isDark ? 'hover:bg-white/[0.12]' : 'hover:bg-slate-900/[0.08]'
                    }`}
                  >
                    <MoreHorizontal size={16} />
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* ALBUMS CAROUSEL */}
      {artist.albums.length > 0 && (
        <HorizontalCarousel title={isJa ? 'アルバム' : 'Albums'} isDark={isDark}>
          {artist.albums.map((al) => (
            <div
              key={al.id}
              onClick={() => onOpenAlbum(al)}
              className={`w-44 sm:w-48 shrink-0 rounded-2xl p-2.5 cursor-pointer group transition-colors ${
                isDark ? 'hover:bg-white/[0.06]' : 'hover:bg-slate-900/[0.05]'
              }`}
            >
              <div className="relative aspect-square w-full rounded-xl overflow-hidden bg-black/25 mb-2.5">
                {al.artworkUrl ? (
                  <img
                    src={al.artworkUrl}
                    alt={al.title}
                    className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                    loading="lazy"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center opacity-40">
                    <Disc size={36} />
                  </div>
                )}
                <button
                  type="button"
                  aria-label={isJa ? 'アルバムを開く' : 'Play album'}
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenAlbum(al);
                  }}
                  className="music-transport-press absolute bottom-2.5 right-2.5 w-10 h-10 rounded-full bg-white text-zinc-950 shadow-xl flex items-center justify-center opacity-0 translate-y-1 group-hover:opacity-100 group-hover:translate-y-0 transition-all cursor-pointer"
                >
                  <RoundedPlayPauseIcon isPlaying={false} size={18} />
                </button>
              </div>
              <div className="text-[13.5px] font-bold truncate">{al.title}</div>
              <div className={`text-[11.5px] font-mono tabular-nums mt-0.5 ${isDark ? 'text-white/50' : 'text-slate-500'}`}>
                {al.year}
              </div>
            </div>
          ))}
        </HorizontalCarousel>
      )}

      {/* EPs & SINGLES CAROUSEL */}
      {artist.singles.length > 0 && (
        <HorizontalCarousel title={isJa ? 'EP・シングル' : 'EPs & Singles'} isDark={isDark}>
          {artist.singles.map((al) => (
            <div
              key={al.id}
              onClick={() => onOpenAlbum(al)}
              className={`w-44 sm:w-48 shrink-0 rounded-2xl p-2.5 cursor-pointer group transition-colors ${
                isDark ? 'hover:bg-white/[0.06]' : 'hover:bg-slate-900/[0.05]'
              }`}
            >
              <div className="relative aspect-square w-full rounded-xl overflow-hidden bg-black/25 mb-2.5">
                {al.artworkUrl ? (
                  <img
                    src={al.artworkUrl}
                    alt={al.title}
                    className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                    loading="lazy"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center opacity-40">
                    <Disc size={36} />
                  </div>
                )}
                <button
                  type="button"
                  aria-label={isJa ? '開く' : 'Open'}
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenAlbum(al);
                  }}
                  className="music-transport-press absolute bottom-2.5 right-2.5 w-10 h-10 rounded-full bg-white text-zinc-950 shadow-xl flex items-center justify-center opacity-0 translate-y-1 group-hover:opacity-100 group-hover:translate-y-0 transition-all cursor-pointer"
                >
                  <RoundedPlayPauseIcon isPlaying={false} size={18} />
                </button>
              </div>
              <div className="text-[13.5px] font-bold truncate">{al.title}</div>
              <div className={`text-[11.5px] font-mono tabular-nums mt-0.5 ${isDark ? 'text-white/50' : 'text-slate-500'}`}>
                {al.year} · {al.releaseType}
              </div>
            </div>
          ))}
        </HorizontalCarousel>
      )}

      {/* SIMILAR ARTISTS */}
      {similarArtists.length > 0 && (
        <HorizontalCarousel title={isJa ? '似ているアーティスト' : 'Similar Artists'} isDark={isDark}>
          {similarArtists.map((sim) => (
            <button
              key={sim.id}
              type="button"
              onClick={() => onOpenArtist(sim.name)}
              className={`min-w-[210px] shrink-0 rounded-2xl border p-2.5 flex items-center gap-3 text-left transition cursor-pointer ${
                isDark
                  ? 'bg-white/[0.04] hover:bg-white/[0.10] border-white/[0.10]'
                  : 'bg-white/75 hover:bg-white border-slate-900/[0.08]'
              }`}
            >
              <div className="w-11 h-11 rounded-full overflow-hidden shrink-0 bg-black/25">
                {sim.artworkUrl ? (
                  <img src={sim.artworkUrl} alt={sim.name} className="w-full h-full object-cover" loading="lazy" />
                ) : (
                  <div className="w-full h-full flex items-center justify-center opacity-50">
                    <User size={18} />
                  </div>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[13px] font-bold truncate">{sim.name}</div>
                <div className={`text-[11px] truncate ${isDark ? 'text-white/50' : 'text-slate-500'}`}>
                  {isJa ? 'アーティスト' : 'Artist'}
                </div>
              </div>
            </button>
          ))}
        </HorizontalCarousel>
      )}

      <MusicLiquidMenu
        open={Boolean(menuAnchor)}
        anchorRect={menuAnchor?.rect || null}
        items={menuAnchor?.items || []}
        isDark={isDark}
        liteMode={liteMode}
        onClose={() => setMenuAnchor(null)}
        ariaLabel={menuAnchor?.ariaLabel}
      />
    </div>
  );
};

// ============================================================================
// 2. TRACK DETAIL PAGE
// ============================================================================
export interface MusicTrackDetailPageProps {
  track: MonochromeTrack;
  albumTracks: MonochromeTrack[];
  similarTracks: MonochromeTrack[];
  loadingRelated: boolean;
  isDark: boolean;
  isJa: boolean;
  liteMode: boolean;
  isFavorite: boolean;
  currentTrackId?: string;
  isPlaying: boolean;
  resolveArtwork?: (track: MonochromeTrack) => string | undefined;
  buildTrackMenu: (track: MonochromeTrack) => LiquidMenuEntry[];
  onPlayTrack: (track: MonochromeTrack, queue: MonochromeTrack[]) => void;
  onTogglePauseCurrent: () => void;
  onOpenLyrics: () => void;
  onShare: (track: MonochromeTrack) => void;
  onDownload: (track: MonochromeTrack) => void;
  onAddToQueue: (track: MonochromeTrack) => void;
  onToggleFavorite: (track: MonochromeTrack) => void;
  onOpenArtist: (artistName: string) => void;
  onOpenAlbum: (track: MonochromeTrack) => void;
  onOpenTrack: (track: MonochromeTrack) => void;
}

export const MusicTrackDetailPage: React.FC<MusicTrackDetailPageProps> = ({
  track,
  albumTracks,
  similarTracks,
  loadingRelated,
  isDark,
  isJa,
  liteMode,
  isFavorite,
  currentTrackId,
  isPlaying,
  resolveArtwork,
  buildTrackMenu,
  onPlayTrack,
  onTogglePauseCurrent,
  onOpenLyrics,
  onShare,
  onDownload,
  onAddToQueue,
  onToggleFavorite,
  onOpenArtist,
  onOpenAlbum,
  onOpenTrack,
}) => {
  const [menuAnchor, setMenuAnchor] = useState<MenuAnchorState | null>(null);
  const art = resolveArtwork ? resolveArtwork(track) : track.artworkUrl;
  const artists = useMemo(() => splitTrackArtists(track.artist), [track.artist]);
  const isThisPlaying = currentTrackId === track.id && isPlaying;
  const tier = deriveTrackQualityTier(track).shortBadge;

  const renderRow = (tr: MonochromeTrack, idx: number, queue: MonochromeTrack[], showIndex: boolean) => {
    const rowArt = resolveArtwork ? resolveArtwork(tr) : tr.artworkUrl;
    const isCurrent = tr.id === currentTrackId;
    const rowTier = deriveTrackQualityTier(tr).shortBadge;
    return (
      <div
        key={`${tr.id}-${idx}`}
        onClick={() => onPlayTrack(tr, queue)}
        className={`group flex items-center gap-3 px-3 py-2 rounded-xl cursor-pointer transition-colors ${
          isCurrent
            ? isDark
              ? 'bg-white/[0.11]'
              : 'bg-slate-900/[0.08]'
            : isDark
            ? 'hover:bg-white/[0.06]'
            : 'hover:bg-slate-900/[0.04]'
        }`}
      >
        {showIndex ? (
          <div className="w-6 text-center text-xs font-mono tabular-nums opacity-60 shrink-0">
            {isCurrent && isPlaying ? <PlayingEqBars isDark={isDark} /> : idx + 1}
          </div>
        ) : (
          <div className="relative w-10 h-10 rounded-lg overflow-hidden shrink-0 bg-black/25">
            {rowArt ? (
              <img src={rowArt} alt={tr.title} className="w-full h-full object-cover" loading="lazy" />
            ) : (
              <div className="w-full h-full flex items-center justify-center opacity-45">
                <Music2 size={15} />
              </div>
            )}
            <div
              className={`absolute inset-0 bg-black/45 flex items-center justify-center text-white transition-opacity ${
                isCurrent && isPlaying ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
              }`}
            >
              {isCurrent && isPlaying ? <PlayingEqBars isDark /> : <RoundedPlayPauseIcon isPlaying={false} size={15} />}
            </div>
          </div>
        )}

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 min-w-0">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenTrack(tr);
              }}
              className="text-[13.5px] font-semibold truncate hover:underline text-left cursor-pointer"
            >
              {tr.title}
            </button>
            <QualityChip tier={rowTier} isDark={isDark} />
          </div>
          <div className={`text-[11.5px] truncate mt-0.5 ${isDark ? 'text-white/52' : 'text-slate-500'}`}>
            {tr.artist}
            {tr.year ? ` · ${tr.year}` : ''}
          </div>
        </div>

        <span className={`text-[11.5px] font-mono tabular-nums shrink-0 ${isDark ? 'text-white/48' : 'text-slate-500'}`}>
          {formatTrackDuration(tr.duration)}
        </span>
        <button
          type="button"
          aria-label={isJa ? 'メニュー' : 'Menu'}
          onClick={(e) => {
            e.stopPropagation();
            setMenuAnchor({
              rect: getButtonRect(e),
              items: buildTrackMenu(tr),
              ariaLabel: tr.title,
            });
          }}
          className={`w-8 h-8 rounded-full flex items-center justify-center opacity-70 group-hover:opacity-100 transition cursor-pointer shrink-0 ${
            isDark ? 'hover:bg-white/[0.12]' : 'hover:bg-slate-900/[0.08]'
          }`}
        >
          <MoreHorizontal size={16} />
        </button>
      </div>
    );
  };

  return (
    <div className="os-fps-layer music-glass-row-enter max-w-5xl mx-auto space-y-9 pb-12">
      {/* HERO */}
      <section className="relative rounded-3xl overflow-hidden">
        {art && (
          <img
            src={art}
            alt=""
            aria-hidden="true"
            className="absolute inset-0 w-full h-full object-cover scale-110 blur-2xl opacity-45"
          />
        )}
        <div
          aria-hidden="true"
          className={`absolute inset-0 ${
            isDark
              ? 'bg-gradient-to-b from-black/35 via-black/62 to-[#09090d]'
              : 'bg-gradient-to-b from-white/45 via-white/75 to-[#f5f6f8]'
          }`}
        />

        <div className="relative z-10 p-6 sm:p-9 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end gap-6 sm:gap-8">
            <div className="w-40 h-40 sm:w-48 sm:h-48 rounded-2xl overflow-hidden shrink-0 shadow-2xl ring-1 ring-white/20 bg-black/30">
              {art ? (
                <img src={art} alt={track.title} className="w-full h-full object-cover" />
              ) : (
                <div className="w-full h-full flex items-center justify-center opacity-45">
                  <Music2 size={56} />
                </div>
              )}
            </div>

            <div className="min-w-0 flex-1 space-y-2.5">
              <div className="flex items-center gap-2">
                <span className={`text-xs font-semibold uppercase tracking-wider ${isDark ? 'text-white/65' : 'text-slate-600'}`}>
                  {isJa ? '曲' : 'Song'}
                </span>
                <QualityChip tier={tier} isDark={isDark} />
              </div>
              <h1 className="text-3xl sm:text-5xl font-black tracking-tight leading-tight">
                {track.title}
              </h1>
              <div className={`flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm ${isDark ? 'text-white/78' : 'text-slate-700'}`}>
                {(artists.length > 0 ? artists : [track.artist]).map((aName, idx, arr) => (
                  <React.Fragment key={`${aName}-${idx}`}>
                    <button
                      type="button"
                      onClick={() => onOpenArtist(aName)}
                      className="font-bold hover:underline cursor-pointer"
                    >
                      {aName}
                    </button>
                    {idx < arr.length - 1 && <span className="opacity-45">,</span>}
                  </React.Fragment>
                ))}
                {track.album && (
                  <>
                    <span className="opacity-45">·</span>
                    <button
                      type="button"
                      onClick={() => onOpenAlbum(track)}
                      className="hover:underline cursor-pointer"
                    >
                      {track.album}
                    </button>
                  </>
                )}
                {track.year && (
                  <>
                    <span className="opacity-45">·</span>
                    <span className="font-mono tabular-nums opacity-75">{track.year}</span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() =>
                isThisPlaying
                  ? onTogglePauseCurrent()
                  : onPlayTrack(track, albumTracks.length > 0 ? albumTracks : [track])
              }
              className={`music-transport-press inline-flex items-center gap-2 px-7 py-2.5 rounded-full text-sm font-bold shadow-lg transition cursor-pointer ${
                isDark ? 'bg-white text-zinc-950 hover:bg-white/90' : 'bg-slate-900 text-white hover:bg-slate-800'
              }`}
            >
              <RoundedPlayPauseIcon isPlaying={isThisPlaying} size={17} />
              <span>{isThisPlaying ? (isJa ? '一時停止' : 'Pause') : isJa ? '再生' : 'Play'}</span>
            </button>

            <button
              type="button"
              onClick={onOpenLyrics}
              aria-label={isJa ? '歌詞を表示' : 'Lyrics'}
              className={`w-10 h-10 rounded-full border flex items-center justify-center transition cursor-pointer ${
                isDark
                  ? 'bg-white/[0.08] hover:bg-white/[0.16] border-white/[0.14] text-white'
                  : 'bg-white/75 hover:bg-white border-slate-900/[0.1] text-slate-900'
              }`}
            >
              <Mic size={16} />
            </button>

            <button
              type="button"
              onClick={() => onShare(track)}
              aria-label={isJa ? '共有' : 'Share'}
              className={`w-10 h-10 rounded-full border flex items-center justify-center transition cursor-pointer ${
                isDark
                  ? 'bg-white/[0.08] hover:bg-white/[0.16] border-white/[0.14] text-white'
                  : 'bg-white/75 hover:bg-white border-slate-900/[0.1] text-slate-900'
              }`}
            >
              <Share2 size={16} />
            </button>

            <button
              type="button"
              onClick={() => onDownload(track)}
              aria-label={isJa ? 'ダウンロード' : 'Download'}
              className={`w-10 h-10 rounded-full border flex items-center justify-center transition cursor-pointer ${
                isDark
                  ? 'bg-white/[0.08] hover:bg-white/[0.16] border-white/[0.14] text-white'
                  : 'bg-white/75 hover:bg-white border-slate-900/[0.1] text-slate-900'
              }`}
            >
              <Download size={16} />
            </button>

            <button
              type="button"
              onClick={() => onAddToQueue(track)}
              aria-label={isJa ? 'キューに追加' : 'Add to Queue'}
              className={`w-10 h-10 rounded-full border flex items-center justify-center transition cursor-pointer ${
                isDark
                  ? 'bg-white/[0.08] hover:bg-white/[0.16] border-white/[0.14] text-white'
                  : 'bg-white/75 hover:bg-white border-slate-900/[0.1] text-slate-900'
              }`}
            >
              <ListPlus size={16} />
            </button>

            <button
              type="button"
              onClick={() => onToggleFavorite(track)}
              aria-label={isJa ? 'お気に入り' : 'Favorite'}
              className={`w-10 h-10 rounded-full border flex items-center justify-center transition cursor-pointer ${
                isFavorite
                  ? 'bg-rose-500/20 border-rose-400/50 text-rose-400'
                  : isDark
                  ? 'bg-white/[0.08] hover:bg-white/[0.16] border-white/[0.14] text-white'
                  : 'bg-white/75 hover:bg-white border-slate-900/[0.1] text-slate-900'
              }`}
            >
              <Heart size={16} className={isFavorite ? 'fill-current' : ''} />
            </button>

            <button
              type="button"
              onClick={(e) =>
                setMenuAnchor({
                  rect: getButtonRect(e),
                  items: buildTrackMenu(track),
                  ariaLabel: track.title,
                })
              }
              aria-label={isJa ? 'その他の操作' : 'More options'}
              className={`w-10 h-10 rounded-full border flex items-center justify-center transition cursor-pointer ${
                isDark
                  ? 'bg-white/[0.08] hover:bg-white/[0.16] border-white/[0.14] text-white'
                  : 'bg-white/75 hover:bg-white border-slate-900/[0.1] text-slate-900'
              }`}
            >
              <MoreHorizontal size={18} />
            </button>
          </div>
        </div>
      </section>

      {/* MORE FROM THIS ALBUM */}
      {(loadingRelated || albumTracks.length > 0) && (
        <section className="space-y-3">
          <h3 className="text-xl font-extrabold tracking-tight">
            {isJa ? 'このアルバムの他の曲' : 'More from this album'}
          </h3>
          {loadingRelated && albumTracks.length === 0 ? (
            <div className="flex items-center gap-2 py-6 opacity-65 text-xs">
              <Loader2 size={15} className="animate-spin" />
              <span>{isJa ? '読み込み中...' : 'Loading...'}</span>
            </div>
          ) : (
            <div className="space-y-0.5">
              {albumTracks.map((tr, idx) => renderRow(tr, idx, albumTracks, true))}
            </div>
          )}
        </section>
      )}

      {/* SIMILAR TRACKS */}
      {similarTracks.length > 0 && (
        <section className="space-y-3">
          <h3 className="text-xl font-extrabold tracking-tight">
            {isJa ? '似ている曲' : 'Similar tracks'}
          </h3>
          <div className="space-y-0.5">
            {similarTracks.map((tr, idx) => renderRow(tr, idx, similarTracks, false))}
          </div>
        </section>
      )}

      <MusicLiquidMenu
        open={Boolean(menuAnchor)}
        anchorRect={menuAnchor?.rect || null}
        items={menuAnchor?.items || []}
        isDark={isDark}
        liteMode={liteMode}
        onClose={() => setMenuAnchor(null)}
        ariaLabel={menuAnchor?.ariaLabel}
      />
    </div>
  );
};

// ============================================================================
// 3. ALBUM / EP / SINGLE DETAIL PAGE
// ============================================================================
export interface MusicAlbumDetailPageProps {
  album: MusicAlbumCard;
  tracks: MonochromeTrack[];
  loading: boolean;
  isDark: boolean;
  isJa: boolean;
  liteMode: boolean;
  isSaved: boolean;
  currentTrackId?: string;
  isPlaying: boolean;
  resolveArtwork?: (track: MonochromeTrack) => string | undefined;
  buildTrackMenu: (track: MonochromeTrack) => LiquidMenuEntry[];
  onPlayAll: (tracks: MonochromeTrack[], shuffle: boolean) => void;
  onPlayTrack: (track: MonochromeTrack, queue: MonochromeTrack[]) => void;
  onToggleSave: () => void;
  onDownloadAlbum: () => void;
  onCopyAlbumLink: () => void;
  onOpenAlbumNewTab: () => void;
  onBlockAlbum: () => void;
  onOpenArtist: (artistName: string) => void;
  onOpenTrack: (track: MonochromeTrack) => void;
}

export const MusicAlbumDetailPage: React.FC<MusicAlbumDetailPageProps> = ({
  album,
  tracks,
  loading,
  isDark,
  isJa,
  liteMode,
  isSaved,
  currentTrackId,
  isPlaying,
  resolveArtwork,
  buildTrackMenu,
  onPlayAll,
  onPlayTrack,
  onToggleSave,
  onDownloadAlbum,
  onCopyAlbumLink,
  onOpenAlbumNewTab,
  onBlockAlbum,
  onOpenArtist,
  onOpenTrack,
}) => {
  const [menuAnchor, setMenuAnchor] = useState<MenuAnchorState | null>(null);
  const releaseLabel =
    album.releaseType === 'EP'
      ? 'EP'
      : album.releaseType === 'Single'
      ? isJa
        ? 'シングル'
        : 'Single'
      : isJa
      ? 'アルバム'
      : 'Album';

  const openAlbumMenu = (e: React.MouseEvent<HTMLElement>) => {
    e.stopPropagation();
    const items: LiquidMenuEntry[] = [
      {
        type: 'item',
        id: 'save',
        label: isSaved
          ? isJa
            ? 'ライブラリから削除'
            : 'Remove from Library'
          : isJa
          ? 'ライブラリに保存'
          : 'Save to Library',
        icon: isSaved ? <Check size={15} /> : <Heart size={15} />,
        onClick: onToggleSave,
      },
      {
        type: 'item',
        id: 'download',
        label: isJa ? 'ダウンロード' : 'Download',
        icon: <Download size={15} />,
        onClick: onDownloadAlbum,
      },
      {
        type: 'item',
        id: 'copy-link',
        label: isJa ? 'リンクをコピー' : 'Copy Link',
        icon: <Link2 size={15} />,
        onClick: onCopyAlbumLink,
      },
      {
        type: 'item',
        id: 'new-tab',
        label: isJa ? '新しいタブで開く' : 'Open in New Tab',
        icon: <ExternalLink size={15} />,
        onClick: onOpenAlbumNewTab,
      },
      { type: 'divider', id: 'div-block' },
      {
        type: 'item',
        id: 'block-album',
        label: isJa ? 'アルバムをブロック' : 'Block Album',
        icon: <Ban size={15} />,
        danger: true,
        onClick: onBlockAlbum,
      },
    ];
    setMenuAnchor({ rect: getButtonRect(e), items, ariaLabel: album.title });
  };

  return (
    <div className="os-fps-layer music-glass-row-enter max-w-5xl mx-auto space-y-8 pb-12">
      {/* HERO */}
      <section className="relative rounded-3xl overflow-hidden">
        {album.artworkUrl && (
          <img
            src={album.artworkUrl}
            alt=""
            aria-hidden="true"
            className="absolute inset-0 w-full h-full object-cover scale-110 blur-2xl opacity-45"
          />
        )}
        <div
          aria-hidden="true"
          className={`absolute inset-0 ${
            isDark
              ? 'bg-gradient-to-b from-black/35 via-black/62 to-[#09090d]'
              : 'bg-gradient-to-b from-white/45 via-white/75 to-[#f5f6f8]'
          }`}
        />

        <div className="relative z-10 p-6 sm:p-9 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end gap-6 sm:gap-8">
            <div className="w-40 h-40 sm:w-48 sm:h-48 rounded-2xl overflow-hidden shrink-0 shadow-2xl ring-1 ring-white/20 bg-black/30">
              {album.artworkUrl ? (
                <img src={album.artworkUrl} alt={album.title} className="w-full h-full object-cover" />
              ) : (
                <div className="w-full h-full flex items-center justify-center opacity-45">
                  <Disc size={56} />
                </div>
              )}
            </div>

            <div className="min-w-0 flex-1 space-y-2.5">
              <div className="flex items-center gap-2">
                <span className={`text-xs font-semibold uppercase tracking-wider ${isDark ? 'text-white/65' : 'text-slate-600'}`}>
                  {releaseLabel}
                </span>
                <QualityChip tier={album.qualityTier} isDark={isDark} />
              </div>
              <h1 className="text-3xl sm:text-5xl font-black tracking-tight leading-tight">
                {album.title}
              </h1>
              <div className={`flex flex-wrap items-center gap-2 text-sm ${isDark ? 'text-white/78' : 'text-slate-700'}`}>
                <button
                  type="button"
                  onClick={() => onOpenArtist(album.artist)}
                  className="font-bold hover:underline cursor-pointer"
                >
                  {album.artist}
                </button>
                <span className="opacity-45">·</span>
                <span className="font-mono tabular-nums">{album.year}</span>
                {tracks.length > 0 && (
                  <>
                    <span className="opacity-45">·</span>
                    <span className="font-mono tabular-nums opacity-75">
                      {tracks.length} {isJa ? '曲' : 'tracks'}
                      {formatTotalMinutes(tracks, isJa) ? ` · ${formatTotalMinutes(tracks, isJa)}` : ''}
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => onPlayAll(tracks, false)}
              disabled={tracks.length === 0}
              className={`music-transport-press inline-flex items-center gap-2 px-7 py-2.5 rounded-full text-sm font-bold shadow-lg transition cursor-pointer disabled:opacity-40 ${
                isDark ? 'bg-white text-zinc-950 hover:bg-white/90' : 'bg-slate-900 text-white hover:bg-slate-800'
              }`}
            >
              <RoundedPlayPauseIcon isPlaying={false} size={17} />
              <span>{isJa ? '再生' : 'Play'}</span>
            </button>

            <button
              type="button"
              onClick={() => onPlayAll(tracks, true)}
              disabled={tracks.length === 0}
              aria-label={isJa ? 'シャッフル' : 'Shuffle'}
              className={`w-10 h-10 rounded-full border flex items-center justify-center transition cursor-pointer disabled:opacity-40 ${
                isDark
                  ? 'bg-white/[0.08] hover:bg-white/[0.16] border-white/[0.14] text-white'
                  : 'bg-white/75 hover:bg-white border-slate-900/[0.1] text-slate-900'
              }`}
            >
              <Shuffle size={16} />
            </button>

            <button
              type="button"
              onClick={onDownloadAlbum}
              aria-label={isJa ? 'ダウンロード' : 'Download'}
              className={`w-10 h-10 rounded-full border flex items-center justify-center transition cursor-pointer ${
                isDark
                  ? 'bg-white/[0.08] hover:bg-white/[0.16] border-white/[0.14] text-white'
                  : 'bg-white/75 hover:bg-white border-slate-900/[0.1] text-slate-900'
              }`}
            >
              <Download size={16} />
            </button>

            <button
              type="button"
              onClick={onToggleSave}
              aria-label={isSaved ? (isJa ? '保存解除' : 'Unsave') : isJa ? '保存' : 'Save'}
              className={`w-10 h-10 rounded-full border flex items-center justify-center transition cursor-pointer ${
                isSaved
                  ? 'bg-rose-500/20 border-rose-400/50 text-rose-400'
                  : isDark
                  ? 'bg-white/[0.08] hover:bg-white/[0.16] border-white/[0.14] text-white'
                  : 'bg-white/75 hover:bg-white border-slate-900/[0.1] text-slate-900'
              }`}
            >
              <Heart size={16} className={isSaved ? 'fill-current' : ''} />
            </button>

            <button
              type="button"
              onClick={openAlbumMenu}
              aria-label={isJa ? 'その他の操作' : 'More options'}
              className={`w-10 h-10 rounded-full border flex items-center justify-center transition cursor-pointer ${
                isDark
                  ? 'bg-white/[0.08] hover:bg-white/[0.16] border-white/[0.14] text-white'
                  : 'bg-white/75 hover:bg-white border-slate-900/[0.1] text-slate-900'
              }`}
            >
              <MoreHorizontal size={18} />
            </button>
          </div>
        </div>
      </section>

      {/* TRACKLIST */}
      <section className="space-y-1">
        {loading ? (
          <div className="flex items-center gap-2.5 py-14 justify-center opacity-70">
            <Loader2 size={18} className="animate-spin" />
            <span className="text-sm">{isJa ? 'トラックリストを読み込み中...' : 'Loading tracks...'}</span>
          </div>
        ) : tracks.length === 0 ? (
          <div className="text-sm opacity-60 py-12 text-center">
            {isJa ? '収録曲を取得できませんでした' : 'No tracks found for this release'}
          </div>
        ) : (
          tracks.map((tr, i) => {
            const isCurrent = tr.id === currentTrackId;
            const art = resolveArtwork ? resolveArtwork(tr) : tr.artworkUrl;
            const tier = deriveTrackQualityTier(tr).shortBadge;
            return (
              <div
                key={`${tr.id}-${i}`}
                onClick={() => onPlayTrack(tr, tracks)}
                className={`group flex items-center gap-3 px-3 py-2.5 rounded-xl cursor-pointer transition-colors ${
                  isCurrent
                    ? isDark
                      ? 'bg-white/[0.11]'
                      : 'bg-slate-900/[0.08]'
                    : isDark
                    ? 'hover:bg-white/[0.06]'
                    : 'hover:bg-slate-900/[0.04]'
                }`}
              >
                <div className="w-7 text-center text-xs font-mono tabular-nums opacity-60 shrink-0">
                  {isCurrent && isPlaying ? <PlayingEqBars isDark={isDark} /> : i + 1}
                </div>
                {art && (
                  <img
                    src={art}
                    alt={tr.title}
                    className="w-9 h-9 rounded-md object-cover shrink-0 hidden sm:block"
                    loading="lazy"
                  />
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenTrack(tr);
                      }}
                      className="text-[13.5px] font-semibold truncate hover:underline text-left cursor-pointer"
                    >
                      {tr.title}
                    </button>
                    <QualityChip tier={tier} isDark={isDark} />
                  </div>
                  <div className={`text-[11.5px] truncate mt-0.5 ${isDark ? 'text-white/52' : 'text-slate-500'}`}>
                    {tr.artist}
                  </div>
                </div>
                <span className={`text-[11.5px] font-mono tabular-nums shrink-0 ${isDark ? 'text-white/48' : 'text-slate-500'}`}>
                  {formatTrackDuration(tr.duration)}
                </span>
                <button
                  type="button"
                  aria-label={isJa ? 'メニュー' : 'Menu'}
                  onClick={(e) => {
                    e.stopPropagation();
                    setMenuAnchor({
                      rect: getButtonRect(e),
                      items: buildTrackMenu(tr),
                      ariaLabel: tr.title,
                    });
                  }}
                  className={`w-8 h-8 rounded-full flex items-center justify-center opacity-70 group-hover:opacity-100 transition cursor-pointer shrink-0 ${
                    isDark ? 'hover:bg-white/[0.12]' : 'hover:bg-slate-900/[0.08]'
                  }`}
                >
                  <MoreHorizontal size={16} />
                </button>
              </div>
            );
          })
        )}
      </section>

      <footer className={`pt-4 border-t text-xs ${isDark ? 'border-white/[0.08] text-white/45' : 'border-slate-900/[0.08] text-slate-500'}`}>
        {album.year} · {album.artist} · {releaseLabel}
      </footer>

      <MusicLiquidMenu
        open={Boolean(menuAnchor)}
        anchorRect={menuAnchor?.rect || null}
        items={menuAnchor?.items || []}
        isDark={isDark}
        liteMode={liteMode}
        onClose={() => setMenuAnchor(null)}
        ariaLabel={menuAnchor?.ariaLabel}
      />
    </div>
  );
};
