import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Calendar,
  Clock,
  Heart,
  ListPlus,
  Music,
  Search,
  Shuffle,
  Trash2,
  X,
} from 'lucide-react';
import type { MonochromeTrack } from '../proxyService';
import { RoundedPlayPauseIcon } from './MusicTransportIcons';

export interface PlayHistoryEntry {
  id: string;
  track: MonochromeTrack;
  playedAt: number;
}

/**
 * Safely migrates legacy `MonochromeTrack[]` history arrays or already-migrated
 * `PlayHistoryEntry[]` arrays into a clean timestamped timeline.
 */
export function normalizePlayHistoryStore(raw: unknown): PlayHistoryEntry[] {
  if (!Array.isArray(raw)) return [];
  const now = Date.now();
  const out: PlayHistoryEntry[] = [];
  raw.forEach((item, idx) => {
    if (!item || typeof item !== 'object') return;
    const rec = item as Record<string, unknown>;
    if (rec.track && typeof rec.track === 'object' && typeof rec.playedAt === 'number') {
      const tr = rec.track as MonochromeTrack;
      if (!tr.id || !tr.title) return;
      out.push({
        id: typeof rec.id === 'string' && rec.id ? rec.id : `${tr.id}-${rec.playedAt}-${idx}`,
        track: tr,
        playedAt: Number.isFinite(rec.playedAt) ? rec.playedAt : now - idx * 60_000,
      });
    } else if (typeof rec.id === 'string' && typeof rec.title === 'string') {
      // Legacy MonochromeTrack item without explicit playedAt
      const tr = item as MonochromeTrack;
      const fallbackTs = now - idx * 180_000;
      out.push({
        id: `legacy-${tr.id}-${fallbackTs}`,
        track: tr,
        playedAt: fallbackTs,
      });
    }
  });
  return out.sort((a, b) => b.playedAt - a.playedAt).slice(0, 120);
}

type PeriodFilter = 'all' | 'today' | 'yesterday' | 'week' | 'custom';

function startOfDayMs(ts: number): number {
  const d = new Date(ts);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

function formatDayGroupLabel(dayStartMs: number, todayStartMs: number, isJa: boolean): string {
  const diffDays = Math.round((todayStartMs - dayStartMs) / (24 * 60 * 60 * 1000));
  if (diffDays === 0) return isJa ? '今日' : 'Today';
  if (diffDays === 1) return isJa ? '昨日' : 'Yesterday';
  const d = new Date(dayStartMs);
  if (isJa) {
    return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
  }
  return d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
}

function formatClockTime(ts: number): string {
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function formatDateYmd(ts: number): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

function formatDurationSec(sec?: number): string {
  if (!sec || !Number.isFinite(sec) || sec <= 0) return '--:--';
  const total = Math.round(sec);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function timeInputToMinutes(val: string): number | null {
  if (!val || !/^\d{2}:\d{2}$/.test(val)) return null;
  const [h, m] = val.split(':').map(Number);
  return h * 60 + m;
}

export interface MusicRecentHistoryViewProps {
  entries: PlayHistoryEntry[];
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
  onExploreHome: () => void;
  onClearHistory: (mode: 'history-only' | 'history-and-taste') => void;
}

export const MusicRecentHistoryView: React.FC<MusicRecentHistoryViewProps> = ({
  entries,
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
  onExploreHome,
  onClearHistory,
}) => {
  const [query, setQuery] = useState('');
  const [period, setPeriod] = useState<PeriodFilter>('all');
  const [customDate, setCustomDate] = useState('');
  const [timeFrom, setTimeFrom] = useState('');
  const [timeTo, setTimeTo] = useState('');
  const [clearModalOpen, setClearModalOpen] = useState(false);
  const [clearChoice, setClearChoice] = useState<'history-only' | 'history-and-taste'>(
    'history-only'
  );

  const todayStartMs = startOfDayMs(Date.now());
  const yesterdayStartMs = todayStartMs - 24 * 60 * 60 * 1000;
  const weekStartMs = todayStartMs - 6 * 24 * 60 * 60 * 1000;

  const filteredEntries = useMemo(() => {
    const tokens = query
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);
    const fromMin = timeInputToMinutes(timeFrom);
    const toMin = timeInputToMinutes(timeTo);

    return entries.filter((entry) => {
      const dayMs = startOfDayMs(entry.playedAt);
      if (period === 'today' && dayMs !== todayStartMs) return false;
      if (period === 'yesterday' && dayMs !== yesterdayStartMs) return false;
      if (period === 'week' && dayMs < weekStartMs) return false;
      if (period === 'custom') {
        if (customDate && formatDateYmd(entry.playedAt) !== customDate) return false;
        if (fromMin !== null || toMin !== null) {
          const d = new Date(entry.playedAt);
          const mins = d.getHours() * 60 + d.getMinutes();
          if (fromMin !== null && toMin !== null) {
            if (fromMin <= toMin) {
              if (mins < fromMin || mins > toMin) return false;
            } else {
              // Overnight range e.g. 22:00 -> 04:00
              if (mins < fromMin && mins > toMin) return false;
            }
          } else if (fromMin !== null && mins < fromMin) {
            return false;
          } else if (toMin !== null && mins > toMin) {
            return false;
          }
        }
      }

      if (tokens.length === 0) return true;

      const d = new Date(entry.playedAt);
      const dayLabelJa = formatDayGroupLabel(dayMs, todayStartMs, true);
      const dayLabelEn = formatDayGroupLabel(dayMs, todayStartMs, false);
      const ymd = formatDateYmd(entry.playedAt);
      const slashDate = `${d.getMonth() + 1}/${d.getDate()}`;
      const jpShortDate = `${d.getMonth() + 1}月${d.getDate()}日`;
      const clock = formatClockTime(entry.playedAt);
      const dur = formatDurationSec(entry.track.duration);
      const durMin = entry.track.duration ? `${Math.floor(entry.track.duration / 60)}分` : '';

      const haystack = [
        entry.track.title,
        entry.track.artist,
        entry.track.album,
        entry.track.year ? String(entry.track.year) : '',
        entry.track.format,
        dayLabelJa,
        dayLabelEn,
        ymd,
        slashDate,
        jpShortDate,
        clock,
        `${d.getHours()}時`,
        dur,
        durMin,
      ]
        .join(' ')
        .toLowerCase();

      return tokens.every((tk) => haystack.includes(tk));
    });
  }, [entries, query, period, customDate, timeFrom, timeTo, todayStartMs, yesterdayStartMs, weekStartMs]);

  const groupedByDay = useMemo(() => {
    const groups = new Map<number, PlayHistoryEntry[]>();
    for (const entry of filteredEntries) {
      const dayKey = startOfDayMs(entry.playedAt);
      const arr = groups.get(dayKey);
      if (arr) {
        arr.push(entry);
      } else {
        groups.set(dayKey, [entry]);
      }
    }
    return Array.from(groups.entries()).sort((a, b) => b[0] - a[0]);
  }, [filteredEntries]);

  const filteredTrackList = useMemo(
    () => filteredEntries.map((e) => e.track),
    [filteredEntries]
  );

  const periodOptions: Array<{ id: PeriodFilter; label: string }> = [
    { id: 'all', label: isJa ? 'すべて' : 'All' },
    { id: 'today', label: isJa ? '今日' : 'Today' },
    { id: 'yesterday', label: isJa ? '昨日' : 'Yesterday' },
    { id: 'week', label: isJa ? '今週' : 'This Week' },
    { id: 'custom', label: isJa ? '日付・時間帯指定' : 'Date & Time' },
  ];

  const timePresets = [
    { label: isJa ? '朝 (06-12)' : 'Morning', from: '06:00', to: '11:59' },
    { label: isJa ? '昼 (12-18)' : 'Afternoon', from: '12:00', to: '17:59' },
    { label: isJa ? '夜 (18-24)' : 'Evening', from: '18:00', to: '23:59' },
    { label: isJa ? '深夜 (00-06)' : 'Late Night', from: '00:00', to: '05:59' },
  ];

  return (
    <div className="space-y-5 max-w-5xl mx-auto">
      {/* Header Row */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl sm:text-3xl font-black tracking-tight">
            {isJa ? '最近再生した項目' : 'Recently Played'}
          </h2>
          <p className="text-xs opacity-60 mt-1 font-mono tabular-nums">
            {filteredEntries.length === entries.length
              ? isJa
                ? `${entries.length} 件の再生履歴`
                : `${entries.length} history entries`
              : isJa
              ? `${filteredEntries.length} / ${entries.length} 件を表示中`
              : `Showing ${filteredEntries.length} of ${entries.length}`}
          </p>
        </div>

        {entries.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={filteredTrackList.length === 0}
              onClick={() => onPlayAll(filteredTrackList, false)}
              style={{ backgroundColor: accentHex, color: 'var(--music-accent-fg, #ffffff)' }}
              className="music-alive-btn music-transport-press inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-bold cursor-pointer hover:brightness-110 disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              <RoundedPlayPauseIcon isPlaying={false} size={14} />
              <span>{isJa ? 'すべて再生' : 'Play All'}</span>
            </button>
            <button
              type="button"
              disabled={filteredTrackList.length === 0}
              onClick={() => onPlayAll(filteredTrackList, true)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-bold cursor-pointer transition disabled:opacity-40 whitespace-nowrap shrink-0 ${
                isDark
                  ? 'bg-white/10 hover:bg-white/16 text-white'
                  : 'bg-slate-900/8 hover:bg-slate-900/14 text-slate-900'
              }`}
            >
              <Shuffle size={13} />
              <span>{isJa ? 'シャッフル' : 'Shuffle'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setClearChoice('history-only');
                setClearModalOpen(true);
              }}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-bold border cursor-pointer transition whitespace-nowrap shrink-0 ${
                isDark
                  ? 'bg-white/[0.06] hover:bg-rose-500/15 border-white/12 hover:border-rose-400/40 text-white/85 hover:text-rose-200'
                  : 'bg-white hover:bg-rose-50 border-slate-300 hover:border-rose-300 text-slate-800 hover:text-rose-700'
              }`}
            >
              <Trash2 size={13} />
              <span>{isJa ? '履歴を消去' : 'Clear History'}</span>
            </button>
          </div>
        )}
      </div>

      {/* Unified Search Bar + Period Filter */}
      {entries.length > 0 && (
        <div className="space-y-2.5">
          <div className="flex flex-col md:flex-row md:items-center gap-2.5">
            <div
              className={`flex-1 flex items-center gap-2 px-3.5 h-10 rounded-xl border transition ${
                isDark
                  ? 'bg-white/[0.05] border-white/12 focus-within:border-white/30'
                  : 'bg-white border-slate-300/90 focus-within:border-slate-500'
              }`}
            >
              <Search size={15} className="opacity-55 shrink-0" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={
                  isJa
                    ? '曲名・歌手・いつ見たか（今日/12/31）・時刻（23:）・曲長で検索...'
                    : 'Search by song, artist, date (Today/12/31), time (23:), duration...'
                }
                className="flex-1 min-w-0 bg-transparent text-xs sm:text-sm outline-none placeholder:opacity-45"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label={isJa ? '検索をクリア' : 'Clear filter'}
                  className="p-1 rounded-full opacity-60 hover:opacity-100 cursor-pointer"
                >
                  <X size={14} />
                </button>
              )}
            </div>

            <div
              className={`flex items-center gap-1 p-1 rounded-full border overflow-x-auto shrink-0 ${
                isDark ? 'bg-white/[0.05] border-white/10' : 'bg-slate-100 border-slate-200'
              }`}
            >
              {periodOptions.map((opt) => {
                const active = period === opt.id;
                return (
                  <motion.button
                    key={opt.id}
                    type="button"
                    whileTap={{ scale: 0.94 }}
                    transition={{ type: 'spring', stiffness: 560, damping: 32 }}
                    onClick={() => setPeriod(opt.id)}
                    style={
                      active
                        ? { color: 'var(--music-accent-fg, #ffffff)' }
                        : undefined
                    }
                    className={`relative px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                      active
                        ? ''
                        : isDark
                        ? 'text-white/65 hover:text-white'
                        : 'text-slate-600 hover:text-slate-950'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="music-history-period-pill"
                        style={{ backgroundColor: accentHex }}
                        transition={{ type: 'spring', stiffness: 520, damping: 36, mass: 0.65 }}
                        className="absolute inset-0 rounded-full shadow-sm"
                      />
                    )}
                    <span className="relative z-10">{opt.label}</span>
                  </motion.button>
                );
              })}
            </div>
          </div>

          {/* Expandable Custom Date & Time Range Row */}
          <AnimatePresence initial={false}>
          {period === 'custom' && (
            <motion.div
              key="history-custom-date"
              initial={{ opacity: 0, y: -6, scale: 0.985 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -6, scale: 0.985 }}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
              className={`os-fps-layer rounded-xl border p-3 flex flex-wrap items-center gap-3 ${
                isDark ? 'bg-white/[0.04] border-white/10' : 'bg-slate-50 border-slate-200'
              }`}
            >
              <label className="inline-flex items-center gap-2 text-xs">
                <Calendar size={14} className="opacity-65" />
                <span className="opacity-70">{isJa ? '日付' : 'Date'}</span>
                <input
                  type="date"
                  value={customDate}
                  onChange={(e) => setCustomDate(e.target.value)}
                  className={`px-2.5 py-1.5 rounded-lg border text-xs font-mono outline-none ${
                    isDark
                      ? 'bg-black/40 border-white/15 text-white'
                      : 'bg-white border-slate-300 text-slate-900'
                  }`}
                />
              </label>

              <div className="inline-flex items-center gap-2 text-xs">
                <Clock size={14} className="opacity-65" />
                <span className="opacity-70">{isJa ? '時間帯' : 'Time'}</span>
                <input
                  type="time"
                  value={timeFrom}
                  onChange={(e) => setTimeFrom(e.target.value)}
                  className={`px-2 py-1.5 rounded-lg border text-xs font-mono outline-none ${
                    isDark
                      ? 'bg-black/40 border-white/15 text-white'
                      : 'bg-white border-slate-300 text-slate-900'
                  }`}
                />
                <span className="opacity-50">〜</span>
                <input
                  type="time"
                  value={timeTo}
                  onChange={(e) => setTimeTo(e.target.value)}
                  className={`px-2 py-1.5 rounded-lg border text-xs font-mono outline-none ${
                    isDark
                      ? 'bg-black/40 border-white/15 text-white'
                      : 'bg-white border-slate-300 text-slate-900'
                  }`}
                />
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {timePresets.map((pr) => (
                  <button
                    key={pr.label}
                    type="button"
                    onClick={() => {
                      setTimeFrom(pr.from);
                      setTimeTo(pr.to);
                    }}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition cursor-pointer ${
                      timeFrom === pr.from && timeTo === pr.to
                        ? isDark
                          ? 'bg-white/15 border-white/30 text-white'
                          : 'bg-slate-900 text-white border-slate-900'
                        : isDark
                        ? 'border-white/10 text-white/65 hover:text-white hover:bg-white/10'
                        : 'border-slate-300 text-slate-600 hover:bg-slate-200/70'
                    }`}
                  >
                    {pr.label}
                  </button>
                ))}
                {(customDate || timeFrom || timeTo) && (
                  <button
                    type="button"
                    onClick={() => {
                      setCustomDate('');
                      setTimeFrom('');
                      setTimeTo('');
                    }}
                    className="text-[11px] underline opacity-65 hover:opacity-100 cursor-pointer ml-1"
                  >
                    {isJa ? '条件リセット' : 'Reset'}
                  </button>
                )}
              </div>
            </motion.div>
          )}
          </AnimatePresence>
        </div>
      )}

      {/* Timeline List Grouped by Date */}
      {entries.length === 0 ? (
        <div
          className={`rounded-2xl border border-dashed p-12 text-center space-y-3 ${
            isDark ? 'border-white/15 text-white/65' : 'border-slate-300 text-slate-600'
          }`}
        >
          <p className="text-sm font-medium">
            {isJa ? '最近再生した楽曲はまだありません。' : 'No recently played tracks yet.'}
          </p>
          <button
            type="button"
            onClick={onExploreHome}
            style={{ backgroundColor: accentHex, color: 'var(--music-accent-fg, #ffffff)' }}
            className="music-alive-btn px-4 py-2 rounded-full text-xs font-bold cursor-pointer"
          >
            {isJa ? 'ホームで曲を探す' : 'Explore Home'}
          </button>
        </div>
      ) : groupedByDay.length === 0 ? (
        <div
          className={`rounded-2xl border border-dashed p-10 text-center space-y-2 ${
            isDark ? 'border-white/15 text-white/65' : 'border-slate-300 text-slate-600'
          }`}
        >
          <p className="text-sm font-semibold">
            {isJa ? '条件に一致する再生履歴が見つかりません' : 'No matching history entries'}
          </p>
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setPeriod('all');
              setCustomDate('');
              setTimeFrom('');
              setTimeTo('');
            }}
            className="text-xs underline opacity-80 hover:opacity-100 cursor-pointer"
          >
            {isJa ? '検索・期間フィルタをクリア' : 'Clear search & filters'}
          </button>
        </div>
      ) : (
        <div className="space-y-6">
          {groupedByDay.map(([dayMs, dayEntries]) => (
            <section key={dayMs} className="space-y-2">
              <h3 className="text-xs font-semibold opacity-55 px-1">
                {formatDayGroupLabel(dayMs, todayStartMs, isJa)}
              </h3>
              <div
                className={`rounded-2xl border overflow-hidden divide-y ${
                  isDark
                    ? 'border-white/10 bg-white/[0.025] divide-white/[0.06]'
                    : 'border-slate-200 bg-white divide-slate-100'
                }`}
              >
                {dayEntries.map((entry) => {
                  const tr = entry.track;
                  const isCurrent = currentTrackId === tr.id;
                  const isFav = favoriteTrackIds.has(tr.id);
                  const formatText = tr.format || (tr.qualityTier === 'ULTRA HD' ? 'FLAC' : '');

                  return (
                    <div
                      key={entry.id}
                      onClick={() => onPlayTrack(tr, filteredTrackList)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onPlayTrack(tr, filteredTrackList);
                        }
                      }}
                      className={`music-glass-row-enter group flex items-center gap-3 px-3.5 py-2.5 transition-colors cursor-pointer ${
                        isCurrent
                          ? isDark
                            ? 'bg-white/[0.09]'
                            : 'bg-slate-900/[0.06]'
                          : isDark
                          ? 'hover:bg-white/[0.05]'
                          : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="relative w-11 h-11 rounded-lg overflow-hidden bg-white/10 shrink-0 flex items-center justify-center">
                        {tr.artworkUrl ? (
                          <img
                            src={tr.artworkUrl}
                            alt={tr.title}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <Music size={17} className="opacity-45" />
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
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            style={isCurrent ? { color: accentHex } : undefined}
                            className="text-sm font-semibold truncate"
                          >
                            {tr.title}
                          </span>
                          {formatText && (
                            <span className="text-[10px] font-mono uppercase opacity-45 shrink-0">
                              {formatText}
                            </span>
                          )}
                        </div>
                        <div className="text-xs opacity-60 truncate mt-0.5">
                          {tr.artist}
                          {tr.year > 1950 ? ` · ${tr.year}` : ''}
                        </div>
                      </div>

                      {/* Played Clock Time + Track Duration (tabular-nums) */}
                      <div className="flex items-center gap-4 sm:gap-6 shrink-0">
                        <span
                          title={new Date(entry.playedAt).toLocaleString(isJa ? 'ja-JP' : 'en-US')}
                          className="text-xs font-mono tabular-nums opacity-60"
                        >
                          {formatClockTime(entry.playedAt)}
                        </span>
                        <span className="text-xs font-mono tabular-nums opacity-55 w-10 text-right hidden sm:inline">
                          {formatDurationSec(tr.duration)}
                        </span>
                      </div>

                      {/* Row Actions */}
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleFavorite(tr);
                          }}
                          aria-label={isJa ? 'お気に入り' : 'Favorite'}
                          className={`w-8 h-8 rounded-full flex items-center justify-center transition cursor-pointer ${
                            isFav
                              ? 'text-rose-500'
                              : 'opacity-40 group-hover:opacity-80 hover:!opacity-100'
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
                          className="w-8 h-8 rounded-full flex items-center justify-center opacity-40 group-hover:opacity-80 hover:!opacity-100 transition cursor-pointer"
                        >
                          <ListPlus size={15} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      {/* Selective History Deletion Modal */}
      {clearModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setClearModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={isJa ? '再生履歴を消去' : 'Clear Listening History'}
            onClick={(e) => e.stopPropagation()}
            className={`w-full max-w-md rounded-2xl border p-5 sm:p-6 shadow-2xl space-y-4 ${
              isDark
                ? 'bg-[#15161c] border-white/15 text-white'
                : 'bg-white border-slate-200 text-slate-900'
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-extrabold">
                  {isJa ? '再生履歴を消去しますか？' : 'Clear Listening History?'}
                </h3>
                <p className="text-xs opacity-65 mt-1">
                  {isJa
                    ? '履歴一覧のみを消すか、おすすめの学習データも一緒にリセットするか選べます。'
                    : 'Choose whether to clear only the visible history list or also reset recommendation learning.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setClearModalOpen(false)}
                aria-label={isJa ? '閉じる' : 'Close'}
                className="p-1 rounded-full opacity-60 hover:opacity-100 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => setClearChoice('history-only')}
                className={`w-full text-left rounded-xl border p-3.5 transition cursor-pointer ${
                  clearChoice === 'history-only'
                    ? isDark
                      ? 'border-cyan-400/60 bg-cyan-500/12'
                      : 'border-cyan-500 bg-cyan-50'
                    : isDark
                    ? 'border-white/12 bg-white/[0.03] hover:bg-white/[0.06]'
                    : 'border-slate-200 bg-slate-50 hover:bg-slate-100'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs sm:text-sm font-bold">
                    {isJa ? '履歴のみを消去' : 'Clear history list only'}
                  </span>
                  <span
                    className={`w-4 h-4 rounded-full border-2 flex items-center justify-center ${
                      clearChoice === 'history-only' ? 'border-cyan-400' : 'border-current opacity-35'
                    }`}
                  >
                    {clearChoice === 'history-only' && (
                      <span className="w-2 h-2 rounded-full bg-cyan-400" />
                    )}
                  </span>
                </div>
                <p className="text-[11px] opacity-65 mt-1 leading-relaxed">
                  {isJa
                    ? '「最近再生した項目」の一覧だけを消去します。ホームのおすすめ傾向や嗜好学習はそのまま維持されます。'
                    : 'Clears the Recently Played timeline only. Keeps your personalized home mix & taste profile intact.'}
                </p>
              </button>

              <button
                type="button"
                onClick={() => setClearChoice('history-and-taste')}
                className={`w-full text-left rounded-xl border p-3.5 transition cursor-pointer ${
                  clearChoice === 'history-and-taste'
                    ? isDark
                      ? 'border-rose-400/60 bg-rose-500/12'
                      : 'border-rose-500 bg-rose-50'
                    : isDark
                    ? 'border-white/12 bg-white/[0.03] hover:bg-white/[0.06]'
                    : 'border-slate-200 bg-slate-50 hover:bg-slate-100'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs sm:text-sm font-bold">
                    {isJa ? '履歴とおすすめ学習を一緒に消去' : 'Clear history & recommendation data'}
                  </span>
                  <span
                    className={`w-4 h-4 rounded-full border-2 flex items-center justify-center ${
                      clearChoice === 'history-and-taste'
                        ? 'border-rose-400'
                        : 'border-current opacity-35'
                    }`}
                  >
                    {clearChoice === 'history-and-taste' && (
                      <span className="w-2 h-2 rounded-full bg-rose-400" />
                    )}
                  </span>
                </div>
                <p className="text-[11px] opacity-65 mt-1 leading-relaxed">
                  {isJa
                    ? '再生履歴に加えて、ローカルのおすすめ学習（よく聴く歌手・ジャンル・年代の記録）もすべて初期化します。'
                    : 'Removes play history and resets your local recommendation taste profile back to default.'}
                </p>
              </button>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setClearModalOpen(false)}
                className={`px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
                  isDark ? 'bg-white/10 hover:bg-white/15' : 'bg-slate-100 hover:bg-slate-200'
                }`}
              >
                {isJa ? 'キャンセル' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={() => {
                  onClearHistory(clearChoice);
                  setClearModalOpen(false);
                }}
                className={`px-4 py-2 rounded-xl text-xs font-bold text-white cursor-pointer transition ${
                  clearChoice === 'history-and-taste'
                    ? 'bg-rose-600 hover:bg-rose-500'
                    : 'bg-cyan-600 hover:bg-cyan-500'
                }`}
              >
                {clearChoice === 'history-and-taste'
                  ? isJa
                    ? '履歴とおすすめを消去'
                    : 'Clear History & Taste'
                  : isJa
                  ? '履歴のみを消去'
                  : 'Clear History Only'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
