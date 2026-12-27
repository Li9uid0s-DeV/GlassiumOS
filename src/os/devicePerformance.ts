// -------------------------------------------------------------------------
// GlassiumOS Local Device Performance Profiler & Lite Mode Policy (Step 10)
// Runs 100% locally in the browser — NEVER transmits hardware signals externally.
// -------------------------------------------------------------------------

export type PerformanceTier = 'low' | 'moderate' | 'high' | 'unknown';
export type GpuTier = 'software' | 'low' | 'standard' | 'unknown';

export interface DevicePerformanceSignal {
  id:
    | 'cpu'
    | 'memory'
    | 'gpu'
    | 'network'
    | 'display'
    | 'reducedMotion';
  labelJa: string;
  labelEn: string;
  valueJa: string;
  valueEn: string;
  score: number;
  available: boolean;
  reasonJa?: string;
  reasonEn?: string;
}

export interface DevicePerformanceReport {
  measuredAt: number;
  tier: PerformanceTier;
  recommendLite: boolean;
  totalScore: number;
  thresholdForLite: number;
  knownSignalCount: number;
  hardwareConcurrency: number | null;
  deviceMemoryGb: number | null;
  gpuRenderer: string | null;
  gpuTier: GpuTier;
  effectiveConnectionType: string | null;
  saveData: boolean | null;
  viewportWidth: number;
  viewportHeight: number;
  devicePixelRatio: number;
  isCompactOrMobile: boolean;
  prefersReducedMotion: boolean;
  signals: DevicePerformanceSignal[];
  summaryJa: string;
  summaryEn: string;
}

export const LITE_MODE_DECISION_KEY = 'glassium_lite_mode_decision_v1';
export const LITE_MODE_RECOMMEND_THRESHOLD = 4;

interface NavigatorWithExtras extends Navigator {
  deviceMemory?: number;
  connection?: {
    effectiveType?: string;
    saveData?: boolean;
  };
}

let cachedReport: DevicePerformanceReport | null = null;

function probeWebGLRenderer(): { renderer: string | null; tier: GpuTier } {
  if (typeof document === 'undefined') {
    return { renderer: null, tier: 'unknown' };
  }
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;
    const gl =
      (canvas.getContext('webgl2', { failIfMajorPerformanceCaveat: false }) as WebGLRenderingContext | null) ||
      (canvas.getContext('webgl', { failIfMajorPerformanceCaveat: false }) as WebGLRenderingContext | null) ||
      (canvas.getContext('experimental-webgl') as WebGLRenderingContext | null);

    if (!gl) {
      return { renderer: null, tier: 'unknown' };
    }

    let renderer: string | null = null;
    try {
      const debugExt = gl.getExtension('WEBGL_debug_renderer_info');
      if (debugExt) {
        const unmasked = gl.getParameter(debugExt.UNMASKED_RENDERER_WEBGL);
        if (typeof unmasked === 'string' && unmasked.trim()) {
          renderer = unmasked.trim();
        }
      }
      if (!renderer) {
        const basic = gl.getParameter(gl.RENDERER);
        if (typeof basic === 'string' && basic.trim()) {
          renderer = basic.trim();
        }
      }
    } finally {
      try {
        const loseExt = gl.getExtension('WEBGL_lose_context');
        loseExt?.loseContext();
      } catch {
        // ignore cleanup errors
      }
    }

    if (!renderer) {
      return { renderer: null, tier: 'unknown' };
    }

    // Software rasterizer detection (SwiftShader, llvmpipe, softpipe, Microsoft Basic Render)
    if (
      /SwiftShader|llvmpipe|softpipe|Software\s*Adapter|Microsoft Basic Render|Google SwiftShader/i.test(
        renderer
      )
    ) {
      return { renderer, tier: 'software' };
    }

    // Entry-level mobile GPUs & legacy integrated GPUs
    if (
      /Mali-4\d{2}|Mali-T\d{3}|Mali-G3\d|Mali-G5[12]|Adreno\s*\(TM\)\s*[2-5]\d{2}|PowerVR|Intel.*HD Graphics\s*[2-5]\d{2}|Intel.*UHD Graphics\s*60\d|Intel.*Celeron|Intel.*Atom|Vivante|VideoCore/i.test(
        renderer
      )
    ) {
      return { renderer, tier: 'low' };
    }

    // Generic masked strings (e.g. "WebKit WebGL" without hardware details)
    if (/^(WebKit WebGL|Mozilla|WebGL)$/i.test(renderer)) {
      return { renderer, tier: 'unknown' };
    }

    return { renderer, tier: 'standard' };
  } catch {
    return { renderer: null, tier: 'unknown' };
  }
}

/**
 * Evaluates local device hardware, GPU, network, display, and accessibility signals.
 * Scoring thresholds (totalScore >= 4 OR software WebGL OR prefers-reduced-motion => recommendLite):
 *   - CPU cores: <=2 (+3), <=4 (+2), <=6 (+1), >=8 (0)
 *   - Device memory (Chromium): <=2GB (+3), <=4GB (+2), >4GB (0)
 *   - WebGL GPU: software rasterizer (+4), entry mobile/legacy iGPU (+2), standard/unknown (0)
 *   - Network: saveData (+2), slow-2g/2g (+2), 3g (+1), 4g/unknown (0)
 *   - Display: compact mobile viewport with high DPR or coarse pointer (+1)
 *   - prefers-reduced-motion: reduce (+2, also directly triggers Lite recommendation)
 */
export function evaluateDevicePerformance(forceRefresh = false): DevicePerformanceReport {
  if (cachedReport && !forceRefresh) return cachedReport;

  const nav: NavigatorWithExtras | null = typeof navigator !== 'undefined' ? (navigator as NavigatorWithExtras) : null;
  const win = typeof window !== 'undefined' ? window : null;

  const signals: DevicePerformanceSignal[] = [];
  let totalScore = 0;
  let knownSignalCount = 0;

  // 1. CPU logical cores
  const hardwareConcurrency =
    nav && typeof nav.hardwareConcurrency === 'number' && Number.isFinite(nav.hardwareConcurrency) && nav.hardwareConcurrency > 0
      ? nav.hardwareConcurrency
      : null;

  let cpuScore = 0;
  if (hardwareConcurrency !== null) {
    knownSignalCount += 1;
    if (hardwareConcurrency <= 2) cpuScore = 3;
    else if (hardwareConcurrency <= 4) cpuScore = 2;
    else if (hardwareConcurrency <= 6) cpuScore = 1;
    totalScore += cpuScore;
  }
  signals.push({
    id: 'cpu',
    labelJa: 'CPU 論理コア数',
    labelEn: 'CPU Logical Cores',
    valueJa: hardwareConcurrency !== null ? `${hardwareConcurrency} コア` : '不明（未取得）',
    valueEn: hardwareConcurrency !== null ? `${hardwareConcurrency} cores` : 'Unknown',
    score: cpuScore,
    available: hardwareConcurrency !== null,
    reasonJa:
      cpuScore >= 2
        ? 'コア数が少なめ（4コア以下）のため描画負荷を抑えると快適です'
        : undefined,
    reasonEn:
      cpuScore >= 2
        ? '4 or fewer logical cores detected; reduced visual load helps responsiveness'
        : undefined,
  });

  // 2. Device Memory (Chromium-only API; gracefully unknown on Safari/Firefox)
  const rawMemory = nav?.deviceMemory;
  const deviceMemoryGb =
    typeof rawMemory === 'number' && Number.isFinite(rawMemory) && rawMemory > 0
      ? rawMemory
      : null;

  let memScore = 0;
  if (deviceMemoryGb !== null) {
    knownSignalCount += 1;
    if (deviceMemoryGb <= 2) memScore = 3;
    else if (deviceMemoryGb <= 4) memScore = 2;
    totalScore += memScore;
  }
  signals.push({
    id: 'memory',
    labelJa: '端末メモリ (概算)',
    labelEn: 'Device Memory (Approx.)',
    valueJa: deviceMemoryGb !== null ? `${deviceMemoryGb} GB` : '不明（非対応ブラウザ）',
    valueEn: deviceMemoryGb !== null ? `${deviceMemoryGb} GB` : 'Unknown (Unsupported)',
    score: memScore,
    available: deviceMemoryGb !== null,
    reasonJa:
      memScore >= 2
        ? 'メモリ容量が4GB以下のためブラー・WebGL削減が有効です'
        : undefined,
    reasonEn:
      memScore >= 2
        ? '4 GB or less memory; disabling blur and WebGL layers saves RAM'
        : undefined,
  });

  // 3. GPU (WebGL renderer)
  const gpuProbe = probeWebGLRenderer();
  let gpuScore = 0;
  if (gpuProbe.tier !== 'unknown') {
    knownSignalCount += 1;
  }
  if (gpuProbe.tier === 'software') gpuScore = 4;
  else if (gpuProbe.tier === 'low') gpuScore = 2;
  totalScore += gpuScore;

  const shortGpu = gpuProbe.renderer
    ? gpuProbe.renderer.length > 52
      ? `${gpuProbe.renderer.slice(0, 49)}...`
      : gpuProbe.renderer
    : null;
  signals.push({
    id: 'gpu',
    labelJa: 'GPU / WebGL レンダラ',
    labelEn: 'GPU / WebGL Renderer',
    valueJa:
      gpuProbe.tier === 'software'
        ? `ソフトウェア描画 (${shortGpu || 'Software'})`
        : shortGpu || '不明（WebGL情報なし）',
    valueEn:
      gpuProbe.tier === 'software'
        ? `Software Renderer (${shortGpu || 'Software'})`
        : shortGpu || 'Unknown (No WebGL info)',
    score: gpuScore,
    available: gpuProbe.renderer !== null,
    reasonJa:
      gpuProbe.tier === 'software'
        ? 'ハードウェアGPU無効・ソフトウェア描画のためLiteモードを強く推奨します'
        : gpuProbe.tier === 'low'
        ? '省電力GPUのためブラーやWebGL演出を抑えるとフレームレートが安定します'
        : undefined,
    reasonEn:
      gpuProbe.tier === 'software'
        ? 'Software WebGL renderer detected; Lite Mode is strongly recommended'
        : gpuProbe.tier === 'low'
        ? 'Entry/mobile GPU detected; reducing blur and shaders improves FPS'
        : undefined,
  });

  // 4. Network (Network Information API)
  const effectiveConnectionType =
    typeof nav?.connection?.effectiveType === 'string' && nav.connection.effectiveType
      ? nav.connection.effectiveType
      : null;
  const saveData =
    typeof nav?.connection?.saveData === 'boolean' ? nav.connection.saveData : null;

  let netScore = 0;
  const netAvailable = effectiveConnectionType !== null || saveData !== null;
  if (netAvailable) {
    knownSignalCount += 1;
    if (saveData) netScore += 2;
    if (effectiveConnectionType === 'slow-2g' || effectiveConnectionType === '2g') {
      netScore += 2;
    } else if (effectiveConnectionType === '3g') {
      netScore += 1;
    }
    totalScore += netScore;
  }
  signals.push({
    id: 'network',
    labelJa: '回線状態 / データセーバー',
    labelEn: 'Network / Save-Data',
    valueJa: netAvailable
      ? `${effectiveConnectionType ? effectiveConnectionType.toUpperCase() : '不明'}${saveData ? ' · データセーバー ON' : ''}`
      : '不明（非対応ブラウザ）',
    valueEn: netAvailable
      ? `${effectiveConnectionType ? effectiveConnectionType.toUpperCase() : 'Unknown'}${saveData ? ' · Save-Data ON' : ''}`
      : 'Unknown (Unsupported)',
    score: netScore,
    available: netAvailable,
    reasonJa:
      netScore > 0
        ? '省データ設定または低速回線のため軽量表示が適しています'
        : undefined,
    reasonEn:
      netScore > 0
        ? 'Save-Data or constrained network detected'
        : undefined,
  });

  // 5. Display & DPR
  const viewportWidth = win ? Math.max(1, win.innerWidth) : 1280;
  const viewportHeight = win ? Math.max(1, win.innerHeight) : 720;
  const devicePixelRatio =
    win && typeof win.devicePixelRatio === 'number' && Number.isFinite(win.devicePixelRatio)
      ? Math.round(win.devicePixelRatio * 100) / 100
      : 1;
  const hasCoarsePointer =
    Boolean(win?.matchMedia?.('(pointer: coarse)').matches);
  const isCompactOrMobile =
    Math.min(viewportWidth, viewportHeight) <= 540 || (hasCoarsePointer && viewportWidth <= 900);

  let displayScore = 0;
  if (win) {
    knownSignalCount += 1;
    if (isCompactOrMobile && (devicePixelRatio >= 2 || hasCoarsePointer)) {
      displayScore = 1;
      totalScore += displayScore;
    }
  }
  signals.push({
    id: 'display',
    labelJa: '画面サイズ / DPR',
    labelEn: 'Display / DPR',
    valueJa: `${viewportWidth}×${viewportHeight} (${devicePixelRatio}x${isCompactOrMobile ? ' · モバイル' : ''})`,
    valueEn: `${viewportWidth}×${viewportHeight} (${devicePixelRatio}x${isCompactOrMobile ? ' · Mobile' : ''})`,
    score: displayScore,
    available: Boolean(win),
    reasonJa:
      displayScore > 0
        ? 'モバイル画面＋高解像度密度のためフィルレート負荷に配慮しています'
        : undefined,
    reasonEn:
      displayScore > 0
        ? 'Compact high-DPR mobile viewport detected'
        : undefined,
  });

  // 6. Accessibility: prefers-reduced-motion
  const prefersReducedMotion = Boolean(
    win?.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  );
  const rmScore = prefersReducedMotion ? 2 : 0;
  if (win?.matchMedia) {
    knownSignalCount += 1;
    totalScore += rmScore;
  }
  signals.push({
    id: 'reducedMotion',
    labelJa: 'OS 視差効果を減らす設定',
    labelEn: 'OS Reduced Motion',
    valueJa: prefersReducedMotion ? '有効 (reduce)' : '標準 (no-preference)',
    valueEn: prefersReducedMotion ? 'Enabled (reduce)' : 'Standard (no-preference)',
    score: rmScore,
    available: Boolean(win?.matchMedia),
    reasonJa: prefersReducedMotion
      ? 'OS側でアニメーション軽減が有効なためLiteモードを推奨します'
      : undefined,
    reasonEn: prefersReducedMotion
      ? 'System reduced-motion preference is active; Lite Mode recommended'
      : undefined,
  });

  const recommendLite =
    totalScore >= LITE_MODE_RECOMMEND_THRESHOLD ||
    gpuProbe.tier === 'software' ||
    prefersReducedMotion;

  let tier: PerformanceTier;
  if (knownSignalCount === 0) {
    tier = 'unknown';
  } else if (totalScore >= LITE_MODE_RECOMMEND_THRESHOLD || gpuProbe.tier === 'software') {
    tier = 'low';
  } else if (totalScore >= 2) {
    tier = 'moderate';
  } else {
    tier = 'high';
  }

  let summaryJa: string;
  let summaryEn: string;
  if (tier === 'unknown') {
    summaryJa = '端末性能の信号を取得できなかったため、通常モードを既定としています（いつでもLiteへ切替可能）。';
    summaryEn = 'Hardware signals were unavailable; defaulting to Standard mode (you can enable Lite Mode anytime).';
  } else if (recommendLite) {
    summaryJa =
      prefersReducedMotion && totalScore < LITE_MODE_RECOMMEND_THRESHOLD
        ? 'OSの「視差効果を減らす」設定が有効なため、アニメーションとブラーを抑えた Lite モードをおすすめします。'
        : 'この端末環境では描画負荷を抑える Lite モードをおすすめします（機能制限なしで軽快に動作します）。';
    summaryEn =
      prefersReducedMotion && totalScore < LITE_MODE_RECOMMEND_THRESHOLD
        ? 'Reduced motion is enabled in your OS; Lite Mode is recommended for calmer, lighter rendering.'
        : 'Lite Mode is recommended on this device for smoother performance with zero features removed.';
  } else if (tier === 'moderate') {
    summaryJa = '標準モードで動作します。発熱やバッテリー消費を抑えたい場合は Lite モードも選べます。';
    summaryEn = 'Standard mode works smoothly; choose Lite Mode anytime to save battery or reduce GPU heat.';
  } else {
    summaryJa = '十分な描画性能が検出されました。フル演出の通常モードが快適です（Lite モードも選択可能）。';
    summaryEn = 'Strong hardware detected. Full-effects Standard mode is ready (Lite Mode is also available anytime).';
  }

  cachedReport = {
    measuredAt: Date.now(),
    tier,
    recommendLite,
    totalScore,
    thresholdForLite: LITE_MODE_RECOMMEND_THRESHOLD,
    knownSignalCount,
    hardwareConcurrency,
    deviceMemoryGb,
    gpuRenderer: gpuProbe.renderer,
    gpuTier: gpuProbe.tier,
    effectiveConnectionType,
    saveData,
    viewportWidth,
    viewportHeight,
    devicePixelRatio,
    isCompactOrMobile,
    prefersReducedMotion,
    signals,
    summaryJa,
    summaryEn,
  };

  return cachedReport;
}

export function getSavedLiteModeDecision(): 'lite' | 'standard' | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(LITE_MODE_DECISION_KEY);
    if (raw === 'lite' || raw === 'standard') return raw;
    return null;
  } catch {
    return null;
  }
}

export function saveLiteModeDecision(decision: 'lite' | 'standard'): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LITE_MODE_DECISION_KEY, decision);
  } catch {
    // ignore storage errors
  }
}

export function isLiteModeActiveInDom(): boolean {
  if (typeof document === 'undefined') return false;
  return document.documentElement.getAttribute('data-lite-mode') === 'true';
}

export function isReducedMotionOrLite(): boolean {
  if (isLiteModeActiveInDom()) return true;
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
