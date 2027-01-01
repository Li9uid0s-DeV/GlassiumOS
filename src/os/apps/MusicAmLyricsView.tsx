// -------------------------------------------------------------------------
// GlassiumOS Lazy-Loaded @uimaxbai/am-lyrics Integration Wrapper
// - Dynamically imports '@uimaxbai/am-lyrics' (MPL-2.0, unmodified npm dep)
//   ONLY when the user selects 'am-lyrics' sync mode (0 KB initial load).
// - Drives 60fps currentTime (ms) from GlassiumOS's live local/remote clock
//   with per-track/global offset and 2-point linear calibration applied.
// - Bridges 'line-click' events back to GlassiumOS onSeek with inverse math.
// -------------------------------------------------------------------------

import React, { useEffect, useRef, useState } from 'react';
import { Loader2, RefreshCw } from 'lucide-react';
import type { MonochromeTrack } from '../proxyService';
import type { TrackLinearCalibration } from './monochromeLyricsEngine';

interface AmLyricsHostElement extends HTMLElement {
  query?: string;
  isrc?: string;
  songTitle?: string;
  songArtist?: string;
  songAlbum?: string;
  songDurationMs?: number;
  highlightColor?: string;
  fontFamily?: string;
  autoScroll?: boolean;
  interpolate?: boolean;
  paused?: boolean;
  noBlur?: boolean;
  reducedMotion?: boolean;
  focusStyle?: 'default' | 'bright' | 'dark';
  autoSnapAfterScroll?: boolean;
  currentTime: number;
}

let amLyricsImportPromise: Promise<void> | null = null;

function ensureAmLyricsLoaded(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (customElements.get('am-lyrics')) return Promise.resolve();
  if (!amLyricsImportPromise) {
    amLyricsImportPromise = import('@uimaxbai/am-lyrics/am-lyrics.js')
      .then(() => undefined)
      .catch((err) => {
        amLyricsImportPromise = null;
        throw err;
      });
  }
  return amLyricsImportPromise;
}

export interface MusicAmLyricsViewProps {
  track: MonochromeTrack | null;
  durationSec: number;
  isrc?: string;
  isPlaying: boolean;
  isDark?: boolean;
  isJa: boolean;
  reducedMotion?: boolean;
  effectiveOffsetSec: number;
  linearCal: TrackLinearCalibration | null;
  getLivePlaybackTime: () => number;
  onSeek: (seconds: number) => void;
  onFallbackToNative?: () => void;
  refetchNonce?: number;
}

export const MusicAmLyricsView: React.FC<MusicAmLyricsViewProps> = ({
  track,
  durationSec,
  isrc,
  isPlaying,
  isDark = true,
  isJa,
  reducedMotion = false,
  effectiveOffsetSec,
  linearCal,
  getLivePlaybackTime,
  onSeek,
  onFallbackToNative,
  refetchNonce = 0,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const elRef = useRef<AmLyricsHostElement | null>(null);
  const [ready, setReady] = useState<boolean>(() =>
    typeof window !== 'undefined' && Boolean(customElements.get('am-lyrics'))
  );
  const [loadError, setLoadError] = useState<string | null>(null);

  const offsetRef = useRef(effectiveOffsetSec);
  const linearCalRef = useRef(linearCal);
  const onSeekRef = useRef(onSeek);
  const getLiveRef = useRef(getLivePlaybackTime);

  offsetRef.current = effectiveOffsetSec;
  linearCalRef.current = linearCal;
  onSeekRef.current = onSeek;
  getLiveRef.current = getLivePlaybackTime;

  useEffect(() => {
    let active = true;
    if (ready) return;
    ensureAmLyricsLoaded()
      .then(() => {
        if (active) {
          setReady(true);
          setLoadError(null);
        }
      })
      .catch((err) => {
        if (active) {
          setLoadError(err instanceof Error ? err.message : 'Failed to load am-lyrics');
        }
      });
    return () => {
      active = false;
    };
  }, [ready]);

  // Mount & synchronize <am-lyrics> custom element properties & line-click event
  useEffect(() => {
    if (!ready || !mountRef.current || !track) return;
    const host = mountRef.current;
    host.innerHTML = '';

    const el = document.createElement('am-lyrics') as AmLyricsHostElement;
    el.style.display = 'block';
    el.style.width = '100%';
    el.style.height = '100%';
    el.style.background = 'transparent';
    el.style.setProperty('--am-lyrics-highlight-color', isDark ? '#ffffff' : '#0f172a');
    el.style.setProperty(
      '--am-lyrics-hover-bg',
      isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.07)'
    );

    el.songTitle = track.title;
    el.songArtist = track.artist;
    if (track.album && track.album !== 'Single / Album') {
      el.songAlbum = track.album;
    }
    el.query = `${track.title} ${track.artist}`.trim();
    if (isrc) {
      el.isrc = isrc;
    }
    const effectiveDurSec = durationSec > 10 ? durationSec : track.duration > 10 ? track.duration : 0;
    if (effectiveDurSec > 10) {
      el.songDurationMs = Math.round(effectiveDurSec * 1000);
    }

    el.highlightColor = isDark ? '#ffffff' : '#0f172a';
    el.fontFamily = 'inherit';
    el.autoScroll = true;
    el.autoSnapAfterScroll = true;
    el.interpolate = true;
    el.paused = !isPlaying;
    el.noBlur = Boolean(reducedMotion);
    el.reducedMotion = Boolean(reducedMotion);
    el.focusStyle = isDark ? 'default' : 'dark';

    const rawInit = getLiveRef.current();
    const calInit = linearCalRef.current;
    const calibratedInit = calInit ? calInit.a * rawInit + calInit.b : rawInit;
    el.currentTime = Math.max(0, (calibratedInit + offsetRef.current) * 1000);

    const handleLineClick = (evt: Event) => {
      const detail = (evt as CustomEvent<{ timestamp?: number }>).detail;
      if (typeof detail?.timestamp !== 'number' || !Number.isFinite(detail.timestamp)) return;
      const lyricTimeSec = detail.timestamp / 1000;
      const cal = linearCalRef.current;
      const targetAudio = cal
        ? (lyricTimeSec - offsetRef.current - cal.b) / cal.a
        : lyricTimeSec - offsetRef.current;
      onSeekRef.current(Math.max(0, targetAudio));
    };

    el.addEventListener('line-click', handleLineClick);
    host.appendChild(el);
    elRef.current = el;

    return () => {
      el.removeEventListener('line-click', handleLineClick);
      elRef.current = null;
      host.innerHTML = '';
    };
  }, [
    ready,
    track?.id,
    track?.title,
    track?.artist,
    track?.album,
    isrc,
    Math.round(durationSec > 10 ? durationSec / 3 : 0), // eslint-disable-line react-hooks/exhaustive-deps
    refetchNonce,
    isDark,
  ]);

  // Keep reactive visual/paused props updated without recreating the custom element
  useEffect(() => {
    const el = elRef.current;
    if (!el) return;
    el.paused = !isPlaying;
    el.noBlur = Boolean(reducedMotion);
    el.reducedMotion = Boolean(reducedMotion);
    el.highlightColor = isDark ? '#ffffff' : '#0f172a';
    el.focusStyle = isDark ? 'default' : 'dark';
  }, [isPlaying, reducedMotion, isDark]);

  // High-precision 60fps clock push to <am-lyrics> (supports Cast remote clock, offsets & 2-pt calibration)
  useEffect(() => {
    if (!ready || !track) return;
    let rafId = 0;

    const pushTime = () => {
      const el = elRef.current;
      if (el) {
        const rawTime = getLiveRef.current();
        const cal = linearCalRef.current;
        const calibrated = cal ? cal.a * rawTime + cal.b : rawTime;
        const adjustedMs = Math.max(0, (calibrated + offsetRef.current) * 1000);
        el.currentTime = adjustedMs;
      }
      if (isPlaying) {
        rafId = requestAnimationFrame(pushTime);
      }
    };

    pushTime();
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [ready, track, isPlaying, effectiveOffsetSec, linearCal]);

  if (!track) {
    return (
      <div
        className={`flex-1 flex items-center justify-center text-sm font-medium ${
          isDark ? 'text-white/50' : 'text-slate-500'
        }`}
      >
        {isJa ? '楽曲を再生すると同期歌詞が表示されます' : 'Play a track to display synced lyrics'}
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-3 px-6 text-center">
        <p className={`text-sm font-semibold ${isDark ? 'text-white/80' : 'text-slate-800'}`}>
          {isJa
            ? 'am-lyrics エンジンの読み込みに失敗しました'
            : 'Failed to load am-lyrics engine'}
        </p>
        <p className={`text-xs ${isDark ? 'text-white/50' : 'text-slate-500'}`}>{loadError}</p>
        {onFallbackToNative && (
          <button
            type="button"
            onClick={onFallbackToNative}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
              isDark
                ? 'bg-white/12 hover:bg-white/20 text-white'
                : 'bg-slate-900/10 hover:bg-slate-900/18 text-slate-900'
            }`}
          >
            <RefreshCw size={13} />
            <span>{isJa ? 'ネイティブ同期へ切り替え' : 'Switch to Native Sync'}</span>
          </button>
        )}
      </div>
    );
  }

  if (!ready) {
    return (
      <div
        className={`flex-1 flex items-center justify-center gap-2.5 text-sm font-semibold ${
          isDark ? 'text-white/65' : 'text-slate-600'
        }`}
      >
        <Loader2 size={18} className="animate-spin" />
        <span>{isJa ? 'am-lyrics を準備中…' : 'Loading am-lyrics…'}</span>
      </div>
    );
  }

  return (
    <div
      ref={mountRef}
      className="flex-1 min-h-0 h-full w-full overflow-hidden"
      style={{ colorScheme: isDark ? 'dark' : 'light' }}
    />
  );
};
