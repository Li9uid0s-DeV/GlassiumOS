import React, { useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Check,
  Disc,
  Download,
  FileAudio,
  Heart,
  ListMusic,
  Music,
  PenTool,
  Plus,
  Search,
  Shuffle,
  Trash2,
  Upload,
  User,
  X,
} from 'lucide-react';
import { RoundedPlayPauseIcon } from './MusicTransportIcons';
import type { MonochromeTrack, MusicAlbumCard, MusicArtistCard } from '../proxyService';
import {
  type LocalAudioMeta,
  formatFileSizeCompact,
  localAudioMetaToTrack,
} from '../musicLocalAudioStore';

export type MusicLibrarySubTab =
  | 'songs'
  | 'albums'
  | 'artists'
  | 'playlists'
  | 'local'
  | 'downloaded';

export interface LibraryCustomPlaylist {
  id: string;
  name: string;
  createdAt: number;
  tracks: MonochromeTrack[];
}

export interface LibraryDownloadedEntry {
  track: MonochromeTrack;
  savedAt: number;
}

export interface MusicLibraryViewProps {
  activeTab: MusicLibrarySubTab;
  onSelectTab: (tab: MusicLibrarySubTab) => void;
  isDark: boolean;
  isJa: boolean;
  accentHex: string;
  currentTrackId?: string;
  isPlaying: boolean;
  favoriteTracks: MonochromeTrack[];
  favoriteAlbums: MusicAlbumCard[];
  favoriteArtists: MusicArtistCard[];
  customPlaylists: LibraryCustomPlaylist[];
  localAudioFiles: LocalAudioMeta[];
  downloadedEntries: LibraryDownloadedEntry[];
  onPlayTrack: (track: MonochromeTrack, context: MonochromeTrack[]) => void;
  onPlayListFromStart: (tracks: MonochromeTrack[], shuffle?: boolean) => void;
  onOpenAlbum: (album: MusicAlbumCard) => void;
  onToggleFavoriteAlbum: (album: MusicAlbumCard) => void;
  onOpenArtist: (artistName: string) => void;
  onToggleFavoriteArtist: (artist: MusicArtistCard) => void;
  onOpenPlaylist: (playlistId: string) => void;
  onCreatePlaylist: () => void;
  onRenamePlaylist: (playlistId: string, nextName: string) => void;
  onDeletePlaylist: (playlistId: string) => void;
  onImportLocalFiles: (files: File[]) => Promise<void>;
  onPlayLocalFile: (meta: LocalAudioMeta, allMetas: LocalAudioMeta[]) => void;
  onDeleteLocalFile: (id: string) => void;
  onRemoveDownloaded: (trackId: string) => void;
  renderTrackRow: (
    tr: MonochromeTrack,
    index: number,
    contextList: MonochromeTrack[],
    opts?: { onRemoveFromList?: () => void }
  ) => React.ReactNode;
}

function formatDuration(sec?: number): string {
  if (!sec || !Number.isFinite(sec) || sec <= 0) return '--:--';
  const total = Math.round(sec);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export const MusicLibraryView: React.FC<MusicLibraryViewProps> = ({
  activeTab,
  onSelectTab,
  isDark,
  isJa,
  accentHex,
  currentTrackId,
  isPlaying,
  favoriteTracks,
  favoriteAlbums,
  favoriteArtists,
  customPlaylists,
  localAudioFiles,
  downloadedEntries,
  onPlayTrack,
  onPlayListFromStart,
  onOpenAlbum,
  onToggleFavoriteAlbum,
  onOpenArtist,
  onToggleFavoriteArtist,
  onOpenPlaylist,
  onCreatePlaylist,
  onRenamePlaylist,
  onDeletePlaylist,
  onImportLocalFiles,
  onPlayLocalFile,
  onDeleteLocalFile,
  onRemoveDownloaded,
  renderTrackRow,
}) => {
  const [filterQuery, setFilterQuery] = useState('');
  const [renamingPlaylistId, setRenamingPlaylistId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [isDragOver, setIsDragOver] = useState(false);
  const [isImportingLocal, setIsImportingLocal] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const q = filterQuery.trim().toLowerCase();

  const filteredSongs = useMemo(() => {
    if (!q) return favoriteTracks;
    return favoriteTracks.filter(
      (tr) =>
        tr.title.toLowerCase().includes(q) ||
        tr.artist.toLowerCase().includes(q) ||
        tr.album.toLowerCase().includes(q)
    );
  }, [favoriteTracks, q]);

  const filteredAlbums = useMemo(() => {
    if (!q) return favoriteAlbums;
    return favoriteAlbums.filter(
      (al) => al.title.toLowerCase().includes(q) || al.artist.toLowerCase().includes(q)
    );
  }, [favoriteAlbums, q]);

  const filteredArtists = useMemo(() => {
    if (!q) return favoriteArtists;
    return favoriteArtists.filter((ar) => ar.name.toLowerCase().includes(q));
  }, [favoriteArtists, q]);

  const filteredPlaylists = useMemo(() => {
    if (!q) return customPlaylists;
    return customPlaylists.filter(
      (pl) =>
        pl.name.toLowerCase().includes(q) ||
        pl.tracks.some(
          (t) => t.title.toLowerCase().includes(q) || t.artist.toLowerCase().includes(q)
        )
    );
  }, [customPlaylists, q]);

  const filteredLocalFiles = useMemo(() => {
    if (!q) return localAudioFiles;
    return localAudioFiles.filter(
      (f) =>
        f.title.toLowerCase().includes(q) ||
        f.artist.toLowerCase().includes(q) ||
        f.fileName.toLowerCase().includes(q) ||
        f.formatLabel.toLowerCase().includes(q)
    );
  }, [localAudioFiles, q]);

  const filteredDownloaded = useMemo(() => {
    if (!q) return downloadedEntries;
    return downloadedEntries.filter(
      (d) =>
        d.track.title.toLowerCase().includes(q) ||
        d.track.artist.toLowerCase().includes(q) ||
        d.track.album.toLowerCase().includes(q)
    );
  }, [downloadedEntries, q]);

  const handleFilesSelected = async (fileList: FileList | File[] | null) => {
    if (!fileList) return;
    const arr = Array.from(fileList);
    if (arr.length === 0) return;
    setIsImportingLocal(true);
    try {
      await onImportLocalFiles(arr);
    } finally {
      setIsImportingLocal(false);
    }
  };

  const tabs: Array<{ id: MusicLibrarySubTab; labelJa: string; labelEn: string; count: number }> = [
    { id: 'songs', labelJa: 'お気に入りの曲', labelEn: 'Liked Songs', count: favoriteTracks.length },
    { id: 'albums', labelJa: 'アルバム', labelEn: 'Albums', count: favoriteAlbums.length },
    { id: 'artists', labelJa: 'アーティスト', labelEn: 'Artists', count: favoriteArtists.length },
    { id: 'playlists', labelJa: 'プレイリスト', labelEn: 'Playlists', count: customPlaylists.length },
    { id: 'local', labelJa: 'ローカルファイル', labelEn: 'Local Files', count: localAudioFiles.length },
    { id: 'downloaded', labelJa: 'ダウンロード済', labelEn: 'Downloaded', count: downloadedEntries.length },
  ];

  const subtleCard = isDark
    ? 'border-white/10 bg-white/[0.03] hover:bg-white/[0.06]'
    : 'border-slate-200 bg-white hover:bg-slate-50 shadow-sm';

  return (
    <div className="space-y-5 max-w-6xl mx-auto">
      {/* 6 Floating Segmented Tabs with 120fps sliding active pill */}
      <div className="overflow-x-auto no-scrollbar pb-0.5">
        <div
          className={`inline-flex items-center gap-1 rounded-full p-1 backdrop-blur-xl backdrop-saturate-180 border ${
            isDark
              ? 'bg-white/[0.06] border-white/[0.12] shadow-[inset_0_1px_0_rgba(255,255,255,0.14)]'
              : 'bg-slate-900/[0.05] border-slate-900/[0.08] shadow-[inset_0_1px_0_rgba(255,255,255,0.75)]'
          }`}
          role="tablist"
          aria-label={isJa ? 'ライブラリタブ' : 'Library tabs'}
        >
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <motion.button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                whileTap={{ scale: 0.94 }}
                transition={{ type: 'spring', stiffness: 560, damping: 32 }}
                onClick={() => onSelectTab(tab.id)}
                className={`relative px-3.5 py-1.5 rounded-full text-xs sm:text-[13px] font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5 ${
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
                    layoutId="music-library-tab-pill"
                    transition={{ type: 'spring', stiffness: 520, damping: 36, mass: 0.65 }}
                    className={`absolute inset-0 rounded-full ${
                      isDark
                        ? 'bg-white/[0.16] shadow-[inset_0_1px_0_rgba(255,255,255,0.28)]'
                        : 'bg-white shadow-[0_2px_8px_-2px_rgba(15,23,42,0.18)]'
                    }`}
                  />
                )}
                <span className="relative z-10">{isJa ? tab.labelJa : tab.labelEn}</span>
                {tab.count > 0 && (
                  <span className="relative z-10 text-[11px] font-mono tabular-nums opacity-60">
                    {tab.count}
                  </span>
                )}
              </motion.button>
            );
          })}
        </div>
      </div>

      {/* Filter Input Bar + Contextual Action */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          className={`w-full sm:w-80 flex items-center gap-2 px-3.5 h-10 rounded-xl border transition ${
            isDark
              ? 'bg-white/[0.04] border-white/12 focus-within:border-white/30'
              : 'bg-white border-slate-300/90 focus-within:border-slate-500'
          }`}
        >
          <Search size={15} className="opacity-55 shrink-0" />
          <input
            type="text"
            value={filterQuery}
            onChange={(e) => setFilterQuery(e.target.value)}
            placeholder={isJa ? 'ライブラリを絞り込む' : 'Filter library...'}
            aria-label={isJa ? 'ライブラリを絞り込む' : 'Filter library'}
            className="flex-1 min-w-0 bg-transparent text-xs sm:text-sm outline-none placeholder:opacity-45"
          />
          {filterQuery && (
            <button
              type="button"
              onClick={() => setFilterQuery('')}
              aria-label={isJa ? '絞り込みをクリア' : 'Clear filter'}
              className="p-0.5 rounded-full opacity-55 hover:opacity-100 cursor-pointer"
            >
              <X size={14} />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          {activeTab === 'songs' && filteredSongs.length > 0 && (
            <>
              <button
                type="button"
                onClick={() => onPlayListFromStart(filteredSongs, false)}
                style={{ backgroundColor: accentHex, color: 'var(--music-accent-fg, #ffffff)' }}
                className="music-alive-btn music-transport-press inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-bold cursor-pointer hover:brightness-110 whitespace-nowrap shrink-0"
              >
                <RoundedPlayPauseIcon isPlaying={false} size={14} />
                <span>{isJa ? 'すべて再生' : 'Play All'}</span>
              </button>
              <button
                type="button"
                onClick={() => onPlayListFromStart(filteredSongs, true)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-bold cursor-pointer transition whitespace-nowrap shrink-0 ${
                  isDark ? 'bg-white/10 hover:bg-white/16' : 'bg-slate-900/8 hover:bg-slate-900/14'
                }`}
              >
                <Shuffle size={13} />
                <span>{isJa ? 'シャッフル' : 'Shuffle'}</span>
              </button>
            </>
          )}

          {activeTab === 'playlists' && (
            <button
              type="button"
              onClick={onCreatePlaylist}
              style={{ backgroundColor: accentHex, color: 'var(--music-accent-fg, #ffffff)' }}
              className="music-alive-btn inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold shadow cursor-pointer hover:brightness-110 whitespace-nowrap shrink-0"
            >
              <Plus size={14} />
              <span>{isJa ? 'プレイリストを作成' : 'New Playlist'}</span>
            </button>
          )}

          {activeTab === 'local' && (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isImportingLocal}
              style={{ backgroundColor: accentHex, color: 'var(--music-accent-fg, #ffffff)' }}
              className="music-alive-btn inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold shadow cursor-pointer hover:brightness-110 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Upload size={14} />
              <span>
                {isImportingLocal
                  ? isJa
                    ? '読み込み中...'
                    : 'Importing...'
                  : isJa
                  ? '音声ファイルを追加'
                  : 'Add Audio Files'}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Hidden Audio File Picker for Local Files */}
      <input
        ref={fileInputRef}
        type="file"
        accept="audio/*,.mp3,.flac,.wav,.m4a,.aac,.ogg,.opus,.aiff,.alac"
        multiple
        className="hidden"
        onChange={(e) => {
          void handleFilesSelected(e.target.files);
          e.target.value = '';
        }}
      />

      {/* Animated Tab Panel Wrapper (120fps transform + opacity only) */}
      <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={activeTab}
        initial={{ opacity: 0, y: 10, scale: 0.99 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: -6, scale: 0.99 }}
        transition={{ duration: 0.19, ease: [0.22, 1, 0.36, 1] }}
        className="os-fps-layer"
      >
      {/* TAB 1: お気に入りの曲 */}
      {activeTab === 'songs' &&
        (favoriteTracks.length === 0 ? (
          <div className="py-16 text-center space-y-3">
            <div
              className={`w-14 h-14 rounded-full mx-auto flex items-center justify-center ${
                isDark ? 'bg-white/[0.07] text-white/60' : 'bg-slate-200/80 text-slate-600'
              }`}
            >
              <Heart size={24} />
            </div>
            <div className="text-lg font-extrabold">
              {isJa ? 'お気に入りの曲はまだありません' : 'No liked songs yet'}
            </div>
            <p className="text-xs opacity-60">
              {isJa
                ? '曲のハートをタップすると、ここに保存されます。'
                : 'Tap the heart on any song to save it here.'}
            </p>
          </div>
        ) : filteredSongs.length === 0 ? (
          <div className="py-12 text-center text-sm opacity-60">
            {isJa ? '絞り込みに一致するお気に入り曲はありません' : 'No matching liked songs'}
          </div>
        ) : (
          <div className="space-y-1">
            {filteredSongs.map((tr, i) => renderTrackRow(tr, i, filteredSongs))}
          </div>
        ))}

      {/* TAB 2: アルバム */}
      {activeTab === 'albums' &&
        (favoriteAlbums.length === 0 ? (
          <div className="py-16 text-center space-y-3">
            <div
              className={`w-14 h-14 rounded-full mx-auto flex items-center justify-center ${
                isDark ? 'bg-white/[0.07] text-white/60' : 'bg-slate-200/80 text-slate-600'
              }`}
            >
              <Disc size={24} />
            </div>
            <div className="text-lg font-extrabold">
              {isJa ? '保存したアルバムはまだありません' : 'No saved albums yet'}
            </div>
            <p className="text-xs opacity-60">
              {isJa
                ? 'アルバムカードや詳細ページのハートをタップすると、ここに保存されます。'
                : 'Tap the heart on any album to add it to your library.'}
            </p>
          </div>
        ) : filteredAlbums.length === 0 ? (
          <div className="py-12 text-center text-sm opacity-60">
            {isJa ? '絞り込みに一致するアルバムはありません' : 'No matching albums'}
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
            {filteredAlbums.map((al) => (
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
                className={`os-fps-layer music-alive-btn group rounded-2xl border p-3 text-left cursor-pointer ${subtleCard}`}
              >
                <div className="relative w-full aspect-square rounded-xl overflow-hidden bg-white/10 mb-2.5">
                  {al.artworkUrl ? (
                    <img
                      src={al.artworkUrl}
                      alt={al.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center">
                      <Disc size={32} className="opacity-45" />
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleFavoriteAlbum(al);
                    }}
                    title={isJa ? '保存を解除' : 'Remove album'}
                    aria-label={isJa ? '保存を解除' : 'Remove album'}
                    className="absolute top-2 right-2 w-8 h-8 rounded-full bg-black/60 backdrop-blur-md text-rose-400 flex items-center justify-center cursor-pointer"
                  >
                    <Heart size={14} className="fill-rose-400" />
                  </button>
                </div>
                <div className="text-xs font-bold truncate">{al.title}</div>
                <div className="text-[11px] opacity-60 truncate mt-0.5">
                  {al.artist}
                  {al.year ? ` · ${al.year}` : ''}
                </div>
              </div>
            ))}
          </div>
        ))}

      {/* TAB 3: アーティスト */}
      {activeTab === 'artists' &&
        (favoriteArtists.length === 0 ? (
          <div className="py-16 text-center space-y-3">
            <div
              className={`w-14 h-14 rounded-full mx-auto flex items-center justify-center ${
                isDark ? 'bg-white/[0.07] text-white/60' : 'bg-slate-200/80 text-slate-600'
              }`}
            >
              <User size={24} />
            </div>
            <div className="text-lg font-extrabold">
              {isJa ? 'お気に入りアーティストはまだありません' : 'No favorite artists yet'}
            </div>
            <p className="text-xs opacity-60">
              {isJa
                ? 'アーティストページからフォローすると、ここに一覧表示されます。'
                : 'Follow artists to quickly access their discography here.'}
            </p>
          </div>
        ) : filteredArtists.length === 0 ? (
          <div className="py-12 text-center text-sm opacity-60">
            {isJa ? '絞り込みに一致するアーティストはありません' : 'No matching artists'}
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-4">
            {filteredArtists.map((artist) => (
              <div
                key={artist.id}
                className={`os-fps-layer music-alive-btn rounded-2xl border p-4 flex flex-col items-center gap-2.5 text-center ${subtleCard}`}
              >
                <button
                  type="button"
                  onClick={() => onOpenArtist(artist.name)}
                  className="w-24 h-24 rounded-full overflow-hidden bg-white/10 ring-1 ring-white/15 flex items-center justify-center cursor-pointer"
                >
                  {artist.artworkUrl ? (
                    <img
                      src={artist.artworkUrl}
                      alt={artist.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <User size={30} className="opacity-50" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => onOpenArtist(artist.name)}
                  className="text-xs font-bold truncate max-w-full hover:underline cursor-pointer"
                >
                  {artist.name}
                </button>
                <button
                  type="button"
                  onClick={() => onToggleFavoriteArtist(artist)}
                  className="text-[11px] text-rose-400 hover:underline cursor-pointer"
                >
                  {isJa ? '登録解除' : 'Unfollow'}
                </button>
              </div>
            ))}
          </div>
        ))}

      {/* TAB 4: プレイリスト */}
      {activeTab === 'playlists' &&
        (customPlaylists.length === 0 ? (
          <div className="py-16 text-center space-y-3">
            <div
              className={`w-14 h-14 rounded-full mx-auto flex items-center justify-center ${
                isDark ? 'bg-white/[0.07] text-white/60' : 'bg-slate-200/80 text-slate-600'
              }`}
            >
              <ListMusic size={24} />
            </div>
            <div className="text-lg font-extrabold">
              {isJa ? 'カスタムプレイリストはまだありません' : 'No custom playlists yet'}
            </div>
            <button
              type="button"
              onClick={onCreatePlaylist}
              style={{ backgroundColor: accentHex, color: 'var(--music-accent-fg, #ffffff)' }}
              className="music-alive-btn px-4 py-2 rounded-xl text-xs font-bold cursor-pointer"
            >
              {isJa ? '最初のプレイリストを作成' : 'Create First Playlist'}
            </button>
          </div>
        ) : filteredPlaylists.length === 0 ? (
          <div className="py-12 text-center text-sm opacity-60">
            {isJa ? '絞り込みに一致するプレイリストはありません' : 'No matching playlists'}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredPlaylists.map((pl) => {
              const cover = pl.tracks.find((t) => t.artworkUrl)?.artworkUrl;
              return (
                <motion.div
                  key={pl.id}
                  layout="position"
                  whileTap={{ scale: 0.975 }}
                  transition={{ type: 'spring', stiffness: 460, damping: 32, mass: 0.7 }}
                  className={`os-fps-layer music-glass-row-enter rounded-2xl border p-4 flex items-center gap-4 ${subtleCard}`}
                >
                  <button
                    type="button"
                    onClick={() => onOpenPlaylist(pl.id)}
                    className="w-16 h-16 rounded-xl overflow-hidden bg-white/10 shrink-0 flex items-center justify-center cursor-pointer"
                  >
                    {cover ? (
                      <img
                        src={cover}
                        alt={pl.name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <ListMusic size={24} className="opacity-50" />
                    )}
                  </button>

                  <div className="min-w-0 flex-1 space-y-1">
                    {renamingPlaylistId === pl.id ? (
                      <div className="flex items-center gap-1">
                        <input
                          type="text"
                          value={renameDraft}
                          onChange={(e) => setRenameDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && renameDraft.trim()) {
                              onRenamePlaylist(pl.id, renameDraft.trim());
                              setRenamingPlaylistId(null);
                            }
                          }}
                          autoFocus
                          className={`border rounded px-2 py-0.5 text-xs outline-none w-full ${
                            isDark
                              ? 'bg-black/40 border-white/25 text-white'
                              : 'bg-white border-slate-300 text-slate-900'
                          }`}
                        />
                        <button
                          type="button"
                          onClick={() => {
                            if (renameDraft.trim()) onRenamePlaylist(pl.id, renameDraft.trim());
                            setRenamingPlaylistId(null);
                          }}
                          className="p-1 rounded bg-white text-slate-950 cursor-pointer"
                        >
                          <Check size={12} />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onOpenPlaylist(pl.id)}
                        className="text-sm font-bold truncate block text-left hover:underline cursor-pointer w-full"
                      >
                        {pl.name}
                      </button>
                    )}
                    <div className="text-xs opacity-60 font-mono tabular-nums">
                      {pl.tracks.length} {isJa ? '曲' : 'songs'}
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setRenamingPlaylistId(pl.id);
                        setRenameDraft(pl.name);
                      }}
                      title={isJa ? '名前を変更' : 'Rename'}
                      className="p-1.5 rounded-lg opacity-60 hover:opacity-100 hover:bg-white/10 cursor-pointer"
                    >
                      <PenTool size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeletePlaylist(pl.id)}
                      title={isJa ? '削除' : 'Delete'}
                      className="p-1.5 rounded-lg opacity-60 hover:opacity-100 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </motion.div>
              );
            })}
          </div>
        ))}

      {/* TAB 5: ローカルファイル (Drag & Drop + File Picker + IndexedDB Persistence) */}
      {activeTab === 'local' && (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragOver(true);
          }}
          onDragLeave={() => setIsDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragOver(false);
            void handleFilesSelected(e.dataTransfer.files);
          }}
          className="space-y-4"
        >
          {/* Dropzone Banner */}
          <div
            onClick={() => fileInputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            className={`rounded-2xl border-2 border-dashed p-6 sm:p-8 text-center transition cursor-pointer ${
              isDragOver
                ? 'border-cyan-400 bg-cyan-500/12 scale-[1.005]'
                : isDark
                ? 'border-white/15 bg-white/[0.025] hover:border-white/30 hover:bg-white/[0.04]'
                : 'border-slate-300 bg-slate-50 hover:border-slate-400 hover:bg-slate-100/80'
            }`}
          >
            <div
              className={`w-12 h-12 rounded-full mx-auto mb-3 flex items-center justify-center ${
                isDark ? 'bg-white/10 text-white/80' : 'bg-slate-200 text-slate-700'
              }`}
            >
              <FileAudio size={22} />
            </div>
            <div className="text-sm font-bold">
              {isDragOver
                ? isJa
                  ? 'ここにドロップしてローカルライブラリへ追加'
                  : 'Drop audio files to add them to your library'
                : isJa
                ? '音声ファイルをドラッグ＆ドロップ、またはクリックして選択'
                : 'Drag & drop audio files here, or click to browse'}
            </div>
            <p className="text-xs opacity-60 mt-1">
              {isJa
                ? 'MP3 / FLAC / WAV / M4A / AAC / OGG に対応・ブラウザ内（IndexedDB）へローカル保存されます'
                : 'Supports MP3, FLAC, WAV, M4A, AAC, OGG · Stored privately on this device'}
            </p>
          </div>

          {filteredLocalFiles.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onPlayLocalFile(filteredLocalFiles[0], filteredLocalFiles);
                  }}
                  style={{ backgroundColor: accentHex, color: 'var(--music-accent-fg, #ffffff)' }}
                  className="music-alive-btn music-transport-press inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-bold cursor-pointer hover:brightness-110"
                >
                  <RoundedPlayPauseIcon isPlaying={false} size={14} />
                  <span>{isJa ? 'ローカル曲を再生' : 'Play Local Files'}</span>
                </button>
                <span className="text-xs font-mono tabular-nums opacity-55">
                  {isJa
                    ? `${filteredLocalFiles.length} ファイル`
                    : `${filteredLocalFiles.length} files`}
                </span>
              </div>

              <div
                className={`rounded-2xl border overflow-hidden divide-y ${
                  isDark
                    ? 'border-white/10 bg-white/[0.025] divide-white/[0.06]'
                    : 'border-slate-200 bg-white divide-slate-100'
                }`}
              >
                {filteredLocalFiles.map((meta) => {
                  const isCurrent = currentTrackId === meta.id;
                  return (
                    <div
                      key={meta.id}
                      onClick={() => onPlayLocalFile(meta, filteredLocalFiles)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onPlayLocalFile(meta, filteredLocalFiles);
                        }
                      }}
                      className={`group flex items-center gap-3 px-3.5 py-2.5 transition cursor-pointer ${
                        isCurrent
                          ? isDark
                            ? 'bg-white/[0.09]'
                            : 'bg-slate-900/[0.06]'
                          : isDark
                          ? 'hover:bg-white/[0.05]'
                          : 'hover:bg-slate-50'
                      }`}
                    >
                      <div
                        className={`w-11 h-11 rounded-lg flex items-center justify-center shrink-0 ${
                          isDark ? 'bg-white/10' : 'bg-slate-100'
                        }`}
                      >
                        {isCurrent && isPlaying ? (
                          <span style={{ color: accentHex }} className="inline-flex">
                            <RoundedPlayPauseIcon isPlaying size={16} />
                          </span>
                        ) : (
                          <Music size={17} className="opacity-65" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            style={isCurrent ? { color: accentHex } : undefined}
                            className="text-sm font-semibold truncate"
                          >
                            {meta.title}
                          </span>
                          <span className="text-[10px] font-mono uppercase opacity-45 shrink-0">
                            {meta.formatLabel}
                          </span>
                        </div>
                        <div className="text-xs opacity-60 truncate mt-0.5">
                          {meta.artist} · {formatFileSizeCompact(meta.fileSize)}
                        </div>
                      </div>
                      <span className="text-xs font-mono tabular-nums opacity-55 shrink-0">
                        {formatDuration(meta.durationSec)}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onPlayTrack(localAudioMetaToTrack(meta), []);
                        }}
                        title={isJa ? '再生' : 'Play'}
                        aria-label={isJa ? '再生' : 'Play'}
                        className="music-transport-press w-8 h-8 rounded-full flex items-center justify-center opacity-50 hover:opacity-100 cursor-pointer"
                      >
                        <RoundedPlayPauseIcon isPlaying={Boolean(isCurrent && isPlaying)} size={15} />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteLocalFile(meta.id);
                        }}
                        title={isJa ? '削除' : 'Remove local file'}
                        aria-label={isJa ? '削除' : 'Remove local file'}
                        className="w-8 h-8 rounded-full flex items-center justify-center opacity-50 hover:opacity-100 hover:text-rose-400 cursor-pointer"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 6: ダウンロード済 */}
      {activeTab === 'downloaded' &&
        (downloadedEntries.length === 0 ? (
          <div className="py-16 text-center space-y-3">
            <div
              className={`w-14 h-14 rounded-full mx-auto flex items-center justify-center ${
                isDark ? 'bg-white/[0.07] text-white/60' : 'bg-slate-200/80 text-slate-600'
              }`}
            >
              <Download size={24} />
            </div>
            <div className="text-lg font-extrabold">
              {isJa ? 'ダウンロード済みの曲はまだありません' : 'No downloaded tracks yet'}
            </div>
            <p className="text-xs opacity-60">
              {isJa
                ? '各楽曲のメニューからオフライン保存すると、ここに一覧表示されます。'
                : 'Save tracks for offline access from any song menu.'}
            </p>
          </div>
        ) : filteredDownloaded.length === 0 ? (
          <div className="py-12 text-center text-sm opacity-60">
            {isJa ? '絞り込みに一致するダウンロード曲はありません' : 'No matching downloaded tracks'}
          </div>
        ) : (
          <div className="space-y-1">
            {filteredDownloaded.map((entry, i) =>
              renderTrackRow(
                entry.track,
                i,
                filteredDownloaded.map((d) => d.track),
                {
                  onRemoveFromList: () => onRemoveDownloaded(entry.track.id),
                }
              )
            )}
          </div>
        ))}
      </motion.div>
      </AnimatePresence>
    </div>
  );
};
