import React, { useEffect, useRef } from 'react';
import { globalAudio } from '../globalAudioManager';

export type VisualizerPresetId =
  | 'lcd-pixel'
  | 'particles'
  | 'unknown-pleasures'
  | 'butterchurn'
  | 'kawarp';

export interface VisualizerPresetMeta {
  id: VisualizerPresetId;
  labelJa: string;
  labelEn: string;
}

export const VISUALIZER_PRESETS: VisualizerPresetMeta[] = [
  { id: 'lcd-pixel', labelJa: 'LCDピクセル', labelEn: 'LCD Pixels' },
  { id: 'particles', labelJa: 'パーティクル', labelEn: 'Particles' },
  { id: 'unknown-pleasures', labelJa: 'Unknown Pleasures', labelEn: 'Unknown Pleasures' },
  { id: 'butterchurn', labelJa: 'Butterchurn（Milkdrop）', labelEn: 'Butterchurn (Milkdrop)' },
  { id: 'kawarp', labelJa: 'Kawarp', labelEn: 'Kawarp' },
];

export interface VisualizerSettings {
  enabled: boolean;
  preset: VisualizerPresetId;
}

const STORAGE_KEY = 'glassium_music_visualizer_v1';
const VALID_PRESETS = new Set<VisualizerPresetId>(VISUALIZER_PRESETS.map((p) => p.id));

export function loadVisualizerSettings(): VisualizerSettings {
  if (typeof window === 'undefined') {
    return { enabled: true, preset: 'kawarp' };
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { enabled: true, preset: 'kawarp' };
    const parsed = JSON.parse(raw) as Partial<VisualizerSettings>;
    const preset =
      parsed.preset && VALID_PRESETS.has(parsed.preset) ? parsed.preset : 'kawarp';
    return {
      enabled: parsed.enabled === undefined ? true : Boolean(parsed.enabled),
      preset,
    };
  } catch {
    return { enabled: true, preset: 'kawarp' };
  }
}

export function saveVisualizerSettings(next: VisualizerSettings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota error
  }
}

interface PaletteInput {
  c1: string;
  c2: string;
  c3: string;
  c4: string;
  dominant: string;
}

interface MusicAudioVisualizerCanvasProps {
  enabled: boolean;
  preset: VisualizerPresetId;
  palette: PaletteInput;
  isPlaying: boolean;
  liteMode?: boolean;
}

function parseRgb(color: string, fallback: [number, number, number]): [number, number, number] {
  const m = color.match(/rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
  if (m) {
    return [Number(m[1]), Number(m[2]), Number(m[3])];
  }
  const hex = color.replace('#', '').trim();
  if (hex.length === 6) {
    const n = parseInt(hex, 16);
    if (!Number.isNaN(n)) return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  return fallback;
}

function rgba(rgb: [number, number, number], a: number): string {
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${a})`;
}

interface BokehParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  phase: number;
  colorIdx: number;
  depth: number;
}

export const MusicAudioVisualizerCanvas: React.FC<MusicAudioVisualizerCanvasProps> = ({
  enabled,
  preset,
  palette,
  isPlaying,
  liteMode = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const offscreenRef = useRef<HTMLCanvasElement | null>(null);
  const paletteRef = useRef(palette);
  const playingRef = useRef(isPlaying);
  const presetRef = useRef(preset);
  const liteRef = useRef(liteMode);

  paletteRef.current = palette;
  playingRef.current = isPlaying;
  presetRef.current = preset;
  liteRef.current = liteMode;

  useEffect(() => {
    if (!enabled) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let width = 640;
    let height = 360;
    let dpr = 1;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      width = Math.max(160, Math.floor(rect.width));
      height = Math.max(120, Math.floor(rect.height));
      dpr = Math.min(window.devicePixelRatio || 1, liteRef.current ? 1 : 1.5);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      if (!offscreenRef.current) {
        offscreenRef.current = document.createElement('canvas');
      }
      offscreenRef.current.width = Math.floor(width * dpr);
      offscreenRef.current.height = Math.floor(height * dpr);
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    // Persistent simulation buffers
    const smoothBins = new Float32Array(64);
    const peakBins = new Float32Array(64);
    const particles: BokehParticle[] = Array.from({ length: 88 }, (_, i) => ({
      x: Math.random(),
      y: Math.random(),
      vx: (Math.random() - 0.5) * 0.018,
      vy: -(0.008 + Math.random() * 0.022),
      r: 3 + Math.random() * 26,
      phase: Math.random() * Math.PI * 2,
      colorIdx: i % 4,
      depth: 0.35 + Math.random() * 0.65,
    }));

    // Rolling history for Unknown Pleasures rows
    const ridgeRows = 30;
    const ridgeCols = 64;
    const ridgeHistory: Float32Array[] = Array.from(
      { length: ridgeRows },
      () => new Float32Array(ridgeCols)
    );
    let ridgeTick = 0;

    let rafId = 0;
    let lastTs = performance.now();
    let elapsed = 0;

    const sampleSpectrum = (t: number, playing: boolean) => {
      const live = globalAudio.getFrequencySpectrum();
      let hasLiveSignal = false;
      if (live && live.length > 0) {
        let sum = 0;
        for (let i = 0; i < Math.min(live.length, 32); i++) sum += live[i];
        hasLiveSignal = sum > 18;
      }

      for (let i = 0; i < 64; i++) {
        let target = 0;
        if (hasLiveSignal && live) {
          const idx = Math.min(live.length - 1, Math.floor((i / 64) * live.length));
          target = live[idx] / 255;
        } else if (playing) {
          // Graceful musical synthesis when stream CORS restricts WebAudio FFT
          const beat = Math.pow(0.5 + 0.5 * Math.sin(t * 2.85), 2.4);
          const bassEnv = Math.exp(-i / 11) * (0.42 + 0.45 * beat);
          const midEnv =
            Math.exp(-Math.pow((i - 22) / 14, 2)) *
            (0.28 + 0.32 * (0.5 + 0.5 * Math.sin(t * 1.9 + i * 0.38)));
          const hiEnv =
            Math.exp(-Math.pow((i - 46) / 16, 2)) *
            (0.14 + 0.18 * (0.5 + 0.5 * Math.sin(t * 4.3 + i * 0.7)));
          target = Math.min(1, bassEnv + midEnv + hiEnv);
        } else {
          target = 0.04 + 0.03 * Math.sin(t * 0.9 + i * 0.22);
        }

        const rise = target > smoothBins[i] ? 0.32 : 0.12;
        smoothBins[i] += (target - smoothBins[i]) * rise;
        if (smoothBins[i] > peakBins[i]) {
          peakBins[i] = smoothBins[i];
        } else {
          peakBins[i] = Math.max(0, peakBins[i] - 0.008);
        }
      }

      let bass = 0;
      let mid = 0;
      for (let i = 0; i < 10; i++) bass += smoothBins[i];
      for (let i = 10; i < 36; i++) mid += smoothBins[i];
      return {
        bass: bass / 10,
        mid: mid / 26,
        energy: Math.max(globalAudio.getBeatEnergy(), (bass / 10) * 0.85),
      };
    };

    const drawFrame = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.004, (now - lastTs) / 1000));
      lastTs = now;
      if (playingRef.current || !prefersReduced) {
        elapsed += dt * (prefersReduced ? 0.2 : 1);
      }

      const activePreset = presetRef.current;
      const pal = paletteRef.current;
      const c1 = parseRgb(pal.c1, [28, 32, 48]);
      const c2 = parseRgb(pal.c2, [196, 62, 88]);
      const c3 = parseRgb(pal.c3, [18, 22, 34]);
      const c4 = parseRgb(pal.c4, [82, 160, 198]);
      const dom = parseRgb(pal.dominant, [220, 90, 110]);
      const rgbList: Array<[number, number, number]> = [dom, c2, c4, c1];

      const { bass, mid, energy } = sampleSpectrum(elapsed, playingRef.current);

      if (activePreset === 'lcd-pixel') {
        ctx.fillStyle = '#07090d';
        ctx.fillRect(0, 0, width, height);

        // Subtle dark palette glow
        const bgGrad = ctx.createRadialGradient(
          width * 0.5,
          height * 0.72,
          20,
          width * 0.5,
          height * 0.55,
          Math.max(width, height) * 0.75
        );
        bgGrad.addColorStop(0, rgba(c2, 0.16 + bass * 0.12));
        bgGrad.addColorStop(1, 'rgba(6, 8, 12, 0)');
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, width, height);

        const cols = Math.max(18, Math.min(44, Math.floor(width / 28)));
        const rows = Math.max(12, Math.min(26, Math.floor(height / 24)));
        const gap = 4;
        const cellW = (width - gap * (cols + 1)) / cols;
        const cellH = (height - gap * (rows + 1)) / rows;

        for (let c = 0; c < cols; c++) {
          const binIdx = Math.min(55, Math.floor((c / cols) * 48));
          const val = smoothBins[binIdx];
          const peak = peakBins[binIdx];
          const litRows = Math.round(val * rows);
          const peakRow = Math.min(rows - 1, Math.floor(peak * rows));
          const x = gap + c * (cellW + gap);

          for (let r = 0; r < rows; r++) {
            const y = height - gap - (r + 1) * (cellH + gap) + gap;
            const isLit = r < litRows;
            const isPeak = r === peakRow && peak > 0.08;
            if (!isLit && !isPeak) {
              ctx.fillStyle = 'rgba(255,255,255,0.032)';
            } else if (isPeak) {
              ctx.fillStyle = 'rgba(255,255,255,0.78)';
            } else {
              const ratio = r / Math.max(1, rows - 1);
              const colRgb = ratio > 0.68 ? dom : ratio > 0.35 ? c2 : c4;
              ctx.fillStyle = rgba(colRgb, 0.38 + ratio * 0.48);
            }
            ctx.beginPath();
            ctx.roundRect(x, y, Math.max(2, cellW), Math.max(2, cellH), 3);
            ctx.fill();
          }
        }
      } else if (activePreset === 'particles') {
        ctx.fillStyle = '#07080b';
        ctx.fillRect(0, 0, width, height);

        // Deep velvet radial atmosphere
        const atmo = ctx.createRadialGradient(
          width * 0.28,
          height * 0.45,
          20,
          width * 0.42,
          height * 0.5,
          Math.max(width, height) * 0.85
        );
        atmo.addColorStop(0, rgba(c1, 0.34 + bass * 0.14));
        atmo.addColorStop(0.55, rgba(c3, 0.2));
        atmo.addColorStop(1, 'rgba(5, 6, 9, 0.96)');
        ctx.fillStyle = atmo;
        ctx.fillRect(0, 0, width, height);

        const count = liteRef.current ? 42 : particles.length;
        const speedBoost = 1 + bass * 2.2;
        for (let i = 0; i < count; i++) {
          const p = particles[i];
          if (playingRef.current) {
            p.x += (p.vx + Math.sin(elapsed * 0.6 + p.phase) * 0.008) * dt * speedBoost;
            p.y += p.vy * dt * speedBoost;
          } else {
            p.x += p.vx * dt * 0.25;
            p.y += p.vy * dt * 0.25;
          }
          if (p.y < -0.1) {
            p.y = 1.1;
            p.x = Math.random();
          }
          if (p.x < -0.1) p.x = 1.1;
          if (p.x > 1.1) p.x = -0.1;

          const px = p.x * width;
          const py = p.y * height;
          const pulse = 1 + energy * 0.38 * p.depth;
          const rad = p.r * pulse;
          const tint = rgbList[p.colorIdx];
          const alpha = (0.08 + 0.18 * p.depth + mid * 0.14) * (0.75 + 0.25 * Math.sin(elapsed * 1.4 + p.phase));

          const g = ctx.createRadialGradient(px, py, 0, px, py, rad);
          g.addColorStop(0, rgba([255, 255, 255], Math.min(0.45, alpha * 1.3)));
          g.addColorStop(0.38, rgba(tint, alpha));
          g.addColorStop(1, rgba(tint, 0));
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(px, py, rad, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (activePreset === 'unknown-pleasures') {
        ctx.fillStyle = '#060709';
        ctx.fillRect(0, 0, width, height);

        // Push spectrum slice into rolling history every ~2 frames
        ridgeTick += dt * (playingRef.current ? 26 : 6);
        if (ridgeTick >= 1) {
          ridgeTick = 0;
          const recycled = ridgeHistory.pop()!;
          for (let j = 0; j < ridgeCols; j++) {
            const norm = j / (ridgeCols - 1);
            const centerBell = Math.exp(-Math.pow((norm - 0.5) / 0.22, 2));
            const bin = smoothBins[Math.min(58, Math.floor(Math.abs(norm - 0.5) * 90))];
            const ripple =
              0.5 +
              0.5 * Math.sin(norm * 24 + elapsed * 3.4) * Math.cos(norm * 9 - elapsed * 1.7);
            recycled[j] = centerBell * (bin * 0.85 + ripple * (0.1 + bass * 0.25));
          }
          ridgeHistory.unshift(recycled);
        }

        const topPad = height * 0.12;
        const bottomPad = height * 0.92;
        const stepY = (bottomPad - topPad) / ridgeRows;
        const leftX = width * 0.08;
        const spanW = width * 0.84;
        const ampScale = Math.min(130, height * 0.22);

        for (let r = 0; r < ridgeRows; r++) {
          const baseY = topPad + r * stepY;
          const row = ridgeHistory[r];
          const depthRatio = r / Math.max(1, ridgeRows - 1);

          ctx.beginPath();
          ctx.moveTo(leftX, baseY);
          for (let j = 0; j < ridgeCols; j++) {
            const x = leftX + (j / (ridgeCols - 1)) * spanW;
            const y = baseY - row[j] * ampScale;
            ctx.lineTo(x, y);
          }
          ctx.lineTo(leftX + spanW, baseY + stepY * 2.2);
          ctx.lineTo(leftX, baseY + stepY * 2.2);
          ctx.closePath();

          ctx.fillStyle = '#060709';
          ctx.fill();

          ctx.beginPath();
          for (let j = 0; j < ridgeCols; j++) {
            const x = leftX + (j / (ridgeCols - 1)) * spanW;
            const y = baseY - row[j] * ampScale;
            if (j === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.strokeStyle =
            depthRatio > 0.72
              ? rgba(dom, 0.35 + depthRatio * 0.4)
              : `rgba(255, 255, 255, ${0.14 + depthRatio * 0.52})`;
          ctx.lineWidth = 1.15 + depthRatio * 0.65;
          ctx.stroke();
        }
      } else if (activePreset === 'butterchurn') {
        // Feedback fluid warp using offscreen canvas
        const off = offscreenRef.current;
        const offCtx = off?.getContext('2d');
        if (off && offCtx) {
          offCtx.setTransform(1, 0, 0, 1, 0, 0);
          offCtx.drawImage(canvas, 0, 0);
        }

        ctx.fillStyle = 'rgba(6, 7, 12, 0.14)';
        ctx.fillRect(0, 0, width, height);

        if (off) {
          ctx.save();
          ctx.translate(width / 2, height / 2);
          const zoom = 1.012 + bass * 0.018;
          const rot = Math.sin(elapsed * 0.35) * 0.014;
          ctx.rotate(rot);
          ctx.scale(zoom, zoom);
          ctx.globalAlpha = 0.88;
          ctx.drawImage(off, -width / 2, -height / 2, width, height);
          ctx.restore();
        }

        // Psychedelic harmonic ribbons reactive to FFT
        const cx = width * 0.5;
        const cy = height * 0.5;
        const baseR = Math.min(width, height) * (0.24 + bass * 0.16);
        const layers = liteRef.current ? 2 : 3;

        for (let l = 0; l < layers; l++) {
          ctx.beginPath();
          const steps = 96;
          const col = rgbList[(l + 1) % rgbList.length];
          for (let i = 0; i <= steps; i++) {
            const a = (i / steps) * Math.PI * 2;
            const bin = smoothBins[(i + l * 11) % 48];
            const wave =
              Math.sin(a * (3 + l * 2) + elapsed * (1.2 + l * 0.45)) * (22 + mid * 48) +
              bin * (46 + l * 18);
            const r = baseR + wave;
            const x = cx + Math.cos(a + elapsed * 0.25 * (l % 2 === 0 ? 1 : -1)) * r * 1.35;
            const y = cy + Math.sin(a + elapsed * 0.2) * r * 0.92;
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.closePath();
          ctx.strokeStyle = rgba(col, 0.48 + energy * 0.3);
          ctx.lineWidth = 2.2 + bass * 2.4;
          ctx.stroke();
        }

        // Soft dark vignette so foreground vinyl & lyrics stay razor-legible
        const vig = ctx.createRadialGradient(cx, cy, baseR * 0.4, cx, cy, Math.max(width, height) * 0.72);
        vig.addColorStop(0, 'rgba(0,0,0,0.12)');
        vig.addColorStop(1, 'rgba(4,5,8,0.68)');
        ctx.fillStyle = vig;
        ctx.fillRect(0, 0, width, height);
      } else {
        // Kawarp — organic warped album-art color mesh flowing smoothly with audio
        ctx.fillStyle = '#09090d';
        ctx.fillRect(0, 0, width, height);

        const blobs: Array<{
          x: number;
          y: number;
          r: number;
          rgb: [number, number, number];
          alpha: number;
        }> = [
          {
            x: 0.25 + 0.16 * Math.sin(elapsed * 0.38),
            y: 0.32 + 0.15 * Math.cos(elapsed * 0.31),
            r: 0.62 + bass * 0.16,
            rgb: dom,
            alpha: 0.52 + bass * 0.14,
          },
          {
            x: 0.74 + 0.15 * Math.cos(elapsed * 0.42 + 1.2),
            y: 0.68 + 0.14 * Math.sin(elapsed * 0.36 + 0.8),
            r: 0.64 + mid * 0.14,
            rgb: c2,
            alpha: 0.48 + mid * 0.14,
          },
          {
            x: 0.62 + 0.18 * Math.sin(elapsed * 0.29 + 2.4),
            y: 0.24 + 0.16 * Math.cos(elapsed * 0.44 + 1.9),
            r: 0.56 + energy * 0.14,
            rgb: c4,
            alpha: 0.42 + energy * 0.12,
          },
          {
            x: 0.22 + 0.14 * Math.cos(elapsed * 0.33 + 3.7),
            y: 0.78 + 0.13 * Math.sin(elapsed * 0.27 + 2.8),
            r: 0.58 + bass * 0.12,
            rgb: c1,
            alpha: 0.5,
          },
        ];

        const maxDim = Math.max(width, height);
        ctx.globalCompositeOperation = 'screen';
        for (const b of blobs) {
          const bx = b.x * width;
          const by = b.y * height;
          const br = b.r * maxDim * 0.68;
          const g = ctx.createRadialGradient(bx, by, 0, bx, by, br);
          g.addColorStop(0, rgba(b.rgb, b.alpha));
          g.addColorStop(0.52, rgba(b.rgb, b.alpha * 0.35));
          g.addColorStop(1, rgba(b.rgb, 0));
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, width, height);
        }
        ctx.globalCompositeOperation = 'source-over';

        // Controlled contrast scrim for crisp white lyrics legibility
        const scrim = ctx.createLinearGradient(0, 0, 0, height);
        scrim.addColorStop(0, 'rgba(6, 7, 11, 0.38)');
        scrim.addColorStop(0.5, 'rgba(6, 7, 11, 0.28)');
        scrim.addColorStop(1, 'rgba(6, 7, 11, 0.52)');
        ctx.fillStyle = scrim;
        ctx.fillRect(0, 0, width, height);
      }

      rafId = window.requestAnimationFrame(drawFrame);
    };

    rafId = window.requestAnimationFrame(drawFrame);
    return () => {
      window.cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [enabled]);

  if (!enabled) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 w-full h-full"
    />
  );
};
