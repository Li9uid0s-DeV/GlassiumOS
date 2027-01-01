import React, { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { motion } from 'framer-motion';
import {
  AudioWaveform,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Eye,
  EyeOff,
  Heart,
  ListMusic,
  Maximize2,
  Mic2,
  RefreshCw,
  Repeat,
  Repeat1,
  Shirt,
  Shuffle,
  Timer,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { RoundedPlayPauseIcon, RoundedSkipIcon } from './MusicTransportIcons';
import { Icon } from '../Icon';
import { useOS } from '../OSContext';
import {
  buildMoraWeightedWordsForLine,
  isUnsyncedLyricLines,
  type MonochromeTrack,
  type LyricLine,
  type LyricWord,
} from '../proxyService';
import { globalAudio } from '../globalAudioManager';
import {
  MusicAudioVisualizerCanvas,
  VISUALIZER_PRESETS,
  loadVisualizerSettings,
  saveVisualizerSettings,
  type VisualizerSettings,
} from './MusicAudioVisualizerCanvas';
import {
  loadPlayerStyleConfig,
  savePlayerStyleConfig,
  type PlayerStyleConfig,
} from './MusicPlayerStyleTypes';
import { MusicPhysicalMediaStage } from './MusicPhysicalMediaStage';
import { MusicPlayerStyleModal } from './MusicPlayerStyleModal';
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
  type TrackLinearCalibration,
  type TrackLinearCalibrationPoint,
  LYRIC_OFFSET_CHANGED_EVENT,
  VOCAL_LEAD_SECONDS,
  clearTrackLinearCalibration,
  computeLineProgress,
  computePredictiveScrollIndex,
  computeTwoPointLinearCalibration,
  enrichLyricsHybrid,
  findActiveLyricLineIndex,
  loadGlobalLyricOffset,
  loadLyricsDisplayPrefs,
  loadTrackLinearCalibration,
  loadTrackLyricOffset,
  normalizeMonochromeLyrics,
  roundLyricOffsetStep,
  saveGlobalLyricOffset,
  saveLyricsDisplayPrefs,
  saveTrackLinearCalibration,
  saveTrackLyricOffset,
} from './monochromeLyricsEngine';
import {
  TwoPointCalibrationBanner,
  PlainTapSyncRecorderCard,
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
   Per-Token Partial-Fill Karaoke Renderer (rAF-driven via --tok-p per <span>)
   Replaces full-line horizontal gradient so wrapped multi-line lyrics sweep
   strictly in reading order (Line 1 -> Line 2 -> Line 3) even on mobile widths.
   ============================================================================ */
const TokenKaraokeLine: React.FC<{
  text: string;
  words?: LyricWord[];
  glow: boolean;
  materialClass: string;
  minimal: boolean;
}> = ({ text, words, glow, materialClass, minimal }) => {
  if (!words || words.length === 0) {
    return <span>{text}</span>;
  }

  return (
    <span className="inline">
      {words.map((w, ti) => {
        if (minimal) {
          return (
            <span
              key={ti}
              data-tok-idx={ti}
              data-tok-minimal="1"
              className="inline-block whitespace-pre-wrap max-w-full transition-colors duration-75"
              style={{ color: 'rgba(255,255,255,0.42)' }}
            >
              {w.text}
            </span>
          );
        }
        if (materialClass) {
          return (
            <span
              key={ti}
              data-tok-idx={ti}
              data-tok-material="1"
              className={`inline-block whitespace-pre-wrap max-w-full ${materialClass}`}
              style={{
                opacity: 0.36,
                filter: glow ? 'drop-shadow(0 0 14px rgba(255,255,255,0.44))' : undefined,
              }}
            >
              {w.text}
            </span>
          );
        }
        return (
          <span
            key={ti}
            data-tok-idx={ti}
            className="inline-block whitespace-pre-wrap max-w-full"
            style={{
              backgroundImage:
                'linear-gradient(90deg, #ffffff 0%, #ffffff var(--tok-p, 0%), rgba(255,255,255,0.34) calc(var(--tok-p, 0%) + 12%), rgba(255,255,255,0.34) 100%)',
              WebkitBackgroundClip: 'text',
              backgroundClip: 'text',
              WebkitTextFillColor: 'transparent',
              filter: glow
                ? 'drop-shadow(0 0 14px rgba(255,255,255,0.46))'
                : 'drop-shadow(0 0 6px rgba(255,255,255,0.16))',
            }}
          >
            {w.text}
          </span>
        );
      })}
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
  isFavorite?: boolean;
  onToggleFavorite?: () => void;
  shuffleMode?: boolean;
  onToggleShuffle?: () => void;
  repeatMode?: 'off' | 'all' | 'one';
  onCycleRepeat?: () => void;
  volume?: number;
  onChangeVolume?: (v: number) => void;
  onOpenQueue?: () => void;
  nextTrack?: MonochromeTrack | null;
  qualityLabel?: string;
  isRemoteMode?: boolean;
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

function formatOffsetSec(sec: number): string {
  const rounded = roundLyricOffsetStep(sec, -12, 12);
  return rounded >= 0 ? `+${rounded.toFixed(2)}s` : `${rounded.toFixed(2)}s`;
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
  isFavorite = false,
  onToggleFavorite,
  shuffleMode = false,
  onToggleShuffle,
  repeatMode = 'off',
  onCycleRepeat,
  volume = 0.85,
  onChangeVolume,
  onOpenQueue,
  nextTrack = null,
  qualityLabel,
  isRemoteMode = false,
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
  const { liteMode } = useOS();
  // OS Lite Mode acts as a non-destructive runtime cap (keeps user's saved preset intact; caps medium/high/ultra -> low)
  const effectivePreset: LyricsGraphicsPreset =
    liteMode && (graphicsPreset === 'medium' || graphicsPreset === 'high' || graphicsPreset === 'ultra')
      ? 'low'
      : graphicsPreset;
  const isLiteCapped = liteMode && effectivePreset !== graphicsPreset;

  const [palette, setPalette] = useState<ArtworkPalette>(DEFAULT_PALETTE);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [styleModalOpen, setStyleModalOpen] = useState(false);
  const [playerStyleConfig, setPlayerStyleConfig] = useState<PlayerStyleConfig>(() =>
    loadPlayerStyleConfig()
  );
  const [menuTab, setMenuTab] = useState<'visualizer' | 'physilyrics'>('visualizer');
  const [showLyrics, setShowLyrics] = useState<boolean>(true);
  const [visSettings, setVisSettings] = useState<VisualizerSettings>(() => loadVisualizerSettings());
  const [chromeIdleHidden, setChromeIdleHidden] = useState<boolean>(false);
  const [manualChromeHidden, setManualChromeHidden] = useState<boolean>(false);
  const [mutedPrevVolume, setMutedPrevVolume] = useState<number>(0.85);
  const [trackOffsetSec, setTrackOffsetSec] = useState<number>(() =>
    loadTrackLyricOffset(track, duration)
  );
  const [globalOffsetSec, setGlobalOffsetSec] = useState<number>(() => loadGlobalLyricOffset());
  const effectiveOffsetSec = roundLyricOffsetStep(trackOffsetSec + globalOffsetSec, -12, 12);
  const [linearCal, setLinearCal] = useState<TrackLinearCalibration | null>(() =>
    loadTrackLinearCalibration(track, duration)
  );
  const [twoPointActive, setTwoPointActive] = useState<boolean>(false);
  const [twoPointP1, setTwoPointP1] = useState<TrackLinearCalibrationPoint | null>(null);
  const [twoPointError, setTwoPointError] = useState<string | null>(null);
  const [tapRecorderOpen, setTapRecorderOpen] = useState<boolean>(false);
  const [scrubRatio, setScrubRatio] = useState<number | null>(null);
  const [prevSkipSeq, setPrevSkipSeq] = useState(0);
  const [nextSkipSeq, setNextSkipSeq] = useState(0);
  const [activeIndex, setActiveIndex] = useState<number>(-1);
  const [scrollTargetIndex, setScrollTargetIndex] = useState<number>(-1);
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
  const [enrichmentError, setEnrichmentError] = useState<string | null>(null);
  const [chorusAutoActive, setChorusAutoActive] = useState(false);

  const overlayRootRef = useRef<HTMLDivElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const scrubTrackRef = useRef<HTMLDivElement | null>(null);
  const scrubFillRef = useRef<HTMLDivElement | null>(null);
  const scrubThumbRef = useRef<HTMLDivElement | null>(null);
  const lineRefs = useRef<Map<number, HTMLButtonElement>>(new Map());
  const manualScrollUntilRef = useRef<number>(0);
  const prevActiveIndexRef = useRef<number>(-1);
  const activeIndexRef = useRef<number>(-1);
  const scrollTargetRef = useRef<number>(-1);
  const lyricOffsetRef = useRef<number>(effectiveOffsetSec);
  const linearCalRef = useRef<TrackLinearCalibration | null>(linearCal);

  const syncMode = lyricsEngineSettings.syncEngineMode;
  const useAmLyricsView =
    syncMode === 'am-lyrics' && !twoPointActive && !tapRecorderOpen;
  const availableProviders = useMemo(
    () => getEnabledNativeProviders(lyricsEngineSettings),
    [lyricsEngineSettings]
  );
  const remoteAnchorRef = useRef<{ baseTime: number; capturedAtMs: number }>({
    baseTime: currentTime,
    capturedAtMs: typeof performance !== 'undefined' ? performance.now() : Date.now(),
  });
  const scrubRatioRef = useRef<number | null>(scrubRatio);
  const chorusAutoRef = useRef<boolean>(false);
  const chorusBaselineRef = useRef<number>(0.22);
  const chorusHighSinceRef = useRef<number>(0);
  const chorusHoldUntilRef = useRef<number>(0);
  const exitTimeoutRef = useRef<number | null>(null);
  const idleTimerRef = useRef<number | null>(null);

  useEffect(() => {
    remoteAnchorRef.current = {
      baseTime: currentTime,
      capturedAtMs: typeof performance !== 'undefined' ? performance.now() : Date.now(),
    };
  }, [currentTime, isPlaying, isRemoteMode]);

  const getLivePlaybackTime = useCallback((): number => {
    if (isRemoteMode) {
      if (!isPlaying) return Math.max(0, currentTime);
      const elapsedSec = Math.max(
        0,
        (performance.now() - remoteAnchorRef.current.capturedAtMs) / 1000
      );
      const est = remoteAnchorRef.current.baseTime + elapsedSec;
      return duration > 0 ? Math.min(duration, est) : est;
    }
    return isPlaying ? globalAudio.getCurrentTime() : currentTime;
  }, [isRemoteMode, isPlaying, currentTime, duration]);

  const updateVisSettings = useCallback((patch: Partial<VisualizerSettings>) => {
    setVisSettings((prev) => {
      const next = { ...prev, ...patch };
      saveVisualizerSettings(next);
      return next;
    });
  }, []);

  const stepVisualizerPreset = useCallback(
    (dir: -1 | 1) => {
      setVisSettings((prev) => {
        const curIdx = VISUALIZER_PRESETS.findIndex((p) => p.id === prev.preset);
        const safeIdx = curIdx >= 0 ? curIdx : 0;
        const nextIdx = (safeIdx + dir + VISUALIZER_PRESETS.length) % VISUALIZER_PRESETS.length;
        const next: VisualizerSettings = {
          enabled: true,
          preset: VISUALIZER_PRESETS[nextIdx].id,
        };
        saveVisualizerSettings(next);
        return next;
      });
    },
    []
  );

  const handleChangePlayerStyleConfig = useCallback((next: PlayerStyleConfig) => {
    setPlayerStyleConfig(next);
    savePlayerStyleConfig(next);
  }, []);

  // Idle Auto-Hide Chrome (4s inactivity hides top bar + "次に再生" card cleanly like Video 2)
  const pokeActivity = useCallback(() => {
    setChromeIdleHidden(false);
    setManualChromeHidden(false);
    if (idleTimerRef.current) {
      window.clearTimeout(idleTimerRef.current);
      idleTimerRef.current = null;
    }
    if (
      !isOpen ||
      settingsOpen ||
      styleModalOpen ||
      twoPointActive ||
      tapRecorderOpen ||
      scrubRatioRef.current !== null
    )
      return;
    idleTimerRef.current = window.setTimeout(() => {
      setChromeIdleHidden(true);
    }, 4000);
  }, [isOpen, settingsOpen, styleModalOpen, twoPointActive, tapRecorderOpen]);

  useEffect(() => {
    if (!isOpen) {
      setSettingsOpen(false);
      setStyleModalOpen(false);
      setChromeIdleHidden(false);
      setManualChromeHidden(false);
      if (idleTimerRef.current) {
        window.clearTimeout(idleTimerRef.current);
        idleTimerRef.current = null;
      }
      return;
    }
    pokeActivity();
    return () => {
      if (idleTimerRef.current) {
        window.clearTimeout(idleTimerRef.current);
        idleTimerRef.current = null;
      }
    };
  }, [isOpen, settingsOpen, styleModalOpen, scrubRatio, pokeActivity]);

  // Keyboard shortcuts: [ and ] cycle visualizer presets, Esc closes menu/overlay
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (styleModalOpen) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if (e.key === '[') {
        e.preventDefault();
        stepVisualizerPreset(-1);
        pokeActivity();
      } else if (e.key === ']') {
        e.preventDefault();
        stepVisualizerPreset(1);
        pokeActivity();
      } else if (e.key === 'Escape') {
        if (settingsOpen) {
          setSettingsOpen(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, settingsOpen, styleModalOpen, stepVisualizerPreset, pokeActivity, onClose]);

  lyricOffsetRef.current = effectiveOffsetSec;
  linearCalRef.current = linearCal;
  scrubRatioRef.current = scrubRatio;

  // Monochrome-derived normalized lines (duet V1:/V2:, bilingual merge preserving primary words, clean endTime spans)
  const syncedLines = useMemo<MonochromeSyncedLine[]>(
    () => normalizeMonochromeLyrics(lyrics, duration),
    [lyrics, duration]
  );
  const isUnsynced = useMemo(() => isUnsyncedLyricLines(lyrics), [lyrics]);

  // Resolve per-line word tokens: prioritize real Enhanced LRC / TTML timings untouched;
  // otherwise calibrate mora weights with pronunciation guide whenever available.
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

  const effectiveWordsRef = useRef<Array<LyricWord[] | undefined>>(effectiveWordsByLine);
  effectiveWordsRef.current = effectiveWordsByLine;

  const durationBucketKey = duration > 30 ? Math.round(duration / 3) * 3 : 0;

  useEffect(() => {
    setTrackOffsetSec(loadTrackLyricOffset(track, duration));
    setGlobalOffsetSec(loadGlobalLyricOffset());
    setLinearCal(loadTrackLinearCalibration(track, duration));
  }, [track?.id, track?.title, track?.artist, durationBucketKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onOffsetEvent = () => {
      setTrackOffsetSec(loadTrackLyricOffset(track, duration));
      setGlobalOffsetSec(loadGlobalLyricOffset());
      setLinearCal(loadTrackLinearCalibration(track, duration));
    };
    window.addEventListener(LYRIC_OFFSET_CHANGED_EVENT, onOffsetEvent);
    return () => window.removeEventListener(LYRIC_OFFSET_CHANGED_EVENT, onOffsetEvent);
  }, [track, duration]);

  useEffect(() => {
    prevActiveIndexRef.current = -1;
    activeIndexRef.current = -1;
    setActiveIndex(-1);
    setCoarseLineProgress(0);
    setExitingLine(null);
    setEnrichmentItems([]);
    setEnrichmentError(null);
    setTwoPointActive(false);
    setTwoPointP1(null);
    setTwoPointError(null);
    setTapRecorderOpen(false);
  }, [track?.id]);

  const handleTwoPointTapLine = useCallback(
    (lyricTime: number) => {
      if (!track) return;
      const audioTime = getLivePlaybackTime();
      const pt: TrackLinearCalibrationPoint = { lyricTime, audioTime };
      if (!twoPointP1) {
        setTwoPointP1(pt);
        setTwoPointError(null);
        return;
      }
      const computed = computeTwoPointLinearCalibration(twoPointP1, pt);
      if (!computed) {
        setTwoPointError(
          isJa
            ? '2点の間隔が近すぎます。曲の後半（5秒以上離れた行）でもう一度タップしてください。'
            : 'Points are too close. Tap a line at least 5 seconds apart.'
        );
        return;
      }
      const saved = saveTrackLinearCalibration(track, computed, duration);
      setLinearCal(saved);
      setTwoPointActive(false);
      setTwoPointP1(null);
      setTwoPointError(null);
    },
    [track, duration, twoPointP1, getLivePlaybackTime, isJa]
  );

  const handleResetLinearCalibration = useCallback(() => {
    if (!track) return;
    clearTrackLinearCalibration(track, duration);
    setLinearCal(null);
    setTwoPointActive(false);
    setTwoPointP1(null);
    setTwoPointError(null);
  }, [track, duration]);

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
      return;
    }

    const controller = new AbortController();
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
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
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

  const adjustTrackOffset = useCallback(
    (delta: number) => {
      if (!track) return;
      setTrackOffsetSec((prev) => saveTrackLyricOffset(track, prev + delta, duration));
    },
    [track, duration]
  );

  const resetTrackOffset = useCallback(() => {
    if (!track) return;
    setTrackOffsetSec(saveTrackLyricOffset(track, 0, duration));
  }, [track, duration]);

  const adjustGlobalOffset = useCallback((delta: number) => {
    setGlobalOffsetSec((prev) => saveGlobalLyricOffset(prev + delta));
  }, []);

  const resetGlobalOffset = useCallback(() => {
    setGlobalOffsetSec(saveGlobalLyricOffset(0));
  }, []);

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

  const applyTokenProgressToDom = useCallback(
    (lineIndex: number, adjustedTimeSec: number) => {
      if (lineIndex < 0) return;
      const el = lineRefs.current.get(lineIndex);
      const lineWords = effectiveWordsRef.current[lineIndex];
      if (!el || !lineWords || lineWords.length === 0) return;
      const tokEls = el.querySelectorAll<HTMLSpanElement>('[data-tok-idx]');
      if (tokEls.length === 0) return;

      const singTime = adjustedTimeSec + VOCAL_LEAD_SECONDS;
      for (let ti = 0; ti < tokEls.length && ti < lineWords.length; ti++) {
        const w = lineWords[ti];
        const span = tokEls[ti];
        let tokP: number;
        if (singTime <= w.start) {
          tokP = 0;
        } else if (singTime >= w.end) {
          tokP = 1;
        } else {
          tokP = (singTime - w.start) / Math.max(0.04, w.end - w.start);
        }
        const pctStr = tokP === 0 ? '0%' : tokP === 1 ? '100%' : `${(tokP * 100).toFixed(1)}%`;
        if (span.dataset.lastPct !== pctStr) {
          span.dataset.lastPct = pctStr;
          span.style.setProperty('--tok-p', pctStr);
          if (span.dataset.tokMinimal === '1') {
            span.style.color = tokP >= 0.35 ? '#ffffff' : 'rgba(255,255,255,0.42)';
          } else if (span.dataset.tokMaterial === '1') {
            span.style.opacity =
              tokP === 0 ? '0.36' : tokP === 1 ? '1' : (0.36 + tokP * 0.64).toFixed(2);
          }
        }
      }
    },
    []
  );

  // Immediately paint newly mounted active token spans (covers paused scrub & initial line mount)
  useEffect(() => {
    if (!isOpen || isUnsynced || activeIndex < 0) return;
    const rawTime = getLivePlaybackTime();
    const cal = linearCalRef.current;
    const calibratedTime = cal ? cal.a * rawTime + cal.b : rawTime;
    const adjustedTime = Math.max(0, calibratedTime + lyricOffsetRef.current);
    applyTokenProgressToDom(activeIndex, adjustedTime);
  }, [activeIndex, isOpen, isPlaying, isUnsynced, currentTime, effectiveOffsetSec, linearCal, effectiveWordsByLine, applyTokenProgressToDom, getLivePlaybackTime]);

  // High-precision requestAnimationFrame per-token CSS variable sync loop
  // Updates per-token --tok-p directly on DOM without triggering 60fps React re-renders.
  useEffect(() => {
    if (!isOpen) return;

    let rafId = 0;
    let lastClockTick = 0;
    let lastCoarseTick = 0;

    const applyFrame = (nowMs: number) => {
      const rawTime = getLivePlaybackTime();
      const cal = linearCalRef.current;
      const calibratedTime = cal ? cal.a * rawTime + cal.b : rawTime;
      const adjustedTime = Math.max(0, calibratedTime + lyricOffsetRef.current);

      if (!useAmLyricsView && !isUnsynced && syncedLines.length > 0) {
        const nextIdx = findActiveLyricLineIndex(syncedLines, adjustedTime);
        if (nextIdx !== activeIndexRef.current) {
          const prevEl = lineRefs.current.get(activeIndexRef.current);
          if (prevEl) {
            const passed = nextIdx > activeIndexRef.current;
            prevEl.style.setProperty('--line-progress', passed ? '1' : '0');
            prevEl.style.setProperty('--line-progress-pct', passed ? '100%' : '0%');
          }
          activeIndexRef.current = nextIdx;
          setActiveIndex(nextIdx);
        }

        const predictiveIdx = computePredictiveScrollIndex(syncedLines, nextIdx, adjustedTime);
        if (predictiveIdx !== scrollTargetRef.current) {
          scrollTargetRef.current = predictiveIdx;
          setScrollTargetIndex(predictiveIdx);
        }

        if (nextIdx >= 0) {
          const activeLine = syncedLines[nextIdx];
          const progress = computeLineProgress(activeLine, adjustedTime);
          const el = lineRefs.current.get(nextIdx);
          if (el) {
            el.style.setProperty('--line-progress', progress.toFixed(4));
            el.style.setProperty('--line-progress-pct', `${(progress * 100).toFixed(2)}%`);
          }
          applyTokenProgressToDom(nextIdx, adjustedTime);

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
  }, [isOpen, useAmLyricsView, isPlaying, currentTime, duration, syncedLines, isUnsynced, effectiveOffsetSec, linearCal, applyTokenProgressToDom, getLivePlaybackTime]);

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
      !syncedLines[prevIdx] ||
      syncedLines[prevIdx].isInterlude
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

  // Predictive auto-center (Lookahead) unless user manually scrolled within last 3 seconds
  useEffect(() => {
    if (!isOpen || useAmLyricsView || scrollTargetIndex < 0) return;
    if (Date.now() < manualScrollUntilRef.current) return;
    const el = lineRefs.current.get(scrollTargetIndex);
    if (!el) return;
    el.scrollIntoView({
      behavior: liteMode || effectivePreset === 'brick' || effectivePreset === 'potato' ? 'auto' : 'smooth',
      block: 'center',
    });
  }, [scrollTargetIndex, isOpen, useAmLyricsView, effectivePreset, liteMode]);

  const markManualScroll = useCallback(() => {
    manualScrollUntilRef.current = Date.now() + 3000;
  }, []);

  const handleCloseKey = useCallback(
    (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen && !styleModalOpen && !settingsOpen) onClose();
    },
    [isOpen, styleModalOpen, settingsOpen, onClose]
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
  const effectiveDuration =
    duration > 0
      ? duration
      : track.duration && Number.isFinite(track.duration) && track.duration > 0
      ? track.duration
      : 0;
  const displayedTime =
    scrubRatio !== null && effectiveDuration > 0 ? scrubRatio * effectiveDuration : clockTime;
  const progressPct =
    scrubRatio !== null
      ? scrubRatio * 100
      : effectiveDuration > 0
      ? Math.min(100, Math.max(0, (clockTime / effectiveDuration) * 100))
      : 0;

  const computeRatioFromClientX = (clientX: number): number => {
    const el = scrubTrackRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    return Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
  };

  const chromeHidden = (chromeIdleHidden || manualChromeHidden) && !settingsOpen && !styleModalOpen;
  void qualityLabel;

  const handleToggleBrowserFullscreen = () => {
    try {
      const rootEl = overlayRootRef.current || document.documentElement;
      if (document.fullscreenElement) {
        void document.exitFullscreen?.();
      } else {
        void rootEl.requestFullscreen?.();
      }
    } catch {
      // ignore iframe fullscreen restriction
    }
  };

  return (
    <div
      ref={overlayRootRef}
      onPointerMove={pokeActivity}
      onPointerDown={pokeActivity}
      className="absolute inset-0 z-50 flex flex-col overflow-hidden select-none text-white"
      style={{
        backgroundColor: isBrick ? palette.dominant : isPotato ? '#08090d' : '#07080c',
      }}
    >
      {/* Layer 0: Audio-Reactive Visualizer Canvas (5 Presets) OR Fallback Dynamic Backdrop */}
      {visSettings.enabled && !isBrick ? (
        <MusicAudioVisualizerCanvas
          enabled={visSettings.enabled}
          preset={visSettings.preset}
          palette={palette}
          isPlaying={isPlaying}
          liteMode={liteMode || isPotato}
        />
      ) : (
        <>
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
        </>
      )}

      {/* Physilyrics Single-Canvas Ambient Particles (Layered gently over backdrop) */}
      {particlesEnabled && resolvedParticleMode !== 'none' && showLyrics && (
        <PhysilyricsAmbientCanvas
          mode={resolvedParticleMode}
          intensity={effectiveIntensity}
          accentHex={accentHex}
          getBeatEnergy={() => globalAudio.getBeatEnergy()}
          paused={!isPlaying}
        />
      )}

      {/* ====================================================================
          TOP FLOATING CHROME (Auto-fades out after 4s idle just like Video 2)
         ==================================================================== */}
      <div
        className={`relative z-30 flex items-center justify-between px-5 sm:px-6 pt-4 pb-2 shrink-0 transition-opacity duration-500 ${
          chromeHidden ? 'opacity-0 pointer-events-none' : 'opacity-100'
        }`}
      >
        {/* Top-Left Cluster: Close (v) · Lyrics Toggle (Mic) · Visualizer/Physilyrics Menu (Wave) · Fullscreen */}
        <div className="relative flex items-center gap-2">
          <button
            type="button"
            onClick={onClose}
            title={isJa ? '閉じる (Esc)' : 'Close (Esc)'}
            aria-label={isJa ? '閉じる' : 'Close'}
            className="w-10 h-10 rounded-full hover:bg-white/12 flex items-center justify-center text-white/80 hover:text-white transition cursor-pointer"
          >
            <ChevronDown size={20} strokeWidth={2.1} />
          </button>

          {/* Lyrics Show/Hide Toggle Button (Screenshot 4 / Video 2) */}
          <button
            type="button"
            onClick={() => setShowLyrics((v) => !v)}
            title={
              showLyrics
                ? isJa
                  ? '歌詞を非表示にする'
                  : 'Hide lyrics'
                : isJa
                ? '歌詞を表示する'
                : 'Show lyrics'
            }
            aria-label={showLyrics ? (isJa ? '歌詞を非表示' : 'Hide lyrics') : isJa ? '歌詞を表示' : 'Show lyrics'}
            aria-pressed={showLyrics}
            className={`w-10 h-10 rounded-full flex items-center justify-center transition cursor-pointer ${
              showLyrics
                ? 'bg-white/22 text-white ring-1 ring-white/20 shadow-sm'
                : 'bg-white/[0.06] text-white/55 hover:text-white hover:bg-white/14'
            }`}
          >
            <Mic2 size={18} strokeWidth={2} />
          </button>

          {/* Visualizer & Physilyrics Integrated Menu Button (Screenshot 3) */}
          <button
            type="button"
            onClick={() => {
              setStyleModalOpen(false);
              setSettingsOpen((v) => !v);
            }}
            title={isJa ? 'ビジュアライザー & Physilyrics 設定' : 'Visualizer & Physilyrics Settings'}
            aria-label={isJa ? 'ビジュアライザー & Physilyrics 設定' : 'Visualizer & Physilyrics Settings'}
            aria-expanded={settingsOpen}
            className={`w-10 h-10 rounded-full flex items-center justify-center transition cursor-pointer ${
              settingsOpen || visSettings.enabled
                ? 'bg-white/22 text-white ring-1 ring-white/20 shadow-sm'
                : 'bg-white/[0.06] text-white/55 hover:text-white hover:bg-white/14'
            }`}
          >
            <AudioWaveform size={18} strokeWidth={2} />
          </button>

          {/* Player Style Customizer Button (Video-inspired T-shirt / Theme button) */}
          <button
            type="button"
            onClick={() => {
              setSettingsOpen(false);
              setStyleModalOpen(true);
            }}
            title={isJa ? 'プレーヤーのスタイルを変更' : 'Customize Player Style'}
            aria-label={isJa ? 'プレーヤーのスタイルを変更' : 'Customize Player Style'}
            aria-expanded={styleModalOpen}
            className={`w-10 h-10 rounded-full flex items-center justify-center transition cursor-pointer ${
              styleModalOpen
                ? 'bg-white/22 text-white ring-1 ring-white/20 shadow-sm'
                : 'bg-white/[0.06] text-white/75 hover:text-white hover:bg-white/14'
            }`}
          >
            <Shirt size={17} strokeWidth={2} />
          </button>

          <button
            type="button"
            onClick={handleToggleBrowserFullscreen}
            title={isJa ? '全画面表示切替' : 'Toggle fullscreen'}
            aria-label={isJa ? '全画面表示切替' : 'Toggle fullscreen'}
            className="w-10 h-10 rounded-full hover:bg-white/12 flex items-center justify-center text-white/75 hover:text-white transition cursor-pointer"
          >
            <Maximize2 size={17} strokeWidth={2} />
          </button>

          {/* ================================================================
              INTEGRATED VISUALIZER + PHYSILYRICS DROPDOWN MENU (Screenshot 3)
             ================================================================ */}
          {settingsOpen && (
            <div
              onClick={(e) => e.stopPropagation()}
              className="absolute left-12 top-12 w-[310px] sm:w-[330px] max-w-[90vw] max-h-[76vh] overflow-y-auto rounded-2xl border border-white/[0.12] bg-[#141418]/94 backdrop-blur-2xl shadow-[0_24px_64px_rgba(0,0,0,0.72)] p-2 text-white z-40"
            >
              {/* Top Minimal Segmented Tab Switch: Visualizer | Physilyrics */}
              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-white/[0.06] mb-2">
                <button
                  type="button"
                  onClick={() => setMenuTab('visualizer')}
                  className={`h-8 rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                    menuTab === 'visualizer'
                      ? 'bg-white/[0.16] text-white shadow-xs'
                      : 'text-white/55 hover:text-white/85'
                  }`}
                >
                  {isJa ? 'ビジュアライザー' : 'Visualizer'}
                </button>
                <button
                  type="button"
                  onClick={() => setMenuTab('physilyrics')}
                  className={`h-8 rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                    menuTab === 'physilyrics'
                      ? 'bg-white/[0.16] text-white shadow-xs'
                      : 'text-white/55 hover:text-white/85'
                  }`}
                >
                  Physilyrics
                </button>
              </div>

              {menuTab === 'visualizer' ? (
                <div className="space-y-1">
                  {/* Show Visualizer Toggle Row */}
                  <button
                    type="button"
                    onClick={() => updateVisSettings({ enabled: !visSettings.enabled })}
                    className="w-full h-10 px-3 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] flex items-center justify-between text-[13.5px] font-medium transition cursor-pointer"
                  >
                    <span>{isJa ? 'ビジュアライザーを表示' : 'Show Visualizer'}</span>
                    {visSettings.enabled && <Check size={16} strokeWidth={2.2} className="text-white" />}
                  </button>

                  <div className="my-1.5 border-t border-white/[0.08]" />

                  <div className="px-3 pt-1 pb-0.5 text-[11.5px] text-white/45 font-medium">
                    {isJa ? 'プリセット' : 'Presets'}
                  </div>

                  {VISUALIZER_PRESETS.map((p) => {
                    const active = visSettings.enabled && visSettings.preset === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => updateVisSettings({ enabled: true, preset: p.id })}
                        className={`w-full h-10 px-3 rounded-xl flex items-center justify-between text-[13.5px] transition cursor-pointer ${
                          active
                            ? 'bg-white/[0.09] text-white font-medium'
                            : 'text-white/82 hover:bg-white/[0.06] hover:text-white'
                        }`}
                      >
                        <span className="truncate">{isJa ? p.labelJa : p.labelEn}</span>
                        {active && <Check size={16} strokeWidth={2.2} className="text-white shrink-0" />}
                      </button>
                    );
                  })}

                  <div className="my-1.5 border-t border-white/[0.08]" />

                  <button
                    type="button"
                    onClick={() => stepVisualizerPreset(-1)}
                    className="w-full h-10 px-3 rounded-xl hover:bg-white/[0.07] flex items-center justify-between text-[13px] text-white/85 hover:text-white transition cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <ChevronLeft size={15} className="text-white/60" />
                      <span>{isJa ? '前のプリセット' : 'Previous Preset'}</span>
                    </span>
                    <span className="text-[11px] font-mono text-white/40">[</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => stepVisualizerPreset(1)}
                    className="w-full h-10 px-3 rounded-xl hover:bg-white/[0.07] flex items-center justify-between text-[13px] text-white/85 hover:text-white transition cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <ChevronRight size={15} className="text-white/60" />
                      <span>{isJa ? '次のプリセット' : 'Next Preset'}</span>
                    </span>
                    <span className="text-[11px] font-mono text-white/40">]</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-2.5 px-1 pb-1">
                  {/* Lyrics Graphics Quality Tier */}
                  <div className="px-2 pt-1 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11.5px] text-white/50 font-medium">
                        {isJa ? '歌詞レンダリング品質' : 'Lyrics Graphics'}
                      </span>
                      <span className="text-[10.5px] font-mono text-white/55">
                        {LYRICS_GRAPHICS_PRESET_META.find((m) => m.id === graphicsPreset)?.[
                          isJa ? 'labelJa' : 'labelEn'
                        ]}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      {LYRICS_GRAPHICS_PRESET_META.map((preset) => {
                        const active = graphicsPreset === preset.id;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => onChangeGraphicsPreset(preset.id)}
                            className={`h-8 px-2 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                              active
                                ? 'bg-white text-zinc-950'
                                : 'bg-white/[0.06] text-white/80 hover:bg-white/[0.12]'
                            }`}
                          >
                            {isJa ? preset.labelJa : preset.labelEn}
                          </button>
                        );
                      })}
                    </div>
                    {isLiteCapped && (
                      <div className="rounded-lg border border-emerald-400/25 bg-emerald-500/12 px-2.5 py-1.5 text-[10.5px] text-emerald-200 leading-snug">
                        {isJa
                          ? 'OS Lite モード有効中: 実行時は Low 相当に自動制限されます。'
                          : 'OS Lite Mode active: runtime capped at Low.'}
                      </div>
                    )}
                  </div>

                  <div className="border-t border-white/[0.08]" />

                  {/* Existing Physilyrics Engine Settings (Material, Particles, Exit, Intensity, 3D) */}
                  <PhysilyricsSettingsPanel
                    config={physilyricsConfig}
                    onChange={onChangePhysilyricsConfig}
                    isJa={isJa}
                    accentHex={accentHex}
                    compact
                    lightweightLocked={isLightweightPreset}
                  />

                  {/* 3D Luminous Quick Toggle */}
                  <div className="px-2 pt-1 border-t border-white/[0.08] space-y-1">
                    <button
                      type="button"
                      disabled={isLightweightPreset}
                      onClick={cycleLuminous3DMode}
                      className={`w-full h-9 px-2.5 rounded-xl flex items-center justify-between text-[12.5px] transition ${
                        isLightweightPreset
                          ? 'opacity-40 cursor-not-allowed'
                          : 'hover:bg-white/[0.08] cursor-pointer'
                      }`}
                    >
                      <span>{isJa ? '3D 発光コーラス演出' : '3D Luminous Chorus'}</span>
                      <span className="text-[11px] font-mono text-white/65">
                        {configuredLuminous3d === 'always'
                          ? isJa
                            ? '常時ON'
                            : 'Always'
                          : configuredLuminous3d === 'chorus-auto'
                          ? isJa
                            ? 'サビ自動'
                            : 'Auto'
                          : 'OFF'}
                      </span>
                    </button>

                    {/* Translation & Pronunciation Toggles */}
                    {syncedLines.length > 0 && (
                      <>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              updateDisplayPrefs({ showTranslation: !displayPrefs.showTranslation })
                            }
                            className="flex-1 h-9 px-2.5 rounded-xl hover:bg-white/[0.08] flex items-center justify-between text-[12.5px] transition cursor-pointer"
                          >
                            <span>{isJa ? '翻訳を表示' : 'Show Translation'}</span>
                            {displayPrefs.showTranslation && <Check size={15} strokeWidth={2.2} />}
                          </button>
                          {displayPrefs.showTranslation && (
                            <button
                              type="button"
                              onClick={() =>
                                updateDisplayPrefs({
                                  targetLang: displayPrefs.targetLang === 'ja' ? 'en' : 'ja',
                                })
                              }
                              className="h-9 px-2.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-[11px] font-mono font-bold cursor-pointer"
                            >
                              {displayPrefs.targetLang.toUpperCase()}
                            </button>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() =>
                            updateDisplayPrefs({
                              showPronunciation: !displayPrefs.showPronunciation,
                            })
                          }
                          className="w-full h-9 px-2.5 rounded-xl hover:bg-white/[0.08] flex items-center justify-between text-[12.5px] transition cursor-pointer"
                        >
                          <span>{isJa ? '発音ガイドを表示' : 'Pronunciation Guide'}</span>
                          {displayPrefs.showPronunciation && <Check size={15} strokeWidth={2.2} />}
                        </button>
                      </>
                    )}
                  </div>

                  {/* Timing Offset (0.05s step: Per-Track + Global Bluetooth) */}
                  {syncedLines.length > 0 && !isUnsynced && (
                    <div className="px-2 pt-2 border-t border-white/[0.08] space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[11.5px] text-white/50 font-medium">
                          {isJa ? '同期オフセット (0.05s)' : 'Sync Offset (0.05s)'}
                        </span>
                        <span className="text-[10.5px] font-mono tabular-nums text-amber-300">
                          {formatOffsetSec(effectiveOffsetSec)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 text-[11.5px]">
                        <span className="text-white/75">{isJa ? 'この曲' : 'Track'}</span>
                        <div className="flex items-center gap-1 font-mono tabular-nums">
                          <button
                            type="button"
                            onClick={() => adjustTrackOffset(-0.05)}
                            className="h-7 px-2 rounded-lg bg-white/[0.08] hover:bg-white/[0.16] cursor-pointer"
                          >
                            -0.05
                          </button>
                          <button
                            type="button"
                            onClick={resetTrackOffset}
                            className="min-w-[54px] h-7 px-1.5 rounded-lg bg-white/[0.05] text-center font-semibold cursor-pointer"
                          >
                            {formatOffsetSec(trackOffsetSec)}
                          </button>
                          <button
                            type="button"
                            onClick={() => adjustTrackOffset(0.05)}
                            className="h-7 px-2 rounded-lg bg-white/[0.08] hover:bg-white/[0.16] cursor-pointer"
                          >
                            +0.05
                          </button>
                        </div>
                      </div>
                      <div className="flex items-center justify-between gap-2 text-[11.5px]">
                        <span className="text-white/75">{isJa ? '全体 (BT)' : 'Global (BT)'}</span>
                        <div className="flex items-center gap-1 font-mono tabular-nums">
                          <button
                            type="button"
                            onClick={() => adjustGlobalOffset(-0.05)}
                            className="h-7 px-2 rounded-lg bg-white/[0.08] hover:bg-white/[0.16] cursor-pointer"
                          >
                            -0.05
                          </button>
                          <button
                            type="button"
                            onClick={resetGlobalOffset}
                            className="min-w-[54px] h-7 px-1.5 rounded-lg bg-white/[0.05] text-center font-semibold cursor-pointer"
                          >
                            {formatOffsetSec(globalOffsetSec)}
                          </button>
                          <button
                            type="button"
                            onClick={() => adjustGlobalOffset(0.05)}
                            className="h-7 px-2 rounded-lg bg-white/[0.08] hover:bg-white/[0.16] cursor-pointer"
                          >
                            +0.05
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Step 4-4 Sync Engine Switcher (am-lyrics / Native Multi / Classic LRCLIB) */}
                  {onChangeSyncEngineMode && (
                    <div className="px-2 pt-2 border-t border-white/[0.08] space-y-1.5">
                      <div className="text-[11px] font-medium text-white/55">
                        {isJa ? '歌詞同期エンジン' : 'Lyrics Sync Engine'}
                      </div>
                      <LyricsSyncModeSwitcher
                        mode={syncMode}
                        onChangeMode={onChangeSyncEngineMode}
                        isDark
                        isJa={isJa}
                        compact
                      />
                    </div>
                  )}

                  {/* Step 4-3 Manual Sync Tools (2-Point Linear Calibration, Tap-Sync LRC Recorder, Refetch) */}
                  <div className="px-2 pt-2 border-t border-white/[0.08] space-y-1.5">
                    {syncedLines.length > 0 && !isUnsynced && (
                      <button
                        type="button"
                        onClick={() => {
                          setTwoPointActive((v) => !v);
                          setTwoPointP1(null);
                          setTwoPointError(null);
                          setShowLyrics(true);
                          setSettingsOpen(false);
                        }}
                        className={`w-full h-8 px-2.5 rounded-xl flex items-center justify-between text-[11.5px] font-semibold transition cursor-pointer ${
                          twoPointActive || linearCal
                            ? 'bg-sky-500/20 text-sky-200 border border-sky-400/35'
                            : 'bg-white/[0.06] hover:bg-white/[0.12] text-white/85'
                        }`}
                      >
                        <span className="inline-flex items-center gap-1.5">
                          <Crosshair size={13} />
                          <span>{isJa ? '2点タップ線形補正 (a·t+b)' : '2-Point Linear Sync'}</span>
                        </span>
                        <span className="text-[10px] font-mono opacity-80">
                          {linearCal ? `a=${linearCal.a.toFixed(3)}` : isJa ? '開始' : 'Start'}
                        </span>
                      </button>
                    )}

                    {syncedLines.length > 0 && onSaveTapSyncedLyrics && (
                      <button
                        type="button"
                        onClick={() => {
                          setTapRecorderOpen((v) => !v);
                          setShowLyrics(true);
                          setSettingsOpen(false);
                        }}
                        className={`w-full h-8 px-2.5 rounded-xl flex items-center justify-between text-[11.5px] font-semibold transition cursor-pointer ${
                          tapRecorderOpen
                            ? 'bg-amber-500/20 text-amber-200 border border-amber-400/35'
                            : 'bg-white/[0.06] hover:bg-white/[0.12] text-white/85'
                        }`}
                      >
                        <span className="inline-flex items-center gap-1.5">
                          <Timer size={13} />
                          <span>{isJa ? 'タップ記録で同期LRC化' : 'Tap-Sync LRC Recorder'}</span>
                        </span>
                      </button>
                    )}

                    {onRefetchLyrics && (
                      <button
                        type="button"
                        onClick={() => {
                          setSettingsOpen(false);
                          onRefetchLyrics();
                        }}
                        className="w-full h-8 px-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-white/85 flex items-center justify-between text-[11.5px] font-semibold transition cursor-pointer"
                      >
                        <span className="inline-flex items-center gap-1.5">
                          <RefreshCw size={13} />
                          <span>{isJa ? 'キャッシュ破棄して歌詞再取得' : 'Purge Cache & Refetch Lyrics'}</span>
                        </span>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Top-Right: Manual Chrome Hide (Eye-Off) */}
        <button
          type="button"
          onClick={() => {
            setSettingsOpen(false);
            setManualChromeHidden((v) => !v);
          }}
          title={isJa ? 'UIコントロールを一時非表示' : 'Hide chrome'}
          aria-label={isJa ? 'UIコントロールを一時非表示' : 'Hide chrome'}
          className="w-10 h-10 rounded-full hover:bg-white/12 flex items-center justify-center text-white/75 hover:text-white transition cursor-pointer"
        >
          {manualChromeHidden ? <Eye size={18} /> : <EyeOff size={18} />}
        </button>
      </div>

      {/* ====================================================================
          MAIN STAGE: Vinyl Deck (Left or Centered when Lyrics OFF) + Lyrics
         ==================================================================== */}
      <div
        onClick={() => {
          if (settingsOpen) setSettingsOpen(false);
        }}
        className={`relative z-10 flex-1 min-h-0 flex flex-col md:flex-row items-center px-5 md:px-10 lg:px-14 pb-6 gap-6 md:gap-12 transition-all duration-300 ${
          showLyrics ? 'justify-between' : 'justify-center'
        }`}
      >
        {/* Left (or Centered) Spinning Vinyl Record + Controls + "次に再生" Card */}
        <div
          className={`flex flex-col items-center justify-center gap-4 shrink-0 transition-all duration-300 ${
            showLyrics
              ? 'w-full max-w-[360px] md:w-[340px] lg:w-[390px]'
              : 'w-full max-w-[430px]'
          }`}
        >
          {/* Customizable Physical Media Stage (Sleeve & Sliding Disc / Classic & Modern Vinyl / CD / Cassette / Minimal) */}
          <MusicPhysicalMediaStage
            track={track}
            isPlaying={isPlaying}
            config={playerStyleConfig}
            palette={palette}
            isJa={isJa}
            reducedMotion={liteMode || isBrick}
            size="lg"
            onTogglePlay={onTogglePlay}
          />

          {/* Centered Track Title + Amber Quality Badge + Album + Artist */}
          <div className="w-full text-center space-y-1 px-2">
            <div className="flex items-center justify-center gap-2 min-w-0">
              <h2 className="text-2xl sm:text-[26px] font-extrabold tracking-tight text-white truncate">
                {track.title}
              </h2>
            </div>
            {track.album && track.album !== 'Single / Album' && (
              <div className="text-[13px] text-white/62 truncate">{track.album}</div>
            )}
            <button
              type="button"
              onClick={() => {
                if (onSelectArtist) {
                  onClose();
                  onSelectArtist(track.artist);
                }
              }}
              className="text-[13px] text-white/55 hover:text-white hover:underline truncate mx-auto block cursor-pointer"
            >
              {track.artist}
            </button>
          </div>

          {/* Scrubber + 7-Button Transport Row + Volume */}
          <div className="w-full space-y-3.5 px-1">
            <div className="flex items-center gap-3">
              <span className="text-[11px] font-mono tabular-nums text-white/55 w-9 text-right shrink-0">
                {formatClock(displayedTime)}
              </span>
              <div
                ref={scrubTrackRef}
                role="slider"
                aria-label={isJa ? '再生位置シークバー' : 'Seek bar'}
                aria-valuemin={0}
                aria-valuemax={Math.max(0, Math.round(effectiveDuration))}
                aria-valuenow={Math.round(displayedTime)}
                onPointerDown={(e) => {
                  if (effectiveDuration <= 0) return;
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
                  if (effectiveDuration > 0) onSeek(finalRatio * effectiveDuration);
                }}
                onPointerCancel={() => setScrubRatio(null)}
                className="flex-1 py-2 cursor-pointer group touch-none"
              >
                <div className="relative h-1.5 rounded-full bg-white/20">
                  <div
                    ref={scrubFillRef}
                    className="h-full rounded-full bg-white/85"
                    style={{ width: `${progressPct}%` }}
                  />
                  <div
                    ref={scrubThumbRef}
                    className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3 h-3 rounded-full bg-white shadow-md opacity-90 group-hover:scale-125 transition-transform"
                    style={{ left: `${progressPct}%` }}
                  />
                </div>
              </div>
              <span className="text-[11px] font-mono tabular-nums text-white/55 w-9 shrink-0">
                {effectiveDuration > 0 ? formatClock(effectiveDuration) : '--:--'}
              </span>
            </div>

            {/* 7-Button Transport Row (Screenshot 2: Heart · Shuffle · Prev · White Play · Next · Repeat · Queue) */}
            <div className="flex items-center justify-between px-1">
              <button
                type="button"
                onClick={onToggleFavorite}
                title={isFavorite ? (isJa ? 'お気に入り解除' : 'Unfavorite') : isJa ? 'お気に入り' : 'Favorite'}
                aria-label={isJa ? 'お気に入り切替' : 'Toggle favorite'}
                className={`w-9 h-9 rounded-full flex items-center justify-center transition cursor-pointer ${
                  isFavorite ? 'text-rose-400' : 'text-white/60 hover:text-white hover:bg-white/10'
                }`}
              >
                <Heart size={18} fill={isFavorite ? 'currentColor' : 'none'} />
              </button>

              <button
                type="button"
                onClick={onToggleShuffle}
                title={isJa ? 'シャッフル' : 'Shuffle'}
                aria-label={isJa ? 'シャッフル' : 'Shuffle'}
                className={`w-9 h-9 rounded-full flex items-center justify-center transition cursor-pointer ${
                  shuffleMode ? 'text-white bg-white/15' : 'text-white/60 hover:text-white hover:bg-white/10'
                }`}
              >
                <Shuffle size={17} />
              </button>

              <button
                type="button"
                onClick={() => {
                  setPrevSkipSeq((s) => s + 1);
                  onPrev();
                }}
                title={isJa ? '前の曲' : 'Previous'}
                aria-label={isJa ? '前の曲' : 'Previous'}
                className="music-transport-press w-11 h-11 rounded-full text-white/90 hover:text-white hover:bg-white/10 transition flex items-center justify-center cursor-pointer"
              >
                <RoundedSkipIcon direction="prev" triggerSeq={prevSkipSeq} size={24} />
              </button>

              <button
                type="button"
                onClick={onTogglePlay}
                title={isPlaying ? (isJa ? '一時停止' : 'Pause') : isJa ? '再生' : 'Play'}
                aria-label={isPlaying ? (isJa ? '一時停止' : 'Pause') : isJa ? '再生' : 'Play'}
                className="music-transport-press w-13 h-13 rounded-full bg-white text-zinc-950 hover:scale-105 transition flex items-center justify-center shadow-[0_8px_24px_rgba(0,0,0,0.45)] cursor-pointer"
              >
                <RoundedPlayPauseIcon isPlaying={isPlaying} size={25} />
              </button>

              <button
                type="button"
                onClick={() => {
                  setNextSkipSeq((s) => s + 1);
                  onNext();
                }}
                title={isJa ? '次の曲' : 'Next'}
                aria-label={isJa ? '次の曲' : 'Next'}
                className="music-transport-press w-11 h-11 rounded-full text-white/90 hover:text-white hover:bg-white/10 transition flex items-center justify-center cursor-pointer"
              >
                <RoundedSkipIcon direction="next" triggerSeq={nextSkipSeq} size={24} />
              </button>

              <button
                type="button"
                onClick={onCycleRepeat}
                title={isJa ? 'リピート' : 'Repeat'}
                aria-label={isJa ? 'リピート' : 'Repeat'}
                className={`w-9 h-9 rounded-full flex items-center justify-center transition cursor-pointer ${
                  repeatMode !== 'off'
                    ? 'text-white bg-white/15'
                    : 'text-white/60 hover:text-white hover:bg-white/10'
                }`}
              >
                {repeatMode === 'one' ? <Repeat1 size={17} /> : <Repeat size={17} />}
              </button>

              <button
                type="button"
                onClick={() => {
                  if (onOpenQueue) {
                    onClose();
                    onOpenQueue();
                  }
                }}
                title={isJa ? '再生キュー' : 'Queue'}
                aria-label={isJa ? '再生キュー' : 'Queue'}
                className="w-9 h-9 rounded-full text-white/60 hover:text-white hover:bg-white/10 flex items-center justify-center transition cursor-pointer"
              >
                <ListMusic size={18} />
              </button>
            </div>

            {/* Centered Slim Volume Control (Screenshot 2) */}
            {onChangeVolume && (
              <div className="flex items-center justify-center gap-2.5 pt-0.5 px-8">
                <button
                  type="button"
                  onClick={() => {
                    if (volume > 0.01) {
                      setMutedPrevVolume(volume);
                      onChangeVolume(0);
                    } else {
                      onChangeVolume(mutedPrevVolume > 0.05 ? mutedPrevVolume : 0.75);
                    }
                  }}
                  aria-label={volume <= 0.01 ? (isJa ? 'ミュート解除' : 'Unmute') : isJa ? 'ミュート' : 'Mute'}
                  className="text-white/55 hover:text-white transition cursor-pointer shrink-0"
                >
                  {volume <= 0.01 ? <VolumeX size={15} /> : <Volume2 size={15} />}
                </button>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={volume}
                  onChange={(e) => onChangeVolume(Number(e.target.value))}
                  aria-label={isJa ? '音量' : 'Volume'}
                  className="w-36 h-1 accent-white bg-white/20 rounded-full cursor-pointer"
                />
              </div>
            )}
          </div>

          {/* "次に再生" (Up Next) Card — Auto-fades with Top Chrome on 4s Idle (Video 2) */}
          {nextTrack && (
            <button
              type="button"
              onClick={onNext}
              className={`w-full mt-1 px-3 py-2.5 rounded-xl border border-white/[0.12] bg-white/[0.05] hover:bg-white/[0.10] backdrop-blur-md flex items-center gap-3 text-left transition-all duration-500 cursor-pointer ${
                chromeHidden ? 'opacity-0 pointer-events-none' : 'opacity-100'
              }`}
            >
              {nextTrack.artworkUrl ? (
                <img
                  src={nextTrack.artworkUrl}
                  alt={nextTrack.title}
                  referrerPolicy="no-referrer"
                  className="w-9 h-9 rounded-lg object-cover shrink-0 bg-white/10"
                />
              ) : (
                <div className="w-9 h-9 rounded-lg bg-white/10 flex items-center justify-center shrink-0">
                  <Icon name="Music" size={14} fluent={false} className="text-white/55" />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="text-[10px] text-white/50 font-medium leading-tight">
                  {isJa ? '次に再生' : 'Up Next'}
                </div>
                <div className="text-xs font-semibold text-white/92 truncate mt-0.5">
                  {nextTrack.title} · <span className="text-white/65 font-normal">{nextTrack.artist}</span>
                </div>
              </div>
            </button>
          )}
        </div>

        {/* Right Full-Height Synchronized Lyrics Stream OR am-lyrics OR 3D Luminous Particle Stage */}
        {showLyrics && (
        <div className="relative flex-1 min-h-0 h-full w-full flex flex-col">
          {useAmLyricsView ? (
            <div className="flex-1 min-h-0 h-full w-full flex flex-col px-2 md:px-4 py-2 overflow-hidden">
              <MusicAmLyricsView
                track={track}
                durationSec={duration}
                isrc={resolvedIsrc || lyricsSourceMeta?.isrc}
                isPlaying={isPlaying}
                isDark
                isJa={isJa}
                reducedMotion={liteMode || isBrick || isPotato}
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
          <>
          {isLuminous3DActive && (
            <div className="absolute inset-0 z-10 overflow-hidden rounded-2xl">
              <Luminous3DLyricsCanvas
                lines={syncedLines}
                enrichmentItems={enrichmentItems}
                showTranslation={displayPrefs.showTranslation}
                showPronunciation={displayPrefs.showPronunciation}
                isPlaying={isPlaying}
                currentTime={currentTime}
                lyricOffsetSec={effectiveOffsetSec}
                palette={palette}
                accentHex={accentHex}
                maxParticles={luminous3DMaxParticles}
                getCurrentTime={() => {
                  const raw = getLivePlaybackTime();
                  const cal = linearCalRef.current;
                  return cal ? cal.a * raw + cal.b : raw;
                }}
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
            <div className="space-y-4 py-12">
              <div className="text-white/60 text-xl font-bold">
                {isJa ? 'この楽曲の同期歌詞はまだ登録されていません' : 'No synchronized lyrics available for this track'}
              </div>
              {onRefetchLyrics && (
                <button
                  type="button"
                  onClick={onRefetchLyrics}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white/10 hover:bg-white/18 border border-white/15 text-xs font-bold text-white transition cursor-pointer"
                >
                  <RefreshCw size={14} />
                  <span>{isJa ? 'キャッシュ破棄して再取得' : 'Purge Cache & Refetch'}</span>
                </button>
              )}
              <MusicLyricsSourceFooter
                sourceId={lyricsSourceMeta?.providerId || 'none'}
                sourceLabel={lyricsSourceMeta?.sourceLabel || (isJa ? '未取得' : 'None')}
                granularity={lyricsSourceMeta?.granularity || 'plain'}
                songWriters={lyricsSourceMeta?.songWriters}
                availableProviders={availableProviders}
                isSwitching={isSwitchingSource}
                isDark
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
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-amber-500/15 border border-amber-400/35 text-amber-200 text-xs font-semibold">
                  <Icon name="Info" size={14} fluent={false} />
                  <span>
                    {isJa
                      ? '非同期歌詞（タイムスタンプなしのため自動スクロール・行シーク無効）'
                      : 'Unsynced lyrics (no timestamps; auto-scroll and click-to-seek disabled)'}
                  </span>
                </div>
                {onSaveTapSyncedLyrics && (
                  <button
                    type="button"
                    onClick={() => setTapRecorderOpen((v) => !v)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-400/20 hover:bg-amber-400/30 border border-amber-300/40 text-amber-100 text-xs font-bold transition cursor-pointer"
                  >
                    <Timer size={13} />
                    <span>{isJa ? 'タップで同期LRC化' : 'Tap-Sync to LRC'}</span>
                  </button>
                )}
                {onRefetchLyrics && (
                  <button
                    type="button"
                    onClick={onRefetchLyrics}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/18 border border-white/15 text-white/85 text-xs font-semibold transition cursor-pointer"
                  >
                    <RefreshCw size={13} />
                    <span>{isJa ? '再取得' : 'Refetch'}</span>
                  </button>
                )}
              </div>
              {tapRecorderOpen && onSaveTapSyncedLyrics && (
                <PlainTapSyncRecorderCard
                  sourceLines={syncedLines}
                  getLiveAudioTime={getLivePlaybackTime}
                  isDark
                  isJa={isJa}
                  onSave={(recorded) => {
                    onSaveTapSyncedLyrics(recorded);
                    setTapRecorderOpen(false);
                  }}
                  onClose={() => setTapRecorderOpen(false)}
                />
              )}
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
              <MusicLyricsSourceFooter
                sourceId={lyricsSourceMeta?.providerId || 'lrclib'}
                sourceLabel={lyricsSourceMeta?.sourceLabel || 'LRCLIB'}
                granularity={lyricsSourceMeta?.granularity || 'plain'}
                songWriters={lyricsSourceMeta?.songWriters}
                availableProviders={availableProviders}
                isSwitching={isSwitchingSource}
                isDark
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
            <>
            <TwoPointCalibrationBanner
              active={twoPointActive}
              point1={twoPointP1}
              errorMsg={twoPointError}
              savedCalibration={linearCal}
              isDark
              isJa={isJa}
              onCancel={() => {
                setTwoPointActive(false);
                setTwoPointP1(null);
                setTwoPointError(null);
              }}
              onResetSaved={handleResetLinearCalibration}
            />
            {tapRecorderOpen && onSaveTapSyncedLyrics && (
              <div className="mb-4">
                <PlainTapSyncRecorderCard
                  sourceLines={syncedLines}
                  getLiveAudioTime={getLivePlaybackTime}
                  isDark
                  isJa={isJa}
                  onSave={(recorded) => {
                    onSaveTapSyncedLyrics(recorded);
                    setTapRecorderOpen(false);
                  }}
                  onClose={() => setTapRecorderOpen(false)}
                />
              </div>
            )}
            {syncedLines.some((l) => Boolean(l.isCatalogFallback)) && (
              <div className="mb-3 inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-amber-500/15 border border-amber-400/35 text-amber-200 text-xs font-semibold">
                <Icon name="Info" size={14} fluent={false} className="shrink-0" />
                <span>
                  {isJa
                    ? '内蔵カタログ抜粋歌詞（途中まで同期・外部歌詞未取得時の最終フォールバック）'
                    : 'Built-in catalog excerpt (partial sync fallback — external lyrics unavailable)'}
                </span>
              </div>
            )}
            {syncedLines.map((line, idx) => {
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

              const fontSizeClass = line.isBackground
                ? 'text-base sm:text-lg lg:text-xl font-semibold italic leading-[1.35] -mt-2'
                : isBrick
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
                    if (twoPointActive) {
                      handleTwoPointTapLine(line.time);
                      return;
                    }
                    manualScrollUntilRef.current = 0;
                    const cal = linearCalRef.current;
                    const targetAudio = cal
                      ? (line.time - effectiveOffsetSec - cal.b) / cal.a
                      : line.time - effectiveOffsetSec;
                    onSeek(Math.max(0, targetAudio));
                  }}
                  style={
                    {
                      '--line-progress': initialLineProgress,
                      '--line-progress-pct': isPassed ? '100%' : '0%',
                      filter: !twoPointActive && blurPx > 0 ? `blur(${blurPx.toFixed(1)}px)` : undefined,
                      opacity:
                        (twoPointActive
                          ? 0.96
                          : isBrick
                          ? 1
                          : isActive
                          ? 1
                          : Math.max(0.28, 0.72 - Math.min(dist, 5) * 0.08)) *
                        (line.isBackground ? 0.74 : 1),
                      transform:
                        !isBrick && !isPotato && isActive ? 'scale(1.02)' : 'scale(1)',
                      transformOrigin: isDuetRight ? 'right center' : 'left center',
                    } as React.CSSProperties
                  }
                  className={`relative block w-full ${
                    isDuetRight ? 'text-right' : 'text-left'
                  } tracking-tight cursor-pointer rounded-xl px-2 py-1 ${
                    twoPointActive ? 'hover:bg-sky-400/15 ring-1 ring-transparent hover:ring-sky-300/40' : ''
                  } ${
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

                  {/* Per-Token Span Karaoke Sweep (reading-order safe on wrapped mobile lines) */}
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
                      <TokenKaraokeLine
                        text={line.text}
                        words={effectiveWordsByLine[idx]}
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
            })}
            <MusicLyricsSourceFooter
              sourceId={lyricsSourceMeta?.providerId || 'lrclib'}
              sourceLabel={lyricsSourceMeta?.sourceLabel || 'LRCLIB'}
              granularity={lyricsSourceMeta?.granularity || 'line'}
              songWriters={lyricsSourceMeta?.songWriters}
              availableProviders={availableProviders}
              isSwitching={isSwitchingSource}
              isDark
              isJa={isJa}
              showCreditLine={lyricsEngineSettings.showFooterCredit}
              onCycleSwitch={onCycleSwitchSource}
              onSelectProvider={onSelectLyricsProvider}
              onSwitchToAmLyrics={
                onChangeSyncEngineMode ? () => onChangeSyncEngineMode('am-lyrics') : undefined
              }
            />
            </>
          )}
          </div>
          </>
          )}
        </div>
        )}
      </div>

      {/* Video-Inspired Player Style Customizer Modal (6 Physical Styles + Fine-Tuning + Last 3s Test) */}
      <MusicPlayerStyleModal
        isOpen={styleModalOpen}
        onClose={() => setStyleModalOpen(false)}
        track={track}
        duration={duration}
        isPlaying={isPlaying}
        palette={palette}
        config={playerStyleConfig}
        onChangeConfig={handleChangePlayerStyleConfig}
        onTestEndTransition={() => {
          setStyleModalOpen(false);
          if (duration > 4) {
            onSeek(Math.max(0, duration - 3));
            if (!isPlaying) onTogglePlay();
          }
          pokeActivity();
        }}
        isJa={isJa}
        reducedMotion={liteMode || isBrick}
      />
    </div>
  );
};
