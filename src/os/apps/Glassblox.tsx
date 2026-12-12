import React, { useState, useEffect, useRef, useCallback } from 'react';
import * as THREE from 'three';
import { Icon } from '../Icon';
import { soundService } from '../soundService';
import { useOS } from '../OSContext';
import { resolveBackendUrl } from '../backendConfig';

type RunnerMode = 'web-client' | 'sandbox-3d';
type TransportMode = 'server-proxy' | 'render-proxy' | 'direct';

interface GlassbloxPreset {
  id: string;
  title: string;
  subtitle: string;
  url: string;
  badge: string;
  mode: RunnerMode;
  defaultTransport: TransportMode;
  accent: string;
}

const PRESET_CLIENTS: GlassbloxPreset[] = [
  {
    id: 'opmblox',
    title: 'Opmblox Web Client',
    subtitle: 'Web-based Roblox WASM / Browser Client',
    url: 'https://opmblox.com',
    badge: 'WASM / Web',
    mode: 'web-client',
    defaultTransport: 'server-proxy',
    accent: 'from-cyan-500 to-blue-600',
  },
  {
    id: 'nowgg-roblox',
    title: 'Now.gg Cloud Roblox',
    subtitle: 'Cloud-Streamed Mobile Roblox Runtime',
    url: 'https://now.gg/apps/roblox-corporation/5349/roblox.html',
    badge: 'Cloud GPU',
    mode: 'web-client',
    defaultTransport: 'render-proxy',
    accent: 'from-indigo-500 to-purple-600',
  },
  {
    id: 'bloxd',
    title: 'Bloxd.io Voxel World',
    subtitle: 'Instant Browser Voxel Parkour & Survival',
    url: 'https://bloxd.io',
    badge: 'Direct 60FPS',
    mode: 'web-client',
    defaultTransport: 'direct',
    accent: 'from-emerald-500 to-teal-600',
  },
  {
    id: 'roblox-discover',
    title: 'Roblox Discover Hub',
    subtitle: 'Browse Experiences & Place Launcher',
    url: 'https://www.roblox.com/discover',
    badge: 'Web Portal',
    mode: 'web-client',
    defaultTransport: 'server-proxy',
    accent: 'from-sky-500 to-cyan-600',
  },
  {
    id: 'glassblox-obby',
    title: 'Glassblox Obby 3D',
    subtitle: 'Built-in Three.js WASM Parkour Engine',
    url: 'local://obby-3d',
    badge: 'Native 3D',
    mode: 'sandbox-3d',
    defaultTransport: 'direct',
    accent: 'from-amber-400 to-orange-500',
  },
];

interface SavedPlace {
  id: string;
  name: string;
  url: string;
}

const STORAGE_KEY = 'glassblox_saved_places_v1';
const RENDER_BACKEND = 'https://glassiumos-backend-2.onrender.com';

function buildClientSrc(rawUrl: string, transport: TransportMode): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('local://')) return '';
  const normalized = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  if (transport === 'direct') return normalized;
  if (transport === 'render-proxy') {
    return `${RENDER_BACKEND}/api/proxy?url=${encodeURIComponent(normalized)}`;
  }
  return resolveBackendUrl(`/api/proxy?url=${encodeURIComponent(normalized)}`);
}

// ============================================================================
// Built-in Three.js 3D Roblox-Style Obby & Voxel Sandbox Canvas
// ============================================================================
function GlassbloxObbyViewport({
  onScoreChange,
  onCheckpointChange,
  onWin,
}: {
  onScoreChange: (coins: number) => void;
  onCheckpointChange: (cp: number) => void;
  onWin: (elapsedSec: number) => void;
}) {
  const mountRef = useRef<HTMLDivElement>(null);
  const [focusedHint, setFocusedHint] = useState(true);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = container.clientWidth || 800;
    const height = container.clientHeight || 500;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0b162c);
    scene.fog = new THREE.FogExp2(0x0b162c, 0.016);

    const camera = new THREE.PerspectiveCamera(65, width / height, 0.1, 220);
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    container.appendChild(renderer.domElement);

    // Lighting
    const hemi = new THREE.HemisphereLight(0x93c5fd, 0x1e293b, 0.9);
    scene.add(hemi);
    const dir = new THREE.DirectionalLight(0xffffff, 1.15);
    dir.position.set(16, 28, 18);
    dir.castShadow = true;
    scene.add(dir);

    // Subtle Starfield Grid below
    const grid = new THREE.GridHelper(180, 45, 0x06b6d4, 0x1e293b);
    grid.position.y = -8;
    scene.add(grid);

    interface PlatformBox {
      x: number;
      y: number;
      z: number;
      w: number;
      h: number;
      d: number;
      mesh: THREE.Mesh;
      moveAxis?: 'x' | 'z';
      moveAmp?: number;
      moveSpeed?: number;
      baseX: number;
      baseZ: number;
      checkpointIndex?: number;
      isGoal?: boolean;
    }

    const platforms: PlatformBox[] = [];
    const addPlatform = (
      x: number,
      y: number,
      z: number,
      w: number,
      h: number,
      d: number,
      color: number,
      opts?: { moveAxis?: 'x' | 'z'; moveAmp?: number; moveSpeed?: number; checkpointIndex?: number; isGoal?: boolean }
    ) => {
      const geo = new THREE.BoxGeometry(w, h, d);
      const mat = new THREE.MeshStandardMaterial({
        color,
        roughness: 0.35,
        metalness: 0.18,
        emissive: opts?.isGoal ? 0xf59e0b : opts?.checkpointIndex ? 0x06b6d4 : 0x000000,
        emissiveIntensity: opts?.isGoal || opts?.checkpointIndex ? 0.35 : 0,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(x, y, z);
      mesh.receiveShadow = true;
      scene.add(mesh);
      platforms.push({
        x,
        y,
        z,
        w,
        h,
        d,
        mesh,
        baseX: x,
        baseZ: z,
        ...opts,
      });
    };

    // Build Obby Stages (Checkpoints 1 -> 5)
    addPlatform(0, 0, 0, 7, 1, 7, 0x0ea5e9, { checkpointIndex: 1 });
    addPlatform(0, 0.4, -7.5, 3.2, 0.8, 3.2, 0x38bdf8);
    addPlatform(0, 0.9, -13, 3.2, 0.8, 3.2, 0x818cf8);
    addPlatform(3.5, 1.4, -18.5, 3.4, 0.8, 3.4, 0xa855f7, { moveAxis: 'x', moveAmp: 3.0, moveSpeed: 1.4 });
    addPlatform(0, 2.0, -24.5, 6, 1, 6, 0x10b981, { checkpointIndex: 2 });

    addPlatform(-3.5, 2.6, -31, 2.8, 0.8, 2.8, 0x22d3ee);
    addPlatform(3.5, 3.1, -36, 2.8, 0.8, 2.8, 0x22d3ee);
    addPlatform(0, 3.6, -42, 3.5, 0.8, 4.5, 0xec4899, { moveAxis: 'z', moveAmp: 2.2, moveSpeed: 1.7 });
    addPlatform(0, 4.2, -50, 6.5, 1, 6.5, 0x06b6d4, { checkpointIndex: 3 });

    addPlatform(0, 4.8, -57.5, 2.6, 0.8, 2.6, 0xf43f5e);
    addPlatform(0, 5.4, -63.5, 2.6, 0.8, 2.6, 0xfb923c);
    addPlatform(0, 6.0, -70, 7.5, 1.2, 7.5, 0xfacc15, { checkpointIndex: 4, isGoal: true });

    // Coins along platforms
    interface CoinItem {
      mesh: THREE.Mesh;
      collected: boolean;
    }
    const coins: CoinItem[] = [];
    const coinGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.14, 16);
    const coinMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.45,
      metalness: 0.65,
      roughness: 0.2,
    });
    const coinPositions: [number, number, number][] = [
      [0, 1.6, -7.5],
      [0, 2.1, -13],
      [0, 3.2, -24.5],
      [-3.5, 3.8, -31],
      [3.5, 4.3, -36],
      [0, 5.4, -50],
      [0, 6.0, -57.5],
      [0, 6.6, -63.5],
    ];
    coinPositions.forEach(([cx, cy, cz]) => {
      const m = new THREE.Mesh(coinGeo, coinMat);
      m.rotation.z = Math.PI / 2;
      m.position.set(cx, cy, cz);
      scene.add(m);
      coins.push({ mesh: m, collected: false });
    });

    // Blocky Roblox-inspired R6 Character Avatar
    const playerGroup = new THREE.Group();
    const torso = new THREE.Mesh(
      new THREE.BoxGeometry(0.95, 1.15, 0.52),
      new THREE.MeshStandardMaterial({ color: 0x06b6d4, roughness: 0.4 })
    );
    torso.position.y = 1.35;
    torso.castShadow = true;
    const head = new THREE.Mesh(
      new THREE.BoxGeometry(0.68, 0.68, 0.68),
      new THREE.MeshStandardMaterial({ color: 0xfde047, roughness: 0.35 })
    );
    head.position.y = 2.3;
    const leftLeg = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.85, 0.45),
      new THREE.MeshStandardMaterial({ color: 0x334155 })
    );
    leftLeg.position.set(-0.24, 0.425, 0);
    const rightLeg = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.85, 0.45),
      new THREE.MeshStandardMaterial({ color: 0x334155 })
    );
    rightLeg.position.set(0.24, 0.425, 0);
    const leftArm = new THREE.Mesh(
      new THREE.BoxGeometry(0.36, 1.0, 0.42),
      new THREE.MeshStandardMaterial({ color: 0xfde047 })
    );
    leftArm.position.set(-0.72, 1.35, 0);
    const rightArm = new THREE.Mesh(
      new THREE.BoxGeometry(0.36, 1.0, 0.42),
      new THREE.MeshStandardMaterial({ color: 0xfde047 })
    );
    rightArm.position.set(0.72, 1.35, 0);

    playerGroup.add(torso, head, leftLeg, rightLeg, leftArm, rightArm);
    scene.add(playerGroup);

    // Player physics & state
    const pos = new THREE.Vector3(0, 1.2, 0);
    const vel = new THREE.Vector3(0, 0, 0);
    let respawnPoint = new THREE.Vector3(0, 1.2, 0);
    let currentCp = 1;
    let coinCount = 0;
    let won = false;
    const startTime = performance.now();
    let grounded = false;
    let camYaw = 0;
    let camPitch = 0.34;
    let isOrbiting = false;
    let lastMouse = { x: 0, y: 0 };

    const keys = new Set<string>();
    const onKeyDown = (e: KeyboardEvent) => {
      keys.add(e.code);
      if (e.code === 'Space' && grounded) {
        vel.y = 9.4;
        grounded = false;
        soundService.playClick();
      }
      if (e.code === 'KeyR') {
        pos.copy(respawnPoint);
        vel.set(0, 0, 0);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => keys.delete(e.code);

    const onPointerDown = (e: PointerEvent) => {
      isOrbiting = true;
      lastMouse = { x: e.clientX, y: e.clientY };
      setFocusedHint(false);
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!isOrbiting) return;
      const dx = e.clientX - lastMouse.x;
      const dy = e.clientY - lastMouse.y;
      lastMouse = { x: e.clientX, y: e.clientY };
      camYaw -= dx * 0.0065;
      camPitch = Math.max(0.08, Math.min(1.15, camPitch + dy * 0.005));
    };
    const onPointerUp = () => {
      isOrbiting = false;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    const domEl = renderer.domElement;
    domEl.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);

    const handleResize = () => {
      if (!container) return;
      const nw = container.clientWidth || 800;
      const nh = container.clientHeight || 500;
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh);
    };
    const resizeObs = new ResizeObserver(handleResize);
    resizeObs.observe(container);

    let animId = 0;
    let prevTime = performance.now();

    const animate = (now: number) => {
      animId = requestAnimationFrame(animate);
      const dt = Math.min(0.05, (now - prevTime) / 1000);
      prevTime = now;
      const elapsedSec = (now - startTime) / 1000;

      // Update moving platforms
      for (const p of platforms) {
        if (p.moveAxis === 'x' && p.moveAmp && p.moveSpeed) {
          p.x = p.baseX + Math.sin(elapsedSec * p.moveSpeed) * p.moveAmp;
          p.mesh.position.x = p.x;
        } else if (p.moveAxis === 'z' && p.moveAmp && p.moveSpeed) {
          p.z = p.baseZ + Math.sin(elapsedSec * p.moveSpeed) * p.moveAmp;
          p.mesh.position.z = p.z;
        }
      }

      // Movement input relative to camera yaw
      let moveF = 0;
      let moveR = 0;
      if (keys.has('KeyW') || keys.has('ArrowUp')) moveF += 1;
      if (keys.has('KeyS') || keys.has('ArrowDown')) moveF -= 1;
      if (keys.has('KeyD') || keys.has('ArrowRight')) moveR += 1;
      if (keys.has('KeyA') || keys.has('ArrowLeft')) moveR -= 1;

      const sinY = Math.sin(camYaw);
      const cosY = Math.cos(camYaw);
      const dirX = -sinY * moveF + cosY * moveR;
      const dirZ = -cosY * moveF - sinY * moveR;
      const len = Math.hypot(dirX, dirZ);

      const moveSpeed = 7.4;
      if (len > 0.01) {
        const nx = dirX / len;
        const nz = dirZ / len;
        pos.x += nx * moveSpeed * dt;
        pos.z += nz * moveSpeed * dt;
        playerGroup.rotation.y = Math.atan2(nx, nz);

        const swing = Math.sin(elapsedSec * 12) * 0.55;
        leftLeg.rotation.x = swing;
        rightLeg.rotation.x = -swing;
        leftArm.rotation.x = -swing * 0.8;
        rightArm.rotation.x = swing * 0.8;
      } else {
        leftLeg.rotation.x *= 0.82;
        rightLeg.rotation.x *= 0.82;
        leftArm.rotation.x *= 0.82;
        rightArm.rotation.x *= 0.82;
      }

      // Gravity & Platform collision
      vel.y -= 23 * dt;
      const nextY = pos.y + vel.y * dt;
      grounded = false;

      for (const p of platforms) {
        const halfW = p.w / 2 + 0.35;
        const halfD = p.d / 2 + 0.35;
        const topY = p.y + p.h / 2;
        if (Math.abs(pos.x - p.x) <= halfW && Math.abs(pos.z - p.z) <= halfD) {
          if (pos.y >= topY - 0.35 && nextY <= topY + 0.05 && vel.y <= 0) {
            pos.y = topY;
            vel.y = 0;
            grounded = true;
            if (p.checkpointIndex && p.checkpointIndex > currentCp) {
              currentCp = p.checkpointIndex;
              respawnPoint = new THREE.Vector3(p.x, topY + 0.8, p.z);
              onCheckpointChange(currentCp);
              soundService.playNotify();
            }
            if (p.isGoal && !won) {
              won = true;
              soundService.playOpen();
              onWin(Math.round(elapsedSec * 10) / 10);
            }
            break;
          }
        }
      }
      if (!grounded) {
        pos.y = nextY;
      }

      // Void fall respawn
      if (pos.y < -10) {
        pos.copy(respawnPoint);
        vel.set(0, 0, 0);
      }

      // Collect coins
      for (const c of coins) {
        if (c.collected) continue;
        c.mesh.rotation.y += 2.6 * dt;
        if (pos.distanceTo(c.mesh.position) < 1.35) {
          c.collected = true;
          c.mesh.visible = false;
          coinCount += 1;
          onScoreChange(coinCount);
          soundService.playNotify();
        }
      }

      playerGroup.position.copy(pos);

      // Orbit camera follow
      const camDist = 7.8;
      const cx = pos.x + Math.sin(camYaw) * Math.cos(camPitch) * camDist;
      const cy = pos.y + 1.8 + Math.sin(camPitch) * camDist;
      const cz = pos.z + Math.cos(camYaw) * Math.cos(camPitch) * camDist;
      camera.position.lerp(new THREE.Vector3(cx, cy, cz), 0.22);
      camera.lookAt(pos.x, pos.y + 1.4, pos.z);

      renderer.render(scene, camera);
    };

    animId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(animId);
      resizeObs.disconnect();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      domEl.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      renderer.dispose();
      if (domEl.parentNode === container) {
        container.removeChild(domEl);
      }
    };
  }, [onCheckpointChange, onScoreChange, onWin]);

  return (
    <div className="relative w-full h-full bg-slate-950 overflow-hidden">
      <div ref={mountRef} className="w-full h-full cursor-grab active:cursor-grabbing" />
      <div className="pointer-events-none absolute bottom-3 left-3 flex flex-wrap items-center gap-2 text-[11px] bg-black/60 backdrop-blur-md border border-white/15 rounded-xl px-3 py-1.5 text-white/85">
        <span className="font-mono text-cyan-300 font-bold">WASD / 矢印</span> 移動 ·{' '}
        <span className="font-mono text-cyan-300 font-bold">Space</span> ジャンプ ·{' '}
        <span className="font-mono text-cyan-300 font-bold">ドラッグ</span> カメラ回転 ·{' '}
        <span className="font-mono text-cyan-300 font-bold">R</span> リスポーン
      </div>
      {focusedHint && (
        <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 px-3.5 py-1.5 rounded-full bg-cyan-500/20 border border-cyan-400/40 text-cyan-200 text-[11px] font-semibold backdrop-blur-md">
          画面をクリック＆ドラッグして視点操作 / Spaceキーでジャンプ
        </div>
      )}
    </div>
  );
}

// ============================================================================
// Main Glassblox Dedicated App
// ============================================================================
export function GlassbloxApp() {
  const { openApp, triggerDynamicIsland } = useOS();
  const [selectedPreset, setSelectedPreset] = useState<GlassbloxPreset>(PRESET_CLIENTS[0]);
  const [runnerMode, setRunnerMode] = useState<RunnerMode>(PRESET_CLIENTS[0].mode);
  const [transport, setTransport] = useState<TransportMode>(PRESET_CLIENTS[0].defaultTransport);
  const [urlInput, setUrlInput] = useState(PRESET_CLIENTS[0].url);
  const [activeUrl, setActiveUrl] = useState(PRESET_CLIENTS[0].url);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [isLoadingFrame, setIsLoadingFrame] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Obby 3D stats
  const [coins, setCoins] = useState(0);
  const [checkpoint, setCheckpoint] = useState(1);
  const [clearTime, setClearTime] = useState<number | null>(null);
  const [obbyRunKey, setObbyRunKey] = useState(0);

  // Hardware capability diagnostics
  const [hwCaps] = useState(() => {
    let webgl2 = false;
    try {
      const c = document.createElement('canvas');
      webgl2 = Boolean(c.getContext('webgl2'));
    } catch {
      webgl2 = false;
    }
    return {
      webgl2,
      wasm: typeof WebAssembly !== 'undefined',
      sharedArrayBuffer: typeof SharedArrayBuffer !== 'undefined',
    };
  });

  const [savedPlaces, setSavedPlaces] = useState<SavedPlace[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return JSON.parse(raw);
    } catch {
      // ignore
    }
    return [
      { id: 'place-opm', name: 'Opmblox Client', url: 'https://opmblox.com' },
      { id: 'place-bloxd', name: 'Bloxd.io Voxel', url: 'https://bloxd.io' },
    ];
  });

  const containerRef = useRef<HTMLDivElement>(null);

  const selectPreset = (preset: GlassbloxPreset) => {
    soundService.playClick();
    setSelectedPreset(preset);
    setRunnerMode(preset.mode);
    setTransport(preset.defaultTransport);
    setUrlInput(preset.url);
    setActiveUrl(preset.url);
    setIsLoadingFrame(preset.mode === 'web-client');
    setReloadNonce((n) => n + 1);
  };

  const handleLaunchCustomUrl = (e: React.FormEvent) => {
    e.preventDefault();
    if (!urlInput.trim()) return;
    soundService.playOpen();
    setRunnerMode('web-client');
    setActiveUrl(urlInput.trim());
    setIsLoadingFrame(true);
    setReloadNonce((n) => n + 1);
  };

  const handleSavePlace = () => {
    if (!urlInput.trim() || urlInput.startsWith('local://')) return;
    const clean = urlInput.trim();
    const label = clean.replace(/^https?:\/\//i, '').split('/')[0] || 'Custom Place';
    const next = [{ id: `pl-${Date.now()}`, name: label, url: clean }, ...savedPlaces.filter((p) => p.url !== clean)].slice(0, 8);
    setSavedPlaces(next);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    triggerDynamicIsland('Glassblox', `${label} をブックマークに保存しました`, 'Bookmark');
  };

  const toggleFullscreen = useCallback(async () => {
    soundService.playClick();
    try {
      if (!document.fullscreenElement && containerRef.current) {
        await containerRef.current.requestFullscreen();
        setIsFullscreen(true);
      } else if (document.fullscreenElement) {
        await document.exitFullscreen();
        setIsFullscreen(false);
      }
    } catch {
      setIsFullscreen((v) => !v);
    }
  }, []);

  const iframeSrc = buildClientSrc(activeUrl, transport);

  return (
    <div
      ref={containerRef}
      className="h-full w-full flex flex-col bg-slate-950/90 text-white select-none overflow-hidden"
    >
      {/* Top Frosted Glass Header */}
      <div className="h-14 px-4 border-b border-white/10 bg-black/45 backdrop-blur-2xl flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          {/* Custom Glassblox Isometric Brick Emblem */}
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-cyan-400 via-sky-500 to-indigo-600 flex items-center justify-center shadow-lg shadow-cyan-500/25 shrink-0">
            <svg viewBox="0 0 24 24" className="w-5 h-5 text-slate-950" fill="currentColor">
              <path d="M5.4 3.6L20.4 7.7L16.3 22.7L1.3 18.6L5.4 3.6ZM9.9 9.9L8.9 13.7L12.7 14.7L13.7 10.9L9.9 9.9Z" />
            </svg>
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-black text-sm tracking-tight text-white">Glassblox</span>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-cyan-500/20 text-cyan-300 border border-cyan-400/30 font-bold">
                Web & WASM Runtime
              </span>
            </div>
            <div className="text-[10px] text-white/55 truncate">
              Opmblox / Web Roblox クライアント ＆ 内蔵3D Obby サンドボックス
            </div>
          </div>
        </div>

        {/* Hardware & Engine Status Indicators */}
        <div className="flex items-center gap-2 shrink-0">
          <div className="hidden md:flex items-center gap-1.5 text-[10px] font-mono">
            <span
              className={`px-2 py-1 rounded-lg border ${
                hwCaps.webgl2
                  ? 'bg-emerald-500/15 border-emerald-400/30 text-emerald-300'
                  : 'bg-amber-500/15 border-amber-400/30 text-amber-300'
              }`}
            >
              WebGL2 {hwCaps.webgl2 ? 'ON' : 'OFF'}
            </span>
            <span
              className={`px-2 py-1 rounded-lg border ${
                hwCaps.wasm
                  ? 'bg-cyan-500/15 border-cyan-400/30 text-cyan-300'
                  : 'bg-rose-500/15 border-rose-400/30 text-rose-300'
              }`}
            >
              WASM {hwCaps.wasm ? 'READY' : 'N/A'}
            </span>
          </div>

          <button
            type="button"
            onClick={() => setRunnerMode(runnerMode === 'web-client' ? 'sandbox-3d' : 'web-client')}
            className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
          >
            <Icon name={runnerMode === 'web-client' ? 'Gamepad2' : 'Globe'} size={14} className="text-cyan-300" />
            <span>{runnerMode === 'web-client' ? '3D Obbyに切替' : 'Webクライアント'}</span>
          </button>

          <button
            type="button"
            onClick={toggleFullscreen}
            className="p-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-white transition cursor-pointer"
            title={isFullscreen ? 'フルスクリーン解除' : '全画面モード'}
          >
            <Icon name={isFullscreen ? 'Minimize2' : 'Maximize2'} size={14} />
          </button>
        </div>
      </div>

      {/* Main Split Workspace */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Left Game Selector & Transport Rail */}
        <div className="w-64 bg-black/35 backdrop-blur-xl border-r border-white/10 flex flex-col justify-between p-3 overflow-y-auto shrink-0">
          <div className="space-y-4">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-widest text-white/45 px-1 mb-2">
                Clients & Experiences
              </div>
              <div className="space-y-1.5">
                {PRESET_CLIENTS.map((item) => {
                  const isActive = selectedPreset.id === item.id && (item.mode === runnerMode);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => selectPreset(item)}
                      className={`w-full p-2.5 rounded-2xl border text-left transition cursor-pointer ${
                        isActive
                          ? 'bg-cyan-500/20 border-cyan-400/50 shadow-lg'
                          : 'bg-white/[0.04] border-white/10 hover:bg-white/[0.09]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1 mb-0.5">
                        <span className="text-xs font-bold text-white truncate">{item.title}</span>
                        <span
                          className={`text-[9px] font-mono px-1.5 py-0.5 rounded bg-gradient-to-r ${item.accent} text-white font-bold shrink-0`}
                        >
                          {item.badge}
                        </span>
                      </div>
                      <div className="text-[10px] text-white/55 truncate">{item.subtitle}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Proxy Transport Mode */}
            <div>
              <div className="text-[10px] font-bold uppercase tracking-widest text-white/45 px-1 mb-2">
                Web Runner Transport
              </div>
              <div className="grid grid-cols-1 gap-1.5">
                {[
                  { id: 'server-proxy' as const, label: 'Glassium Proxy (/api/proxy)', desc: '標準プロキシ経由' },
                  { id: 'render-proxy' as const, label: 'Render Cloud Relay', desc: 'Renderバックエンド中継' },
                  { id: 'direct' as const, label: 'Direct WASM Embed', desc: 'プロキシなし直接接続' },
                ].map((tr) => (
                  <button
                    key={tr.id}
                    type="button"
                    onClick={() => {
                      soundService.playClick();
                      setTransport(tr.id);
                      setReloadNonce((n) => n + 1);
                    }}
                    className={`px-2.5 py-2 rounded-xl border text-left transition cursor-pointer ${
                      transport === tr.id
                        ? 'bg-indigo-500/25 border-indigo-400/50 text-white'
                        : 'bg-white/[0.03] border-white/10 text-white/65 hover:bg-white/[0.08]'
                    }`}
                  >
                    <div className="text-[11px] font-bold">{tr.label}</div>
                    <div className="text-[9px] text-white/45">{tr.desc}</div>
                  </button>
                ))}
              </div>
            </div>

            {/* Saved Places */}
            <div>
              <div className="text-[10px] font-bold uppercase tracking-widest text-white/45 px-1 mb-1.5">
                Saved Web Clients
              </div>
              <div className="space-y-1">
                {savedPlaces.map((pl) => (
                  <button
                    key={pl.id}
                    type="button"
                    onClick={() => {
                      soundService.playClick();
                      setRunnerMode('web-client');
                      setUrlInput(pl.url);
                      setActiveUrl(pl.url);
                      setIsLoadingFrame(true);
                      setReloadNonce((n) => n + 1);
                    }}
                    className="w-full px-2.5 py-1.5 rounded-xl bg-white/[0.04] hover:bg-white/10 border border-white/10 flex items-center justify-between text-[11px] text-white/80 cursor-pointer"
                  >
                    <span className="truncate">{pl.name}</span>
                    <Icon name="Play" size={11} className="text-cyan-300 shrink-0" />
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="pt-3 border-t border-white/10 text-[10px] text-white/45 leading-relaxed">
            外部サイトが接続を拒否する場合は、左側の「Web Runner Transport」を切り替えるか、「Glassblox Obby 3D」を起動してください。
          </div>
        </div>

        {/* Right Runner Canvas */}
        <div className="flex-1 flex flex-col min-w-0 bg-slate-900/50">
          {runnerMode === 'web-client' ? (
            <>
              {/* Address / Launch Bar */}
              <form
                onSubmit={handleLaunchCustomUrl}
                className="p-2.5 border-b border-white/10 bg-black/30 flex items-center gap-2 shrink-0"
              >
                <div className="flex-1 flex items-center gap-2 bg-white/10 border border-white/15 focus-within:border-cyan-400 rounded-xl px-3 py-1.5">
                  <Icon name="ShieldCheck" size={14} className="text-cyan-300 shrink-0" />
                  <input
                    type="text"
                    value={urlInput}
                    onChange={(e) => setUrlInput(e.target.value)}
                    placeholder="https://opmblox.com または Web Roblox URL..."
                    className="flex-1 bg-transparent text-xs text-white outline-none placeholder:text-white/40 font-mono"
                  />
                </div>
                <button
                  type="submit"
                  className="px-3.5 py-1.5 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-black text-xs transition cursor-pointer"
                >
                  Launch
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsLoadingFrame(true);
                    setReloadNonce((n) => n + 1);
                  }}
                  className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition cursor-pointer"
                  title="再読み込み"
                >
                  <Icon name="RotateCw" size={13} />
                </button>
                <button
                  type="button"
                  onClick={handleSavePlace}
                  className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-amber-300 transition cursor-pointer"
                  title="お気に入りに保存"
                >
                  <Icon name="Star" size={13} />
                </button>
                <button
                  type="button"
                  onClick={() => openApp('browser', { payload: { url: activeUrl } })}
                  className="px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-[11px] font-semibold text-white/85 flex items-center gap-1 transition cursor-pointer"
                  title="Glassium ブラウザで開く"
                >
                  <Icon name="ExternalLink" size={12} />
                  <span>Browser</span>
                </button>
              </form>

              {/* Web Client Sandbox Frame */}
              <div className="relative flex-1 bg-black">
                {isLoadingFrame && (
                  <div className="pointer-events-none absolute top-3 right-3 z-20 px-3 py-1.5 rounded-xl bg-slate-900/90 border border-cyan-400/30 text-xs text-cyan-200 flex items-center gap-2 shadow-xl">
                    <span className="w-2 h-2 rounded-full bg-cyan-400 animate-ping" />
                    <span>Loading {activeUrl}...</span>
                  </div>
                )}
                {iframeSrc ? (
                  <iframe
                    key={`${iframeSrc}-${reloadNonce}`}
                    src={iframeSrc}
                    onLoad={() => setIsLoadingFrame(false)}
                    title="Glassblox Web Client Sandbox"
                    className="w-full h-full border-0 bg-white"
                    sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-modals allow-pointer-lock"
                    allow="autoplay; fullscreen; gamepad; pointer-lock"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center gap-3 text-white/50 text-xs">
                    <Icon name="Gamepad2" size={32} className="text-cyan-400" />
                    <div>URLを入力して Launch を押すか、3D Obby モードをお試しください</div>
                  </div>
                )}
              </div>
            </>
          ) : (
            /* Native Three.js Obby Sandbox */
            <div className="flex-1 flex flex-col min-h-0">
              <div className="h-11 px-4 border-b border-white/10 bg-black/35 flex items-center justify-between text-xs shrink-0">
                <div className="flex items-center gap-4">
                  <span className="font-bold text-amber-300 flex items-center gap-1.5">
                    <Icon name="Sparkles" size={14} />
                    Coins: <span className="font-mono">{coins} / 8</span>
                  </span>
                  <span className="font-bold text-cyan-300 flex items-center gap-1.5">
                    <Icon name="MapPin" size={14} />
                    Checkpoint: <span className="font-mono">{checkpoint} / 4</span>
                  </span>
                  {clearTime !== null && (
                    <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 font-bold">
                      GOAL! {clearTime}s
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setCoins(0);
                    setCheckpoint(1);
                    setClearTime(null);
                    setObbyRunKey((k) => k + 1);
                  }}
                  className="px-3 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-white font-semibold cursor-pointer"
                >
                  コースをリセット
                </button>
              </div>
              <div className="flex-1 min-h-0">
                <GlassbloxObbyViewport
                  key={obbyRunKey}
                  onScoreChange={setCoins}
                  onCheckpointChange={setCheckpoint}
                  onWin={(sec) => {
                    setClearTime(sec);
                    triggerDynamicIsland('Glassblox Obby Clear!', `${sec}秒でゴール達成！`, 'Sparkles');
                  }}
                />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default GlassbloxApp;
