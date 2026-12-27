import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

interface BootSplash3DProps {
  onComplete: () => void;
  liteMode?: boolean;
  recommendLite?: boolean;
  language?: 'ja' | 'en';
  onSelectLiteMode?: (nextLite: boolean) => void;
}

const TOTAL_BOOT_DURATION_MS = 3850;
const LITE_BOOT_DURATION_MS = 1350;

function easeOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - c, 3);
}

function easeOutBack(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  const c1 = 1.65;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(c - 1, 3) + c1 * Math.pow(c - 1, 2);
}

/**
 * GlassiumOS 6.0 — 3D Procedural Boot Splash (Three.js)
 * Sequence:
 *   0.00s - 1.30s: Beveled crystalline 3D Glassium Prism Emblem enters & revolves with studio reflections
 *   1.10s - 2.00s: "GlassiumOS" emerges crisply beneath/beside the prism
 *   1.85s - 3.15s: Neon-blue 3D sculpted "6" floats up afterwards with luminous cyan-blue glow
 *   3.30s - 3.85s: Smooth dissolve into OOBE / Desktop
 */
export const BootSplash3D: React.FC<BootSplash3DProps> = ({
  onComplete,
  liteMode = false,
  recommendLite = false,
  language = 'ja',
  onSelectLiteMode,
}) => {
  const isJa = language === 'ja';
  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  const useLightBoot = liteMode || prefersReducedMotion;

  const mountRef = useRef<HTMLDivElement>(null);
  const completedRef = useRef(false);
  const [phaseOpacity, setPhaseOpacity] = useState(1);
  const [wordmarkVisible, setWordmarkVisible] = useState(useLightBoot);
  const [sixBadgeVisible, setSixBadgeVisible] = useState(useLightBoot);
  const [webglFallback, setWebglFallback] = useState(useLightBoot);

  const finishBoot = () => {
    if (completedRef.current) return;
    completedRef.current = true;
    setPhaseOpacity(0);
    window.setTimeout(() => {
      onComplete();
    }, useLightBoot ? 160 : 360);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') {
        finishBoot();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (useLightBoot) {
      setWordmarkVisible(true);
      setSixBadgeVisible(true);
      const tEnd = window.setTimeout(() => finishBoot(), LITE_BOOT_DURATION_MS);
      return () => window.clearTimeout(tEnd);
    }
    const tWord = window.setTimeout(() => setWordmarkVisible(true), 1080);
    const tSix = window.setTimeout(() => setSixBadgeVisible(true), 1900);
    const tEnd = window.setTimeout(() => finishBoot(), TOTAL_BOOT_DURATION_MS - 380);
    return () => {
      window.clearTimeout(tWord);
      window.clearTimeout(tSix);
      window.clearTimeout(tEnd);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [useLightBoot]);

  useEffect(() => {
    if (useLightBoot) {
      setWebglFallback(true);
      return;
    }
    setWebglFallback(false);
    const container = mountRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer | null = null;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: false,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglFallback(true);
      return;
    }

    const gl = renderer.getContext();
    const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererStr = debugInfo
      ? String(gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) || '')
      : '';
    const isSoftwareGl = /SwiftShader|llvmpipe|Mesa|Software|ANGLE/i.test(rendererStr);

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isSoftwareGl ? 1 : 2));
    renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    renderer.setClearColor(0x000000, 1);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.25;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x000000);

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    const camera = new THREE.PerspectiveCamera(40, width / Math.max(1, height), 0.1, 60);
    camera.position.set(0, 0.15, 7.2);

    // Studio IBL reflections via RoomEnvironment
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTarget = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmremGenerator.dispose();

    // Three-point studio lighting + dedicated neon-blue key light for the "6"
    const ambientLight = new THREE.AmbientLight(0xdbeafe, 0.35);
    scene.add(ambientLight);

    const keyLight = new THREE.DirectionalLight(0xfff4e6, 2.2);
    keyLight.position.set(4.5, 5.5, 5.5);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 2.6);
    rimLight.position.set(-5.0, 2.5, -3.5);
    scene.add(rimLight);

    const fillLight = new THREE.PointLight(0x818cf8, 1.8, 16);
    fillLight.position.set(-2.8, -2.0, 3.2);
    scene.add(fillLight);

    const neonSixLight = new THREE.PointLight(0x00d4ff, 0.0, 12);
    neonSixLight.position.set(2.1, 0.2, 2.2);
    scene.add(neonSixLight);

    // Track disposable GPU resources
    const geometries: THREE.BufferGeometry[] = [];
    const materials: THREE.Material[] = [];

    // =========================================================================
    // 1. COMPOSITE 3D GLASSIUM PRISM EMBLEM (Multi-part crystalline logo)
    // =========================================================================
    const emblemGroup = new THREE.Group();
    emblemGroup.position.set(0, 0.45, 0);
    scene.add(emblemGroup);

    // Part A: Chamfered Hexagonal Crystal Prism Frame
    const hexShape = new THREE.Shape();
    const hexR = 1.05;
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 3) * i - Math.PI / 6;
      const hx = Math.cos(a) * hexR;
      const hy = Math.sin(a) * hexR;
      if (i === 0) hexShape.moveTo(hx, hy);
      else hexShape.lineTo(hx, hy);
    }
    hexShape.closePath();

    const hexHole = new THREE.Path();
    const innerR = 0.64;
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 3) * i - Math.PI / 6;
      const hx = Math.cos(a) * innerR;
      const hy = Math.sin(a) * innerR;
      if (i === 0) hexHole.moveTo(hx, hy);
      else hexHole.lineTo(hx, hy);
    }
    hexHole.closePath();
    hexShape.holes.push(hexHole);

    const hexGeo = new THREE.ExtrudeGeometry(hexShape, {
      depth: 0.28,
      bevelEnabled: true,
      bevelThickness: 0.08,
      bevelSize: 0.06,
      bevelSegments: isSoftwareGl ? 2 : 4,
    });
    hexGeo.center();
    geometries.push(hexGeo);

    const prismGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0xe0f2fe,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.28,
      metalness: 0.2,
      roughness: 0.08,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      transmission: isSoftwareGl ? 0.0 : 0.62,
      ior: 1.55,
      thickness: 0.85,
      reflectivity: 1.0,
    });
    materials.push(prismGlassMat);

    const hexMesh = new THREE.Mesh(hexGeo, prismGlassMat);
    emblemGroup.add(hexMesh);

    // Part B: Faceted Luminous Crystal Diamond Core
    const coreGeo = new THREE.OctahedronGeometry(0.46, 0);
    geometries.push(coreGeo);
    const coreMat = new THREE.MeshPhysicalMaterial({
      color: 0x38bdf8,
      emissive: 0x00d4ff,
      emissiveIntensity: 1.05,
      metalness: 0.35,
      roughness: 0.1,
      clearcoat: 1.0,
    });
    materials.push(coreMat);
    const coreMesh = new THREE.Mesh(coreGeo, coreMat);
    emblemGroup.add(coreMesh);

    // Part C & D: Brushed Titanium Dual Orbital Rings
    const ringGeo1 = new THREE.TorusGeometry(1.38, 0.026, isSoftwareGl ? 8 : 16, isSoftwareGl ? 36 : 72);
    const ringGeo2 = new THREE.TorusGeometry(1.56, 0.018, isSoftwareGl ? 8 : 16, isSoftwareGl ? 36 : 72);
    geometries.push(ringGeo1, ringGeo2);

    const titaniumMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      metalness: 0.92,
      roughness: 0.18,
      emissive: 0x0284c7,
      emissiveIntensity: 0.18,
    });
    const prismAccentMat = new THREE.MeshStandardMaterial({
      color: 0x7dd3fc,
      metalness: 0.78,
      roughness: 0.16,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.55,
    });
    materials.push(titaniumMat, prismAccentMat);

    const orbitRing1 = new THREE.Mesh(ringGeo1, titaniumMat);
    orbitRing1.rotation.set(Math.PI * 0.32, Math.PI * 0.14, 0);
    emblemGroup.add(orbitRing1);

    const orbitRing2 = new THREE.Mesh(ringGeo2, prismAccentMat);
    orbitRing2.rotation.set(-Math.PI * 0.28, -Math.PI * 0.22, 0.4);
    emblemGroup.add(orbitRing2);

    // Part E: 3 Floating Prism Crystal Nodes along orbit
    const nodeGeo = new THREE.OctahedronGeometry(0.085, 0);
    geometries.push(nodeGeo);
    const nodeMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0x38bdf8,
      emissiveIntensity: 1.5,
      roughness: 0.1,
      metalness: 0.5,
    });
    materials.push(nodeMat);

    const orbitNodes: THREE.Mesh[] = [];
    for (let i = 0; i < 3; i++) {
      const m = new THREE.Mesh(nodeGeo, nodeMat);
      emblemGroup.add(m);
      orbitNodes.push(m);
    }

    // =========================================================================
    // 2. PROCEDURAL 3D NEON-BLUE "6" (Rises afterwards with vivid neon glow)
    // =========================================================================
    const sixGroup = new THREE.Group();
    sixGroup.position.set(1.72, -2.8, 0.35);
    sixGroup.scale.setScalar(0.001);
    scene.add(sixGroup);

    const sixCurvePoints = [
      new THREE.Vector3(0.32, 0.62, 0),
      new THREE.Vector3(0.05, 0.76, 0.04),
      new THREE.Vector3(-0.31, 0.52, 0.05),
      new THREE.Vector3(-0.43, 0.02, 0.02),
      new THREE.Vector3(-0.37, -0.46, 0),
      new THREE.Vector3(0.02, -0.68, -0.02),
      new THREE.Vector3(0.39, -0.46, 0),
      new THREE.Vector3(0.41, -0.06, 0.04),
      new THREE.Vector3(0.11, 0.14, 0.06),
      new THREE.Vector3(-0.29, 0.01, 0.03),
    ];
    const sixCurve = new THREE.CatmullRomCurve3(sixCurvePoints, false, 'centripetal', 0.5);

    const sixCoreTubeGeo = new THREE.TubeGeometry(
      sixCurve,
      isSoftwareGl ? 36 : 72,
      0.115,
      isSoftwareGl ? 10 : 18,
      false
    );
    const sixHaloTubeGeo = new THREE.TubeGeometry(
      sixCurve,
      isSoftwareGl ? 28 : 56,
      0.195,
      isSoftwareGl ? 8 : 14,
      false
    );
    const capGeo = new THREE.SphereGeometry(0.115, isSoftwareGl ? 10 : 16, isSoftwareGl ? 8 : 12);
    geometries.push(sixCoreTubeGeo, sixHaloTubeGeo, capGeo);

    const neonBlueCoreMat = new THREE.MeshPhysicalMaterial({
      color: 0x38bdf8,
      emissive: 0x00d4ff,
      emissiveIntensity: 2.2,
      roughness: 0.12,
      metalness: 0.25,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
    });
    const neonBlueHaloMat = new THREE.MeshBasicMaterial({
      color: 0x00d4ff,
      transparent: true,
      opacity: 0.24,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    materials.push(neonBlueCoreMat, neonBlueHaloMat);

    const sixCoreMesh = new THREE.Mesh(sixCoreTubeGeo, neonBlueCoreMat);
    const sixHaloMesh = new THREE.Mesh(sixHaloTubeGeo, neonBlueHaloMat);
    const capStart = new THREE.Mesh(capGeo, neonBlueCoreMat);
    capStart.position.copy(sixCurvePoints[0]);
    const capEnd = new THREE.Mesh(capGeo, neonBlueCoreMat);
    capEnd.position.copy(sixCurvePoints[sixCurvePoints.length - 1]);

    sixGroup.add(sixCoreMesh, sixHaloMesh, capStart, capEnd);

    // Subtle Starfield Dust Motes
    const starCount = isSoftwareGl ? 60 : 140;
    const starPositions = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      starPositions[i * 3] = (Math.random() - 0.5) * 14;
      starPositions[i * 3 + 1] = (Math.random() - 0.5) * 9;
      starPositions[i * 3 + 2] = -2 - Math.random() * 8;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
    geometries.push(starGeo);

    const starMat = new THREE.PointsMaterial({
      color: 0x7dd3fc,
      size: 0.035,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    materials.push(starMat);
    const stars = new THREE.Points(starGeo, starMat);
    scene.add(stars);

    const handleResize = () => {
      if (!container || !renderer) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / Math.max(1, h);
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    const startTime = performance.now();
    let rafId = 0;
    let disposed = false;

    const scheduleNext = (fn: () => void) => {
      if (isSoftwareGl) {
        rafId = requestAnimationFrame(() => {
          window.setTimeout(fn, 16);
        });
      } else {
        rafId = requestAnimationFrame(fn);
      }
    };

    const tick = () => {
      if (disposed || !renderer) return;
      const elapsedSec = (performance.now() - startTime) / 1000;

      // 1. Emblem entrance (0.0s -> 1.3s), then shift slightly left as "6" rises
      const enterT = easeOutCubic(elapsedSec / 1.25);
      const shiftT = easeOutCubic((elapsedSec - 1.75) / 0.7);

      emblemGroup.position.x = -0.82 * shiftT;
      emblemGroup.position.y = 0.52 + Math.sin(elapsedSec * 1.9) * 0.06;
      emblemGroup.position.z = -3.4 * (1 - enterT);
      emblemGroup.scale.setScalar(0.32 + 0.68 * enterT);

      // Crystalline rotation
      hexMesh.rotation.y = elapsedSec * 0.85 + (1 - enterT) * Math.PI * 1.4;
      hexMesh.rotation.x = Math.sin(elapsedSec * 0.9) * 0.22;
      coreMesh.rotation.y = -elapsedSec * 1.5;
      coreMesh.rotation.x = elapsedSec * 0.9;

      orbitRing1.rotation.z = elapsedSec * 0.65;
      orbitRing2.rotation.z = -elapsedSec * 0.48;

      for (let i = 0; i < orbitNodes.length; i++) {
        const a = elapsedSec * 1.4 + (i * Math.PI * 2) / 3;
        orbitNodes[i].position.set(
          Math.cos(a) * 1.38,
          Math.sin(a) * 0.58,
          Math.sin(a) * 1.15
        );
        orbitNodes[i].rotation.y = elapsedSec * 2.4;
      }

      // 2. Neon-blue "6" floats up afterwards (1.85s -> 3.05s)
      const sixRaw = (elapsedSec - 1.82) / 0.95;
      if (sixRaw > 0) {
        const sixEase = easeOutBack(Math.min(1, sixRaw));
        const sixScale = Math.max(0.001, Math.min(1.06, sixEase));
        sixGroup.scale.setScalar(sixScale);
        sixGroup.position.x = 1.18;
        sixGroup.position.y =
          -2.4 + (2.92 * easeOutCubic(Math.min(1, sixRaw))) + Math.sin(elapsedSec * 2.6) * 0.05;
        sixGroup.rotation.y = -0.22 + Math.sin(elapsedSec * 1.4) * 0.14;
        sixGroup.rotation.x = (1 - easeOutCubic(Math.min(1, sixRaw))) * 0.55;
        neonSixLight.intensity = 3.8 * easeOutCubic(Math.min(1, sixRaw));
        neonBlueHaloMat.opacity = 0.22 + 0.1 * Math.sin(elapsedSec * 5.0);
      }

      stars.rotation.y = elapsedSec * 0.04;
      renderer.render(scene, camera);
      scheduleNext(tick);
    };

    scheduleNext(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleResize);
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      envTarget.dispose();
      renderer?.dispose();
      if (renderer && renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [useLightBoot]);

  return (
    <div
      onClick={finishBoot}
      style={{ opacity: phaseOpacity }}
      className="fixed inset-0 z-[100000] bg-black select-none overflow-hidden transition-opacity duration-300 cursor-pointer"
    >
      {/* Pure 3D Three.js Stage (No backdrop-filter layered over WebGL canvas) */}
      <div ref={mountRef} className="absolute inset-0 w-full h-full" />

      {/* Graceful fallback if WebGL context is unavailable */}
      {webglFallback && (
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="w-24 h-24 rounded-3xl border-2 border-cyan-400/70 bg-cyan-500/15 shadow-[0_0_60px_rgba(0,212,255,0.45)] flex items-center justify-center text-4xl font-black text-cyan-300">
            G
          </div>
        </div>
      )}

      {/* Typography Reveal Overlay (Pure crisp alpha + transform, zero backdrop-filter) */}
      <div className="pointer-events-none absolute inset-x-0 bottom-[18%] flex flex-col items-center justify-center gap-2 px-6 text-center">
        <div
          style={{
            opacity: wordmarkVisible ? 1 : 0,
            transform: wordmarkVisible ? 'translateY(0px) scale(1)' : 'translateY(18px) scale(0.96)',
          }}
          className="transition-all duration-700 ease-out flex items-baseline justify-center gap-3"
        >
          <span className="text-3xl sm:text-5xl font-bold tracking-[0.14em] text-white drop-shadow-[0_0_24px_rgba(255,255,255,0.35)]">
            GlassiumOS
          </span>
          <span
            style={{
              opacity: sixBadgeVisible ? 1 : 0,
              transform: sixBadgeVisible ? 'translateY(0px) scale(1)' : 'translateY(22px) scale(0.75)',
              textShadow:
                '0 0 14px rgba(0,212,255,0.95), 0 0 32px rgba(56,189,248,0.85), 0 0 58px rgba(14,165,233,0.75)',
            }}
            className="text-4xl sm:text-6xl font-black text-[#38bdf8] transition-all duration-700 ease-out"
          >
            6
          </span>
        </div>

        <div
          style={{
            opacity: sixBadgeVisible ? 0.65 : 0,
            transform: sixBadgeVisible ? 'translateY(0px)' : 'translateY(8px)',
          }}
          className="text-[11px] font-mono tracking-[0.34em] uppercase text-sky-300/80 transition-all duration-700 delay-150"
        >
          GLASISPECT OPTICAL ENGINE · 6.0
        </div>
      </div>

      {/* Boot-time Performance Mode Selector (Non-blocking, never forced) */}
      {onSelectLiteMode && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute bottom-5 left-5 flex flex-wrap items-center gap-1.5 rounded-xl border border-white/15 bg-slate-950/85 p-1 text-[11px] text-white"
        >
          <button
            type="button"
            onClick={() => onSelectLiteMode(false)}
            className={`px-2.5 py-1 rounded-lg font-medium transition cursor-pointer ${
              !liteMode ? 'bg-white text-slate-950 font-semibold' : 'text-white/70 hover:text-white'
            }`}
          >
            {isJa ? '通常モード' : 'Standard'}
          </button>
          <button
            type="button"
            onClick={() => onSelectLiteMode(true)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-medium transition cursor-pointer ${
              liteMode ? 'bg-emerald-400 text-slate-950 font-semibold' : 'text-white/75 hover:text-white'
            }`}
          >
            <span>{isJa ? 'Liteモード' : 'Lite Mode'}</span>
            {recommendLite && (
              <span
                className={`rounded px-1 py-0.5 text-[9px] font-bold ${
                  liteMode ? 'bg-slate-950/15 text-slate-950' : 'bg-emerald-400/20 text-emerald-300'
                }`}
              >
                {isJa ? '推奨' : 'Rec'}
              </span>
            )}
          </button>
        </div>
      )}

      {/* Subtle Skip Affordance */}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          finishBoot();
        }}
        className="absolute bottom-6 right-6 px-3 py-1.5 rounded-lg text-[11px] font-mono text-white/40 hover:text-white/85 transition cursor-pointer"
      >
        SKIP
      </button>
    </div>
  );
};
