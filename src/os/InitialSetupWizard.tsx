import React, { useState, useEffect, useRef, useCallback, useImperativeHandle, forwardRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  UIStyle,
  DesignEngine,
  AccentColor,
  ACCENT_COLOR_PRESETS,
  UserProfile,
  ShellMode,
} from './types';
import { Theme, useOS } from './OSContext';
import { Icon } from './Icon';
import { AppLogo } from './AppLogo';
import { requestPersistentStorage } from './storageGuard';
import {
  auth,
  signInWithGoogleSmart,
  consumeRedirectSignInResult,
  ensureUserDocument,
  buildCloudUserProfilePayload,
  scrubLegacyCloudProfileSecrets,
  formatFirebaseAuthError,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  db,
  doc,
  getDoc,
  setDoc,
} from './firebaseService';
import {
  loadGlassium6BetaConfig,
  saveGlassium6BetaConfig,
} from './glasispectMaterialEngine';
import { triggerLiquidGlassWave, setOobeGoldenAmbient } from './LiquidGlassWaveEngine';
import {
  getStoredSecurityPinRecord,
  hashSecurityPin,
  saveHashedSecurityPinToStorage,
} from './pinSecurity';

export interface InitialSetupResult {
  user: UserProfile;
  uiStyle: UIStyle;
  designEngine: DesignEngine;
  shellMode?: ShellMode;
  theme: Theme;
  accentColor: AccentColor;
  liteMode: boolean;
}

interface InitialSetupWizardProps {
  initialUser: UserProfile | null;
  initialUiStyle: UIStyle;
  initialDesignEngine: DesignEngine;
  initialTheme: Theme;
  initialAccent: AccentColor;
  onComplete: (result: InitialSetupResult) => void;
  onCancel?: () => void;
}

interface OobeStylePreset {
  id: string;
  name: string;
  subtitleJa: string;
  subtitleEn: string;
  taglineJa: string;
  taglineEn: string;
  uiStyle: UIStyle;
  shellMode: ShellMode;
  designEngine: DesignEngine;
  accent: string;
  cardBg: string;
  textureCss?: React.CSSProperties;
  morphShellBg: string;
  morphFrameClass: string;
  morphFontFamily?: string;
  morphRadius: string;
  previewDockPosition: 'bottom-center' | 'bottom-full' | 'left' | 'top-and-dock' | 'metro';
  previewTrafficLights?: boolean;
  previewAccent: string;
}

const OOBE_STYLE_PRESETS: OobeStylePreset[] = [
  {
    id: 'glasispect2-glass',
    name: 'Glasispect UI 2: Glass',
    subtitleJa: 'OS 6 フラッグシップ',
    subtitleEn: 'OS 6 Flagship',
    taglineJa: 'プリズム屈折・高透明レンズ・Glass Lens',
    taglineEn: 'Prism refraction, fluid lens & Glass Lens',
    uiStyle: 'glasispect2-glass',
    shellMode: 'windows',
    designEngine: 'liquid-glass',
    accent: '#38bdf8',
    cardBg:
      'radial-gradient(circle at 22% 18%, rgba(255,255,255,0.44), transparent 40%), radial-gradient(circle at 82% 78%, rgba(244,114,182,0.46), transparent 46%), linear-gradient(135deg, #082f49 0%, #0284c7 44%, #6366f1 78%, #0f172a 100%)',
    textureCss: {
      boxShadow:
        'inset 0 1.5px 0 rgba(255,255,255,0.7), inset -1.5px 0 0 rgba(244,114,182,0.45), inset 1.5px 0 0 rgba(56,189,248,0.55)',
    },
    morphShellBg:
      'radial-gradient(ellipse at 25% 15%, rgba(56,189,248,0.28), transparent 55%), radial-gradient(ellipse at 80% 80%, rgba(168,85,247,0.24), transparent 55%), #030712',
    morphFrameClass:
      'bg-slate-950/55 backdrop-blur-3xl border border-white/30 shadow-[0_28px_80px_rgba(0,0,0,0.75),-2px_0_0_rgba(56,189,248,0.45),2px_0_0_rgba(244,114,182,0.4)]',
    morphRadius: '24px',
    previewDockPosition: 'bottom-center',
    previewAccent: '#38bdf8',
  },
  {
    id: 'glasispect2-material',
    name: 'Glasispect UI 2: Material',
    subtitleJa: 'ルビー＆質感プロ',
    subtitleEn: 'Ruby & Tactile Pro',
    taglineJa: 'ルビー（標準）・革＆金属質感・4辺ドック・Smart Hide',
    taglineEn: 'Ruby default, leather & brushed metal, 4-edge dock & Smart Hide',
    uiStyle: 'glasispect2-material',
    shellMode: 'windows',
    designEngine: 'frosted-blur',
    accent: '#e11d48',
    cardBg:
      'radial-gradient(circle at 20% 18%, rgba(251,113,133,0.42), transparent 44%), repeating-linear-gradient(125deg, rgba(255,255,255,0.06) 0, rgba(255,255,255,0.06) 1px, transparent 1px, transparent 5px), linear-gradient(145deg, #4c0519 0%, #9f1239 48%, #1f0a12 100%)',
    textureCss: {
      boxShadow: 'inset 0 1px 0 rgba(251,113,133,0.48), inset 0 -1px 0 rgba(0,0,0,0.65)',
    },
    morphShellBg:
      'radial-gradient(ellipse at 30% 20%, rgba(225,29,72,0.28), transparent 55%), radial-gradient(ellipse at 75% 85%, rgba(159,18,57,0.28), transparent 55%), #12060a',
    morphFrameClass:
      'bg-[#1f0d14]/92 backdrop-blur-2xl border border-rose-400/30 shadow-[0_28px_72px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,255,255,0.26)]',
    morphRadius: '18px',
    previewDockPosition: 'left',
    previewAccent: '#e11d48',
  },
  {
    id: 'glassium',
    name: 'Glasispect UI',
    subtitleJa: '初代モデル',
    subtitleEn: 'Original',
    taglineJa: 'Zero Border Line・クラシック流体ガラス',
    taglineEn: 'Zero Border Line · Classic liquid glass',
    uiStyle: 'glassium',
    shellMode: 'windows',
    designEngine: 'liquid-glass',
    accent: '#06b6d4',
    cardBg:
      'radial-gradient(circle at 75% 20%, rgba(34,211,238,0.45), transparent 45%), linear-gradient(135deg, #083344 0%, #0e7490 48%, #312e81 100%)',
    morphShellBg:
      'radial-gradient(ellipse at 50% 0%, rgba(6,182,212,0.24), transparent 60%), #020617',
    morphFrameClass:
      'bg-slate-900/75 backdrop-blur-2xl border border-cyan-300/25 shadow-[0_24px_65px_rgba(0,0,0,0.7)]',
    morphRadius: '20px',
    previewDockPosition: 'bottom-full',
    previewAccent: '#06b6d4',
  },
  {
    id: 'windows11',
    name: 'Windows 11',
    subtitleJa: 'Fluent Mica',
    subtitleEn: 'Fluent Mica',
    taglineJa: '青いBloomと中央配置の洗練タスクバー',
    taglineEn: 'Iconic blue Bloom & centered Mica taskbar',
    uiStyle: 'glassium',
    shellMode: 'windows11',
    designEngine: 'windows-mica',
    accent: '#3b82f6',
    cardBg:
      'radial-gradient(ellipse at 52% 48%, rgba(96,165,250,0.92) 0%, rgba(37,99,235,0.75) 32%, rgba(29,78,216,0.45) 56%, rgba(15,23,42,0.96) 85%)',
    morphShellBg:
      'radial-gradient(circle at 50% 45%, rgba(59,130,246,0.32), rgba(15,23,42,0.95) 65%)',
    morphFrameClass:
      'bg-slate-900/90 backdrop-blur-2xl border border-sky-300/20 shadow-[0_24px_64px_rgba(0,0,0,0.75)]',
    morphRadius: '14px',
    previewDockPosition: 'bottom-full',
    previewAccent: '#3b82f6',
  },
  {
    id: 'windows10',
    name: 'Windows 10',
    subtitleJa: 'Fluent Dark',
    subtitleEn: 'Fluent Dark',
    taglineJa: 'シャープなエッジとライブタイルスタート',
    taglineEn: 'Crisp rectilinear frame & live-tile start',
    uiStyle: 'glassium',
    shellMode: 'windows10',
    designEngine: 'dark-slate',
    accent: '#0284c7',
    cardBg:
      'linear-gradient(112deg, #020617 0%, #0c4a6e 42%, #0284c7 52%, #090d16 74%, #020617 100%)',
    morphShellBg: 'linear-gradient(135deg, #020617 0%, #082f49 55%, #020617 100%)',
    morphFrameClass:
      'bg-[#0a0f1d]/95 border border-sky-500/35 shadow-[0_22px_54px_rgba(0,0,0,0.85)]',
    morphRadius: '4px',
    previewDockPosition: 'bottom-full',
    previewAccent: '#0284c7',
  },
  {
    id: 'windows8',
    name: 'Windows 8.1',
    subtitleJa: 'Metro Tiles',
    subtitleEn: 'Metro Tiles',
    taglineJa: '鮮やかなタイルグリッド＆タッチ重視UI',
    taglineEn: 'Bold Metro tile grid & touch-forward flow',
    uiStyle: 'glassium',
    shellMode: 'windows8',
    designEngine: 'dark-slate',
    accent: '#14b8a6',
    cardBg:
      'repeating-linear-gradient(90deg, rgba(255,255,255,0.08) 0 1px, transparent 1px 28px), repeating-linear-gradient(0deg, rgba(255,255,255,0.08) 0 1px, transparent 1px 28px), linear-gradient(135deg, #0f766e 0%, #0d9488 45%, #0369a1 100%)',
    morphShellBg: 'linear-gradient(135deg, #042f2e 0%, #115e59 50%, #0c4a6e 100%)',
    morphFrameClass:
      'bg-[#07262a]/95 border border-teal-400/35 shadow-[0_24px_60px_rgba(0,0,0,0.8)]',
    morphRadius: '2px',
    previewDockPosition: 'metro',
    previewAccent: '#14b8a6',
  },
  {
    id: 'macos',
    name: 'macOS',
    subtitleJa: 'Aqua Glass',
    subtitleEn: 'Aqua Glass',
    taglineJa: '上部メニューバー・フローティングDock・3色信号ボタン',
    taglineEn: 'Top menu bar, floating Dock & traffic lights',
    uiStyle: 'macos',
    shellMode: 'mac',
    designEngine: 'frosted-blur',
    accent: '#f43f5e',
    cardBg:
      'radial-gradient(circle at 20% 20%, rgba(251,146,60,0.72), transparent 48%), radial-gradient(circle at 80% 75%, rgba(244,63,94,0.68), transparent 52%), linear-gradient(135deg, #1e1b4b 0%, #701a75 55%, #881337 100%)',
    morphShellBg:
      'radial-gradient(ellipse at 25% 20%, rgba(244,63,94,0.24), transparent 55%), radial-gradient(ellipse at 80% 80%, rgba(99,102,241,0.22), transparent 55%), #0c0a16',
    morphFrameClass:
      'bg-slate-950/72 backdrop-blur-3xl border border-white/20 shadow-[0_28px_72px_rgba(0,0,0,0.75)]',
    morphFontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Display", "Plus Jakarta Sans", sans-serif',
    morphRadius: '18px',
    previewDockPosition: 'top-and-dock',
    previewTrafficLights: true,
    previewAccent: '#f43f5e',
  },
  {
    id: 'ubuntu',
    name: 'Ubuntu',
    subtitleJa: 'Yaru Linux',
    subtitleEn: 'Yaru Linux',
    taglineJa: 'オーバージン＆オレンジ・左側常駐ランチャー',
    taglineEn: 'Aubergine & warm orange with left vertical launcher',
    uiStyle: 'glassium',
    shellMode: 'ubuntu',
    designEngine: 'dark-slate',
    accent: '#f97316',
    cardBg:
      'radial-gradient(circle at 82% 24%, rgba(249,115,22,0.85), transparent 48%), linear-gradient(135deg, #2c001e 0%, #5e2750 52%, #77216f 100%)',
    morphShellBg:
      'radial-gradient(circle at 75% 25%, rgba(233,84,32,0.28), transparent 55%), linear-gradient(145deg, #1d0415 0%, #2c001e 100%)',
    morphFrameClass:
      'bg-[#22141e]/92 backdrop-blur-xl border border-orange-400/30 shadow-[0_24px_65px_rgba(0,0,0,0.8)]',
    morphRadius: '14px',
    previewDockPosition: 'left',
    previewAccent: '#f97316',
  },
  {
    id: 'chromeos',
    name: 'ChromeOS',
    subtitleJa: 'Material You',
    subtitleEn: 'Material You',
    taglineJa: 'パステル調トナルサーフェスと丸みシェルフ',
    taglineEn: 'Pastel Material You tones & floating pill shelf',
    uiStyle: 'material3',
    shellMode: 'chromeos',
    designEngine: 'frosted-blur',
    accent: '#8b5cf6',
    cardBg:
      'radial-gradient(circle at 25% 25%, rgba(196,181,253,0.65), transparent 46%), radial-gradient(circle at 80% 78%, rgba(125,211,252,0.62), transparent 50%), linear-gradient(135deg, #2e1065 0%, #4c1d95 52%, #1e3a8a 100%)',
    morphShellBg:
      'radial-gradient(circle at 30% 20%, rgba(139,92,246,0.26), transparent 55%), radial-gradient(circle at 80% 80%, rgba(56,189,248,0.2), transparent 55%), #0f0d1c',
    morphFrameClass:
      'bg-[#19162b]/88 backdrop-blur-2xl border border-violet-300/25 shadow-[0_24px_64px_rgba(0,0,0,0.72)]',
    morphRadius: '28px',
    previewDockPosition: 'bottom-center',
    previewAccent: '#a78bfa',
  },
];

const AVATAR_CHOICES = ['🚀', '💎', '🌊', '🌙', '⚡', '🦊', '🎧', '🌌'];

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const CINEMATIC_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

// ---------------------------------------------------------------------------
// Hex -> RGB helper for Canvas optical field
// ---------------------------------------------------------------------------
function hexToRgb(hex?: string): [number, number, number] {
  const safe = typeof hex === 'string' && hex.trim() ? hex.trim() : '#ffd875';
  const clean = safe.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return [255, 216, 117];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

// ---------------------------------------------------------------------------
// 60fps Canvas Optical Caustic & Prism Light Field
// ---------------------------------------------------------------------------
interface OpticalStageHandle {
  triggerPulse: (xRatio: number, yRatio: number, colorHex: string, strength?: number) => void;
}

interface OpticalMote {
  x: number;
  y: number;
  z: number; // depth 0.35..1.0
  vx: number;
  vy: number;
  size: number;
  phase: number;
  hueShift: number;
}

interface OpticalShockwave {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  alpha: number;
  rgb: [number, number, number];
  lineWidth: number;
  speed: number;
}

const OobeOpticalStageCanvas = forwardRef<
  OpticalStageHandle,
  { accentHex: string; warpActive: boolean; intensity: number }
>(({ accentHex, warpActive, intensity }, ref) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const targetRgbRef = useRef<[number, number, number]>(hexToRgb(accentHex));
  const currentRgbRef = useRef<[number, number, number]>(hexToRgb(accentHex));
  const warpRef = useRef(warpActive);
  const intensityRef = useRef(intensity);
  const wavesRef = useRef<OpticalShockwave[]>([]);
  const pointerRef = useRef({ x: 0.5, y: 0.5, tx: 0.5, ty: 0.5 });

  useEffect(() => {
    targetRgbRef.current = hexToRgb(accentHex);
  }, [accentHex]);

  useEffect(() => {
    warpRef.current = warpActive;
  }, [warpActive]);

  useEffect(() => {
    intensityRef.current = intensity;
  }, [intensity]);

  useImperativeHandle(ref, () => ({
    triggerPulse: (xRatio: number, yRatio: number, colorHex: string, strength = 1) => {
      const canvas = canvasRef.current;
      const w = canvas ? canvas.clientWidth : window.innerWidth;
      const h = canvas ? canvas.clientHeight : window.innerHeight;
      const rgb = hexToRgb(colorHex);
      const maxDim = Math.hypot(w, h);
      wavesRef.current.push({
        x: xRatio * w,
        y: yRatio * h,
        radius: 16,
        maxRadius: maxDim * (0.55 + strength * 0.45),
        alpha: Math.min(0.82, 0.38 * strength),
        rgb,
        lineWidth: 2 + strength * 2.5,
        speed: 9 + strength * 8,
      });
      if (strength >= 1.3) {
        wavesRef.current.push({
          x: xRatio * w,
          y: yRatio * h,
          radius: 4,
          maxRadius: maxDim * 0.92,
          alpha: 0.45,
          rgb: [244, 114, 182],
          lineWidth: 1.5,
          speed: 7 + strength * 6.5,
        });
      }
    },
  }));

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    const totalMotes = prefersReduced ? 24 : 96;
    const motes: OpticalMote[] = Array.from({ length: totalMotes }, (_, idx) => {
      const ratio = idx / totalMotes;
      const z =
        ratio > 0.83
          ? 0.8 + Math.random() * 0.2
          : ratio > 0.4
          ? 0.44 + Math.random() * 0.34
          : 0.18 + Math.random() * 0.24;
      return {
        x: Math.random() * width,
        y: Math.random() * height,
        z,
        vx: (Math.random() - 0.36) * (0.14 + z * 0.26),
        vy: -(0.08 + z * 0.22 + Math.random() * 0.15),
        size: z > 0.78 ? 16 + Math.random() * 24 : z > 0.42 ? 4.5 + Math.random() * 7.5 : 2.2 + Math.random() * 3.8,
        phase: Math.random() * Math.PI * 2,
        hueShift: Math.random() * 100,
      };
    });

    const onPointerMove = (e: PointerEvent) => {
      pointerRef.current.tx = e.clientX / Math.max(1, width);
      pointerRef.current.ty = e.clientY / Math.max(1, height);
    };

    window.addEventListener('resize', resize);
    window.addEventListener('pointermove', onPointerMove, { passive: true });

    let rafId = 0;
    let t = 0;
    let warpFactor = 0;

    const render = () => {
      t += prefersReduced ? 0.0025 : 0.012;
      const ptr = pointerRef.current;
      ptr.x += (ptr.tx - ptr.x) * 0.06;
      ptr.y += (ptr.ty - ptr.y) * 0.06;

      // Smooth color interpolation toward current accent
      const cur = currentRgbRef.current;
      const tgt = targetRgbRef.current;
      cur[0] += (tgt[0] - cur[0]) * 0.045;
      cur[1] += (tgt[1] - cur[1]) * 0.045;
      cur[2] += (tgt[2] - cur[2]) * 0.045;

      const targetWarp = warpRef.current ? 1 : 0;
      warpFactor += (targetWarp - warpFactor) * 0.1;
      const fieldAlpha = intensityRef.current;

      ctx.clearRect(0, 0, width, height);

      const r = Math.round(cur[0]);
      const g = Math.round(cur[1]);
      const b = Math.round(cur[2]);

      // 1. Volumetric Warm-Gold + Accent Atmospheric Orbs (pointer-responsive parallax)
      const px = (ptr.x - 0.5) * 90;
      const py = (ptr.y - 0.5) * 70;

      ctx.globalCompositeOperation = 'lighter';

      const orb1X = width * 0.26 + Math.sin(t * 0.65) * 85 - px * 0.7;
      const orb1Y = height * 0.24 + Math.cos(t * 0.52) * 65 - py * 0.7;
      const g1 = ctx.createRadialGradient(orb1X, orb1Y, 0, orb1X, orb1Y, Math.max(width, height) * 0.44);
      g1.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${0.14 * fieldAlpha})`);
      g1.addColorStop(0.5, `rgba(245, 183, 66, ${0.055 * fieldAlpha})`);
      g1.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g1;
      ctx.fillRect(0, 0, width, height);

      const orb2X = width * 0.76 + Math.cos(t * 0.48) * 95 + px * 0.85;
      const orb2Y = height * 0.72 + Math.sin(t * 0.6) * 70 + py * 0.85;
      const g2 = ctx.createRadialGradient(orb2X, orb2Y, 0, orb2X, orb2Y, Math.max(width, height) * 0.46);
      g2.addColorStop(0, `rgba(245, 178, 56, ${0.13 * fieldAlpha})`);
      g2.addColorStop(0.45, `rgba(${r}, ${g}, ${b}, ${0.045 * fieldAlpha})`);
      g2.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g2;
      ctx.fillRect(0, 0, width, height);

      // 2. Silky Golden Silk Ribbons
      if (!prefersReduced) {
        const ribbonConfigs = [
          { yBase: height * 0.38, amp: 52, freq: 0.0024, speed: 0.72, col: `rgba(255,216,117,${0.10 * fieldAlpha})`, widthPx: 2.0 },
          { yBase: height * 0.58, amp: 66, freq: 0.0019, speed: -0.58, col: `rgba(${r},${g},${b},${0.08 * fieldAlpha})`, widthPx: 1.6 },
        ];
        for (const rb of ribbonConfigs) {
          ctx.beginPath();
          const stepPx = Math.max(24, Math.floor(width / 42));
          for (let x = -20; x <= width + 20; x += stepPx) {
            const wave =
              Math.sin(x * rb.freq + t * rb.speed) * rb.amp +
              Math.cos(x * rb.freq * 1.7 - t * rb.speed * 0.7) * (rb.amp * 0.35);
            const y = rb.yBase + wave + (ptr.y - 0.5) * 45;
            if (x === -20) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.strokeStyle = rb.col;
          ctx.lineWidth = rb.widthPx;
          ctx.stroke();
        }
      }

      // 3. Step 4 Hyper-Light Warp Streaks (ambient golden micro-particles are GPU-rendered by Three.js WebGL)
      const cx = width * 0.5;
      const cy = height * 0.5;
      if (warpFactor > 0.04) {
        for (const m of motes) {
          const dx = m.x - cx;
          const dy = m.y - cy;
          const dist = Math.hypot(dx, dy) || 1;
          const nx = dx / dist;
          const ny = dy / dist;
          const speed = (6 + warpFactor * 36) * m.z;
          const prevX = m.x;
          const prevY = m.y;
          m.x += nx * speed;
          m.y += ny * speed;

          ctx.beginPath();
          ctx.moveTo(prevX, prevY);
          ctx.lineTo(m.x + nx * speed * 1.8, m.y + ny * speed * 1.8);
          ctx.strokeStyle = `rgba(255, 236, 178, ${Math.min(0.95, 0.35 + warpFactor * 0.6)})`;
          ctx.lineWidth = Math.max(1.2, m.size * 0.22 * (0.8 + warpFactor * 0.9));
          ctx.stroke();

          if (m.x < -80 || m.x > width + 80 || m.y < -80 || m.y > height + 80) {
            const angle = Math.random() * Math.PI * 2;
            const spawnDist = 20 + Math.random() * 90;
            m.x = cx + Math.cos(angle) * spawnDist;
            m.y = cy + Math.sin(angle) * spawnDist;
          }
        }
      }

      // 4. Interactive Optical Shockwave Rings
      for (let i = wavesRef.current.length - 1; i >= 0; i--) {
        const wv = wavesRef.current[i];
        wv.radius += wv.speed;
        const progress = wv.radius / wv.maxRadius;
        const alpha = wv.alpha * Math.pow(Math.max(0, 1 - progress), 1.65);

        if (alpha <= 0.005 || progress >= 1) {
          wavesRef.current.splice(i, 1);
          continue;
        }

        const [wr, wg, wb] = wv.rgb;
        ctx.beginPath();
        ctx.arc(wv.x, wv.y, wv.radius, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(${wr}, ${wg}, ${wb}, ${alpha})`;
        ctx.lineWidth = Math.max(0.6, wv.lineWidth * (1 - progress * 0.65));
        ctx.stroke();

        // Subtle inner prism glow ring
        const ringGrad = ctx.createRadialGradient(
          wv.x,
          wv.y,
          Math.max(0, wv.radius - 36),
          wv.x,
          wv.y,
          wv.radius + 14
        );
        ringGrad.addColorStop(0, 'rgba(255,255,255,0)');
        ringGrad.addColorStop(0.65, `rgba(${wr}, ${wg}, ${wb}, ${alpha * 0.25})`);
        ringGrad.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = ringGrad;
        ctx.beginPath();
        ctx.arc(wv.x, wv.y, wv.radius + 14, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.globalCompositeOperation = 'source-over';
      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onPointerMove);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[2] h-full w-full"
    />
  );
});

OobeOpticalStageCanvas.displayName = 'OobeOpticalStageCanvas';

// ---------------------------------------------------------------------------
// 3D Perspective Tilt & Specular Glass Card for Step 2
// ---------------------------------------------------------------------------
function TiltStyleCard({
  preset,
  isSelected,
  isJa,
  onHover,
  onSelect,
  registerRef,
}: {
  preset: OobeStylePreset;
  isSelected: boolean;
  isJa: boolean;
  onHover: (preset: OobeStylePreset, rect: DOMRect) => void;
  onSelect: (preset: OobeStylePreset, rect: DOMRect, originX: number, originY: number) => void;
  registerRef: (id: string, el: HTMLButtonElement | null) => void;
}) {
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, gx: 50, gy: 50, hovered: false });

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const el = btnRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const px = (e.clientX - rect.left) / Math.max(1, rect.width);
    const py = (e.clientY - rect.top) / Math.max(1, rect.height);
    setTilt({
      rx: (0.5 - py) * 14,
      ry: (px - 0.5) * 16,
      gx: px * 100,
      gy: py * 100,
      hovered: true,
    });
  };

  const handlePointerEnter = () => {
    const el = btnRef.current;
    if (el) {
      onHover(preset, el.getBoundingClientRect());
    }
    setTilt((prev) => ({ ...prev, hovered: true }));
  };

  const handlePointerLeave = () => {
    setTilt({ rx: 0, ry: 0, gx: 50, gy: 50, hovered: false });
  };

  const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    const el = btnRef.current;
    const rect = el
      ? el.getBoundingClientRect()
      : new DOMRect(window.innerWidth * 0.35, window.innerHeight * 0.45, 220, 108);
    const originX = e.clientX > 0 || e.clientY > 0 ? e.clientX : rect.left + rect.width / 2;
    const originY = e.clientX > 0 || e.clientY > 0 ? e.clientY : rect.top + rect.height / 2;
    onSelect(preset, rect, originX, originY);
  };

  return (
    <button
      ref={(el) => {
        btnRef.current = el;
        registerRef(preset.id, el);
      }}
      type="button"
      onPointerMove={handlePointerMove}
      onPointerEnter={handlePointerEnter}
      onPointerLeave={handlePointerLeave}
      onFocus={() => {
        if (btnRef.current) onHover(preset, btnRef.current.getBoundingClientRect());
      }}
      onClick={handleClick}
      style={{
        background: preset.cardBg,
        ...preset.textureCss,
        transform: `perspective(720px) rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg) translateY(${
          tilt.hovered || isSelected ? -4 : 0
        }px) scale(${isSelected ? 1.02 : tilt.hovered ? 1.015 : 1})`,
        transition: tilt.hovered
          ? 'transform 90ms ease-out, box-shadow 260ms ease, border-color 240ms ease'
          : 'transform 380ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 260ms ease, border-color 240ms ease',
      }}
      className={`group relative overflow-hidden rounded-2xl p-3.5 text-left will-change-transform border ${
        isSelected
          ? 'border-white/90 shadow-[0_18px_42px_rgba(0,0,0,0.72),0_0_0_2px_rgba(255,255,255,0.45)] z-10'
          : 'border-white/18 hover:border-white/55 shadow-[0_10px_24px_rgba(0,0,0,0.5)]'
      }`}
    >
      {/* Dynamic pointer-tracking glass specular highlight */}
      <div
        className="pointer-events-none absolute inset-0 transition-opacity duration-200"
        style={{
          opacity: tilt.hovered || isSelected ? 1 : 0,
          background: `radial-gradient(circle at ${tilt.gx}% ${tilt.gy}%, rgba(255,255,255,0.34) 0%, rgba(255,255,255,0.08) 38%, transparent 68%)`,
        }}
      />

      {/* Contrast vignette for crisp typography */}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/78 via-black/26 to-black/10" />

      <div className="relative z-10 flex flex-col justify-between min-h-[82px]">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <span className="text-[10px] font-medium tracking-wider uppercase text-white/75 block">
              {isJa ? preset.subtitleJa : preset.subtitleEn}
            </span>
            <p className="text-[13px] font-bold text-white leading-tight drop-shadow mt-0.5 truncate">
              {preset.name}
            </p>
          </div>
          {isSelected && (
            <motion.span
              initial={{ scale: 0, rotate: -40 }}
              animate={{ scale: 1, rotate: 0 }}
              transition={{ type: 'spring', stiffness: 420, damping: 22 }}
              className="w-5 h-5 rounded-full bg-white text-slate-950 flex items-center justify-center shadow-md shrink-0"
            >
              <Icon name="check" size={12} />
            </motion.span>
          )}
        </div>
        <p className="text-[10.5px] text-white/80 line-clamp-2 mt-1.5 leading-snug">
          {isJa ? preset.taglineJa : preset.taglineEn}
        </p>
      </div>
    </button>
  );
}

// ---------------------------------------------------------------------------
// Rack-Focus Animated Miniature Desktop Preview (Step 2 Right Column)
// ---------------------------------------------------------------------------
function MiniatureDesktopPreview({
  preset,
  isJa,
}: {
  preset: OobeStylePreset;
  isJa: boolean;
}) {
  return (
    <div
      style={{ borderRadius: preset.morphRadius }}
      className="relative w-full h-full min-h-[280px] overflow-hidden border border-white/25 shadow-[0_24px_64px_rgba(0,0,0,0.75)] flex flex-col justify-between p-3.5 select-none transition-[border-radius] duration-500"
    >
      {/* Crossfading animated wallpaper backdrop */}
      <AnimatePresence mode="wait">
        <motion.div
          key={`bg-${preset.id}`}
          initial={{ opacity: 0.25, scale: 1.09 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0.2, scale: 0.97 }}
          transition={{ duration: 0.48, ease: CINEMATIC_EASE }}
          style={{ background: preset.cardBg }}
          className="pointer-events-none absolute inset-0"
        />
      </AnimatePresence>

      {/* Subtle glass reflection overlay */}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-white/14 via-transparent to-black/52" />

      {/* Top Status / Menu Bar */}
      <motion.div
        key={`bar-${preset.id}`}
        initial={{ opacity: 0, y: -8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.34, ease: CINEMATIC_EASE }}
        className="relative z-10 flex items-center justify-between px-2.5 py-1 rounded-lg bg-black/38 backdrop-blur-md text-[10px] text-white/90 border border-white/10"
      >
        <div className="flex items-center gap-1.5 font-semibold truncate">
          <span
            className="w-2 h-2 rounded-full shrink-0"
            style={{ backgroundColor: preset.previewAccent }}
          />
          <span className="truncate">{preset.name}</span>
        </div>
        <div className="flex items-center gap-1.5 font-mono text-[9px] text-white/75">
          <span>OS 6</span>
          <span>12:00</span>
        </div>
      </motion.div>

      {/* Center Miniature App Window with Rack-Focus Spring */}
      <div className="relative z-10 flex-1 flex items-center justify-center py-3">
        <AnimatePresence mode="wait">
          {preset.previewDockPosition === 'metro' ? (
            <motion.div
              key={`metro-${preset.id}`}
              initial={{ opacity: 0, scale: 0.92, filter: 'blur(6px)' }}
              animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
              exit={{ opacity: 0, scale: 1.04, filter: 'blur(6px)' }}
              transition={{ duration: 0.36, ease: CINEMATIC_EASE }}
              className="grid grid-cols-3 gap-1.5 w-[88%] max-w-[240px]"
            >
              {[
                { span: 'col-span-2 h-14', bg: 'bg-cyan-500/88', label: isJa ? 'スタート' : 'Start' },
                { span: 'h-14', bg: 'bg-emerald-500/88', label: isJa ? '天気' : 'Weather' },
                { span: 'h-12', bg: 'bg-amber-500/88', label: isJa ? '音楽' : 'Music' },
                { span: 'col-span-2 h-12', bg: 'bg-indigo-500/88', label: 'GlassiumOS 6' },
              ].map((tile, idx) => (
                <motion.div
                  key={tile.label}
                  initial={{ opacity: 0, y: 10, scale: 0.9 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  transition={{ delay: idx * 0.055, type: 'spring', stiffness: 360, damping: 24 }}
                  className={`${tile.span} ${tile.bg} p-2 flex flex-col justify-end text-[9px] font-bold text-white shadow`}
                >
                  {tile.label}
                </motion.div>
              ))}
            </motion.div>
          ) : (
            <motion.div
              key={`win-${preset.id}`}
              initial={{ opacity: 0, scale: 0.9, y: 14, filter: 'blur(8px)' }}
              animate={{ opacity: 1, scale: 1, y: 0, filter: 'blur(0px)' }}
              exit={{ opacity: 0, scale: 1.04, y: -8, filter: 'blur(8px)' }}
              transition={{ type: 'spring', stiffness: 310, damping: 26 }}
              style={{ borderRadius: preset.morphRadius }}
              className="w-[90%] max-w-[255px] bg-slate-950/68 backdrop-blur-xl border border-white/25 shadow-2xl overflow-hidden"
            >
              {/* Mini Titlebar */}
              <div className="h-6 px-2.5 flex items-center justify-between border-b border-white/10 bg-white/[0.06]">
                {preset.previewTrafficLights ? (
                  <div className="flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-[#ff5f56]" />
                    <span className="w-2 h-2 rounded-full bg-[#ffbd2e]" />
                    <span className="w-2 h-2 rounded-full bg-[#27c93f]" />
                  </div>
                ) : (
                  <div className="flex items-center gap-1.5">
                    <span
                      className="w-2 h-2 rounded-sm"
                      style={{ backgroundColor: preset.previewAccent }}
                    />
                    <span className="text-[9px] font-semibold text-white/85">GlassiumOS 6</span>
                  </div>
                )}
                {!preset.previewTrafficLights && (
                  <div className="flex items-center gap-1 text-white/45">
                    <span className="w-2 h-[1.5px] bg-current" />
                    <span className="w-2 h-2 border border-current" />
                    <span className="w-2 h-2 text-[8px] leading-none">×</span>
                  </div>
                )}
              </div>
              {/* Mini Window Body */}
              <div className="p-3 space-y-2.5">
                <div className="flex items-center gap-2">
                  <div
                    className="w-7 h-7 rounded-lg flex items-center justify-center text-white shadow"
                    style={{ backgroundColor: `${preset.previewAccent}38`, border: `1px solid ${preset.previewAccent}77` }}
                  >
                    <Icon name="sparkles" size={13} />
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <motion.div
                      initial={{ scaleX: 0 }}
                      animate={{ scaleX: 1 }}
                      transition={{ delay: 0.1, duration: 0.35, ease: CINEMATIC_EASE }}
                      style={{ transformOrigin: 'left' }}
                      className="h-2 w-24 rounded-full bg-white/80"
                    />
                    <motion.div
                      initial={{ scaleX: 0 }}
                      animate={{ scaleX: 1 }}
                      transition={{ delay: 0.16, duration: 0.35, ease: CINEMATIC_EASE }}
                      style={{ transformOrigin: 'left' }}
                      className="h-1.5 w-16 rounded-full bg-white/40"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {[0, 1, 2].map((i) => (
                    <motion.div
                      key={i}
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: 0.14 + i * 0.05, duration: 0.28 }}
                      className="h-8 rounded-md bg-white/[0.08] border border-white/10"
                      style={
                        i === 0
                          ? {
                              background: `linear-gradient(135deg, ${preset.previewAccent}66, transparent)`,
                              borderColor: `${preset.previewAccent}88`,
                            }
                          : undefined
                      }
                    />
                  ))}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Left Sidebar Launcher preview (Ubuntu / Material) */}
      {preset.previewDockPosition === 'left' && (
        <motion.div
          key={`leftdock-${preset.id}`}
          initial={{ opacity: 0, x: -16 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ type: 'spring', stiffness: 360, damping: 26, delay: 0.08 }}
          className="absolute left-2.5 top-1/2 -translate-y-1/2 z-20 flex flex-col gap-1.5 p-1.5 rounded-xl bg-black/58 backdrop-blur-xl border border-white/20"
        >
          {[0, 1, 2, 3].map((i) => (
            <span
              key={i}
              className="w-3.5 h-3.5 rounded-md"
              style={{
                backgroundColor: i === 0 ? preset.previewAccent : 'rgba(255,255,255,0.28)',
              }}
            />
          ))}
        </motion.div>
      )}

      {/* Bottom Dock / Taskbar Preview */}
      {preset.previewDockPosition !== 'left' && preset.previewDockPosition !== 'metro' && (
        <div className="relative z-10 flex justify-center">
          <motion.div
            key={`dock-${preset.id}`}
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ type: 'spring', stiffness: 360, damping: 24, delay: 0.08 }}
            className={`flex items-center gap-1.5 px-3 py-1.5 bg-black/52 backdrop-blur-xl border border-white/20 ${
              preset.previewDockPosition === 'bottom-full' ? 'w-full justify-center rounded-lg' : 'rounded-2xl'
            }`}
          >
            {[0, 1, 2, 3, 4].map((i) => (
              <span
                key={i}
                className="w-3.5 h-3.5 rounded-md"
                style={{
                  backgroundColor: i === 2 ? preset.previewAccent : 'rgba(255,255,255,0.32)',
                }}
              />
            ))}
          </motion.div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Kinetic Per-Character Optical Reveal Text (Step 0 Opening Curtain)
// ---------------------------------------------------------------------------
function OpticalRevealWord({ text, className }: { text: string; className?: string }) {
  const chars = Array.from(text);
  return (
    <motion.span
      key={text}
      initial="hidden"
      animate="visible"
      exit="exit"
      className={`inline-flex flex-wrap justify-center ${className || ''}`}
      aria-label={text}
    >
      {chars.map((char, idx) => (
        <motion.span
          key={`${text}-${idx}`}
          variants={{
            hidden: { opacity: 0, y: 24, scale: 0.88, filter: 'blur(14px)' },
            visible: {
              opacity: 1,
              y: 0,
              scale: 1,
              filter: 'blur(0px)',
              transition: {
                delay: idx * 0.042,
                duration: 0.62,
                ease: CINEMATIC_EASE,
              },
            },
            exit: {
              opacity: 0,
              y: -16,
              scale: 1.05,
              filter: 'blur(10px)',
              transition: {
                delay: idx * 0.018,
                duration: 0.32,
                ease: [0.4, 0, 1, 1],
              },
            },
          }}
          className="inline-block will-change-transform"
        >
          {char === ' ' ? '\u00A0' : char}
        </motion.span>
      ))}
    </motion.span>
  );
}

// ---------------------------------------------------------------------------
// Main InitialSetupWizard Component
// ---------------------------------------------------------------------------
export const InitialSetupWizard: React.FC<InitialSetupWizardProps> = ({
  initialUser,
  initialUiStyle,
  initialDesignEngine,
  initialTheme,
  initialAccent,
  onComplete,
  onCancel,
}) => {
  const { language, setLanguage, liteMode, setLiteMode, devicePerformance } = useOS();
  const isJa = language === 'ja';
  const [selectedLiteMode, setSelectedLiteMode] = useState<boolean>(liteMode);

  const handleChooseLiteMode = useCallback(
    (nextLite: boolean) => {
      setSelectedLiteMode(nextLite);
      setLiteMode(nextLite);
    },
    [setLiteMode]
  );

  const stageRef = useRef<OpticalStageHandle | null>(null);
  const cardRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  // Step 0 = Opening Prism Awakening Curtain, Steps 1..4 = Wizard Flow
  const [step, setStep] = useState<0 | 1 | 2 | 3 | 4>(0);
  const [direction, setDirection] = useState<1 | -1>(1);

  // Step 0 kinetic greeting cycle
  const greetings = isJa
    ? ['こんにちは', 'Hello', 'GlassiumOS 6']
    : ['Hello', 'こんにちは', 'GlassiumOS 6'];
  const [greetingIndex, setGreetingIndex] = useState(0);

  useEffect(() => {
    if (step !== 0) return;
    const timer = window.setInterval(() => {
      setGreetingIndex((prev) => (prev + 1) % 3);
    }, 2350);
    return () => window.clearInterval(timer);
  }, [step]);

  // Step 1 — Account & Email Login states
  const [authTab, setAuthTab] = useState<'email' | 'local'>('email');
  const [emailAction, setEmailAction] = useState<'signup' | 'signin'>('signup');
  const [name, setName] = useState(initialUser?.name || '');
  const [email, setEmail] = useState(initialUser?.email || '');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [avatar, setAvatar] = useState(initialUser?.avatar || '💎');
  // Device-local salted PIN hash status (never read from or synced to Firestore)
  const [existingPinRecord] = useState(() => getStoredSecurityPinRecord());
  // Never restore an existing PIN into the input field; input is only for setting a new device-local PIN
  const [pin, setPin] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [canFallbackLocal, setCanFallbackLocal] = useState(false);
  const [emailVerifiedUid, setEmailVerifiedUid] = useState<string | null>(null);

  // Step 2 — Style Preset Selection
  const defaultPreset =
    OOBE_STYLE_PRESETS.find((p) => p.uiStyle === initialUiStyle) || OOBE_STYLE_PRESETS[0];
  const [selectedPresetId, setSelectedPresetId] = useState<string>(defaultPreset.id);
  const [hoveredPresetId, setHoveredPresetId] = useState<string | null>(null);
  const [morphedPreset, setMorphedPreset] = useState<OobeStylePreset | null>(null);

  // Enable GPU golden micro-particles during OOBE only when Lite Mode is off
  useEffect(() => {
    setOobeGoldenAmbient(!selectedLiteMode);
    return () => setOobeGoldenAmbient(false);
  }, [selectedLiteMode]);

  // Step 3 — Theme & Accent
  const [theme, setTheme] = useState<Theme>(initialTheme);
  const [accentColor, setAccentColor] = useState<AccentColor>(initialAccent);

  // Step 4 — Hyper-Light Ignition Warp
  const [isLaunching, setIsLaunching] = useState(false);

  const selectedPreset =
    OOBE_STYLE_PRESETS.find((p) => p.id === selectedPresetId) || OOBE_STYLE_PRESETS[0];
  const previewPreset =
    OOBE_STYLE_PRESETS.find((p) => p.id === (hoveredPresetId || selectedPresetId)) ||
    selectedPreset;

  // Dynamic Canvas accent color follows step context smoothly (uses .hex safely!)
  const activeAccentObj =
    ACCENT_COLOR_PRESETS.find((a) => a.id === accentColor) || ACCENT_COLOR_PRESETS[0];
  const activeAccentHex = activeAccentObj?.hex || '#38bdf8';
  const activeAccentLabel = isJa
    ? activeAccentObj?.labelJa || 'シアン'
    : activeAccentObj?.label || 'Cyan';

  const canvasAccentHex =
    step === 0
      ? '#ffd875'
      : step === 1
      ? '#6366f1'
      : step === 2
      ? previewPreset.accent
      : activeAccentHex;

  const isMorphed = Boolean(morphedPreset && step >= 2);

  const registerCardRef = useCallback((id: string, el: HTMLButtonElement | null) => {
    cardRefs.current[id] = el;
  }, []);

  // Step 0 -> Step 1 awakening transition
  const handleBeginSetup = (e: React.MouseEvent<HTMLButtonElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    stageRef.current?.triggerPulse(
      (rect.left + rect.width / 2) / Math.max(1, window.innerWidth),
      (rect.top + rect.height / 2) / Math.max(1, window.innerHeight),
      '#38bdf8',
      1.6
    );
    setDirection(1);
    setStep(1);
  };

  // Persist non-secret profile into Firestore if signed in (strict allowlist; never includes PIN/password)
  const syncProfileToCloud = async (uid: string, profile: UserProfile) => {
    try {
      const userRef = doc(db, 'users', uid);
      const safeProfile = buildCloudUserProfilePayload(profile);
      await setDoc(
        userRef,
        {
          profile: safeProfile,
          updatedAt: Date.now(),
        },
        { mergeFields: ['profile', 'updatedAt'] }
      );
    } catch {
      // Cloud sync optional if offline
    }
  };

  // Handle return from signInWithRedirect if popup was blocked
  useEffect(() => {
    let active = true;
    void consumeRedirectSignInResult().then(async (res) => {
      if (!active) return;
      if (res.error) {
        const formatted = formatFirebaseAuthError(res.error, isJa);
        setAuthError(`${formatted.message} (${formatted.code})`);
        setStep((prev) => (prev === 0 ? 1 : prev));
        return;
      }
      if (res.user) {
        const fbUser = res.user;
        const displayName = fbUser.displayName || fbUser.email?.split('@')[0] || 'User';
        const userEmail = fbUser.email || '';
        setName(displayName);
        if (userEmail) setEmail(userEmail);
        setEmailVerifiedUid(fbUser.uid);
        try {
          await ensureUserDocument(fbUser, { name: displayName, avatar, email: userEmail });
        } catch {
          // ignore if offline
        }
        setAuthNotice(
          isJa
            ? `${userEmail || displayName} でサインインしました。`
            : `Signed in as ${userEmail || displayName}.`
        );
        setDirection(1);
        setStep(2);
      }
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isJa]);

  // Google Sign-In handler (popup with automatic redirect fallback + new users/{uid} provisioning)
  const handleGoogleSignIn = async () => {
    setAuthLoading(true);
    setAuthError(null);
    setAuthNotice(null);
    setCanFallbackLocal(false);
    try {
      const res = await signInWithGoogleSmart();
      if (res.redirected) {
        setAuthNotice(
          isJa
            ? 'ポップアップがブロックされたため、リダイレクト方式で Google ログインへ移動します...'
            : 'Popup blocked — redirecting to Google Sign-In...'
        );
        return;
      }
      if (res.user) {
        const fbUser = res.user;
        const displayName =
          fbUser.displayName || fbUser.email?.split('@')[0] || 'User';
        const userEmail = fbUser.email || '';
        setName(displayName);
        if (userEmail) setEmail(userEmail);
        setEmailVerifiedUid(fbUser.uid);
        stageRef.current?.triggerPulse(0.5, 0.42, '#38bdf8', 1.3);

        try {
          const ensured = await ensureUserDocument(fbUser, {
            name: displayName,
            avatar,
            email: userEmail,
          });
          const data = ensured.data as {
            profile?: { name?: string; email?: string; avatar?: string };
            settings?: { theme?: Theme; accentColor?: AccentColor; uiStyle?: UIStyle };
            preferences?: { theme?: Theme; accentColor?: AccentColor; uiStyle?: UIStyle };
          };
          if (!ensured.created) {
            if (data.profile?.name) setName(data.profile.name);
            if (data.profile?.email) setEmail(data.profile.email);
            if (data.profile?.avatar) setAvatar(data.profile.avatar);
            const prefs = data.settings || data.preferences;
            if (prefs?.theme) setTheme(prefs.theme);
            if (prefs?.accentColor) setAccentColor(prefs.accentColor);
            if (prefs?.uiStyle) {
              const matched = OOBE_STYLE_PRESETS.find((p) => p.uiStyle === prefs.uiStyle);
              if (matched) setSelectedPresetId(matched.id);
            }
            setAuthNotice(
              isJa
                ? `${userEmail || displayName} のクラウド設定を復元しました。`
                : `Restored cloud preferences for ${userEmail || displayName}.`
            );
          } else {
            setAuthNotice(
              isJa
                ? `${userEmail || displayName} の新しいクラウドプロフィールを作成しました。`
                : `Created cloud profile for ${userEmail || displayName}.`
            );
          }
        } catch {
          setAuthNotice(
            isJa
              ? `${userEmail || displayName} でサインインしました。`
              : `Signed in as ${userEmail || displayName}.`
          );
        }

        // Advance cleanly to Step 2 so newly signed-in users are never stranded on Step 1
        setDirection(1);
        setStep(2);
      }
    } catch (err: unknown) {
      const formatted = formatFirebaseAuthError(err, isJa);
      setAuthError(`${formatted.message} (${formatted.code})`);
    } finally {
      setAuthLoading(false);
    }
  };

  // Step 1 Next (handles Email Auth or Local validation)
  const handleStep1Continue = async (forceLocalFallback = false) => {
    setAuthError(null);
    setAuthNotice(null);
    setCanFallbackLocal(false);

    const trimmedEmail = email.trim();
    const trimmedName = name.trim();

    if (trimmedEmail && !EMAIL_REGEX.test(trimmedEmail)) {
      setAuthError(
        isJa
          ? '正しいメールアドレスの形式で入力してください（例: you@example.com）。'
          : 'Please enter a valid email address (e.g. you@example.com).'
      );
      return;
    }

    // If Email Auth tab is active and user hasn't already signed in via Google/Email and isn't forcing local fallback
    if (authTab === 'email' && !forceLocalFallback && !emailVerifiedUid) {
      if (!trimmedEmail) {
        setAuthError(
          isJa ? 'メールアドレスを入力してください。' : 'Please enter your email address.'
        );
        return;
      }
      if (password.length < 6) {
        setAuthError(
          isJa
            ? 'パスワードは6文字以上で入力してください。'
            : 'Password must be at least 6 characters.'
        );
        return;
      }

      setAuthLoading(true);
      try {
        const credential =
          emailAction === 'signup'
            ? await createUserWithEmailAndPassword(auth, trimmedEmail, password)
            : await signInWithEmailAndPassword(auth, trimmedEmail, password);

        const uid = credential.user.uid;
        setEmailVerifiedUid(uid);

        const derivedName = trimmedName || trimmedEmail.split('@')[0] || (isJa ? 'ユーザー' : 'User');
        if (!trimmedName) setName(derivedName);

        // Restore existing preferences on sign-in (and scrub any legacy profile.pin/password in Firestore)
        if (emailAction === 'signin') {
          try {
            const snap = await getDoc(doc(db, 'users', uid));
            if (snap.exists()) {
              const data = snap.data() as Record<string, unknown>;
              void scrubLegacyCloudProfileSecrets(uid, data, {
                name: derivedName,
                avatar,
                email: trimmedEmail,
              });
              const prof = data.profile as { name?: string; avatar?: string } | undefined;
              const prefs = (data.settings || data.preferences) as
                | { theme?: Theme; accentColor?: AccentColor }
                | undefined;
              if (prof?.name && !trimmedName) setName(prof.name);
              if (prof?.avatar) setAvatar(prof.avatar);
              if (prefs?.theme) setTheme(prefs.theme);
              if (prefs?.accentColor) setAccentColor(prefs.accentColor);
            }
          } catch {
            // Optional restore
          }
        } else {
          if (pin.trim()) {
            const hashedPin = await hashSecurityPin(pin.trim());
            saveHashedSecurityPinToStorage(hashedPin);
          }
          await syncProfileToCloud(uid, {
            name: derivedName,
            email: trimmedEmail,
            avatar,
            createdAt: Date.now(),
          });
        }

        stageRef.current?.triggerPulse(0.5, 0.5, '#38bdf8', 1.25);
        setDirection(1);
        setStep(2);
        return;
      } catch (err: unknown) {
        const formatted = formatFirebaseAuthError(err, isJa);
        if (formatted.code === 'auth/email-already-in-use') {
          setEmailAction('signin');
          setAuthError(`${formatted.message} (${formatted.code})`);
        } else if (
          formatted.code === 'auth/wrong-password' ||
          formatted.code === 'auth/invalid-credential' ||
          formatted.code === 'auth/user-not-found' ||
          formatted.code === 'auth/weak-password'
        ) {
          setAuthError(`${formatted.message} (${formatted.code})`);
        } else {
          setAuthError(`${formatted.message} (${formatted.code})`);
          setCanFallbackLocal(true);
        }
        return;
      } finally {
        setAuthLoading(false);
      }
    }

    // Local profile (or already authenticated via Google / local fallback)
    if (!trimmedName && !trimmedEmail) {
      setAuthError(
        isJa
          ? '表示名またはメールアドレスを入力してください。'
          : 'Please enter a display name or email address.'
      );
      return;
    }

    if (!trimmedName && trimmedEmail) {
      setName(trimmedEmail.split('@')[0]);
    }

    stageRef.current?.triggerPulse(0.5, 0.5, selectedPreset.accent, 1.1);
    setDirection(1);
    setStep(2);
  };

  // Step 2 -> Step 3: Three.js GLSL Paper-Burn Transition (~4.0s heavy cinematic burn)
  // Outside = departing Old Style, Inside = live newly revealed Step 3 UI, with HDR Bloom & inward golden micro-particles!
  const handleConfirmStyleAndMorph = (e?: React.MouseEvent<HTMLButtonElement>) => {
    const preset = selectedPreset;
    const cardEl = cardRefs.current[preset.id];
    const cardRect = cardEl
      ? cardEl.getBoundingClientRect()
      : new DOMRect(window.innerWidth * 0.34, window.innerHeight * 0.45, 220, 108);

    // Capture exact pressed button origin (or button center on keyboard activation)
    let originX = cardRect.left + cardRect.width / 2;
    let originY = cardRect.top + cardRect.height / 2;
    if (e) {
      if (e.clientX > 0 || e.clientY > 0) {
        originX = e.clientX;
        originY = e.clientY;
      } else {
        const btnRect = e.currentTarget.getBoundingClientRect();
        originX = btnRect.left + btnRect.width / 2;
        originY = btnRect.top + btnRect.height / 2;
      }
    }

    const prevStyleId = morphedPreset ? morphedPreset.id : 'obsidian';
    let transitioned = false;
    const commitStep3 = () => {
      if (transitioned) return;
      transitioned = true;
      setMorphedPreset(preset);
      setDirection(1);
      setStep(3);
    };

    triggerLiquidGlassWave({
      originX,
      originY,
      oldStyleId: prevStyleId,
      newStyleId: preset.id,
      colorHex: preset.accent,
      secondaryHex: '#f7d57e',
      durationMs: 4000,
      intensity: 1.35,
      onSweepMidpoint: commitStep3,
      onComplete: commitStep3,
    });

    // Safety fallback timer so reduced-motion or background tabs never stall
    window.setTimeout(commitStep3, 180);
  };

  // Step 4 -> Hyper-Light Ignition Warp into Desktop's Switch 2 staged boot!
  const handleFinish = async () => {
    if (isLaunching) return;
    setIsLaunching(true);
    stageRef.current?.triggerPulse(0.5, 0.5, activeAccentHex, 2.0);

    const preset = morphedPreset || selectedPreset;
    const trimmedEmail = email.trim() || undefined;
    const finalName =
      name.trim() ||
      (trimmedEmail ? trimmedEmail.split('@')[0] : '') ||
      (isJa ? 'ユーザー' : 'User');

    // Request persistent browser storage once during initial setup (non-blocking)
    void requestPersistentStorage();

    // Persist Glassium 6 Material / Glass mode config cleanly with Ruby flagship default
    const prevBeta = loadGlassium6BetaConfig();
    saveGlassium6BetaConfig({
      ...prevBeta,
      betaEnabled: preset.uiStyle === 'glasispect2-material',
      uiDesignStyle:
        preset.uiStyle === 'glasispect2-material' ? 'glasispect-material' : 'glass-ui',
      activeMaterial:
        preset.uiStyle === 'glasispect2-material'
          ? prevBeta.activeMaterial || 'ruby'
          : prevBeta.activeMaterial,
      barPosition: preset.uiStyle === 'glasispect2-material' ? 'bottom' : prevBeta.barPosition,
    });

    // Persist Security PIN strictly as a device-local salted hash (never synced to Firestore)
    if (pin.trim()) {
      const hashedPin = await hashSecurityPin(pin.trim());
      saveHashedSecurityPinToStorage(hashedPin);
    } else if (existingPinRecord) {
      saveHashedSecurityPinToStorage(existingPinRecord);
    }

    const userProfile: UserProfile = {
      name: finalName,
      email: trimmedEmail,
      avatar,
      createdAt: initialUser?.createdAt || Date.now(),
    };

    if (emailVerifiedUid) {
      void syncProfileToCloud(emailVerifiedUid, userProfile);
    }

    // Hand off to Desktop staged boot (instant in Lite Mode)
    window.setTimeout(() => {
      onComplete({
        user: userProfile,
        uiStyle: preset.uiStyle,
        designEngine: preset.designEngine || initialDesignEngine,
        shellMode: preset.shellMode,
        theme,
        accentColor,
        liteMode: selectedLiteMode,
      });
    }, selectedLiteMode ? 120 : 680);
  };

  const stepLabels = isJa
    ? ['アカウント', 'UIスタイル', 'テーマ', '完了']
    : ['Account', 'UI Style', 'Theme', 'Ready'];

  const shellBackground = isMorphed && morphedPreset ? morphedPreset.morphShellBg : '#000000';
  const shellFrameClass =
    isMorphed && morphedPreset
      ? morphedPreset.morphFrameClass
      : 'bg-[#08090d]/92 backdrop-blur-2xl border border-white/14 shadow-[0_32px_90px_rgba(0,0,0,0.92)]';
  const shellRadius = isMorphed && morphedPreset ? morphedPreset.morphRadius : '24px';
  const shellFont = isMorphed && morphedPreset?.morphFontFamily ? morphedPreset.morphFontFamily : undefined;

  return (
    <div
      style={{
        background: shellBackground,
        fontFamily: shellFont,
      }}
      className="fixed inset-0 z-[99998] flex items-center justify-center p-3 sm:p-6 overflow-hidden transition-all duration-700 select-none bg-black"
    >
      {/* 60fps Atmospheric Backdrop & Step 4 Warp Stage Canvas (skipped in Lite Mode) */}
      {!selectedLiteMode && (
        <OobeOpticalStageCanvas
          ref={stageRef}
          accentHex={canvasAccentHex}
          warpActive={isLaunching}
          intensity={step === 0 ? 1.0 : isMorphed ? 1.05 : 0.82}
        />
      )}

      {/* Hyper-Light Ignition Lens Flash Overlay (Step 4 Launch) */}
      <AnimatePresence>
        {isLaunching && (
          <motion.div
            key="hyper-ignition-flash"
            initial={{ opacity: 0 }}
            animate={{ opacity: [0, 0.25, 0.95] }}
            transition={{ duration: 0.68, ease: [0.32, 0, 0.67, 0] }}
            className="pointer-events-none fixed inset-0 z-[999999] flex items-center justify-center"
          >
            <motion.div
              initial={{ scale: 0.2, opacity: 0.8 }}
              animate={{ scale: 4.5, opacity: 1 }}
              transition={{ duration: 0.66, ease: [0.22, 1, 0.36, 1] }}
              style={{
                background: `radial-gradient(circle, rgba(255,253,240,0.98) 0%, ${activeAccentHex}cc 35%, rgba(0,0,0,0.96) 76%)`,
              }}
              className="w-[42vmin] h-[42vmin] rounded-full blur-2xl"
            />
          </motion.div>
        )}
      </AnimatePresence>

      {/* ==================================================================== */}
      {/* STEP 0: OPENING "こんにちは / Hello" PRISM AWAKENING CURTAIN         */}
      {/* ==================================================================== */}
      <AnimatePresence mode="wait">
        {step === 0 ? (
          <motion.div
            key="oobe-step-0"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, scale: 1.07, filter: 'blur(18px)' }}
            transition={{ duration: 0.6, ease: CINEMATIC_EASE }}
            className="relative z-10 w-full max-w-2xl flex flex-col items-center justify-center text-center px-6 py-10"
          >
            {/* Top-right discreet language switcher & optional close button */}
            <div className="fixed top-5 right-5 sm:top-7 sm:right-8 flex items-center gap-2">
              <div className="flex items-center gap-1 rounded-xl bg-white/[0.06] border border-white/12 p-1 backdrop-blur-xl">
                <button
                  type="button"
                  onClick={() => setLanguage('ja')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                    isJa ? 'bg-white text-slate-950 shadow' : 'text-white/65 hover:text-white'
                  }`}
                >
                  日本語
                </button>
                <button
                  type="button"
                  onClick={() => setLanguage('en')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                    !isJa ? 'bg-white text-slate-950 shadow' : 'text-white/65 hover:text-white'
                  }`}
                >
                  English
                </button>
              </div>
              {onCancel && (
                <button
                  type="button"
                  onClick={onCancel}
                  aria-label={isJa ? '閉じる' : 'Close'}
                  className="w-9 h-9 rounded-xl bg-white/[0.08] hover:bg-white/[0.16] border border-white/15 text-white/80 hover:text-white flex items-center justify-center backdrop-blur-xl transition cursor-pointer"
                >
                  <Icon name="X" size={16} fluent={false} />
                </button>
              )}
            </div>

            {/* Floating Crystalline Emblem with Counter-Rotating Prismatic Halo */}
            <motion.div
              initial={{ opacity: 0, scale: 0.72, y: 24 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ duration: 0.9, ease: CINEMATIC_EASE }}
              className="relative mb-9 flex items-center justify-center"
            >
              {/* Soft optical bloom */}
              <div
                aria-hidden="true"
                className="absolute w-44 h-44 rounded-full bg-gradient-to-tr from-sky-500/30 via-indigo-400/20 to-pink-500/30 blur-3xl"
              />
              {/* Outer orbital prism ring */}
              <motion.div
                animate={{ rotate: 360 }}
                transition={{ duration: 18, repeat: Infinity, ease: 'linear' }}
                className="absolute w-32 h-32 rounded-full border border-white/15"
                style={{
                  background:
                    'conic-gradient(from 0deg, rgba(56,189,248,0.45), transparent 35%, rgba(244,114,182,0.4), transparent 72%, rgba(56,189,248,0.45))',
                  WebkitMask: 'radial-gradient(farthest-side, transparent calc(100% - 1.5px), #000 calc(100% - 1px))',
                  mask: 'radial-gradient(farthest-side, transparent calc(100% - 1.5px), #000 calc(100% - 1px))',
                }}
              />
              {/* Inner counter-rotating ring */}
              <motion.div
                animate={{ rotate: -360 }}
                transition={{ duration: 24, repeat: Infinity, ease: 'linear' }}
                className="absolute w-24 h-24 rounded-full border border-white/12"
              />
              {/* Crystalline Emblem Core */}
              <motion.div
                animate={{ y: [0, -5, 0] }}
                transition={{ duration: 4.2, repeat: Infinity, ease: 'easeInOut' }}
                className="relative w-20 h-20 rounded-[24px] bg-gradient-to-br from-white/18 via-white/6 to-white/[0.02] border border-white/30 backdrop-blur-2xl shadow-[0_20px_60px_rgba(56,189,248,0.32),inset_0_1px_0_rgba(255,255,255,0.65)] flex items-center justify-center overflow-hidden"
              >
                {/* Specular diagonal sweep */}
                <motion.div
                  animate={{ x: ['-140%', '220%'] }}
                  transition={{ duration: 3.4, repeat: Infinity, repeatDelay: 1.8, ease: 'easeInOut' }}
                  className="pointer-events-none absolute inset-y-0 w-10 -skew-x-25 bg-gradient-to-r from-transparent via-white/35 to-transparent"
                />
                <AppLogo size={42} />
              </motion.div>
            </motion.div>

            {/* Kinetic Multi-Language Optical Greeting */}
            <div className="h-[72px] sm:h-[88px] flex items-center justify-center overflow-visible">
              <AnimatePresence mode="wait">
                <OpticalRevealWord
                  key={greetings[greetingIndex]}
                  text={greetings[greetingIndex]}
                  className="text-4xl sm:text-6xl font-bold tracking-tight bg-gradient-to-b from-white via-white to-sky-200/80 bg-clip-text text-transparent drop-shadow-[0_10px_30px_rgba(56,189,248,0.22)]"
                />
              </AnimatePresence>
            </div>

            {/* Clean Subtitle */}
            <motion.p
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.35, duration: 0.7, ease: CINEMATIC_EASE }}
              className="mt-3 text-sm sm:text-base text-white/65 max-w-lg leading-relaxed"
            >
              {isJa ? (
                <>
                  光と質感が溶け合う、あなただけの GlassiumOS 6 を
                  <span className="whitespace-nowrap">数ステップ</span>で構築します。
                </>
              ) : (
                'Craft your personal GlassiumOS 6 workspace with optical depth and tactile precision.'
              )}
            </motion.p>

            {/* Performance Mode Selection (Suggested when low-spec, never forced) */}
            <div className="mt-7 w-full max-w-md rounded-2xl border border-white/15 bg-slate-950/75 p-3.5 text-left">
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="text-[11px] font-bold tracking-wide text-white/90">
                  {isJa ? '描画・パフォーマンスモード' : 'Performance & Visual Mode'}
                </span>
                <span
                  className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${
                    devicePerformance.recommendLite
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/35'
                      : 'bg-sky-500/20 text-sky-200 border border-sky-400/30'
                  }`}
                >
                  {devicePerformance.recommendLite
                    ? isJa
                      ? 'Liteモード推奨'
                      : 'Lite Recommended'
                    : isJa
                    ? '通常モード対応'
                    : 'Standard Ready'}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => handleChooseLiteMode(false)}
                  className={`rounded-xl border px-3 py-2 text-left transition cursor-pointer ${
                    !selectedLiteMode
                      ? 'border-sky-400 bg-sky-500/20 text-white'
                      : 'border-white/12 bg-white/[0.04] text-white/75 hover:bg-white/[0.08]'
                  }`}
                >
                  <div className="text-xs font-bold">
                    {isJa ? '通常モード' : 'Standard'}
                  </div>
                  <div className="text-[10px] text-white/65 mt-0.5">
                    {isJa ? 'ブラー・WebGL・フル演出' : 'Full blur, shaders & motion'}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => handleChooseLiteMode(true)}
                  className={`rounded-xl border px-3 py-2 text-left transition cursor-pointer ${
                    selectedLiteMode
                      ? 'border-emerald-400 bg-emerald-500/20 text-white'
                      : 'border-white/12 bg-white/[0.04] text-white/75 hover:bg-white/[0.08]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 text-xs font-bold">
                    <span>{isJa ? 'Liteモード' : 'Lite Mode'}</span>
                    {devicePerformance.recommendLite && (
                      <span className="text-[9px] font-bold text-emerald-300">
                        {isJa ? '推奨' : 'Rec'}
                      </span>
                    )}
                  </div>
                  <div className="text-[10px] text-white/65 mt-0.5">
                    {isJa ? '機能そのまま・低負荷＆省電力' : 'Same features, low GPU load'}
                  </div>
                </button>
              </div>
              <p className="mt-2 text-[10.5px] leading-relaxed text-white/60">
                {isJa ? devicePerformance.summaryJa : devicePerformance.summaryEn}
              </p>
            </div>

            {/* Tactile Primary Awakening CTA */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.55, duration: 0.7, ease: CINEMATIC_EASE }}
              className="mt-7"
            >
              <motion.button
                type="button"
                onClick={handleBeginSetup}
                whileHover={selectedLiteMode ? undefined : { scale: 1.035 }}
                whileTap={selectedLiteMode ? undefined : { scale: 0.97 }}
                className="group relative overflow-hidden inline-flex items-center gap-3 px-9 py-4 rounded-2xl bg-white text-slate-950 font-bold text-sm sm:text-base shadow-[0_0_50px_rgba(56,189,248,0.35),0_16px_36px_rgba(0,0,0,0.65)] transition-shadow hover:shadow-[0_0_68px_rgba(56,189,248,0.55),0_20px_42px_rgba(0,0,0,0.75)]"
              >
                <span className="pointer-events-none absolute inset-0 -translate-x-full group-hover:translate-x-full transition-transform duration-700 bg-gradient-to-r from-transparent via-sky-300/40 to-transparent" />
                <span className="relative z-10">
                  {isJa ? 'セットアップを開始' : 'Begin Setup'}
                </span>
                <span className="relative z-10 w-6 h-6 rounded-full bg-slate-950/10 flex items-center justify-center transition-transform duration-300 group-hover:translate-x-1">
                  <Icon name="chevronRight" size={15} />
                </span>
              </motion.button>
            </motion.div>
          </motion.div>
        ) : (
          /* ================================================================== */
          /* STEPS 1..4: MAIN CINEMATIC OOBE WIZARD CONTAINER                   */
          /* ================================================================== */
          <motion.div
            key="oobe-wizard-shell"
            initial={{ opacity: 0, scale: 0.92, y: 24, filter: 'blur(12px)' }}
            animate={
              isLaunching
                ? { opacity: 0, scale: 0.9, filter: 'blur(18px)' }
                : { opacity: 1, scale: 1, y: 0, filter: 'blur(0px)' }
            }
            transition={{ duration: 0.56, ease: CINEMATIC_EASE }}
            style={{ borderRadius: shellRadius }}
            className={`relative z-10 w-full max-w-[960px] h-[min(90vh,700px)] flex flex-col overflow-hidden transition-all duration-700 ${shellFrameClass}`}
          >
            {/* Top Header */}
            <div className="shrink-0 px-6 sm:px-8 pt-5 pb-4 flex items-center justify-between gap-4 border-b border-white/10">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center shrink-0">
                  <AppLogo size={22} />
                </div>
                <div className="min-w-0">
                  <h1 className="text-sm sm:text-base font-bold text-white tracking-tight truncate">
                    GlassiumOS 6
                  </h1>
                  <p className="text-[11px] text-white/55 truncate">
                    {isJa ? '初回セットアップ' : 'Initial Setup'}
                  </p>
                </div>
              </div>

              {/* Fluid Stepper Indicator with Layout Spring */}
              <div className="hidden md:flex items-center gap-1.5">
                {stepLabels.map((label, idx) => {
                  const s = (idx + 1) as 1 | 2 | 3 | 4;
                  const active = step === s;
                  const done = step > s;
                  return (
                    <div key={label} className="flex items-center gap-1.5">
                      <div
                        className={`relative flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-medium transition-colors duration-300 ${
                          active
                            ? 'text-white'
                            : done
                            ? 'text-sky-300'
                            : 'text-white/40'
                        }`}
                      >
                        {active && (
                          <motion.span
                            layoutId="oobe-active-step-bg"
                            transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                            className="absolute inset-0 rounded-xl bg-white/14 border border-white/25"
                          />
                        )}
                        <span className="relative z-10 w-4 h-4 rounded-full flex items-center justify-center text-[10px] font-bold bg-white/12">
                          {done ? <Icon name="check" size={10} /> : s}
                        </span>
                        <span className="relative z-10">{label}</span>
                      </div>
                      {idx < stepLabels.length - 1 && (
                        <div className="w-4 h-[1.5px] rounded-full bg-white/12 overflow-hidden">
                          <motion.div
                            initial={false}
                            animate={{ scaleX: done ? 1 : 0 }}
                            transition={{ duration: 0.38, ease: CINEMATIC_EASE }}
                            style={{ transformOrigin: 'left' }}
                            className="h-full w-full bg-sky-400"
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Language Switcher & Optional Close */}
              <div className="flex items-center gap-2 shrink-0">
                <div className="flex items-center gap-1 rounded-xl bg-white/[0.06] border border-white/12 p-0.5">
                  <button
                    type="button"
                    onClick={() => setLanguage('ja')}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-all ${
                      isJa ? 'bg-white text-slate-950 font-semibold' : 'text-white/65 hover:text-white'
                    }`}
                  >
                    日本語
                  </button>
                  <button
                    type="button"
                    onClick={() => setLanguage('en')}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-all ${
                      !isJa ? 'bg-white text-slate-950 font-semibold' : 'text-white/65 hover:text-white'
                    }`}
                  >
                    EN
                  </button>
                </div>
                {onCancel && (
                  <button
                    type="button"
                    onClick={onCancel}
                    aria-label={isJa ? '閉じる' : 'Close'}
                    className="w-8 h-8 rounded-xl bg-white/[0.07] hover:bg-white/[0.16] border border-white/12 text-white/75 hover:text-white flex items-center justify-center transition cursor-pointer"
                  >
                    <Icon name="X" size={14} fluent={false} />
                  </button>
                )}
              </div>
            </div>

            {/* Body Content */}
            <div className="flex-1 min-h-0 overflow-hidden px-6 sm:px-8 py-5 flex flex-col">
              <AnimatePresence mode="wait" custom={direction}>
                {/* ========================================================== */}
                {/* STEP 1: ACCOUNT & EMAIL LOGIN                              */}
                {/* ========================================================== */}
                {step === 1 && (
                  <motion.div
                    key="step-1"
                    custom={direction}
                    initial={{ opacity: 0, x: direction * 34, filter: 'blur(8px)' }}
                    animate={{ opacity: 1, x: 0, filter: 'blur(0px)' }}
                    exit={{ opacity: 0, x: direction * -34, filter: 'blur(8px)' }}
                    transition={{ duration: 0.42, ease: CINEMATIC_EASE }}
                    className="flex-1 min-h-0 overflow-y-auto pr-1 custom-scrollbar"
                  >
                    <div className="max-w-xl mx-auto space-y-4 pb-2">
                      <div className="text-center space-y-1">
                        <h2 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
                          {isJa ? 'アカウントをセットアップ' : 'Set up your account'}
                        </h2>
                        <p className="text-xs sm:text-sm text-white/60">
                          {isJa
                            ? 'メールアドレスでのログイン・登録、Google、またはローカル作成から選べます。'
                            : 'Sign in or register with your email, Google, or create a local profile.'}
                        </p>
                      </div>

                      {/* Segmented Mode Switch: Email Account vs Local Profile */}
                      <div className="grid grid-cols-2 p-1 rounded-2xl bg-white/[0.06] border border-white/12">
                        {(
                          [
                            {
                              id: 'email',
                              label: isJa ? 'メールでログイン・登録' : 'Email Account',
                              icon: 'mail',
                            },
                            {
                              id: 'local',
                              label: isJa ? 'ローカル作成' : 'Local Profile',
                              icon: 'user',
                            },
                          ] as const
                        ).map((tab) => {
                          const active = authTab === tab.id;
                          return (
                            <button
                              key={tab.id}
                              type="button"
                              onClick={() => {
                                setAuthTab(tab.id);
                                setAuthError(null);
                                setCanFallbackLocal(false);
                              }}
                              className={`relative py-2.5 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition-colors ${
                                active ? 'text-slate-950' : 'text-white/70 hover:text-white'
                              }`}
                            >
                              {active && (
                                <motion.span
                                  layoutId="oobe-auth-tab"
                                  transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                                  className="absolute inset-0 rounded-xl bg-white shadow"
                                />
                              )}
                              <span className="relative z-10 flex items-center gap-1.5">
                                <Icon name={tab.icon} size={14} />
                                {tab.label}
                              </span>
                            </button>
                          );
                        })}
                      </div>

                      {/* Email Sub-mode toggle (Sign Up vs Sign In) */}
                      {authTab === 'email' && !emailVerifiedUid && (
                        <div className="flex items-center justify-center gap-2 text-xs">
                          <button
                            type="button"
                            onClick={() => {
                              setEmailAction('signup');
                              setAuthError(null);
                            }}
                            className={`px-3.5 py-1.5 rounded-lg border transition-all ${
                              emailAction === 'signup'
                                ? 'border-sky-400/70 bg-sky-500/15 text-sky-200 font-semibold'
                                : 'border-white/10 bg-white/[0.03] text-white/55 hover:text-white'
                            }`}
                          >
                            {isJa ? '新規アカウント登録' : 'Create Account'}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEmailAction('signin');
                              setAuthError(null);
                            }}
                            className={`px-3.5 py-1.5 rounded-lg border transition-all ${
                              emailAction === 'signin'
                                ? 'border-sky-400/70 bg-sky-500/15 text-sky-200 font-semibold'
                                : 'border-white/10 bg-white/[0.03] text-white/55 hover:text-white'
                            }`}
                          >
                            {isJa ? '既存アカウントでログイン' : 'Sign In'}
                          </button>
                        </div>
                      )}

                      {authTab === 'local' && !emailVerifiedUid && (
                        <div className="px-3.5 py-2 rounded-xl bg-amber-500/10 border border-amber-400/25 text-[11px] text-amber-200/90 leading-relaxed">
                          {isJa
                            ? 'ローカルプロフィールはオフラインですぐ使えますが、Glassium Chat やクラウド同期には Google / メールでのログインが必要です。'
                            : 'Local profiles work offline right away, but cloud features like Glassium Chat require signing in with Google or Email.'}
                        </div>
                      )}

                      {/* Google Quick Sign-In */}
                      <button
                        type="button"
                        onClick={handleGoogleSignIn}
                        disabled={authLoading}
                        className="w-full py-2.5 px-4 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/15 text-white font-semibold text-xs sm:text-sm flex items-center justify-center gap-2.5 transition-all active:scale-[0.99] disabled:opacity-60"
                      >
                        <Icon name="globe" size={16} />
                        {authLoading
                          ? isJa
                            ? '認証中...'
                            : 'Authenticating...'
                          : isJa
                          ? 'Google アカウントで続行'
                          : 'Continue with Google'}
                      </button>

                      {/* Status / Error Banner */}
                      <AnimatePresence>
                        {authNotice && (
                          <motion.div
                            initial={{ opacity: 0, y: -6 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -6 }}
                            className="px-3.5 py-2.5 rounded-xl bg-emerald-500/15 border border-emerald-400/35 text-xs text-emerald-200 flex items-center gap-2"
                          >
                            <Icon name="check" size={14} />
                            <span>{authNotice}</span>
                          </motion.div>
                        )}
                        {authError && (
                          <motion.div
                            initial={{ opacity: 0, y: -6 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -6 }}
                            className="px-3.5 py-2.5 rounded-xl bg-rose-500/15 border border-rose-400/35 text-xs text-rose-200 space-y-2"
                          >
                            <p>{authError}</p>
                            {canFallbackLocal && (
                              <button
                                type="button"
                                onClick={() => void handleStep1Continue(true)}
                                className="px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white font-semibold transition-colors"
                              >
                                {isJa
                                  ? 'このメールアドレスのままローカルで続行'
                                  : 'Continue locally with this email'}
                              </button>
                            )}
                          </motion.div>
                        )}
                      </AnimatePresence>

                      {/* Input Grid: Email + Password (when email mode) + Display Name + PIN */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                        {/* Email Field */}
                        <div className="space-y-1.5">
                          <label className="text-[11px] font-medium text-white/75 flex items-center justify-between">
                            <span>{isJa ? 'メールアドレス' : 'Email Address'}</span>
                            {authTab === 'local' && (
                              <span className="text-[10px] text-white/40">
                                {isJa ? '任意' : 'Optional'}
                              </span>
                            )}
                          </label>
                          <div className="relative">
                            <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-white/45">
                              <Icon name="mail" size={14} />
                            </span>
                            <input
                              type="email"
                              value={email}
                              onChange={(e) => {
                                setEmail(e.target.value);
                                setAuthError(null);
                              }}
                              placeholder="name@example.com"
                              autoComplete="email"
                              className="w-full pl-9 pr-3.5 py-2.5 rounded-xl bg-white/[0.06] border border-white/15 text-sm text-white placeholder-white/30 focus:outline-none focus:border-sky-400 focus:bg-white/[0.09] transition-all"
                            />
                          </div>
                        </div>

                        {/* Password Field (in Email Auth mode) OR Display Name (in Local mode) */}
                        {authTab === 'email' && !emailVerifiedUid ? (
                          <div className="space-y-1.5">
                            <label className="text-[11px] font-medium text-white/75 block">
                              {isJa ? 'パスワード（6文字以上）' : 'Password (6+ chars)'}
                            </label>
                            <div className="relative">
                              <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-white/45">
                                <Icon name="lock" size={14} />
                              </span>
                              <input
                                type={showPassword ? 'text' : 'password'}
                                value={password}
                                onChange={(e) => {
                                  setPassword(e.target.value);
                                  setAuthError(null);
                                }}
                                placeholder="••••••••"
                                autoComplete={emailAction === 'signup' ? 'new-password' : 'current-password'}
                                className="w-full pl-9 pr-10 py-2.5 rounded-xl bg-white/[0.06] border border-white/15 text-sm text-white placeholder-white/30 focus:outline-none focus:border-sky-400 focus:bg-white/[0.09] transition-all"
                              />
                              <button
                                type="button"
                                onClick={() => setShowPassword((v) => !v)}
                                aria-label={showPassword ? 'Hide password' : 'Show password'}
                                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-white/45 hover:text-white/80"
                              >
                                <Icon name={showPassword ? 'eyeOff' : 'eye'} size={14} />
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="space-y-1.5">
                            <label className="text-[11px] font-medium text-white/75 block">
                              {isJa ? '表示名' : 'Display Name'}
                            </label>
                            <input
                              type="text"
                              value={name}
                              onChange={(e) => setName(e.target.value)}
                              placeholder={isJa ? '例: Taro' : 'e.g. Alex'}
                              maxLength={28}
                              className="w-full px-3.5 py-2.5 rounded-xl bg-white/[0.06] border border-white/15 text-sm text-white placeholder-white/30 focus:outline-none focus:border-sky-400 focus:bg-white/[0.09] transition-all"
                            />
                          </div>
                        )}

                        {/* Display Name when Email Auth mode is active */}
                        {authTab === 'email' && !emailVerifiedUid && (
                          <div className="space-y-1.5">
                            <label className="text-[11px] font-medium text-white/75 flex items-center justify-between">
                              <span>{isJa ? '表示名' : 'Display Name'}</span>
                              <span className="text-[10px] text-white/40">
                                {isJa ? '省略可' : 'Optional'}
                              </span>
                            </label>
                            <input
                              type="text"
                              value={name}
                              onChange={(e) => setName(e.target.value)}
                              placeholder={isJa ? '例: Taro' : 'e.g. Alex'}
                              maxLength={28}
                              className="w-full px-3.5 py-2.5 rounded-xl bg-white/[0.06] border border-white/15 text-sm text-white placeholder-white/30 focus:outline-none focus:border-sky-400 focus:bg-white/[0.09] transition-all"
                            />
                          </div>
                        )}

                        {/* Optional 4-digit Lock Screen PIN */}
                        <div className="space-y-1.5">
                          <label className="text-[11px] font-medium text-white/75 flex items-center justify-between">
                            <span>{isJa ? 'ロック画面 PIN' : 'Lock Screen PIN'}</span>
                            <span className="text-[10px] text-white/40">
                              {isJa ? '任意・4桁' : 'Optional · 4 digits'}
                            </span>
                          </label>
                          <input
                            type="password"
                            inputMode="numeric"
                            maxLength={4}
                            value={pin}
                            onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                            placeholder="••••"
                            className="w-full px-3.5 py-2.5 rounded-xl bg-white/[0.06] border border-white/15 text-sm text-white placeholder-white/30 tracking-[0.45em] focus:outline-none focus:border-sky-400 focus:bg-white/[0.09] transition-all"
                          />
                        </div>
                      </div>

                      {/* Avatar Picker */}
                      <div className="space-y-1.5">
                        <label className="text-[11px] font-medium text-white/75 block">
                          {isJa ? 'アバターアイコン' : 'Profile Avatar'}
                        </label>
                        <div className="flex flex-wrap gap-2">
                          {AVATAR_CHOICES.map((emoji) => (
                            <motion.button
                              key={emoji}
                              type="button"
                              whileHover={{ scale: 1.08 }}
                              whileTap={{ scale: 0.94 }}
                              onClick={() => setAvatar(emoji)}
                              className={`w-10 h-10 rounded-xl text-lg flex items-center justify-center transition-colors ${
                                avatar === emoji
                                  ? 'bg-sky-500/30 border-2 border-sky-400 shadow-[0_0_20px_rgba(56,189,248,0.35)]'
                                  : 'bg-white/[0.05] border border-white/10 hover:bg-white/12'
                              }`}
                            >
                              {emoji}
                            </motion.button>
                          ))}
                        </div>
                      </div>
                    </div>
                  </motion.div>
                )}

                {/* ========================================================== */}
                {/* STEP 2: 3D TILT ICONIC UI CARDS + LIVE MINIATURE PREVIEW   */}
                {/* ========================================================== */}
                {step === 2 && (
                  <motion.div
                    key="step-2"
                    custom={direction}
                    initial={{ opacity: 0, x: direction * 34, filter: 'blur(8px)' }}
                    animate={{ opacity: 1, x: 0, filter: 'blur(0px)' }}
                    exit={{ opacity: 0, scale: 0.96, filter: 'blur(10px)' }}
                    transition={{ duration: 0.42, ease: CINEMATIC_EASE }}
                    className="flex-1 min-h-0 flex flex-col gap-3"
                  >
                    <div className="shrink-0 flex flex-wrap items-end justify-between gap-2">
                      <div>
                        <h2 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
                          {isJa ? 'UIスタイルを選択' : 'Choose your UI style'}
                        </h2>
                        <p className="text-xs text-white/60 mt-0.5">
                          {isJa
                            ? 'カードに触れると右側でリアルタイムプレビュー。決定すると画面全体がそのUIへ溶け込み変身します。'
                            : 'Hover any card for a live miniature preview. Confirm to dissolve and morph the entire workspace.'}
                        </p>
                      </div>
                    </div>

                    {/* Split View: Dedicated Scrollable 3D Tilt Cards + Live Miniature Preview */}
                    <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[1.28fr_0.92fr] gap-4 overflow-hidden">
                      {/* Left: Scrollable Textured Card Grid */}
                      <div className="relative min-h-0 flex flex-col overflow-hidden">
                        <div className="flex-1 min-h-0 overflow-y-auto pr-2 pb-10 custom-scrollbar">
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-1">
                            {OOBE_STYLE_PRESETS.map((preset) => (
                              <TiltStyleCard
                                key={preset.id}
                                preset={preset}
                                isSelected={selectedPresetId === preset.id}
                                isJa={isJa}
                                registerRef={registerCardRef}
                                onHover={(p) => {
                                  setHoveredPresetId(p.id);
                                }}
                                onSelect={(p, _rect, ox, oy) => {
                                  const prevStyleId = morphedPreset ? morphedPreset.id : 'obsidian';
                                  let committed = false;
                                  const commitCardStyle = () => {
                                    if (committed) return;
                                    committed = true;
                                    setSelectedPresetId(p.id);
                                    setHoveredPresetId(p.id);
                                    setMorphedPreset(p);
                                  };
                                  triggerLiquidGlassWave({
                                    originX: ox,
                                    originY: oy,
                                    oldStyleId: prevStyleId,
                                    newStyleId: p.id,
                                    colorHex: p.accent,
                                    secondaryHex: '#f7d57e',
                                    durationMs: 4000,
                                    intensity: 1.3,
                                    onSweepMidpoint: commitCardStyle,
                                    onComplete: commitCardStyle,
                                  });
                                  window.setTimeout(commitCardStyle, 140);
                                }}
                              />
                            ))}
                          </div>
                        </div>
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-slate-950/90 via-slate-950/40 to-transparent flex items-end justify-center pb-0.5"
                        >
                          <span className="text-[10px] font-medium text-white/65 tracking-wide">
                            {isJa ? '↓ 下にスクロールして他のスタイルを表示' : '↓ Scroll for more styles'}
                          </span>
                        </div>
                      </div>

                      {/* Right: Live Rack-Focus Miniature Preview */}
                      <div className="hidden lg:flex flex-col min-h-0 gap-2.5">
                        <div className="flex items-center justify-between text-[11px] text-white/60 px-1">
                          <span>{isJa ? 'ライブミニチュアプレビュー' : 'Live Miniature Preview'}</span>
                          <span className="font-semibold text-white">{previewPreset.name}</span>
                        </div>
                        <div className="flex-1 min-h-0">
                          <MiniatureDesktopPreview preset={previewPreset} isJa={isJa} />
                        </div>
                        <div className="px-3.5 py-2.5 rounded-xl bg-white/[0.05] border border-white/12 text-[11px] text-white/75 flex items-center justify-between gap-2">
                          <span className="truncate">
                            {isJa ? previewPreset.taglineJa : previewPreset.taglineEn}
                          </span>
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: previewPreset.accent }}
                          />
                        </div>
                      </div>
                    </div>
                  </motion.div>
                )}

                {/* ========================================================== */}
                {/* STEP 3: MORPHED THEME & ACCENT STUDIO                      */}
                {/* ========================================================== */}
                {step === 3 && (
                  <motion.div
                    key="step-3"
                    custom={direction}
                    initial={{ opacity: 0, scale: 0.94, filter: 'blur(12px)' }}
                    animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
                    exit={{ opacity: 0, x: direction * -34, filter: 'blur(8px)' }}
                    transition={{ duration: 0.5, ease: CINEMATIC_EASE }}
                    className="flex-1 min-h-0 overflow-y-auto pr-1 custom-scrollbar"
                  >
                    <div className="max-w-2xl mx-auto space-y-6 pb-2">
                      <div className="space-y-1">
                        <p className="text-xs font-semibold text-sky-300 tracking-wide">
                          {selectedPreset.name}
                        </p>
                        <h2 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
                          {isJa ? '外観とアクセントカラー' : 'Appearance & Accent Color'}
                        </h2>
                        <p className="text-xs sm:text-sm text-white/65">
                          {isJa
                            ? '選んだスタイルに調和する明暗テーマと光の色調を設定します。'
                            : 'Tune the lighting theme and accent color to match your new workspace.'}
                        </p>
                      </div>

                      {/* Dark / Light Mode Cards */}
                      <div className="grid grid-cols-2 gap-4">
                        {(
                          [
                            {
                              id: 'dark',
                              title: isJa ? 'ダークモード' : 'Dark Mode',
                              desc: isJa
                                ? '深い黒と光学ハイライトが映える標準外観'
                                : 'Deep obsidian surface with crisp optical highlights',
                              previewBg: 'linear-gradient(135deg, #090d1a 0%, #1e293b 100%)',
                              barBg: 'bg-white/15',
                              icon: 'moon',
                            },
                            {
                              id: 'light',
                              title: isJa ? 'ライトモード' : 'Light Mode',
                              desc: isJa
                                ? '透明感あふれる明るいすりガラス外観'
                                : 'Airy daylight frosted glass surface',
                              previewBg: 'linear-gradient(135deg, #f8fafc 0%, #dbeafe 100%)',
                              barBg: 'bg-slate-900/15',
                              icon: 'sun',
                            },
                          ] as const
                        ).map((item) => {
                          const active = theme === item.id;
                          return (
                            <motion.button
                              key={item.id}
                              type="button"
                              whileHover={{ y: -3 }}
                              whileTap={{ scale: 0.985 }}
                              onClick={(e) => {
                                setTheme(item.id);
                                const r = e.currentTarget.getBoundingClientRect();
                                const ox = e.clientX > 0 ? e.clientX : r.left + r.width / 2;
                                const oy = e.clientY > 0 ? e.clientY : r.top + r.height / 2;
                                triggerLiquidGlassWave({
                                  originX: ox,
                                  originY: oy,
                                  colorHex: activeAccentHex,
                                  secondaryHex: '#ffd875',
                                  durationMs: 920,
                                  intensity: 0.88,
                                });
                                stageRef.current?.triggerPulse(
                                  item.id === 'dark' ? 0.35 : 0.65,
                                  0.45,
                                  activeAccentHex,
                                  0.95
                                );
                              }}
                              className={`p-4 rounded-2xl border text-left transition-all ${
                                active
                                  ? 'border-white/85 bg-white/12 shadow-[0_14px_36px_rgba(0,0,0,0.45)]'
                                  : 'border-white/14 bg-white/[0.04] hover:bg-white/[0.08]'
                              }`}
                            >
                              <div
                                style={{ background: item.previewBg }}
                                className="h-20 rounded-xl mb-3 p-2.5 flex flex-col justify-between border border-white/15"
                              >
                                <div className={`h-2 w-16 rounded-full ${item.barBg}`} />
                                <div className="flex gap-1.5">
                                  <div
                                    className="h-6 w-12 rounded-md"
                                    style={{ backgroundColor: `${activeAccentHex}aa` }}
                                  />
                                  <div className={`h-6 flex-1 rounded-md ${item.barBg}`} />
                                </div>
                              </div>
                              <div className="flex items-center justify-between">
                                <div className="flex items-center gap-2">
                                  <Icon name={item.icon} size={15} />
                                  <span className="text-sm font-semibold text-white">
                                    {item.title}
                                  </span>
                                </div>
                                {active && (
                                  <span className="w-5 h-5 rounded-full bg-white text-slate-950 flex items-center justify-center">
                                    <Icon name="check" size={12} />
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] text-white/60 mt-1">{item.desc}</p>
                            </motion.button>
                          );
                        })}
                      </div>

                      {/* Accent Swatches with Shared Layout Ring */}
                      <div className="space-y-3">
                        <label className="text-xs font-semibold text-white/80 block">
                          {isJa ? 'システムアクセントカラー' : 'System Accent Color'}
                        </label>
                        <div className="grid grid-cols-4 sm:grid-cols-7 gap-2.5">
                          {ACCENT_COLOR_PRESETS.map((preset) => {
                            const active = accentColor === preset.id;
                            return (
                              <motion.button
                                key={preset.id}
                                type="button"
                                whileHover={{ scale: 1.08 }}
                                whileTap={{ scale: 0.94 }}
                                onClick={(e) => {
                                  setAccentColor(preset.id);
                                  const r = e.currentTarget.getBoundingClientRect();
                                  const ox = e.clientX > 0 ? e.clientX : r.left + r.width / 2;
                                  const oy = e.clientY > 0 ? e.clientY : r.top + r.height / 2;
                                  triggerLiquidGlassWave({
                                    originX: ox,
                                    originY: oy,
                                    colorHex: preset.hex,
                                    secondaryHex: '#ffd875',
                                    durationMs: 900,
                                    intensity: 0.85,
                                  });
                                  stageRef.current?.triggerPulse(
                                    ox / Math.max(1, window.innerWidth),
                                    oy / Math.max(1, window.innerHeight),
                                    preset.hex,
                                    1.1
                                  );
                                }}
                                className="relative flex flex-col items-center gap-1.5 p-2 rounded-xl bg-white/[0.04] hover:bg-white/10 transition-colors"
                              >
                                {active && (
                                  <motion.span
                                    layoutId="oobe-accent-ring"
                                    transition={{ type: 'spring', stiffness: 420, damping: 28 }}
                                    className="absolute inset-0 rounded-xl border-2 border-white/80 bg-white/10"
                                  />
                                )}
                                <span
                                  className="relative z-10 w-8 h-8 rounded-full shadow-lg border border-white/30"
                                  style={{ backgroundColor: preset.hex }}
                                />
                                <span className="relative z-10 text-[10px] text-white/80 truncate w-full text-center">
                                  {isJa ? preset.labelJa : preset.label}
                                </span>
                              </motion.button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  </motion.div>
                )}

                {/* ========================================================== */}
                {/* STEP 4: HOLOGRAPHIC CRYSTAL SUMMARY & HYPER-LIGHT IGNITION */}
                {/* ========================================================== */}
                {step === 4 && (
                  <motion.div
                    key="step-4"
                    custom={direction}
                    initial={{ opacity: 0, scale: 0.93, filter: 'blur(10px)' }}
                    animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
                    exit={{ opacity: 0, scale: 1.05, filter: 'blur(12px)' }}
                    transition={{ duration: 0.48, ease: CINEMATIC_EASE }}
                    className="flex-1 min-h-0 flex flex-col items-center justify-center text-center px-2"
                  >
                    {/* Orbital Profile Halo */}
                    <motion.div
                      initial={{ scale: 0.72, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      transition={{ type: 'spring', stiffness: 260, damping: 22 }}
                      className="relative mb-5 flex items-center justify-center"
                    >
                      <motion.div
                        animate={{ rotate: 360 }}
                        transition={{ duration: 14, repeat: Infinity, ease: 'linear' }}
                        style={{
                          background: `conic-gradient(from 0deg, ${activeAccentHex}, transparent 40%, #ffd875, transparent 78%, ${activeAccentHex})`,
                          WebkitMask:
                            'radial-gradient(farthest-side, transparent calc(100% - 2px), #000 calc(100% - 1px))',
                          mask: 'radial-gradient(farthest-side, transparent calc(100% - 2px), #000 calc(100% - 1px))',
                        }}
                        className="absolute w-28 h-28 rounded-full"
                      />
                      <div
                        style={{
                          boxShadow: `0 0 42px ${activeAccentHex}55`,
                        }}
                        className="relative w-20 h-20 rounded-full bg-white/12 border border-white/30 backdrop-blur-xl flex items-center justify-center text-4xl"
                      >
                        {avatar}
                      </div>
                    </motion.div>

                    <motion.h2
                      initial={{ opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: 0.08, duration: 0.45, ease: CINEMATIC_EASE }}
                      className="text-2xl sm:text-3xl font-bold text-white tracking-tight"
                    >
                      {isJa
                        ? `ようこそ、${name.trim() || email.trim().split('@')[0] || 'ユーザー'} さん`
                        : `Welcome, ${name.trim() || email.trim().split('@')[0] || 'User'}`}
                    </motion.h2>

                    {email.trim() && (
                      <motion.p
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: 0.14, duration: 0.4 }}
                        className="mt-1 text-xs text-sky-200/85 font-medium"
                      >
                        {email.trim()}
                      </motion.p>
                    )}

                    <motion.p
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: 0.18, duration: 0.45 }}
                      className="text-xs sm:text-sm text-white/65 mt-2 max-w-md"
                    >
                      {isJa
                        ? 'GlassiumOS 6 の準備が整いました。開始ボタンを押すとデスクトップが段階的に点灯します。'
                        : 'GlassiumOS 6 is ready. Launch now to awaken your personalized desktop.'}
                    </motion.p>

                    {/* Summary Crystal Strip */}
                    <motion.div
                      initial={{ opacity: 0, y: 14 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: 0.24, duration: 0.48, ease: CINEMATIC_EASE }}
                      className="mt-6 w-full max-w-lg grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-left"
                    >
                      <div className="p-3 rounded-2xl bg-white/[0.06] border border-white/14">
                        <span className="text-[10px] text-white/50 block">
                          {isJa ? 'UIスタイル' : 'UI Style'}
                        </span>
                        <span className="text-xs font-bold text-white truncate block mt-0.5">
                          {selectedPreset.name}
                        </span>
                      </div>
                      <div className="p-3 rounded-2xl bg-white/[0.06] border border-white/14">
                        <span className="text-[10px] text-white/50 block">
                          {isJa ? 'テーマ' : 'Theme'}
                        </span>
                        <span className="text-xs font-bold text-white block mt-0.5">
                          {theme === 'dark'
                            ? isJa
                              ? 'ダーク'
                              : 'Dark'
                            : isJa
                            ? 'ライト'
                            : 'Light'}
                        </span>
                      </div>
                      <div className="p-3 rounded-2xl bg-white/[0.06] border border-white/14">
                        <span className="text-[10px] text-white/50 block">
                          {isJa ? 'アクセント' : 'Accent'}
                        </span>
                        <div className="flex items-center gap-1.5 mt-0.5">
                          <span
                            className="w-3 h-3 rounded-full shrink-0"
                            style={{ backgroundColor: activeAccentHex }}
                          />
                          <span className="text-xs font-bold text-white truncate">
                            {activeAccentLabel}
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleChooseLiteMode(!selectedLiteMode)}
                        className="p-3 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/14 text-left transition cursor-pointer"
                        title={isJa ? 'クリックして通常⇄Liteを切替' : 'Click to toggle Standard / Lite'}
                      >
                        <span className="text-[10px] text-white/50 block">
                          {isJa ? '動作モード' : 'Mode'}
                        </span>
                        <span
                          className={`text-xs font-bold truncate block mt-0.5 ${
                            selectedLiteMode ? 'text-emerald-300' : 'text-sky-200'
                          }`}
                        >
                          {selectedLiteMode
                            ? isJa
                              ? 'Lite（省負荷）'
                              : 'Lite Mode'
                            : isJa
                            ? '通常（フル）'
                            : 'Standard'}
                        </span>
                      </button>
                    </motion.div>

                    {/* Ignition Launch Button */}
                    <motion.button
                      type="button"
                      disabled={isLaunching}
                      onClick={handleFinish}
                      whileHover={{ scale: 1.035 }}
                      whileTap={{ scale: 0.97 }}
                      initial={{ opacity: 0, y: 16 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: 0.3, duration: 0.5, ease: CINEMATIC_EASE }}
                      style={{
                        background: `linear-gradient(135deg, ${activeAccentHex}, #6366f1)`,
                        boxShadow: `0 14px 40px ${activeAccentHex}55`,
                      }}
                      className="group relative overflow-hidden mt-7 px-9 py-3.5 rounded-2xl text-white font-bold text-sm sm:text-base flex items-center gap-2.5 disabled:opacity-70"
                    >
                      <span className="pointer-events-none absolute inset-0 -translate-x-full group-hover:translate-x-full transition-transform duration-700 bg-gradient-to-r from-transparent via-white/30 to-transparent" />
                      <Icon name="sparkles" size={18} />
                      <span>
                        {isLaunching
                          ? isJa
                            ? 'GlassiumOS 6 を起動中...'
                            : 'Launching GlassiumOS 6...'
                          : isJa
                          ? 'GlassiumOS 6 を開始する'
                          : 'Start GlassiumOS 6'}
                      </span>
                    </motion.button>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Clean Footer Navigation (Zero Mini-Icon Bar, Zero Card Overlap, Always Above Ambient Particles) */}
            <div className="relative z-30 shrink-0 px-6 sm:px-8 py-4 border-t border-white/10 bg-black/55 backdrop-blur-md flex items-center justify-between gap-3">
              <div>
                <button
                  type="button"
                  disabled={authLoading || isLaunching}
                  onClick={() => {
                    setDirection(-1);
                    setStep((prev) => (prev > 0 ? ((prev - 1) as 0 | 1 | 2 | 3 | 4) : 0));
                  }}
                  className="px-4 py-2 rounded-xl text-xs sm:text-sm font-medium text-white/75 hover:text-white bg-white/[0.06] hover:bg-white/12 border border-white/10 transition-colors flex items-center gap-1.5"
                >
                  <Icon name="chevronLeft" size={15} />
                  {isJa ? '戻る' : 'Back'}
                </button>
              </div>

              <div className="flex items-center gap-2">
                {step === 1 && (
                  <button
                    type="button"
                    disabled={authLoading}
                    onClick={() => void handleStep1Continue(false)}
                    className="px-6 py-2.5 rounded-xl bg-white hover:bg-slate-100 text-slate-950 font-semibold text-xs sm:text-sm transition-all flex items-center gap-1.5 shadow-lg disabled:opacity-60"
                  >
                    {authLoading
                      ? isJa
                        ? '処理中...'
                        : 'Processing...'
                      : isJa
                      ? '次へ'
                      : 'Continue'}
                    <Icon name="chevronRight" size={15} />
                  </button>
                )}

                {step === 2 && (
                  <motion.button
                    type="button"
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.97 }}
                    onClick={(e) => handleConfirmStyleAndMorph(e)}
                    style={{
                      background: `linear-gradient(135deg, ${selectedPreset.accent}, #6366f1)`,
                      boxShadow: `0 10px 28px ${selectedPreset.accent}44`,
                    }}
                    className="px-6 py-2.5 rounded-xl text-white font-semibold text-xs sm:text-sm transition-all flex items-center gap-1.5"
                  >
                    {isJa ? '次へ（決定）' : 'Apply & Continue'}
                    <Icon name="chevronRight" size={15} />
                  </motion.button>
                )}

                {step === 3 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      const r = e.currentTarget.getBoundingClientRect();
                      triggerLiquidGlassWave({
                        originX: e.clientX > 0 ? e.clientX : r.left + r.width / 2,
                        originY: e.clientY > 0 ? e.clientY : r.top + r.height / 2,
                        colorHex: activeAccentHex,
                        secondaryHex: '#ffd875',
                        durationMs: 1020,
                        intensity: 0.95,
                      });
                      stageRef.current?.triggerPulse(0.5, 0.5, activeAccentHex, 1.2);
                      setDirection(1);
                      setStep(4);
                    }}
                    className="px-6 py-2.5 rounded-xl bg-white hover:bg-slate-100 text-slate-950 font-semibold text-xs sm:text-sm transition-all flex items-center gap-1.5 shadow-lg"
                  >
                    {isJa ? '次へ' : 'Continue'}
                    <Icon name="chevronRight" size={15} />
                  </button>
                )}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
