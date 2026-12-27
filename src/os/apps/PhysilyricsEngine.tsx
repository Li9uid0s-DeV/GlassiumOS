import React, { useEffect, useMemo, useRef } from 'react';
import { motion } from 'framer-motion';
import { MaterialSymbol } from '../MaterialSymbols';

export type PhysilyricsMaterial =
  | 'standard'
  | 'neon'
  | 'stone'
  | 'liquid'
  | 'hologram'
  | 'frosted-ice'
  | 'gold-leaf';

export type PhysilyricsParticleMode =
  | 'auto'
  | 'snow'
  | 'rain'
  | 'stardust'
  | 'sakura'
  | 'fireflies'
  | 'none';

export type PhysilyricsExitMode =
  | 'auto'
  | 'normal'
  | 'shatter'
  | 'ascend'
  | 'fall'
  | 'evaporate'
  | 'glitch'
  | 'paper-burn'
  | 'gravity-flip';

export type PhysilyricsIntensity = 'minimal' | 'balanced' | 'cinematic';

export type Luminous3DMode = 'off' | 'chorus-auto' | 'always';

export type ResolvedParticleMode =
  | 'snow'
  | 'rain'
  | 'stardust'
  | 'sakura'
  | 'fireflies'
  | 'none';

export type ResolvedExitEffect =
  | 'normal'
  | 'star-strike'
  | 'snow-crumble'
  | 'petal-scatter'
  | 'hourglass-sand'
  | 'wave-dissolve'
  | 'thunder-burn'
  | 'heart-ripple'
  | 'ice-shatter'
  | 'paper-burn'
  | 'shatter'
  | 'ascend'
  | 'fall'
  | 'evaporate'
  | 'glitch'
  | 'gravity-flip';

export type ActiveLineOverlayKind = 'none' | 'snow' | 'ice' | 'heart';

export interface PhysilyricsConfig {
  material: PhysilyricsMaterial;
  particles: PhysilyricsParticleMode;
  exitMode: PhysilyricsExitMode;
  intensity: PhysilyricsIntensity;
  luminous3d?: Luminous3DMode;
}

const STORAGE_KEY = 'glassium_os6_physilyrics_cfg_v2';
const LEGACY_STORAGE_KEY = 'glassium_os6_physilyrics_cfg_v1';

export const DEFAULT_PHYSILYRICS_CONFIG: PhysilyricsConfig = {
  material: 'standard',
  particles: 'auto',
  exitMode: 'auto',
  intensity: 'balanced',
  luminous3d: 'chorus-auto',
};

const VALID_MATERIALS: ReadonlySet<string> = new Set([
  'standard',
  'neon',
  'stone',
  'liquid',
  'hologram',
  'frosted-ice',
  'gold-leaf',
]);

const VALID_PARTICLES: ReadonlySet<string> = new Set([
  'auto',
  'snow',
  'rain',
  'stardust',
  'sakura',
  'fireflies',
  'none',
]);

const VALID_EXITS: ReadonlySet<string> = new Set([
  'auto',
  'normal',
  'shatter',
  'ascend',
  'fall',
  'evaporate',
  'glitch',
  'paper-burn',
  'gravity-flip',
]);

const VALID_INTENSITIES: ReadonlySet<string> = new Set([
  'minimal',
  'balanced',
  'cinematic',
]);

const VALID_LUMINOUS_3D: ReadonlySet<string> = new Set([
  'off',
  'chorus-auto',
  'always',
]);

export function loadPhysilyricsConfig(): PhysilyricsConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem(LEGACY_STORAGE_KEY);
    if (!raw) return DEFAULT_PHYSILYRICS_CONFIG;
    const parsed = JSON.parse(raw) as Partial<PhysilyricsConfig>;
    return {
      material:
        parsed.material && VALID_MATERIALS.has(parsed.material)
          ? (parsed.material as PhysilyricsMaterial)
          : 'standard',
      particles:
        parsed.particles && VALID_PARTICLES.has(parsed.particles)
          ? (parsed.particles as PhysilyricsParticleMode)
          : 'auto',
      exitMode:
        parsed.exitMode && VALID_EXITS.has(parsed.exitMode)
          ? (parsed.exitMode as PhysilyricsExitMode)
          : 'auto',
      intensity:
        parsed.intensity && VALID_INTENSITIES.has(parsed.intensity)
          ? (parsed.intensity as PhysilyricsIntensity)
          : 'balanced',
      luminous3d:
        parsed.luminous3d && VALID_LUMINOUS_3D.has(parsed.luminous3d)
          ? (parsed.luminous3d as Luminous3DMode)
          : 'chorus-auto',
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
    case 'hologram':
      return 'physilyric-hologram';
    case 'frosted-ice':
      return 'physilyric-frosted-ice';
    case 'gold-leaf':
      return 'physilyric-gold-leaf';
    default:
      return '';
  }
}

/* ============================================================================
   Word Trigger Matchers (9 Semantic Categories)
   ============================================================================ */

export function hasStarTrigger(text: string): boolean {
  return /\b(star|stars|starlight|meteor|shooting star|comet|galaxy)\b|星|流星|星座|星屑/i.test(text);
}

export function hasSnowTrigger(text: string): boolean {
  return /\b(snow|snowing|snowfall|snowflake|blizzard)\b|雪|粉雪|吹雪/i.test(text);
}

export function hasFlowerTrigger(text: string): boolean {
  return /\b(flower|flowers|sakura|petal|petals|bloom|blooming|blossom)\b|花|桜|花びら|舞う|咲く/i.test(text);
}

export function hasTimeTrigger(text: string): boolean {
  return /\b(time|clock|second|seconds|memory|memories|hourglass|sand)\b|時間|時計|秒|記憶|砂時計/i.test(text);
}

export function hasWaveTrigger(text: string): boolean {
  return /\b(wave|waves|ocean|sea|water|melt|melting|tide)\b|波|海|水|溶ける|水面/i.test(text);
}

export function hasThunderTrigger(text: string): boolean {
  return /\b(thunder|lightning|flash|spark|sparks|bolt)\b|雷|稲妻|光|閃光/i.test(text);
}

export function hasHeartTrigger(text: string): boolean {
  return /\b(heart|heartbeat|beat|pulse|love|voice)\b|鼓動|心臓|愛|声/i.test(text);
}

export function hasIceTrigger(text: string): boolean {
  return /\b(ice|frost|freeze|freezing|frozen|cold|winter)\b|氷|冬|凍る|冷たい|霜/i.test(text);
}

export function hasFireTrigger(text: string): boolean {
  return /\b(fire|flame|flames|burn|burning|ember|blaze)\b|炎|火|燃える|焔/i.test(text);
}

function detectWordTriggerEffect(text: string): ResolvedExitEffect | null {
  if (hasStarTrigger(text)) return 'star-strike';
  if (hasSnowTrigger(text)) return 'snow-crumble';
  if (hasFlowerTrigger(text)) return 'petal-scatter';
  if (hasThunderTrigger(text)) return 'thunder-burn';
  if (hasFireTrigger(text)) return 'paper-burn';
  if (hasIceTrigger(text)) return 'ice-shatter';
  if (hasWaveTrigger(text)) return 'wave-dissolve';
  if (hasTimeTrigger(text)) return 'hourglass-sand';
  if (hasHeartTrigger(text)) return 'heart-ripple';
  return null;
}

export function resolveActiveLineOverlay(
  exitMode: PhysilyricsExitMode,
  lineText: string,
  trackTitle: string
): ActiveLineOverlayKind {
  if (exitMode !== 'auto') return 'none';
  if (hasSnowTrigger(lineText)) return 'snow';
  if (hasIceTrigger(lineText)) return 'ice';
  if (hasHeartTrigger(lineText)) return 'heart';
  if (hasSnowTrigger(trackTitle) && !detectWordTriggerEffect(lineText)) return 'snow';
  if (hasIceTrigger(trackTitle) && !detectWordTriggerEffect(lineText)) return 'ice';
  if (hasHeartTrigger(trackTitle) && !detectWordTriggerEffect(lineText)) return 'heart';
  return 'none';
}

export function resolveAmbientParticleMode(
  mode: PhysilyricsParticleMode,
  trackTitle: string,
  allLyricsText: string
): ResolvedParticleMode {
  if (mode !== 'auto') return mode;
  const corpus = `${trackTitle} ${allLyricsText}`;
  if (hasFlowerTrigger(corpus)) return 'sakura';
  if (hasSnowTrigger(corpus) || hasIceTrigger(corpus)) return 'snow';
  if (/\b(rain|raining|storm|drizzle|tears|umbrella)\b|雨|涙|しずく|嵐/i.test(corpus)) {
    return 'rain';
  }
  if (/\b(firefly|fireflies|forest|summer|glow|twilight)\b|蛍|森|夏|夕暮れ/i.test(corpus)) {
    return 'fireflies';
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
    const lineMatch = detectWordTriggerEffect(lineText);
    if (lineMatch) return lineMatch;
    const titleMatch = detectWordTriggerEffect(trackTitle);
    if (titleMatch) return titleMatch;
    return 'normal';
  }
  return exitMode;
}

export function getExitDurationMs(effect: ResolvedExitEffect, intensity: PhysilyricsIntensity): number {
  const base =
    effect === 'normal'
      ? 480
      : effect === 'thunder-burn' || effect === 'glitch'
      ? 860
      : effect === 'petal-scatter' || effect === 'hourglass-sand' || effect === 'wave-dissolve' || effect === 'paper-burn' || effect === 'gravity-flip'
      ? 1120
      : 980;
  if (intensity === 'minimal') return Math.round(base * 0.85);
  if (intensity === 'cinematic') return Math.round(base * 1.12);
  return base;
}

/* ============================================================================
   1. Lightweight Single-Canvas Ambient Particle Engine
      (Snow / Rain / Stardust / Sakura / Fireflies)
   ============================================================================ */
interface AmbientCanvasProps {
  mode: ResolvedParticleMode;
  intensity?: PhysilyricsIntensity;
  accentHex?: string;
  getBeatEnergy?: () => number;
  paused?: boolean;
}

interface SnowFlake {
  x: number;
  y: number;
  r: number;
  vx: number;
  vy: number;
  alpha: number;
  wobble: number;
  rot: number;
  vRot: number;
  depth: number;
  variant: number;
  tier: number; // 0..1 threshold for dynamic chorus density scaling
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
  twinkleSpeed: number;
  warm: boolean;
  tier: number; // 0..1 threshold for chorus density surge
}

interface ShootingStar {
  x: number;
  y: number;
  vx: number;
  vy: number;
  len: number;
  life: number;
  maxLife: number;
}

interface SakuraPetal {
  x: number;
  y: number;
  size: number;
  vx: number;
  vy: number;
  rot: number;
  vRot: number;
  tilt: number;
  vTilt: number;
  swayPhase: number;
  alpha: number;
  shade: number;
}

interface Firefly {
  x: number;
  y: number;
  r: number;
  angle: number;
  speed: number;
  phase: number;
  pulseSpeed: number;
  hue: number;
  tier: number; // 0..1 threshold for chorus density surge
}

/**
 * Pre-renders crisp 6-pointed dendritic snow crystal sprites onto offscreen canvases
 * so 100+ rotating snow crystals draw at negligible GPU/CPU cost at 60fps.
 */
function createSnowCrystalSprites(): HTMLCanvasElement[] {
  const variants = [0, 1, 2];
  return variants.map((variant) => {
    const size = 44;
    const half = size / 2;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const g = c.getContext('2d');
    if (!g) return c;

    g.translate(half, half);
    g.strokeStyle = 'rgba(248, 252, 255, 0.96)';
    g.lineCap = 'round';
    g.shadowColor = 'rgba(186, 230, 253, 0.85)';
    g.shadowBlur = 4;

    const armLen = variant === 0 ? 15 : variant === 1 ? 13.5 : 12;
    g.lineWidth = variant === 2 ? 1.55 : 1.3;

    for (let i = 0; i < 6; i++) {
      g.save();
      g.rotate((i * Math.PI) / 3);
      // Primary hexagonal arm
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(0, -armLen);
      g.stroke();

      // Side dendritic twigs
      const twig1 = armLen * 0.45;
      const twig2 = armLen * 0.74;
      const b1 = variant === 1 ? 5.2 : 4.4;
      const b2 = variant === 0 ? 3.8 : 3.0;

      g.beginPath();
      g.moveTo(0, -twig1);
      g.lineTo(-b1, -twig1 - b1 * 0.75);
      g.moveTo(0, -twig1);
      g.lineTo(b1, -twig1 - b1 * 0.75);

      g.moveTo(0, -twig2);
      g.lineTo(-b2, -twig2 - b2 * 0.75);
      g.moveTo(0, -twig2);
      g.lineTo(b2, -twig2 - b2 * 0.75);
      g.stroke();
      g.restore();
    }

    // Center crystal hex core
    g.fillStyle = 'rgba(255,255,255,0.95)';
    g.beginPath();
    g.arc(0, 0, 1.9, 0, Math.PI * 2);
    g.fill();

    return c;
  });
}

export const PhysilyricsAmbientCanvas: React.FC<AmbientCanvasProps> = ({
  mode,
  intensity = 'balanced',
  accentHex = '#38bdf8',
  getBeatEnergy,
  paused = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const getBeatEnergyRef = useRef(getBeatEnergy);
  const pausedRef = useRef(paused);
  getBeatEnergyRef.current = getBeatEnergy;
  pausedRef.current = paused;

  useEffect(() => {
    if (mode === 'none') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const liteDom =
      typeof document !== 'undefined' &&
      document.documentElement.getAttribute('data-lite-mode') === 'true';
    if (liteDom) return;

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const densityMul = reducedMotion
      ? 0.35
      : intensity === 'minimal'
      ? 0.5
      : intensity === 'cinematic'
      ? 1.5
      : 1;
    const glowMul = intensity === 'minimal' ? 0.72 : intensity === 'cinematic' ? 1.25 : 1;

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

    const snowSprites = mode === 'snow' ? createSnowCrystalSprites() : [];

    const snowCount = Math.max(1, Math.round(120 * densityMul));
    const flakes: SnowFlake[] =
      mode === 'snow'
        ? Array.from({ length: snowCount }, (_, idx) => {
            const depth = 0.3 + Math.random() * 1.15;
            return {
              x: Math.random() * width,
              y: Math.random() * height,
              r: 4.5 + depth * 8.5,
              vx: (Math.random() - 0.5) * 0.42,
              vy: 0.42 + depth * 0.95,
              alpha: 0.3 + Math.min(0.65, depth * 0.48),
              wobble: Math.random() * Math.PI * 2,
              rot: Math.random() * Math.PI * 2,
              vRot: (Math.random() - 0.5) * 0.018,
              depth,
              variant: idx % 3,
              tier: idx / snowCount,
            };
          })
        : [];

    const drops: RainDrop[] =
      mode === 'rain'
        ? Array.from({ length: Math.round(74 * densityMul) }, () => ({
            x: Math.random() * (width + 160),
            y: Math.random() * height,
            len: 12 + Math.random() * 19,
            vx: -2.4 - Math.random() * 1.4,
            vy: 11.5 + Math.random() * 6.5,
            alpha: 0.16 + Math.random() * 0.36,
          }))
        : [];
    const splashes: SplashRing[] = [];

    const stardustCount = Math.max(1, Math.round(135 * densityMul));
    const orbs: StardustOrb[] =
      mode === 'stardust'
        ? Array.from({ length: stardustCount }, (_, idx) => ({
            x: Math.random() * width,
            y: Math.random() * height,
            r: 0.85 + Math.random() * 2.25,
            vx: (Math.random() - 0.5) * 0.24,
            // Fine golden particles gently falling from above
            vy: 0.28 + Math.random() * 0.72,
            phase: Math.random() * Math.PI * 2,
            twinkleSpeed: 1.8 + Math.random() * 2.6,
            warm: Math.random() > 0.14, // predominantly shimmering gold
            tier: idx / stardustCount,
          }))
        : [];
    const shootingStars: ShootingStar[] = [];
    let nextMeteorAt = 2.8 + Math.random() * 4.5;

    const petals: SakuraPetal[] =
      mode === 'sakura'
        ? Array.from({ length: Math.round(34 * densityMul) }, () => ({
            x: Math.random() * width,
            y: Math.random() * height,
            size: 4.5 + Math.random() * 5.5,
            vx: 0.45 + Math.random() * 0.7,
            vy: 0.65 + Math.random() * 0.85,
            rot: Math.random() * Math.PI * 2,
            vRot: (Math.random() - 0.5) * 0.045,
            tilt: Math.random() * Math.PI * 2,
            vTilt: 0.03 + Math.random() * 0.04,
            swayPhase: Math.random() * Math.PI * 2,
            alpha: 0.45 + Math.random() * 0.45,
            shade: Math.random(),
          }))
        : [];

    const fireflyCount = Math.max(1, Math.round(78 * densityMul));
    const fireflies: Firefly[] =
      mode === 'fireflies'
        ? Array.from({ length: fireflyCount }, (_, idx) => ({
            x: Math.random() * width,
            y: Math.random() * height,
            r: 2.0 + Math.random() * 3.4,
            angle: Math.random() * Math.PI * 2,
            speed: 0.22 + Math.random() * 0.44,
            phase: Math.random() * Math.PI * 2,
            pulseSpeed: 0.85 + Math.random() * 1.45,
            hue: 48 + Math.random() * 32,
            tier: idx / fireflyCount,
          }))
        : [];

    let t = 0;
    let smoothBeat = 0;
    let baselineBeat = 0.22;
    let chorusSurge = 0;

    const tick = () => {
      if (pausedRef.current) {
        rafId = requestAnimationFrame(tick);
        return;
      }
      const rawBeat = getBeatEnergyRef.current ? getBeatEnergyRef.current() : 0;
      const clampedBeat = Math.max(0, Math.min(1, rawBeat));
      smoothBeat = smoothBeat * 0.86 + clampedBeat * 0.14;
      // Slow baseline EMA (~9s) isolates chorus swells from calm verses
      baselineBeat = baselineBeat * 0.994 + clampedBeat * 0.006;
      const targetSurge = Math.max(
        0,
        Math.min(1, (smoothBeat - baselineBeat * 0.85) * 2.1 + smoothBeat * 0.55)
      );
      chorusSurge = chorusSurge * 0.94 + targetSurge * 0.06;

      const speedMul = 1 + smoothBeat * 0.45 + chorusSurge * 0.25;
      const beatGlow = glowMul * (1 + smoothBeat * 0.35 + chorusSurge * 0.25);

      t += 0.016 * speedMul;
      ctx.clearRect(0, 0, width, height);

      if (mode === 'snow') {
        // Dynamic density: ~40% flakes in calm verses, surging smoothly up to 100% on chorus peaks
        const activeTierLimit = 0.4 + chorusSurge * 0.6;
        for (const f of flakes) {
          if (f.tier > activeTierLimit + 0.12) continue;
          const tierFade = Math.max(0, Math.min(1, (activeTierLimit + 0.12 - f.tier) / 0.12));

          f.wobble += (0.02 + f.depth * 0.008) * speedMul;
          f.rot += f.vRot * speedMul;
          f.x += (f.vx + Math.sin(f.wobble) * (0.48 + f.depth * 0.34)) * speedMul;
          f.y += f.vy * (0.9 + chorusSurge * 0.38);

          if (f.y > height + 24) {
            f.y = -24;
            f.x = Math.random() * width;
          }
          if (f.x < -24) f.x = width + 24;
          if (f.x > width + 24) f.x = -24;

          const sprite = snowSprites[f.variant] || snowSprites[0];
          const drawSize = f.r * 2;
          ctx.save();
          ctx.globalAlpha = Math.min(0.95, f.alpha * beatGlow * tierFade);
          ctx.translate(f.x, f.y);
          ctx.rotate(f.rot);
          ctx.drawImage(sprite, -drawSize / 2, -drawSize / 2, drawSize, drawSize);
          ctx.restore();
        }
      } else if (mode === 'rain') {
        ctx.lineCap = 'round';
        for (const d of drops) {
          d.x += d.vx * speedMul;
          d.y += d.vy * speedMul;
          if (d.y > height - 6) {
            if (splashes.length < Math.round(32 * densityMul)) {
              splashes.push({
                x: d.x,
                y: height - 4 - Math.random() * 6,
                r: 1.5,
                maxR: 9 + Math.random() * 11,
                alpha: 0.48 * glowMul,
              });
            }
            d.y = -20 - Math.random() * 60;
            d.x = Math.random() * (width + 160);
          }
          ctx.strokeStyle = `rgba(186,230,253,${Math.min(0.8, d.alpha * glowMul).toFixed(2)})`;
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
          ctx.strokeStyle = `rgba(224,242,254,${Math.max(0, sp.alpha).toFixed(2)})`;
          ctx.lineWidth = 0.9;
          ctx.beginPath();
          ctx.ellipse(sp.x, sp.y, sp.r, sp.r * 0.34, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
      } else if (mode === 'stardust') {
        // Fine golden stardust gently falling from above; increases dynamically on chorus
        const activeTierLimit = 0.42 + chorusSurge * 0.58;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (const o of orbs) {
          if (o.tier > activeTierLimit + 0.12) continue;
          const tierFade = Math.max(0, Math.min(1, (activeTierLimit + 0.12 - o.tier) / 0.12));

          o.x += o.vx + Math.sin(t * 0.8 + o.phase) * 0.18;
          o.y += o.vy * (0.9 + chorusSurge * 0.48);
          if (o.y > height + 16) {
            o.y = -14;
            o.x = Math.random() * width;
          }
          if (o.x < -14) o.x = width + 14;
          if (o.x > width + 14) o.x = -14;

          const twinkle =
            (0.28 + 0.72 * Math.pow(0.5 + 0.5 * Math.sin(t * o.twinkleSpeed + o.phase), 1.8)) *
            beatGlow *
            tierFade;
          const haloR = o.r * (2.6 + chorusSurge * 0.7);
          const grad = ctx.createRadialGradient(o.x, o.y, 0, o.x, o.y, haloR);
          if (o.warm) {
            grad.addColorStop(0, `rgba(255, 251, 235, ${Math.min(0.98, twinkle * 0.95).toFixed(2)})`);
            grad.addColorStop(0.38, `rgba(253, 224, 71, ${Math.min(0.75, twinkle * 0.62).toFixed(2)})`);
            grad.addColorStop(0.72, `rgba(245, 158, 11, ${Math.min(0.42, twinkle * 0.28).toFixed(2)})`);
            grad.addColorStop(1, 'rgba(245, 158, 11, 0)');
          } else {
            grad.addColorStop(0, `rgba(255, 255, 255, ${Math.min(0.95, twinkle * 0.9).toFixed(2)})`);
            grad.addColorStop(0.45, `rgba(254, 240, 138, ${Math.min(0.55, twinkle * 0.36).toFixed(2)})`);
            grad.addColorStop(1, 'rgba(0,0,0,0)');
          }
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(o.x, o.y, haloR, 0, Math.PI * 2);
          ctx.fill();
        }

        // Occasional Shooting Stars (流れ星) — more frequent during chorus swells
        if (t >= nextMeteorAt && shootingStars.length < 2) {
          const fromRight = Math.random() > 0.3;
          const speed = 11 + Math.random() * 7;
          const angle = fromRight ? Math.PI * (0.68 + Math.random() * 0.14) : Math.PI * (0.18 + Math.random() * 0.14);
          shootingStars.push({
            x: fromRight ? width * (0.45 + Math.random() * 0.55) : width * (0.05 + Math.random() * 0.45),
            y: height * (0.03 + Math.random() * 0.32),
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            len: 95 + Math.random() * 85,
            life: 0,
            maxLife: 0.7 + Math.random() * 0.45,
          });
          nextMeteorAt = t + Math.max(1.8, (5.5 - chorusSurge * 3.0) + Math.random() * 4.5);
        }

        for (let i = shootingStars.length - 1; i >= 0; i--) {
          const m = shootingStars[i];
          m.life += 0.016;
          m.x += m.vx;
          m.y += m.vy;
          if (m.life >= m.maxLife) {
            shootingStars.splice(i, 1);
            continue;
          }
          const lifeRatio = m.life / m.maxLife;
          const alpha = Math.sin(lifeRatio * Math.PI) * Math.min(1, 0.85 * glowMul);
          const mag = Math.hypot(m.vx, m.vy) || 1;
          const tailX = m.x - (m.vx / mag) * m.len;
          const tailY = m.y - (m.vy / mag) * m.len;

          const trail = ctx.createLinearGradient(m.x, m.y, tailX, tailY);
          trail.addColorStop(0, `rgba(255, 253, 240, ${alpha.toFixed(2)})`);
          trail.addColorStop(0.28, `rgba(253, 224, 71, ${(alpha * 0.7).toFixed(2)})`);
          trail.addColorStop(1, 'rgba(245, 158, 11, 0)');
          ctx.strokeStyle = trail;
          ctx.lineWidth = 2.2;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(m.x, m.y);
          ctx.lineTo(tailX, tailY);
          ctx.stroke();

          // Luminous shooting star head
          const headGlow = ctx.createRadialGradient(m.x, m.y, 0, m.x, m.y, 7);
          headGlow.addColorStop(0, `rgba(255, 255, 255, ${alpha.toFixed(2)})`);
          headGlow.addColorStop(0.5, `rgba(253, 224, 71, ${(alpha * 0.6).toFixed(2)})`);
          headGlow.addColorStop(1, 'rgba(253, 224, 71, 0)');
          ctx.fillStyle = headGlow;
          ctx.beginPath();
          ctx.arc(m.x, m.y, 7, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      } else if (mode === 'sakura') {
        const gust = Math.sin(t * 0.7) * 0.45;
        for (const p of petals) {
          p.swayPhase += 0.025;
          p.rot += p.vRot;
          p.tilt += p.vTilt;
          p.x += p.vx + gust + Math.sin(p.swayPhase) * 0.85;
          p.y += p.vy + Math.cos(p.swayPhase * 0.8) * 0.2;
          if (p.y > height + 16) {
            p.y = -16;
            p.x = Math.random() * width;
          }
          if (p.x > width + 20) p.x = -20;
          if (p.x < -20) p.x = width + 20;

          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.scale(1, Math.max(0.28, Math.abs(Math.cos(p.tilt))));
          const s = p.size;
          const grad = ctx.createLinearGradient(-s, -s, s, s);
          grad.addColorStop(0, `rgba(255, 241, 246, ${Math.min(0.95, p.alpha * glowMul).toFixed(2)})`);
          grad.addColorStop(
            0.55,
            p.shade > 0.5
              ? `rgba(251, 182, 206, ${(p.alpha * 0.88).toFixed(2)})`
              : `rgba(249, 168, 212, ${(p.alpha * 0.85).toFixed(2)})`
          );
          grad.addColorStop(1, `rgba(244, 114, 182, ${(p.alpha * 0.52).toFixed(2)})`);
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.moveTo(0, -s);
          ctx.bezierCurveTo(s * 0.9, -s * 0.65, s * 0.85, s * 0.55, 0, s);
          ctx.bezierCurveTo(-s * 0.85, s * 0.55, -s * 0.9, -s * 0.65, 0, -s);
          ctx.fill();
          ctx.restore();
        }
      } else if (mode === 'fireflies') {
        // Organic dim <-> bright pulsing fireflies; glow brighter and multiply during choruses
        const activeTierLimit = 0.42 + chorusSurge * 0.58;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (const ff of fireflies) {
          if (ff.tier > activeTierLimit + 0.14) continue;
          const tierFade = Math.max(0, Math.min(1, (activeTierLimit + 0.14 - ff.tier) / 0.14));

          ff.angle += Math.sin(t * 0.85 + ff.phase) * 0.036;
          ff.x += Math.cos(ff.angle) * ff.speed * (0.9 + chorusSurge * 0.35);
          ff.y += Math.sin(ff.angle) * ff.speed - 0.06;
          if (ff.x < -20) ff.x = width + 20;
          if (ff.x > width + 20) ff.x = -20;
          if (ff.y < -20) ff.y = height + 20;
          if (ff.y > height + 20) ff.y = -20;

          // Deep breathing dim <-> bright curve, boosted during chorus energy swells
          const rawPulse = Math.pow(0.5 + 0.5 * Math.sin(t * ff.pulseSpeed + ff.phase), 2.8);
          const chorusLift = chorusSurge * 0.42;
          const alpha = Math.min(0.98, (0.06 + rawPulse * 0.88 + chorusLift) * glowMul * tierFade);
          const halo = ff.r * (2.6 + rawPulse * 3.1 + chorusSurge * 1.4);

          const grad = ctx.createRadialGradient(ff.x, ff.y, 0, ff.x, ff.y, halo);
          grad.addColorStop(0, `hsla(${ff.hue}, 100%, 94%, ${alpha.toFixed(2)})`);
          grad.addColorStop(0.32, `hsla(${ff.hue}, 96%, 64%, ${(alpha * 0.62).toFixed(2)})`);
          grad.addColorStop(1, `hsla(${ff.hue}, 90%, 48%, 0)`);
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(ff.x, ff.y, halo, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [mode, intensity, accentHex]);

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
   2. Active Singing-Line Overlays (ONLY rendered on the 1 active singing line)
   ============================================================================ */
export const SnowAccumulationCap: React.FC<{ progress: number }> = ({ progress }) => {
  const clamped = Math.max(0.08, Math.min(1, progress));
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute -top-2 left-0 right-4 h-3.5 overflow-hidden z-10"
      style={{ opacity: Math.min(0.96, 0.28 + clamped * 0.72) }}
    >
      <div
        className="h-full rounded-full transition-[width] duration-300"
        style={{
          width: `${Math.round(clamped * 100)}%`,
          background:
            'radial-gradient(ellipse at 18% 100%, rgba(255,255,255,0.96) 0%, rgba(224,242,254,0.88) 54%, transparent 72%), radial-gradient(ellipse at 52% 100%, rgba(255,255,255,0.94) 0%, rgba(224,242,254,0.78) 60%, transparent 76%), radial-gradient(ellipse at 86% 100%, rgba(255,255,255,0.92) 0%, rgba(219,234,254,0.72) 58%, transparent 75%)',
          filter: 'drop-shadow(0 2px 6px rgba(186,230,253,0.78))',
        }}
      />
    </div>
  );
};

export const FrostCrystalCap: React.FC<{ progress: number }> = ({ progress }) => {
  const clamped = Math.max(0.1, Math.min(1, progress));
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 -inset-y-1 rounded-2xl overflow-hidden z-10"
      style={{
        opacity: Math.min(0.85, clamped * 0.88),
        background:
          'repeating-linear-gradient(60deg, rgba(224,242,254,0.16) 0px, transparent 6px, rgba(56,189,248,0.12) 12px, transparent 18px), repeating-linear-gradient(-60deg, rgba(255,255,255,0.14) 0px, transparent 9px)',
        maskImage: `linear-gradient(90deg, black ${Math.round(clamped * 100)}%, transparent ${Math.min(100, Math.round(clamped * 100) + 18)}%)`,
        WebkitMaskImage: `linear-gradient(90deg, black ${Math.round(clamped * 100)}%, transparent ${Math.min(100, Math.round(clamped * 100) + 18)}%)`,
        boxShadow: 'inset 0 0 18px rgba(186,230,253,0.34)',
      }}
    />
  );
};

export const ActiveLineWordAura: React.FC<{ text: string; progress: number }> = ({
  text,
  progress,
}) => {
  const trigger = useMemo(() => detectWordTriggerEffect(text), [text]);
  if (!trigger) return null;
  const clamped = Math.max(0.08, Math.min(1, progress));
  const auraColor =
    trigger === 'star-strike'
      ? 'rgba(253, 224, 71, 0.28)'
      : trigger === 'thunder-burn'
      ? 'rgba(56, 189, 248, 0.34)'
      : trigger === 'paper-burn'
      ? 'rgba(251, 146, 60, 0.32)'
      : trigger === 'petal-scatter'
      ? 'rgba(244, 114, 182, 0.28)'
      : trigger === 'heart-ripple'
      ? 'rgba(251, 113, 133, 0.32)'
      : trigger === 'wave-dissolve'
      ? 'rgba(56, 189, 248, 0.28)'
      : trigger === 'ice-shatter' || trigger === 'snow-crumble'
      ? 'rgba(186, 230, 253, 0.28)'
      : 'rgba(167, 139, 250, 0.24)';

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute -inset-x-4 -inset-y-2 rounded-2xl blur-xl transition-opacity duration-300 -z-10"
      style={{
        opacity: 0.25 + clamped * 0.55,
        background: `radial-gradient(ellipse at ${Math.round(clamped * 100)}% 50%, ${auraColor} 0%, transparent 72%)`,
      }}
    />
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
  intensity?: PhysilyricsIntensity;
}

function splitTokensForPhysics(text: string, maxTokens: number): string[] {
  const trimmed = text.trim();
  if (!trimmed) return [];
  const chars = Array.from(trimmed);
  if (chars.length <= maxTokens) return chars;
  const words = trimmed.split(/(\s+)/).filter(Boolean);
  if (words.length <= maxTokens) return words;
  const chunkSize = Math.ceil(chars.length / Math.max(8, maxTokens - 2));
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
  intensity = 'balanced',
}) => {
  const maxTokens = intensity === 'minimal' ? 16 : intensity === 'cinematic' ? 30 : 22;
  const amp = intensity === 'minimal' ? 0.68 : intensity === 'cinematic' ? 1.28 : 1;
  const tokens = useMemo(() => splitTokensForPhysics(text, maxTokens), [text, maxTokens]);

  if (effect === 'normal') {
    return (
      <motion.div
        initial={{ opacity: 1, y: 0 }}
        animate={{ opacity: 0.42, y: -4 }}
        transition={{ duration: 0.44, ease: 'easeOut' }}
        className={`font-extrabold tracking-tight leading-[1.22] text-white/80 ${fontSizeClass} ${materialClass}`}
      >
        {text}
      </motion.div>
    );
  }

  const auxCount = intensity === 'minimal' ? 3 : intensity === 'cinematic' ? 8 : 5;

  return (
    <div
      className="relative overflow-visible"
      style={effect === 'gravity-flip' ? { perspective: '760px' } : undefined}
    >
      {/* 1. Star Strike: Shooting stars streak down across the lyric line */}
      {effect === 'star-strike' && (
        <div className="pointer-events-none absolute -inset-x-6 -top-10 -bottom-6 overflow-visible z-20">
          {Array.from({ length: auxCount }).map((_, idx) => (
            <motion.span
              key={idx}
              initial={{
                x: `${10 + idx * (82 / Math.max(1, auxCount))}%`,
                y: -52 - idx * 12,
                opacity: 0,
                scaleX: 0.4,
              }}
              animate={{
                x: `${-14 + idx * (78 / Math.max(1, auxCount))}%`,
                y: 56 * amp,
                opacity: [0, 1, 1, 0],
                scaleX: [0.6, 1.45 * amp, 0.2],
              }}
              transition={{
                duration: 0.62,
                delay: idx * 0.055,
                ease: 'easeIn',
              }}
              className="absolute block w-20 h-[2.5px] rounded-full bg-gradient-to-r from-transparent via-amber-200 to-white shadow-[0_0_18px_rgba(253,224,71,0.95)]"
              style={{ rotate: '-36deg' }}
            />
          ))}
        </div>
      )}

      {/* 2. Snow Crumble: Heavy snow crust tilts & slides off */}
      {effect === 'snow-crumble' && (
        <motion.div
          initial={{ opacity: 0.96, y: 0, rotate: 0 }}
          animate={{ opacity: 0, y: 48 * amp, rotate: 10 * amp }}
          transition={{ duration: 0.88, ease: [0.45, 0, 0.85, 0.4] }}
          className="pointer-events-none absolute -top-2 left-0 right-4 h-3.5 rounded-full bg-gradient-to-r from-white/95 via-sky-100/90 to-white/80 blur-[0.5px] z-20"
        />
      )}

      {/* 3. Wave Dissolve: Translucent rising water wave sweeping up */}
      {effect === 'wave-dissolve' && (
        <motion.div
          aria-hidden="true"
          initial={{ y: 42, opacity: 0 }}
          animate={{ y: -26, opacity: [0, 0.88, 0.65, 0] }}
          transition={{ duration: 1.02, ease: [0.22, 1, 0.36, 1] }}
          className="pointer-events-none absolute -inset-x-4 -inset-y-2 z-20 overflow-hidden rounded-2xl"
        >
          <svg viewBox="0 0 400 80" preserveAspectRatio="none" className="w-full h-full">
            <defs>
              <linearGradient id="phys-wave-grad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="rgba(186,230,253,0.75)" />
                <stop offset="45%" stopColor="rgba(56,189,248,0.34)" />
                <stop offset="100%" stopColor="rgba(14,165,233,0)" />
              </linearGradient>
            </defs>
            <path
              d="M0,24 Q50,4 100,24 T200,24 T300,24 T400,24 L400,80 L0,80 Z"
              fill="url(#phys-wave-grad)"
            />
          </svg>
        </motion.div>
      )}

      {/* 4. Thunder Burn: Jagged SVG lightning bolt + white-hot flash */}
      {effect === 'thunder-burn' && (
        <>
          <motion.div
            aria-hidden="true"
            initial={{ opacity: 0 }}
            animate={{ opacity: [0, 0.95, 0.15, 0.72, 0] }}
            transition={{ duration: 0.52, times: [0, 0.14, 0.32, 0.48, 1] }}
            className="pointer-events-none absolute -inset-x-6 -inset-y-3 rounded-2xl bg-gradient-to-r from-sky-200/30 via-white/75 to-cyan-200/30 blur-md z-20"
          />
          <motion.svg
            aria-hidden="true"
            viewBox="0 0 500 60"
            preserveAspectRatio="none"
            initial={{ opacity: 0, pathLength: 0 }}
            animate={{ opacity: [0, 1, 1, 0] }}
            transition={{ duration: 0.48, times: [0, 0.12, 0.55, 1] }}
            className="pointer-events-none absolute -inset-x-4 top-1/2 -translate-y-1/2 w-[calc(100%+2rem)] h-12 z-30 drop-shadow-[0_0_16px_rgba(224,242,254,0.98)]"
          >
            <polyline
              points="0,30 62,18 118,40 185,12 246,38 318,16 382,42 448,20 500,30"
              fill="none"
              stroke="#ffffff"
              strokeWidth="3.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <polyline
              points="0,30 62,18 118,40 185,12 246,38 318,16 382,42 448,20 500,30"
              fill="none"
              stroke="#38bdf8"
              strokeWidth="7"
              strokeOpacity="0.45"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </motion.svg>
        </>
      )}

      {/* 5. Heart Ripple: Expanding concentric sonic wave rings */}
      {effect === 'heart-ripple' && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-visible z-20">
          {[0, 1, 2].map((ring) => (
            <motion.span
              key={ring}
              initial={{ scale: 0.25, opacity: 0.9 }}
              animate={{ scale: (2.2 + ring * 0.65) * amp, opacity: 0 }}
              transition={{ duration: 0.85, delay: ring * 0.11, ease: 'easeOut' }}
              className="absolute w-32 h-14 rounded-full border-2 border-rose-300/80 shadow-[0_0_20px_rgba(244,63,94,0.65)]"
            />
          ))}
        </div>
      )}

      {/* 6. Paper Burn: Golden ember front sweeping across the line */}
      {effect === 'paper-burn' && (
        <div className="pointer-events-none absolute inset-0 overflow-visible z-20">
          <motion.div
            initial={{ left: '-4%', opacity: 0 }}
            animate={{ left: '104%', opacity: [0, 1, 1, 0] }}
            transition={{ duration: 0.88, ease: 'easeInOut' }}
            className="absolute -inset-y-2 w-10 rounded-full bg-gradient-to-r from-transparent via-amber-400/90 to-orange-500/40 blur-md"
          />
          {Array.from({ length: auxCount + 2 }).map((_, idx) => (
            <motion.span
              key={idx}
              initial={{ left: `${idx * 14}%`, y: 12, opacity: 0, scale: 0.5 }}
              animate={{
                left: `${idx * 14 + 12}%`,
                y: -38 * amp - (idx % 3) * 14,
                opacity: [0, 1, 0],
                scale: [0.6, 1.2, 0.2],
              }}
              transition={{ duration: 0.82, delay: idx * 0.065, ease: 'easeOut' }}
              className="absolute w-1.5 h-1.5 rounded-full bg-amber-300 shadow-[0_0_10px_rgba(251,146,60,0.95)]"
            />
          ))}
        </div>
      )}

      {/* 7. Glitch: Chromatic RGB split horizontal ghost ribbons */}
      {effect === 'glitch' && (
        <>
          <motion.div
            aria-hidden="true"
            initial={{ x: 0, opacity: 0.85 }}
            animate={{ x: [-8 * amp, 12 * amp, -16 * amp, 22 * amp], opacity: [0.85, 0.7, 0.45, 0] }}
            transition={{ duration: 0.72, ease: 'easeInOut' }}
            className={`pointer-events-none absolute inset-0 font-extrabold tracking-tight leading-[1.22] text-cyan-400/75 mix-blend-screen ${fontSizeClass}`}
            style={{ clipPath: 'inset(0% 0% 52% 0%)' }}
          >
            {text}
          </motion.div>
          <motion.div
            aria-hidden="true"
            initial={{ x: 0, opacity: 0.85 }}
            animate={{ x: [8 * amp, -12 * amp, 18 * amp, -24 * amp], opacity: [0.85, 0.7, 0.45, 0] }}
            transition={{ duration: 0.72, ease: 'easeInOut' }}
            className={`pointer-events-none absolute inset-0 font-extrabold tracking-tight leading-[1.22] text-fuchsia-400/75 mix-blend-screen ${fontSizeClass}`}
            style={{ clipPath: 'inset(48% 0% 0% 0%)' }}
          >
            {text}
          </motion.div>
        </>
      )}

      {/* Animated Token Fragments */}
      <div
        className={`font-extrabold tracking-tight leading-[1.22] flex flex-wrap ${fontSizeClass} ${materialClass}`}
      >
        {tokens.map((tok, i) => {
          const seed = ((i * 73 + 19) % 100) / 100; // deterministic 0..1
          const signed = seed * 2 - 1; // -1..1
          const frac = tokens.length > 1 ? i / (tokens.length - 1) : 0;

          if (effect === 'star-strike') {
            return (
              <motion.span
                key={i}
                initial={{ y: 0, x: 0, rotate: 0, opacity: 1, scale: 1 }}
                animate={{
                  y: (68 + seed * 44) * amp,
                  x: signed * 24 * amp,
                  rotate: signed * 42 * amp,
                  opacity: 0,
                  scale: 0.68,
                }}
                transition={{
                  duration: 0.86,
                  delay: 0.14 + (i % 7) * 0.028,
                  ease: [0.55, 0.05, 0.9, 0.35],
                }}
                className="inline-block whitespace-pre text-amber-100 drop-shadow-[0_0_12px_rgba(253,224,71,0.78)]"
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
                  y: (54 + seed * 34) * amp,
                  x: (8 + seed * 14) * amp,
                  rotate: (12 + seed * 26) * amp,
                  opacity: 0,
                }}
                transition={{
                  duration: 0.92,
                  delay: i * 0.016,
                  ease: [0.5, 0.02, 0.85, 0.35],
                }}
                className="inline-block whitespace-pre text-sky-50 drop-shadow-[0_-3px_6px_rgba(224,242,254,0.85)]"
              >
                {tok}
              </motion.span>
            );
          }

          if (effect === 'petal-scatter') {
            return (
              <motion.span
                key={i}
                initial={{ y: 0, x: 0, rotate: 0, rotateY: 0, opacity: 1, scale: 1 }}
                animate={{
                  y: [0, -10 * amp, (26 + seed * 24) * amp, (68 + seed * 38) * amp],
                  x: [0, signed * 18 * amp, -signed * 26 * amp, signed * 46 * amp],
                  rotate: [0, signed * 28, signed * 75, signed * 135],
                  rotateY: [0, 120, 260],
                  scale: [1, 0.88, 0.65, 0.42],
                  opacity: [1, 0.95, 0.65, 0],
                }}
                transition={{
                  duration: 1.08,
                  delay: i * 0.022,
                  ease: 'easeInOut',
                }}
                className="inline-block whitespace-pre text-pink-100 drop-shadow-[0_0_12px_rgba(244,114,182,0.8)]"
              >
                {tok}
              </motion.span>
            );
          }

          if (effect === 'hourglass-sand') {
            return (
              <motion.span
                key={i}
                initial={{ y: 0, x: 0, opacity: 1, scale: 1, filter: 'blur(0px)' }}
                animate={{
                  y: (52 + seed * 48) * amp,
                  x: signed * 14 * amp,
                  scale: 0.35 + seed * 0.25,
                  opacity: 0,
                  filter: 'blur(2.5px)',
                }}
                transition={{
                  duration: 0.98,
                  delay: frac * 0.36 + seed * 0.08,
                  ease: [0.42, 0, 0.9, 0.45],
                }}
                className="inline-block whitespace-pre text-amber-200/95 drop-shadow-[0_6px_8px_rgba(217,119,6,0.65)]"
              >
                {tok}
              </motion.span>
            );
          }

          if (effect === 'wave-dissolve') {
            return (
              <motion.span
                key={i}
                initial={{ y: 0, skewX: 0, opacity: 1, filter: 'blur(0px)' }}
                animate={{
                  y: [0, -8 * amp, 10 * amp, 26 * amp],
                  skewX: [0, signed * 14 * amp, -signed * 18 * amp],
                  scaleY: [1, 1.15, 0.68],
                  opacity: [1, 0.85, 0.35, 0],
                  filter: ['blur(0px)', 'blur(1px)', 'blur(6px)'],
                }}
                transition={{
                  duration: 1.02,
                  delay: frac * 0.24,
                  ease: 'easeInOut',
                }}
                className="inline-block whitespace-pre text-cyan-100 drop-shadow-[0_0_14px_rgba(56,189,248,0.85)]"
              >
                {tok}
              </motion.span>
            );
          }

          if (effect === 'thunder-burn') {
            return (
              <motion.span
                key={i}
                initial={{ opacity: 1, scale: 1, filter: 'brightness(1)' }}
                animate={{
                  opacity: [1, 1, 0.65, 0],
                  scale: [1, 1.08, 0.96, 0.88],
                  y: [0, -2, 8 * amp, 22 * amp],
                  filter: ['brightness(1)', 'brightness(3.2)', 'brightness(0.45) blur(2px)', 'brightness(0.2) blur(5px)'],
                }}
                transition={{
                  duration: 0.82,
                  delay: (i % 5) * 0.02,
                  times: [0, 0.16, 0.45, 1],
                }}
                className="inline-block whitespace-pre text-sky-50 drop-shadow-[0_0_18px_rgba(125,211,252,0.95)]"
              >
                {tok}
              </motion.span>
            );
          }

          if (effect === 'heart-ripple') {
            return (
              <motion.span
                key={i}
                initial={{ scale: 1, x: 0, y: 0, opacity: 1, filter: 'blur(0px)' }}
                animate={{
                  scale: [1, 1.18 * amp, 0.55],
                  x: (frac - 0.5) * 84 * amp,
                  y: signed * 22 * amp,
                  opacity: [1, 0.9, 0],
                  filter: ['blur(0px)', 'blur(0.5px)', 'blur(4px)'],
                }}
                transition={{
                  duration: 0.88,
                  delay: Math.abs(frac - 0.5) * 0.18,
                  ease: 'easeOut',
                }}
                className="inline-block whitespace-pre text-rose-100 drop-shadow-[0_0_16px_rgba(251,113,133,0.9)]"
              >
                {tok}
              </motion.span>
            );
          }

          if (effect === 'ice-shatter') {
            return (
              <motion.span
                key={i}
                initial={{ y: 0, x: 0, rotate: 0, scale: 1, opacity: 1 }}
                animate={{
                  y: (72 + seed * 56) * amp,
                  x: signed * 56 * amp,
                  rotate: signed * 125 * amp,
                  scale: 0.45 + seed * 0.35,
                  opacity: 0,
                }}
                transition={{
                  duration: 0.86,
                  delay: (i % 6) * 0.02,
                  ease: [0.35, 0.05, 0.95, 0.25],
                }}
                className="inline-block whitespace-pre text-sky-100 drop-shadow-[0_0_12px_rgba(125,211,252,0.95)]"
                style={{
                  clipPath:
                    i % 3 === 0
                      ? 'polygon(50% 0%, 100% 38%, 82% 100%, 10% 85%, 0% 24%)'
                      : i % 3 === 1
                      ? 'polygon(8% 0%, 96% 12%, 88% 100%, 0% 82%)'
                      : 'polygon(0% 14%, 100% 0%, 92% 90%, 18% 100%)',
                }}
              >
                {tok}
              </motion.span>
            );
          }

          if (effect === 'paper-burn') {
            return (
              <motion.span
                key={i}
                initial={{ y: 0, opacity: 1, scale: 1, filter: 'brightness(1)' }}
                animate={{
                  y: [0, -10 * amp, -34 * amp],
                  x: signed * 14 * amp,
                  rotate: signed * 18,
                  scale: [1, 1.04, 0.55],
                  opacity: [1, 0.9, 0],
                  filter: [
                    'brightness(1)',
                    'brightness(1.9) sepia(1) hue-rotate(-25deg) saturate(4)',
                    'brightness(0.35) blur(3px)',
                  ],
                }}
                transition={{
                  duration: 0.92,
                  delay: frac * 0.42,
                  ease: 'easeOut',
                }}
                className="inline-block whitespace-pre text-amber-100 drop-shadow-[0_0_14px_rgba(249,115,22,0.9)]"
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
                  y: (78 + seed * 56) * amp,
                  x: signed * 48 * amp,
                  rotate: signed * 98 * amp,
                  scale: 0.52 + seed * 0.34,
                  opacity: 0,
                }}
                transition={{
                  duration: 0.88,
                  delay: (i % 5) * 0.024,
                  ease: [0.45, 0.05, 0.95, 0.25],
                }}
                className="inline-block whitespace-pre text-cyan-100 drop-shadow-[0_0_8px_rgba(186,230,253,0.85)]"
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
                  y: (-60 - seed * 48) * amp,
                  x: signed * 26 * amp,
                  opacity: 0,
                  scale: 0.42,
                  filter: 'blur(4px)',
                }}
                transition={{
                  duration: 0.96,
                  delay: i * 0.02,
                  ease: 'easeOut',
                }}
                className="inline-block whitespace-pre text-cyan-100 drop-shadow-[0_0_16px_rgba(56,189,248,0.95)]"
              >
                {tok}
              </motion.span>
            );
          }

          if (effect === 'evaporate') {
            return (
              <motion.span
                key={i}
                initial={{ y: 0, x: 0, scale: 1, opacity: 1, filter: 'blur(0px)' }}
                animate={{
                  y: (-28 - seed * 24) * amp,
                  x: signed * 28 * amp,
                  scale: 1.28 + seed * 0.28,
                  opacity: 0,
                  filter: `blur(${Math.round(10 * amp)}px)`,
                }}
                transition={{
                  duration: 1.04,
                  delay: i * 0.018,
                  ease: 'easeOut',
                }}
                className="inline-block whitespace-pre text-slate-100/90"
              >
                {tok}
              </motion.span>
            );
          }

          if (effect === 'glitch') {
            return (
              <motion.span
                key={i}
                initial={{ x: 0, skewX: 0, opacity: 1 }}
                animate={{
                  x: [0, signed * 14 * amp, -signed * 20 * amp, signed * 32 * amp],
                  skewX: [0, signed * 26, -signed * 30, 0],
                  opacity: [1, 0.85, 0.35, 0],
                }}
                transition={{
                  duration: 0.72,
                  delay: (i % 4) * 0.035,
                  ease: 'easeInOut',
                }}
                className="inline-block whitespace-pre text-white drop-shadow-[-2px_0_0_rgba(56,189,248,0.85)]"
              >
                {tok}
              </motion.span>
            );
          }

          if (effect === 'gravity-flip') {
            return (
              <motion.span
                key={i}
                initial={{ x: 0, y: 0, z: 0, rotateX: 0, rotateY: 0, rotateZ: 0, scale: 1, opacity: 1 }}
                animate={{
                  x: signed * 48 * amp,
                  y: (-32 - seed * 36) * amp,
                  rotateX: signed * 150 * amp,
                  rotateY: (seed - 0.5) * 210 * amp,
                  rotateZ: signed * 95 * amp,
                  scale: 0.28,
                  opacity: 0,
                }}
                transition={{
                  duration: 1.08,
                  delay: i * 0.018,
                  ease: [0.22, 0.85, 0.36, 1],
                }}
                className="inline-block whitespace-pre text-indigo-100 drop-shadow-[0_0_12px_rgba(129,140,248,0.75)]"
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
                y: (66 + seed * 38) * amp,
                rotate: signed * 18 * amp,
                opacity: 0,
              }}
              transition={{
                duration: 0.8,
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
   4. Physilyrics Settings Panel (7 Materials · 7 Particles · 9 Exits · 3 Intensities)
   ============================================================================ */
interface SettingsPanelProps {
  config: PhysilyricsConfig;
  onChange: (next: PhysilyricsConfig) => void;
  isJa: boolean;
  accentHex?: string;
  compact?: boolean;
  lightweightLocked?: boolean;
}

export const PhysilyricsSettingsPanel: React.FC<SettingsPanelProps> = ({
  config,
  onChange,
  isJa,
  accentHex = '#38bdf8',
  compact = false,
  lightweightLocked = false,
}) => {
  const luminousModes: Array<{ id: Luminous3DMode; labelJa: string; labelEn: string }> = [
    { id: 'off', labelJa: 'OFF', labelEn: 'OFF' },
    { id: 'chorus-auto', labelJa: 'サビ自動演出', labelEn: 'Chorus Auto' },
    { id: 'always', labelJa: '常時 3D 発光', labelEn: 'Always 3D' },
  ];
  const currentLuminous3d: Luminous3DMode = config.luminous3d || 'chorus-auto';

  const materials: Array<{
    id: PhysilyricsMaterial;
    labelJa: string;
    labelEn: string;
    swatch: string;
  }> = [
    { id: 'standard', labelJa: '標準ガラス', labelEn: 'Standard', swatch: 'linear-gradient(135deg,#ffffff,#cbd5e1)' },
    { id: 'neon', labelJa: 'ネオン', labelEn: 'Neon', swatch: 'linear-gradient(135deg,#38bdf8,#a855f7)' },
    { id: 'stone', labelJa: '石材彫刻', labelEn: 'Stone', swatch: 'linear-gradient(135deg,#d6d3d1,#57534e)' },
    { id: 'liquid', labelJa: 'クローム液体', labelEn: 'Liquid', swatch: 'linear-gradient(135deg,#f8fafc,#38bdf8,#818cf8)' },
    { id: 'hologram', labelJa: 'ホログラム', labelEn: 'Hologram', swatch: 'linear-gradient(135deg,#f472b6,#38bdf8,#34d399,#facc15)' },
    { id: 'frosted-ice', labelJa: '氷結フロスト', labelEn: 'Frosted Ice', swatch: 'linear-gradient(135deg,#e0f2fe,#7dd3fc,#bae6fd)' },
    { id: 'gold-leaf', labelJa: '金箔', labelEn: 'Gold Leaf', swatch: 'linear-gradient(135deg,#fef08a,#d97706,#fef3c7)' },
  ];

  const particles: Array<{ id: PhysilyricsParticleMode; labelJa: string; labelEn: string }> = [
    { id: 'auto', labelJa: '自動判定', labelEn: 'Auto' },
    { id: 'snow', labelJa: '降雪', labelEn: 'Snow' },
    { id: 'rain', labelJa: '雨粒', labelEn: 'Rain' },
    { id: 'stardust', labelJa: '星屑', labelEn: 'Stardust' },
    { id: 'sakura', labelJa: '桜吹雪', labelEn: 'Sakura' },
    { id: 'fireflies', labelJa: '蛍の光', labelEn: 'Fireflies' },
    { id: 'none', labelJa: 'オフ', labelEn: 'None' },
  ];

  const exits: Array<{ id: PhysilyricsExitMode; labelJa: string; labelEn: string }> = [
    { id: 'auto', labelJa: '自動（9種単語連動）', labelEn: 'Auto (9 Word Triggers)' },
    { id: 'normal', labelJa: '通常', labelEn: 'Normal' },
    { id: 'shatter', labelJa: 'ガラス割れ', labelEn: 'Shatter' },
    { id: 'ascend', labelJa: '光粒子・上昇', labelEn: 'Ascend' },
    { id: 'fall', labelJa: '重力落下', labelEn: 'Fall' },
    { id: 'evaporate', labelJa: '霧散・蒸発', labelEn: 'Evaporate' },
    { id: 'glitch', labelJa: 'デジタル崩壊', labelEn: 'Glitch' },
    { id: 'paper-burn', labelJa: '紙の燃焼', labelEn: 'Paper Burn' },
    { id: 'gravity-flip', labelJa: '無重力浮遊', labelEn: 'Gravity Flip' },
  ];

  const intensities: Array<{ id: PhysilyricsIntensity; labelJa: string; labelEn: string }> = [
    { id: 'minimal', labelJa: 'ミニマル', labelEn: 'Minimal' },
    { id: 'balanced', labelJa: 'バランス', labelEn: 'Balanced' },
    { id: 'cinematic', labelJa: 'シネマティック', labelEn: 'Cinematic' },
  ];

  return (
    <div
      className={`${
        compact
          ? 'px-5 py-3.5 border-b border-white/[0.1] bg-black/70 backdrop-blur-2xl space-y-3 max-h-[52vh] overflow-y-auto'
          : 'rounded-2xl border border-white/15 bg-white/[0.04] p-5 space-y-4'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <MaterialSymbol name="auto_awesome" size={16} style={{ color: accentHex }} />
          <span className="text-xs font-bold tracking-tight text-white">
            Glassium Physilyrics™
          </span>
        </div>
        <span className="text-[11px] text-white/55">
          {isJa
            ? '3D発光粒子プール上限管理 · 60fps軽量設計'
            : 'Bounded 3D particle pool · 60fps lightweight'}
        </span>
      </div>

      {/* 0. 3D Luminous Particle Stage Mode */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold text-white/75">
            {isJa ? '3D Luminous Particle（立体発光＆光粒子崩壊）' : '3D Luminous Particle Stage'}
          </span>
        </div>
        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-white/[0.06] border border-white/10">
          {luminousModes.map((lm) => {
            const active = currentLuminous3d === lm.id;
            return (
              <button
                key={lm.id}
                type="button"
                onClick={() => onChange({ ...config, luminous3d: lm.id })}
                style={active ? { backgroundColor: accentHex } : undefined}
                className={`px-3 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer whitespace-nowrap ${
                  active ? 'text-slate-950 shadow-sm' : 'text-white/75 hover:text-white'
                }`}
              >
                {isJa ? lm.labelJa : lm.labelEn}
              </button>
            );
          })}
        </div>
        {lightweightLocked && (
          <div className="rounded-lg border border-amber-400/30 bg-amber-500/15 px-2.5 py-1.5 text-[10.5px] text-amber-200 leading-relaxed">
            {isJa
              ? '「文鎮」/「TEMU」または Lite モード選択中のため、3D 発光粒子は自動で軽量モードへ切り替わっています。'
              : 'Brick / Potato or OS Lite Mode active: 3D Luminous Particle automatically switches to lightweight mode.'}
          </div>
        )}
      </div>

      {/* 1. Lyric Material (7 optical textures) */}
      <div className="space-y-1.5">
        <div className="text-[11px] font-semibold text-white/65">
          {isJa ? 'フォント質感（Lyric Material）' : 'Lyric Material'}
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
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition cursor-pointer whitespace-nowrap ${
                  active
                    ? 'text-slate-950 shadow-sm'
                    : 'bg-white/[0.07] border-white/10 text-white/85 hover:bg-white/15'
                }`}
              >
                <span
                  aria-hidden="true"
                  className="w-2.5 h-2.5 rounded-full shrink-0 border border-black/25"
                  style={{ background: m.swatch }}
                />
                <span>{isJa ? m.labelJa : m.labelEn}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 2. Ambient Particles (7 single-canvas modes) */}
      <div className="space-y-1.5">
        <div className="text-[11px] font-semibold text-white/65">
          {isJa ? '背景パーティクル（単一Canvas）' : 'Ambient Particles'}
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
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition cursor-pointer whitespace-nowrap ${
                  active
                    ? 'text-slate-950 shadow-sm'
                    : 'bg-white/[0.07] border-white/10 text-white/85 hover:bg-white/15'
                }`}
              >
                {isJa ? p.labelJa : p.labelEn}
              </button>
            );
          })}
        </div>
      </div>

      {/* 3. Exit Transition (Auto 9 Word Triggers + 8 Manual Modes) */}
      <div className="space-y-1.5">
        <div className="text-[11px] font-semibold text-white/65">
          {isJa ? '歌詞の消え方（歌唱終了1行のみ発動）' : 'Exit Transition (Finished Line Only)'}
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
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition cursor-pointer whitespace-nowrap ${
                  active
                    ? 'text-slate-950 shadow-sm'
                    : 'bg-white/[0.07] border-white/10 text-white/85 hover:bg-white/15'
                }`}
              >
                {isJa ? ex.labelJa : ex.labelEn}
              </button>
            );
          })}
        </div>
        {config.exitMode === 'auto' && (
          <p className="text-[10px] text-white/50 pt-0.5 leading-relaxed">
            {isJa
              ? '単語連動：星(流星衝突) · 雪(積雪崩落) · 桜/花(花びら散華) · 時間/記憶(砂時計) · 波/海(水面溶解) · 雷/光(稲妻焼切) · 鼓動/愛(音波紋) · 氷/冬(氷片砕散) · 炎/火(燃焼灰化)'
              : 'Word Triggers: Star · Snow · Sakura/Flower · Time/Memory · Wave/Sea · Thunder/Flash · Heart/Love · Ice/Frost · Fire/Flame'}
          </p>
        )}
      </div>

      {/* 4. Physics & Particle Intensity Preset (Minimal / Balanced / Cinematic) */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold text-white/65">
            {isJa ? '演出強度プリセット' : 'Physics Intensity'}
          </span>
          <span className="text-[10px] text-white/45">
            {config.intensity === 'minimal'
              ? isJa ? '控えめ・超軽量' : 'Subtle & ultra-light'
              : config.intensity === 'cinematic'
              ? isJa ? '高密度・光学強演出' : 'High-density optical drama'
              : isJa ? '視認性と迫力の両立' : 'Balanced readability & physics'}
          </span>
        </div>
        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-white/[0.06] border border-white/10">
          {intensities.map((lvl) => {
            const active = config.intensity === lvl.id;
            return (
              <button
                key={lvl.id}
                type="button"
                onClick={() => onChange({ ...config, intensity: lvl.id })}
                style={active ? { backgroundColor: accentHex } : undefined}
                className={`px-3 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer whitespace-nowrap ${
                  active ? 'text-slate-950 shadow-sm' : 'text-white/75 hover:text-white'
                }`}
              >
                {isJa ? lvl.labelJa : lvl.labelEn}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
