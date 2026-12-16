import React, { useEffect, useMemo, useRef } from 'react';
import { motion } from 'framer-motion';

export type PhysilyricsMaterial = 'standard' | 'neon' | 'stone' | 'liquid';
export type PhysilyricsParticleMode = 'auto' | 'snow' | 'rain' | 'stardust' | 'none';
export type PhysilyricsExitMode = 'auto' | 'normal' | 'shatter' | 'ascend' | 'fall';

export type ResolvedParticleMode = 'snow' | 'rain' | 'stardust' | 'none';
export type ResolvedExitEffect =
  | 'normal'
  | 'star-strike'
  | 'snow-crumble'
  | 'shatter'
  | 'ascend'
  | 'fall';

export interface PhysilyricsConfig {
  material: PhysilyricsMaterial;
  particles: PhysilyricsParticleMode;
  exitMode: PhysilyricsExitMode;
}

const STORAGE_KEY = 'glassium_os6_physilyrics_cfg_v1';

export const DEFAULT_PHYSILYRICS_CONFIG: PhysilyricsConfig = {
  material: 'standard',
  particles: 'auto',
  exitMode: 'auto',
};

export function loadPhysilyricsConfig(): PhysilyricsConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_PHYSILYRICS_CONFIG;
    const parsed = JSON.parse(raw) as Partial<PhysilyricsConfig>;
    return {
      material:
        parsed.material === 'neon' ||
        parsed.material === 'stone' ||
        parsed.material === 'liquid' ||
        parsed.material === 'standard'
          ? parsed.material
          : 'standard',
      particles:
        parsed.particles === 'snow' ||
        parsed.particles === 'rain' ||
        parsed.particles === 'stardust' ||
        parsed.particles === 'none' ||
        parsed.particles === 'auto'
          ? parsed.particles
          : 'auto',
      exitMode:
        parsed.exitMode === 'normal' ||
        parsed.exitMode === 'shatter' ||
        parsed.exitMode === 'ascend' ||
        parsed.exitMode === 'fall' ||
        parsed.exitMode === 'auto'
          ? parsed.exitMode
          : 'auto',
    };
  } catch {
    return DEFAULT_PHYSILYRICS_CONFIG;
  }
}

export function savePhysilyricsConfig(cfg: PhysilyricsConfig): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg));
  } catch {
    // ignore storage quota errors
  }
}

export function getPhysilyricsMaterialClass(material: PhysilyricsMaterial): string {
  switch (material) {
    case 'neon':
      return 'physilyric-neon';
    case 'stone':
      return 'physilyric-stone';
    case 'liquid':
      return 'physilyric-liquid';
    default:
      return '';
  }
}

export function hasStarTrigger(text: string): boolean {
  return /\b(star|stars|starlight|meteor|shooting star)\b|星|流星|星座/i.test(text);
}

export function hasSnowTrigger(text: string): boolean {
  return /\b(snow|snowing|snowfall|winter|frost)\b|雪|粉雪|吹雪/i.test(text);
}

export function resolveAmbientParticleMode(
  mode: PhysilyricsParticleMode,
  trackTitle: string,
  allLyricsText: string
): ResolvedParticleMode {
  if (mode !== 'auto') return mode;
  const corpus = `${trackTitle} ${allLyricsText}`;
  if (hasSnowTrigger(corpus)) return 'snow';
  if (/\b(rain|raining|storm|drizzle|tears|umbrella)\b|雨|涙|しずく|嵐/i.test(corpus)) {
    return 'rain';
  }
  if (hasStarTrigger(corpus) || /\b(night|sky|moon|galaxy|dream|light)\b|夜|空|月|光|宇宙/i.test(corpus)) {
    return 'stardust';
  }
  return 'stardust';
}

export function resolveLineExitEffect(
  exitMode: PhysilyricsExitMode,
  lineText: string,
  trackTitle: string
): ResolvedExitEffect {
  if (exitMode === 'auto') {
    const combined = `${lineText} ${trackTitle}`;
    if (hasStarTrigger(lineText) || (hasStarTrigger(trackTitle) && !hasSnowTrigger(lineText))) {
      return 'star-strike';
    }
    if (hasSnowTrigger(combined)) {
      return 'snow-crumble';
    }
    return 'normal';
  }
  return exitMode;
}

/* ============================================================================
   1. Lightweight Ambient Particle Canvas (Snow / Rain / Stardust)
   ============================================================================ */
interface AmbientCanvasProps {
  mode: ResolvedParticleMode;
  accentHex?: string;
}

interface SnowFlake {
  x: number;
  y: number;
  r: number;
  vx: number;
  vy: number;
  alpha: number;
  wobble: number;
}

interface RainDrop {
  x: number;
  y: number;
  len: number;
  vx: number;
  vy: number;
  alpha: number;
}

interface SplashRing {
  x: number;
  y: number;
  r: number;
  maxR: number;
  alpha: number;
}

interface StardustOrb {
  x: number;
  y: number;
  r: number;
  vx: number;
  vy: number;
  phase: number;
  hue: number;
}

export const PhysilyricsAmbientCanvas: React.FC<AmbientCanvasProps> = ({
  mode,
  accentHex = '#38bdf8',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (mode === 'none') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let width = 1;
    let height = 1;

    const resize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      const rect = parent.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      width = Math.max(1, Math.floor(rect.width));
      height = Math.max(1, Math.floor(rect.height));
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    const ro = new ResizeObserver(resize);
    if (canvas.parentElement) ro.observe(canvas.parentElement);

    const flakes: SnowFlake[] =
      mode === 'snow'
        ? Array.from({ length: 64 }, () => {
            const depth = 0.4 + Math.random() * 0.9;
            return {
              x: Math.random() * width,
              y: Math.random() * height,
              r: 1.4 + depth * 2.8,
              vx: (Math.random() - 0.5) * 0.5,
              vy: 0.55 + depth * 1.15,
              alpha: 0.25 + depth * 0.55,
              wobble: Math.random() * Math.PI * 2,
            };
          })
        : [];

    const drops: RainDrop[] =
      mode === 'rain'
        ? Array.from({ length: 78 }, () => ({
            x: Math.random() * (width + 140),
            y: Math.random() * height,
            len: 12 + Math.random() * 18,
            vx: -2.4 - Math.random() * 1.4,
            vy: 11 + Math.random() * 6,
            alpha: 0.16 + Math.random() * 0.36,
          }))
        : [];
    const splashes: SplashRing[] = [];

    const orbs: StardustOrb[] =
      mode === 'stardust'
        ? Array.from({ length: 42 }, () => ({
            x: Math.random() * width,
            y: Math.random() * height,
            r: 1.8 + Math.random() * 5.2,
            vx: (Math.random() - 0.5) * 0.28,
            vy: -0.15 - Math.random() * 0.35,
            phase: Math.random() * Math.PI * 2,
            hue: 185 + Math.random() * 85,
          }))
        : [];

    let t = 0;

    const tick = () => {
      t += 0.016;
      ctx.clearRect(0, 0, width, height);

      if (mode === 'snow') {
        for (const f of flakes) {
          f.wobble += 0.02;
          f.x += f.vx + Math.sin(f.wobble) * 0.45;
          f.y += f.vy;
          if (f.y > height + 8) {
            f.y = -8;
            f.x = Math.random() * width;
          }
          if (f.x < -10) f.x = width + 10;
          if (f.x > width + 10) f.x = -10;

          const grad = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, f.r * 1.8);
          grad.addColorStop(0, `rgba(255,255,255,${f.alpha.toFixed(2)})`);
          grad.addColorStop(1, 'rgba(219,234,254,0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(f.x, f.y, f.r * 1.8, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (mode === 'rain') {
        ctx.lineCap = 'round';
        for (const d of drops) {
          d.x += d.vx;
          d.y += d.vy;
          if (d.y > height - 6) {
            if (splashes.length < 28) {
              splashes.push({
                x: d.x,
                y: height - 4 - Math.random() * 6,
                r: 1.5,
                maxR: 9 + Math.random() * 10,
                alpha: 0.45,
              });
            }
            d.y = -20 - Math.random() * 60;
            d.x = Math.random() * (width + 140);
          }
          ctx.strokeStyle = `rgba(186,230,253,${d.alpha.toFixed(2)})`;
          ctx.lineWidth = 1.1;
          ctx.beginPath();
          ctx.moveTo(d.x, d.y);
          ctx.lineTo(d.x + d.vx * 1.25, d.y + d.len);
          ctx.stroke();
        }

        for (let i = splashes.length - 1; i >= 0; i--) {
          const sp = splashes[i];
          sp.r += 0.65;
          sp.alpha -= 0.025;
          if (sp.alpha <= 0 || sp.r >= sp.maxR) {
            splashes.splice(i, 1);
            continue;
          }
          ctx.strokeStyle = `rgba(224,242,254,${sp.alpha.toFixed(2)})`;
          ctx.lineWidth = 0.9;
          ctx.beginPath();
          ctx.ellipse(sp.x, sp.y, sp.r, sp.r * 0.35, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
      } else if (mode === 'stardust') {
        for (const o of orbs) {
          o.x += o.vx;
          o.y += o.vy;
          if (o.y < -12) {
            o.y = height + 12;
            o.x = Math.random() * width;
          }
          if (o.x < -12) o.x = width + 12;
          if (o.x > width + 12) o.x = -12;

          const twinkle = 0.35 + 0.55 * (0.5 + 0.5 * Math.sin(t * 2.1 + o.phase));
          const grad = ctx.createRadialGradient(o.x, o.y, 0, o.x, o.y, o.r * 2.8);
          grad.addColorStop(0, `hsla(${o.hue}, 95%, 88%, ${(twinkle * 0.85).toFixed(2)})`);
          grad.addColorStop(0.45, `hsla(${o.hue}, 90%, 68%, ${(twinkle * 0.32).toFixed(2)})`);
          grad.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(o.x, o.y, o.r * 2.8, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [mode, accentHex]);

  if (mode === 'none') return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 w-full h-full z-[5]"
    />
  );
};

/* ============================================================================
   2. Active Snow Accumulation Cap (grows on top of letters during snow lyrics)
   ============================================================================ */
export const SnowAccumulationCap: React.FC<{ progress: number }> = ({ progress }) => {
  const clamped = Math.max(0.08, Math.min(1, progress));
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute -top-2 left-0 right-4 h-3 overflow-hidden"
      style={{ opacity: Math.min(0.95, 0.25 + clamped * 0.75) }}
    >
      <div
        className="h-full rounded-full transition-all duration-300"
        style={{
          width: `${Math.round(clamped * 100)}%`,
          background:
            'radial-gradient(ellipse at 20% 100%, rgba(255,255,255,0.95) 0%, rgba(224,242,254,0.85) 55%, transparent 72%), radial-gradient(ellipse at 55% 100%, rgba(255,255,255,0.92) 0%, rgba(224,242,254,0.75) 60%, transparent 76%), radial-gradient(ellipse at 85% 100%, rgba(255,255,255,0.9) 0%, rgba(219,234,254,0.7) 58%, transparent 75%)',
          filter: 'drop-shadow(0 2px 6px rgba(186,230,253,0.75))',
        }}
      />
    </div>
  );
};

/* ============================================================================
   3. Single-Line Exit Physics Renderer (ONLY for the 1 line that just finished)
   ============================================================================ */
interface ExitLineProps {
  text: string;
  effect: ResolvedExitEffect;
  materialClass: string;
  fontSizeClass: string;
}

function splitTokensForPhysics(text: string): string[] {
  const trimmed = text.trim();
  if (!trimmed) return [];
  // Keep particle count lightweight (max 24 fragments)
  const chars = Array.from(trimmed);
  if (chars.length <= 24) return chars;
  const words = trimmed.split(/(\s+)/).filter(Boolean);
  if (words.length <= 24) return words;
  const chunkSize = Math.ceil(chars.length / 22);
  const chunks: string[] = [];
  for (let i = 0; i < chars.length; i += chunkSize) {
    chunks.push(chars.slice(i, i + chunkSize).join(''));
  }
  return chunks;
}

export const PhysilyricsExitLine: React.FC<ExitLineProps> = ({
  text,
  effect,
  materialClass,
  fontSizeClass,
}) => {
  const tokens = useMemo(() => splitTokensForPhysics(text), [text]);

  if (effect === 'normal') {
    return (
      <motion.div
        initial={{ opacity: 1, y: 0 }}
        animate={{ opacity: 0.45, y: -4 }}
        transition={{ duration: 0.45, ease: 'easeOut' }}
        className={`font-extrabold tracking-tight leading-[1.22] text-white/80 ${fontSizeClass} ${materialClass}`}
      >
        {text}
      </motion.div>
    );
  }

  return (
    <div className="relative overflow-visible">
      {/* Star Strike: Shooting stars streak down across the lyric line */}
      {effect === 'star-strike' && (
        <div className="pointer-events-none absolute -inset-x-6 -top-8 -bottom-6 overflow-visible z-20">
          {[0, 1, 2, 3].map((idx) => (
            <motion.span
              key={idx}
              initial={{
                x: `${15 + idx * 22}%`,
                y: -48 - idx * 14,
                opacity: 0,
                scaleX: 0.4,
              }}
              animate={{
                x: `${-10 + idx * 20}%`,
                y: 52,
                opacity: [0, 1, 1, 0],
                scaleX: [0.6, 1.4, 0.2],
              }}
              transition={{
                duration: 0.65,
                delay: idx * 0.06,
                ease: 'easeIn',
              }}
              className="absolute block w-16 h-[2.5px] rounded-full bg-gradient-to-r from-transparent via-amber-200 to-white shadow-[0_0_16px_rgba(253,224,71,0.95)]"
              style={{ rotate: '-36deg' }}
            />
          ))}
        </div>
      )}

      {/* Snow Crumble: Heavy snow crust tilts & slides off as line collapses */}
      {effect === 'snow-crumble' && (
        <motion.div
          initial={{ opacity: 0.95, y: 0, rotate: 0 }}
          animate={{ opacity: 0, y: 44, rotate: 9 }}
          transition={{ duration: 0.85, ease: [0.45, 0, 0.85, 0.4] }}
          className="pointer-events-none absolute -top-2 left-0 right-4 h-3 rounded-full bg-gradient-to-r from-white/95 via-sky-100/90 to-white/80 blur-[0.5px] z-20"
        />
      )}

      {/* Animated fragments */}
      <div
        className={`font-extrabold tracking-tight leading-[1.22] flex flex-wrap ${fontSizeClass} ${materialClass}`}
      >
        {tokens.map((tok, i) => {
          const seed = ((i * 73 + 19) % 100) / 100; // deterministic 0..1
          const signed = seed * 2 - 1; // -1..1

          if (effect === 'star-strike') {
            return (
              <motion.span
                key={i}
                initial={{ y: 0, x: 0, rotate: 0, opacity: 1, scale: 1 }}
                animate={{
                  y: 68 + seed * 42,
                  x: signed * 22,
                  rotate: signed * 38,
                  opacity: 0,
                  scale: 0.72,
                }}
                transition={{
                  duration: 0.85,
                  delay: 0.14 + (i % 7) * 0.03,
                  ease: [0.55, 0.05, 0.9, 0.35],
                }}
                className="inline-block whitespace-pre text-amber-100 drop-shadow-[0_0_12px_rgba(253,224,71,0.75)]"
              >
                {tok}
              </motion.span>
            );
          }

          if (effect === 'snow-crumble') {
            return (
              <motion.span
                key={i}
                initial={{ y: 0, rotate: 0, opacity: 1 }}
                animate={{
                  y: 52 + seed * 32,
                  x: 8 + seed * 14,
                  rotate: 12 + seed * 26,
                  opacity: 0,
                }}
                transition={{
                  duration: 0.92,
                  delay: i * 0.018,
                  ease: [0.5, 0.02, 0.85, 0.35],
                }}
                className="inline-block whitespace-pre text-sky-50 drop-shadow-[0_-3px_6px_rgba(224,242,254,0.85)]"
              >
                {tok}
              </motion.span>
            );
          }

          if (effect === 'shatter') {
            return (
              <motion.span
                key={i}
                initial={{ y: 0, x: 0, rotate: 0, scale: 1, opacity: 1 }}
                animate={{
                  y: 78 + seed * 56,
                  x: signed * 48,
                  rotate: signed * 95,
                  scale: 0.55 + seed * 0.35,
                  opacity: 0,
                }}
                transition={{
                  duration: 0.88,
                  delay: (i % 5) * 0.025,
                  ease: [0.45, 0.05, 0.95, 0.25],
                }}
                className="inline-block whitespace-pre text-cyan-100 drop-shadow-[0_0_8px_rgba(186,230,253,0.8)]"
                style={{
                  clipPath:
                    i % 2 === 0
                      ? 'polygon(0% 0%, 100% 8%, 92% 100%, 4% 90%)'
                      : 'polygon(6% 4%, 98% 0%, 100% 94%, 0% 100%)',
                }}
              >
                {tok}
              </motion.span>
            );
          }

          if (effect === 'ascend') {
            return (
              <motion.span
                key={i}
                initial={{ y: 0, x: 0, opacity: 1, scale: 1, filter: 'blur(0px)' }}
                animate={{
                  y: -58 - seed * 46,
                  x: signed * 26,
                  opacity: 0,
                  scale: 0.45,
                  filter: 'blur(4px)',
                }}
                transition={{
                  duration: 0.95,
                  delay: i * 0.02,
                  ease: 'easeOut',
                }}
                className="inline-block whitespace-pre text-cyan-200 drop-shadow-[0_0_16px_rgba(56,189,248,0.95)]"
              >
                {tok}
              </motion.span>
            );
          }

          // 'fall'
          return (
            <motion.span
              key={i}
              initial={{ y: 0, opacity: 1 }}
              animate={{
                y: 66 + seed * 36,
                rotate: signed * 16,
                opacity: 0,
              }}
              transition={{
                duration: 0.78,
                delay: i * 0.015,
                ease: [0.55, 0.05, 0.9, 0.35],
              }}
              className="inline-block whitespace-pre text-white/90"
            >
              {tok}
            </motion.span>
          );
        })}
      </div>
    </div>
  );
};

/* ============================================================================
   4. Physilyrics Compact Settings Panel
   ============================================================================ */
interface SettingsPanelProps {
  config: PhysilyricsConfig;
  onChange: (next: PhysilyricsConfig) => void;
  isJa: boolean;
  accentHex?: string;
  compact?: boolean;
}

export const PhysilyricsSettingsPanel: React.FC<SettingsPanelProps> = ({
  config,
  onChange,
  isJa,
  accentHex = '#38bdf8',
  compact = false,
}) => {
  const materials: Array<{ id: PhysilyricsMaterial; labelJa: string; labelEn: string }> = [
    { id: 'standard', labelJa: '標準ガラス', labelEn: 'Standard' },
    { id: 'neon', labelJa: 'ネオン発光', labelEn: 'Neon' },
    { id: 'stone', labelJa: '石材彫刻', labelEn: 'Stone' },
    { id: 'liquid', labelJa: 'クローム液体', labelEn: 'Liquid' },
  ];

  const particles: Array<{ id: PhysilyricsParticleMode; labelJa: string; labelEn: string }> = [
    { id: 'auto', labelJa: '自動判定', labelEn: 'Auto' },
    { id: 'snow', labelJa: '降雪', labelEn: 'Snow' },
    { id: 'rain', labelJa: '雨粒', labelEn: 'Rain' },
    { id: 'stardust', labelJa: '星屑', labelEn: 'Stardust' },
    { id: 'none', labelJa: 'オフ', labelEn: 'None' },
  ];

  const exits: Array<{ id: PhysilyricsExitMode; labelJa: string; labelEn: string }> = [
    { id: 'auto', labelJa: '自動（単語連動）', labelEn: 'Auto (Word)' },
    { id: 'normal', labelJa: '通常', labelEn: 'Normal' },
    { id: 'shatter', labelJa: 'ガラス割れ', labelEn: 'Shatter' },
    { id: 'ascend', labelJa: '光粒子・上昇', labelEn: 'Ascend' },
    { id: 'fall', labelJa: '重力落下', labelEn: 'Fall' },
  ];

  return (
    <div
      className={`${
        compact
          ? 'px-5 py-3 border-b border-white/[0.1] bg-black/65 backdrop-blur-2xl space-y-2.5'
          : 'rounded-2xl apple-liquid-glass border border-white/15 p-5 space-y-4'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            className="material-symbols-rounded text-base"
            style={{ color: accentHex }}
          >
            auto_awesome
          </span>
          <span className="text-xs font-bold tracking-tight text-white">
            Glassium Physilyrics™
          </span>
        </div>
        <span className="text-[10px] text-white/55">
          {isJa
            ? '歌詞と物理演出のリアルタイム制御'
            : 'Real-time physical lyric engine'}
        </span>
      </div>

      {/* 1. Lyric Material */}
      <div className="space-y-1">
        <div className="text-[10px] font-semibold text-white/60">
          {isJa ? 'フォント質感' : 'Lyric Material'}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {materials.map((m) => {
            const active = config.material === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => onChange({ ...config, material: m.id })}
                style={active ? { backgroundColor: accentHex, borderColor: accentHex } : undefined}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition cursor-pointer whitespace-nowrap ${
                  active
                    ? 'text-slate-950 shadow-sm'
                    : 'bg-white/[0.07] border-white/10 text-white/80 hover:bg-white/15'
                }`}
              >
                {isJa ? m.labelJa : m.labelEn}
              </button>
            );
          })}
        </div>
      </div>

      {/* 2. Ambient Particles */}
      <div className="space-y-1">
        <div className="text-[10px] font-semibold text-white/60">
          {isJa ? '背景パーティクル' : 'Ambient Particles'}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {particles.map((p) => {
            const active = config.particles === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => onChange({ ...config, particles: p.id })}
                style={active ? { backgroundColor: accentHex, borderColor: accentHex } : undefined}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition cursor-pointer whitespace-nowrap ${
                  active
                    ? 'text-slate-950 shadow-sm'
                    : 'bg-white/[0.07] border-white/10 text-white/80 hover:bg-white/15'
                }`}
              >
                {isJa ? p.labelJa : p.labelEn}
              </button>
            );
          })}
        </div>
      </div>

      {/* 3. Exit Transition */}
      <div className="space-y-1">
        <div className="text-[10px] font-semibold text-white/60">
          {isJa ? '歌詞の消え方（歌唱終了行のみ発動）' : 'Exit Transition (Active Finished Line Only)'}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {exits.map((ex) => {
            const active = config.exitMode === ex.id;
            return (
              <button
                key={ex.id}
                type="button"
                onClick={() => onChange({ ...config, exitMode: ex.id })}
                style={active ? { backgroundColor: accentHex, borderColor: accentHex } : undefined}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition cursor-pointer whitespace-nowrap ${
                  active
                    ? 'text-slate-950 shadow-sm'
                    : 'bg-white/[0.07] border-white/10 text-white/80 hover:bg-white/15'
                }`}
              >
                {isJa ? ex.labelJa : ex.labelEn}
              </button>
            );
          })}
        </div>
        {config.exitMode === 'auto' && (
          <p className="text-[10px] text-white/45 pt-0.5 leading-relaxed">
            {isJa
              ? '「星 / Star」で流れ星衝突落下、「雪 / Snow」で文字への積雪＆崩落が自動発動します。'
              : 'Auto triggers shooting-star impact on "Star" and snow accumulation crumble on "Snow".'}
          </p>
        )}
      </div>
    </div>
  );
};
