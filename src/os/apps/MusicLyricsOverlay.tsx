import React, { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { motion } from 'framer-motion';
import { Icon } from '../Icon';
import { MaterialSymbol } from '../MaterialSymbols';
import { useOS } from '../OSContext';
import {
  isUnsyncedLyricLines,
  type MonochromeTrack,
  type LyricLine,
} from '../proxyService';
import { globalAudio } from '../globalAudioManager';
import {
  PhysilyricsConfig,
  PhysilyricsAmbientCanvas,
  PhysilyricsExitLine,
  PhysilyricsSettingsPanel,
  SnowAccumulationCap,
  FrostCrystalCap,
  ActiveLineWordAura,
  getPhysilyricsMaterialClass,
  resolveAmbientParticleMode,
  resolveLineExitEffect,
  getExitDurationMs,
  resolveActiveLineOverlay,
  hasHeartTrigger,
  type ResolvedExitEffect,
  type Luminous3DMode,
} from './PhysilyricsEngine';
import { Luminous3DLyricsCanvas } from './Luminous3DLyricsCanvas';
import {
  type LyricEnrichmentItem,
  type LyricsDisplayPrefs,
  type MonochromeSyncedLine,
  computeLineProgress,
  enrichLyricsHybrid,
  findActiveLyricLineIndex,
  loadLyricsDisplayPrefs,
  normalizeMonochromeLyrics,
  saveLyricsDisplayPrefs,
} from './monochromeLyricsEngine';

export type LyricsGraphicsPreset = 'brick' | 'potato' | 'low' | 'medium' | 'high' | 'ultra';

const GFX_STORAGE_KEY = 'glassium_lyrics_gfx_preset_v1';
const VALID_PRESETS: ReadonlySet<string> = new Set([
  'brick',
  'potato',
  'low',
  'medium',
  'high',
  'ultra',
]);

export function loadLyricsGraphicsPreset(): LyricsGraphicsPreset {
  if (typeof window === 'undefined') return 'medium';
  try {
    const raw = localStorage.getItem(GFX_STORAGE_KEY);
    if (raw && VALID_PRESETS.has(raw)) return raw as LyricsGraphicsPreset;
  } catch {
    // ignore
  }
  return 'medium';
}

export function saveLyricsGraphicsPreset(preset: LyricsGraphicsPreset): void {
  try {
    localStorage.setItem(GFX_STORAGE_KEY, preset);
  } catch {
    // ignore
  }
}

export const LYRICS_GRAPHICS_PRESET_META: Array<{
  id: LyricsGraphicsPreset;
  labelJa: string;
  labelEn: string;
  descJa: string;
  descEn: string;
}> = [
  {
    id: 'brick',
    labelJa: '文鎮',
    labelEn: 'Brick',
    descJa: 'Spotify風・超軽量ミニマル（単色背景・装飾なし）',
    descEn: 'Spotify-style ultra-light minimal (solid color, zero FX)',
  },
  {
    id: 'potato',
    labelJa: 'TEMU',
    labelEn: 'Potato',
    descJa: '静的暗色・ブラーなし・パーティクルOFF',
    descEn: 'Static dark backdrop, opacity only, particles off',
  },
  {
    id: 'low',
    labelJa: 'Low',
    labelEn: 'Low',
    descJa: '静的グラデーション・スムーズスクロール・軽量演出',
    descEn: 'Static gradient, smooth scroll, minimal Physilyrics',
  },
  {
    id: 'medium',
    labelJa: 'Medium',
    labelEn: 'Medium',
    descJa: '低負荷CSS流体背景・軽度ブラー・標準Physilyrics',
    descEn: 'Fluid CSS gradient, light blur, balanced Physilyrics',
  },
  {
    id: 'high',
    labelJa: 'High',
    labelEn: 'High',
    descJa: '多層メッシュ・距離別ブラー・文字単位カラオケ掃引',
    descEn: 'Multi-layer mesh, depth blur, word karaoke sweep',
  },
  {
    id: 'ultra',
    labelJa: 'Ultra',
    labelEn: 'Ultra',
    descJa: '60fps Canvas流体シェーダー・光輝カラオケ・最大物理',
    descEn: '60fps Canvas fluid shader, glowing karaoke, full physics',
  },
];

export interface ArtworkPalette {
  dominant: string;
  c1: string;
  c2: string;
  c3: string;
  c4: string;
}

const DEFAULT_PALETTE: ArtworkPalette = {
  dominant: '#1c1f2e',
  c1: '#1e293b',
  c2: '#312e81',
  c3: '#0f172a',
  c4: '#4c1d95',
};

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return `#${[clamp(r), clamp(g), clamp(b)].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

function darkenForReadability(r: number, g: number, b: number, factor = 0.56): string {
  // Ensure Spotify-style Brick backdrop has strong contrast against crisp white lyrics
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const f = lum > 150 ? factor * 0.65 : lum < 45 ? 1.15 : factor;
  return rgbToHex(r * f, g * f, b * f);
}

export function extractArtworkPalette(
  artworkUrl?: string,
  fallbackAccent = '#38bdf8'
): Promise<ArtworkPalette> {
  return new Promise((resolve) => {
    if (!artworkUrl || typeof document === 'undefined') {
      resolve({ ...DEFAULT_PALETTE, c2: fallbackAccent });
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = window.setTimeout(() => {
      resolve({ ...DEFAULT_PALETTE, c2: fallbackAccent });
    }, 2200);

    img.onload = () => {
      window.clearTimeout(timer);
      try {
        const canvas = document.createElement('canvas');
        const size = 24;
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve({ ...DEFAULT_PALETTE, c2: fallbackAccent });
          return;
        }
        ctx.drawImage(img, 0, 0, size, size);
        const data = ctx.getImageData(0, 0, size, size).data;

        const quads = [
          { r: 0, g: 0, b: 0, n: 0 },
          { r: 0, g: 0, b: 0, n: 0 },
          { r: 0, g: 0, b: 0, n: 0 },
          { r: 0, g: 0, b: 0, n: 0 },
        ];
        let bestSat = -1;
        let domR = 30;
        let domG = 41;
        let domB = 59;

        for (let y = 0; y < size; y++) {
          for (let x = 0; x < size; x++) {
            const idx = (y * size + x) * 4;
            const r = data[idx];
            const g = data[idx + 1];
            const b = data[idx + 2];
            const a = data[idx + 3];
            if (a < 120) continue;
            const qIdx = (y < size / 2 ? 0 : 2) + (x < size / 2 ? 0 : 1);
            quads[qIdx].r += r;
            quads[qIdx].g += g;
            quads[qIdx].b += b;
            quads[qIdx].n += 1;

            const max = Math.max(r, g, b);
            const min = Math.min(r, g, b);
            const sat = max > 0 ? (max - min) / max : 0;
            const score = sat * 0.7 + (max / 255) * 0.3;
            if (score > bestSat && max > 35) {
              bestSat = score;
              domR = r;
              domG = g;
              domB = b;
            }
          }
        }

        const avg = (q: { r: number; g: number; b: number; n: number }, fb: [number, number, number]) =>
          q.n > 0 ? [q.r / q.n, q.g / q.n, q.b / q.n] : fb;

        const [r1, g1, b1] = avg(quads[0], [30, 41, 59]);
        const [r2, g2, b2] = avg(quads[1], [49, 46, 129]);
        const [r3, g3, b3] = avg(quads[2], [15, 23, 42]);
        const [r4, g4, b4] = avg(quads[3], [76, 29, 149]);

        resolve({
          dominant: darkenForReadability(domR, domG, domB, 0.62),
          c1: darkenForReadability(r1, g1, b1, 0.72),
          c2: darkenForReadability(r2, g2, b2, 0.78),
          c3: darkenForReadability(r3, g3, b3, 0.68),
          c4: darkenForReadability(r4, g4, b4, 0.74),
        });
      } catch {
        resolve({ ...DEFAULT_PALETTE, c2: fallbackAccent });
      }
    };

    img.onerror = () => {
      window.clearTimeout(timer);
      resolve({ ...DEFAULT_PALETTE, c2: fallbackAccent });
    };

    img.src = artworkUrl;
  });
}

/* ============================================================================
   60fps Canvas Fluid Shader Backdrop for Ultra Preset
   ============================================================================ */
const UltraFluidShaderCanvas: React.FC<{
  palette: ArtworkPalette;
  paused: boolean;
}> = ({ palette, paused }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let width = 320;
    let height = 200;

    const resize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      const rect = parent.getBoundingClientRect();
      // Render fluid mesh at smooth half-res then CSS-scale for buttery 60fps
      width = Math.max(240, Math.min(720, Math.floor(rect.width * 0.5)));
      height = Math.max(160, Math.min(480, Math.floor(rect.height * 0.5)));
      canvas.width = width;
      canvas.height = height;
    };

    resize();
    const ro = new ResizeObserver(resize);
    if (canvas.parentElement) ro.observe(canvas.parentElement);

    const colors = [palette.c1, palette.c2, palette.c4, palette.c3, palette.dominant];
    let t = 0;
    let smoothBeat = 0;

    const drawFrame = () => {
      if (!pausedRef.current) {
        const beat = globalAudio.getBeatEnergy();
        smoothBeat = smoothBeat * 0.85 + beat * 0.15;
        t += 0.0085 + smoothBeat * 0.012;
      }

      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = '#070911';
      ctx.fillRect(0, 0, width, height);

      ctx.globalCompositeOperation = 'lighter';
      const orbs = [
        { cx: 0.28 + Math.sin(t * 0.9) * 0.22, cy: 0.32 + Math.cos(t * 0.7) * 0.2, r: 0.58 + smoothBeat * 0.12, c: colors[0] },
        { cx: 0.72 + Math.cos(t * 0.8) * 0.24, cy: 0.38 + Math.sin(t * 1.05) * 0.22, r: 0.62 + smoothBeat * 0.14, c: colors[1] },
        { cx: 0.5 + Math.sin(t * 1.15 + 1.2) * 0.28, cy: 0.74 + Math.cos(t * 0.85) * 0.18, r: 0.56 + smoothBeat * 0.1, c: colors[2] },
        { cx: 0.22 + Math.cos(t * 0.65 + 2.4) * 0.2, cy: 0.72 + Math.sin(t * 0.95) * 0.2, r: 0.5, c: colors[3] },
        { cx: 0.76 + Math.sin(t * 0.72 + 3.1) * 0.18, cy: 0.75 + Math.cos(t * 0.62) * 0.18, r: 0.48, c: colors[4] },
      ];

      const maxDim = Math.max(width, height);
      for (const orb of orbs) {
        const x = orb.cx * width;
        const y = orb.cy * height;
        const radius = orb.r * maxDim;
        const grad = ctx.createRadialGradient(x, y, 0, x, y, radius);
        grad.addColorStop(0, orb.c);
        grad.addColorStop(0.55, `${orb.c}66`);
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, Math.PI * 2);
        ctx.fill();
      }

      // Vignette overlay for crisp lyrics contrast
      ctx.globalCompositeOperation = 'source-over';
      const vig = ctx.createRadialGradient(
        width * 0.5,
        height * 0.5,
        maxDim * 0.18,
        width * 0.5,
        height * 0.5,
        maxDim * 0.75
      );
      vig.addColorStop(0, 'rgba(6,8,15,0.12)');
      vig.addColorStop(1, 'rgba(4,6,12,0.58)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, width, height);

      rafId = requestAnimationFrame(drawFrame);
    };

    rafId = requestAnimationFrame(drawFrame);
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [palette]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 w-full h-full object-cover scale-110 blur-2xl"
    />
  );
};

/* ============================================================================
   Per-Line CSS Variable Progress Sweep Renderer (rAF-driven, zero 60fps React
   re-renders; renders each full line smoothly via --line-progress)
   ============================================================================ */
const CssVarLineSweep: React.FC<{
  text: string;
  glow: boolean;
  materialClass: string;
  minimal: boolean;
}> = ({ text, glow, materialClass, minimal }) => {
  if (minimal) {
    return <span>{text}</span>;
  }
  if (materialClass) {
    return (
      <span
        className={materialClass}
        style={{
          filter: glow ? 'drop-shadow(0 0 18px rgba(255,255,255,0.48))' : undefined,
        }}
      >
        {text}
      </span>
    );
  }
  return (
    <span
      style={{
        backgroundImage:
          'linear-gradient(90deg, #ffffff 0%, #ffffff calc(var(--line-progress, 0) * 100%), rgba(255,255,255,0.34) calc(var(--line-progress, 0) * 100% + 9%), rgba(255,255,255,0.34) 100%)',
        WebkitBackgroundClip: 'text',
        backgroundClip: 'text',
        WebkitTextFillColor: 'transparent',
        filter: glow
          ? 'drop-shadow(0 0 18px rgba(255,255,255,0.5))'
          : 'drop-shadow(0 0 8px rgba(255,255,255,0.18))',
      }}
    >
      {text}
    </span>
  );
};

interface MusicLyricsOverlayProps {
  isOpen: boolean;
  onClose: () => void;
  track: MonochromeTrack | null;
  lyrics: LyricLine[];
  isLoadingLyrics: boolean;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  accentHex: string;
  isJa: boolean;
  graphicsPreset: LyricsGraphicsPreset;
  onChangeGraphicsPreset: (preset: LyricsGraphicsPreset) => void;
  physilyricsConfig: PhysilyricsConfig;
  onChangePhysilyricsConfig: (cfg: PhysilyricsConfig) => void;
  onTogglePlay: () => void;
  onNext: () => void;
  onPrev: () => void;
  onSeek: (seconds: number) => void;
  onSelectArtist?: (artistName: string) => void;
}

const LYRIC_OFFSET_STORAGE_KEY = 'glassium_lyric_offsets_v1';

function loadLyricOffset(trackId?: string): number {
  if (!trackId || typeof window === 'undefined') return 0;
  try {
    const raw = localStorage.getItem(LYRIC_OFFSET_STORAGE_KEY);
    if (!raw) return 0;
    const map = JSON.parse(raw) as Record<string, number>;
    const val = Number(map[trackId]);
    return Number.isFinite(val) ? Math.max(-10, Math.min(10, val)) : 0;
  } catch {
    return 0;
  }
}

function saveLyricOffset(trackId: string, offsetSec: number): void {
  if (typeof window === 'undefined') return;
  try {
    const raw = localStorage.getItem(LYRIC_OFFSET_STORAGE_KEY);
    const map: Record<string, number> = raw ? (JSON.parse(raw) as Record<string, number>) : {};
    const rounded = Math.round(offsetSec * 10) / 10;
    if (rounded === 0) {
      delete map[trackId];
    } else {
      map[trackId] = Math.max(-10, Math.min(10, rounded));
    }
    const keys = Object.keys(map);
    if (keys.length > 150) {
      for (const k of keys.slice(0, keys.length - 150)) {
        delete map[k];
      }
    }
    localStorage.setItem(LYRIC_OFFSET_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
}

function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(Number.isFinite(sec) ? sec : 0));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

export const MusicLyricsOverlay: React.FC<MusicLyricsOverlayProps> = ({
  isOpen,
  onClose,
  track,
  lyrics,
  isLoadingLyrics,
  isPlaying,
  currentTime,
  duration,
  accentHex,
  isJa,
  graphicsPreset,
  onChangeGraphicsPreset,
  physilyricsConfig,
  onChangePhysilyricsConfig,
  onTogglePlay,
  onNext,
  onPrev,
  onSeek,
  onSelectArtist,
}) => {
  const { liteMode } = useOS();
  // OS Lite Mode acts as a non-destructive runtime cap (keeps user's saved preset intact; caps medium/high/ultra -> low)
  const effectivePreset: LyricsGraphicsPreset =
    liteMode && (graphicsPreset === 'medium' || graphicsPreset === 'high' || graphicsPreset === 'ultra')
      ? 'low'
      : graphicsPreset;
  const isLiteCapped = liteMode && effectivePreset !== graphicsPreset;

  const [palette, setPalette] = useState<ArtworkPalette>(DEFAULT_PALETTE);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [lyricOffsetSec, setLyricOffsetSec] = useState<number>(() => loadLyricOffset(track?.id));
  const [scrubRatio, setScrubRatio] = useState<number | null>(null);
  const [activeIndex, setActiveIndex] = useState<number>(-1);
  const [coarseLineProgress, setCoarseLineProgress] = useState<number>(0);
  const [clockTime, setClockTime] = useState<number>(currentTime);
  const [exitingLine, setExitingLine] = useState<{
    index: number;
    text: string;
    effect: ResolvedExitEffect;
    key: string;
  } | null>(null);

  // Hybrid Translation & Pronunciation Guide state
  const [displayPrefs, setDisplayPrefs] = useState<LyricsDisplayPrefs>(() =>
    loadLyricsDisplayPrefs(isJa ? 'ja' : 'en')
  );
  const [enrichmentItems, setEnrichmentItems] = useState<LyricEnrichmentItem[]>([]);
  const [enrichmentLoading, setEnrichmentLoading] = useState(false);
  const [enrichmentError, setEnrichmentError] = useState<string | null>(null);
  const [chorusAutoActive, setChorusAutoActive] = useState(false);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const scrubTrackRef = useRef<HTMLDivElement | null>(null);
  const scrubFillRef = useRef<HTMLDivElement | null>(null);
  const scrubThumbRef = useRef<HTMLDivElement | null>(null);
  const lineRefs = useRef<Map<number, HTMLButtonElement>>(new Map());
  const manualScrollUntilRef = useRef<number>(0);
  const prevActiveIndexRef = useRef<number>(-1);
  const activeIndexRef = useRef<number>(-1);
  const lyricOffsetRef = useRef<number>(lyricOffsetSec);
  const scrubRatioRef = useRef<number | null>(scrubRatio);
  const chorusAutoRef = useRef<boolean>(false);
  const chorusBaselineRef = useRef<number>(0.22);
  const chorusHighSinceRef = useRef<number>(0);
  const chorusHoldUntilRef = useRef<number>(0);
  const exitTimeoutRef = useRef<number | null>(null);

  lyricOffsetRef.current = lyricOffsetSec;
  scrubRatioRef.current = scrubRatio;

  // Monochrome-derived normalized lines (duet V1:/V2:, bilingual merge, clean endTime spans)
  const syncedLines = useMemo<MonochromeSyncedLine[]>(
    () => normalizeMonochromeLyrics(lyrics, duration),
    [lyrics, duration]
  );
  const isUnsynced = useMemo(() => isUnsyncedLyricLines(lyrics), [lyrics]);

  useEffect(() => {
    setLyricOffsetSec(loadLyricOffset(track?.id));
    prevActiveIndexRef.current = -1;
    activeIndexRef.current = -1;
    setActiveIndex(-1);
    setCoarseLineProgress(0);
    setExitingLine(null);
    setEnrichmentItems([]);
    setEnrichmentError(null);
  }, [track?.id]);

  const updateDisplayPrefs = useCallback((patch: Partial<LyricsDisplayPrefs>) => {
    setDisplayPrefs((prev) => {
      const next = { ...prev, ...patch };
      saveLyricsDisplayPrefs(next);
      return next;
    });
  }, []);

  // Hybrid Translation & Pronunciation enrichment (embedded -> localStorage cache -> Gemini Helium)
  useEffect(() => {
    if (!isOpen || !track || syncedLines.length === 0) return;
    if (!displayPrefs.showTranslation && !displayPrefs.showPronunciation) {
      setEnrichmentError(null);
      setEnrichmentLoading(false);
      return;
    }

    const controller = new AbortController();
    setEnrichmentLoading(true);
    setEnrichmentError(null);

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
        if (controller.signal.aborted) return;
        setEnrichmentItems(res.items);
        setEnrichmentLoading(false);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setEnrichmentLoading(false);
        setEnrichmentError(err instanceof Error ? err.message : 'Enrichment failed');
      });

    return () => controller.abort();
  }, [
    isOpen,
    track,
    syncedLines,
    displayPrefs.showTranslation,
    displayPrefs.showPronunciation,
    displayPrefs.targetLang,
  ]);

  const adjustLyricOffset = useCallback(
    (delta: number) => {
      if (!track?.id) return;
      setLyricOffsetSec((prev) => {
        const next = Math.max(-10, Math.min(10, Math.round((prev + delta) * 10) / 10));
        saveLyricOffset(track.id, next);
        return next;
      });
    },
    [track?.id]
  );

  const resetLyricOffset = useCallback(() => {
    if (!track?.id) return;
    setLyricOffsetSec(0);
    saveLyricOffset(track.id, 0);
  }, [track?.id]);

  // Extract 3–4 dominant colors + 1 solid dominant color from album artwork
  useEffect(() => {
    let active = true;
    extractArtworkPalette(track?.artworkUrl, accentHex).then((p) => {
      if (active) setPalette(p);
    });
    return () => {
      active = false;
    };
  }, [track?.artworkUrl, accentHex]);

  // Keep clockTime synced when paused/seeking
  useEffect(() => {
    setClockTime(currentTime);
  }, [currentTime]);

  // High-precision requestAnimationFrame per-line CSS variable sync loop
  // Computes current line progress every frame and updates --line-progress directly on DOM
  // without triggering 60fps React re-renders.
  useEffect(() => {
    if (!isOpen) return;

    let rafId = 0;
    let lastClockTick = 0;
    let lastCoarseTick = 0;

    const applyFrame = (nowMs: number) => {
      const rawTime = isPlaying ? globalAudio.getCurrentTime() : currentTime;
      const adjustedTime = Math.max(0, rawTime + lyricOffsetRef.current);

      if (!isUnsynced && syncedLines.length > 0) {
        const nextIdx = findActiveLyricLineIndex(syncedLines, adjustedTime);
        if (nextIdx !== activeIndexRef.current) {
          // Finalize previous active line CSS variable cleanly
          const prevEl = lineRefs.current.get(activeIndexRef.current);
          if (prevEl) {
            const passed = nextIdx > activeIndexRef.current;
            prevEl.style.setProperty('--line-progress', passed ? '1' : '0');
            prevEl.style.setProperty('--line-progress-pct', passed ? '100%' : '0%');
          }
          activeIndexRef.current = nextIdx;
          setActiveIndex(nextIdx);
        }

        if (nextIdx >= 0) {
          const activeLine = syncedLines[nextIdx];
          const progress = computeLineProgress(activeLine, adjustedTime);
          const el = lineRefs.current.get(nextIdx);
          if (el) {
            el.style.setProperty('--line-progress', progress.toFixed(4));
            el.style.setProperty('--line-progress-pct', `${(progress * 100).toFixed(2)}%`);
          }
          // Throttled progress state for optional overlay caps (snow/ice/aura)
          if (nowMs - lastCoarseTick >= 80) {
            lastCoarseTick = nowMs;
            setCoarseLineProgress(progress);
          }
        }
      }

      // Smoothly update scrubber bar fill via DOM ref (zero React re-renders)
      if (scrubRatioRef.current === null && duration > 0) {
        const pct = Math.min(100, Math.max(0, (rawTime / duration) * 100));
        if (scrubFillRef.current) scrubFillRef.current.style.width = `${pct.toFixed(2)}%`;
        if (scrubThumbRef.current) scrubThumbRef.current.style.left = `${pct.toFixed(2)}%`;
      }

      // Update mm:ss clock readout at 4Hz + evaluate chorus energy for auto-3D Luminous mode
      if (nowMs - lastClockTick >= 250) {
        lastClockTick = nowMs;
        setClockTime(rawTime);

        if (isPlaying) {
          const energy = globalAudio.getBeatEnergy();
          chorusBaselineRef.current = chorusBaselineRef.current * 0.96 + energy * 0.04;
          const isSurge = energy > Math.max(0.46, chorusBaselineRef.current * 1.28);
          if (isSurge) {
            if (chorusHighSinceRef.current === 0) chorusHighSinceRef.current = nowMs;
            if (!chorusAutoRef.current && nowMs - chorusHighSinceRef.current >= 950) {
              chorusAutoRef.current = true;
              chorusHoldUntilRef.current = nowMs + 5500;
              setChorusAutoActive(true);
            } else if (chorusAutoRef.current) {
              chorusHoldUntilRef.current = nowMs + 3200;
            }
          } else {
            chorusHighSinceRef.current = 0;
            if (chorusAutoRef.current && nowMs > chorusHoldUntilRef.current) {
              chorusAutoRef.current = false;
              setChorusAutoActive(false);
            }
          }
        }
      }

      if (isPlaying) {
        rafId = requestAnimationFrame(applyFrame);
      }
    };

    applyFrame(performance.now());
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [isOpen, isPlaying, currentTime, duration, syncedLines, isUnsynced, lyricOffsetSec]);

  const isLightweightPreset =
    liteMode || effectivePreset === 'brick' || effectivePreset === 'potato';
  const configuredLuminous3d: Luminous3DMode = physilyricsConfig.luminous3d || 'chorus-auto';
  const isLuminous3DActive =
    !isLightweightPreset &&
    !isUnsynced &&
    syncedLines.length > 0 &&
    (configuredLuminous3d === 'always' ||
      (configuredLuminous3d === 'chorus-auto' && chorusAutoActive));
  const luminous3DMaxParticles =
    effectivePreset === 'ultra'
      ? 2200
      : effectivePreset === 'high'
      ? 1800
      : effectivePreset === 'medium'
      ? 1500
      : 900;

  const cycleLuminous3DMode = useCallback(() => {
    const order: Luminous3DMode[] = ['off', 'chorus-auto', 'always'];
    const cur: Luminous3DMode = physilyricsConfig.luminous3d || 'chorus-auto';
    const next = order[(order.indexOf(cur) + 1) % order.length];
    onChangePhysilyricsConfig({ ...physilyricsConfig, luminous3d: next });
  }, [physilyricsConfig, onChangePhysilyricsConfig]);

  // Effective Physilyrics intensity & particle mode based on 6-tier graphics preset + OS Lite Mode cap
  const effectiveIntensity = useMemo(() => {
    if (liteMode || effectivePreset === 'low') return 'minimal' as const;
    if (effectivePreset === 'high' || effectivePreset === 'ultra') return 'cinematic' as const;
    return physilyricsConfig.intensity;
  }, [liteMode, effectivePreset, physilyricsConfig.intensity]);

  const particlesEnabled =
    !liteMode && effectivePreset !== 'brick' && effectivePreset !== 'potato';

  const resolvedParticleMode = useMemo(() => {
    if (!particlesEnabled) return 'none' as const;
    return resolveAmbientParticleMode(
      physilyricsConfig.particles,
      track?.title || '',
      syncedLines.map((l) => l.text).join(' ')
    );
  }, [particlesEnabled, physilyricsConfig.particles, track?.title, syncedLines]);

  const materialClass = useMemo(() => {
    if (liteMode || effectivePreset === 'brick' || effectivePreset === 'potato') return '';
    return getPhysilyricsMaterialClass(physilyricsConfig.material);
  }, [liteMode, effectivePreset, physilyricsConfig.material]);

  // Trigger single-line Physilyrics exit animation when singing moves to next line
  useEffect(() => {
    const prevIdx = prevActiveIndexRef.current;
    prevActiveIndexRef.current = activeIndex;

    if (
      !isOpen ||
      effectivePreset === 'brick' ||
      prevIdx < 0 ||
      prevIdx === activeIndex ||
      !syncedLines[prevIdx]
    ) {
      return;
    }

    const finishedText = syncedLines[prevIdx].text;
    const resolvedEffect: ResolvedExitEffect =
      liteMode || effectivePreset === 'potato'
        ? 'normal'
        : resolveLineExitEffect(physilyricsConfig.exitMode, finishedText, track?.title || '');

    if (resolvedEffect === 'normal' && (liteMode || effectivePreset === 'potato')) return;

    if (exitTimeoutRef.current) window.clearTimeout(exitTimeoutRef.current);
    setExitingLine({
      index: prevIdx,
      text: finishedText,
      effect: resolvedEffect,
      key: `${prevIdx}-${Date.now()}`,
    });

    const durMs = getExitDurationMs(resolvedEffect, effectiveIntensity);
    exitTimeoutRef.current = window.setTimeout(() => {
      setExitingLine((cur) => (cur && cur.index === prevIdx ? null : cur));
    }, durMs + 80);
  }, [activeIndex, isOpen, effectivePreset, liteMode, syncedLines, physilyricsConfig.exitMode, track?.title, effectiveIntensity]);

  useEffect(() => {
    return () => {
      if (exitTimeoutRef.current) window.clearTimeout(exitTimeoutRef.current);
    };
  }, []);

  // Auto-center active lyric line unless user manually scrolled within last 3 seconds
  useEffect(() => {
    if (!isOpen || activeIndex < 0) return;
    if (Date.now() < manualScrollUntilRef.current) return;
    const el = lineRefs.current.get(activeIndex);
    if (!el) return;
    el.scrollIntoView({
      behavior: liteMode || effectivePreset === 'brick' || effectivePreset === 'potato' ? 'auto' : 'smooth',
      block: 'center',
    });
  }, [activeIndex, isOpen, effectivePreset, liteMode]);

  const markManualScroll = useCallback(() => {
    manualScrollUntilRef.current = Date.now() + 3000;
  }, []);

  const handleCloseKey = useCallback(
    (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) onClose();
    },
    [isOpen, onClose]
  );

  useEffect(() => {
    if (!isOpen) return;
    window.addEventListener('keydown', handleCloseKey);
    return () => window.removeEventListener('keydown', handleCloseKey);
  }, [isOpen, handleCloseKey]);

  if (!isOpen || !track) return null;

  const isBrick = effectivePreset === 'brick';
  const isPotato = effectivePreset === 'potato';
  const isHighOrUltra = effectivePreset === 'high' || effectivePreset === 'ultra';
  const allowBlur =
    !liteMode &&
    (effectivePreset === 'medium' || effectivePreset === 'high' || effectivePreset === 'ultra');
  const displayedTime = scrubRatio !== null && duration > 0 ? scrubRatio * duration : clockTime;
  const progressPct =
    scrubRatio !== null
      ? scrubRatio * 100
      : duration > 0
      ? Math.min(100, Math.max(0, (clockTime / duration) * 100))
      : 0;

  const computeRatioFromClientX = (clientX: number): number => {
    const el = scrubTrackRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    return Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
  };

  return (
    <div
      className="absolute inset-0 z-50 flex flex-col overflow-hidden select-none text-white"
      style={{
        backgroundColor: isBrick ? palette.dominant : isPotato ? '#0a0d14' : '#070911',
      }}
    >
      {/* Dynamic Backdrop Layer (preset-driven) */}
      {effectivePreset === 'low' && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background: `linear-gradient(145deg, ${palette.c1} 0%, ${palette.c2} 48%, ${palette.c3} 100%)`,
          }}
        />
      )}

      {effectivePreset === 'medium' && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background: `radial-gradient(circle at 22% 25%, ${palette.c2}, transparent 58%), radial-gradient(circle at 78% 72%, ${palette.c4}, transparent 58%), linear-gradient(140deg, ${palette.c1} 0%, ${palette.c3} 100%)`,
            backgroundSize: '180% 180%',
            animation: isPlaying ? 'dockGradientFlow 16s ease infinite' : 'none',
          }}
        />
      )}

      {effectivePreset === 'high' && (
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
          <div
            className="absolute -inset-[28%] rounded-full blur-3xl opacity-85"
            style={{
              background: `radial-gradient(circle at 30% 30%, ${palette.c2} 0%, transparent 52%), radial-gradient(circle at 72% 35%, ${palette.c4} 0%, transparent 50%), radial-gradient(circle at 48% 78%, ${palette.c1} 0%, transparent 56%)`,
              animation: isPlaying ? 'spin 34s linear infinite' : 'none',
            }}
          />
          <div
            className="absolute -inset-[18%] rounded-full blur-3xl opacity-55"
            style={{
              background: `radial-gradient(circle at 68% 66%, ${palette.dominant} 0%, transparent 52%), radial-gradient(circle at 24% 70%, ${palette.c3} 0%, transparent 54%)`,
              animation: isPlaying ? 'spin 46s linear infinite reverse' : 'none',
            }}
          />
          <div className="absolute inset-0 bg-black/28" />
        </div>
      )}

      {effectivePreset === 'ultra' && (
        <UltraFluidShaderCanvas palette={palette} paused={!isPlaying} />
      )}

      {/* Physilyrics Single-Canvas Ambient Particles (Layered over backdrop) */}
      {particlesEnabled && resolvedParticleMode !== 'none' && (
        <PhysilyricsAmbientCanvas
          mode={resolvedParticleMode}
          intensity={effectiveIntensity}
          accentHex={accentHex}
          getBeatEnergy={() => globalAudio.getBeatEnergy()}
          paused={!isPlaying}
        />
      )}

      {/* Top Minimal Header Bar */}
      <div className="relative z-20 flex items-center justify-between px-5 py-3.5 shrink-0">
        <button
          type="button"
          onClick={onClose}
          title={isJa ? '歌詞画面を閉じる (Esc)' : 'Close Lyrics (Esc)'}
          aria-label={isJa ? '歌詞画面を閉じる' : 'Close Lyrics'}
          className="w-9 h-9 rounded-full bg-black/30 hover:bg-black/50 border border-white/15 flex items-center justify-center text-white/90 hover:text-white transition cursor-pointer"
        >
          <MaterialSymbol name="keyboard_arrow_down" size={20} />
        </button>

        <div className="flex items-center gap-2 text-xs text-white/75 font-medium truncate px-3">
          <MaterialSymbol name="lyrics" size={15} className="text-white/70 shrink-0" />
          <span className="truncate">{track.title}</span>
          <span className="opacity-40">·</span>
          <span className="truncate opacity-80">{track.artist}</span>
          {lyrics.length > 0 && isUnsynced && (
            <span className="ml-1 shrink-0 px-2 py-0.5 rounded-md bg-amber-500/20 border border-amber-400/40 text-amber-200 text-[10px] font-bold">
              {isJa ? '非同期歌詞' : 'Unsynced'}
            </span>
          )}
        </div>

        {/* Translation, Pronunciation, 3D Luminous, Offset & Settings Material Symbols Icon Controls */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          {syncedLines.length > 0 && (
            <>
              <button
                type="button"
                onClick={() => updateDisplayPrefs({ showTranslation: !displayPrefs.showTranslation })}
                title={isJa ? '翻訳を表示 / 非表示' : 'Toggle Lyrics Translation'}
                aria-label={isJa ? '翻訳を表示 / 非表示' : 'Toggle Lyrics Translation'}
                className={`w-9 h-9 rounded-full border flex items-center justify-center transition cursor-pointer ${
                  displayPrefs.showTranslation
                    ? 'bg-white text-slate-950 border-white'
                    : 'bg-black/30 hover:bg-black/50 border-white/15 text-white/85'
                }`}
              >
                <MaterialSymbol name="translate" size={18} />
              </button>

              {displayPrefs.showTranslation && (
                <button
                  type="button"
                  onClick={() =>
                    updateDisplayPrefs({
                      targetLang: displayPrefs.targetLang === 'ja' ? 'en' : 'ja',
                    })
                  }
                  title={isJa ? '翻訳先言語を切替 (JA / EN)' : 'Switch translation language (JA / EN)'}
                  aria-label={isJa ? '翻訳先言語を切替' : 'Switch translation language'}
                  className="h-9 px-2.5 rounded-full border border-white/20 bg-black/35 hover:bg-white/15 text-[11px] font-mono font-bold text-white cursor-pointer"
                >
                  {displayPrefs.targetLang.toUpperCase()}
                </button>
              )}

              <button
                type="button"
                onClick={() => updateDisplayPrefs({ showPronunciation: !displayPrefs.showPronunciation })}
                title={isJa ? '発音ガイド（ローマ字・読み）を表示 / 非表示' : 'Toggle Pronunciation Guide'}
                aria-label={isJa ? '発音ガイドを表示 / 非表示' : 'Toggle Pronunciation Guide'}
                className={`w-9 h-9 rounded-full border flex items-center justify-center transition cursor-pointer ${
                  displayPrefs.showPronunciation
                    ? 'bg-white text-slate-950 border-white'
                    : 'bg-black/30 hover:bg-black/50 border-white/15 text-white/85'
                }`}
              >
                <MaterialSymbol name="record_voice_over" size={18} />
              </button>

              <button
                type="button"
                onClick={cycleLuminous3DMode}
                disabled={isLightweightPreset}
                title={
                  isLightweightPreset
                    ? isJa
                      ? '文鎮 / TEMU / Lite モード中は軽量表示に自動切替'
                      : 'Auto-lightweight mode active (Brick / Potato / Lite)'
                    : configuredLuminous3d === 'always'
                    ? isJa
                      ? '3D Luminous Particle: 常時ON（クリックでOFF）'
                      : '3D Luminous Particle: Always ON (click to turn OFF)'
                    : configuredLuminous3d === 'chorus-auto'
                    ? isJa
                      ? '3D Luminous Particle: サビ自動演出（クリックで常時ON）'
                      : '3D Luminous Particle: Chorus Auto (click for Always ON)'
                    : isJa
                    ? '3D Luminous Particle: OFF（クリックでサビ自動演出）'
                    : '3D Luminous Particle: OFF (click for Chorus Auto)'
                }
                aria-label={isJa ? '3D発光粒子モード切替' : 'Toggle 3D Luminous Particle mode'}
                className={`w-9 h-9 rounded-full border flex items-center justify-center transition ${
                  isLightweightPreset
                    ? 'bg-black/20 border-white/10 text-white/30 cursor-not-allowed'
                    : isLuminous3DActive || configuredLuminous3d === 'always'
                    ? 'bg-white text-slate-950 border-white cursor-pointer shadow-[0_0_18px_rgba(255,255,255,0.45)]'
                    : configuredLuminous3d === 'chorus-auto'
                    ? 'bg-sky-500/25 border-sky-300/50 text-sky-100 hover:bg-sky-500/35 cursor-pointer'
                    : 'bg-black/30 hover:bg-black/50 border-white/15 text-white/75 cursor-pointer'
                }`}
              >
                <MaterialSymbol name="view_in_ar" size={18} />
              </button>

              {enrichmentLoading && (
                <div
                  className="w-8 h-8 rounded-full bg-black/35 border border-white/15 flex items-center justify-center text-sky-300"
                  title={isJa ? '翻訳・発音ガイドを生成中...' : 'Generating translation & pronunciation...'}
                >
                  <MaterialSymbol name="sync" size={16} className="animate-spin" />
                </div>
              )}
            </>
          )}

          {syncedLines.length > 0 && !isUnsynced && (
            <div
              className="hidden sm:flex items-center gap-0.5 px-1.5 py-1 rounded-full bg-black/35 border border-white/15 text-[10px] font-mono tabular-nums"
              title={isJa ? '歌詞タイミング微調整（曲ごとに保存）' : 'Lyrics timing offset (saved per track)'}
            >
              <button
                type="button"
                onClick={() => adjustLyricOffset(-0.1)}
                title={isJa ? '歌詞を0.1秒早める' : 'Advance lyrics by 0.1s'}
                aria-label={isJa ? '歌詞を0.1秒早める' : 'Advance lyrics by 0.1s'}
                className="w-6 h-6 rounded-full hover:bg-white/15 text-white/80 hover:text-white flex items-center justify-center cursor-pointer"
              >
                <MaterialSymbol name="remove" size={14} />
              </button>
              <button
                type="button"
                onClick={resetLyricOffset}
                className={`px-1.5 py-0.5 rounded-full cursor-pointer font-bold ${
                  lyricOffsetSec !== 0 ? 'text-amber-300 bg-white/10' : 'text-white/70 hover:text-white'
                }`}
                title={isJa ? 'オフセットを0秒にリセット' : 'Reset offset to 0.0s'}
              >
                {lyricOffsetSec >= 0 ? `+${lyricOffsetSec.toFixed(1)}s` : `${lyricOffsetSec.toFixed(1)}s`}
              </button>
              <button
                type="button"
                onClick={() => adjustLyricOffset(0.1)}
                title={isJa ? '歌詞を0.1秒遅らせる' : 'Delay lyrics by 0.1s'}
                aria-label={isJa ? '歌詞を0.1秒遅らせる' : 'Delay lyrics by 0.1s'}
                className="w-6 h-6 rounded-full hover:bg-white/15 text-white/80 hover:text-white flex items-center justify-center cursor-pointer"
              >
                <MaterialSymbol name="add" size={14} />
              </button>
            </div>
          )}

          <div className="relative">
          <button
            type="button"
            onClick={() => setSettingsOpen((v) => !v)}
            title={isJa ? '歌詞画質・Physilyrics設定' : 'Lyrics Graphics & Physilyrics Settings'}
            aria-label={isJa ? '歌詞画質・Physilyrics設定' : 'Lyrics Graphics & Physilyrics Settings'}
            className={`w-9 h-9 rounded-full border flex items-center justify-center transition cursor-pointer ${
              settingsOpen
                ? 'bg-white text-slate-950 border-white'
                : 'bg-black/30 hover:bg-black/50 border-white/15 text-white/90'
            }`}
          >
            <MaterialSymbol name="auto_awesome" size={18} />
          </button>

          {settingsOpen && (
            <div className="absolute right-0 mt-2 w-[360px] max-w-[90vw] rounded-2xl border border-white/15 bg-zinc-950/92 backdrop-blur-2xl shadow-2xl overflow-hidden z-40">
              {/* 6-Tier Graphics Quality Preset Selector */}
              <div className="p-4 border-b border-white/10 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-white">
                    {isJa ? 'グラフィックス品質プリセット' : 'Graphics Quality Preset'}
                  </span>
                  <span className="text-[10px] font-mono text-white/55 uppercase">
                    {LYRICS_GRAPHICS_PRESET_META.find((m) => m.id === graphicsPreset)?.[
                      isJa ? 'labelJa' : 'labelEn'
                    ]}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {LYRICS_GRAPHICS_PRESET_META.map((preset) => {
                    const active = graphicsPreset === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => onChangeGraphicsPreset(preset.id)}
                        style={
                          active ? { backgroundColor: accentHex, borderColor: accentHex } : undefined
                        }
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                          active
                            ? 'text-slate-950 shadow-sm'
                            : 'bg-white/[0.06] border-white/10 text-white/85 hover:bg-white/15'
                        }`}
                      >
                        {isJa ? preset.labelJa : preset.labelEn}
                      </button>
                    );
                  })}
                </div>
                <p className="text-[11px] text-white/60 leading-relaxed">
                  {
                    LYRICS_GRAPHICS_PRESET_META.find((m) => m.id === graphicsPreset)?.[
                      isJa ? 'descJa' : 'descEn'
                    ]
                  }
                </p>
                {isLiteCapped && (
                  <div className="rounded-lg border border-emerald-400/30 bg-emerald-500/15 px-2.5 py-1.5 text-[10.5px] text-emerald-200 leading-relaxed">
                    {isJa
                      ? 'OSのLiteモードが有効なため、再生中は「Low」相当・パーティクルOFFに自動制限しています（保存プリセットは保持されます）。'
                      : 'OS Lite Mode is active: runtime lyrics rendering is capped at Low with particles disabled (your saved preset is preserved).'}
                  </div>
                )}
              </div>

              {/* Existing PhysilyricsEngine Settings Panel (Preserved API!) */}
              <PhysilyricsSettingsPanel
                config={physilyricsConfig}
                onChange={onChangePhysilyricsConfig}
                isJa={isJa}
                accentHex={accentHex}
                compact
                lightweightLocked={isLightweightPreset}
              />
            </div>
          )}
          </div>
        </div>
      </div>

      {/* Main Content Split: Artwork/Controls (Left on md+) + Realtime Lyrics (Right / Full) */}
      <div className="relative z-10 flex-1 min-h-0 flex flex-col md:flex-row items-stretch px-5 md:px-10 pb-6 gap-6 md:gap-10">
        {/* Left Artwork & Compact Player Column */}
        <div className="hidden md:flex md:w-[300px] lg:w-[340px] shrink-0 flex-col items-center justify-center gap-5">
          <div
            className={`w-64 h-64 lg:w-72 lg:h-72 rounded-2xl overflow-hidden bg-black/35 ${
              isBrick ? '' : 'shadow-[0_24px_60px_rgba(0,0,0,0.55)] ring-1 ring-white/15'
            } transition-transform duration-500 ${isPlaying && !isBrick ? 'scale-100' : 'scale-[0.95]'}`}
          >
            {track.artworkUrl ? (
              <img
                src={track.artworkUrl}
                alt={track.title}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center bg-white/10">
                <Icon name="Music" size={56} fluent={false} className="text-white/50" />
              </div>
            )}
          </div>

          <div className="w-64 lg:w-72 space-y-1">
            <h2 className="text-xl font-bold tracking-tight text-white truncate">{track.title}</h2>
            <button
              type="button"
              onClick={() => {
                if (onSelectArtist) {
                  onClose();
                  onSelectArtist(track.artist);
                }
              }}
              className="text-sm text-white/75 hover:text-white hover:underline truncate block text-left cursor-pointer"
            >
              {track.artist}
            </button>
          </div>

          {/* Scrubber + Controls */}
          <div className="w-64 lg:w-72 space-y-3">
            <div className="space-y-1.5">
              <div
                ref={scrubTrackRef}
                role="slider"
                aria-label={isJa ? '再生位置シークバー' : 'Seek bar'}
                aria-valuemin={0}
                aria-valuemax={Math.max(0, Math.round(duration))}
                aria-valuenow={Math.round(displayedTime)}
                onPointerDown={(e) => {
                  if (duration <= 0) return;
                  e.currentTarget.setPointerCapture(e.pointerId);
                  const ratio = computeRatioFromClientX(e.clientX);
                  setScrubRatio(ratio);
                }}
                onPointerMove={(e) => {
                  if (scrubRatio === null) return;
                  setScrubRatio(computeRatioFromClientX(e.clientX));
                }}
                onPointerUp={(e) => {
                  if (scrubRatio === null) return;
                  const finalRatio = computeRatioFromClientX(e.clientX);
                  setScrubRatio(null);
                  if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                    e.currentTarget.releasePointerCapture(e.pointerId);
                  }
                  if (duration > 0) onSeek(finalRatio * duration);
                }}
                onPointerCancel={() => setScrubRatio(null)}
                className="py-2 cursor-pointer group touch-none"
              >
                <div className="relative h-2 rounded-full bg-white/20">
                  <div
                    ref={scrubFillRef}
                    className="h-full rounded-full bg-white"
                    style={{ width: `${progressPct}%` }}
                  />
                  <div
                    ref={scrubThumbRef}
                    className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3.5 h-3.5 rounded-full bg-white shadow-md opacity-90 group-hover:scale-110 transition-transform"
                    style={{ left: `${progressPct}%` }}
                  />
                </div>
              </div>
              <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-white/60">
                <span>{formatClock(displayedTime)}</span>
                <span>
                  {duration > 0 ? `-${formatClock(Math.max(0, duration - displayedTime))}` : '--:--'}
                </span>
              </div>
            </div>

            <div className="flex items-center justify-center gap-6">
              <button
                type="button"
                onClick={onPrev}
                className="p-2 rounded-full text-white/80 hover:text-white hover:bg-white/10 transition cursor-pointer"
                title={isJa ? '前の曲' : 'Previous'}
                aria-label={isJa ? '前の曲' : 'Previous'}
              >
                <MaterialSymbol name="skip_previous" size={24} filled />
              </button>
              <button
                type="button"
                onClick={onTogglePlay}
                className="w-12 h-12 rounded-full bg-white text-slate-950 hover:scale-105 transition flex items-center justify-center shadow-lg cursor-pointer"
                title={isPlaying ? (isJa ? '一時停止' : 'Pause') : isJa ? '再生' : 'Play'}
                aria-label={isPlaying ? (isJa ? '一時停止' : 'Pause') : isJa ? '再生' : 'Play'}
              >
                <MaterialSymbol name={isPlaying ? 'pause' : 'play_arrow'} size={24} filled />
              </button>
              <button
                type="button"
                onClick={onNext}
                className="p-2 rounded-full text-white/80 hover:text-white hover:bg-white/10 transition cursor-pointer"
                title={isJa ? '次の曲' : 'Next'}
                aria-label={isJa ? '次の曲' : 'Next'}
              >
                <MaterialSymbol name="skip_next" size={24} filled />
              </button>
            </div>
          </div>
        </div>

        {/* Right Full-Height Synchronized Lyrics Stream OR 3D Luminous Particle Stage */}
        <div className="relative flex-1 min-h-0 flex flex-col">
          {isLuminous3DActive && (
            <div className="absolute inset-0 z-10 overflow-hidden rounded-2xl">
              <Luminous3DLyricsCanvas
                lines={syncedLines}
                enrichmentItems={enrichmentItems}
                showTranslation={displayPrefs.showTranslation}
                showPronunciation={displayPrefs.showPronunciation}
                isPlaying={isPlaying}
                currentTime={currentTime}
                lyricOffsetSec={lyricOffsetSec}
                palette={palette}
                accentHex={accentHex}
                maxParticles={luminous3DMaxParticles}
                getCurrentTime={() => globalAudio.getCurrentTime()}
                getBeatEnergy={() => globalAudio.getBeatEnergy()}
              />
            </div>
          )}

          <div
            ref={scrollContainerRef}
            onWheel={markManualScroll}
            onTouchStart={markManualScroll}
            className={`flex-1 min-h-0 overflow-y-auto px-2 md:px-6 py-[28vh] space-y-5 scrollbar-none transition-opacity duration-500 ${
              isLuminous3DActive ? 'opacity-0 pointer-events-none' : 'opacity-100'
            }`}
            style={
              isBrick
                ? undefined
                : {
                    maskImage:
                      'linear-gradient(to bottom, transparent 0%, black 14%, black 86%, transparent 100%)',
                    WebkitMaskImage:
                      'linear-gradient(to bottom, transparent 0%, black 14%, black 86%, transparent 100%)',
                  }
            }
          >
          {enrichmentError && (
            <div className="mb-3 inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-rose-500/15 border border-rose-400/30 text-rose-200 text-xs">
              <Icon name="AlertTriangle" size={14} fluent={false} className="shrink-0" />
              <span>
                {isJa
                  ? `翻訳・発音ガイドの補完に失敗しました: ${enrichmentError}`
                  : `Translation / pronunciation enrichment failed: ${enrichmentError}`}
              </span>
            </div>
          )}

          {isLoadingLyrics && syncedLines.length <= 2 ? (
            <div className="flex items-center gap-3 text-white/70 text-lg font-semibold py-12">
              <Icon name="Loader2" size={20} fluent={false} className="animate-spin" />
              <span>{isJa ? '同期歌詞を取得中...' : 'Fetching synced lyrics...'}</span>
            </div>
          ) : syncedLines.length === 0 ? (
            <div className="text-white/60 text-xl font-bold py-12">
              {isJa ? 'この楽曲の同期歌詞はまだ登録されていません' : 'No synchronized lyrics available for this track'}
            </div>
          ) : isUnsynced ? (
            <div className="space-y-4">
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-amber-500/15 border border-amber-400/35 text-amber-200 text-xs font-semibold">
                <Icon name="Info" size={14} fluent={false} />
                <span>
                  {isJa
                    ? '非同期歌詞（タイムスタンプなしのため自動スクロール・行シーク無効）'
                    : 'Unsynced lyrics (no timestamps; auto-scroll and click-to-seek disabled)'}
                </span>
              </div>
              {syncedLines.map((line, idx) => {
                const enriched = enrichmentItems[idx];
                const trText = line.embeddedTranslation || enriched?.translation || '';
                const prText = line.embeddedPronunciation || enriched?.pronunciation || '';
                return (
                  <div
                    key={`unsynced-${idx}`}
                    className={`px-2 py-0.5 select-text ${line.agent === 'v2' ? 'text-right' : 'text-left'}`}
                  >
                    {displayPrefs.showPronunciation && prText && (
                      <div className="text-[11px] sm:text-xs font-mono tracking-wide text-sky-200/75 mb-0.5">
                        {prText}
                      </div>
                    )}
                    <div className="text-xl sm:text-2xl lg:text-3xl font-bold leading-[1.45] text-white/90">
                      {line.text}
                    </div>
                    {displayPrefs.showTranslation && trText && (
                      <div className="text-xs sm:text-sm font-medium text-white/65 mt-0.5 leading-snug">
                        {trText}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            syncedLines.map((line, idx) => {
              const isActive = idx === activeIndex;
              const isPassed = activeIndex >= 0 && idx < activeIndex;
              const dist = activeIndex >= 0 ? Math.abs(idx - activeIndex) : idx;
              const isDuetRight = line.agent === 'v2';
              const enriched = enrichmentItems[idx];
              const trText = line.embeddedTranslation || enriched?.translation || '';
              const prText = line.embeddedPronunciation || enriched?.pronunciation || '';

              // Exiting line Physilyrics animation
              if (exitingLine && exitingLine.index === idx && !isBrick) {
                return (
                  <div
                    key={`exit-${exitingLine.key}`}
                    className={`py-1 ${isDuetRight ? 'text-right' : 'text-left'}`}
                  >
                    <PhysilyricsExitLine
                      text={exitingLine.text}
                      effect={exitingLine.effect}
                      materialClass={materialClass}
                      fontSizeClass="text-2xl sm:text-3xl lg:text-4xl"
                      intensity={effectiveIntensity}
                    />
                  </div>
                );
              }

              // Compute blur & opacity strictly by effective 6-tier graphics preset
              let blurPx = 0;
              if (allowBlur && !isActive) {
                if (effectivePreset === 'medium') {
                  blurPx = 1.2;
                } else {
                  blurPx = Math.min(3.2, 1.3 + Math.min(dist, 4) * 0.45);
                }
              }

              const activeOverlay =
                !liteMode && !isBrick && !isPotato && isActive
                  ? resolveActiveLineOverlay(physilyricsConfig.exitMode, line.text, track.title)
                  : 'none';
              const heartPulse = !liteMode && !isBrick && !isPotato && isActive && hasHeartTrigger(line.text);

              const fontSizeClass = isBrick
                ? 'text-2xl sm:text-3xl font-black leading-[1.32]'
                : isActive
                ? 'text-2xl sm:text-3xl lg:text-[2.45rem] font-extrabold leading-[1.24]'
                : 'text-xl sm:text-2xl lg:text-3xl font-bold leading-[1.3]';

              const lineColorClass = isBrick
                ? isActive
                  ? 'text-white'
                  : isPassed
                  ? 'text-white/70'
                  : 'text-white/40'
                : isActive
                ? 'text-white'
                : isPassed
                ? 'text-white/45'
                : 'text-white/50';

              const initialLineProgress = isPassed ? '1' : '0';

              return (
                <button
                  key={`${idx}-${line.time}`}
                  ref={(el) => {
                    if (el) lineRefs.current.set(idx, el);
                    else lineRefs.current.delete(idx);
                  }}
                  type="button"
                  onClick={() => {
                    manualScrollUntilRef.current = 0;
                    onSeek(Math.max(0, line.time - lyricOffsetSec));
                  }}
                  style={
                    {
                      '--line-progress': initialLineProgress,
                      '--line-progress-pct': isPassed ? '100%' : '0%',
                      filter: blurPx > 0 ? `blur(${blurPx.toFixed(1)}px)` : undefined,
                      opacity: isBrick
                        ? 1
                        : isActive
                        ? 1
                        : Math.max(0.28, 0.72 - Math.min(dist, 5) * 0.08),
                      transform:
                        !isBrick && !isPotato && isActive ? 'scale(1.02)' : 'scale(1)',
                      transformOrigin: isDuetRight ? 'right center' : 'left center',
                    } as React.CSSProperties
                  }
                  className={`relative block w-full ${
                    isDuetRight ? 'text-right' : 'text-left'
                  } tracking-tight cursor-pointer rounded-xl px-2 py-1 ${
                    isBrick || liteMode ? '' : 'transition-all duration-300 hover:opacity-95'
                  } ${fontSizeClass} ${lineColorClass}`}
                >
                  {/* Active Line Overlays (Snow cap / Frost crystal / Word Aura in High & Ultra) */}
                  {activeOverlay === 'snow' && <SnowAccumulationCap progress={coarseLineProgress} />}
                  {activeOverlay === 'ice' && <FrostCrystalCap progress={coarseLineProgress} />}
                  {isHighOrUltra && isActive && (
                    <ActiveLineWordAura text={line.text} progress={coarseLineProgress} />
                  )}

                  {/* Optional Pronunciation Guide (above line) */}
                  {displayPrefs.showPronunciation && prText && (
                    <span
                      className={`block text-[11px] sm:text-xs font-mono font-medium tracking-wide mb-0.5 ${
                        isActive ? 'text-sky-200/95' : 'text-sky-200/55'
                      }`}
                    >
                      {prText}
                    </span>
                  )}

                  {/* Full-Line CSS Variable Progress Sweep (no word-by-word fragmentation) */}
                  {isActive ? (
                    <motion.span
                      layout={effectivePreset === 'ultra'}
                      transition={
                        effectivePreset === 'ultra'
                          ? { type: 'spring', stiffness: 260, damping: 24 }
                          : { duration: 0.25 }
                      }
                      className={heartPulse ? 'physilyric-heart-pulse block' : 'block'}
                    >
                      <CssVarLineSweep
                        text={line.text}
                        glow={effectivePreset === 'ultra' || effectivePreset === 'high'}
                        materialClass={materialClass}
                        minimal={isBrick || isPotato || liteMode}
                      />
                    </motion.span>
                  ) : (
                    <span className={`block ${heartPulse ? 'physilyric-heart-pulse' : ''}`}>
                      {line.text}
                    </span>
                  )}

                  {/* Optional Translation (below line) */}
                  {displayPrefs.showTranslation && trText && (
                    <span
                      className={`block text-xs sm:text-sm font-medium mt-1 leading-snug ${
                        isActive ? 'text-white/85' : 'text-white/50'
                      }`}
                    >
                      {trText}
                    </span>
                  )}
                </button>
              );
            })
          )}
          </div>
        </div>
      </div>
    </div>
  );
};
