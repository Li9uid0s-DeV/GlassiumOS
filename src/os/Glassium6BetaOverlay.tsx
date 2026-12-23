import React, { useEffect, useState, useRef } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useOS } from './OSContext';
import { AppId } from './types';
import { Icon } from './Icon';
import { AppLogo } from './AppLogo';
import {
  GLASISPECT_MATERIALS,
  Glassium6BetaConfig,
  loadGlassium6BetaConfig,
  saveGlassium6BetaConfig,
  materialAcousticSynth,
  buildGlasispectSurfaceStyle,
} from './glasispectMaterialEngine';
import { CloudFogTaskbarCanvas, CloudEdge } from './CloudFogTaskbarCanvas';

export const PINNABLE_APPS_CATALOG: { appId: AppId; labelJa: string; labelEn: string; icon: string }[] = [
  { appId: 'browser', labelJa: 'ブラウザ', labelEn: 'Browser', icon: 'browser' },
  { appId: 'entertainment', labelJa: 'エンターテインメント', labelEn: 'Entertainment', icon: 'entertainment' },
  { appId: 'synth', labelJa: 'ミュージック', labelEn: 'Music', icon: 'synth' },
  { appId: 'notepad', labelJa: 'エディタ', labelEn: 'Editor', icon: 'notepad' },
  { appId: 'terminal', labelJa: 'ターミナル', labelEn: 'Terminal', icon: 'terminal' },
  { appId: 'explorer', labelJa: 'ファイル', labelEn: 'Files', icon: 'explorer' },
  { appId: 'calculator', labelJa: '電卓', labelEn: 'Calculator', icon: 'calculator' },
  { appId: 'weather', labelJa: '天気', labelEn: 'Weather', icon: 'weather' },
  { appId: 'calendar', labelJa: 'カレンダー', labelEn: 'Calendar', icon: 'calendar' },
  { appId: 'clock', labelJa: '時計・タイマー', labelEn: 'Clock', icon: 'clock' },
  { appId: 'game', labelJa: 'ゲーム', labelEn: 'Games', icon: 'game' },
  { appId: 'paint', labelJa: 'お絵かきスタジオ', labelEn: 'Spect Studio', icon: 'paint' },
  { appId: 'studio', labelJa: 'Glassium スタジオ', labelEn: 'Glassium Studio', icon: 'studio' },
  { appId: 'taskmanager', labelJa: 'タスクマネージャー', labelEn: 'Task Manager', icon: 'taskmanager' },
  { appId: 'appstore', labelJa: 'アプリストア', labelEn: 'App Store', icon: 'appstore' },
  { appId: 'ai', labelJa: 'AI アシスタント', labelEn: 'AI Assistant', icon: 'ai' },
  { appId: 'settings', labelJa: '設定', labelEn: 'Settings', icon: 'settings' },
];

const CURATED_NEWS_ITEMS = [
  {
    id: 'n1',
    categoryJa: 'テクノロジー',
    categoryEn: 'Technology',
    titleJa: 'GlassiumOS 6 future（ベータ）— Glasispect UI 2: Material 光学・音響エンジン公開',
    titleEn: 'GlassiumOS 6 future (BETA) — Glasispect UI 2: Material Optical & Acoustic Engine',
    summaryJa: 'マウスカーソルを光源としたリアルタイム乱反射と、12種の宝石・自然マテリアルによるプロシージャル音響合成を搭載。',
    summaryEn: 'Real-time cursor-based diffuse reflection paired with procedural acoustic synthesis across 12 gemstone and natural materials.',
    timeJa: '10分前',
    timeEn: '10m ago',
  },
  {
    id: 'n2',
    categoryJa: 'デザイン',
    categoryEn: 'Design',
    titleJa: 'Cloud / Fog タスクバーと Side Dock カスタマイズ機能がベータ提供開始',
    titleEn: 'Cloud / Fog Taskbar & Side Dock Customization Now in Beta',
    summaryJa: 'マウスを下部に移動すると雲が凝結して現れる Cloud/Fog モードや、最大9個のアプリ固定・AI/ニュース/検索表示切替に対応。',
    summaryEn: 'Includes Cloud/Fog condensation on bottom hover, up to 9 pinned apps, and toggles for AI, News, and Search.',
    timeJa: '32分前',
    timeEn: '32m ago',
  },
  {
    id: 'n3',
    categoryJa: 'サイエンス',
    categoryEn: 'Science',
    titleJa: '次世代メタマテリアル光学シミュレーションとブラウザ Web Audio 物理音源の融合',
    titleEn: 'Metamaterial Optics Meets Real-Time Web Audio Physical Synthesis',
    summaryJa: 'ルビー・サファイア・ダイヤモンドなどの屈折率と、鉄・革・水・氷・葉・木の摩擦音響特性をリアルタイム再現。',
    summaryEn: 'Simulates gemstone refractive optics alongside physical friction acoustics for iron, leather, water, ice, leaves, and wood.',
    timeJa: '1時間前',
    timeEn: '1h ago',
  },
  {
    id: 'n4',
    categoryJa: 'エンターテインメント',
    categoryEn: 'Entertainment',
    titleJa: 'Bing 日替わり自然壁紙がマルチCDN対応でデスクトップ＆ロック画面に完全対応',
    titleEn: 'Bing Daily Nature Wallpapers Now Powered by Multi-CDN Across Desktop & Lock Screen',
    summaryJa: '高精細な自然フォトを安定配信し、デスクトップ背景とロック画面の双方にシームレス適用します。',
    summaryEn: 'Delivers high-resolution daily nature photography seamlessly to both desktop and lock screen.',
    timeJa: '2時間前',
    timeEn: '2h ago',
  },
];

/**
 * Global Mouse Light Source & Diffuse Reflection + Material Sound Controller
 */
export const Glassium6MaterialLightOverlay: React.FC = () => {
  const { volume, soundEnabled, uiStyle } = useOS();
  const [cfg, setCfg] = useState<Glassium6BetaConfig>(() => loadGlassium6BetaConfig());
  const [cursor, setCursor] = useState<{ x: number; y: number; speed: number; isDown: boolean }>({
    x: typeof window !== 'undefined' ? window.innerWidth / 2 : 600,
    y: typeof window !== 'undefined' ? window.innerHeight / 2 : 400,
    speed: 0,
    isDown: false,
  });
  const lastPosRef = useRef<{ x: number; y: number; t: number }>({ x: 0, y: 0, t: 0 });

  useEffect(() => {
    const onCfgChange = () => setCfg(loadGlassium6BetaConfig());
    window.addEventListener('glassium6-beta-config-changed', onCfgChange);
    return () => window.removeEventListener('glassium6-beta-config-changed', onCfgChange);
  }, []);

  const materialEngineActive =
    uiStyle === 'glasispect2-material' ||
    (cfg.betaEnabled && cfg.uiDesignStyle === 'glasispect-material');

  // Sync active Material 2 PBR colors & category to root CSS custom properties for Dock & Floating Panels
  useEffect(() => {
    const activeMat = GLASISPECT_MATERIALS[cfg.activeMaterial] || GLASISPECT_MATERIALS.ruby;
    const root = document.documentElement;
    root.style.setProperty('--mat2-rgb', `${activeMat.rgb[0]}, ${activeMat.rgb[1]}, ${activeMat.rgb[2]}`);
    root.style.setProperty('--mat2-rgb2', `${activeMat.secondaryRgb[0]}, ${activeMat.secondaryRgb[1]}, ${activeMat.secondaryRgb[2]}`);
    root.style.setProperty('--mat2-roughness', String(activeMat.roughness.toFixed(2)));
    root.style.setProperty('--mat2-specular', String(activeMat.specularIntensity.toFixed(2)));
    root.setAttribute('data-material-id', activeMat.id);
    root.setAttribute('data-material-pattern', activeMat.surfacePattern);
    root.setAttribute('data-material-category', activeMat.category);
  }, [cfg.activeMaterial, uiStyle]);

  useEffect(() => {
    const isMaterialActive =
      materialEngineActive ||
      cfg.betaEnabled ||
      (cfg.taskbarVariant !== 'glassium5-default' && cfg.dockSurfaceStyle === 'glasispect-material');

    if (!isMaterialActive) return;

    let rafId = 0;
    let pendingPos: { x: number; y: number; speed: number } | null = null;

    const handlePointerDown = () => {
      setCursor((prev) => ({ ...prev, isDown: true }));
      if (soundEnabled && cfg.materialSoundEnabled) {
        materialAcousticSynth.playClick(cfg.activeMaterial, volume / 100);
      }
    };

    const handlePointerUp = () => {
      setCursor((prev) => ({ ...prev, isDown: false, speed: 0 }));
    };

    const handlePointerMove = (e: PointerEvent) => {
      const now = performance.now();
      const dt = Math.max(1, now - lastPosRef.current.t);
      const dx = e.clientX - lastPosRef.current.x;
      const dy = e.clientY - lastPosRef.current.y;
      const dist = Math.hypot(dx, dy);
      const speed = (dist / dt) * 16;
      lastPosRef.current = { x: e.clientX, y: e.clientY, t: now };
      pendingPos = { x: e.clientX, y: e.clientY, speed };

      if (!rafId) {
        rafId = requestAnimationFrame(() => {
          rafId = 0;
          if (!pendingPos) return;
          const p = pendingPos;
          const root = document.documentElement;
          const pctX = Math.round((p.x / Math.max(1, window.innerWidth)) * 100);
          const pctY = Math.round((p.y / Math.max(1, window.innerHeight)) * 100);
          root.style.setProperty('--mat2-mx', `${pctX}%`);
          root.style.setProperty('--mat2-my', `${pctY}%`);
          root.style.setProperty('--mat2-angle', `${Math.round((p.x + p.y) * 0.25) % 360}deg`);
          setCursor((prev) => ({
            x: p.x,
            y: p.y,
            speed: p.speed,
            isDown: prev.isDown,
          }));
        });
      }

      // Play material friction/drag sound when dragging with mouse button pressed
      if (e.buttons > 0 && dist > 4 && soundEnabled && cfg.materialSoundEnabled) {
        materialAcousticSynth.playDrag(cfg.activeMaterial, dist, volume / 100);
      }
    };

    window.addEventListener('pointerdown', handlePointerDown, { passive: true });
    window.addEventListener('pointerup', handlePointerUp, { passive: true });
    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointermove', handlePointerMove);
    };
  }, [
    materialEngineActive,
    cfg.betaEnabled,
    cfg.uiDesignStyle,
    cfg.taskbarVariant,
    cfg.dockSurfaceStyle,
    cfg.activeMaterial,
    cfg.materialSoundEnabled,
    soundEnabled,
    volume,
  ]);

  if (!materialEngineActive) {
    return null;
  }

  const mat = GLASISPECT_MATERIALS[cfg.activeMaterial] || GLASISPECT_MATERIALS.ruby;
  const [r1, g1, b1] = mat.rgb;
  const [r2, g2, b2] = mat.secondaryRgb;
  const intensity = (cfg.diffuseLightIntensity / 100) * mat.specularIntensity;
  const lobeCount = mat.scatterLobes;
  const isGem = mat.category === 'gemstone';
  const isDiamond = mat.id === 'diamond';
  const starAngle = Math.round((cursor.x * 0.18 + cursor.y * 0.12) % 360);

  return (
    <div className="pointer-events-none fixed inset-0 z-[45] overflow-hidden select-none">
      {/* Primary Mouse Light Source Core + Diffuse Scatter Halo */}
      <div
        style={{
          left: cursor.x,
          top: cursor.y,
          width: Math.round(300 + mat.roughness * 260),
          height: Math.round(300 + mat.roughness * 260),
          transform: 'translate(-50%, -50%)',
          background: isDiamond
            ? `radial-gradient(circle, rgba(255,255,255,${(0.24 * intensity).toFixed(3)}) 0%, rgba(56,189,248,${(0.14 * intensity).toFixed(3)}) 28%, rgba(244,114,182,${(0.10 * intensity).toFixed(3)}) 52%, transparent 76%)`
            : `radial-gradient(circle, rgba(255,255,255,${(0.22 * intensity).toFixed(3)}) 0%, rgba(${r2},${g2},${b2},${(0.18 * intensity).toFixed(3)}) 28%, rgba(${r1},${g1},${b1},${(0.08 * intensity).toFixed(3)}) 58%, transparent 78%)`,
          mixBlendMode: 'screen',
        }}
        className="fixed rounded-full"
      />

      {/* Gemstone 4-Point Prismatic Starburst Specular Highlight (Ruby, Diamond & Cut Gems) */}
      {isGem && (
        <div
          style={{
            left: cursor.x,
            top: cursor.y,
            width: isDiamond ? 132 : 104,
            height: isDiamond ? 132 : 104,
            transform: `translate(-50%, -50%) rotate(${starAngle}deg)`,
            mixBlendMode: 'screen',
            opacity: Math.min(0.85, 0.32 + intensity * 0.48),
          }}
          className="fixed"
        >
          <div
            className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-[2px] rounded-full"
            style={{
              background: isDiamond
                ? 'linear-gradient(90deg, transparent, rgba(56,189,248,0.85), #ffffff, rgba(244,114,182,0.85), transparent)'
                : `linear-gradient(90deg, transparent, rgba(${r2},${g2},${b2},0.85), #ffffff, rgba(${r2},${g2},${b2},0.85), transparent)`,
            }}
          />
          <div
            className="absolute inset-y-0 left-1/2 -translate-x-1/2 w-[2px] rounded-full"
            style={{
              background: isDiamond
                ? 'linear-gradient(180deg, transparent, rgba(253,224,71,0.8), #ffffff, rgba(129,140,248,0.85), transparent)'
                : `linear-gradient(180deg, transparent, rgba(${r2},${g2},${b2},0.8), #ffffff, rgba(${r2},${g2},${b2},0.8), transparent)`,
            }}
          />
        </div>
      )}

      {/* Multi-lobe Prismatic Caustic Dispersion around the Mouse Light Source */}
      {Array.from({ length: lobeCount }).map((_, idx) => {
        const angleRad = (idx * (Math.PI * 2)) / lobeCount + (cursor.x + cursor.y) * 0.0025;
        const radius = (44 + idx * 14) * (1 - mat.roughness * 0.35);
        const lx = cursor.x + Math.cos(angleRad) * radius;
        const ly = cursor.y + Math.sin(angleRad) * radius;
        const size = Math.round(26 + (idx % 3) * 18 + mat.roughness * 34);
        const spectrumPalette = ['56,189,248', '244,114,182', '253,224,71', '129,140,248', '52,211,153'];
        const prismRgb = spectrumPalette[idx % spectrumPalette.length];
        return (
          <div
            key={idx}
            style={{
              left: lx,
              top: ly,
              width: size,
              height: size,
              transform: `translate(-50%, -50%) rotate(${Math.round((angleRad * 180) / Math.PI)}deg)`,
              background: isDiamond
                ? `radial-gradient(circle, rgba(${prismRgb},${(0.32 * intensity).toFixed(3)}) 0%, rgba(255,255,255,${(0.14 * intensity).toFixed(3)}) 38%, transparent 72%)`
                : isGem
                ? `radial-gradient(circle, rgba(${idx % 3 === 0 ? prismRgb : `${r2},${g2},${b2}`},${(0.26 * intensity).toFixed(3)}) 0%, rgba(${r1},${g1},${b1},${(0.09 * intensity).toFixed(3)}) 55%, transparent 75%)`
                : `radial-gradient(circle, rgba(${r2},${g2},${b2},${(0.22 * intensity).toFixed(3)}) 0%, rgba(${r1},${g1},${b1},${(0.08 * intensity).toFixed(3)}) 55%, transparent 75%)`,
              borderRadius: mat.surfacePattern === 'facets' ? '18%' : '9999px',
              mixBlendMode: 'screen',
            }}
            className="fixed"
          />
        );
      })}
    </div>
  );
};

interface Glassium6TaskbarRendererProps {
  cfg: Glassium6BetaConfig;
  onStartClick: (btnEl: HTMLButtonElement | null) => void;
  startOpen: boolean;
  onToggleTray: () => void;
  trayOpen: boolean;
  timeStr: string;
  dateStr: string;
}

export const Glassium6TaskbarRenderer: React.FC<Glassium6TaskbarRendererProps> = ({
  cfg,
  onStartClick,
  startOpen,
  onToggleTray,
  trayOpen,
  timeStr,
  dateStr,
}) => {
  const {
    windows,
    openApp,
    focusWindow,
    minimizeWindow,
    restoreWindow,
    activeDesktopId,
    theme,
    volume,
    soundEnabled,
    quickSettings,
    language,
  } = useOS();

  const isJa = language === 'ja';
  const isLight = theme === 'light';
  const currentDesktopWindows = windows.filter(
    (w) => !w.closed && (!w.desktopId || w.desktopId === activeDesktopId)
  );

  const handleBetaCtrlDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!e.ctrlKey || e.button !== 0) return;
    e.preventDefault();
    const onUp = (ev: PointerEvent) => {
      window.removeEventListener('pointerup', onUp);
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const targetEdge: 'bottom' | 'top' | 'left' | 'right' =
        ev.clientX < vw * 0.24
          ? 'left'
          : ev.clientX > vw * 0.76
          ? 'right'
          : ev.clientY < vh * 0.35
          ? 'top'
          : 'bottom';
      const isSide = targetEdge === 'left' || targetEdge === 'right';
      saveGlassium6BetaConfig({
        ...cfg,
        barPosition: targetEdge,
        sidePosition: isSide ? targetEdge : cfg.sidePosition,
        taskbarVariant: isSide ? 'side-dock' : cfg.taskbarVariant === 'side-dock' || cfg.taskbarVariant === 'sidebar' ? 'dock' : cfg.taskbarVariant,
      });
    };
    window.addEventListener('pointerup', onUp);
  };

  const [mousePos, setMousePos] = useState<{ x: number; y: number }>({ x: 500, y: 40 });
  const [viewportCursor, setViewportCursor] = useState<{ x: number; y: number }>({
    x: typeof window !== 'undefined' ? window.innerWidth * 0.5 : 640,
    y: typeof window !== 'undefined' ? window.innerHeight * 0.5 : 400,
  });
  const [condenseProgress, setCondenseProgress] = useState<number>(0);
  const [cloudBarRect, setCloudBarRect] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [isMouseRevealed, setIsMouseRevealed] = useState<boolean>(cfg.autoHideMode === 'always');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchText, setSearchText] = useState('');
  const [newsOpen, setNewsOpen] = useState(false);
  const barRef = useRef<HTMLDivElement>(null);
  const cloudCapsuleRef = useRef<HTMLDivElement>(null);
  const startBtnRef = useRef<HTMLButtonElement>(null);

  const variant = cfg.taskbarVariant;
  const resolvedEdge: CloudEdge =
    cfg.barPosition ||
    (variant === 'side-dock' || variant === 'sidebar' ? cfg.sidePosition : 'bottom');
  const isVertical =
    variant === 'side-dock' ||
    variant === 'sidebar' ||
    resolvedEdge === 'left' ||
    resolvedEdge === 'right';
  const isTopEdge = !isVertical && resolvedEdge === 'top';
  const isCloudFog = variant === 'cloud-fog';

  // Measure cloud capsule bounds for accurate GLSL metaball condensation target
  useEffect(() => {
    if (!isCloudFog) return;
    const measure = () => {
      if (cloudCapsuleRef.current) {
        const r = cloudCapsuleRef.current.getBoundingClientRect();
        if (r.width > 10 && r.height > 10) {
          setCloudBarRect({ x: r.left, y: r.top, w: r.width, h: r.height });
        }
      }
    };
    measure();
    window.addEventListener('resize', measure);
    const t = window.setTimeout(measure, 120);
    return () => {
      window.removeEventListener('resize', measure);
      window.clearTimeout(t);
    };
  }, [isCloudFog, resolvedEdge, cfg.pinnedApps.length, cfg.showAIButton, cfg.showNewsButton, cfg.showSearchUI]);

  // Smart Hide: detect whether any visible window overlaps the bar's edge zone
  const hasWindowOverlap = (() => {
    if (cfg.autoHideMode !== 'smart-overlap') return false;
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
    return currentDesktopWindows.some((w) => {
      if (w.minimized || w.closed) return false;
      if (w.maximized) return true;
      if (isVertical) {
        const edge = resolvedEdge === 'right' || cfg.sidePosition === 'right' ? 'right' : 'left';
        return edge === 'left' ? w.x < 76 : w.x + w.width > vw - 76;
      }
      if (isTopEdge) return w.y < 66;
      return w.y + w.height > vh - 68;
    });
  })();

  // Track mouse movement for Cloud/Fog gathering, auto-hide revealing, Smart Hide, and diffuse light
  useEffect(() => {
    const handleMove = (e: MouseEvent) => {
      setViewportCursor({ x: e.clientX, y: e.clientY });
      if (barRef.current) {
        const rect = barRef.current.getBoundingClientRect();
        setMousePos({
          x: e.clientX - rect.left,
          y: e.clientY - rect.top,
        });
      } else {
        setMousePos({ x: e.clientX, y: e.clientY });
      }

      if (isCloudFog) {
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const activeEdge = resolvedEdge;
        const nearEdge =
          activeEdge === 'top'
            ? e.clientY <= 92
            : activeEdge === 'left'
            ? e.clientX <= 92
            : activeEdge === 'right'
            ? e.clientX >= vw - 92
            : e.clientY >= vh - 96;
        const farEdge =
          activeEdge === 'top'
            ? e.clientY > 152
            : activeEdge === 'left'
            ? e.clientX > 152
            : activeEdge === 'right'
            ? e.clientX < vw - 152
            : e.clientY < vh - 156;

        if (nearEdge || startOpen || trayOpen || newsOpen || searchOpen) {
          setIsMouseRevealed(true);
        } else if (farEdge) {
          setIsMouseRevealed(false);
        }
        return;
      }

      if (cfg.autoHideMode === 'always') {
        setIsMouseRevealed(true);
        return;
      }

      const activeSide = resolvedEdge === 'right' || cfg.sidePosition === 'right' ? 'right' : 'left';
      const nearTop = isTopEdge && e.clientY <= 48;
      const nearBottom = !isVertical && !isTopEdge && e.clientY >= window.innerHeight - 48;
      const nearLeft = isVertical && activeSide === 'left' && e.clientX <= 48;
      const nearRight = isVertical && activeSide === 'right' && e.clientX >= window.innerWidth - 48;

      if (cfg.autoHideMode === 'smart-overlap' && !hasWindowOverlap) {
        setIsMouseRevealed(true);
        return;
      }

      if (nearTop || nearBottom || nearLeft || nearRight || startOpen || trayOpen || newsOpen || searchOpen) {
        setIsMouseRevealed(true);
      } else {
        const farFromActiveEdge = isVertical
          ? activeSide === 'left'
            ? e.clientX > 110
            : e.clientX < window.innerWidth - 110
          : isTopEdge
          ? e.clientY > 110
          : e.clientY < window.innerHeight - 110;
        if (farFromActiveEdge) {
          setIsMouseRevealed(false);
        }
      }
    };

    window.addEventListener('mousemove', handleMove, { passive: true });
    return () => window.removeEventListener('mousemove', handleMove);
  }, [
    isCloudFog,
    cfg.autoHideMode,
    hasWindowOverlap,
    isVertical,
    isTopEdge,
    resolvedEdge,
    cfg.sidePosition,
    startOpen,
    trayOpen,
    newsOpen,
    searchOpen,
  ]);

  const effectiveBarVisible =
    isCloudFog || cfg.autoHideMode === 'mouse-bottom'
      ? isMouseRevealed
      : cfg.autoHideMode === 'smart-overlap'
      ? !hasWindowOverlap || isMouseRevealed
      : true;

  const handleAppLaunchOrToggle = (appId: AppId) => {
    if (soundEnabled && cfg.materialSoundEnabled && cfg.dockSurfaceStyle === 'glasispect-material') {
      materialAcousticSynth.playClick(cfg.activeMaterial, volume / 100);
    }
    const wins = currentDesktopWindows.filter((w) => w.appId === appId);
    if (wins.length === 0) {
      openApp(appId);
    } else {
      const top = wins.reduce((a, b) => (a.zIndex > b.zIndex ? a : b));
      if (top.minimized) restoreWindow(top.id);
      else {
        const visibleWins = currentDesktopWindows.filter((w) => !w.minimized);
        const isTopmost =
          visibleWins.length > 0 &&
          visibleWins.reduce((a, b) => (a.zIndex > b.zIndex ? a : b)).id === top.id;
        if (isTopmost) minimizeWindow(top.id);
        else focusWindow(top.id);
      }
    }
  };

  const pinnedAppsList = cfg.pinnedApps.slice(0, 9);
  const mat = GLASISPECT_MATERIALS[cfg.activeMaterial] || GLASISPECT_MATERIALS.sapphire;
  const useGlasispectSurface = cfg.dockSurfaceStyle === 'glasispect-material';
  const glasispectStyle = useGlasispectSurface
    ? buildGlasispectSurfaceStyle(mat, mousePos.x, mousePos.y, cfg.diffuseLightIntensity, isLight)
    : null;

  const filteredSearch = PINNABLE_APPS_CATALOG.filter(
    (a) =>
      !searchText.trim() ||
      a.labelJa.toLowerCase().includes(searchText.toLowerCase()) ||
      a.labelEn.toLowerCase().includes(searchText.toLowerCase()) ||
      a.appId.toLowerCase().includes(searchText.toLowerCase())
  ).slice(0, 6);

  // ==========================================================================
  // 1. VOLUMETRIC GLSL CLOUD / FOG CONDENSATION TASKBAR (GlassiumOS 6 U1)
  //    FBM Noise + Metaball Fusion Shader · 4-Edge Support · 9 Pinned Apps + AI/News/Search
  // ==========================================================================
  if (isCloudFog) {
    const gatherSec = cfg.cloudGatherSpeed;
    const opacityVal = cfg.cloudOpacity / 100;
    const cloudHex = cfg.cloudColor || '#38bdf8';
    const cloudVertical = resolvedEdge === 'left' || resolvedEdge === 'right';
    const condenseActive = isMouseRevealed || startOpen || trayOpen || newsOpen || searchOpen;
    const emerge = Math.max(0, Math.min(1, condenseProgress));
    const interactive = condenseActive || emerge > 0.35;

    const wrapperEdgeClass =
      resolvedEdge === 'top'
        ? 'fixed top-0 inset-x-0 h-22 z-[600] flex items-start justify-center pt-3 pointer-events-none select-none'
        : resolvedEdge === 'left'
        ? 'fixed left-0 inset-y-0 w-22 z-[600] flex items-center justify-start pl-3 pointer-events-none select-none'
        : resolvedEdge === 'right'
        ? 'fixed right-0 inset-y-0 w-22 z-[600] flex items-center justify-end pr-3 pointer-events-none select-none'
        : 'fixed bottom-0 inset-x-0 h-22 z-[600] flex items-end justify-center pb-3 pointer-events-none select-none';

    const sensorEdgeClass =
      resolvedEdge === 'top'
        ? 'fixed top-0 inset-x-0 h-6 z-[599]'
        : resolvedEdge === 'left'
        ? 'fixed left-0 inset-y-0 w-6 z-[599]'
        : resolvedEdge === 'right'
        ? 'fixed right-0 inset-y-0 w-6 z-[599]'
        : 'fixed bottom-0 inset-x-0 h-6 z-[599]';

    const popoverPosClass =
      resolvedEdge === 'top'
        ? 'fixed top-20 left-1/2 -translate-x-1/2 z-[760]'
        : resolvedEdge === 'left'
        ? 'fixed left-24 top-1/2 -translate-y-1/2 z-[760]'
        : resolvedEdge === 'right'
        ? 'fixed right-24 top-1/2 -translate-y-1/2 z-[760]'
        : 'fixed bottom-20 left-1/2 -translate-x-1/2 z-[760]';

    const capsuleTranslate =
      resolvedEdge === 'top'
        ? `translateY(${((1 - emerge) * -22).toFixed(1)}px)`
        : resolvedEdge === 'left'
        ? `translateX(${((1 - emerge) * -22).toFixed(1)}px)`
        : resolvedEdge === 'right'
        ? `translateX(${((1 - emerge) * 22).toFixed(1)}px)`
        : `translateY(${((1 - emerge) * 22).toFixed(1)}px)`;

    return (
      <>
        {/* Real-time WebGL GLSL Volumetric Cloud/Fog Condensation Canvas */}
        <CloudFogTaskbarCanvas
          edge={resolvedEdge}
          colorHex={cloudHex}
          opacity={opacityVal}
          condenseTarget={condenseActive ? 1 : 0}
          gatherSpeedSec={gatherSec}
          cursorX={viewportCursor.x}
          cursorY={viewportCursor.y}
          barRect={cloudBarRect}
          onCondenseProgress={setCondenseProgress}
        />

        {/* Edge hover sensor strip */}
        <div
          className={sensorEdgeClass}
          onMouseEnter={() => setIsMouseRevealed(true)}
        />

        {/* Cloud Search Popover */}
        <AnimatePresence>
          {cfg.showSearchUI && searchOpen && (
            <motion.div
              initial={{ opacity: 0, y: 10, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.95 }}
              className={`liquid-glass-menu ${popoverPosClass} w-80 sm:w-96 p-3.5 ${
                isLight ? 'text-slate-900' : 'text-white'
              }`}
            >
              <div className="flex items-center gap-2 pb-2.5 border-b border-current/10">
                <Icon name="Search" size={15} className="text-sky-400" />
                <input
                  type="text"
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                  placeholder={isJa ? 'アプリを検索して起動...' : 'Search apps to launch...'}
                  autoFocus
                  className="flex-1 bg-transparent text-xs outline-none"
                />
                <button
                  type="button"
                  onClick={() => setSearchOpen(false)}
                  className="opacity-60 hover:opacity-100 cursor-pointer"
                >
                  <Icon name="X" size={14} />
                </button>
              </div>
              <div className="mt-2 space-y-1">
                {filteredSearch.map((item) => (
                  <button
                    key={item.appId}
                    type="button"
                    onClick={() => {
                      handleAppLaunchOrToggle(item.appId);
                      setSearchOpen(false);
                      setSearchText('');
                    }}
                    className="w-full flex items-center gap-3 px-2.5 py-2 rounded-xl hover:bg-white/10 text-left text-xs font-bold transition cursor-pointer"
                  >
                    <Icon name={item.appId} size={20} />
                    <span>{isJa ? item.labelJa : item.labelEn}</span>
                  </button>
                ))}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Cloud News Flyout Panel */}
        <AnimatePresence>
          {cfg.showNewsButton && newsOpen && (
            <motion.div
              initial={{ opacity: 0, y: 12, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.95 }}
              className={`liquid-glass-menu ${popoverPosClass} w-[360px] sm:w-[420px] max-w-[92vw] p-4 space-y-3 ${
                isLight ? 'text-slate-900' : 'text-white'
              }`}
            >
              <div className="flex items-center justify-between border-b border-current/10 pb-2.5">
                <div className="flex items-center gap-2">
                  <Icon name="Globe" size={16} className="text-sky-400" />
                  <div>
                    <div className="text-xs font-black">
                      {isJa ? 'Glassium ニュースフィード' : 'Glassium News Feed'}
                    </div>
                    <div className="text-[10px] opacity-60">
                      {isJa ? '最新ニュース・アップデート速報' : 'Latest updates & release highlights'}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setNewsOpen(false)}
                  className="p-1 rounded-lg hover:bg-white/10 cursor-pointer"
                >
                  <Icon name="X" size={14} />
                </button>
              </div>
              <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                {CURATED_NEWS_ITEMS.map((n) => (
                  <div
                    key={n.id}
                    className="p-3 rounded-2xl bg-white/[0.06] border border-white/10 space-y-1"
                  >
                    <div className="flex items-center justify-between text-[10px] opacity-70">
                      <span className="font-mono font-bold text-sky-300">
                        {isJa ? n.categoryJa : n.categoryEn}
                      </span>
                      <span>{isJa ? n.timeJa : n.timeEn}</span>
                    </div>
                    <div className="text-xs font-bold leading-snug">{isJa ? n.titleJa : n.titleEn}</div>
                    <div className="text-[11px] opacity-75 leading-relaxed">
                      {isJa ? n.summaryJa : n.summaryEn}
                    </div>
                  </div>
                ))}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Condensed Cloud Capsule Container */}
        <div
          ref={barRef}
          onMouseEnter={() => setIsMouseRevealed(true)}
          className={wrapperEdgeClass}
        >
          <div
            ref={cloudCapsuleRef}
            onPointerDown={handleBetaCtrlDrag}
            style={{
              opacity: Math.pow(emerge, 0.72),
              transform: `${capsuleTranslate} scale(${(0.88 + emerge * 0.12).toFixed(3)})`,
              background: `linear-gradient(180deg, rgba(255,255,255,0.20) 0%, rgba(15,23,42,0.46) 100%)`,
              boxShadow: `0 14px 44px ${cloudHex}44, 0 2px 18px rgba(0,0,0,0.42), inset 0 1px 1px rgba(255,255,255,0.58), inset 0 -10px 22px ${cloudHex}2e`,
              border: '1px solid rgba(255,255,255,0.36)',
              backdropFilter: `blur(${Math.round(emerge * 24)}px) saturate(165%)`,
              WebkitBackdropFilter: `blur(${Math.round(emerge * 24)}px) saturate(165%)`,
            }}
            className={`${
              interactive ? 'pointer-events-auto' : 'pointer-events-none'
            } relative flex ${
              cloudVertical ? 'flex-col py-3.5 px-2.5 gap-2' : 'flex-row px-5 py-2 gap-2'
            } items-center rounded-[32px] text-white transition-[filter] duration-150`}
          >
            {/* Start Button */}
            <button
              ref={startBtnRef}
              type="button"
              onClick={() => onStartClick(startBtnRef.current)}
              style={{
                opacity: Math.max(0, Math.min(1, (emerge - 0.12) / 0.55)),
                transform: `scale(${(0.76 + Math.max(0, Math.min(1, (emerge - 0.1) / 0.6)) * 0.24).toFixed(3)})`,
              }}
              className="relative z-10 w-10 h-10 rounded-full flex items-center justify-center hover:bg-white/15 hover:scale-110 active:scale-95 transition cursor-pointer"
              title={isJa ? 'スタート' : 'Start'}
            >
              <AppLogo size={22} glow={startOpen} />
            </button>

            {/* Optional Search, AI, and News Widgets Emerging with Condensation */}
            {cfg.showSearchUI && (
              <button
                type="button"
                onClick={() => {
                  setNewsOpen(false);
                  setSearchOpen((v) => !v);
                }}
                style={{
                  opacity: Math.max(0, Math.min(1, (emerge - 0.16) / 0.55)),
                  transform: `scale(${(0.78 + Math.max(0, Math.min(1, (emerge - 0.14) / 0.58)) * 0.22).toFixed(3)})`,
                }}
                className={`relative z-10 h-9 ${
                  cloudVertical ? 'w-9 justify-center' : 'px-3 gap-1.5'
                } rounded-full flex items-center transition cursor-pointer ${
                  searchOpen ? 'bg-white/25 text-white ring-1 ring-white/50' : 'bg-white/10 hover:bg-white/20 text-white/90'
                }`}
                title={isJa ? 'アプリ検索' : 'Search Apps'}
              >
                <Icon name="Search" size={14} fluent={false} />
                {!cloudVertical && <span className="text-[11px] font-semibold hidden md:inline">{isJa ? '検索' : 'Search'}</span>}
              </button>
            )}

            {cfg.showAIButton && (
              <button
                type="button"
                onClick={() => handleAppLaunchOrToggle('ai')}
                style={{
                  opacity: Math.max(0, Math.min(1, (emerge - 0.2) / 0.55)),
                  transform: `scale(${(0.78 + Math.max(0, Math.min(1, (emerge - 0.18) / 0.58)) * 0.22).toFixed(3)})`,
                }}
                className="relative z-10 w-9 h-9 rounded-full flex items-center justify-center hover:bg-white/18 hover:scale-110 active:scale-95 transition cursor-pointer"
                title={isJa ? 'AI アシスタント' : 'AI Assistant'}
              >
                <Icon name="ai" size={21} />
              </button>
            )}

            {cfg.showNewsButton && (
              <button
                type="button"
                onClick={() => {
                  setSearchOpen(false);
                  setNewsOpen((v) => !v);
                }}
                style={{
                  opacity: Math.max(0, Math.min(1, (emerge - 0.22) / 0.55)),
                  transform: `scale(${(0.78 + Math.max(0, Math.min(1, (emerge - 0.2) / 0.58)) * 0.22).toFixed(3)})`,
                }}
                className={`relative z-10 w-9 h-9 rounded-full flex items-center justify-center transition cursor-pointer ${
                  newsOpen ? 'bg-white/25 ring-1 ring-white/50' : 'hover:bg-white/18'
                }`}
                title={isJa ? 'ニュースフィード' : 'News Feed'}
              >
                <Icon name="FileText" size={16} fluent={false} />
              </button>
            )}

            <div className={`relative z-10 ${cloudVertical ? 'w-5 h-px' : 'h-5 w-px'} bg-white/30`} />

            {/* Up to 9 User-Pinned Apps Emerging Staggered from the Cloud */}
            <div className={`relative z-10 flex ${cloudVertical ? 'flex-col' : 'flex-row'} items-center gap-1.5`}>
              {pinnedAppsList.map((appId, idx) => {
                const wins = currentDesktopWindows.filter((w) => w.appId === appId);
                const active = wins.length > 0;
                const anyVisible = wins.some((w) => !w.minimized);
                const delayThreshold = 0.14 + idx * 0.038;
                const itemVis = Math.max(0, Math.min(1, (emerge - delayThreshold) / 0.45));
                return (
                  <button
                    key={appId}
                    type="button"
                    onClick={() => handleAppLaunchOrToggle(appId)}
                    style={{
                      opacity: itemVis,
                      transform: `translateY(${((1 - itemVis) * 8).toFixed(1)}px) scale(${(0.72 + itemVis * 0.28).toFixed(3)})`,
                    }}
                    className={`relative w-10 h-10 rounded-full flex items-center justify-center hover:-translate-y-1 hover:scale-110 active:scale-95 transition-transform cursor-pointer ${
                      anyVisible ? 'bg-white/20 shadow-inner' : 'hover:bg-white/15'
                    }`}
                    title={appId}
                  >
                    <Icon name={appId} size={23} />
                    {active && (
                      <span
                        style={{ backgroundColor: cloudHex }}
                        className={`absolute rounded-full shadow ${
                          cloudVertical
                            ? `${resolvedEdge === 'left' ? 'left-0.5' : 'right-0.5'} w-1 ${anyVisible ? 'h-3.5' : 'h-1.5'}`
                            : `-bottom-0.5 h-1 ${anyVisible ? 'w-3.5' : 'w-1.5'}`
                        }`}
                      />
                    )}
                  </button>
                );
              })}
            </div>

            <div className={`relative z-10 ${cloudVertical ? 'w-5 h-px' : 'h-5 w-px'} bg-white/30`} />

            {/* Cloud Clock & Tray */}
            <button
              type="button"
              onClick={onToggleTray}
              style={{
                opacity: Math.max(0, Math.min(1, (emerge - 0.35) / 0.45)),
              }}
              className={`relative z-10 ${
                cloudVertical ? 'flex-col px-1.5 py-2 gap-1' : 'flex-row px-3 py-1.5 gap-2'
              } rounded-full bg-white/15 hover:bg-white/25 text-white text-xs font-mono font-bold flex items-center cursor-pointer transition`}
            >
              <Icon name="Cloud" size={14} />
              <span>{timeStr}</span>
            </button>
          </div>
        </div>
      </>
    );
  }

  // ==========================================================================
  // 2. DOCK / SIDE DOCK / TASKBAR / SIDEBAR
  // Supports Glass UI (従来) or Glasispect UI 2: Material + Max 9 Pinned Apps + AI / News / Search toggles
  // ==========================================================================

  const activeSide = resolvedEdge === 'right' || cfg.sidePosition === 'right' ? 'right' : 'left';

  const containerPositionClasses = (() => {
    if (variant === 'dock' && !isVertical) {
      if (isTopEdge) {
        return `fixed top-3 left-1/2 -translate-x-1/2 z-[600] rounded-3xl px-3.5 py-2 flex items-center gap-2 transition-all duration-300 ${
          effectiveBarVisible ? 'translate-y-0 opacity-100' : '-translate-y-20 opacity-0 pointer-events-none'
        }`;
      }
      return `fixed bottom-3 left-1/2 -translate-x-1/2 z-[600] rounded-3xl px-3.5 py-2 flex items-center gap-2 transition-all duration-300 ${
        effectiveBarVisible ? 'translate-y-0 opacity-100' : 'translate-y-20 opacity-0 pointer-events-none'
      }`;
    }
    if (variant === 'side-dock' || (variant === 'dock' && isVertical)) {
      const isLeft = activeSide === 'left';
      return `fixed top-1/2 -translate-y-1/2 ${
        isLeft ? 'left-3' : 'right-3'
      } z-[600] rounded-3xl py-3.5 px-2 flex flex-col items-center gap-2 transition-all duration-300 ${
        effectiveBarVisible
          ? 'translate-x-0 opacity-100'
          : isLeft
          ? '-translate-x-20 opacity-0 pointer-events-none'
          : 'translate-x-20 opacity-0 pointer-events-none'
      }`;
    }
    if (variant === 'sidebar' || (variant === 'taskbar' && isVertical)) {
      const isLeft = activeSide === 'left';
      return `fixed inset-y-0 ${
        isLeft ? 'left-0 border-r' : 'right-0 border-l'
      } z-[600] w-16 py-3 px-1.5 flex flex-col items-center justify-between transition-all duration-300 ${
        effectiveBarVisible
          ? 'translate-x-0 opacity-100'
          : isLeft
          ? '-translate-x-full opacity-0 pointer-events-none'
          : 'translate-x-full opacity-0 pointer-events-none'
      }`;
    }
    if (isTopEdge) {
      return `fixed top-0 inset-x-0 h-12 z-[600] px-4 flex items-center justify-between border-b transition-all duration-300 ${
        effectiveBarVisible ? 'translate-y-0 opacity-100' : '-translate-y-full opacity-0 pointer-events-none'
      }`;
    }
    return `fixed bottom-0 inset-x-0 h-12 z-[600] px-4 flex items-center justify-between border-t transition-all duration-300 ${
      effectiveBarVisible ? 'translate-y-0 opacity-100' : 'translate-y-full opacity-0 pointer-events-none'
    }`;
  })();

  const glassDefaultClasses = isLight
    ? 'bg-white/80 backdrop-blur-2xl border border-slate-300/80 text-slate-900 shadow-2xl'
    : 'bg-slate-950/80 backdrop-blur-2xl border border-white/15 text-white shadow-[0_20px_60px_rgba(0,0,0,0.65)]';

  return (
    <>
      {/* Edge Hover Sensor when autoHideMode === 'mouse-bottom' or 'smart-overlap' */}
      {(cfg.autoHideMode === 'mouse-bottom' || cfg.autoHideMode === 'smart-overlap') && (
        <div
          onMouseEnter={() => setIsMouseRevealed(true)}
          className={
            isVertical
              ? `fixed inset-y-0 ${activeSide === 'left' ? 'left-0' : 'right-0'} w-3 z-[599]`
              : isTopEdge
              ? 'fixed top-0 inset-x-0 h-3 z-[599]'
              : 'fixed bottom-0 inset-x-0 h-3 z-[599]'
          }
        />
      )}

      {/* Search Popover (when Search UI is enabled & clicked in vertical/compact docks) */}
      <AnimatePresence>
        {cfg.showSearchUI && searchOpen && (
          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.96 }}
            style={useGlasispectSurface && glasispectStyle ? glasispectStyle : undefined}
            className={`liquid-glass-menu fixed bottom-16 left-1/2 -translate-x-1/2 z-[760] w-80 sm:w-96 p-3.5 ${
              isLight ? 'text-slate-900' : 'text-white'
            }`}
          >
            <div className="flex items-center gap-2 pb-2.5 border-b border-current/10">
              <Icon name="Search" size={15} className="text-cyan-400" />
              <input
                type="text"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder={isJa ? 'アプリを検索して起動...' : 'Search apps to launch...'}
                autoFocus
                className="flex-1 bg-transparent text-xs outline-none"
              />
              <button
                type="button"
                onClick={() => setSearchOpen(false)}
                className="opacity-60 hover:opacity-100 cursor-pointer"
              >
                <Icon name="X" size={14} />
              </button>
            </div>
            <div className="mt-2 space-y-1">
              {filteredSearch.map((item) => (
                <button
                  key={item.appId}
                  type="button"
                  onClick={() => {
                    handleAppLaunchOrToggle(item.appId);
                    setSearchOpen(false);
                    setSearchText('');
                  }}
                  className="w-full flex items-center gap-3 px-2.5 py-2 rounded-xl hover:bg-white/10 text-left text-xs font-bold transition cursor-pointer"
                >
                  <Icon name={item.appId} size={20} />
                  <span>{isJa ? item.labelJa : item.labelEn}</span>
                </button>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* News Flyout Panel (when News Button is enabled & clicked) */}
      <AnimatePresence>
        {cfg.showNewsButton && newsOpen && (
          <motion.div
            initial={{ opacity: 0, y: 14, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 14, scale: 0.96 }}
            style={useGlasispectSurface && glasispectStyle ? glasispectStyle : undefined}
            className={`liquid-glass-menu fixed bottom-16 left-1/2 -translate-x-1/2 z-[760] w-[360px] sm:w-[420px] max-w-[92vw] p-4 space-y-3 ${
              isLight ? 'text-slate-900' : 'text-white'
            }`}
          >
            <div className="flex items-center justify-between border-b border-current/10 pb-2.5">
              <div className="flex items-center gap-2">
                <Icon name="Globe" size={16} className="text-cyan-400" />
                <div>
                  <div className="text-xs font-black">
                    {isJa ? 'Glassium ニュースフィード' : 'Glassium News Feed'}
                  </div>
                  <div className="text-[10px] opacity-60">
                    {isJa ? '最新ニュース・アップデート速報' : 'Latest updates & release highlights'}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setNewsOpen(false)}
                className="p-1 rounded-lg hover:bg-white/10 cursor-pointer"
              >
                <Icon name="X" size={14} />
              </button>
            </div>
            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {CURATED_NEWS_ITEMS.map((n) => (
                <div
                  key={n.id}
                  className="p-3 rounded-2xl bg-white/[0.06] border border-white/10 space-y-1"
                >
                  <div className="flex items-center justify-between text-[10px] opacity-70">
                    <span className="font-mono font-bold text-cyan-300">
                      {isJa ? n.categoryJa : n.categoryEn}
                    </span>
                    <span>{isJa ? n.timeJa : n.timeEn}</span>
                  </div>
                  <div className="text-xs font-bold leading-snug">{isJa ? n.titleJa : n.titleEn}</div>
                  <div className="text-[11px] opacity-75 leading-relaxed">
                    {isJa ? n.summaryJa : n.summaryEn}
                  </div>
                </div>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Dock / Side Dock / Taskbar / Sidebar Surface */}
      <div
        ref={barRef}
        onPointerDown={handleBetaCtrlDrag}
        onMouseEnter={() => setIsMouseRevealed(true)}
        style={
          useGlasispectSurface && glasispectStyle
            ? {
                background: glasispectStyle.background,
                boxShadow: glasispectStyle.boxShadow,
                borderColor: glasispectStyle.borderColor,
              }
            : undefined
        }
        className={`${containerPositionClasses} ${glassDefaultClasses} backdrop-blur-3xl select-none`}
      >
        {/* ZONE 1: Start + Optional Search / News / AI */}
        <div className={`flex ${isVertical ? 'flex-col' : 'flex-row'} items-center gap-1.5`}>
          <button
            ref={startBtnRef}
            type="button"
            onClick={() => onStartClick(startBtnRef.current)}
            className="w-10 h-10 rounded-2xl flex items-center justify-center hover:bg-white/15 active:scale-95 transition cursor-pointer"
            title={isJa ? 'スタートメニュー' : 'Start Menu'}
          >
            <AppLogo size={21} glow={startOpen} />
          </button>

          {cfg.showSearchUI && (
            <>
              {variant === 'taskbar' ? (
                <div className="flex items-center gap-2 px-3 h-8 rounded-xl bg-black/25 border border-white/15 w-36 sm:w-48">
                  <Icon name="Search" size={13} className="opacity-65 shrink-0" />
                  <input
                    type="text"
                    value={searchText}
                    onFocus={() => setSearchOpen(true)}
                    onChange={(e) => {
                      setSearchText(e.target.value);
                      setSearchOpen(true);
                    }}
                    placeholder={isJa ? '検索...' : 'Search...'}
                    className="w-full bg-transparent text-xs outline-none"
                  />
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setSearchOpen((v) => !v)}
                  className={`w-10 h-10 rounded-2xl flex items-center justify-center transition cursor-pointer ${
                    searchOpen ? 'bg-cyan-400/25 text-cyan-300' : 'hover:bg-white/15'
                  }`}
                  title={isJa ? 'アプリ検索' : 'Search Apps'}
                >
                  <Icon name="Search" size={18} fluent={false} />
                </button>
              )}
            </>
          )}

          {cfg.showAIButton && (
            <button
              type="button"
              onClick={() => handleAppLaunchOrToggle('ai')}
              className="w-10 h-10 rounded-2xl flex items-center justify-center hover:bg-white/15 active:scale-95 transition cursor-pointer"
              title={isJa ? 'AI アシスタント' : 'AI Assistant'}
            >
              <Icon name="ai" size={22} />
            </button>
          )}

          {cfg.showNewsButton && (
            <button
              type="button"
              onClick={() => setNewsOpen((v) => !v)}
              className={`w-10 h-10 rounded-2xl flex items-center justify-center transition cursor-pointer ${
                newsOpen ? 'bg-cyan-400/25 text-cyan-300 ring-1 ring-cyan-400/50' : 'hover:bg-white/15'
              }`}
              title={isJa ? 'ニュースフィード' : 'News Feed'}
            >
              <Icon name="FileText" size={18} fluent={false} />
            </button>
          )}
        </div>

        {/* Divider */}
        <div
          className={
            isVertical ? 'w-6 h-px bg-current/15 my-0.5' : 'h-6 w-px bg-current/15 mx-0.5'
          }
        />

        {/* ZONE 2: Up to 9 User-Pinned Apps */}
        <div className={`flex ${isVertical ? 'flex-col' : 'flex-row'} items-center gap-1.5`}>
          {pinnedAppsList.map((appId) => {
            const wins = currentDesktopWindows.filter((w) => w.appId === appId);
            const active = wins.length > 0;
            const anyVisible = wins.some((w) => !w.minimized);
            return (
              <button
                key={appId}
                type="button"
                onClick={() => handleAppLaunchOrToggle(appId)}
                className={`group relative w-10 h-10 rounded-2xl flex items-center justify-center transition-all duration-150 cursor-pointer ${
                  anyVisible
                    ? 'bg-white/20 shadow-inner scale-105'
                    : 'hover:bg-white/15 hover:scale-110 active:scale-95'
                }`}
                title={appId}
              >
                <Icon name={appId} size={23} />
                {active && (
                  <span
                    style={{ backgroundColor: useGlasispectSurface ? mat.colorHex : 'var(--os-accent)' }}
                    className={`absolute rounded-full transition-all ${
                      isVertical
                        ? `${cfg.sidePosition === 'left' ? 'left-0.5' : 'right-0.5'} w-1 ${
                            anyVisible ? 'h-4' : 'h-1.5'
                          }`
                        : `bottom-0.5 h-1 ${anyVisible ? 'w-4' : 'w-1.5'}`
                    }`}
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* Divider */}
        <div
          className={
            isVertical ? 'w-6 h-px bg-current/15 my-0.5' : 'h-6 w-px bg-current/15 mx-0.5'
          }
        />

        {/* ZONE 3: Material Badge + System Tray & Clock */}
        <div className={`flex ${isVertical ? 'flex-col' : 'flex-row'} items-center gap-2`}>
          {useGlasispectSurface && !isVertical && (
            <span
              style={{
                backgroundColor: `rgba(${mat.rgb.join(',')}, 0.24)`,
                borderColor: `rgba(${mat.secondaryRgb.join(',')}, 0.5)`,
              }}
              className="hidden xl:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl border text-[10px] font-bold tracking-tight"
              title={isJa ? mat.propertiesJa : mat.subtitleEn}
            >
              <span
                className="w-2 h-2 rounded-full"
                style={{ backgroundColor: mat.colorHex }}
              />
              <span>{isJa ? mat.nameJa : mat.nameEn}</span>
            </span>
          )}

          <button
            type="button"
            onClick={onToggleTray}
            className={`rounded-2xl hover:bg-white/15 transition cursor-pointer flex ${
              isVertical ? 'flex-col px-1.5 py-2 gap-1' : 'flex-row px-2.5 py-1.5 gap-2'
            } items-center`}
            title={isJa ? 'クイックコントロール・時計' : 'Quick Controls & Clock'}
          >
            <div className="flex items-center gap-1">
              <Icon
                name="Wifi"
                size={12}
                fluent={false}
                className={quickSettings.wifi ? 'text-cyan-400' : 'opacity-40'}
              />
              <Icon
                name={soundEnabled && volume > 0 ? 'Volume2' : 'VolumeX'}
                size={12}
                fluent={false}
                className={soundEnabled && volume > 0 ? 'text-cyan-400' : 'opacity-40'}
              />
            </div>
            <div className="text-center leading-tight">
              <div className="text-[11px] font-mono font-bold tabular-nums">{timeStr}</div>
              {!isVertical && <div className="text-[9px] opacity-60">{dateStr}</div>}
            </div>
          </button>
        </div>
      </div>
    </>
  );
};
