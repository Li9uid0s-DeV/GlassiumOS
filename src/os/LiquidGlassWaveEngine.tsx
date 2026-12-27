import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { useOS } from './OSContext';
import {
  ALPHA_BLOOM_COMPOSITE_SHADER,
  BURN_CUTOUT_FRAGMENT_SHADER,
  BURN_EMISSIVE_FRAGMENT_SHADER,
  FULLSCREEN_VERTEX_SHADER,
  MICRO_PARTICLE_FRAGMENT_SHADER,
  MICRO_PARTICLE_VERTEX_SHADER,
  SOFTWARE_SINGLEPASS_BURN_FRAGMENT_SHADER,
  resolveStyleSurfaceProfile,
  sampleExactBurnEdgePoint,
} from './shaders/paperBurnShaders';
import {
  GLASISPECT_MATERIALS,
  GlasispectMaterialId,
  loadGlassium6BetaConfig,
} from './glasispectMaterialEngine';

/**
 * Custom event payload for triggering the Three.js / GLSL Paper-Burn Transition
 * with HDR Bloom glowing edge, random per-click fBm seed, and inward-flowing
 * PS5 golden micro-particles.
 */
export interface LiquidWaveDetail {
  originX: number;
  originY: number;
  colorHex?: string;
  secondaryHex?: string;
  /** Transition duration in milliseconds (defaults to 4000ms heavy cinematic paper-burn) */
  durationMs?: number;
  intensity?: number;
  /** Departing OS style identifier rendered strictly OUTSIDE the burning hole */
  oldStyleId?: string;
  /** Optional departing Material 2 material ID (e.g. 'ruby') when leaving glasispect2-material */
  oldMaterialId?: GlasispectMaterialId;
  /** Incoming OS style identifier revealed strictly INSIDE the burned hole */
  newStyleId?: string;
  /** Optional legacy veil tint (kept for backward compatibility) */
  outerVeilRgba?: string;
  /** Invoked on frame 1 right after the old-style cutout locks over the screen so React swaps cleanly behind it */
  onSweepMidpoint?: () => void;
  /** Legacy clip-path callback (retained for type compatibility; GLSL handles pixel-exact masking directly) */
  onClipPathFrame?: (polygonCss: string | null, progress: number) => void;
  /** Fired once the paper-burn completely clears the viewport */
  onComplete?: () => void;
}

export const LIQUID_WAVE_EVENT = 'glassium-liquid-glass-wave';
export const OOBE_AMBIENT_EVENT = 'glassium-oobe-golden-ambient';

export function triggerLiquidGlassWave(detail: LiquidWaveDetail): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<LiquidWaveDetail>(LIQUID_WAVE_EVENT, { detail }));
}

export function setOobeGoldenAmbient(active: boolean): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<{ active: boolean }>(OOBE_AMBIENT_EVENT, { detail: { active } }));
}

export interface Glasispect2GlassSettings {
  prismIntensity: number; // 0..100
  cursorRipples: boolean;
  edgeParticles: boolean;
  refractionStrength: number; // 0..100 (legacy alias kept synced)
  /** SVG feDisplacementMap scale (0..160, default 85) */
  distortionScale: number;
  /** SVG feTurbulence baseFrequency (0.003..0.040, default 0.012) */
  noiseFrequency: number;
  /** SVG feTurbulence numOctaves (1..4, default 2) */
  noiseOctaves: number;
  /** SVG feTurbulence seed (1..200, default 92) */
  noiseSeed: number;
  /** SVG feGaussianBlur stdDeviation on noise map (0..8, default 2) */
  noiseSmoothness: number;
  /** CSS backdrop-filter blur in px on ::after (0..32, default 2) */
  backdropBlur: number;
  /** CSS tint opacity percentage on ::before (0..60, default 10) */
  tintOpacity: number;
  /** CSS tint hex color on ::before (default #ffffff) */
  tintColor: string;
  /** Inner specular inset shadow opacity percentage (0..100, default 70) */
  innerGlow: number;
  /** Outer glass rim glow opacity percentage (0..100, default 32) */
  outerGlow: number;
  /** Window/card border radius in px (10..36, default 28) */
  borderRadius: number;
}

const GLASS2_CFG_KEY = 'glassium_os6_glasispect2_glass_cfg_v3';
export const GLASS2_CFG_EVENT = 'glassium-glass2-cfg-changed';

export const DEFAULT_GLASS2_SETTINGS: Glasispect2GlassSettings = {
  prismIntensity: 80,
  cursorRipples: false,
  edgeParticles: false,
  refractionStrength: 65,
  distortionScale: 45,
  noiseFrequency: 0.006,
  noiseOctaves: 2,
  noiseSeed: 92,
  noiseSmoothness: 2,
  backdropBlur: 18,
  tintOpacity: 0,
  tintColor: '#2d313a',
  innerGlow: 70,
  outerGlow: 30,
  borderRadius: 24,
};

function parseTintRgb(hex: string): string {
  const safe = typeof hex === 'string' && hex.trim() ? hex.trim().replace('#', '') : 'ffffff';
  const full =
    safe.length === 3
      ? safe
          .split('')
          .map((c) => c + c)
          .join('')
      : safe.padEnd(6, 'f').slice(0, 6);
  const n = parseInt(full, 16);
  if (Number.isNaN(n)) return '255, 255, 255';
  return `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`;
}

export function loadGlasispect2GlassSettings(): Glasispect2GlassSettings {
  try {
    const raw = localStorage.getItem(GLASS2_CFG_KEY);
    if (!raw) return DEFAULT_GLASS2_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<Glasispect2GlassSettings>;
    return { ...DEFAULT_GLASS2_SETTINGS, ...parsed, cursorRipples: false };
  } catch {
    return DEFAULT_GLASS2_SETTINGS;
  }
}

export function saveGlasispect2GlassSettings(next: Glasispect2GlassSettings): void {
  try {
    localStorage.setItem(GLASS2_CFG_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(GLASS2_CFG_EVENT, { detail: next }));
  }
}

function hexToLinearVec3(hex: string | undefined, target: THREE.Vector3): THREE.Vector3 {
  const safe = typeof hex === 'string' && hex.trim() ? hex.trim() : '#f7d57e';
  const clean = safe.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const n = parseInt(full, 16);
  if (Number.isNaN(n)) {
    return target.set(0.97, 0.84, 0.49);
  }
  return target.set(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

/**
 * Software WebGL renderer detector (SwiftShader / llvmpipe / software fallback)
 * so headless & low-end software renderers automatically switch to single-pass analytic bloom
 * with afterDraw pacing.
 */
function detectSoftwareWebGL(renderer: THREE.WebGLRenderer): boolean {
  try {
    const gl = renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const name = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '') : '';
    return /SwiftShader|llvmpipe|Software|Microsoft Basic|Apple Software/i.test(name);
  } catch {
    return false;
  }
}

function afterDrawPaced(fn: () => void): number {
  return window.setTimeout(() => requestAnimationFrame(fn), 28);
}

/**
 * Heavy, deliberate cinematic burn easing (~4.0s):
 * Slow viscous ignition -> dignified steady organic creep -> smooth corner clear.
 */
function evaluateHeavyBurnProgress(rawP: number): number {
  const t = Math.max(0, Math.min(1, rawP));
  if (t < 0.14) {
    // Heavy slow ignition right at the pressed button point
    const k = t / 0.14;
    return k * k * k * 0.055;
  }
  const u = (t - 0.14) / 0.86;
  // Smooth S-curve with weighty mid-sweep and graceful deceleration
  const eased = u < 0.5 ? 2.0 * u * u : 1.0 - Math.pow(-2.0 * u + 2.0, 2.35) / 2.0;
  return 0.055 + eased * 0.945;
}

interface ActivePaperBurn {
  originU: number; // 0..1 (left -> right)
  originV: number; // 0..1 (bottom -> top, WebGL UV)
  startTimeMs: number;
  durationMs: number;
  maxRadius: number;
  seed: number;
  intensity: number;
  oldStyleId: string;
  accentHex: string;
  midpointFired: boolean;
  framesRendered: number;
  onSweepMidpoint?: () => void;
  onClipPathFrame?: (polygonCss: string | null, progress: number) => void;
  onComplete?: () => void;
}

const MAX_BURN_PARTICLES = 3000;
const AMBIENT_PARTICLES = 340;
const TOTAL_PARTICLES = MAX_BURN_PARTICLES + AMBIENT_PARTICLES;

/**
 * Global Next-Gen Console OS Three.js / WebGL Optical Engine for GlassiumOS 6:
 * 1. Custom GLSL Multi-Octave fBm Paper-Burn Cutout & Scorch Pass (Outside = Old UI, Inside = Transparent Live New UI)
 * 2. HDR Emissive Incandescent Burn Rim (Platinum White -> Champagne Gold -> Deep Amber) + UnrealBloomPass
 * 3. Ultra-Fine PS5 Home Screen Golden Micro-Particles (GPU THREE.Points) spawned along the exact fBm burning rim
 *    and drifting INWARD into the newly burned hole, plus ambient 3-plane DoF golden dust
 * 4. Alpha-Preserving Premultiplied ACES Filmic Composite Pass with zero black halos & automatic software-WebGL fallback
 */
export const LiquidGlassWaveOverlay: React.FC = () => {
  const { uiStyle, resolvedAccentHex, liteMode } = useOS();
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [glassCfg, setGlassCfg] = useState<Glasispect2GlassSettings>(() =>
    loadGlasispect2GlassSettings()
  );

  const uiStyleRef = useRef(uiStyle);
  const accentHexRef = useRef(resolvedAccentHex || '#38bdf8');
  const glassCfgRef = useRef(glassCfg);
  const oobeAmbientRef = useRef<boolean>(false);

  useEffect(() => {
    uiStyleRef.current = uiStyle;
  }, [uiStyle]);

  useEffect(() => {
    accentHexRef.current = resolvedAccentHex || '#38bdf8';
  }, [resolvedAccentHex]);

  useEffect(() => {
    glassCfgRef.current = glassCfg;
  }, [glassCfg]);

  // Sync CSS custom properties on root for live Glasispect UI 2: Glass tuning (zeroed in Lite Mode)
  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty(
      '--glass2-prism-opacity',
      liteMode ? '0' : String((glassCfg.prismIntensity / 100).toFixed(2))
    );
    root.style.setProperty(
      '--glass2-refract-scale',
      liteMode ? '0' : String(Math.round((glassCfg.refractionStrength / 100) * 18))
    );
    root.style.setProperty('--glass2-blur', liteMode ? '0px' : `${glassCfg.backdropBlur}px`);
    root.style.setProperty('--glass2-tint-rgb', parseTintRgb(glassCfg.tintColor));
    root.style.setProperty(
      '--glass2-tint-opacity',
      liteMode ? '0.94' : String((glassCfg.tintOpacity / 100).toFixed(3))
    );
    root.style.setProperty(
      '--glass2-inner-opacity',
      liteMode ? '0' : String((glassCfg.innerGlow / 100).toFixed(2))
    );
    root.style.setProperty(
      '--glass2-outer-opacity',
      liteMode ? '0' : String((glassCfg.outerGlow / 100).toFixed(2))
    );
    root.style.setProperty('--glass2-radius', `${glassCfg.borderRadius}px`);
  }, [glassCfg, liteMode]);

  useEffect(() => {
    const onCfgChanged = () => setGlassCfg(loadGlasispect2GlassSettings());
    window.addEventListener(GLASS2_CFG_EVENT, onCfgChanged);
    return () => window.removeEventListener(GLASS2_CFG_EVENT, onCfgChanged);
  }, []);

  useEffect(() => {
    if (liteMode) {
      // Lite Mode: skip Three.js WebGL context & particle loop completely while executing callbacks cleanly
      const litePassthrough = (ev: Event) => {
        const detail = (ev as CustomEvent<LiquidWaveDetail>).detail;
        if (!detail) return;
        detail.onSweepMidpoint?.();
        detail.onClipPathFrame?.(null, 1);
        detail.onComplete?.();
      };
      window.addEventListener(LIQUID_WAVE_EVENT, litePassthrough);
      return () => window.removeEventListener(LIQUID_WAVE_EVENT, litePassthrough);
    }

    const container = mountRef.current;
    if (!container) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let width = Math.max(1, window.innerWidth);
    let height = Math.max(1, window.innerHeight);
    let aspect = width / height;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    // Initialize Three.js WebGLRenderer safely with graceful fallback if WebGL is unavailable
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        alpha: true,
        antialias: false,
        powerPreference: 'high-performance',
        premultipliedAlpha: true,
        depth: false,
        stencil: false,
      });
    } catch {
      // Fallback handler if WebGL cannot be created: execute transition callbacks cleanly
      const fallbackHandler = (ev: Event) => {
        const detail = (ev as CustomEvent<LiquidWaveDetail>).detail;
        if (!detail) return;
        detail.onSweepMidpoint?.();
        detail.onClipPathFrame?.(null, 1);
        detail.onComplete?.();
      };
      window.addEventListener(LIQUID_WAVE_EVENT, fallbackHandler);
      return () => window.removeEventListener(LIQUID_WAVE_EVENT, fallbackHandler);
    }

    const isSoftwareGl = detectSoftwareWebGL(renderer);
    const glCtx = renderer.getContext();
    const canRenderHalfFloat =
      Boolean(renderer.capabilities.isWebGL2 && glCtx.getExtension('EXT_color_buffer_float')) ||
      Boolean(glCtx.getExtension('EXT_color_buffer_half_float')) ||
      Boolean(glCtx.getExtension('WEBGL_color_buffer_float'));
    const useSinglePassPipeline = isSoftwareGl || !canRenderHalfFloat;
    if (isSoftwareGl) {
      dpr = 1;
    }

    renderer.setPixelRatio(dpr);
    renderer.setSize(width, height, false);
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;

    const canvasEl = renderer.domElement;
    canvasEl.style.width = '100%';
    canvasEl.style.height = '100%';
    canvasEl.style.display = 'block';
    canvasEl.style.pointerEvents = 'none';
    canvasEl.style.visibility = 'hidden';
    container.appendChild(canvasEl);

    const orthoCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const quadGeom = new THREE.PlaneGeometry(2, 2);

    // ------------------------------------------------------------------------
    // Pass 1: Paper-Burn Cutout & Departing Old UI Surface (RenderTarget)
    // ------------------------------------------------------------------------
    const cutoutScene = new THREE.Scene();
    const cutoutUniforms = {
      uResolution: { value: new THREE.Vector2(width, height) },
      uOrigin: { value: new THREE.Vector2(0.5, 0.5) },
      uRadius: { value: -0.25 },
      uProgress: { value: 0.0 },
      uSeed: { value: 17.42 },
      uTime: { value: 0.0 },
      uActive: { value: 0.0 },
      uOldStyleIndex: { value: 0.0 },
      uOldBaseColor: { value: new THREE.Vector3(0.012, 0.014, 0.022) },
      uOldPrimaryColor: { value: new THREE.Vector3(0.07, 0.09, 0.14) },
      uOldSecondaryColor: { value: new THREE.Vector3(0.22, 0.17, 0.08) },
    };
    const cutoutMat = new THREE.ShaderMaterial({
      uniforms: cutoutUniforms,
      vertexShader: FULLSCREEN_VERTEX_SHADER,
      fragmentShader: BURN_CUTOUT_FRAGMENT_SHADER,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });
    const cutoutQuad = new THREE.Mesh(quadGeom, cutoutMat);
    cutoutScene.add(cutoutQuad);

    const cutoutRT = new THREE.WebGLRenderTarget(
      Math.max(1, Math.floor(width * dpr)),
      Math.max(1, Math.floor(height * dpr)),
      {
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        format: THREE.RGBAFormat,
        type: THREE.UnsignedByteType,
        depthBuffer: false,
        stencilBuffer: false,
      }
    );

    // ------------------------------------------------------------------------
    // Pass 2: HDR Emissive Burn Rim + GPU Ultra-Fine Golden Micro-Particles
    // ------------------------------------------------------------------------
    const emissiveScene = new THREE.Scene();
    const rippleSlots: THREE.Vector4[] = Array.from(
      { length: 8 },
      () => new THREE.Vector4(0.5, 0.5, 9.0, 0.0)
    );

    const emissiveUniforms = {
      uResolution: { value: new THREE.Vector2(width, height) },
      uOrigin: { value: new THREE.Vector2(0.5, 0.5) },
      uRadius: { value: -0.25 },
      uProgress: { value: 0.0 },
      uSeed: { value: 17.42 },
      uTime: { value: 0.0 },
      uActive: { value: 0.0 },
      uIntensity: { value: 1.25 },
      uNewAccentColor: { value: new THREE.Vector3(0.97, 0.84, 0.49) },
      uPointerUv: { value: new THREE.Vector2(0.5, 0.5) },
      uCursorHaloStrength: { value: 0.0 },
      uRippleData: { value: rippleSlots },
    };
    const emissiveMat = new THREE.ShaderMaterial({
      uniforms: emissiveUniforms,
      vertexShader: FULLSCREEN_VERTEX_SHADER,
      fragmentShader: BURN_EMISSIVE_FRAGMENT_SHADER,
      transparent: false,
      depthTest: false,
      depthWrite: false,
    });
    const emissiveQuad = new THREE.Mesh(quadGeom, emissiveMat);
    emissiveScene.add(emissiveQuad);

    // Pre-allocated Zero-GC GPU Micro-Particle Buffers (Burn Rim Inward + Ambient PS5 Gold)
    const pPositions = new Float32Array(TOTAL_PARTICLES * 3);
    const pSizes = new Float32Array(TOTAL_PARTICLES);
    const pAlphas = new Float32Array(TOTAL_PARTICLES);
    const pTemps = new Float32Array(TOTAL_PARTICLES);
    const pDepths = new Float32Array(TOTAL_PARTICLES);
    const pTwinkles = new Float32Array(TOTAL_PARTICLES);

    // Physics state TypedArrays (Zero allocations per frame!)
    const bVx = new Float32Array(MAX_BURN_PARTICLES);
    const bVy = new Float32Array(MAX_BURN_PARTICLES);
    const bAge = new Float32Array(MAX_BURN_PARTICLES);
    const bMaxAge = new Float32Array(MAX_BURN_PARTICLES);
    const bBaseSize = new Float32Array(MAX_BURN_PARTICLES);
    const bSwirl = new Float32Array(MAX_BURN_PARTICLES);
    const bAlive = new Uint8Array(MAX_BURN_PARTICLES);

    // Ambient PS5 golden dust state TypedArrays
    const aX = new Float32Array(AMBIENT_PARTICLES);
    const aY = new Float32Array(AMBIENT_PARTICLES);
    const aVx = new Float32Array(AMBIENT_PARTICLES);
    const aVy = new Float32Array(AMBIENT_PARTICLES);
    const aZ = new Float32Array(AMBIENT_PARTICLES);
    const aBaseSize = new Float32Array(AMBIENT_PARTICLES);
    const aSeed = new Float32Array(AMBIENT_PARTICLES);

    for (let i = 0; i < AMBIENT_PARTICLES; i++) {
      const ratio = i / AMBIENT_PARTICLES;
      // 8% delicate near bokeh, 46% crisp focal PS5 micro-sparks, 46% ultra-fine far gold dust
      const z =
        ratio > 0.92
          ? 0.80 + Math.random() * 0.20
          : ratio > 0.46
          ? 0.36 + Math.random() * 0.32
          : 0.08 + Math.random() * 0.24;

      aX[i] = Math.random() * 2.0 - 1.0;
      aY[i] = Math.random() * 2.0 - 1.0;
      aZ[i] = z;
      aVx[i] = (Math.random() - 0.38) * (0.012 + z * 0.022);
      aVy[i] = 0.010 + z * 0.024 + Math.random() * 0.014;
      aBaseSize[i] =
        z > 0.78
          ? 6.5 + Math.random() * 5.0
          : z > 0.35
          ? 1.9 + Math.random() * 2.1
          : 1.2 + Math.random() * 1.1;
      aSeed[i] = Math.random() * 100.0;

      const idx = MAX_BURN_PARTICLES + i;
      pPositions[idx * 3] = aX[i];
      pPositions[idx * 3 + 1] = aY[i];
      pPositions[idx * 3 + 2] = 0;
      pSizes[idx] = aBaseSize[i];
      pAlphas[idx] = 0;
      pTemps[idx] = z > 0.78 ? 0.52 : 0.62 + Math.random() * 0.32;
      pDepths[idx] = z > 0.78 ? 0.85 + Math.random() * 0.15 : z * 0.45;
      pTwinkles[idx] = Math.random() * Math.PI * 2.0;
    }

    const particleGeom = new THREE.BufferGeometry();
    const posAttr = new THREE.BufferAttribute(pPositions, 3);
    const sizeAttr = new THREE.BufferAttribute(pSizes, 1);
    const alphaAttr = new THREE.BufferAttribute(pAlphas, 1);
    const tempAttr = new THREE.BufferAttribute(pTemps, 1);
    const depthAttr = new THREE.BufferAttribute(pDepths, 1);
    const twinkleAttr = new THREE.BufferAttribute(pTwinkles, 1);

    posAttr.setUsage(THREE.DynamicDrawUsage);
    sizeAttr.setUsage(THREE.DynamicDrawUsage);
    alphaAttr.setUsage(THREE.DynamicDrawUsage);
    tempAttr.setUsage(THREE.DynamicDrawUsage);
    depthAttr.setUsage(THREE.DynamicDrawUsage);

    particleGeom.setAttribute('position', posAttr);
    particleGeom.setAttribute('aSize', sizeAttr);
    particleGeom.setAttribute('aAlpha', alphaAttr);
    particleGeom.setAttribute('aTemp', tempAttr);
    particleGeom.setAttribute('aDepth', depthAttr);
    particleGeom.setAttribute('aTwinkle', twinkleAttr);

    const particleUniforms = {
      uPixelRatio: { value: dpr },
      uTime: { value: 0.0 },
    };
    const particleMat = new THREE.ShaderMaterial({
      uniforms: particleUniforms,
      vertexShader: MICRO_PARTICLE_VERTEX_SHADER,
      fragmentShader: MICRO_PARTICLE_FRAGMENT_SHADER,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthTest: false,
      depthWrite: false,
    });

    const particlePoints = new THREE.Points(particleGeom, particleMat);
    particlePoints.frustumCulled = false;
    emissiveScene.add(particlePoints);

    // ------------------------------------------------------------------------
    // Post-Processing: EffectComposer + UnrealBloomPass + Alpha-Preserving HDR Composite
    // ------------------------------------------------------------------------
    let composer: EffectComposer | null = null;
    let bloomPass: UnrealBloomPass | null = null;
    let compositePass: ShaderPass | null = null;
    let bloomTarget: THREE.WebGLRenderTarget | null = null;

    // Software fallback scene (only used when isSoftwareGl === true)
    let softwareScene: THREE.Scene | null = null;
    let softwareMat: THREE.ShaderMaterial | null = null;
    let softwarePoints: THREE.Points | null = null;

    if (!useSinglePassPipeline) {
      bloomTarget = new THREE.WebGLRenderTarget(
        Math.max(1, Math.floor(width * dpr)),
        Math.max(1, Math.floor(height * dpr)),
        {
          type: THREE.HalfFloatType,
          format: THREE.RGBAFormat,
          minFilter: THREE.LinearFilter,
          magFilter: THREE.LinearFilter,
          depthBuffer: false,
          stencilBuffer: false,
        }
      );

      composer = new EffectComposer(renderer, bloomTarget);
      composer.setPixelRatio(dpr);
      composer.setSize(width, height);

      const renderPass = new RenderPass(emissiveScene, orthoCamera);
      renderPass.clearColor = new THREE.Color(0x000000);
      renderPass.clearAlpha = 1.0;
      composer.addPass(renderPass);

      bloomPass = new UnrealBloomPass(
        new THREE.Vector2(Math.max(1, Math.floor(width * 0.5)), Math.max(1, Math.floor(height * 0.5))),
        1.15, // strength: rich physically-inspired optical glow
        0.58, // radius: silky platinum -> champagne -> amber falloff
        0.18 // threshold: catches glowing burn ridge & incandescent golden micro-particles
      );
      composer.addPass(bloomPass);

      compositePass = new ShaderPass(ALPHA_BLOOM_COMPOSITE_SHADER);
      compositePass.uniforms.tCutout.value = cutoutRT.texture;
      compositePass.uniforms.uExposure.value = 1.12;
      compositePass.material.blending = THREE.NoBlending;
      compositePass.material.transparent = true;
      compositePass.material.depthTest = false;
      compositePass.material.depthWrite = false;
      compositePass.renderToScreen = true;
      composer.addPass(compositePass);
    } else {
      softwareScene = new THREE.Scene();
      softwareMat = new THREE.ShaderMaterial({
        uniforms: {
          uResolution: cutoutUniforms.uResolution,
          uOrigin: cutoutUniforms.uOrigin,
          uRadius: cutoutUniforms.uRadius,
          uProgress: cutoutUniforms.uProgress,
          uSeed: cutoutUniforms.uSeed,
          uTime: cutoutUniforms.uTime,
          uActive: cutoutUniforms.uActive,
          uIntensity: emissiveUniforms.uIntensity,
          uOldBaseColor: cutoutUniforms.uOldBaseColor,
          uOldPrimaryColor: cutoutUniforms.uOldPrimaryColor,
          uOldSecondaryColor: cutoutUniforms.uOldSecondaryColor,
        },
        vertexShader: FULLSCREEN_VERTEX_SHADER,
        fragmentShader: SOFTWARE_SINGLEPASS_BURN_FRAGMENT_SHADER,
        transparent: true,
        depthTest: false,
        depthWrite: false,
      });
      softwareScene.add(new THREE.Mesh(quadGeom, softwareMat));
      softwarePoints = new THREE.Points(particleGeom, particleMat);
      softwarePoints.frustumCulled = false;
      softwareScene.add(softwarePoints);
    }

    // ------------------------------------------------------------------------
    // Burn State, Inward Micro-Particle Ring-Buffer Emitter, & Pointer Tracking
    // ------------------------------------------------------------------------
    let activeBurn: ActivePaperBurn | null = null;
    let burnCursor = 0;
    let activeBurnParticleCount = 0;
    let ambientOpacitySmooth = 0;
    let contextLost = false;
    let lastFrameMs = performance.now();
    let elapsedSec = 0;
    let rafId = 0;
    let softwareTimerId = 0;

    const pointer = {
      u: 0.5,
      v: 0.5,
      tu: 0.5,
      tv: 0.5,
    };

    const spawnInwardMicroParticle = (
      ndcX: number,
      ndcY: number,
      inwardDirX: number,
      inwardDirY: number,
      speedScale = 1.0
    ) => {
      const idx = burnCursor;
      burnCursor = (burnCursor + 1) % MAX_BURN_PARTICLES;
      if (bAlive[idx] === 0) {
        activeBurnParticleCount += 1;
      }
      bAlive[idx] = 1;

      // Tangent direction for subtle organic curl drift as particles enter the burned hole
      const tanX = -inwardDirY;
      const tanY = inwardDirX;

      const inwardSpeed = (0.055 + Math.random() * 0.145) * speedScale;
      const tangentSpeed = (Math.random() - 0.5) * 0.065 * speedScale;

      pPositions[idx * 3] = ndcX + (Math.random() - 0.5) * 0.009;
      pPositions[idx * 3 + 1] = ndcY + (Math.random() - 0.5) * 0.009;
      pPositions[idx * 3 + 2] = 0;

      // Convert aspect-space inward velocity to NDC velocity cleanly
      bVx[idx] = (inwardDirX * inwardSpeed + tanX * tangentSpeed) / Math.max(0.5, aspect);
      bVy[idx] = inwardDirY * inwardSpeed + tanY * tangentSpeed + (0.008 + Math.random() * 0.022);

      bAge[idx] = 0;
      bMaxAge[idx] = 1.35 + Math.random() * 1.95;

      // Ultra-fine PS5 golden micro-particle distribution (no big cheap circles!)
      const roll = Math.random();
      let depth = 0.1;
      let size = 2.0;
      if (roll > 0.91) {
        // Rare soft near-camera bokeh dust
        depth = 0.78 + Math.random() * 0.22;
        size = 5.8 + Math.random() * 4.8;
      } else if (roll > 0.34) {
        // Crisp incandescent focal micro-ember
        depth = 0.12 + Math.random() * 0.32;
        size = 1.8 + Math.random() * 2.2;
      } else {
        // Pinpoint ultra-fine gold spark dust
        depth = 0.02 + Math.random() * 0.14;
        size = 1.15 + Math.random() * 1.1;
      }

      bBaseSize[idx] = size;
      bSwirl[idx] = (Math.random() - 0.5) * 2.4;

      pSizes[idx] = size;
      pAlphas[idx] = 0.0;
      pTemps[idx] = 0.88 + Math.random() * 0.12; // Ignites platinum white-gold on rim
      pDepths[idx] = depth;
      pTwinkles[idx] = Math.random() * Math.PI * 2.0;
    };

    const handleTriggerWave = (ev: Event) => {
      const detail = (ev as CustomEvent<LiquidWaveDetail>).detail;
      if (!detail) return;

      if (prefersReduced || contextLost) {
        detail.onSweepMidpoint?.();
        detail.onClipPathFrame?.(null, 1);
        detail.onComplete?.();
        return;
      }

      // If an earlier burn was still running, finalize its pending callbacks safely before re-igniting
      if (activeBurn) {
        if (!activeBurn.midpointFired) {
          activeBurn.midpointFired = true;
          activeBurn.onSweepMidpoint?.();
        }
        activeBurn.onClipPathFrame?.(null, 1);
        activeBurn.onComplete?.();
      }

      const ox = Number.isFinite(detail.originX) ? detail.originX : width * 0.5;
      const oy = Number.isFinite(detail.originY) ? detail.originY : height * 0.5;

      const originU = Math.max(0.0, Math.min(1.0, ox / Math.max(1, width)));
      const originV = Math.max(0.0, Math.min(1.0, 1.0 - oy / Math.max(1, height)));

      // Compute farthest screen corner distance in aspect-corrected space
      const corners: Array<[number, number]> = [
        [0, 0],
        [1, 0],
        [0, 1],
        [1, 1],
      ];
      let maxCornerDist = 1.2;
      for (let i = 0; i < corners.length; i++) {
        const dx = (corners[i][0] - originU) * aspect;
        const dy = corners[i][1] - originV;
        const d = Math.hypot(dx, dy);
        if (d > maxCornerDist) maxCornerDist = d;
      }

      // Fresh cryptographically-varied random seed on EVERY button click
      const freshSeed = 11.3 + Math.random() * 947.7;

      const oldStyleId = detail.oldStyleId || uiStyleRef.current || 'obsidian';
      let customOldRgb: [number, number, number] | undefined;
      let customOldSecRgb: [number, number, number] | undefined;
      if (oldStyleId === 'glasispect2-material') {
        const matKey = detail.oldMaterialId || loadGlassium6BetaConfig().activeMaterial || 'ruby';
        const matSpec = GLASISPECT_MATERIALS[matKey] || GLASISPECT_MATERIALS.ruby;
        customOldRgb = matSpec.rgb;
        customOldSecRgb = matSpec.secondaryRgb;
      }
      const oldProfile = resolveStyleSurfaceProfile(oldStyleId, customOldRgb, customOldSecRgb);

      cutoutUniforms.uOrigin.value.set(originU, originV);
      cutoutUniforms.uSeed.value = freshSeed;
      cutoutUniforms.uOldStyleIndex.value = oldProfile.styleIndex;
      cutoutUniforms.uOldBaseColor.value.set(...oldProfile.baseColor);
      cutoutUniforms.uOldPrimaryColor.value.set(...oldProfile.primaryColor);
      cutoutUniforms.uOldSecondaryColor.value.set(...oldProfile.secondaryColor);
      cutoutUniforms.uRadius.value = -0.14;
      cutoutUniforms.uProgress.value = 0.0;
      cutoutUniforms.uActive.value = 1.0;

      emissiveUniforms.uOrigin.value.set(originU, originV);
      emissiveUniforms.uSeed.value = freshSeed;
      emissiveUniforms.uRadius.value = -0.14;
      emissiveUniforms.uProgress.value = 0.0;
      emissiveUniforms.uActive.value = 1.0;
      emissiveUniforms.uIntensity.value = detail.intensity ?? 1.25;
      hexToLinearVec3(detail.colorHex || '#f7d57e', emissiveUniforms.uNewAccentColor.value);

      activeBurn = {
        originU,
        originV,
        startTimeMs: performance.now(),
        durationMs: detail.durationMs ?? 4000,
        maxRadius: maxCornerDist + 0.36,
        seed: freshSeed,
        intensity: detail.intensity ?? 1.25,
        oldStyleId,
        accentHex: detail.colorHex || '#f7d57e',
        midpointFired: false,
        framesRendered: 0,
        onSweepMidpoint: detail.onSweepMidpoint,
        onClipPathFrame: detail.onClipPathFrame,
        onComplete: detail.onComplete,
      };

      // Initial ignition micro-spark cluster right at the clicked button coordinates
      const originNdcX = originU * 2.0 - 1.0;
      const originNdcY = originV * 2.0 - 1.0;
      for (let i = 0; i < 42; i++) {
        const ang = (i / 42) * Math.PI * 2.0 + Math.random() * 0.25;
        spawnInwardMicroParticle(
          originNdcX + (Math.cos(ang) * 0.018) / Math.max(0.5, aspect),
          originNdcY + Math.sin(ang) * 0.018,
          -Math.cos(ang),
          -Math.sin(ang),
          0.65
        );
      }
    };

    const handleOobeAmbient = (ev: Event) => {
      const detail = (ev as CustomEvent<{ active: boolean }>).detail;
      oobeAmbientRef.current = Boolean(detail?.active);
    };

    const handlePointerMove = (e: PointerEvent) => {
      pointer.tu = e.clientX / Math.max(1, width);
      pointer.tv = 1.0 - e.clientY / Math.max(1, height);
      document.documentElement.style.setProperty('--glass2-pointer-x', `${e.clientX}px`);
      document.documentElement.style.setProperty('--glass2-pointer-y', `${e.clientY}px`);
    };

    const handleResize = () => {
      width = Math.max(1, window.innerWidth);
      height = Math.max(1, window.innerHeight);
      aspect = width / height;
      dpr = isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2);

      renderer.setPixelRatio(dpr);
      renderer.setSize(width, height, false);

      cutoutUniforms.uResolution.value.set(width, height);
      emissiveUniforms.uResolution.value.set(width, height);
      particleUniforms.uPixelRatio.value = dpr;

      const rtW = Math.max(1, Math.floor(width * dpr));
      const rtH = Math.max(1, Math.floor(height * dpr));
      cutoutRT.setSize(rtW, rtH);

      if (composer && bloomPass) {
        composer.setPixelRatio(dpr);
        composer.setSize(width, height);
        bloomPass.resolution.set(Math.max(1, Math.floor(width * 0.5)), Math.max(1, Math.floor(height * 0.5)));
      }
    };

    const onContextLost = (e: Event) => {
      e.preventDefault();
      contextLost = true;
    };

    const onContextRestored = () => {
      contextLost = false;
      handleResize();
    };

    canvasEl.addEventListener('webglcontextlost', onContextLost);
    canvasEl.addEventListener('webglcontextrestored', onContextRestored);
    window.addEventListener(LIQUID_WAVE_EVENT, handleTriggerWave);
    window.addEventListener(OOBE_AMBIENT_EVENT, handleOobeAmbient);
    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('resize', handleResize);

    // ------------------------------------------------------------------------
    // Main GPU Render & Micro-Particle Simulation Loop (Zero GC Allocations)
    // ------------------------------------------------------------------------
    const tick = () => {
      if (contextLost) {
        rafId = requestAnimationFrame(tick);
        return;
      }

      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - lastFrameMs) * 0.001));
      lastFrameMs = now;
      elapsedSec += dt;

      pointer.u += (pointer.tu - pointer.u) * Math.min(1, dt * 8.0);
      pointer.v += (pointer.tv - pointer.v) * Math.min(1, dt * 8.0);

      // Golden ambient dust is shown strictly during OOBE and never across the normal desktop screen
      const wantAmbient = !prefersReduced && oobeAmbientRef.current;

      const targetAmbient = wantAmbient ? 1.0 : 0.0;
      ambientOpacitySmooth += (targetAmbient - ambientOpacitySmooth) * Math.min(1, dt * 3.0);

      let burnActiveNow = false;

      // 1. Update Active Paper-Burn Transition Uniforms & Emit Inward Micro-Particles along Exact fBm Rim
      if (activeBurn) {
        const rawP = (now - activeBurn.startTimeMs) / activeBurn.durationMs;

        if (rawP >= 1.0) {
          if (!activeBurn.midpointFired) {
            activeBurn.midpointFired = true;
            activeBurn.onSweepMidpoint?.();
          }
          activeBurn.onClipPathFrame?.(null, 1);
          activeBurn.onComplete?.();
          activeBurn = null;
          cutoutUniforms.uActive.value = 0.0;
          emissiveUniforms.uActive.value = 0.0;
          container.style.zIndex = '99997';
        } else {
          burnActiveNow = true;
          container.style.zIndex = '99999';
          const easedP = evaluateHeavyBurnProgress(rawP);
          // Start slightly negative so the departing old-UI covers 100% of frame 1 before burning open
          const currentRadius = -0.10 + easedP * (activeBurn.maxRadius + 0.10);

          cutoutUniforms.uRadius.value = currentRadius;
          cutoutUniforms.uProgress.value = rawP;
          cutoutUniforms.uTime.value = elapsedSec;
          cutoutUniforms.uActive.value = 1.0;

          emissiveUniforms.uRadius.value = currentRadius;
          emissiveUniforms.uProgress.value = rawP;
          emissiveUniforms.uTime.value = elapsedSec;
          emissiveUniforms.uActive.value = 1.0;

          // Emit ultra-fine golden micro-particles dead-on the burning fBm rim,
          // with velocities directed INWARD into the newly opened hole!
          if (currentRadius > 0.005 && rawP < 0.90) {
            const perimeterFactor = Math.min(1.8, 0.55 + currentRadius * 1.15);
            const emitCount = isSoftwareGl
              ? Math.round(10 * perimeterFactor)
              : Math.round(30 * perimeterFactor * activeBurn.intensity);

            for (let k = 0; k < emitCount; k++) {
              const theta = Math.random() * Math.PI * 2.0;
              const cosA = Math.cos(theta);
              const sinA = Math.sin(theta);

              // Bisection solve on exact CPU-matched fBm field so particles emerge right from the fire edge
              const edgeR = sampleExactBurnEdgePoint(cosA, sinA, currentRadius, activeBurn.seed, elapsedSec);
              const relX = cosA * edgeR;
              const relY = sinA * edgeR;

              const uvX = activeBurn.originU + relX / Math.max(0.5, aspect);
              const uvY = activeBurn.originV + relY;

              // Skip off-screen edges cleanly so every particle stays inside the viewport budget
              if (uvX < -0.04 || uvX > 1.04 || uvY < -0.04 || uvY > 1.04) continue;

              const ndcX = uvX * 2.0 - 1.0;
              const ndcY = uvY * 2.0 - 1.0;

              // Inward vector pointing straight into the newly opened hole toward the origin
              const invLen = 1.0 / Math.max(0.001, Math.hypot(relX, relY));
              const inwardX = -relX * invLen;
              const inwardY = -relY * invLen;

              spawnInwardMicroParticle(
                ndcX,
                ndcY,
                inwardX,
                inwardY,
                0.75 + (1.0 - rawP) * 0.55
              );
            }
          }

          activeBurn.framesRendered += 1;
        }
      }

      // 2. Simulate Inward-Drifting Burn Micro-Particles (Zero-GC)
      let particlesDirty = false;
      if (activeBurnParticleCount > 0) {
        particlesDirty = true;
        const drag = Math.pow(0.982, dt * 60.0);
        for (let i = 0; i < MAX_BURN_PARTICLES; i++) {
          if (bAlive[i] === 0) continue;

          const age = bAge[i] + dt;
          const maxAge = bMaxAge[i];
          if (age >= maxAge) {
            bAlive[i] = 0;
            pAlphas[i] = 0.0;
            activeBurnParticleCount -= 1;
            continue;
          }

          bAge[i] = age;
          const life = age / maxAge; // 0 -> 1

          // Gentle PS5 curl swirl as particles float gracefully inside the opened hole
          const px = pPositions[i * 3];
          const py = pPositions[i * 3 + 1];
          const curl = Math.sin(py * 4.2 + elapsedSec * 1.45 + bSwirl[i]) * 0.018;
          const lift = Math.cos(px * 3.6 - elapsedSec * 1.15 + bSwirl[i]) * 0.012;

          bVx[i] = bVx[i] * drag + curl * dt;
          bVy[i] = bVy[i] * drag + (0.014 + lift) * dt;

          pPositions[i * 3] = px + bVx[i] * dt;
          pPositions[i * 3 + 1] = py + bVy[i] * dt;

          // Smooth fade-in right off the fire rim, long graceful linger, soft fade-out
          const fadeIn = Math.min(1.0, life / 0.08);
          const fadeOut = Math.pow(Math.max(0.0, 1.0 - (life - 0.12) / 0.88), 1.65);
          const bokehDamp = pDepths[i] > 0.7 ? 0.42 : 0.96;
          pAlphas[i] = fadeIn * fadeOut * bokehDamp;

          // Cool down smoothly from incandescent platinum-white -> champagne gold -> deep amber
          pTemps[i] = Math.max(0.14, 1.0 - life * 0.82);
          pSizes[i] = bBaseSize[i] * (1.0 - life * 0.25);
        }
      }

      // 3. Simulate Ambient PS5 Home Screen Golden Micro-Particles
      if (ambientOpacitySmooth > 0.004) {
        particlesDirty = true;
        const parallaxX = (pointer.u - 0.5) * 0.06;
        const parallaxY = (pointer.v - 0.5) * 0.045;

        for (let i = 0; i < AMBIENT_PARTICLES; i++) {
          const z = aZ[i];
          const seed = aSeed[i];

          const flow =
            Math.sin(aY[i] * 2.3 + elapsedSec * 0.36 + seed) * 0.018 +
            Math.cos(aX[i] * 1.9 - elapsedSec * 0.28) * 0.014;

          aX[i] += (aVx[i] + Math.sin(flow * 12.0) * 0.008) * dt * (0.45 + z * 0.85);
          aY[i] += (aVy[i] + Math.cos(flow * 10.0) * 0.006) * dt * (0.45 + z * 0.85);

          if (aY[i] > 1.08) {
            aY[i] = -1.08;
            aX[i] = Math.random() * 2.0 - 1.0;
          }
          if (aX[i] < -1.08) aX[i] = 1.08;
          if (aX[i] > 1.08) aX[i] = -1.08;

          const idx = MAX_BURN_PARTICLES + i;
          pPositions[idx * 3] = aX[i] - parallaxX * z;
          pPositions[idx * 3 + 1] = aY[i] - parallaxY * z;

          const depthAlpha = z > 0.78 ? 0.32 : z > 0.35 ? 0.72 : 0.48;
          pAlphas[idx] = depthAlpha * ambientOpacitySmooth;
        }
      } else if (ambientOpacitySmooth <= 0.004) {
        // Ensure ambient alphas stay zeroed when disabled
        const firstIdx = MAX_BURN_PARTICLES;
        if (pAlphas[firstIdx] > 0) {
          particlesDirty = true;
          for (let i = 0; i < AMBIENT_PARTICLES; i++) {
            pAlphas[firstIdx + i] = 0;
          }
        }
      }

      if (particlesDirty) {
        posAttr.needsUpdate = true;
        sizeAttr.needsUpdate = true;
        alphaAttr.needsUpdate = true;
        tempAttr.needsUpdate = true;
        depthAttr.needsUpdate = true;
      }

      particleUniforms.uTime.value = elapsedSec;
      emissiveUniforms.uTime.value = elapsedSec;
      emissiveUniforms.uPointerUv.value.set(pointer.u, pointer.v);
      emissiveUniforms.uCursorHaloStrength.value = 0.0;

      const hasVisibleWork =
        burnActiveNow ||
        activeBurnParticleCount > 0 ||
        ambientOpacitySmooth > 0.004;

      if (hasVisibleWork) {
        if (canvasEl.style.visibility !== 'visible') {
          canvasEl.style.visibility = 'visible';
        }
        try {
          if (!useSinglePassPipeline && composer) {
            // Pass 1: Render departing old UI + scorched paper + pixel-exact transparent burn hole to cutoutRT
            renderer.setRenderTarget(cutoutRT);
            renderer.setClearColor(0x000000, 0);
            renderer.clear(true, false, false);
            renderer.render(cutoutScene, orthoCamera);
            renderer.setRenderTarget(null);

            // Pass 2 & 3: Render HDR burn rim + ultra-fine micro-particles -> UnrealBloomPass -> Alpha-Preserving ACES Composite
            composer.render();
          } else if (softwareScene) {
            renderer.setRenderTarget(null);
            renderer.setClearColor(0x000000, 0);
            renderer.clear(true, false, false);
            renderer.render(softwareScene, orthoCamera);
          }
        } catch (err) {
          console.warn('[LiquidGlassWaveOverlay] WebGL pass error, safely hiding overlay:', err);
          canvasEl.style.visibility = 'hidden';
          contextLost = true;
        }
      } else {
        if (canvasEl.style.visibility !== 'hidden') {
          canvasEl.style.visibility = 'hidden';
          renderer.setRenderTarget(null);
          renderer.setClearColor(0x000000, 0);
          renderer.clear(true, false, false);
        }
      }

      // Immediately after the very first WebGL frame locks the opaque Old-UI cover over the viewport,
      // invoke onSweepMidpoint so React mounts the New UI seamlessly behind the burning sheet with zero flash!
      if (activeBurn && !activeBurn.midpointFired && activeBurn.framesRendered >= 1) {
        activeBurn.midpointFired = true;
        activeBurn.onSweepMidpoint?.();
      }

      if (isSoftwareGl) {
        softwareTimerId = afterDrawPaced(tick);
      } else {
        rafId = requestAnimationFrame(tick);
      }
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      if (softwareTimerId) window.clearTimeout(softwareTimerId);

      canvasEl.removeEventListener('webglcontextlost', onContextLost);
      canvasEl.removeEventListener('webglcontextrestored', onContextRestored);
      window.removeEventListener(LIQUID_WAVE_EVENT, handleTriggerWave);
      window.removeEventListener(OOBE_AMBIENT_EVENT, handleOobeAmbient);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('resize', handleResize);

      quadGeom.dispose();
      cutoutMat.dispose();
      emissiveMat.dispose();
      particleGeom.dispose();
      particleMat.dispose();
      cutoutRT.dispose();
      bloomTarget?.dispose();
      bloomPass?.dispose();
      composer?.dispose();
      softwareMat?.dispose();
      if (softwareScene && softwarePoints) {
        softwareScene.remove(softwarePoints);
      }

      renderer.dispose();
      if (canvasEl.parentNode === container) {
        container.removeChild(canvasEl);
      }
    };
  }, [liteMode]);

  return (
    <div
      ref={mountRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[99997] h-full w-full"
    />
  );
};
