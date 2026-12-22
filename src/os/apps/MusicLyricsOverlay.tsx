import React, { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { motion } from 'framer-motion';
import { Icon } from '../Icon';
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
} from './PhysilyricsEngine';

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
   Per-Word / Character Karaoke Highlight Renderer (High & Ultra Presets)
   ============================================================================ */
const KaraokeSweepLine: React.FC<{
  line: LyricLine;
  currentTime: number;
  lineEndTime: number;
  glow: boolean;
  materialClass: string;
}> = ({ line, currentTime, lineEndTime, glow, materialClass }) => {
  const words = line.words;
  if (words && words.length > 0) {
    return (
      <span className={materialClass}>
        {words.map((w, i) => {
          const wDur = Math.max(0.08, w.end - w.start);
          const pct = Math.max(0, Math.min(1, (currentTime - w.start) / wDur));
          const isCurrent = pct > 0 && pct < 1;
          const isDone = pct >= 1;
          return (
            <span
              key={`${i}-${w.start}`}
              className="inline-block whitespace-pre-wrap transition-transform duration-150"
              style={{
                transform: isCurrent ? 'translateY(-1.5px)' : undefined,
                color: materialClass
                  ? undefined
                  : isDone
                  ? '#ffffff'
                  : isCurrent
                  ? '#ffffff'
                  : 'rgba(255,255,255,0.38)',
                opacity: materialClass ? (isDone || isCurrent ? 1 : 0.45) : 1,
                textShadow:
                  glow && (isCurrent || isDone)
                    ? '0 0 22px rgba(255,255,255,0.68), 0 0 42px rgba(255,255,255,0.28)'
                    : undefined,
                backgroundImage:
                  !materialClass && isCurrent
                    ? `linear-gradient(90deg, #ffffff ${Math.round(pct * 100)}%, rgba(255,255,255,0.38) ${Math.min(100, Math.round(pct * 100) + 12)}%)`
                    : undefined,
                WebkitBackgroundClip: !materialClass && isCurrent ? 'text' : undefined,
                WebkitTextFillColor: !materialClass && isCurrent ? 'transparent' : undefined,
              }}
            >
              {w.text}
            </span>
          );
        })}
      </span>
    );
  }

  // Fallback sweep across entire line if word timings aren't provided
  const lineDur = Math.max(0.5, lineEndTime - line.time);
  const progress = Math.max(0, Math.min(1, (currentTime - line.time) / lineDur));
  const pct = Math.round(progress * 100);
  if (materialClass) {
    return <span className={materialClass}>{line.text}</span>;
  }
  return (
    <span
      style={{
        backgroundImage: `linear-gradient(90deg, #ffffff ${pct}%, rgba(255,255,255,0.38) ${Math.min(100, pct + 10)}%)`,
        WebkitBackgroundClip: 'text',
        WebkitTextFillColor: 'transparent',
        filter: glow ? 'drop-shadow(0 0 18px rgba(255,255,255,0.45))' : undefined,
      }}
    >
      {line.text}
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
  const [palette, setPalette] = useState<ArtworkPalette>(DEFAULT_PALETTE);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [smoothTime, setSmoothTime] = useState(currentTime);
  const [lyricOffsetSec, setLyricOffsetSec] = useState<number>(() => loadLyricOffset(track?.id));
  const [scrubRatio, setScrubRatio] = useState<number | null>(null);
  const [exitingLine, setExitingLine] = useState<{
    index: number;
    text: string;
    effect: ResolvedExitEffect;
    key: string;
  } | null>(null);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const scrubTrackRef = useRef<HTMLDivElement | null>(null);
  const lineRefs = useRef<Map<number, HTMLButtonElement>>(new Map());
  const manualScrollUntilRef = useRef<number>(0);
  const prevActiveIndexRef = useRef<number>(-1);
  const exitTimeoutRef = useRef<number | null>(null);

  useEffect(() => {
    setLyricOffsetSec(loadLyricOffset(track?.id));
    prevActiveIndexRef.current = -1;
    setExitingLine(null);
  }, [track?.id]);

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

  // Smooth rAF time interpolation for medium / high / ultra presets
  useEffect(() => {
    setSmoothTime(currentTime);
  }, [currentTime]);

  useEffect(() => {
    if (!isOpen || !isPlaying) return;
    if (graphicsPreset === 'brick' || graphicsPreset === 'potato') return;
    let rafId = 0;
    const tick = () => {
      setSmoothTime(globalAudio.getCurrentTime());
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isOpen, isPlaying, graphicsPreset]);

  const effectiveTime =
    graphicsPreset === 'brick' || graphicsPreset === 'potato' ? currentTime : smoothTime;
  const syncedLyricTime = Math.max(0, effectiveTime + lyricOffsetSec);
  const isUnsynced = useMemo(() => isUnsyncedLyricLines(lyrics), [lyrics]);

  const activeIndex = useMemo(() => {
    if (!lyrics || lyrics.length === 0 || isUnsynced) return -1;
    let idx = -1;
    for (let i = 0; i < lyrics.length; i++) {
      if (syncedLyricTime + 0.12 >= lyrics[i].time) {
        idx = i;
      } else {
        break;
      }
    }
    return idx;
  }, [lyrics, syncedLyricTime, isUnsynced]);

  // Effective Physilyrics intensity & particle mode based on 6-tier graphics preset
  const effectiveIntensity = useMemo(() => {
    if (graphicsPreset === 'low') return 'minimal' as const;
    if (graphicsPreset === 'high' || graphicsPreset === 'ultra') return 'cinematic' as const;
    return physilyricsConfig.intensity;
  }, [graphicsPreset, physilyricsConfig.intensity]);

  const particlesEnabled =
    graphicsPreset !== 'brick' && graphicsPreset !== 'potato';

  const resolvedParticleMode = useMemo(() => {
    if (!particlesEnabled) return 'none' as const;
    return resolveAmbientParticleMode(
      physilyricsConfig.particles,
      track?.title || '',
      lyrics.map((l) => l.text).join(' ')
    );
  }, [particlesEnabled, physilyricsConfig.particles, track?.title, lyrics]);

  const materialClass = useMemo(() => {
    if (graphicsPreset === 'brick' || graphicsPreset === 'potato') return '';
    return getPhysilyricsMaterialClass(physilyricsConfig.material);
  }, [graphicsPreset, physilyricsConfig.material]);

  // Trigger single-line Physilyrics exit animation when singing moves to next line
  useEffect(() => {
    const prevIdx = prevActiveIndexRef.current;
    prevActiveIndexRef.current = activeIndex;

    if (
      !isOpen ||
      graphicsPreset === 'brick' ||
      prevIdx < 0 ||
      prevIdx === activeIndex ||
      !lyrics[prevIdx]
    ) {
      return;
    }

    const finishedText = lyrics[prevIdx].text;
    const resolvedEffect: ResolvedExitEffect =
      graphicsPreset === 'potato'
        ? 'normal'
        : resolveLineExitEffect(physilyricsConfig.exitMode, finishedText, track?.title || '');

    if (resolvedEffect === 'normal' && graphicsPreset === 'potato') return;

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
  }, [activeIndex, isOpen, graphicsPreset, lyrics, physilyricsConfig.exitMode, track?.title, effectiveIntensity]);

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
      behavior: graphicsPreset === 'brick' || graphicsPreset === 'potato' ? 'auto' : 'smooth',
      block: 'center',
    });
  }, [activeIndex, isOpen, graphicsPreset]);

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

  const isBrick = graphicsPreset === 'brick';
  const isPotato = graphicsPreset === 'potato';
  const isHighOrUltra = graphicsPreset === 'high' || graphicsPreset === 'ultra';
  const allowBlur = graphicsPreset === 'medium' || graphicsPreset === 'high' || graphicsPreset === 'ultra';
  const displayedTime = scrubRatio !== null && duration > 0 ? scrubRatio * duration : effectiveTime;
  const progressPct =
    scrubRatio !== null
      ? scrubRatio * 100
      : duration > 0
      ? Math.min(100, Math.max(0, (effectiveTime / duration) * 100))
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
      {graphicsPreset === 'low' && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background: `linear-gradient(145deg, ${palette.c1} 0%, ${palette.c2} 48%, ${palette.c3} 100%)`,
          }}
        />
      )}

      {graphicsPreset === 'medium' && (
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

      {graphicsPreset === 'high' && (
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

      {graphicsPreset === 'ultra' && (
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
          className="w-9 h-9 rounded-full bg-black/30 hover:bg-black/50 border border-white/15 flex items-center justify-center text-white/90 hover:text-white transition cursor-pointer"
        >
          <Icon name="ChevronDown" size={18} fluent={false} />
        </button>

        <div className="flex items-center gap-2 text-xs text-white/75 font-medium truncate px-3">
          <Icon name="Mic2" size={14} fluent={false} className="text-white/70 shrink-0" />
          <span className="truncate">{track.title}</span>
          <span className="opacity-40">·</span>
          <span className="truncate opacity-80">{track.artist}</span>
          {lyrics.length > 0 && isUnsynced && (
            <span className="ml-1 shrink-0 px-2 py-0.5 rounded-md bg-amber-500/20 border border-amber-400/40 text-amber-200 text-[10px] font-bold">
              {isJa ? '非同期歌詞' : 'Unsynced'}
            </span>
          )}
        </div>

        {/* Sync Offset Adjuster + Compact Settings Popover Trigger */}
        <div className="flex items-center gap-2">
          {lyrics.length > 0 && !isUnsynced && (
            <div
              className="hidden sm:flex items-center gap-0.5 px-1.5 py-1 rounded-full bg-black/35 border border-white/15 text-[10px] font-mono tabular-nums"
              title={isJa ? '歌詞タイミング微調整（曲ごとに保存）' : 'Lyrics timing offset (saved per track)'}
            >
              <button
                type="button"
                onClick={() => adjustLyricOffset(-0.5)}
                className="px-1.5 py-0.5 rounded-full hover:bg-white/15 text-white/75 hover:text-white cursor-pointer"
              >
                -0.5s
              </button>
              <button
                type="button"
                onClick={() => adjustLyricOffset(-0.1)}
                className="px-1 py-0.5 rounded-full hover:bg-white/15 text-white/75 hover:text-white cursor-pointer"
              >
                -0.1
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
                className="px-1 py-0.5 rounded-full hover:bg-white/15 text-white/75 hover:text-white cursor-pointer"
              >
                +0.1
              </button>
              <button
                type="button"
                onClick={() => adjustLyricOffset(0.5)}
                className="px-1.5 py-0.5 rounded-full hover:bg-white/15 text-white/75 hover:text-white cursor-pointer"
              >
                +0.5s
              </button>
            </div>
          )}

          <div className="relative">
          <button
            type="button"
            onClick={() => setSettingsOpen((v) => !v)}
            title={isJa ? '歌詞画質・Physilyrics設定' : 'Lyrics Graphics & Physilyrics Settings'}
            className={`w-9 h-9 rounded-full border flex items-center justify-center transition cursor-pointer ${
              settingsOpen
                ? 'bg-white text-slate-950 border-white'
                : 'bg-black/30 hover:bg-black/50 border-white/15 text-white/90'
            }`}
          >
            <Icon name="Sparkles" size={16} fluent={false} />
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
              </div>

              {/* Existing PhysilyricsEngine Settings Panel (Preserved API!) */}
              <PhysilyricsSettingsPanel
                config={physilyricsConfig}
                onChange={onChangePhysilyricsConfig}
                isJa={isJa}
                accentHex={accentHex}
                compact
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
                    className="h-full rounded-full bg-white transition-[width] duration-75"
                    style={{ width: `${progressPct}%` }}
                  />
                  <div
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
              >
                <Icon name="SkipBack" size={22} fluent={false} />
              </button>
              <button
                type="button"
                onClick={onTogglePlay}
                className="w-12 h-12 rounded-full bg-white text-slate-950 hover:scale-105 transition flex items-center justify-center shadow-lg cursor-pointer"
                title={isPlaying ? (isJa ? '一時停止' : 'Pause') : isJa ? '再生' : 'Play'}
              >
                <Icon name={isPlaying ? 'Pause' : 'Play'} size={22} fluent={false} />
              </button>
              <button
                type="button"
                onClick={onNext}
                className="p-2 rounded-full text-white/80 hover:text-white hover:bg-white/10 transition cursor-pointer"
                title={isJa ? '次の曲' : 'Next'}
              >
                <Icon name="SkipForward" size={22} fluent={false} />
              </button>
            </div>
          </div>
        </div>

        {/* Right Full-Height Synchronized Lyrics Stream */}
        <div
          ref={scrollContainerRef}
          onWheel={markManualScroll}
          onTouchStart={markManualScroll}
          className="flex-1 min-h-0 overflow-y-auto px-2 md:px-6 py-[28vh] space-y-5 scrollbar-none"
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
          {isLoadingLyrics && lyrics.length <= 2 ? (
            <div className="flex items-center gap-3 text-white/70 text-lg font-semibold py-12">
              <Icon name="Loader2" size={20} fluent={false} className="animate-spin" />
              <span>{isJa ? 'LRCLIB から同期歌詞を取得中...' : 'Fetching synced lyrics from LRCLIB...'}</span>
            </div>
          ) : lyrics.length === 0 ? (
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
              {lyrics.map((line, idx) => (
                <div
                  key={`unsynced-${idx}`}
                  className="text-xl sm:text-2xl lg:text-3xl font-bold leading-[1.45] text-white/90 text-left px-2 py-0.5 select-text"
                >
                  {line.text}
                </div>
              ))}
            </div>
          ) : (
            lyrics.map((line, idx) => {
              const isActive = idx === activeIndex;
              const isPassed = activeIndex >= 0 && idx < activeIndex;
              const dist = activeIndex >= 0 ? Math.abs(idx - activeIndex) : idx;
              const nextLineTime = lyrics[idx + 1]?.time ?? Math.max(duration, line.time + 4);
              const lineDur = Math.max(0.4, nextLineTime - line.time);
              const lineProgress = isActive
                ? Math.max(0, Math.min(1, (syncedLyricTime - line.time) / lineDur))
                : 0;

              // Exiting line Physilyrics animation
              if (exitingLine && exitingLine.index === idx && !isBrick) {
                return (
                  <div key={`exit-${exitingLine.key}`} className="py-1 text-left">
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

              // Compute blur & opacity strictly by 6-tier graphics preset
              let blurPx = 0;
              if (allowBlur && !isActive) {
                if (graphicsPreset === 'medium') {
                  blurPx = 1.2;
                } else {
                  blurPx = Math.min(3.2, 1.3 + Math.min(dist, 4) * 0.45);
                }
              }

              const activeOverlay =
                !isBrick && !isPotato && isActive
                  ? resolveActiveLineOverlay(physilyricsConfig.exitMode, line.text, track.title)
                  : 'none';
              const heartPulse = !isBrick && !isPotato && isActive && hasHeartTrigger(line.text);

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
                  style={{
                    filter: blurPx > 0 ? `blur(${blurPx.toFixed(1)}px)` : undefined,
                    opacity: isBrick
                      ? 1
                      : isActive
                      ? 1
                      : Math.max(0.28, 0.72 - Math.min(dist, 5) * 0.08),
                    transform:
                      !isBrick && !isPotato && isActive ? 'scale(1.02)' : 'scale(1)',
                    transformOrigin: 'left center',
                  }}
                  className={`relative block w-full text-left tracking-tight cursor-pointer rounded-xl px-2 py-1 ${
                    isBrick ? '' : 'transition-all duration-300 hover:opacity-95'
                  } ${fontSizeClass} ${lineColorClass}`}
                >
                  {/* Active Line Overlays (Snow cap / Frost crystal / Word Aura in High & Ultra) */}
                  {activeOverlay === 'snow' && <SnowAccumulationCap progress={lineProgress} />}
                  {activeOverlay === 'ice' && <FrostCrystalCap progress={lineProgress} />}
                  {isHighOrUltra && isActive && (
                    <ActiveLineWordAura text={line.text} progress={lineProgress} />
                  )}

                  {isActive && isHighOrUltra ? (
                    <motion.span
                      layout={graphicsPreset === 'ultra'}
                      transition={
                        graphicsPreset === 'ultra'
                          ? { type: 'spring', stiffness: 260, damping: 24 }
                          : { duration: 0.25 }
                      }
                      className={heartPulse ? 'physilyric-heart-pulse' : 'inline-block'}
                    >
                      <KaraokeSweepLine
                        line={line}
                        currentTime={syncedLyricTime}
                        lineEndTime={nextLineTime}
                        glow={graphicsPreset === 'ultra'}
                        materialClass={materialClass}
                      />
                    </motion.span>
                  ) : (
                    <span
                      className={`${isActive ? materialClass : ''} ${
                        heartPulse ? 'physilyric-heart-pulse' : ''
                      }`}
                    >
                      {line.text}
                    </span>
                  )}
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
