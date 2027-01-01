import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Crosshair,
  Download,
  Languages,
  Loader2,
  Maximize2,
  RefreshCw,
  SlidersHorizontal,
  Timer,
  X,
} from 'lucide-react';
import {
  type MonochromeTrack,
  type LyricLine,
  type LyricWord,
  isUnsyncedLyricLines,
  buildMoraWeightedWordsForLine,
  formatLyricsToLrc,
} from '../proxyService';
import { globalAudio } from '../globalAudioManager';
import {
  normalizeMonochromeLyrics,
  findActiveLyricLineIndex,
  VOCAL_LEAD_SECONDS,
  LYRIC_OFFSET_CHANGED_EVENT,
  loadTrackLyricOffset,
  saveTrackLyricOffset,
  loadGlobalLyricOffset,
  saveGlobalLyricOffset,
  roundLyricOffsetStep,
  loadLyricsDisplayPrefs,
  saveLyricsDisplayPrefs,
  enrichLyricsHybrid,
  loadTrackLinearCalibration,
  saveTrackLinearCalibration,
  clearTrackLinearCalibration,
  computeTwoPointLinearCalibration,
  computePredictiveScrollIndex,
  type LyricsDisplayPrefs,
  type LyricEnrichmentItem,
  type TrackLinearCalibration,
  type TrackLinearCalibrationPoint,
} from './monochromeLyricsEngine';
import {
  PlainTapSyncRecorderCard,
  TwoPointCalibrationBanner,
} from './MusicLyricsCalibrationTools';
import {
  DEFAULT_LYRICS_ENGINE_SETTINGS,
  getEnabledNativeProviders,
  type LyricsEngineSettings,
  type LyricsSyncEngineMode,
  type NativeLyricsProviderId,
  type ResolvedLyricsBundle,
} from './multiSourceLyricsService';
import { MusicAmLyricsView } from './MusicAmLyricsView';
import {
  LyricsSyncModeSwitcher,
  MusicLyricsSourceFooter,
} from './MusicLyricsSourceFooter';

export interface MusicLyricsSidePanelProps {
  isOpen: boolean;
  onClose: () => void;
  onExpandFullscreen: () => void;
  track: MonochromeTrack | null;
  lyrics: LyricLine[];
  isLoadingLyrics: boolean;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  isDark: boolean;
  isJa: boolean;
  isRemoteMode?: boolean;
  onSeek: (seconds: number) => void;
  onRefetchLyrics?: () => void;
  onSaveTapSyncedLyrics?: (syncedLines: LyricLine[]) => void;
  lyricsEngineSettings?: LyricsEngineSettings;
  onChangeSyncEngineMode?: (mode: LyricsSyncEngineMode) => void;
  lyricsSourceMeta?: Omit<ResolvedLyricsBundle, 'lines'> | null;
  resolvedIsrc?: string;
  isSwitchingSource?: boolean;
  onCycleSwitchSource?: () => void;
  onSelectLyricsProvider?: (provider: NativeLyricsProviderId) => void;
  lyricsRefetchNonce?: number;
}

function formatOffset(sec: number): string {
  const rounded = roundLyricOffsetStep(sec, -12, 12);
  return rounded >= 0 ? `+${rounded.toFixed(2)}s` : `${rounded.toFixed(2)}s`;
}

const SidePanelTokenSweep: React.FC<{
  text: string;
  words?: LyricWord[];
  isDark: boolean;
}> = ({ text, words, isDark }) => {
  if (!words || words.length === 0) {
    return <span>{text}</span>;
  }

  const litColor = isDark ? 'rgba(255,255,255,0.98)' : 'rgba(15,23,42,0.98)';
  const dimColor = isDark ? 'rgba(255,255,255,0.34)' : 'rgba(15,23,42,0.28)';

  return (
    <span className="inline">
      {words.map((w, i) => (
        <span
          key={`${i}-${w.start}`}
          data-side-tok-idx={i}
          className="inline-block whitespace-pre-wrap max-w-full"
          style={{
            backgroundImage: `linear-gradient(90deg, ${litColor} 0%, ${litColor} var(--tok-p, 0%), ${dimColor} calc(var(--tok-p, 0%) + 12%), ${dimColor} 100%)`,
            WebkitBackgroundClip: 'text',
            backgroundClip: 'text',
            WebkitTextFillColor: 'transparent',
            color: 'transparent',
          }}
        >
          {w.text}
        </span>
      ))}
    </span>
  );
};

export const MusicLyricsSidePanel: React.FC<MusicLyricsSidePanelProps> = ({
  isOpen,
  onClose,
  onExpandFullscreen,
  track,
  lyrics,
  isLoadingLyrics,
  isPlaying,
  currentTime,
  duration,
  isDark,
  isJa,
  isRemoteMode = false,
  onSeek,
  onRefetchLyrics,
  onSaveTapSyncedLyrics,
  lyricsEngineSettings = DEFAULT_LYRICS_ENGINE_SETTINGS,
  onChangeSyncEngineMode,
  lyricsSourceMeta = null,
  resolvedIsrc,
  isSwitchingSource = false,
  onCycleSwitchSource,
  onSelectLyricsProvider,
  lyricsRefetchNonce = 0,
}) => {
  const [trackOffsetSec, setTrackOffsetSec] = useState<number>(() =>
    loadTrackLyricOffset(track, duration)
  );
  const [globalOffsetSec, setGlobalOffsetSec] = useState<number>(() => loadGlobalLyricOffset());
  const [linearCal, setLinearCal] = useState<TrackLinearCalibration | null>(() =>
    loadTrackLinearCalibration(track, duration)
  );
  const effectiveOffsetSec = roundLyricOffsetStep(trackOffsetSec + globalOffsetSec, -12, 12);

  const [offsetMenuOpen, setOffsetMenuOpen] = useState(false);
  const [twoPointActive, setTwoPointActive] = useState(false);
  const [twoPointP1, setTwoPointP1] = useState<TrackLinearCalibrationPoint | null>(null);
  const [twoPointError, setTwoPointError] = useState<string | null>(null);
  const [tapRecorderOpen, setTapRecorderOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [activeIndex, setActiveIndex] = useState<number>(-1);
  const [scrollTargetIndex, setScrollTargetIndex] = useState<number>(-1);
  const [displayPrefs, setDisplayPrefs] = useState<LyricsDisplayPrefs>(() =>
    loadLyricsDisplayPrefs(isJa ? 'ja' : 'en')
  );
  const [enrichmentItems, setEnrichmentItems] = useState<LyricEnrichmentItem[]>([]);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const lineRefs = useRef<Map<number, HTMLButtonElement>>(new Map());
  const manualScrollUntilRef = useRef<number>(0);
  const activeIndexRef = useRef<number>(-1);
  const scrollTargetRef = useRef<number>(-1);
  const offsetRef = useRef<number>(effectiveOffsetSec);
  const linearCalRef = useRef<TrackLinearCalibration | null>(linearCal);
  const remoteAnchorRef = useRef<{ time: number; capturedAt: number }>({
    time: currentTime,
    capturedAt: performance.now(),
  });
  offsetRef.current = effectiveOffsetSec;
  linearCalRef.current = linearCal;

  const syncMode = lyricsEngineSettings.syncEngineMode;
  const useAmLyricsView =
    syncMode === 'am-lyrics' && !twoPointActive && !tapRecorderOpen;
  const availableProviders = useMemo(
    () => getEnabledNativeProviders(lyricsEngineSettings),
    [lyricsEngineSettings]
  );

  // Keep remote playback anchor refreshed for smooth 60fps Cast lyrics clock
  useEffect(() => {
    remoteAnchorRef.current = { time: currentTime, capturedAt: performance.now() };
  }, [currentTime, isPlaying, isRemoteMode]);

  const getLivePlaybackTime = useCallback((): number => {
    if (isRemoteMode) {
      const anchor = remoteAnchorRef.current;
      if (!isPlaying) return anchor.time;
      const elapsed = Math.max(0, (performance.now() - anchor.capturedAt) / 1000);
      return Math.min(duration > 0 ? duration : anchor.time + elapsed, anchor.time + elapsed);
    }
    return isPlaying ? globalAudio.getCurrentTime() : currentTime;
  }, [isRemoteMode, isPlaying, currentTime, duration]);

  const isUnsynced = useMemo(
    () => Boolean(track?.lyricsUnsynced) || isUnsyncedLyricLines(lyrics),
    [track?.lyricsUnsynced, lyrics]
  );

  const syncedLines = useMemo(
    () => normalizeMonochromeLyrics(lyrics, duration),
    [lyrics, duration]
  );

  const effectiveWordsByLine = useMemo<Array<LyricWord[] | undefined>>(() => {
    return syncedLines.map((line, idx) => {
      if (line.isInterlude || line.isUnsynced) return undefined;
      if (line.hasTimedWords && line.words && line.words.length > 0) {
        return line.words;
      }
      const guide = line.embeddedPronunciation || enrichmentItems[idx]?.pronunciation || '';
      if (guide) {
        return buildMoraWeightedWordsForLine(line.text, line.time, line.endTime, {
          pronunciationGuide: guide,
          hasExplicitEndTime: line.hasExplicitEndTime,
        });
      }
      return line.words && line.words.length > 0
        ? line.words
        : buildMoraWeightedWordsForLine(line.text, line.time, line.endTime, {
            hasExplicitEndTime: line.hasExplicitEndTime,
          });
    });
  }, [syncedLines, enrichmentItems]);

  const effectiveWordsRef = useRef(effectiveWordsByLine);
  effectiveWordsRef.current = effectiveWordsByLine;

  // Reload per-track & global offset + 2-point linear calibration when track/duration changes
  useEffect(() => {
    setTrackOffsetSec(loadTrackLyricOffset(track, duration));
    setGlobalOffsetSec(loadGlobalLyricOffset());
    setLinearCal(loadTrackLinearCalibration(track, duration));
    setTwoPointActive(false);
    setTwoPointP1(null);
    setTwoPointError(null);
    setTapRecorderOpen(false);
  }, [track, duration]);

  useEffect(() => {
    const onOffsetChanged = () => {
      setTrackOffsetSec(loadTrackLyricOffset(track, duration));
      setGlobalOffsetSec(loadGlobalLyricOffset());
      setLinearCal(loadTrackLinearCalibration(track, duration));
    };
    window.addEventListener(LYRIC_OFFSET_CHANGED_EVENT, onOffsetChanged);
    return () => window.removeEventListener(LYRIC_OFFSET_CHANGED_EVENT, onOffsetChanged);
  }, [track, duration]);

  // Fetch optional translation/pronunciation when enabled
  useEffect(() => {
    if (!isOpen || !track || syncedLines.length === 0) {
      setEnrichmentItems([]);
      return;
    }
    if (!displayPrefs.showTranslation && !displayPrefs.showPronunciation) {
      setEnrichmentItems([]);
      return;
    }
    const controller = new AbortController();
    void enrichLyricsHybrid({
      trackId: track.id,
      trackTitle: track.title,
      artist: track.artist,
      lines: syncedLines,
      targetLang: displayPrefs.targetLang,
      needTranslation: displayPrefs.showTranslation,
      needPronunciation: displayPrefs.showPronunciation,
      signal: controller.signal,
    })
      .then((res) => {
        if (!controller.signal.aborted) setEnrichmentItems(res.items || []);
      })
      .catch(() => {
        // ignore enrichment errors in side panel
      });
    return () => {
      controller.abort();
    };
  }, [
    isOpen,
    track,
    syncedLines,
    displayPrefs.showTranslation,
    displayPrefs.showPronunciation,
    displayPrefs.targetLang,
  ]);

  // 60fps audio-clock sync & per-token wipe mutation + Step 4-4 Predictive Scroll Lookahead
  useEffect(() => {
    if (!isOpen || useAmLyricsView || syncedLines.length === 0 || isUnsynced) {
      setActiveIndex(-1);
      setScrollTargetIndex(-1);
      activeIndexRef.current = -1;
      scrollTargetRef.current = -1;
      return;
    }

    let rafId = 0;
    const tick = () => {
      const liveTime = getLivePlaybackTime();
      const cal = linearCalRef.current;
      const warped = cal ? cal.a * liveTime + cal.b : liveTime;
      const adjusted = Math.max(0, warped + offsetRef.current);
      const nextIdx = findActiveLyricLineIndex(syncedLines, adjusted);

      if (nextIdx !== activeIndexRef.current) {
        activeIndexRef.current = nextIdx;
        setActiveIndex(nextIdx);
      }

      const predictiveIdx = computePredictiveScrollIndex(syncedLines, nextIdx, adjusted);
      if (predictiveIdx !== scrollTargetRef.current) {
        scrollTargetRef.current = predictiveIdx;
        setScrollTargetIndex(predictiveIdx);
      }

      if (nextIdx >= 0) {
        const btn = lineRefs.current.get(nextIdx);
        const words = effectiveWordsRef.current[nextIdx];
        if (btn && words && words.length > 0) {
          const singTime = adjusted + VOCAL_LEAD_SECONDS;
          const spans = btn.querySelectorAll<HTMLElement>('[data-side-tok-idx]');
          for (let i = 0; i < spans.length && i < words.length; i++) {
            const w = words[i];
            let p: number;
            if (singTime <= w.start) p = 0;
            else if (singTime >= w.end) p = 1;
            else p = (singTime - w.start) / Math.max(0.04, w.end - w.start);
            const pctStr = p === 0 ? '0%' : p === 1 ? '100%' : `${(p * 100).toFixed(1)}%`;
            if (spans[i].dataset.lastPct !== pctStr) {
              spans[i].dataset.lastPct = pctStr;
              spans[i].style.setProperty('--tok-p', pctStr);
            }
          }
        }
      }

      if (isPlaying) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    tick();
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [isOpen, useAmLyricsView, syncedLines, isUnsynced, isPlaying, effectiveOffsetSec, linearCal, getLivePlaybackTime]);

  // Predictive auto-scroll cleanly into upper-center focus
  useEffect(() => {
    if (!isOpen || useAmLyricsView || scrollTargetIndex < 0 || isUnsynced) return;
    if (Date.now() < manualScrollUntilRef.current) return;
    const container = scrollRef.current;
    const btn = lineRefs.current.get(scrollTargetIndex);
    if (!container || !btn) return;
    const targetTop = btn.offsetTop - container.clientHeight * 0.34;
    container.scrollTo({
      top: Math.max(0, targetTop),
      behavior: 'smooth',
    });
  }, [scrollTargetIndex, isOpen, useAmLyricsView, isUnsynced]);

  if (!isOpen) return null;

  const adjustTrackOffset = (delta: number) => {
    if (!track) return;
    const next = saveTrackLyricOffset(track, trackOffsetSec + delta, duration);
    setTrackOffsetSec(next);
  };

  const adjustGlobalOffset = (delta: number) => {
    const next = saveGlobalLyricOffset(globalOffsetSec + delta);
    setGlobalOffsetSec(next);
  };

  const toggleTranslation = () => {
    const next = { ...displayPrefs, showTranslation: !displayPrefs.showTranslation };
    setDisplayPrefs(next);
    saveLyricsDisplayPrefs(next);
  };

  const handleCopyLyrics = () => {
    if (syncedLines.length === 0) return;
    const plain = syncedLines
      .filter((l) => !l.isInterlude)
      .map((l) => l.text)
      .join('\n');
    void navigator.clipboard?.writeText(plain).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    });
  };

  const handleDownloadLrc = () => {
    if (!track || lyrics.length === 0) return;
    const lrc = `[ti:${track.title}]\n[ar:${track.artist}]\n${formatLyricsToLrc(lyrics)}`;
    const blob = new Blob([lrc], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${track.title} - ${track.artist}.lrc`.replace(/[\\/:*?"<>|]+/g, '_');
    a.click();
    URL.revokeObjectURL(url);
  };

  const panelSurface = isDark
    ? 'bg-[#0b0d13]/92 border-white/[0.10] text-white'
    : 'bg-white/86 border-slate-900/[0.10] text-slate-900';

  const iconBtnClass = isDark
    ? 'text-white/60 hover:text-white hover:bg-white/[0.10]'
    : 'text-slate-500 hover:text-slate-950 hover:bg-slate-900/[0.08]';

  const iconBtnActiveClass = isDark
    ? 'bg-white text-zinc-950'
    : 'bg-slate-900 text-white';

  return (
    <aside
      aria-label={isJa ? '歌詞パネル' : 'Lyrics panel'}
      className={`absolute inset-y-0 right-0 z-30 w-full max-w-[390px] lg:static lg:z-10 lg:w-[370px] xl:w-[410px] shrink-0 border-l flex flex-col backdrop-blur-2xl backdrop-saturate-180 shadow-2xl lg:shadow-none overflow-hidden select-none ${panelSurface}`}
    >
      {/* Panel Header (matches Video 1 top bar: "歌詞" + clean action icons) */}
      <div
        className={`shrink-0 h-13 px-4 flex items-center justify-between gap-2 border-b ${
          isDark ? 'border-white/[0.08]' : 'border-slate-900/[0.08]'
        }`}
      >
        <span className="text-sm font-bold tracking-tight whitespace-nowrap truncate">
          {isJa ? '歌詞' : 'Lyrics'}
        </span>

        <div className="flex items-center gap-0.5 shrink-0">
          {track && onRefetchLyrics && (
            <button
              type="button"
              onClick={onRefetchLyrics}
              disabled={isLoadingLyrics}
              title={isJa ? 'キャッシュを破棄して歌詞を再取得' : 'Clear cache & refetch lyrics'}
              aria-label={isJa ? '歌詞を再取得' : 'Refetch lyrics'}
              className={`w-8 h-8 rounded-lg flex items-center justify-center transition cursor-pointer ${iconBtnClass}`}
            >
              <RefreshCw size={14} className={isLoadingLyrics ? 'animate-spin' : ''} />
            </button>
          )}

          {syncedLines.length > 0 && !isUnsynced && (
            <button
              type="button"
              onClick={() => setOffsetMenuOpen((v) => !v)}
              title={isJa ? 'タイミング補正・2点線形補正' : 'Sync timing & 2-point calibration'}
              aria-label={isJa ? 'タイミング補正' : 'Sync timing offset'}
              className={`w-8 h-8 rounded-lg flex items-center justify-center transition cursor-pointer ${
                offsetMenuOpen || effectiveOffsetSec !== 0 || linearCal || twoPointActive
                  ? iconBtnActiveClass
                  : iconBtnClass
              }`}
            >
              <SlidersHorizontal size={15} />
            </button>
          )}

          {syncedLines.length > 0 && onSaveTapSyncedLyrics && (
            <button
              type="button"
              onClick={() => setTapRecorderOpen((v) => !v)}
              title={isJa ? 'タップ記録モード（同期LRC作成）' : 'Tap-to-Sync LRC recorder'}
              aria-label={isJa ? 'タップ記録モード' : 'Tap-to-Sync recorder'}
              className={`w-8 h-8 rounded-lg flex items-center justify-center transition cursor-pointer ${
                tapRecorderOpen ? iconBtnActiveClass : iconBtnClass
              }`}
            >
              <Timer size={15} />
            </button>
          )}

          {syncedLines.length > 0 && (
            <button
              type="button"
              onClick={toggleTranslation}
              title={isJa ? '翻訳を表示 / 非表示' : 'Toggle translation'}
              aria-label={isJa ? '翻訳を表示 / 非表示' : 'Toggle translation'}
              className={`w-8 h-8 rounded-lg flex items-center justify-center transition cursor-pointer ${
                displayPrefs.showTranslation ? iconBtnActiveClass : iconBtnClass
              }`}
            >
              <Languages size={15} />
            </button>
          )}

          {syncedLines.length > 0 && (
            <>
              <button
                type="button"
                onClick={handleCopyLyrics}
                title={isJa ? '歌詞をコピー' : 'Copy lyrics'}
                aria-label={isJa ? '歌詞をコピー' : 'Copy lyrics'}
                className={`w-8 h-8 rounded-lg flex items-center justify-center transition cursor-pointer ${iconBtnClass}`}
              >
                {copied ? <Check size={15} className="text-emerald-400" /> : <Copy size={15} />}
              </button>
              <button
                type="button"
                onClick={handleDownloadLrc}
                title={isJa ? '.lrc 歌詞を保存' : 'Download .lrc'}
                aria-label={isJa ? '.lrc 歌詞を保存' : 'Download .lrc'}
                className={`w-8 h-8 rounded-lg flex items-center justify-center transition cursor-pointer ${iconBtnClass}`}
              >
                <Download size={15} />
              </button>
            </>
          )}

          <button
            type="button"
            onClick={onExpandFullscreen}
            title={isJa ? 'フルスクリーンで開く' : 'Open fullscreen player'}
            aria-label={isJa ? 'フルスクリーンで開く' : 'Open fullscreen player'}
            className={`w-8 h-8 rounded-lg flex items-center justify-center transition cursor-pointer ${iconBtnClass}`}
          >
            <Maximize2 size={15} />
          </button>

          <button
            type="button"
            onClick={onClose}
            title={isJa ? '歌詞パネルを閉じる' : 'Close lyrics panel'}
            aria-label={isJa ? '歌詞パネルを閉じる' : 'Close lyrics panel'}
            className={`w-8 h-8 rounded-lg flex items-center justify-center transition cursor-pointer ${iconBtnClass}`}
          >
            <X size={16} />
          </button>
        </div>
      </div>

      {/* Compact 3-Way Sync Engine Switcher Strip (am-lyrics / Native Multi / Classic LRCLIB) */}
      {onChangeSyncEngineMode && (
        <div
          className={`shrink-0 px-4 py-2 border-b flex items-center justify-between gap-2 ${
            isDark
              ? 'border-white/[0.08] bg-white/[0.02]'
              : 'border-slate-900/[0.08] bg-slate-900/[0.02]'
          }`}
        >
          <span className="text-[10.5px] font-semibold opacity-60 whitespace-nowrap">
            {isJa ? '同期方式' : 'Sync'}
          </span>
          <LyricsSyncModeSwitcher
            mode={syncMode}
            onChangeMode={onChangeSyncEngineMode}
            isDark={isDark}
            isJa={isJa}
            compact
          />
        </div>
      )}

      {/* Optional Compact Timing Offset & 2-Point Calibration Popover */}
      {offsetMenuOpen && syncedLines.length > 0 && !isUnsynced && (
        <div
          className={`shrink-0 px-4 py-3 border-b space-y-2 text-xs ${
            isDark
              ? 'border-white/[0.08] bg-white/[0.04]'
              : 'border-slate-900/[0.08] bg-slate-900/[0.03]'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="opacity-75">{isJa ? '曲別オフセット' : 'Track offset'}</span>
            <div className="flex items-center gap-1 font-mono tabular-nums">
              <button
                type="button"
                onClick={() => adjustTrackOffset(-0.05)}
                className="px-2 py-1 rounded-md bg-white/10 hover:bg-white/20 cursor-pointer"
              >
                -0.05
              </button>
              <button
                type="button"
                onClick={() => {
                  if (track) setTrackOffsetSec(saveTrackLyricOffset(track, 0, duration));
                }}
                className="min-w-[54px] px-1.5 py-1 rounded-md bg-white/5 text-center font-bold cursor-pointer"
              >
                {formatOffset(trackOffsetSec)}
              </button>
              <button
                type="button"
                onClick={() => adjustTrackOffset(0.05)}
                className="px-2 py-1 rounded-md bg-white/10 hover:bg-white/20 cursor-pointer"
              >
                +0.05
              </button>
            </div>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="opacity-75">{isJa ? '全体（Bluetooth）' : 'Global (BT)'}</span>
            <div className="flex items-center gap-1 font-mono tabular-nums">
              <button
                type="button"
                onClick={() => adjustGlobalOffset(-0.05)}
                className="px-2 py-1 rounded-md bg-white/10 hover:bg-white/20 cursor-pointer"
              >
                -0.05
              </button>
              <button
                type="button"
                onClick={() => setGlobalOffsetSec(saveGlobalLyricOffset(0))}
                className="min-w-[54px] px-1.5 py-1 rounded-md bg-white/5 text-center font-bold cursor-pointer"
              >
                {formatOffset(globalOffsetSec)}
              </button>
              <button
                type="button"
                onClick={() => adjustGlobalOffset(0.05)}
                className="px-2 py-1 rounded-md bg-white/10 hover:bg-white/20 cursor-pointer"
              >
                +0.05
              </button>
            </div>
          </div>
          <div className="pt-1.5 border-t border-white/[0.08] flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                setTwoPointActive((v) => !v);
                setTwoPointP1(null);
                setTwoPointError(null);
              }}
              className={`flex-1 h-8 px-2.5 rounded-lg text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 transition cursor-pointer ${
                twoPointActive
                  ? 'bg-sky-500 text-zinc-950'
                  : 'bg-white/10 hover:bg-white/18'
              }`}
            >
              <Crosshair size={13} />
              <span>{isJa ? '2点タップ線形補正' : '2-Point Tap Sync'}</span>
            </button>
            {linearCal && (
              <button
                type="button"
                onClick={() => {
                  clearTrackLinearCalibration(track, duration);
                  setLinearCal(null);
                }}
                className="h-8 px-2.5 rounded-lg bg-white/10 hover:bg-white/18 text-[11px] font-semibold cursor-pointer"
              >
                {isJa ? '解除' : 'Reset'}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Body: Lazy-Loaded am-lyrics Engine OR Native Synchronized Lyrics Stream */}
      {useAmLyricsView ? (
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden px-3 py-2">
          <MusicAmLyricsView
            track={track}
            durationSec={duration}
            isrc={resolvedIsrc || lyricsSourceMeta?.isrc}
            isPlaying={isPlaying}
            isDark={isDark}
            isJa={isJa}
            effectiveOffsetSec={effectiveOffsetSec}
            linearCal={linearCal}
            getLivePlaybackTime={getLivePlaybackTime}
            onSeek={onSeek}
            onFallbackToNative={
              onChangeSyncEngineMode ? () => onChangeSyncEngineMode('native-multi') : undefined
            }
            refetchNonce={lyricsRefetchNonce}
          />
        </div>
      ) : (
      <div
        ref={scrollRef}
        onWheel={() => {
          manualScrollUntilRef.current = Date.now() + 4500;
        }}
        onTouchStart={() => {
          manualScrollUntilRef.current = Date.now() + 4500;
        }}
        className="flex-1 min-h-0 overflow-y-auto px-5 py-8 space-y-5 scrollbar-none"
        style={{
          maskImage:
            'linear-gradient(to bottom, transparent 0%, black 10%, black 88%, transparent 100%)',
          WebkitMaskImage:
            'linear-gradient(to bottom, transparent 0%, black 10%, black 88%, transparent 100%)',
        }}
      >
        {!track ? (
          <div className="h-full flex flex-col items-center justify-center text-center opacity-55 text-xs space-y-2 py-16">
            <p>{isJa ? '楽曲を再生するとここに歌詞が表示されます' : 'Play a track to see synchronized lyrics'}</p>
          </div>
        ) : isLoadingLyrics && syncedLines.length <= 2 ? (
          <div className="flex items-center gap-2.5 opacity-70 text-sm font-medium py-12">
            <Loader2 size={17} className="animate-spin" />
            <span>{isJa ? '同期歌詞を取得中...' : 'Fetching synced lyrics...'}</span>
          </div>
        ) : syncedLines.length === 0 ? (
          <div className="space-y-3 py-12">
            <div className="opacity-55 text-sm font-semibold leading-relaxed">
              {isJa
                ? 'この楽曲の同期歌詞は見つかりませんでした'
                : 'No synchronized lyrics found for this track'}
            </div>
            {onRefetchLyrics && (
              <button
                type="button"
                onClick={onRefetchLyrics}
                className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw size={13} />
                <span>{isJa ? 'キャッシュを破棄して再取得' : 'Clear Cache & Refetch'}</span>
              </button>
            )}
            <MusicLyricsSourceFooter
              sourceId={lyricsSourceMeta?.providerId || 'none'}
              sourceLabel={lyricsSourceMeta?.sourceLabel || (isJa ? '未取得' : 'None')}
              granularity={lyricsSourceMeta?.granularity || 'plain'}
              songWriters={lyricsSourceMeta?.songWriters}
              availableProviders={availableProviders}
              isSwitching={isSwitchingSource}
              isDark={isDark}
              isJa={isJa}
              showCreditLine={lyricsEngineSettings.showFooterCredit}
              onCycleSwitch={onCycleSwitchSource}
              onSelectProvider={onSelectLyricsProvider}
              onSwitchToAmLyrics={
                onChangeSyncEngineMode ? () => onChangeSyncEngineMode('am-lyrics') : undefined
              }
            />
          </div>
        ) : isUnsynced ? (
          <div className="space-y-3.5 pb-16">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-[11px] font-medium opacity-60">
                {isJa ? '非同期歌詞（タイムスタンプなし）' : 'Unsynced lyrics'}
              </div>
              {onSaveTapSyncedLyrics && !tapRecorderOpen && (
                <button
                  type="button"
                  onClick={() => setTapRecorderOpen(true)}
                  className="px-2.5 py-1 rounded-lg bg-white/12 hover:bg-white/20 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Timer size={12} />
                  <span>{isJa ? 'タップで同期LRC化' : 'Tap to Sync'}</span>
                </button>
              )}
            </div>
            {tapRecorderOpen && onSaveTapSyncedLyrics && (
              <PlainTapSyncRecorderCard
                sourceLines={syncedLines}
                getLiveAudioTime={getLivePlaybackTime}
                isDark={isDark}
                isJa={isJa}
                onSave={(recorded) => {
                  onSaveTapSyncedLyrics(recorded);
                  setTapRecorderOpen(false);
                }}
                onClose={() => setTapRecorderOpen(false)}
              />
            )}
            {syncedLines.map((line, idx) => (
              <p
                key={`side-plain-${idx}`}
                className="text-lg font-bold leading-snug opacity-85 select-text"
              >
                {line.text}
              </p>
            ))}
            <MusicLyricsSourceFooter
              sourceId={lyricsSourceMeta?.providerId || 'lrclib'}
              sourceLabel={lyricsSourceMeta?.sourceLabel || 'LRCLIB'}
              granularity={lyricsSourceMeta?.granularity || 'plain'}
              songWriters={lyricsSourceMeta?.songWriters}
              availableProviders={availableProviders}
              isSwitching={isSwitchingSource}
              isDark={isDark}
              isJa={isJa}
              showCreditLine={lyricsEngineSettings.showFooterCredit}
              onCycleSwitch={onCycleSwitchSource}
              onSelectProvider={onSelectLyricsProvider}
              onSwitchToAmLyrics={
                onChangeSyncEngineMode ? () => onChangeSyncEngineMode('am-lyrics') : undefined
              }
            />
          </div>
        ) : (
          <div className="space-y-5 pb-[36vh]">
            <TwoPointCalibrationBanner
              active={twoPointActive}
              point1={twoPointP1}
              errorMsg={twoPointError}
              savedCalibration={linearCal}
              isDark={isDark}
              isJa={isJa}
              onCancel={() => {
                setTwoPointActive(false);
                setTwoPointP1(null);
                setTwoPointError(null);
              }}
              onResetSaved={() => {
                clearTrackLinearCalibration(track, duration);
                setLinearCal(null);
              }}
            />
            {tapRecorderOpen && onSaveTapSyncedLyrics && (
              <PlainTapSyncRecorderCard
                sourceLines={syncedLines.filter((l) => !l.isInterlude)}
                getLiveAudioTime={getLivePlaybackTime}
                isDark={isDark}
                isJa={isJa}
                onSave={(recorded) => {
                  onSaveTapSyncedLyrics(recorded);
                  setTapRecorderOpen(false);
                }}
                onClose={() => setTapRecorderOpen(false)}
              />
            )}
            {syncedLines.some((l) => Boolean(l.isCatalogFallback)) && (
              <div className="text-[11px] text-amber-400/90 font-medium">
                {isJa
                  ? '※ 内蔵カタログ抜粋歌詞（外部歌詞未取得時フォールバック）'
                  : 'Built-in catalog excerpt fallback'}
              </div>
            )}
            {syncedLines.map((line, idx) => {
              const isActive = idx === activeIndex;
              const dist = activeIndex >= 0 ? Math.abs(idx - activeIndex) : idx;
              const blurPx =
                twoPointActive || isActive
                  ? 0
                  : Math.min(2.2, 0.55 + Math.min(dist, 4) * 0.42);
              const opacity =
                twoPointActive || isActive
                  ? 1
                  : Math.max(0.24, 0.62 - Math.min(dist, 4) * 0.09);
              const trText = line.embeddedTranslation || enrichmentItems[idx]?.translation || '';

              return (
                <button
                  key={`side-${idx}-${line.time}`}
                  ref={(el) => {
                    if (el) lineRefs.current.set(idx, el);
                    else lineRefs.current.delete(idx);
                  }}
                  type="button"
                  onClick={() => {
                    if (twoPointActive) {
                      if (line.isInterlude) return;
                      const nowAudio = getLivePlaybackTime();
                      const captured = { lyricTime: line.time, audioTime: nowAudio };
                      if (!twoPointP1) {
                        setTwoPointP1(captured);
                        setTwoPointError(null);
                      } else {
                        const result = computeTwoPointLinearCalibration(twoPointP1, captured);
                        if (!result) {
                          setTwoPointError(
                            isJa
                              ? '1点目と3秒以上離れた別の行をタップしてください'
                              : 'Tap a line at least 3 seconds apart from Point 1'
                          );
                        } else {
                          saveTrackLinearCalibration(track, result, duration);
                          setLinearCal(result);
                          setTwoPointActive(false);
                          setTwoPointP1(null);
                          setTwoPointError(null);
                        }
                      }
                      return;
                    }
                    manualScrollUntilRef.current = 0;
                    const cal = linearCalRef.current;
                    const targetAudio = cal
                      ? (line.time - effectiveOffsetSec - cal.b) / cal.a
                      : line.time - effectiveOffsetSec;
                    onSeek(Math.max(0, targetAudio));
                  }}
                  style={{
                    filter: blurPx > 0 ? `blur(${blurPx.toFixed(1)}px)` : undefined,
                    opacity: line.isBackground ? opacity * 0.72 : opacity,
                  }}
                  className={`block w-full text-left tracking-tight cursor-pointer transition-all duration-300 hover:opacity-95 ${
                    twoPointActive ? 'rounded-xl px-2 py-1 hover:bg-sky-500/15' : ''
                  } ${
                    line.agent === 'v2' ? 'text-right' : 'text-left'
                  } ${
                    line.isBackground
                      ? 'text-[14px] sm:text-[15px] font-semibold italic leading-[1.35] -mt-2'
                      : isActive
                      ? 'text-[22px] sm:text-[24px] font-extrabold leading-[1.28]'
                      : 'text-[19px] sm:text-[20px] font-bold leading-[1.35]'
                  }`}
                >
                  {isActive ? (
                    <SidePanelTokenSweep
                      text={line.text}
                      words={effectiveWordsByLine[idx]}
                      isDark={isDark}
                    />
                  ) : (
                    <span>{line.text}</span>
                  )}
                  {displayPrefs.showTranslation && trText && (
                    <span className="block text-xs font-medium opacity-70 mt-1 leading-snug">
                      {trText}
                    </span>
                  )}
                </button>
              );
            })}
            <MusicLyricsSourceFooter
              sourceId={lyricsSourceMeta?.providerId || 'lrclib'}
              sourceLabel={lyricsSourceMeta?.sourceLabel || 'LRCLIB'}
              granularity={lyricsSourceMeta?.granularity || 'line'}
              songWriters={lyricsSourceMeta?.songWriters}
              availableProviders={availableProviders}
              isSwitching={isSwitchingSource}
              isDark={isDark}
              isJa={isJa}
              showCreditLine={lyricsEngineSettings.showFooterCredit}
              onCycleSwitch={onCycleSwitchSource}
              onSelectProvider={onSelectLyricsProvider}
              onSwitchToAmLyrics={
                onChangeSyncEngineMode ? () => onChangeSyncEngineMode('am-lyrics') : undefined
              }
            />
          </div>
        )}
      </div>
      )}
    </aside>
  );
};
