// -------------------------------------------------------------------------
// GlassiumOS Physilyrics™ — 3D Luminous Particle Stage (Step M-2)
// Minecraft 3D Lyrics MOD-inspired 4-stage visual pipeline at rock-solid 60fps:
//  1. 3D Z-Axis Spring Pop-In (waiting lines hover deep in Z, pop forward)
//  2. High-Luminance Bloom & Glow Sweep (shadowBlur + 'lighter' left->right fill)
//  3. Character Pixel-Coordinate Light Particle Dissolve (micro-wind + twinkle)
//  4. Fixed Ring-Buffer Particle Pool (1500–2200 cap) + pre-baked glow sprites
// -------------------------------------------------------------------------

import React, { useEffect, useRef } from 'react';
import {
  type LyricEnrichmentItem,
  type MonochromeSyncedLine,
  computeLineProgress,
  findActiveLyricLineIndex,
} from './monochromeLyricsEngine';

export interface Luminous3DPalette {
  dominant: string;
  c1: string;
  c2: string;
  c3: string;
  c4: string;
}

interface Luminous3DLyricsCanvasProps {
  lines: MonochromeSyncedLine[];
  enrichmentItems: LyricEnrichmentItem[];
  showTranslation: boolean;
  showPronunciation: boolean;
  isPlaying: boolean;
  currentTime: number;
  lyricOffsetSec: number;
  palette: Luminous3DPalette;
  accentHex: string;
  maxParticles: number; // 1500..2200 depending on graphics tier
  getCurrentTime: () => number;
  getBeatEnergy: () => number;
  onSeekLine?: (timeSec: number) => void;
}

interface GlowParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
  alpha: number;
  life: number;
  maxLife: number;
  colorIdx: number; // 0: pure white, 1: accent neon, 2: warm gold
  twinklePhase: number;
  twinkleFreq: number;
  noiseSeed: number;
}

interface SpringState {
  z: number;
  vz: number;
  yOffset: number;
  vy: number;
  opacity: number;
}

function hexToRgbTuple(hex: string): [number, number, number] {
  const clean = (hex || '#38bdf8').replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '8').slice(0, 6);
  const num = parseInt(full, 16);
  if (!Number.isFinite(num)) return [56, 189, 248];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function brightenRgb([r, g, b]: [number, number, number], boost = 1.38): [number, number, number] {
  const minLift = 72;
  return [
    Math.min(255, Math.round(r * boost + minLift)),
    Math.min(255, Math.round(g * boost + minLift)),
    Math.min(255, Math.round(b * boost + minLift)),
  ];
}

/**
 * Pre-bakes a 32x32 soft radial glow sprite so drawing 2000+ additive particles
 * uses fast GPU-accelerated drawImage() calls instead of per-particle gradients.
 */
function createGlowSprite(r: number, g: number, b: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 32;
  const ctx = c.getContext('2d');
  if (!ctx) return c;
  const grad = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.24, `rgba(${r},${g},${b},0.92)`);
  grad.addColorStop(0.58, `rgba(${r},${g},${b},0.32)`);
  grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 32, 32);
  return c;
}

/**
 * Word/character wrap helper for both Latin and CJK lyrics so long lines fit cleanly
 * inside the 3D focal frame without clipping horizontally.
 */
function wrapLyricText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const trimmed = text.trim();
  if (!trimmed) return [];
  if (ctx.measureText(trimmed).width <= maxWidth) return [trimmed];

  const hasSpaces = /\s/.test(trimmed);
  const tokens = hasSpaces ? trimmed.split(/(\s+)/) : Array.from(trimmed);
  const result: string[] = [];
  let current = '';

  for (const tok of tokens) {
    const candidate = current + tok;
    if (ctx.measureText(candidate).width > maxWidth && current.trim().length > 0) {
      result.push(current.trim());
      current = tok.trimStart();
    } else {
      current = candidate;
    }
  }
  if (current.trim()) result.push(current.trim());
  return result.slice(0, 3);
}

export const Luminous3DLyricsCanvas: React.FC<Luminous3DLyricsCanvasProps> = ({
  lines,
  enrichmentItems,
  showTranslation,
  showPronunciation,
  isPlaying,
  currentTime,
  lyricOffsetSec,
  palette,
  accentHex,
  maxParticles,
  getCurrentTime,
  getBeatEnergy,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Latest-value refs keep the rAF loop completely free of React re-instantiations
  const propsRef = useRef({
    lines,
    enrichmentItems,
    showTranslation,
    showPronunciation,
    isPlaying,
    currentTime,
    lyricOffsetSec,
    palette,
    accentHex,
    getCurrentTime,
    getBeatEnergy,
  });
  propsRef.current = {
    lines,
    enrichmentItems,
    showTranslation,
    showPronunciation,
    isPlaying,
    currentTime,
    lyricOffsetSec,
    palette,
    accentHex,
    getCurrentTime,
    getBeatEnergy,
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const poolCap = Math.max(600, Math.min(2500, Math.round(maxParticles)));

    // Pre-allocated fixed ring-buffer particle pool (zero GC spikes at 60fps)
    const pool: GlowParticle[] = Array.from({ length: poolCap }, () => ({
      active: false,
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      size: 2,
      alpha: 0,
      life: 0,
      maxLife: 1,
      colorIdx: 0,
      twinklePhase: 0,
      twinkleFreq: 6,
      noiseSeed: 0,
    }));
    let poolCursor = 0;

    // Reusable offscreen canvas for pixel-coordinate text shattering
    const sampleCanvas = document.createElement('canvas');
    const sampleCtx = sampleCanvas.getContext('2d', { willReadFrequently: true });

    // Pre-baked additive glow sprites (white core, neon artwork accent, warm starlight)
    const accentRgb = brightenRgb(hexToRgbTuple(propsRef.current.palette.c2 || propsRef.current.accentHex));
    const secondaryRgb = brightenRgb(hexToRgbTuple(propsRef.current.accentHex));
    const sprites = [
      createGlowSprite(255, 255, 255),
      createGlowSprite(accentRgb[0], accentRgb[1], accentRgb[2]),
      createGlowSprite(secondaryRgb[0], secondaryRgb[1], secondaryRgb[2]),
      createGlowSprite(254, 240, 138),
    ];

    let width = 1;
    let height = 1;
    let dpr = 1;

    const resize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      const rect = parent.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      width = Math.max(240, Math.floor(rect.width));
      height = Math.max(220, Math.floor(rect.height));
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    const ro = new ResizeObserver(resize);
    if (canvas.parentElement) ro.observe(canvas.parentElement);

    const spawnParticle = (
      x: number,
      y: number,
      z: number,
      beatBoost: number
    ) => {
      const p = pool[poolCursor];
      poolCursor = (poolCursor + 1) % poolCap;
      p.active = true;
      p.x = x;
      p.y = y;
      p.z = z + (Math.random() - 0.5) * 32;
      // Gentle random horizontal breeze + buoyant upward drift + subtle forward Z expansion
      p.vx = (Math.random() - 0.5) * (28 + beatBoost * 24);
      p.vy = -(22 + Math.random() * 54 + beatBoost * 30);
      p.vz = -(35 + Math.random() * 115 + beatBoost * 65);
      p.size = 1.6 + Math.random() * 3.4;
      p.alpha = 0.78 + Math.random() * 0.22;
      p.life = 0;
      p.maxLife = 1.15 + Math.random() * 1.45;
      const rPick = Math.random();
      p.colorIdx = rPick < 0.42 ? 0 : rPick < 0.78 ? 1 : rPick < 0.92 ? 2 : 3;
      p.twinklePhase = Math.random() * Math.PI * 2;
      p.twinkleFreq = 5 + Math.random() * 10;
      p.noiseSeed = Math.random() * 100;
    };

    /**
     * Stage 3: Renders a finished lyric line onto an offscreen canvas and spawns
     * luminous particles directly from the character pixel coordinates.
     */
    const shatterLineIntoParticles = (
      text: string,
      centerX: number,
      centerY: number,
      fontSize: number,
      beatBoost: number
    ) => {
      if (!sampleCtx || !text.trim()) return;
      const maxTextWidth = Math.max(200, Math.min(width * 0.84, 960));
      const padX = 24;
      const padY = 20;
      sampleCtx.font = `800 ${fontSize}px "Inter", "Noto Sans JP", system-ui, sans-serif`;
      const wrapped = wrapLyricText(sampleCtx, text, maxTextWidth);
      if (wrapped.length === 0) return;

      const lineHeight = Math.round(fontSize * 1.24);
      const boxW = Math.min(Math.ceil(maxTextWidth + padX * 2), 1024);
      const boxH = Math.min(Math.ceil(wrapped.length * lineHeight + padY * 2), 360);

      sampleCanvas.width = boxW;
      sampleCanvas.height = boxH;
      sampleCtx.clearRect(0, 0, boxW, boxH);
      sampleCtx.font = `800 ${fontSize}px "Inter", "Noto Sans JP", system-ui, sans-serif`;
      sampleCtx.textAlign = 'center';
      sampleCtx.textBaseline = 'middle';
      sampleCtx.fillStyle = '#ffffff';

      const startY = boxH / 2 - ((wrapped.length - 1) * lineHeight) / 2;
      for (let i = 0; i < wrapped.length; i++) {
        sampleCtx.fillText(wrapped[i], boxW / 2, startY + i * lineHeight);
      }

      const img = sampleCtx.getImageData(0, 0, boxW, boxH);
      const data = img.data;

      // Adaptive sampling stride so dense CJK or long lines stay within ~380–620 spawned particles
      const charFactor = Math.max(1, text.length / 18);
      const stride = Math.max(3, Math.min(6, Math.round(2.8 + charFactor * 0.65)));
      const maxSpawnForLine = Math.min(680, Math.floor(poolCap * 0.42));

      const coords: Array<[number, number]> = [];
      for (let py = 0; py < boxH; py += stride) {
        for (let px = 0; px < boxW; px += stride) {
          const alpha = data[(py * boxW + px) * 4 + 3];
          if (alpha > 110) {
            coords.push([centerX - boxW / 2 + px, centerY - boxH / 2 + py]);
          }
        }
      }

      if (coords.length === 0) return;
      const skip = coords.length > maxSpawnForLine ? coords.length / maxSpawnForLine : 1;
      for (let k = 0; k < coords.length; k += skip) {
        const idx = Math.min(coords.length - 1, Math.floor(k));
        const [gx, gy] = coords[idx];
        spawnParticle(gx, gy, 0, beatBoost);
      }
    };

    const focalLength = 520;
    let lastActiveIdx = -1;
    let spring: SpringState = { z: 380, vz: 0, yOffset: 38, vy: 0, opacity: 0 };
    let smoothBeat = 0;
    let lastFrameMs = performance.now();
    let elapsed = 0;
    let rafId = 0;

    const drawFrame = (nowMs: number) => {
      const dt = Math.min(0.04, Math.max(0.004, (nowMs - lastFrameMs) / 1000));
      lastFrameMs = nowMs;
      elapsed += dt;

      const {
        lines: curLines,
        enrichmentItems: curEnrich,
        showTranslation: curShowTr,
        showPronunciation: curShowPr,
        isPlaying: curPlaying,
        currentTime: curTimeProp,
        lyricOffsetSec: curOffset,
        palette: curPalette,
        accentHex: curAccent,
        getCurrentTime: getAudioTime,
        getBeatEnergy: getBeat,
      } = propsRef.current;

      const rawTime = curPlaying ? getAudioTime() : curTimeProp;
      const adjustedTime = Math.max(0, rawTime + curOffset);
      const rawBeat = curPlaying ? getBeat() : 0;
      smoothBeat = smoothBeat * 0.85 + Math.max(0, Math.min(1, rawBeat)) * 0.15;

      const activeIdx = findActiveLyricLineIndex(curLines, adjustedTime);
      const activeLine = activeIdx >= 0 ? curLines[activeIdx] : undefined;
      const lineProgress = computeLineProgress(activeLine, adjustedTime);

      const centerX = width * 0.5;
      const centerY = height * 0.48;
      const baseFontSize = Math.round(Math.max(24, Math.min(54, width * 0.046)));

      // Line transition: shatter finished line into glowing particles + trigger 3D spring pop-in!
      if (activeIdx !== lastActiveIdx) {
        if (lastActiveIdx >= 0 && curLines[lastActiveIdx]) {
          shatterLineIntoParticles(
            curLines[lastActiveIdx].text,
            centerX,
            centerY,
            baseFontSize,
            smoothBeat
          );
        }
        // Reset spring deep in Z-space so incoming line pops forward ("ポンッ！")
        spring = {
          z: 360,
          vz: -480,
          yOffset: 44,
          vy: -60,
          opacity: 0.12,
        };
        lastActiveIdx = activeIdx;
      }

      // Stage 1: Damped harmonic spring physics for active line pop-in
      const stiffness = 195;
      const damping = 17.5;
      const az = (0 - spring.z) * stiffness - spring.vz * damping;
      spring.vz += az * dt;
      spring.z += spring.vz * dt;

      const ay = (0 - spring.yOffset) * 165 - spring.vy * 16;
      spring.vy += ay * dt;
      spring.yOffset += spring.vy * dt;
      spring.opacity = Math.min(1, spring.opacity + dt * 4.5);

      ctx.clearRect(0, 0, width, height);

      // Subtle atmospheric center glow responding to chorus/beat energy
      const auraR = Math.max(width, height) * (0.38 + smoothBeat * 0.1);
      const [ar, ag, ab] = brightenRgb(hexToRgbTuple(curPalette.c2 || curAccent), 1.15);
      const bgGlow = ctx.createRadialGradient(centerX, centerY, 0, centerX, centerY, auraR);
      bgGlow.addColorStop(0, `rgba(${ar},${ag},${ab},${(0.14 + smoothBeat * 0.12).toFixed(3)})`);
      bgGlow.addColorStop(0.55, `rgba(${ar},${ag},${ab},${(0.04 + smoothBeat * 0.04).toFixed(3)})`);
      bgGlow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = bgGlow;
      ctx.fillRect(0, 0, width, height);

      const maxTextWidth = Math.max(200, Math.min(width * 0.84, 960));

      // Draw upcoming lines waiting deep in Z-axis perspective (Stage 1 prelude)
      const previewIndices = [activeIdx + 1, activeIdx + 2].filter(
        (i) => i >= 0 && i < curLines.length
      );
      for (let pIdx = previewIndices.length - 1; pIdx >= 0; pIdx--) {
        const lineIdx = previewIndices[pIdx];
        const depthStep = pIdx + 1;
        const waitZ = depthStep === 1 ? 340 : 620;
        const projScale = focalLength / (focalLength + waitZ);
        const yPos = centerY + (depthStep === 1 ? 118 : 185) + Math.sin(elapsed * 1.1 + depthStep) * 4;
        const waitAlpha = depthStep === 1 ? 0.34 : 0.14;

        ctx.save();
        ctx.translate(centerX, yPos);
        ctx.scale(projScale, projScale);
        ctx.font = `700 ${baseFontSize}px "Inter", "Noto Sans JP", system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = `rgba(255,255,255,${waitAlpha})`;
        const wrappedWait = wrapLyricText(ctx, curLines[lineIdx].text, maxTextWidth);
        if (wrappedWait[0]) {
          ctx.fillText(wrappedWait[0], 0, 0);
        }
        ctx.restore();
      }

      // Draw active singing line with 3D perspective + Stage 2 Bloom Glow left->right fill
      if (activeLine) {
        const clampedZ = Math.max(-220, spring.z);
        const projScale = focalLength / Math.max(120, focalLength + clampedZ);
        const floatY = Math.sin(elapsed * 2.1) * 3.5;
        const drawY = centerY + spring.yOffset + floatY;

        ctx.save();
        ctx.translate(centerX, drawY);
        ctx.scale(projScale, projScale);
        ctx.globalAlpha = Math.max(0.1, spring.opacity);

        const fontStr = `800 ${baseFontSize}px "Inter", "Noto Sans JP", system-ui, sans-serif`;
        ctx.font = fontStr;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        const wrappedActive = wrapLyricText(ctx, activeLine.text, maxTextWidth);
        const lineHeight = Math.round(baseFontSize * 1.24);
        const blockStartY = -((wrappedActive.length - 1) * lineHeight) / 2;

        // Optional Pronunciation Guide hovering cleanly above the 3D active line
        const enrich = curEnrich[activeIdx];
        const prText = activeLine.embeddedPronunciation || enrich?.pronunciation || '';
        const trText = activeLine.embeddedTranslation || enrich?.translation || '';

        if (curShowPr && prText) {
          ctx.save();
          ctx.font = `600 ${Math.max(12, Math.round(baseFontSize * 0.34))}px ui-monospace, SFMono-Regular, monospace`;
          ctx.fillStyle = 'rgba(186, 230, 253, 0.88)';
          ctx.shadowColor = `rgba(${ar},${ag},${ab},0.65)`;
          ctx.shadowBlur = 10;
          ctx.fillText(prText, 0, blockStartY - lineHeight * 0.72, maxTextWidth);
          ctx.restore();
        }

        // Compute progressive sweep across wrapped sub-lines left-to-right
        const subWidths = wrappedActive.map((s) => ctx.measureText(s).width);
        const totalWidth = Math.max(1, subWidths.reduce((a, b) => a + b, 0));
        let consumedWidth = 0;
        const targetSweepWidth = totalWidth * lineProgress;
        const neonColor = `rgb(${ar},${ag},${ab})`;

        for (let i = 0; i < wrappedActive.length; i++) {
          const seg = wrappedActive[i];
          const segW = Math.max(1, subWidths[i]);
          const ly = blockStartY + i * lineHeight;
          const segFillW = Math.max(0, Math.min(segW, targetSweepWidth - consumedWidth));
          const segRatio = segFillW / segW;
          consumedWidth += segW;

          // Pass 1: Un-sung translucent crystalline base
          ctx.save();
          ctx.globalCompositeOperation = 'source-over';
          ctx.fillStyle = 'rgba(255,255,255,0.28)';
          ctx.fillText(seg, 0, ly);
          ctx.restore();

          // Pass 2: High-luminance bloom & additive glow clipped to current sweep progress
          if (segRatio > 0.002) {
            const leftEdge = -segW / 2 - 28;
            const clipW = segW * segRatio + 32;

            ctx.save();
            ctx.beginPath();
            ctx.rect(leftEdge, ly - lineHeight * 0.8, clipW, lineHeight * 1.6);
            ctx.clip();

            // Additive Neon Outer Aura (album artwork color)
            ctx.globalCompositeOperation = 'lighter';
            ctx.shadowColor = neonColor;
            ctx.shadowBlur = 22 + smoothBeat * 18;
            ctx.fillStyle = `rgba(${ar},${ag},${ab},0.72)`;
            ctx.fillText(seg, 0, ly);

            // Pure Luminous White Core Bloom
            ctx.shadowColor = 'rgba(255,255,255,0.95)';
            ctx.shadowBlur = 12 + smoothBeat * 10;
            ctx.fillStyle = '#ffffff';
            ctx.fillText(seg, 0, ly);

            // Subtle trailing light sparkle emission right along the active energy frontier
            if (curPlaying && segRatio > 0.04 && segRatio < 0.99 && Math.random() < 0.35 + smoothBeat * 0.35) {
              const frontierScreenX = centerX + (-segW / 2 + segW * segRatio) * projScale;
              const frontierScreenY = drawY + (ly + (Math.random() - 0.5) * baseFontSize * 0.45) * projScale;
              spawnParticle(frontierScreenX, frontierScreenY, clampedZ, smoothBeat * 0.6);
            }

            ctx.restore();
          }
        }

        // Optional Translation floating cleanly below the 3D active line
        if (curShowTr && trText) {
          ctx.save();
          ctx.font = `600 ${Math.max(13, Math.round(baseFontSize * 0.4))}px "Inter", "Noto Sans JP", system-ui, sans-serif`;
          ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
          ctx.shadowColor = 'rgba(0,0,0,0.65)';
          ctx.shadowBlur = 8;
          ctx.fillText(trText, 0, blockStartY + wrappedActive.length * lineHeight + 10, maxTextWidth);
          ctx.restore();
        }

        ctx.restore();
      }

      // Stage 3 & 4: Update & render pooled 3D light particles with additive glow + twinkle
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';

      for (let i = 0; i < poolCap; i++) {
        const p = pool[i];
        if (!p.active) continue;

        p.life += dt;
        if (p.life >= p.maxLife) {
          p.active = false;
          continue;
        }

        const normLife = p.life / p.maxLife;
        // Organic micro-breeze curl turbulence + gentle upward & forward float
        const windX = Math.sin(elapsed * 2.3 + p.noiseSeed + p.y * 0.015) * 26;
        const windY = Math.cos(elapsed * 1.9 + p.noiseSeed * 1.3) * 12;
        p.vx += (windX - p.vx) * dt * 1.4;
        p.vy += (-16 + windY * 0.35) * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;

        // Perspective project particle (closer Z slightly enlarges it before fading out)
        const pScale = focalLength / Math.max(90, focalLength + p.z);
        const sx = centerX + (p.x - centerX) * pScale;
        const sy = centerY + (p.y - centerY) * pScale;

        if (sx < -40 || sx > width + 40 || sy < -40 || sy > height + 40) {
          p.active = false;
          continue;
        }

        const fadeOut = Math.pow(1 - normLife, 1.35);
        const twinkle = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(elapsed * p.twinkleFreq + p.twinklePhase));
        const finalAlpha = Math.max(0, Math.min(1, p.alpha * fadeOut * twinkle));
        const drawRadius = Math.max(0.8, p.size * pScale * (1 - normLife * 0.52) * (1 + smoothBeat * 0.2));

        ctx.globalAlpha = finalAlpha;
        const sprite = sprites[p.colorIdx] || sprites[0];
        ctx.drawImage(sprite, sx - drawRadius * 2, sy - drawRadius * 2, drawRadius * 4, drawRadius * 4);
      }

      ctx.restore();

      rafId = requestAnimationFrame(drawFrame);
    };

    rafId = requestAnimationFrame(drawFrame);
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [maxParticles, palette.c2, accentHex]);

  return (
    <canvas
      ref={canvasRef}
      aria-label="3D Luminous Particle Lyrics Stage"
      className="w-full h-full block select-none"
    />
  );
};
