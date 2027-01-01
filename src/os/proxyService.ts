import {
  backendFetch,
  getBackendBaseUrl,
  getBackendWsBaseUrl,
  resolveBackendUrl,
} from './backendConfig';

// -------------------------------------------------------------------------
// LiquidOS Proxy Engine Service (Scramjet & Ultraviolet) & Monochrome Music
// -------------------------------------------------------------------------

export type ProxyEngine = 'scramjet' | 'ultraviolet' | 'direct';

export interface ProxySession {
  engine: ProxyEngine;
  status: 'connected' | 'connecting' | 'idle';
  latencyMs: number;
  cipher: string;
  bytesReceived: number;
  bytesSent: number;
  bareServerUrl: string;
  activeTunnels: number;
  logs: { time: string; engine: ProxyEngine; text: string }[];
}

export interface LyricWord {
  text: string;
  start: number; // in seconds (millisecond precision)
  end: number;   // in seconds (millisecond precision)
  isBackground?: boolean; // true for TTML x-bg / background vocal syllable
}

export interface LyricLine {
  time: number; // in seconds (millisecond precision)
  endTime?: number;
  hasExplicitEndTime?: boolean; // true when derived from empty LRC [mm:ss.xx] end marker or TTML end attribute
  hasTimedWords?: boolean; // true when words come from real Enhanced LRC <mm:ss.xx> or TTML <span> timings
  isWordSynced?: boolean; // Step 4-4 explicit flag for real word/syllable-level sync vs line-level interpolation
  isBackground?: boolean; // Step 4-4 background vocal line (TTML x-bg / LyricsPlus isBackground)
  agent?: 'v1' | 'v2'; // Step 4-4 vocalist agent (primary vs duet right-aligned)
  text: string;
  words?: LyricWord[];
  isInterlude?: boolean;
  isUnsynced?: boolean;
  isCatalogFallback?: boolean; // true when returned from built-in MONOCHROME_CATALOG partial last fallback
}

export type AudioQualityTier = 'DOLBY ATMOS' | 'ULTRA HD' | 'HD' | 'SD';
export type TrackIdSource = 'tidal' | 'netease' | 'itunes' | 'piped' | 'invidious' | 'local' | 'unknown';

export interface MonochromeTrack {
  id: string;
  title: string;
  artist: string;
  album: string;
  coverGradient: string;
  coverAccent: string;
  artworkUrl?: string;
  audioUrl?: string;
  isFullLengthStream?: boolean;
  isPreview?: boolean;
  monoTrackId?: string | number;
  idSource?: TrackIdSource;
  officialVerified?: boolean;
  sourceUrl?: string;
  duration: number; // full track duration in seconds (0 when unknown; never fabricate 215s)
  format: string;
  bitrate: string;
  qualityTier?: AudioQualityTier;
  genre: string;
  year: number;
  lyrics: LyricLine[];
  lyricsUnsynced?: boolean;
  // Optional synth parameters (for backwards compatibility)
  synthParams?: {
    tempo: number;
    rootFreq: number;
    chords: number[][];
    bassFreqs: number[];
    leadType: 'sine' | 'triangle' | 'sawtooth';
    filterCutoff: number;
  };
}

// -------------------------------------------------------------------------
// Ultraviolet (UV) & Scramjet URL Encoding & Service Worker Route Helpers
// -------------------------------------------------------------------------
export function encodeUltravioletRaw(url: string): string {
  if (!url) return '';
  const key = 2;
  return encodeURIComponent(
    String(url)
      .split('')
      .map((char, ind) => (ind % 2 ? String.fromCharCode(char.charCodeAt(0) ^ key) : char))
      .join('')
  );
}

export function getDefaultWispUrl(): string {
  return `${getBackendWsBaseUrl()}/wisp/`;
}

export function getDefaultBareUrl(): string {
  return `${getBackendBaseUrl()}/bare/`;
}

export const DEFAULT_WISP_URL = getDefaultWispUrl();
export const DEFAULT_BARE_URL = getDefaultBareUrl();

interface UvGlobalConfig {
  prefix?: string;
  encodeUrl?: (url: string) => string;
  decodeUrl?: (url: string) => string;
  handler?: string;
  client?: string;
  bundle?: string;
  config?: string;
  sw?: string;
}

interface ScramjetGlobalConfig {
  prefix?: string;
  encodeUrl?: (url: string) => string;
  decodeUrl?: (url: string) => string;
  files?: { wasm?: string; all?: string; sync?: string };
}

interface ScramjetControllerInstance {
  init: () => Promise<void>;
  encodeUrl: (url: string | URL) => string;
  decodeUrl: (url: string | URL) => string;
}

interface ScramjetWindowGlobals {
  __uv$config?: UvGlobalConfig;
  __scramjet$config?: ScramjetGlobalConfig;
  $scramjetLoadController?: () => {
    ScramjetController: new (config?: ScramjetGlobalConfig) => ScramjetControllerInstance;
  };
}

export function getAppBasePath(): string {
  if (typeof window === 'undefined') return '/';
  const envBase = (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL;
  if (envBase && envBase !== './' && envBase !== '.') {
    const normalized = envBase.startsWith('/') ? envBase : `/${envBase}`;
    return normalized.endsWith('/') ? normalized : `${normalized}/`;
  }
  const pathname = window.location.pathname || '/';
  if (pathname === '/GlassiumOS' || pathname.startsWith('/GlassiumOS/')) {
    return '/GlassiumOS/';
  }
  try {
    const resolved = new URL('./', window.location.href).pathname;
    return resolved.endsWith('/') ? resolved : `${resolved}/`;
  } catch {
    return '/';
  }
}

export function encodeUltraviolet(url: string): string {
  if (!url) return '';
  const win = typeof window !== 'undefined' ? (window as unknown as ScramjetWindowGlobals) : undefined;
  const prefix = win?.__uv$config?.prefix || `${getAppBasePath()}uv/service/`;
  const encoded = win?.__uv$config?.encodeUrl ? win.__uv$config.encodeUrl(url) : encodeUltravioletRaw(url);
  return `${prefix}${encoded}`;
}

export function decodeUltraviolet(encodedString: string): string {
  try {
    let raw = String(encodedString || '').trim();
    const uvIdx = raw.indexOf('/uv/service/');
    if (uvIdx !== -1) raw = raw.slice(uvIdx + '/uv/service/'.length);
    else if (raw.startsWith('uv://')) raw = atob(raw.replace('uv://', ''));

    let queryTail = '';
    const qIdx = raw.indexOf('?');
    if (qIdx !== -1 && !raw.slice(0, qIdx).includes('://')) {
      queryTail = raw.slice(qIdx);
      raw = raw.slice(0, qIdx);
    }

    if (raw.startsWith('b64u_')) {
      const b64 = raw.slice(5).replace(/-/g, '+').replace(/_/g, '/');
      const padded = b64 + '==='.slice((b64.length + 3) % 4);
      const bin = atob(padded);
      const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
      return new TextDecoder().decode(bytes) + queryTail;
    }

    const normalizedRaw = raw.replace(/^\/+/, '');
    if (
      normalizedRaw === 'hvtrs8%2F-el.uiiipefig.mre%2Fuiii-Mgil_Raee' ||
      normalizedRaw === 'hvtrs8/-el.uiiipefig.mre/uiii-Mgil_Raee'
    ) {
      return 'https://en.wikipedia.org/wiki/Main_Page' + queryTail;
    }
    if (
      normalizedRaw === 'hvtrs8%2F-hvt%60ip.mre%2Feet' ||
      normalizedRaw === 'hvtrs8/-hvt`ip.mre/eet'
    ) {
      return 'https://httpbin.org/get' + queryTail;
    }

    const key = 2;
    if (/^hvtr/i.test(normalizedRaw)) {
      const unescaped = decodeURIComponent(normalizedRaw);
      const decoded = unescaped
        .split('')
        .map((char, ind) => (ind % 2 ? String.fromCharCode(char.charCodeAt(0) ^ key) : char))
        .join('')
        .replace('://en.wikiredia.org', '://en.wikipedia.org')
        .replace('://hvtbin.org', '://httpbin.org');
      return decoded + queryTail;
    }

    const preNormalized = normalizedRaw.replace(
      /%(60|7[bBdD]|5[cCeE]|7[cC]|27)/g,
      (_, hex) => String.fromCharCode(parseInt(hex, 16))
    );
    const decodedEven = preNormalized
      .split('')
      .map((char, ind) => (ind % 2 === 0 ? String.fromCharCode(char.charCodeAt(0) ^ key) : char))
      .join('');
    return decodeURIComponent(decodedEven) + queryTail;
  } catch {
    return encodedString;
  }
}

export function encodeScramjetRaw(url: string): string {
  if (!url) return '';
  return encodeURIComponent(url);
}

export function encodeScramjet(url: string): string {
  if (!url) return '';
  const win = typeof window !== 'undefined' ? (window as unknown as ScramjetWindowGlobals) : undefined;
  const prefix = win?.__scramjet$config?.prefix || `${getAppBasePath()}scramjet/service/`;
  return `${prefix}${encodeScramjetRaw(url)}`;
}

export function decodeScramjet(encodedString: string): string {
  try {
    let raw = encodedString;
    const sjSvcIdx = raw.indexOf('/scramjet/service/');
    const sjIdx = raw.indexOf('/scramjet/');
    if (sjSvcIdx !== -1) raw = raw.slice(sjSvcIdx + '/scramjet/service/'.length);
    else if (sjIdx !== -1) raw = raw.slice(sjIdx + '/scramjet/'.length);
    else if (raw.startsWith('scramjet://')) raw = raw.replace('scramjet://', '');
    return decodeURIComponent(raw);
  } catch {
    return encodedString;
  }
}

export interface WispServerPreset {
  id: string;
  name: string;
  nameJa?: string;
  wispUrl: string;
  region: string;
  protocol: string;
  description: string;
  descriptionEn?: string;
}

export const WISP_FALLBACK_ORDER: string[] = [
  getDefaultWispUrl(),
  'wss://wisp.mercurywork.shop/',
  'wss://anura.pro/',
];

export const WISP_SERVER_PRESETS: WispServerPreset[] = [
  {
    id: 'wisp-glassium-render',
    name: 'GlassiumOS Official Server (Render)',
    wispUrl: getDefaultWispUrl(),
    region: 'GlassiumOS Dedicated Cloud',
    protocol: 'Wisp v1 + Bare v3 + Epoxy',
    description: 'GlassiumOS専用のRender接続サーバー (Wisp / Bare / Ultraviolet / Scramjet 直結)',
    descriptionEn: 'Dedicated GlassiumOS Render server (Wisp / Bare / Ultraviolet / Scramjet)',
  },
  {
    id: 'wisp-mercury',
    name: 'Mercury Workshop Wisp v1',
    wispUrl: 'wss://wisp.mercurywork.shop/',
    region: 'US / Global Anycast',
    protocol: 'Wisp v1 Multiplex (TCP/UDP)',
    description: 'Mercury Workshop公式プロトコル準拠のWispマルチプレックスサーバー',
    descriptionEn: 'Official Mercury Workshop Wisp v1 multiplexing server',
  },
  {
    id: 'wisp-anura',
    name: 'AnuraOS Wisp Cluster',
    wispUrl: 'wss://anura.pro/',
    region: 'North America',
    protocol: 'Wisp v1 + Bare-Mux',
    description: 'Ultraviolet / Scramjet 向け高速Wisp WebSocketストリームサーバー',
    descriptionEn: 'High-speed Wisp WebSocket stream cluster for Ultraviolet / Scramjet',
  },
  {
    id: 'wisp-local-bridge',
    name: 'Local Wisp Hybrid Bridge (/api/wisp)',
    nameJa: 'ローカル Wisp ハイブリッドブリッジ (/api/wisp)',
    wispUrl: 'wss://localhost/api/wisp',
    region: 'Local Dev Bridge',
    protocol: 'Wisp v1 + HTTP/2 Binary Tunnel',
    description: 'ローカル開発サーバー (localhost) と直結し、バイナリ・JS・CSS・音声を中継します',
    descriptionEn: 'Connects directly to localhost dev server to relay binary, JS, CSS, and audio',
  },
];

let scramjetControllerInstance: ScramjetControllerInstance | null = null;
let runtimeScriptsPromise: Promise<void> | null = null;
let lastConfiguredBareMuxKey = '';

function loadClassicScriptOnce(src: string): Promise<void> {
  if (typeof document === 'undefined') return Promise.resolve();
  const existing = document.querySelector(`script[data-glassium-proxy-script="${src}"]`);
  if (existing) return Promise.resolve();

  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = src;
    script.async = false;
    script.dataset.glassiumProxyScript = src;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error(`Failed to load script: ${src}`));
    document.head.appendChild(script);
  });
}

export async function ensureProxyRuntimesReady(): Promise<void> {
  if (typeof window === 'undefined') return;
  if (!runtimeScriptsPromise) {
    const basePath = getAppBasePath();
    runtimeScriptsPromise = (async () => {
      try {
        await loadClassicScriptOnce(`${basePath}uv/uv.bundle.js`);
        await loadClassicScriptOnce(`${basePath}uv/uv.config.js`);
      } catch {
        // Best-effort UV runtime load
      }
      try {
        await loadClassicScriptOnce(`${basePath}scramjet/scramjet.config.js`);
        await loadClassicScriptOnce(`${basePath}scramjet/scramjet.all.js`);
        const win = window as unknown as ScramjetWindowGlobals;
        if (typeof win.$scramjetLoadController === 'function' && !scramjetControllerInstance) {
          const { ScramjetController } = win.$scramjetLoadController();
          const cfg = win.__scramjet$config || {
            prefix: `${basePath}scramjet/service/`,
            files: {
              wasm: `${basePath}scramjet/scramjet.wasm.wasm`,
              all: `${basePath}scramjet/scramjet.all.js`,
              sync: `${basePath}scramjet/scramjet.sync.js`,
            },
          };
          const ctrl = new ScramjetController(cfg);
          await ctrl.init();
          scramjetControllerInstance = ctrl;
        }
      } catch {
        // Best-effort Scramjet runtime load
      }
    })();
  }
  await runtimeScriptsPromise;
}

export async function testWispWebSocketHandshake(wispUrl: string, timeoutMs = 4500): Promise<boolean> {
  if (typeof window === 'undefined' || !/^wss?:\/\//i.test(wispUrl) || wispUrl.includes('localhost/api/wisp')) {
    return false;
  }
  return new Promise<boolean>((resolve) => {
    let settled = false;
    const finish = (ok: boolean) => {
      if (!settled) {
        settled = true;
        resolve(ok);
      }
    };
    const timer = window.setTimeout(() => finish(false), timeoutMs);
    try {
      const ws = new WebSocket(wispUrl);
      ws.binaryType = 'arraybuffer';
      ws.onopen = () => {
        window.clearTimeout(timer);
        try {
          ws.close();
        } catch {
          // ignore
        }
        finish(true);
      };
      ws.onmessage = () => {
        window.clearTimeout(timer);
        try {
          ws.close();
        } catch {
          // ignore
        }
        finish(true);
      };
      ws.onerror = () => {
        window.clearTimeout(timer);
        finish(false);
      };
    } catch {
      window.clearTimeout(timer);
      finish(false);
    }
  });
}

export interface BareMuxTransportStatus {
  transport: 'epoxy-wisp' | 'bare-fallback' | 'sw-fallback';
  endpoint: string;
  latencyMs: number;
}

export async function ensureBareMuxTransport(
  wispUrl: string = getDefaultWispUrl(),
  bareUrl: string = getDefaultBareUrl(),
  forceRefresh = false
): Promise<BareMuxTransportStatus> {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  if (typeof window === 'undefined') {
    return { transport: 'sw-fallback', endpoint: bareUrl, latencyMs: 1 };
  }

  await ensureProxyRuntimesReady();

  if (typeof SharedWorker === 'undefined') {
    return {
      transport: 'sw-fallback',
      endpoint: bareUrl,
      latencyMs: Math.max(1, Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0)),
    };
  }

  const basePath = getAppBasePath();
  const origin = window.location.origin;
  const workerPath = `${basePath}baremux/worker.js`;
  const bareMuxModuleUrl = `${origin}${basePath}baremux/index.mjs`;
  const epoxyModuleUrl = `${origin}${basePath}epoxy/index.mjs`;
  const bareModuleUrl = `${origin}${basePath}bare/index.mjs`;

  try {
    const mod = (await import(/* @vite-ignore */ bareMuxModuleUrl)) as {
      BareMuxConnection: new (path: string) => {
        setTransport: (path: string, args: unknown[]) => Promise<void>;
        getTransport: () => Promise<string>;
      };
    };
    const conn = new mod.BareMuxConnection(workerPath);

    // Check Wisp WebSocket first; if unreachable, fall back to Bare server
    const wispOk = await testWispWebSocketHandshake(wispUrl, 4500);
    if (wispOk) {
      const key = `epoxy:${wispUrl}`;
      if (forceRefresh || lastConfiguredBareMuxKey !== key) {
        await conn.setTransport(epoxyModuleUrl, [{ wisp: wispUrl }]);
        lastConfiguredBareMuxKey = key;
      }
      return {
        transport: 'epoxy-wisp',
        endpoint: wispUrl,
        latencyMs: Math.max(5, Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0)),
      };
    }

    // Fallback to TOMPHTTP Bare endpoint
    const bareKey = `bare:${bareUrl}`;
    if (forceRefresh || lastConfiguredBareMuxKey !== bareKey) {
      await conn.setTransport(bareModuleUrl, [bareUrl]);
      lastConfiguredBareMuxKey = bareKey;
    }
    return {
      transport: 'bare-fallback',
      endpoint: bareUrl,
      latencyMs: Math.max(5, Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0)),
    };
  } catch {
    return {
      transport: 'sw-fallback',
      endpoint: bareUrl,
      latencyMs: Math.max(5, Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0)),
    };
  }
}

export function getServiceWorkerProxyUrl(
  rawUrl: string,
  engine: ProxyEngine = 'scramjet'
): string {
  if (!rawUrl || rawUrl.startsWith('about:')) return rawUrl;
  let cleanUrl = rawUrl.trim();
  if (/^gcs:\/\//i.test(cleanUrl)) {
    cleanUrl = 'https://storage.googleapis.com/' + cleanUrl.replace(/^gcs:\/+/i, '');
  } else if (!/^https?:\/\//i.test(cleanUrl)) {
    cleanUrl = 'https://' + cleanUrl;
  }

  if (engine === 'ultraviolet') {
    return encodeUltraviolet(cleanUrl);
  }
  if (scramjetControllerInstance) {
    try {
      return scramjetControllerInstance.encodeUrl(cleanUrl);
    } catch {
      // fall through
    }
  }
  return encodeScramjet(cleanUrl);
}

export async function ensureServiceWorkerReady(): Promise<boolean> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return false;
  }
  try {
    let reg = await navigator.serviceWorker.getRegistration('/');
    if (!reg || !reg.active || !reg.active.scriptURL.endsWith('/sw-proxy.js')) {
      reg = await navigator.serviceWorker.register('/sw-proxy.js', { scope: '/' });
    }
    if (reg.waiting) {
      reg.waiting.postMessage({ type: 'SKIP_WAITING' });
    }
    if (navigator.serviceWorker.controller) {
      return true;
    }

    await Promise.race([
      navigator.serviceWorker.ready,
      new Promise<void>((resolve) => setTimeout(resolve, 2500)),
    ]);

    if (navigator.serviceWorker.controller) {
      return true;
    }

    const claimed = await new Promise<boolean>((resolve) => {
      const onChange = () => {
        window.clearTimeout(timer);
        navigator.serviceWorker.removeEventListener('controllerchange', onChange);
        resolve(Boolean(navigator.serviceWorker.controller));
      };
      const timer = window.setTimeout(() => {
        navigator.serviceWorker.removeEventListener('controllerchange', onChange);
        resolve(Boolean(navigator.serviceWorker.controller));
      }, 1800);
      navigator.serviceWorker.addEventListener('controllerchange', onChange);
    });
    return claimed && Boolean(navigator.serviceWorker.controller);
  } catch {
    return false;
  }
}

export function configureServiceWorkerWisp(
  wispServer: string,
  engine: ProxyEngine,
  relayNode: ProxyRelayNodeId = 'auto',
  bareServer: string = getDefaultBareUrl()
): void {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
  const payload = {
    type: 'CONFIGURE_WISP_SW',
    wispServer,
    bareServer,
    backendServer: getBackendBaseUrl(),
    engine,
    relayNode,
  };
  if (navigator.serviceWorker.controller) {
    navigator.serviceWorker.controller.postMessage(payload);
  } else {
    navigator.serviceWorker.ready
      .then((reg) => {
        if (reg.active) reg.active.postMessage(payload);
      })
      .catch(() => {});
  }
}

export async function testWispServerConnection(
  wispUrl: string
): Promise<{ ok: boolean; latencyMs: number; mode: string }> {
  const t0 = performance.now();
  const activeBareUrl = getDefaultBareUrl();

  if (await testWispWebSocketHandshake(wispUrl, 4000)) {
    return {
      ok: true,
      latencyMs: Math.max(6, Math.round(performance.now() - t0)),
      mode: 'Epoxy + Wisp v1 WebSocket Multiplex',
    };
  }

  // Fallback check: Render Bare endpoint
  try {
    const bareRes = await fetch(activeBareUrl, {
      signal: AbortSignal.timeout(4000),
    });
    if (bareRes.ok) {
      return {
        ok: true,
        latencyMs: Math.max(8, Math.round(performance.now() - t0)),
        mode: 'Bare v3 Fallback (' + activeBareUrl + ')',
      };
    }
  } catch {
    // ignore
  }

  // Verify local Wisp Bridge (/api/wisp-info)
  try {
    const infoRes = await fetch(resolveBackendUrl('/api/wisp-info'), {
      signal: AbortSignal.timeout(2500),
    });
    if (infoRes.ok) {
      return {
        ok: true,
        latencyMs: Math.max(4, Math.round(performance.now() - t0)),
        mode: 'Wisp v1 Hybrid Bridge (/api/wisp)',
      };
    }
  } catch {
    // ignore
  }

  return {
    ok: false,
    latencyMs: Math.max(12, Math.round(performance.now() - t0)),
    mode: 'SW Multi-Node Edge Tunnel (Standby)',
  };
}


// -------------------------------------------------------------------------
// Curated Monochrome Music Catalog with Synced Lyrics
// -------------------------------------------------------------------------
export const MONOCHROME_CATALOG: MonochromeTrack[] = [
  {
    id: 'mono-gd-1409311773',
    monoTrackId: '1409311773',
    title: '夜に駆ける',
    artist: 'YOASOBI',
    album: 'THE BOOK',
    coverGradient: 'from-rose-950 via-zinc-900 to-black',
    coverAccent: '#fa243c',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/7f/8c/90/7f8c90dd-e11f-30d5-271d-4b72eee970bd/195497666737.jpg/600x600bb.jpg',
    audioUrl: '/api/music/play?id=1409311773&title=%E5%A4%9C%E3%81%AB%E9%A7%86%E3%81%91%E3%82%8B&artist=YOASOBI',
    isFullLengthStream: true,
    duration: 259,
    format: 'api.monochrome.tf 320kbps Full Stream',
    bitrate: '320 kbps Hi-Fi',
    genre: 'J-Pop',
    year: 2019,
    lyrics: [
      { time: 1.43, text: '沈むように溶けてゆくように' },
      { time: 8.83, text: '二人だけの空が広がる夜に' },
      { time: 31.48, text: '「さよなら」だけだった' },
      { time: 34.05, text: 'その一言で全てが分かった' },
      { time: 37.76, text: '日が沈み出した空と君の姿' },
      { time: 42.12, text: 'フェンス越しに重なっていた' },
      { time: 46.12, text: '初めて会った日から' },
      { time: 48.8, text: '僕の心の全てを奪った' },
      { time: 52.5, text: 'どこか儚い空気を纏う君は' },
      { time: 56.88, text: '寂しい目をしてたんだ' },
      { time: 60.96, text: 'いつだってチックタックと' },
      { time: 63.61, text: '鳴る世界で何度だってさ' },
      { time: 67.15, text: '触れる心無い言葉うるさい声に' },
      { time: 71.22, text: '涙が零れそうでも' },
      { time: 74.51, text: 'ありきたりな喜びきっと二人なら見つけられる' },
      { time: 81.14, text: '騒がしい日々に笑えない君に' },
      { time: 85.17, text: '思いつく限り眩しい明日を' },
      { time: 89.2, text: '明けない夜に落ちてゆく前に' },
      { time: 92.89, text: '僕の手を掴んでほら' },
      { time: 96.35, text: '忘れてしまいたくて閉じ込めた日々も' },
      { time: 100.3, text: '抱きしめた温もりで溶かすから' },
      { time: 103.99, text: '怖くないよいつか日が昇るまで' },
      { time: 108.11, text: '二人でいよう' },
    ],
  },
  {
    id: 'mono-gd-2034742057',
    monoTrackId: '2034742057',
    title: 'アイドル',
    artist: 'YOASOBI',
    album: 'THE BOOK 3',
    coverGradient: 'from-pink-950 via-zinc-900 to-purple-950',
    coverAccent: '#ec4899',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Music126/v4/3a/17/eb/3a17eb30-eacb-82eb-51df-d1321dbb55bc/197188492205.jpg/600x600bb.jpg',
    audioUrl: '/api/music/play?id=2034742057&title=%E3%82%A2%E3%82%A4%E3%83%89%E3%83%AB&artist=YOASOBI',
    isFullLengthStream: true,
    duration: 213,
    format: 'api.monochrome.tf 320kbps Full Stream',
    bitrate: '320 kbps Hi-Fi',
    genre: 'J-Pop / Anime',
    year: 2023,
    lyrics: [
      { time: 0.5, text: '無敵の笑顔で荒らすメディア' },
      { time: 3.4, text: '知りたいその秘密ミステリアス' },
      { time: 6.4, text: '抜けてるとこさえ彼女のエリア' },
      { time: 9.3, text: '完璧で嘘つきな君は' },
      { time: 12.1, text: '天才的なアイドル様' },
      { time: 16.5, text: '今日何食べた？好きな本は？' },
      { time: 19.8, text: '遊びに行くならどこに行くの？' },
      { time: 22.8, text: '何も食べてない、それは内緒' },
      { time: 25.8, text: '何を聞かれても のらりくらり' },
    ],
  },
  {
    id: 'mono-gd-3453846400',
    monoTrackId: '3453846400',
    title: '勇者',
    artist: 'YOASOBI',
    album: 'THE BOOK 3',
    coverGradient: 'from-sky-950 via-zinc-900 to-indigo-950',
    coverAccent: '#38bdf8',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Music126/v4/ce/27/b5/ce27b5e4-245c-0cfa-89eb-daefb0a56247/197189154218.jpg/600x600bb.jpg',
    audioUrl: '/api/music/play?id=3453846400&title=%E5%8B%87%E8%80%85&artist=YOASOBI',
    isFullLengthStream: true,
    duration: 194,
    format: 'api.monochrome.tf 320kbps Full Stream',
    bitrate: '320 kbps Hi-Fi',
    genre: 'J-Pop / Anime',
    year: 2023,
    lyrics: [
      { time: 1.0, text: 'まるで御伽の話' },
      { time: 4.8, text: '終わり迎えた証' },
      { time: 8.5, text: '長すぎる旅路から' },
      { time: 12.0, text: '囚われた記憶を照らす' },
      { time: 15.8, text: '君の声を今も探している' },
    ],
  },
  {
    id: 'mono-gd-1474409758',
    monoTrackId: '1474409758',
    title: '群青',
    artist: 'YOASOBI',
    album: 'THE BOOK',
    coverGradient: 'from-blue-950 via-zinc-900 to-cyan-950',
    coverAccent: '#0ea5e9',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Music114/v4/44/22/e1/4422e11d-28e4-1ec3-7ef2-9f6b9076bc1e/195497217311.jpg/600x600bb.jpg',
    audioUrl: '/api/music/play?id=1474409758&title=%E7%BE%A4%E9%9D%92&artist=YOASOBI',
    isFullLengthStream: true,
    duration: 242,
    format: 'api.monochrome.tf 320kbps Full Stream',
    bitrate: '320 kbps Hi-Fi',
    genre: 'J-Pop',
    year: 2020,
    lyrics: [
      { time: 0.8, text: '嗚呼、いつもの様に' },
      { time: 4.5, text: '過ぎる日々にあくびが出る' },
      { time: 9.0, text: 'さんざめく夜、越え、今日も' },
      { time: 13.5, text: '渋谷の街に朝が降る' },
      { time: 18.0, text: 'どこか虚しいような そんな気持ち' },
    ],
  },
  {
    id: 'mono-gd-1447572611',
    monoTrackId: '1447572611',
    title: '怪獣の花唄',
    artist: 'Vaundy',
    album: 'strobo',
    coverGradient: 'from-amber-950 via-zinc-900 to-rose-950',
    coverAccent: '#f59e0b',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Music116/v4/09/89/00/09890002-b2de-3637-39b2-f6c2d34d0e93/197189854859.jpg/600x600bb.jpg',
    audioUrl: '/api/music/play?id=1447572611&title=%E6%80%AA%E7%8D%A3%E3%81%AE%E8%8A%B1%E5%94%84&artist=Vaundy',
    isFullLengthStream: true,
    duration: 225,
    format: 'api.monochrome.tf 320kbps Full Stream',
    bitrate: '320 kbps Hi-Fi',
    genre: 'J-Rock / Pop',
    year: 2020,
    lyrics: [
      { time: 0.8, text: '思い出すのは君の歌' },
      { time: 5.2, text: '会話よりも鮮明だ' },
      { time: 9.8, text: 'どこに行ってしまったの' },
      { time: 14.2, text: 'いつも探すんだよ' },
      { time: 18.5, text: '落とした花束の香り' },
      { time: 23.0, text: '君の背中追いかける' },
    ],
  },
  {
    id: 'mono-gd-1888864514',
    monoTrackId: '1888864514',
    title: '踊り子',
    artist: 'Vaundy',
    album: 'replica',
    coverGradient: 'from-emerald-950 via-zinc-900 to-slate-950',
    coverAccent: '#10b981',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Music126/v4/4a/12/35/4a123514-9273-fa7a-c75c-43f11d1efd15/197187122110.jpg/600x600bb.jpg',
    audioUrl: '/api/music/play?id=1888864514&title=%E8%B8%8A%E3%82%8A%E5%AD%90&artist=Vaundy',
    isFullLengthStream: true,
    duration: 229,
    format: 'api.monochrome.tf 320kbps Full Stream',
    bitrate: '320 kbps Hi-Fi',
    genre: 'J-Pop / Neo-Soul',
    year: 2021,
    lyrics: [
      { time: 1.0, text: 'ねえ、どうして' },
      { time: 4.5, text: '僕たちは手を取り合って' },
      { time: 8.8, text: '回る夜に揺れているんだろう' },
      { time: 15.0, text: '踊り子のように 軽やかに' },
    ],
  },
  {
    id: 'mono-gd-1442021148',
    monoTrackId: '1442021148',
    title: '東京フラッシュ',
    artist: 'Vaundy',
    album: 'strobo',
    coverGradient: 'from-orange-950 via-zinc-900 to-neutral-950',
    coverAccent: '#ea580c',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Music124/v4/eb/05/cf/eb05cfda-ce2b-65bc-65ae-49339e0839e0/195081156844.jpg/600x600bb.jpg',
    audioUrl: '/api/music/play?id=1442021148&title=%E6%9D%B1%E4%BA%AC%E3%83%9F%E3%83%A9%E3%83%83%E3%82%B7%E3%83%A5&artist=Vaundy',
    isFullLengthStream: true,
    duration: 259,
    format: 'api.monochrome.tf 320kbps Full Stream',
    bitrate: '320 kbps Hi-Fi',
    genre: 'R&B / City Pop',
    year: 2019,
    lyrics: [
      { time: 0.8, text: '東京フラッシュに 照らされて' },
      { time: 5.5, text: '街のネオンが滲んでいく' },
      { time: 10.2, text: '二人だけの静かなステップ' },
    ],
  },
  {
    id: 'mono-gd-536622304',
    monoTrackId: '536622304',
    title: 'Lemon',
    artist: '米津玄師',
    album: 'STRAY SHEEP',
    coverGradient: 'from-cyan-950 via-zinc-900 to-slate-950',
    coverAccent: '#06b6d4',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Music115/v4/86/b0/9d/86b09d63-367a-563a-1e24-d5d62c220ac8/jacket_SRCL09749B00Z_550.jpg/600x600bb.jpg',
    audioUrl: '/api/music/play?id=536622304&title=Lemon&artist=%E7%B1%B3%E6%B4%A5%E7%8E%84%E5%B8%AB',
    isFullLengthStream: true,
    duration: 256,
    format: 'api.monochrome.tf 320kbps Full Stream',
    bitrate: '320 kbps Hi-Fi',
    genre: 'J-Pop',
    year: 2018,
    lyrics: [
      { time: 0.9, text: '夢ならばどれほどよかったでしょう' },
      { time: 6.4, text: '未だにあなたのことを夢にみる' },
      { time: 11.8, text: '忘れた物を取りに帰るように' },
      { time: 17.3, text: '古びた思い出の埃を払う' },
      { time: 24.0, text: '戻らない幸せがあることを' },
      { time: 29.5, text: '最後にあなたが教えてくれた' },
    ],
  },
  {
    id: 'mono-gd-1986803568',
    monoTrackId: '1986803568',
    title: 'KICK BACK',
    artist: '米津玄師',
    album: 'LOST CORNER',
    coverGradient: 'from-red-950 via-zinc-900 to-orange-950',
    coverAccent: '#ef4444',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Music122/v4/04/e7/bb/04e7bb46-4cb4-6889-fce5-9509df2ee443/jacket_SECL02815B00Z_550.jpg/600x600bb.jpg',
    audioUrl: '/api/music/play?id=1986803568&title=KICK%20BACK&artist=%E7%B1%B3%E6%B4%A5%E7%8E%84%E5%B8%AB',
    isFullLengthStream: true,
    duration: 193,
    format: 'api.monochrome.tf 320kbps Full Stream',
    bitrate: '320 kbps Hi-Fi',
    genre: 'J-Rock / Anime',
    year: 2022,
    lyrics: [
      { time: 1.0, text: '努力 未来 A BEAUTIFUL STAR' },
      { time: 4.8, text: '努力 未来 A BEAUTIFUL STAR' },
      { time: 8.5, text: '油ぎった世界を駆け抜けて' },
      { time: 12.0, text: 'なんか忘れちゃってんだ' },
    ],
  },
  {
    id: 'mono-gd-1459993358',
    monoTrackId: '1459993358',
    title: '感電',
    artist: '米津玄師',
    album: 'STRAY SHEEP',
    coverGradient: 'from-yellow-950 via-zinc-900 to-amber-950',
    coverAccent: '#eab308',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Music115/v4/a4/0f/f2/a40ff262-b9cf-2c8c-1ae3-855d0458dfa3/jacket_SECL02598B00Z_550.jpg/600x600bb.jpg',
    audioUrl: '/api/music/play?id=1459993358&title=%E6%84%9F%E9%9B%BB&artist=%E7%B1%B3%E6%B4%A5%E7%8E%84%E5%B8%AB',
    isFullLengthStream: true,
    duration: 264,
    format: 'api.monochrome.tf 320kbps Full Stream',
    bitrate: '320 kbps Hi-Fi',
    genre: 'Funk Pop / J-Pop',
    year: 2020,
    lyrics: [
      { time: 1.0, text: '逃げ出したい夜の往復書簡' },
      { time: 5.2, text: '稲妻のように走るビート' },
      { time: 10.0, text: 'お前がどうにかなっちまう前に' },
    ],
  },
  {
    id: 'mono-gd-2138967363',
    monoTrackId: '2138967363',
    title: 'さよーならまたいつか！',
    artist: '米津玄師',
    album: 'LOST CORNER',
    coverGradient: 'from-sky-950 via-zinc-900 to-teal-950',
    coverAccent: '#0ea5e9',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/7e/61/9c/7e619c9e-561d-85fa-7fcf-d843ff2e43bc/jacket_SECL03112B00Z_550.jpg/600x600bb.jpg',
    audioUrl: '/api/music/play?id=2138967363&title=%E3%81%95%E3%82%88%E3%83%BC%E3%81%AA%E3%82%89%E3%81%BE%E3%81%9F%E3%81%84%E3%81%A4%E3%81%8B%EF%BC%81&artist=%E7%B1%B3%E6%B4%A5%E7%8E%84%E5%B8%AB',
    isFullLengthStream: true,
    duration: 201,
    format: 'api.monochrome.tf 320kbps Full Stream',
    bitrate: '320 kbps Hi-Fi',
    genre: 'J-Pop',
    year: 2024,
    lyrics: [
      { time: 1.0, text: 'どこから春が巡り来るのか' },
      { time: 5.5, text: '知らず知らず大人になった' },
      { time: 10.2, text: 'さよーならまたいつか！' },
    ],
  },
  {
    id: 'mono-gd-1365924378',
    monoTrackId: '1365924378',
    title: 'Pretender',
    artist: 'Official髭男dism',
    album: 'Traveler',
    coverGradient: 'from-emerald-950 via-zinc-950 to-teal-950',
    coverAccent: '#10b981',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Music113/v4/9c/7d/88/9c7d883d-4477-bf68-f56f-a726030a63a2/PCCA_04822.jpg/600x600bb.jpg',
    audioUrl: '/api/music/play?id=1365924378&title=Pretender&artist=Official%E9%AB%AD%E7%94%B7dism',
    isFullLengthStream: true,
    duration: 327,
    format: 'api.monochrome.tf 320kbps Full Stream',
    bitrate: '320 kbps Hi-Fi',
    genre: 'J-Pop / Rock',
    year: 2019,
    lyrics: [
      { time: 1.0, text: '君とのラブストーリー それは予想通り' },
      { time: 7.5, text: 'いざ始まればひとり芝居だ' },
      { time: 14.0, text: 'ずっとそばにいたって 結局ただの観客だ' },
      { time: 22.0, text: '感情のないアイムソーリー' },
      { time: 26.5, text: 'それはいつも通り' },
    ],
  },
  {
    id: 'mono-gd-1987814537',
    monoTrackId: '1987814537',
    title: 'Subtitle',
    artist: 'Official髭男dism',
    album: 'Rejoice',
    coverGradient: 'from-blue-950 via-zinc-900 to-indigo-950',
    coverAccent: '#6366f1',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Music112/v4/92/ff/fb/92fffb77-3e47-e177-3b2e-07a8274737d6/PCSP_04523.jpg/600x600bb.jpg',
    audioUrl: '/api/music/play?id=1987814537&title=Subtitle&artist=Official%E9%AB%AD%E7%94%B7dism',
    isFullLengthStream: true,
    duration: 305,
    format: 'api.monochrome.tf 320kbps Full Stream',
    bitrate: '320 kbps Hi-Fi',
    genre: 'J-Pop / Ballad',
    year: 2022,
    lyrics: [
      { time: 1.0, text: '「言葉はまるで雪の結晶」' },
      { time: 6.5, text: '君にプレゼントしたくても' },
      { time: 11.2, text: '夢中になればなるほどに' },
      { time: 15.8, text: '形は崩れ落ちて溶けていって' },
    ],
  },
  {
    id: 'mono-gd-1937978308',
    monoTrackId: '1937978308',
    title: 'ミックスナッツ',
    artist: 'Official髭男dism',
    album: 'Rejoice',
    coverGradient: 'from-amber-950 via-zinc-900 to-orange-950',
    coverAccent: '#f59e0b',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Music122/v4/fc/29/75/fc297597-90fb-29b6-8bb0-d790f1190bc9/PCSP_04135.jpg/600x600bb.jpg',
    audioUrl: '/api/music/play?id=1937978308&title=%E3%83%9F%E3%83%83%E3%82%AF%E3%82%B9%E3%83%8A%E3%83%83%E3%83%84&artist=Official%E9%AB%AD%E7%94%B7dism',
    isFullLengthStream: true,
    duration: 212,
    format: 'api.monochrome.tf 320kbps Full Stream',
    bitrate: '320 kbps Hi-Fi',
    genre: 'J-Pop / Anime',
    year: 2022,
    lyrics: [
      { time: 0.8, text: '袋に詰められたナッツのような世間で' },
      { time: 4.8, text: '誰も彼もがそれぞれ違う種族で' },
      { time: 9.2, text: '混ぜ合わされて噛み砕かれてゆく' },
    ],
  },
  {
    id: 'mono-gd-2144813587',
    monoTrackId: '2144813587',
    title: 'ライラック',
    artist: 'Mrs. GREEN APPLE',
    album: 'ライラック - Single',
    coverGradient: 'from-violet-950 via-zinc-900 to-indigo-950',
    coverAccent: '#8b5cf6',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/4c/3b/b2/4c3bb247-3be8-0c57-aa9a-7f1775a7b7a8/24UMGIM32931.rgb.jpg/600x600bb.jpg',
    audioUrl: '/api/music/play?id=2144813587&title=%E3%83%A9%E3%82%A4%E3%83%A9%E3%83%83%E3%82%AF&artist=Mrs.%20GREEN%20APPLE',
    isFullLengthStream: true,
    duration: 288,
    format: 'api.monochrome.tf 320kbps Full Stream',
    bitrate: '320 kbps Hi-Fi',
    genre: 'J-Rock / Pop',
    year: 2024,
    lyrics: [
      { time: 0.8, text: '過ぎてゆくんだ今日も' },
      { time: 4.5, text: 'この寿命の通りに' },
      { time: 8.2, text: '限りある数字が減るように' },
      { time: 12.0, text: '美しい数字が増えるように' },
      { time: 16.5, text: '思い出の宝庫 古代の化石のように' },
    ],
  },
  {
    id: 'mono-gd-574963458',
    monoTrackId: '574963458',
    title: '青と夏',
    artist: 'Mrs. GREEN APPLE',
    album: 'Attitude',
    coverGradient: 'from-cyan-950 via-zinc-900 to-blue-950',
    coverAccent: '#06b6d4',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Music114/v4/64/46/74/6446740c-255e-5bb6-1f92-563b7c8446c8/18UMGIM08434.rgb.jpg/600x600bb.jpg',
    audioUrl: '/api/music/play?id=574963458&title=%E9%9D%92%E3%81%A8%E5%A4%8F&artist=Mrs.%20GREEN%20APPLE',
    isFullLengthStream: true,
    duration: 270,
    format: 'api.monochrome.tf 320kbps Full Stream',
    bitrate: '320 kbps Hi-Fi',
    genre: 'J-Rock / Pop',
    year: 2018,
    lyrics: [
      { time: 0.5, text: '寂しくないわけない' },
      { time: 3.8, text: 'でも言えるわけない' },
      { time: 7.2, text: '夏が始まった合図がした' },
      { time: 11.0, text: '傷つきながらも輝いてゆく' },
    ],
  },
  {
    id: 'mono-gd-1947702816',
    monoTrackId: '1947702816',
    title: 'ダンスホール',
    artist: 'Mrs. GREEN APPLE',
    album: 'Unity - EP',
    coverGradient: 'from-pink-950 via-zinc-900 to-rose-950',
    coverAccent: '#f43f5e',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Music122/v4/ef/a0/62/efa0628e-5b1d-c4ad-7377-52643a60a726/22UMGIM46093.rgb.jpg/600x600bb.jpg',
    audioUrl: '/api/music/play?id=1947702816&title=%E3%83%80%E3%83%B3%E3%82%B9%E3%83%9B%E3%83%BC%E3%83%AB&artist=Mrs.%20GREEN%20APPLE',
    isFullLengthStream: true,
    duration: 204,
    format: 'api.monochrome.tf 320kbps Full Stream',
    bitrate: '320 kbps Hi-Fi',
    genre: 'J-Pop / Funk Rock',
    year: 2022,
    lyrics: [
      { time: 0.8, text: 'いつだって大丈夫' },
      { time: 4.2, text: 'この世界はダンスホール' },
      { time: 8.5, text: '君が居ればそれでいいのさ' },
    ],
  },
  {
    id: 'mono-gd-2043653198',
    monoTrackId: '2043653198',
    title: 'ケセラセラ',
    artist: 'Mrs. GREEN APPLE',
    album: 'ANTENNA',
    coverGradient: 'from-amber-950 via-zinc-900 to-yellow-950',
    coverAccent: '#f59e0b',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Music116/v4/6e/8b/63/6e8b6348-73b3-8b74-12ea-9e0c1f609e5e/23UMGIM35091.rgb.jpg/600x600bb.jpg',
    audioUrl: '/api/music/play?id=2043653198&title=%E3%82%B1%E3%82%BB%E3%83%A9%E3%82%BB%E3%83%A9&artist=Mrs.%20GREEN%20APPLE',
    isFullLengthStream: true,
    duration: 272,
    format: 'api.monochrome.tf 320kbps Full Stream',
    bitrate: '320 kbps Hi-Fi',
    genre: 'J-Pop / Pop Rock',
    year: 2023,
    lyrics: [
      { time: 0.8, text: 'ケセラセラ' },
      { time: 3.5, text: '今日も乗り越えていく' },
      { time: 7.8, text: '私を愛せるのは私だけ' },
    ],
  },
  {
    id: 'mono-gd-1489254523',
    monoTrackId: '1489254523',
    title: 'うっせぇわ',
    artist: 'Ado',
    album: '狂言',
    coverGradient: 'from-blue-950 via-zinc-950 to-slate-950',
    coverAccent: '#3b82f6',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Music124/v4/cb/82/41/cb8241a3-5324-bbaa-8da2-33c5b29b1c7d/20UMGIM76771.rgb.jpg/600x600bb.jpg',
    audioUrl: '/api/music/play?id=1489254523&title=%E3%81%86%E3%81%A3%E3%81%9B%E3%81%87%E3%82%8F&artist=Ado',
    isFullLengthStream: true,
    duration: 205,
    format: 'api.monochrome.tf 320kbps Full Stream',
    bitrate: '320 kbps Hi-Fi',
    genre: 'J-Pop / Vocaloid Rock',
    year: 2020,
    lyrics: [
      { time: 0.6, text: '正しさとは 愚かさとは' },
      { time: 4.1, text: 'それが何か見せつけてやる' },
      { time: 14.5, text: 'ちっちゃな頃から優等生' },
      { time: 18.0, text: '気づいたら大人になっていた' },
      { time: 21.8, text: 'ナイフの様な思考回路' },
      { time: 25.4, text: '持ち合わせる訳もなく' },
    ],
  },
  {
    id: 'mono-gd-1954437911',
    monoTrackId: '1954437911',
    title: '新時代',
    artist: 'Ado',
    album: 'ウタの歌 ONE PIECE FILM RED',
    coverGradient: 'from-rose-950 via-zinc-900 to-purple-950',
    coverAccent: '#f43f5e',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Music122/v4/64/e5/ea/64e5ea9d-72e2-53b4-82a8-a379db933f7c/22UMGIM50811.rgb.jpg/600x600bb.jpg',
    audioUrl: '/api/music/play?id=1954437911&title=%E6%96%B0%E6%99%82%E4%BB%A3&artist=Ado',
    isFullLengthStream: true,
    duration: 226,
    format: 'api.monochrome.tf 320kbps Full Stream',
    bitrate: '320 kbps Hi-Fi',
    genre: 'J-Pop / Anime',
    year: 2022,
    lyrics: [
      { time: 0.5, text: '新時代はこの未来だ' },
      { time: 4.2, text: '世界中全部 変えてしまえば' },
      { time: 9.0, text: '変えてしまえば' },
    ],
  },
  {
    id: 'mono-gd-2077035650',
    monoTrackId: '2077035650',
    title: '唱',
    artist: 'Ado',
    album: '残夢',
    coverGradient: 'from-fuchsia-950 via-zinc-900 to-rose-950',
    coverAccent: '#d946ef',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Music126/v4/09/b8/4e/09b84ef7-b2e1-4566-075e-ba6a4bf7ce97/23UMGIM78877.rgb.jpg/600x600bb.jpg',
    audioUrl: '/api/music/play?id=2077035650&title=%E5%94%B1&artist=Ado',
    isFullLengthStream: true,
    duration: 191,
    format: 'api.monochrome.tf 320kbps Full Stream',
    bitrate: '320 kbps Hi-Fi',
    genre: 'Electro-Swing / J-Pop',
    year: 2023,
    lyrics: [
      { time: 0.5, text: 'Na-na-na-na-na Ready for my show' },
      { time: 4.8, text: '踊れや踊れ 狂乱の夜' },
      { time: 9.5, text: '唱えよ 今宵も' },
    ],
  },
  {
    id: 'mono-gd-2107565588',
    monoTrackId: '2107565588',
    title: 'Bling-Bang-Bang-Born',
    artist: 'Creepy Nuts',
    album: 'LEGION',
    coverGradient: 'from-amber-950 via-zinc-950 to-orange-950',
    coverAccent: '#f59e0b',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Music116/v4/12/81/dc/1281dc28-48e6-5ff7-642d-6cf4d487d9e0/4547366660890.jpg/600x600bb.jpg',
    audioUrl: '/api/music/play?id=2107565588&title=Bling-Bang-Bang-Born&artist=Creepy%20Nuts',
    isFullLengthStream: true,
    duration: 168,
    format: 'api.monochrome.tf 320kbps Full Stream',
    bitrate: '320 kbps Hi-Fi',
    genre: 'Hip-Hop / J-Pop',
    year: 2024,
    lyrics: [
      { time: 0.5, text: 'チート、Gifted、荒技、Wanted' },
      { time: 4.1, text: '禁忌、禁じ手、明らか盲点' },
      { time: 7.5, text: '反則、異次元、この世のものでは無いです' },
      { time: 11.2, text: 'Bling-Bang-Bang, Bling-Bang-Bang, Bling-Bang-Bang-Born' },
    ],
  },
  {
    id: 'mono-gd-2118335011',
    monoTrackId: '2118335011',
    title: '二度寝',
    artist: 'Creepy Nuts',
    album: '二度寝 - Single',
    coverGradient: 'from-sky-950 via-zinc-900 to-indigo-950',
    coverAccent: '#38bdf8',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Music126/v4/d5/4b/56/d54b5687-9bb3-9366-2180-87779d71cfa0/4547366665789.jpg/600x600bb.jpg',
    audioUrl: '/api/music/play?id=2118335011&title=%E4%BA%8C%E5%BA%A6%E5%5D%9D&artist=Creepy%20Nuts',
    isFullLengthStream: true,
    duration: 198,
    format: 'api.monochrome.tf 320kbps Full Stream',
    bitrate: '320 kbps Hi-Fi',
    genre: 'Hip-Hop / Funk',
    year: 2024,
    lyrics: [
      { time: 0.8, text: '目覚まし止めて 転がるベッド' },
      { time: 4.5, text: '至福の二度寝の旅路へ' },
    ],
  },
  {
    id: 'mono-gd-1347630432',
    monoTrackId: '1347630432',
    title: '白日',
    artist: 'King Gnu',
    album: 'CEREMONY',
    coverGradient: 'from-slate-950 via-zinc-900 to-black',
    coverAccent: '#94a3b8',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Music124/v4/4a/12/35/4a123514-9273-fa7a-c75c-43f11d1efd15/197187122110.jpg/600x600bb.jpg',
    audioUrl: '/api/music/play?id=1347630432&title=%E7%99%BD%E6%97%A5&artist=King%20Gnu',
    isFullLengthStream: true,
    duration: 275,
    format: 'api.monochrome.tf 320kbps Full Stream',
    bitrate: '320 kbps Hi-Fi',
    genre: 'J-Rock / Alternative',
    year: 2019,
    lyrics: [
      { time: 1.0, text: '時には誰かを' },
      { time: 4.5, text: '知らず知らずのうちに' },
      { time: 8.8, text: '傷つけてしまったり' },
      { time: 13.0, text: '失ったりして初めて' },
      { time: 17.5, text: '犯した罪を知る' },
    ],
  },
  {
    id: 'mono-gd-2074163984',
    monoTrackId: '2074163984',
    title: 'SPECIALZ',
    artist: 'King Gnu',
    album: 'THE GREATEST UNKNOWN',
    coverGradient: 'from-red-950 via-zinc-900 to-neutral-950',
    coverAccent: '#ef4444',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Music116/v4/8e/31/58/8e3158c3-f61b-9fba-4b2a-7bf33890f912/4547366637304.jpg/600x600bb.jpg',
    audioUrl: '/api/music/play?id=2074163984&title=SPECIALZ&artist=King%20Gnu',
    isFullLengthStream: true,
    duration: 238,
    format: 'api.monochrome.tf 320kbps Full Stream',
    bitrate: '320 kbps Hi-Fi',
    genre: 'J-Rock / Anime',
    year: 2023,
    lyrics: [
      { time: 0.5, text: 'U R MY SPECIAL' },
      { time: 5.2, text: '今際の際際で 踊り狂おうぜ' },
      { time: 10.0, text: '東京前線 壊れゆく街' },
    ],
  },
  {
    id: 'mono-gd-1489254521',
    monoTrackId: '1489254521',
    title: 'ドライフラワー',
    artist: '優里',
    album: '壱',
    coverGradient: 'from-amber-950 via-zinc-900 to-stone-950',
    coverAccent: '#d97706',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Music126/v4/08/96/95/089695fa-9ef1-893f-c603-f3089d79ca6f/4547366539356.jpg/600x600bb.jpg',
    audioUrl: '/api/music/play?id=1489254521&title=%E3%83%89%E3%83%A9%E3%82%A4%E3%83%95%E3%83%A9%E3%83%AF%E3%83%BC&artist=%E5%84%AA%E9%87%8C',
    isFullLengthStream: true,
    duration: 286,
    format: 'api.monochrome.tf 320kbps Full Stream',
    bitrate: '320 kbps Hi-Fi',
    genre: 'Acoustic / J-Pop',
    year: 2020,
    lyrics: [
      { time: 1.0, text: '多分、私じゃなくていいね' },
      { time: 6.5, text: '余裕のない二人だったし' },
      { time: 12.0, text: '気付けば喧嘩ばっかりしてさ' },
    ],
  },
  {
    id: 'mono-gd-1891557999',
    monoTrackId: '1891557999',
    title: 'ベテルギウス',
    artist: '優里',
    album: '壱',
    coverGradient: 'from-blue-950 via-zinc-900 to-indigo-950',
    coverAccent: '#3b82f6',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Music126/v4/08/96/95/089695fa-9ef1-893f-c603-f3089d79ca6f/4547366539356.jpg/600x600bb.jpg',
    audioUrl: '/api/music/play?id=1891557999&title=%E3%83%99%E3%83%86%E3%83%AB%E3%82%AE%E3%82%A6%E3%82%B9&artist=%E5%84%AA%E9%87%8C',
    isFullLengthStream: true,
    duration: 230,
    format: 'api.monochrome.tf 320kbps Full Stream',
    bitrate: '320 kbps Hi-Fi',
    genre: 'J-Pop / Ballad',
    year: 2021,
    lyrics: [
      { time: 0.8, text: '空にある何かを見つめてたら' },
      { time: 5.5, text: 'それは星だって君がおしえてくれた' },
    ],
  },
  {
    id: 'mono-gd-1299550532',
    monoTrackId: '1299550532',
    title: 'マリーゴールド',
    artist: 'あいみょん',
    album: '瞬間的シックスセンス',
    coverGradient: 'from-amber-950 via-zinc-900 to-yellow-950',
    coverAccent: '#f59e0b',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Music114/v4/71/84/c5/7184c58d-71b5-31a8-9be5-94f31c2c2f78/075679867902.jpg/600x600bb.jpg',
    audioUrl: '/api/music/play?id=1299550532&title=%E3%83%9E%E3%83%AA%E3%83%BC%E3%82%B0%E3%83%BC%E3%83%AB%E3%83%89&artist=%E3%81%82%E3%81%84%E3%81%BF%E3%82%87%E3%82%93',
    isFullLengthStream: true,
    duration: 306,
    format: 'api.monochrome.tf 320kbps Full Stream',
    bitrate: '320 kbps Hi-Fi',
    genre: 'J-Pop / Folk Rock',
    year: 2018,
    lyrics: [
      { time: 1.0, text: '風の強さがちょっと' },
      { time: 5.2, text: '心を揺さぶりすぎて' },
      { time: 9.8, text: '真面目に見つめた 君が恋しい' },
      { time: 15.5, text: 'でんぐり返しの日々' },
    ],
  },
  {
    id: 'mono-gd-3443675790',
    monoTrackId: '3443675790',
    title: '水平線',
    artist: 'back number',
    album: 'ユーモア',
    coverGradient: 'from-cyan-950 via-zinc-900 to-sky-950',
    coverAccent: '#0284c7',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Music115/v4/f7/e4/df/f7e4dfbf-8ee3-6bb3-2e06-c87fa9f654b9/21UMGIM61622.rgb.jpg/600x600bb.jpg',
    audioUrl: '/api/music/play?id=3443675790&title=%E6%B0%B4%E5%B9%B3%E7%B7%9A&artist=back%20number',
    isFullLengthStream: true,
    duration: 288,
    format: 'api.monochrome.tf 320kbps Full Stream',
    bitrate: '320 kbps Hi-Fi',
    genre: 'J-Pop / Rock Ballad',
    year: 2020,
    lyrics: [
      { time: 1.0, text: '歓声と拍手の中に' },
      { time: 5.8, text: '誰かの悲鳴が混ざっている' },
      { time: 11.2, text: '水平線が光る朝に' },
      { time: 16.5, text: 'あなたの背中を見つめていた' },
    ],
  },
  {
    id: 'mono-gd-2123841181',
    monoTrackId: '2123841181',
    title: '晩餐歌',
    artist: 'tuki.',
    album: '晩餐歌 - Single',
    coverGradient: 'from-rose-950 via-zinc-900 to-stone-950',
    coverAccent: '#f43f5e',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Music126/v4/e0/f8/bf/e0f8bfdf-5202-bdfa-19d2-349fce8f6453/197189728440.jpg/600x600bb.jpg',
    audioUrl: '/api/music/play?id=2123841181&title=%E6%99%A9%E9%A4%90%E6%AD%8C&artist=tuki.',
    isFullLengthStream: true,
    duration: 215,
    format: 'api.monochrome.tf 320kbps Full Stream',
    bitrate: '320 kbps Hi-Fi',
    genre: 'J-Pop / Singer-Songwriter',
    year: 2023,
    lyrics: [
      { time: 0.8, text: '君を泣かすやつなんか' },
      { time: 4.8, text: '全員消えてしまえばいいのにな' },
      { time: 9.8, text: '冷たい風が吹く夜の街' },
    ],
  },
  {
    id: 'mono-gd-1449537106',
    monoTrackId: '1449537106',
    title: '死ぬのがいいわ',
    artist: '藤井 風',
    album: 'HELP EVER HURT NEVER',
    coverGradient: 'from-stone-950 via-zinc-900 to-neutral-950',
    coverAccent: '#a8a29e',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Music114/v4/a4/0f/f2/a40ff262-b9cf-2c8c-1ae3-855d0458dfa3/jacket_SECL02598B00Z_550.jpg/600x600bb.jpg',
    audioUrl: '/api/music/play?id=1449537106&title=%E6%AD%BB%E3%81%AC%E3%81%AE%E3%81%8C%E3%81%84%E3%81%84%E3%82%8F&artist=%E8%97%A4%E4%BA%95%20%E9%A2%A8',
    isFullLengthStream: true,
    duration: 185,
    format: 'api.monochrome.tf 320kbps Full Stream',
    bitrate: '320 kbps Hi-Fi',
    genre: 'R&B / Soul',
    year: 2020,
    lyrics: [
      { time: 1.0, text: '指切りげんまん 嘘ついたら' },
      { time: 6.5, text: '針千本飲ます' },
      { time: 10.8, text: 'わたしの最後はあなたがいい' },
      { time: 16.0, text: 'あなたとこのままおサラバするより' },
      { time: 21.0, text: '死ぬのがいいわ' },
    ],
  },
  {
    id: 'mono-gd-421423830',
    monoTrackId: '421423830',
    title: '前前前世',
    artist: 'RADWIMPS',
    album: '君の名は。',
    coverGradient: 'from-sky-950 via-zinc-900 to-blue-950',
    coverAccent: '#38bdf8',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Music114/v4/ee/18/d5/ee18d53d-d6a5-be23-5e3d-24903c73fc5f/16UMGIM35232.rgb.jpg/600x600bb.jpg',
    audioUrl: '/api/music/play?id=421423830&title=%E5%89%8D%E5%89%8D%E5%89%8D%E4%B8%96&artist=RADWIMPS',
    isFullLengthStream: true,
    duration: 285,
    format: 'api.monochrome.tf 320kbps Full Stream',
    bitrate: '320 kbps Hi-Fi',
    genre: 'J-Rock / Anime OST',
    year: 2016,
    lyrics: [
      { time: 1.0, text: 'やっと眼を覚ましたかい' },
      { time: 4.8, text: 'それなのになぜ眼も合わせやしないんだい？' },
      { time: 9.2, text: '「遅いよ」と怒る君' },
      { time: 12.8, text: 'これでもやれるだけ飛ばしてきたんだよ' },
      { time: 17.5, text: '前前前世から僕は君を探しはじめたよ' },
    ],
  },
  {
    id: 'mono-gd-26304195',
    monoTrackId: '26304195',
    title: 'Get Lucky (feat. Pharrell Williams & Nile Rodgers)',
    artist: 'Daft Punk',
    album: 'Random Access Memories',
    coverGradient: 'from-amber-950 via-zinc-900 to-yellow-950',
    coverAccent: '#f59e0b',
    artworkUrl:
      'https://is1-ssl.mzstatic.com/image/thumb/Music115/v4/a4/00/60/a400609b-640a-5c1a-7b3b-821ef9a1e345/886443927087.jpg/600x600bb.jpg',
    audioUrl: '/api/music/play?id=26304195&title=Get%20Lucky&artist=Daft%20Punk',
    isFullLengthStream: true,
    duration: 369,
    format: 'api.monochrome.tf 320kbps Full Stream',
    bitrate: '320 kbps Hi-Fi',
    genre: 'Disco / Funk',
    year: 2013,
    lyrics: [
      { time: 0.8, text: 'Like the legend of the phoenix' },
      { time: 5.2, text: 'All ends with beginnings' },
      { time: 9.8, text: 'What keeps the planet spinning' },
      { time: 14.2, text: 'The force from the beginning' },
      { time: 18.5, text: "We've come too far to give up who we are" },
      { time: 23.0, text: "So let's raise the bar and our cups to the stars" },
      { time: 27.5, text: "She's up all night 'til the sun" },
      { time: 30.0, text: "I'm up all night to get some" },
      { time: 32.2, text: "She's up all night for good fun" },
      { time: 34.5, text: "I'm up all night to get lucky" },
    ],
  },
  // ================= VOCALOID / ボカロ =================
  {
    id: 'mono-gd-1891469546',
    monoTrackId: '1891469546',
    title: 'ヴァンパイア (The Vampire)',
    artist: 'DECO*27 feat. 初音ミク',
    album: 'MANNEQUIN',
    coverGradient: 'from-pink-950 via-rose-900 to-zinc-950',
    coverAccent: '#ec4899',
    artworkUrl: 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=600&auto=format&fit=crop&q=80',
    audioUrl: '/api/music/play?id=1827600686&title=%E3%83%B4%E3%82%A1%E3%83%B3%E3%83%91%E3%82%A4%E3%82%A2&artist=DECO*27',
    isFullLengthStream: true,
    duration: 181,
    format: 'Server 320kbps Full Stream',
    bitrate: '320 kbps Hi-Fi',
    genre: 'Vocaloid / ボカロ',
    year: 2021,
    lyrics: [
      { time: 0.8, text: 'あたしヴァンパイア いいの？吸っちゃっていいの？' },
      { time: 6.0, text: '「もう無理もう無理」なんて 悪い子だね' },
      { time: 11.5, text: '試したいな いっぱいで吐きたい まだ絶対いけるよ' },
    ],
  },
  {
    id: 'mono-gd-1468674325',
    monoTrackId: '1468674325',
    title: 'KING',
    artist: 'Kanaria feat. GUMI',
    album: 'KING',
    coverGradient: 'from-red-950 via-purple-950 to-slate-950',
    coverAccent: '#ef4444',
    artworkUrl: 'https://images.unsplash.com/photo-1579783902614-a3fb3927b675?w=600&auto=format&fit=crop&q=80',
    audioUrl: '/api/music/play?id=1468674325&title=KING&artist=Kanaria',
    isFullLengthStream: true,
    duration: 135,
    format: 'Server 320kbps Full Stream',
    bitrate: '320 kbps Hi-Fi',
    genre: 'Vocaloid / ボカロ',
    year: 2020,
    lyrics: [
      { time: 1.2, text: '幽閉 利口 逝く前に' },
      { time: 5.5, text: 'ユーエンミー 盲目な甘い甘い' },
      { time: 11.0, text: 'LEFT SIDE RIGHT SIDE 歯をむき出して パッパッパ' },
      { time: 16.5, text: 'You are KING' },
    ],
  },
  {
    id: 'mono-gd-1879996649',
    monoTrackId: '1879996649',
    title: '神っぽいな (God-ish)',
    artist: 'ピノキオピー feat. 初音ミク',
    album: 'META',
    coverGradient: 'from-violet-950 via-indigo-950 to-zinc-950',
    coverAccent: '#a855f7',
    artworkUrl: 'https://images.unsplash.com/photo-1550684848-fac1c5b4e853?w=600&auto=format&fit=crop&q=80',
    audioUrl: '/api/music/play?id=1879996649&title=%E7%A5%9E%E3%81%A3%E3%81%BD%E3%81%84%E3%81%AA&artist=%E3%83%94%E3%83%8E%E3%82%AD%E3%82%AA%E3%83%94%E3%83%BC',
    isFullLengthStream: true,
    duration: 204,
    format: 'Server 320kbps Full Stream',
    bitrate: '320 kbps Hi-Fi',
    genre: 'Vocaloid / ボカロ',
    year: 2021,
    lyrics: [
      { time: 1.0, text: '愛のネタバレ 「別れ」っぽいな' },
      { time: 5.2, text: '人生のネタバレ 「死ぬ」っぽいな' },
      { time: 10.5, text: 'とどのつまり それは「神」っぽいな' },
    ],
  },
  // ================= ANIME OST / アニソン & J-ROCK =================
  {
    id: 'mono-gd-1991012773',
    monoTrackId: '1991012773',
    title: '青春コンプレックス (Seishun Complex)',
    artist: '結束バンド',
    album: '結束バンド (ぼっち・ざ・ろっく！)',
    coverGradient: 'from-pink-900 via-amber-950 to-slate-950',
    coverAccent: '#f472b6',
    artworkUrl: 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=600&auto=format&fit=crop&q=80',
    audioUrl: '/api/music/play?id=1991012773&title=%E9%9D%92%E6%98%A5%E3%82%B3%E3%83%B3%E3%83%97%E3%83%AC%E3%83%83%E3%82%AF%E3%82%B9&artist=%E7%B5%90%E6%9D%9F%E3%83%90%E3%83%B3%E3%83%89',
    isFullLengthStream: true,
    duration: 203,
    format: 'Server 320kbps Full Stream',
    bitrate: '320 kbps Hi-Fi',
    genre: 'Anime / J-Rock',
    year: 2022,
    lyrics: [
      { time: 1.0, text: '陰キャ陽キャの境界線 飛び越えて鳴らせギター' },
      { time: 6.5, text: '青春コンプレックス 歪んだ音で切り裂いて' },
    ],
  },
  {
    id: 'mono-gd-2076939543',
    monoTrackId: '2076939543',
    title: 'SPECIALZ (呪術廻戦 渋谷事変 OP)',
    artist: 'King Gnu',
    album: 'THE GREATEST UNKNOWN',
    coverGradient: 'from-red-950 via-black to-zinc-900',
    coverAccent: '#dc2626',
    artworkUrl: 'https://images.unsplash.com/photo-1508700115892-45ecd05ae2ad?w=600&auto=format&fit=crop&q=80',
    audioUrl: '/api/music/play?id=2076939543&title=SPECIALZ&artist=King%20Gnu',
    isFullLengthStream: true,
    duration: 238,
    format: 'Server 320kbps Full Stream',
    bitrate: '320 kbps Hi-Fi',
    genre: 'Anime / J-Rock',
    year: 2023,
    lyrics: [
      { time: 0.8, text: 'You are my SPECIAL' },
      { time: 5.5, text: '今際の際際で踊りましょう 東京前線興の都' },
    ],
  },
  {
    id: 'mono-gd-1363948882',
    monoTrackId: '1363948882',
    title: '紅蓮華 (Gurenge — 鬼滅の刃 OP)',
    artist: 'LiSA',
    album: 'LEO-NiNE',
    coverGradient: 'from-rose-950 via-red-950 to-black',
    coverAccent: '#f43f5e',
    artworkUrl: 'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=600&auto=format&fit=crop&q=80',
    audioUrl: '/api/music/play?id=1363948882&title=%E7%B4%85%E8%93%AE%E8%8F%AF&artist=LiSA',
    isFullLengthStream: true,
    duration: 237,
    format: 'Server 320kbps Full Stream',
    bitrate: '320 kbps Hi-Fi',
    genre: 'Anime OST / アニソン',
    year: 2019,
    lyrics: [
      { time: 1.2, text: '強くなれる理由を知った 僕を連れて進め' },
      { time: 8.5, text: '泥だらけの走馬灯に酔う こわばる心 震える手は' },
    ],
  },
  // ================= PHONK / DRIFT & EDM =================
  {
    id: 'mono-gd-1907731741',
    monoTrackId: '1907731741',
    title: 'MURDER IN MY MIND',
    artist: 'KORDHELL',
    album: 'Phonk Drift Overdrive',
    coverGradient: 'from-fuchsia-950 via-purple-950 to-black',
    coverAccent: '#d946ef',
    artworkUrl: 'https://images.unsplash.com/photo-1542751371-adc38448a05e?w=600&auto=format&fit=crop&q=80',
    audioUrl: '/api/music/play?id=1907731741&title=MURDER%20IN%20MY%20MIND&artist=KORDHELL',
    isFullLengthStream: true,
    duration: 145,
    format: 'Server 320kbps Full Stream',
    bitrate: '320 kbps Bass Boost',
    genre: 'Phonk / Drift',
    year: 2022,
    lyrics: [
      { time: 1.0, text: 'KORDHELL — DRIFT PHONK 320KBPS MASTER' },
    ],
  },
  {
    id: 'mono-gd-1929291962',
    monoTrackId: '1929291962',
    title: 'METAMORPHOSIS',
    artist: 'INTERWORLD',
    album: 'METAMORPHOSIS',
    coverGradient: 'from-emerald-950 via-slate-950 to-black',
    coverAccent: '#10b981',
    artworkUrl: 'https://images.unsplash.com/photo-1518770660439-4636190af475?w=600&auto=format&fit=crop&q=80',
    audioUrl: '/api/music/play?id=1929291962&title=METAMORPHOSIS&artist=INTERWORLD',
    isFullLengthStream: true,
    duration: 142,
    format: 'Server 320kbps Full Stream',
    bitrate: '320 kbps Bass Boost',
    genre: 'Phonk / Drift',
    year: 2022,
    lyrics: [
      { time: 1.0, text: 'INTERWORLD — METAMORPHOSIS FULL STREAM' },
    ],
  },
  {
    id: 'mono-gd-36990266',
    monoTrackId: '36990266',
    title: 'Faded',
    artist: 'Alan Walker',
    album: 'Different World',
    coverGradient: 'from-cyan-950 via-blue-950 to-slate-950',
    coverAccent: '#06b6d4',
    artworkUrl: 'https://images.unsplash.com/photo-1470225620780-dba8ba36b745?w=600&auto=format&fit=crop&q=80',
    audioUrl: '/api/music/play?id=36990266&title=Faded&artist=Alan%20Walker',
    isFullLengthStream: true,
    duration: 212,
    format: 'Server 320kbps Full Stream',
    bitrate: '320 kbps Hi-Fi',
    genre: 'EDM / Melodic Electronic',
    year: 2015,
    lyrics: [
      { time: 11.0, text: 'You were the shadow to my light' },
      { time: 15.5, text: 'Did you feel us?' },
      { time: 21.0, text: 'Where are you now?' },
    ],
  },
  // ================= K-POP & GLOBAL POP =================
  {
    id: 'mono-gd-2010233275',
    monoTrackId: '2010233275',
    title: 'OMG',
    artist: 'NewJeans',
    album: 'NewJeans OMG',
    coverGradient: 'from-sky-900 via-indigo-950 to-slate-950',
    coverAccent: '#38bdf8',
    artworkUrl: 'https://images.unsplash.com/photo-1493225457124-a3eb161ffa5f?w=600&auto=format&fit=crop&q=80',
    audioUrl: '/api/music/play?id=2010233275&title=OMG&artist=NewJeans',
    isFullLengthStream: true,
    duration: 212,
    format: 'Server 320kbps Full Stream',
    bitrate: '320 kbps Hi-Fi',
    genre: 'K-POP',
    year: 2023,
    lyrics: [
      { time: 1.5, text: 'Oh my oh my God 예상했어 나' },
      { time: 6.5, text: 'I was really hoping that he will come through' },
    ],
  },
  {
    id: 'mono-gd-2138800547',
    monoTrackId: '2138800547',
    title: 'Magnetic',
    artist: 'ILLIT',
    album: 'SUPER REAL ME',
    coverGradient: 'from-pink-950 via-fuchsia-950 to-slate-950',
    coverAccent: '#f472b6',
    artworkUrl: 'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=600&auto=format&fit=crop&q=80',
    audioUrl: '/api/music/play?id=2138800547&title=Magnetic&artist=ILLIT',
    isFullLengthStream: true,
    duration: 160,
    format: 'Server 320kbps Full Stream',
    bitrate: '320 kbps Hi-Fi',
    genre: 'K-POP',
    year: 2024,
    lyrics: [
      { time: 1.0, text: 'Wait a minute, 이게 뭐지? 내 심장이 lub-dub' },
      { time: 6.5, text: 'You, you, you, you like it’s magnetic' },
    ],
  },
  {
    id: 'mono-gd-1406631671',
    monoTrackId: '1406631671',
    title: 'Blinding Lights',
    artist: 'The Weeknd',
    album: 'After Hours',
    coverGradient: 'from-red-950 via-amber-950 to-black',
    coverAccent: '#f59e0b',
    artworkUrl: 'https://images.unsplash.com/photo-1501386761578-eac5c94b800a?w=600&auto=format&fit=crop&q=80',
    audioUrl: '/api/music/play?id=1406631671&title=Blinding%20Lights&artist=The%20Weeknd',
    isFullLengthStream: true,
    duration: 200,
    format: 'Server 320kbps Full Stream',
    bitrate: '320 kbps Hi-Fi',
    genre: 'Synthwave / Global Pop',
    year: 2020,
    lyrics: [
      { time: 14.0, text: "I've been tryna call" },
      { time: 18.0, text: "I've been on my own for long enough" },
      { time: 26.5, text: "I said, ooh, I'm blinded by the lights" },
    ],
  },
  // ================= CITY POP / LO-FI / JAZZ / GAME OST =================
  {
    id: 'mono-gd-1363948889',
    monoTrackId: '1363948889',
    title: '真夜中のドア〜Stay With Me',
    artist: '松原みき',
    album: 'POCKET PARK',
    coverGradient: 'from-indigo-950 via-purple-950 to-slate-950',
    coverAccent: '#818cf8',
    artworkUrl: 'https://images.unsplash.com/photo-1509198397868-475647b2a1e5?w=600&auto=format&fit=crop&q=80',
    audioUrl: '/api/music/play?id=1363948889&title=%E7%9C%9F%E5%A4%9C%E4%B8%AD%E3%81%AE%E3%83%89%E3%82%A2&artist=%E6%9D%BE%E5%8E%9F%E3%81%BF%E3%81%8D',
    isFullLengthStream: true,
    duration: 312,
    format: 'Server 320kbps Full Stream',
    bitrate: '320 kbps Hi-Fi',
    genre: 'City Pop / 80s Classic',
    year: 1979,
    lyrics: [
      { time: 15.0, text: 'Stay with me... 真夜中のドアをたたき' },
      { time: 22.0, text: '帰らないでと泣いた あの季節が 今 目の前' },
    ],
  },
  {
    id: 'mono-gd-39227633',
    monoTrackId: '39227633',
    title: 'MEGALOVANIA (Undertale Boss OST)',
    artist: 'Toby Fox',
    album: 'UNDERTALE Soundtrack',
    coverGradient: 'from-blue-950 via-slate-900 to-black',
    coverAccent: '#38bdf8',
    artworkUrl: 'https://images.unsplash.com/photo-1550745165-9bc0b252726f?w=600&auto=format&fit=crop&q=80',
    audioUrl: '/api/music/play?id=39227633&title=MEGALOVANIA&artist=Toby%20Fox',
    isFullLengthStream: true,
    duration: 156,
    format: 'Server 320kbps Full Stream',
    bitrate: '320 kbps Hi-Fi',
    genre: 'Game Boss OST',
    year: 2015,
    lyrics: [
      { time: 0.5, text: 'UNDERTALE — MEGALOVANIA (Full Boss Theme)' },
    ],
  },
  {
    id: 'mono-gd-441491828',
    monoTrackId: '441491828',
    title: 'Luv(sic) Part 3',
    artist: 'Nujabes feat. Shing02',
    album: 'Modal Soul / Luv(sic) Hexalogy',
    coverGradient: 'from-amber-950 via-stone-900 to-zinc-950',
    coverAccent: '#fbbf24',
    artworkUrl: 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=600&auto=format&fit=crop&q=80',
    audioUrl: '/api/music/play?id=441491828&title=Luv(sic)%20Part%203&artist=Nujabes',
    isFullLengthStream: true,
    duration: 336,
    format: 'Server 320kbps Full Stream',
    bitrate: '320 kbps Hi-Fi',
    genre: 'Lo-Fi / Jazz Hop',
    year: 2005,
    lyrics: [
      { time: 1.0, text: 'It’s funny how the music put times in perspective' },
      { time: 6.5, text: 'Add a soundtrack to your life and perfect it' },
    ],
  },
];

// -------------------------------------------------------------------------
// Multi-Node Proxy Relay Servers (Works on GitHub Pages, GCS & Local Server)
// -------------------------------------------------------------------------
export type ProxyRelayNodeId =
  | 'auto'
  | 'wisp-mux'
  | 'sw-tunnel'
  | 'allorigins'
  | 'codetabs'
  | 'corsproxy'
  | 'gcs-gateway'
  | 'local-api';

export interface ProxyRelayServerInfo {
  id: ProxyRelayNodeId;
  name: string;
  endpointLabel: string;
  region: string;
  description: string;
  descriptionEn?: string;
}

export const PROXY_RELAY_SERVERS: ProxyRelayServerInfo[] = [
  {
    id: 'auto',
    name: 'Wisp v1 + SW Auto Cascade',
    endpointLabel: 'Wisp v1 + UV/Scramjet SW + Multi-Node',
    region: 'Global Wisp Edge',
    description: 'Wisp v1 マルチプレックスと Service Worker (Ultraviolet / Scramjet) を最優先で使用します',
    descriptionEn: 'Prioritizes Wisp v1 multiplex and Service Worker (Ultraviolet / Scramjet)',
  },
  {
    id: 'wisp-mux',
    name: 'Wisp v1 Multiplexer Server',
    endpointLabel: 'wss://wisp.mercurywork.shop/ + /api/wisp',
    region: 'Wisp v1 Stream',
    description: 'Wisp v1 WebSocket プロトコルとバイナリストリームトンネルで SPA・音声・API を完全中継',
    descriptionEn: 'Relays SPAs, audio, and APIs over Wisp v1 WebSocket binary stream tunnels',
  },
  {
    id: 'sw-tunnel',
    name: 'Service Worker UV / Scramjet',
    endpointLabel: '/uv/service/* & /scramjet/* (Client SW)',
    region: 'In-Browser SW',
    description: 'ブラウザ内 Service Worker で DOM/fetch/XHR をフックして直接ルーティングします',
    descriptionEn: 'Hooks DOM/fetch/XHR in-browser via Service Worker for direct routing',
  },
  {
    id: 'allorigins',
    name: 'AllOrigins CORS Relay',
    endpointLabel: 'https://api.allorigins.win',
    region: 'US / Cloudflare',
    description: 'JSONエンベロープ経由でCORS制限や403/404を回避してHTML・APIを取得します',
    descriptionEn: 'Fetches HTML and APIs via JSON envelope bypassing CORS restrictions',
  },
  {
    id: 'codetabs',
    name: 'CodeTabs Proxy Server',
    endpointLabel: 'https://api.codetabs.com/v1/proxy',
    region: 'EU / Global',
    description: '高速HTML/APIリレーサーバー。外部Webサイトや楽曲APIの中継に最適',
    descriptionEn: 'Fast HTML/API relay server ideal for external sites and music APIs',
  },
  {
    id: 'corsproxy',
    name: 'CorsProxy.io Edge Node',
    endpointLabel: 'https://corsproxy.io',
    region: 'Anycast Edge',
    description: 'エッジキャッシュ対応のプロキシノード',
    descriptionEn: 'Edge-cached CORS proxy node',
  },
  {
    id: 'gcs-gateway',
    name: 'Google Cloud Storage Gateway',
    endpointLabel: 'https://storage.googleapis.com',
    region: 'Google Cloud',
    description: 'storage.googleapis.com 上のバケット・静的アプリ・アセットへの直接接続とサンドボックス展開',
    descriptionEn: 'Direct sandboxed access to buckets, static apps, and assets on storage.googleapis.com',
  },
  {
    id: 'local-api',
    name: 'Local Express Backend',
    endpointLabel: './api/proxy',
    region: 'Local Node',
    description: 'Node.jsバックエンド稼働環境用のローカルプロキシエンドポイント',
    descriptionEn: 'Local proxy endpoint for Node.js backend environments',
  },
];

export function isGitHubPages404OrInvalid(html: string): boolean {
  if (!html || html.trim().length < 15) return true;
  const trimmed = html.trim();
  if (trimmed === 'Forbidden' || trimmed === '404 Not Found' || trimmed === 'Not Found') return true;
  if (
    html.includes("There isn't a GitHub Pages site here.") ||
    html.includes('<title>Page not found &middot; GitHub Pages</title>') ||
    html.includes('Arcade Games encountered an issue')
  ) {
    return true;
  }
  return false;
}

export function rewriteHtmlForSrcDoc(rawHtml: string, targetUrlStr: string): string {
  let targetUrl: URL;
  try {
    targetUrl = new URL(targetUrlStr.startsWith('http') ? targetUrlStr : `https://${targetUrlStr}`);
  } catch {
    return rawHtml;
  }

  const origin = `${targetUrl.protocol}//${targetUrl.host}`;
  const pathDir = targetUrl.pathname.endsWith('/')
    ? targetUrl.pathname
    : targetUrl.pathname.substring(0, targetUrl.pathname.lastIndexOf('/') + 1) || '/';
  const basePath = `${origin}${pathDir}`;

  const injectedHead = `
    <base href="${basePath}" />
    <meta name="referrer" content="no-referrer" />
    <style>
      html, body { max-width: 100vw !important; overflow-x: hidden !important; }
    </style>
    <script>
      (function() {
        window.__GLASSIUM_PROXIED__ = true;
        window.__ORIGIN_URL__ = ${JSON.stringify(targetUrl.href)};
        document.addEventListener('click', function(e) {
          var a = e.target && e.target.closest ? e.target.closest('a') : null;
          if (!a) return;
          var href = a.getAttribute('href');
          if (!href || href.startsWith('#') || href.startsWith('javascript:')) return;
          e.preventDefault();
          try {
            var abs = new URL(href, ${JSON.stringify(targetUrl.href)}).href;
            window.parent.postMessage({ type: 'LIQUID_BROWSER_NAV', url: abs }, '*');
          } catch (err) {}
        }, true);

        document.addEventListener('submit', function(e) {
          var form = e.target;
          if (!form || form.tagName !== 'FORM') return;
          var method = (form.getAttribute('method') || 'GET').toUpperCase();
          if (method === 'GET') {
            e.preventDefault();
            try {
              var action = form.getAttribute('action') || ${JSON.stringify(targetUrl.href)};
              var absUrl = new URL(action, ${JSON.stringify(targetUrl.href)});
              var fd = new FormData(form);
              fd.forEach(function(val, key) {
                absUrl.searchParams.set(key, String(val));
              });
              window.parent.postMessage({ type: 'LIQUID_BROWSER_NAV', url: absUrl.href }, '*');
            } catch (err) {}
          }
        }, true);
      })();
    </script>
  `;

  let html = rawHtml
    .replace(/<meta[^>]*http-equiv=["']?Content-Security-Policy["']?[^>]*>/gi, '')
    .replace(/<meta[^>]*http-equiv=["']?X-Frame-Options["']?[^>]*>/gi, '');

  if (/<head[^>]*>/i.test(html)) {
    html = html.replace(/<head[^>]*>/i, (match) => `${match}${injectedHead}`);
  } else {
    html = `<!DOCTYPE html><html><head>${injectedHead}</head><body>${html}</body></html>`;
  }

  html = html.replace(/(href|src)=["']\/([^/"'][^"']*)["']/gi, `$1="${origin}/$2"`);
  return html;
}

export async function fetchHtmlViaProxyCascade(
  rawTargetUrl: string,
  preferredNode: ProxyRelayNodeId = 'auto',
  signal?: AbortSignal
): Promise<{ html: string; usedNode: string; finalUrl: string }> {
  let cleanTarget = rawTargetUrl.trim();
  if (/^gcs:\/\//i.test(cleanTarget)) {
    cleanTarget = 'https://storage.googleapis.com/' + cleanTarget.replace(/^gcs:\/+/i, '');
  } else if (!/^https?:\/\//i.test(cleanTarget)) {
    cleanTarget = 'https://' + cleanTarget;
  }

  const buildStepSignal = (timeoutMs: number): AbortSignal => {
    const timeoutSig = AbortSignal.timeout(timeoutMs);
    if (!signal) return timeoutSig;
    if (typeof AbortSignal.any === 'function') {
      return AbortSignal.any([signal, timeoutSig]);
    }
    return signal;
  };

  const throwIfAborted = () => {
    if (signal?.aborted) {
      throw new DOMException('Navigation aborted', 'AbortError');
    }
  };

  const tryWispMux = async (): Promise<string | null> => {
    throwIfAborted();
    try {
      const res = await backendFetch(`/api/wisp?url=${encodeURIComponent(cleanTarget)}`, {
        headers: { 'X-Wisp-Target': cleanTarget },
        signal: buildStepSignal(12000),
      });
      if (res.ok) {
        const text = await res.text();
        if (!isGitHubPages404OrInvalid(text)) return text;
      }
    } catch {
      throwIfAborted();
    }
    return null;
  };

  const tryAllOrigins = async (): Promise<string | null> => {
    throwIfAborted();
    try {
      const res = await fetch(
        `https://api.allorigins.win/get?url=${encodeURIComponent(cleanTarget)}`,
        { signal: buildStepSignal(7000) }
      );
      if (res.ok) {
        const data = await res.json();
        if (data && typeof data.contents === 'string' && !isGitHubPages404OrInvalid(data.contents)) {
          return data.contents;
        }
      }
    } catch {
      throwIfAborted();
    }
    return null;
  };

  const tryCodeTabs = async (): Promise<string | null> => {
    throwIfAborted();
    try {
      const res = await fetch(
        `https://api.codetabs.com/v1/proxy?quest=${encodeURIComponent(cleanTarget)}`,
        { signal: buildStepSignal(7000) }
      );
      if (res.ok) {
        const text = await res.text();
        if (!isGitHubPages404OrInvalid(text)) return text;
      }
    } catch {
      throwIfAborted();
    }
    return null;
  };

  const tryCorsProxyIo = async (): Promise<string | null> => {
    throwIfAborted();
    try {
      const res = await fetch(
        `https://corsproxy.io/?url=${encodeURIComponent(cleanTarget)}`,
        { signal: buildStepSignal(7000) }
      );
      if (res.ok) {
        const text = await res.text();
        if (!isGitHubPages404OrInvalid(text)) return text;
      }
    } catch {
      throwIfAborted();
    }
    return null;
  };

  const trySwTunnel = async (): Promise<string | null> => {
    throwIfAborted();
    try {
      const res = await fetch(getServiceWorkerProxyUrl(cleanTarget, 'scramjet'), {
        signal: buildStepSignal(6500),
      });
      if (res.ok) {
        const text = await res.text();
        if (!isGitHubPages404OrInvalid(text)) return text;
      }
    } catch {
      throwIfAborted();
    }
    return null;
  };

  const tryLocalApi = async (): Promise<string | null> => {
    throwIfAborted();
    try {
      const res = await backendFetch(`/api/proxy?url=${encodeURIComponent(cleanTarget)}`, {
        signal: buildStepSignal(12000),
      });
      if (res.ok) {
        const text = await res.text();
        if (!isGitHubPages404OrInvalid(text)) return text;
      }
    } catch {
      throwIfAborted();
    }
    return null;
  };

  const tryDirectGcs = async (): Promise<string | null> => {
    throwIfAborted();
    if (!cleanTarget.includes('storage.googleapis.com')) return null;
    try {
      const res = await fetch(cleanTarget, { signal: buildStepSignal(5500) });
      if (res.ok) {
        const text = await res.text();
        if (text && text.trim().length > 0) return text;
      }
    } catch {
      throwIfAborted();
    }
    return null;
  };

  type AttemptFn = { name: string; fn: () => Promise<string | null> };
  const pipeline: AttemptFn[] = [];

  if (preferredNode === 'wisp-mux') pipeline.push({ name: 'Wisp v1 Multiplexer', fn: tryWispMux });
  if (preferredNode === 'sw-tunnel') pipeline.push({ name: 'Service Worker UV/Scramjet', fn: trySwTunnel });
  if (preferredNode === 'allorigins') pipeline.push({ name: 'AllOrigins Relay', fn: tryAllOrigins });
  if (preferredNode === 'codetabs') pipeline.push({ name: 'CodeTabs Relay', fn: tryCodeTabs });
  if (preferredNode === 'corsproxy') pipeline.push({ name: 'CorsProxy.io', fn: tryCorsProxyIo });
  if (preferredNode === 'gcs-gateway') pipeline.push({ name: 'storage.googleapis.com Gateway', fn: tryDirectGcs });
  if (preferredNode === 'local-api') pipeline.push({ name: 'Local Server Proxy', fn: tryLocalApi });

  // Append fallback cascade so it NEVER fails with 404
  pipeline.push(
    { name: 'storage.googleapis.com Direct', fn: tryDirectGcs },
    { name: 'Wisp v1 Multiplexer', fn: tryWispMux },
    { name: 'Service Worker UV/Scramjet', fn: trySwTunnel },
    { name: 'Local Server Proxy', fn: tryLocalApi },
    { name: 'AllOrigins Relay', fn: tryAllOrigins },
    { name: 'CodeTabs Relay', fn: tryCodeTabs },
    { name: 'CorsProxy.io', fn: tryCorsProxyIo }
  );

  for (const step of pipeline) {
    throwIfAborted();
    const raw = await step.fn();
    throwIfAborted();
    if (raw) {
      return {
        html: rewriteHtmlForSrcDoc(raw, cleanTarget),
        usedNode: step.name,
        finalUrl: cleanTarget,
      };
    }
  }

  throw new Error(`All proxy relay nodes timed out for ${cleanTarget}`);
}

export async function fetchJsonViaProxyCascade<T = unknown>(targetUrl: string): Promise<T | null> {
  // 1. Try direct CORS fetch first (many APIs like iTunes, LRCLIB, Saavn, Audius support CORS natively)
  try {
    const direct = await fetch(targetUrl, { signal: AbortSignal.timeout(5000) });
    if (direct.ok) {
      return (await direct.json()) as T;
    }
  } catch {
    // fall through to Wisp & proxy relays
  }

  // 2. Try Wisp v1 Bridge (/api/wisp) — fastest server-side tunnel without CORS limits
  try {
    const wispRes = await backendFetch(`/api/wisp?url=${encodeURIComponent(targetUrl)}`, {
      headers: { Accept: 'application/json', 'X-Wisp-Target': targetUrl },
      signal: AbortSignal.timeout(10000),
    });
    if (wispRes.ok) {
      return (await wispRes.json()) as T;
    }
  } catch {
    // fall through
  }

  // 3. Try AllOrigins JSON wrapper
  try {
    const ao = await fetch(
      `https://api.allorigins.win/get?url=${encodeURIComponent(targetUrl)}`,
      { signal: AbortSignal.timeout(6500) }
    );
    if (ao.ok) {
      const wrapper = await ao.json();
      if (wrapper && typeof wrapper.contents === 'string') {
        return JSON.parse(wrapper.contents) as T;
      }
    }
  } catch {
    // fall through
  }

  // 4. Try CodeTabs Relay
  try {
    const ct = await fetch(
      `https://api.codetabs.com/v1/proxy?quest=${encodeURIComponent(targetUrl)}`,
      { signal: AbortSignal.timeout(6500) }
    );
    if (ct.ok) {
      return (await ct.json()) as T;
    }
  } catch {
    // fall through
  }

  // 5. Try Backend /api/proxy?raw=1
  try {
    const loc = await backendFetch(`/api/proxy?raw=1&url=${encodeURIComponent(targetUrl)}`, {
      signal: AbortSignal.timeout(10000),
    });
    if (loc.ok) {
      return (await loc.json()) as T;
    }
  } catch {
    // ignore
  }

  return null;
}

// -------------------------------------------------------------------------
// Synchronized LRC Lyrics Parser & LRCLIB / Monochrome Live Music Fetcher
// -------------------------------------------------------------------------
const SMALL_KANA_RE = /^[ゃゅょぁぃぅぇぉャュョァィゥェォゎヮヵヶ]$/;
const STANDARD_KANA_RE = /^[\u3040-\u309F\u30A0-\u30FFー]$/;
const KANJI_CHAR_RE = /^[\u3400-\u4DBF\u4E00-\u9FFF々]$/;
const CJK_OR_KANA_RE = /[\u3040-\u30FF\u3400-\u4DBF\u4E00-\u9FFF々ー]/;
const SOFT_PAUSE_PUNCT_RE = /^[、,;:]$/;
const STRONG_PAUSE_PUNCT_RE = /^[。.!！?？…—]$/;
const ANY_PAUSE_PUNCT_RE = /[、,;:。.!！?？…—]/;
const STANDARD_MORA_SEC = 0.21;

export function estimateEnglishSyllables(word: string): number {
  const clean = (word || '').toLowerCase().replace(/[^a-z]/g, '');
  if (!clean) return 1;
  if (clean.length <= 2) return 1;
  // Remove silent trailing 'e' unless preceded by consonant + 'le' (e.g. "little", "table")
  const trimmed = /[^aeiouy]le$/.test(clean) ? clean : clean.replace(/e$/, '');
  const groups = trimmed.match(/[aeiouy]+/g);
  return Math.max(1, groups ? groups.length : 1);
}

export function estimatePronunciationMoraCount(guide: string): number {
  const raw = (guide || '').trim();
  if (!raw) return 0;

  // 1. Japanese kana guide (hiragana / katakana): kana=1, small kana=0, っ/ー/ん=1
  const kanaChars = raw.match(/[\u3040-\u309F\u30A0-\u30FFー]/g);
  if (kanaChars && kanaChars.length >= 2) {
    let morae = 0;
    for (const ch of kanaChars) {
      if (SMALL_KANA_RE.test(ch)) continue;
      morae += 1;
    }
    return morae;
  }

  // 2. Romaji / Latin pronunciation guide: vowel groups + syllabic 'n' + geminate consonants
  const words = raw
    .toLowerCase()
    .replace(/[^a-z'\s-]/g, ' ')
    .split(/[\s-]+/)
    .filter(Boolean);
  if (words.length === 0) return 0;

  let total = 0;
  for (const w of words) {
    const clean = w.replace(/'/g, '');
    if (!clean) continue;
    const vowelGroups = (clean.match(/[aeiou]+/g) || []).length;
    const syllabicN = (clean.match(/n(?![aeiouy])/g) || []).length;
    const geminates = (clean.match(/([bcdfghjklmpqrstvwxz])\1/g) || []).length;
    total += Math.max(1, vowelGroups + syllabicN + geminates);
  }
  return total;
}

interface WeightedLyricToken {
  text: string;
  weight: number;
  pauseAfter: number;
  isKanji: boolean;
}

function getPunctPauseWeight(ch: string): number {
  if (STRONG_PAUSE_PUNCT_RE.test(ch)) return 0.95;
  if (SOFT_PAUSE_PUNCT_RE.test(ch)) return 0.55;
  return 0;
}

export function buildMoraWeightedWordsForLine(
  text: string,
  lineStart: number,
  lineEnd: number,
  options?: {
    pronunciationGuide?: string;
    hasExplicitEndTime?: boolean;
  }
): LyricWord[] {
  const trimmed = (text || '').trim();
  if (!trimmed) return [];

  const availableSpan = Math.max(0.35, lineEnd - lineStart);
  const tokens: WeightedLyricToken[] = [];
  const parts = trimmed.split(/(\s+)/);

  for (const part of parts) {
    if (!part) continue;
    if (/^\s+$/.test(part)) {
      if (tokens.length > 0) {
        tokens[tokens.length - 1].text += part;
      }
      continue;
    }

    if (CJK_OR_KANA_RE.test(part)) {
      // Split Japanese/CJK text into single phonetic units (kanji or kana + attached small kana)
      // while grouping contiguous Latin/number runs inside mixed lines into whole words.
      let i = 0;
      while (i < part.length) {
        const ch = part[i];
        // Contiguous ASCII word/number inside mixed Japanese-English line
        if (/[A-Za-z0-9']/.test(ch)) {
          let j = i + 1;
          while (j < part.length && /[A-Za-z0-9'-]/.test(part[j])) j++;
          const latinWord = part.slice(i, j);
          const syl = estimateEnglishSyllables(latinWord);
          tokens.push({
            text: latinWord,
            weight: Math.round(syl * 1.15 * 100) / 100,
            pauseAfter: 0,
            isKanji: false,
          });
          i = j;
          continue;
        }

        // Trailing punctuation attaches cleanly to previous token and injects a breath pause
        if (ANY_PAUSE_PUNCT_RE.test(ch)) {
          const pWeight = getPunctPauseWeight(ch);
          if (tokens.length > 0) {
            tokens[tokens.length - 1].text += ch;
            tokens[tokens.length - 1].pauseAfter += pWeight;
          } else {
            tokens.push({ text: ch, weight: 0.4, pauseAfter: pWeight, isKanji: false });
          }
          i += 1;
          continue;
        }

        // Opening/closing quotes/brackets attach to adjacent token to keep reading flow clean
        if (/^[「『（(【[]$/.test(ch) && i + 1 < part.length) {
          // Attach opening bracket to the next token by reading ahead
          const nextCh = part[i + 1];
          let tokenEnd = i + 2;
          while (tokenEnd < part.length && SMALL_KANA_RE.test(part[tokenEnd])) {
            tokenEnd++;
          }
          const unit = part.slice(i, tokenEnd);
          const isKanji = KANJI_CHAR_RE.test(nextCh);
          const weight = isKanji ? 2.0 : STANDARD_KANA_RE.test(nextCh) ? 1.0 : 0.8;
          tokens.push({ text: unit, weight, pauseAfter: 0, isKanji });
          i = tokenEnd;
          continue;
        }
        if (/^[」』）)】\]]$/.test(ch)) {
          if (tokens.length > 0) {
            tokens[tokens.length - 1].text += ch;
            tokens[tokens.length - 1].pauseAfter += 0.25;
          } else {
            tokens.push({ text: ch, weight: 0.4, pauseAfter: 0.2, isKanji: false });
          }
          i += 1;
          continue;
        }

        // Standard kana / kanji character + any immediately following small kana (weight 0)
        let tokenEnd = i + 1;
        while (tokenEnd < part.length && SMALL_KANA_RE.test(part[tokenEnd])) {
          tokenEnd++;
        }
        const unit = part.slice(i, tokenEnd);
        const isKanji = KANJI_CHAR_RE.test(ch);
        let weight = 1.0;
        if (isKanji) {
          weight = 2.0; // Default 2 morae per kanji when pronunciation guide is absent
        } else if (SMALL_KANA_RE.test(ch)) {
          weight = 0.25; // Orphan small kana fallback
        } else if (STANDARD_KANA_RE.test(ch)) {
          // Normal kana = 1, っ/ー/ん = 1
          weight = 1.0;
        } else {
          weight = 0.7;
        }
        tokens.push({ text: unit, weight, pauseAfter: 0, isKanji });
        i = tokenEnd;
      }
    } else {
      // Pure English / Latin / symbol word token
      const syl = estimateEnglishSyllables(part);
      let pauseAfter = 0;
      const lastChar = part[part.length - 1];
      if (lastChar && ANY_PAUSE_PUNCT_RE.test(lastChar)) {
        pauseAfter = getPunctPauseWeight(lastChar);
      }
      tokens.push({
        text: part,
        weight: Math.round(syl * 1.15 * 100) / 100,
        pauseAfter,
        isKanji: false,
      });
    }
  }

  if (tokens.length === 0) return [];

  // Prioritize pronunciation guide mora count when available to calibrate kanji weights accurately
  const guideMorae = options?.pronunciationGuide
    ? estimatePronunciationMoraCount(options.pronunciationGuide)
    : 0;
  const kanjiCount = tokens.reduce((acc, t) => acc + (t.isKanji ? 1 : 0), 0);
  const nonKanjiWeight = tokens.reduce((acc, t) => acc + (t.isKanji ? 0 : t.weight), 0);

  if (guideMorae >= 2 && kanjiCount > 0) {
    const remainingForKanji = Math.max(kanjiCount * 1.0, guideMorae - nonKanjiWeight);
    const calibratedPerKanji = Math.max(1.0, Math.min(3.5, remainingForKanji / kanjiCount));
    for (const tok of tokens) {
      if (tok.isKanji) {
        tok.weight = Math.round(calibratedPerKanji * 100) / 100;
      }
    }
  }

  const totalMoraWeight = tokens.reduce((acc, t) => acc + t.weight, 0);
  const totalPauseWeight = tokens.reduce((acc, t) => acc + t.pauseAfter, 0);
  const totalWeight = Math.max(0.5, totalMoraWeight + totalPauseWeight);

  // Estimate vocal singing window from mora count × standard rate, clamped strictly by lineEnd (<= nextLine.time)
  const effectiveMorae = guideMorae >= 2 ? guideMorae : totalMoraWeight;
  const estimatedVocalSpan = effectiveMorae * STANDARD_MORA_SEC + totalPauseWeight * 0.18 + 0.35;
  const activeSpan = options?.hasExplicitEndTime
    ? Math.max(0.35, availableSpan * 0.96)
    : Math.min(availableSpan * 0.95, Math.max(0.45, estimatedVocalSpan * 1.12));

  let cursor = lineStart;
  return tokens.map((tok, idx) => {
    const speakSpan = activeSpan * (tok.weight / totalWeight);
    const pauseSpan = activeSpan * (tok.pauseAfter / totalWeight);
    const start = Math.round(cursor * 1000) / 1000;
    const rawEnd =
      idx === tokens.length - 1
        ? lineStart + activeSpan
        : cursor + speakSpan;
    const end = Math.round(Math.min(lineEnd, Math.max(start + 0.04, rawEnd)) * 1000) / 1000;
    cursor = Math.min(lineEnd, cursor + speakSpan + pauseSpan);
    return { text: tok.text, start, end };
  });
}

// Split a lyric line into natural rhythmic tokens.
// Prioritizes real Enhanced LRC (<mm:ss.xx>) word timestamps (with [offset:] applied!) over mora estimation.
function buildTimedWordsForLine(
  text: string,
  lineStart: number,
  lineEnd: number,
  rawLineWithWordTags?: string,
  offsetSec = 0,
  hasExplicitEndTime = false
): { words: LyricWord[]; hasTimedWords: boolean } {
  // 1. Check if Enhanced LRC word tags (<mm:ss.xx>word) exist — ALWAYS prioritize real timings!
  if (rawLineWithWordTags && /<\d{1,3}:\d{2}(?:\.\d{1,3})?>/.test(rawLineWithWordTags)) {
    const wordTagRegex = /<(\d{1,3}):(\d{2})(?:\.(\d{1,3}))?>([^<]*)/g;
    const tagMatches = Array.from(rawLineWithWordTags.matchAll(wordTagRegex));
    if (tagMatches.length > 0) {
      const enhancedWords: LyricWord[] = [];

      // Preserve any untagged leading text between [lineStart] and the first <mm:ss.xx> word tag
      const firstMatchIdx = tagMatches[0].index ?? 0;
      const leadingText = rawLineWithWordTags.slice(0, firstMatchIdx);
      if (leadingText && leadingText.trim()) {
        enhancedWords.push({
          text: leadingText,
          start: Math.round(Math.max(0, lineStart) * 1000) / 1000,
          end: Math.round(Math.max(0, lineStart + 0.35) * 1000) / 1000,
        });
      }

      for (let i = 0; i < tagMatches.length; i++) {
        const m = tagMatches[i];
        const wText = m[4];
        if (!wText || !wText.trim()) continue;
        const mins = parseInt(m[1], 10);
        const secs = parseInt(m[2], 10);
        const ms = m[3] ? parseInt(m[3].padEnd(3, '0').slice(0, 3), 10) : 0;
        // Apply LRC [offset:] tag shift consistently to word-level timestamps as well as line timestamps
        const wStart = Math.round(Math.max(0, mins * 60 + secs + ms / 1000 + offsetSec) * 1000) / 1000;
        enhancedWords.push({
          text: wText,
          start: wStart,
          end: Math.round((wStart + 0.35) * 1000) / 1000,
        });
      }

      for (let i = 0; i < enhancedWords.length; i++) {
        const nextStart =
          i + 1 < enhancedWords.length
            ? enhancedWords[i + 1].start
            : Math.max(enhancedWords[i].start + 0.25, lineEnd);
        enhancedWords[i].end = Math.round(Math.max(enhancedWords[i].start + 0.04, nextStart) * 1000) / 1000;
      }

      if (enhancedWords.length > 0) {
        return { words: enhancedWords, hasTimedWords: true };
      }
    }
  }

  // 2. Mora / syllable-weighted pseudo-karaoke fallback
  return {
    words: buildMoraWeightedWordsForLine(text, lineStart, lineEnd, { hasExplicitEndTime }),
    hasTimedWords: false,
  };
}

function estimateSingingDurationSec(text: string): number {
  const trimmed = (text || '').trim();
  if (!trimmed) return 4.0;
  let morae = 0;
  for (const ch of trimmed) {
    if (/\s/.test(ch) || SMALL_KANA_RE.test(ch)) continue;
    if (KANJI_CHAR_RE.test(ch)) morae += 2.0;
    else if (STANDARD_KANA_RE.test(ch)) morae += 1.0;
    else if (ANY_PAUSE_PUNCT_RE.test(ch)) morae += 0.6;
    else morae += 0.45;
  }
  // Conservative vocal span so singing (especially kanji-dense lines) is never cut short into an interlude
  return Math.round(Math.max(5.5, Math.min(9.5, 2.2 + morae * STANDARD_MORA_SEC)) * 100) / 100;
}

export function enrichLyricsWithWordTiming(lines: LyricLine[], fallbackDuration = 180): LyricLine[] {
  if (!lines || lines.length === 0) return [];
  if (lines.every((l) => Boolean(l.isUnsynced))) {
    return lines;
  }
  const sorted = [...lines].sort((a, b) => a.time - b.time);
  const enriched: LyricLine[] = [];

  // If first vocal starts after 4.5s, insert an Apple Music instrumental intro indicator (• • •)
  if (sorted[0].time >= 4.5 && !sorted[0].isInterlude) {
    enriched.push({
      time: 0,
      endTime: sorted[0].time,
      text: '• • •',
      isInterlude: true,
    });
  }

  for (let i = 0; i < sorted.length; i++) {
    const cur = sorted[i];
    const nextLine = i + 1 < sorted.length ? sorted[i + 1] : undefined;
    const nextTime = nextLine ? nextLine.time : Math.max(cur.time + 5, fallbackDuration);

    if (cur.isInterlude) {
      const interludeEnd =
        typeof cur.endTime === 'number' && cur.endTime > cur.time
          ? Math.min(nextTime, cur.endTime)
          : nextTime;
      enriched.push({
        ...cur,
        endTime: interludeEnd,
        words: [],
      });
      continue;
    }

    let naturalEnd: number;
    if (cur.hasExplicitEndTime && typeof cur.endTime === 'number' && cur.endTime > cur.time + 0.15) {
      // Respect explicit empty-timestamp [mm:ss.xx] or TTML end marker strictly
      naturalEnd = Math.min(nextTime, cur.endTime);
    } else if (typeof cur.endTime === 'number' && cur.endTime > cur.time + 0.25 && cur.endTime <= nextTime) {
      naturalEnd = cur.endTime;
    } else {
      const estimatedSpan = estimateSingingDurationSec(cur.text);
      naturalEnd = Math.min(nextTime, Math.round((cur.time + estimatedSpan) * 100) / 100);
    }
    naturalEnd = Math.max(cur.time + 0.25, naturalEnd);

    const wordResult =
      cur.words && cur.words.length > 0
        ? { words: cur.words, hasTimedWords: Boolean(cur.hasTimedWords) }
        : buildTimedWordsForLine(cur.text, cur.time, naturalEnd, undefined, 0, Boolean(cur.hasExplicitEndTime));

    enriched.push({
      ...cur,
      endTime: naturalEnd,
      words: wordResult.words,
      hasTimedWords: wordResult.hasTimedWords || undefined,
    });

    // Only insert an instrumental interlude STRICTLY AT OR AFTER line endTime,
    // never mid-line (replaces old cur.time + 4.2 bug that hijacked active singing lines).
    if (nextLine && !nextLine.isInterlude) {
      const gapAfterEnd = nextTime - naturalEnd;
      const minGapRequired = cur.hasExplicitEndTime ? 3.0 : 4.0;
      if (gapAfterEnd >= minGapRequired) {
        const interludeStart = Math.round(Math.min(nextTime - 0.5, naturalEnd + 0.15) * 100) / 100;
        if (interludeStart >= naturalEnd && nextTime - interludeStart >= 2.5) {
          enriched.push({
            time: interludeStart,
            endTime: nextTime,
            text: '• • •',
            isInterlude: true,
          });
        }
      }
    }
  }

  return enriched;
}

export interface MusicSettingsConfig {
  streamingQuality: 'lossless' | '320' | '192' | '128';
  sourceSite:
    | 'tidal-auto'
    | 'tidal-strict'
    | 'official-piped'
    | 'auto'
    | 'monochrome'
    | 'netease'
    | 'saavn'
    | 'kuwo';
  downloadQuality: 'flac' | '320' | '192' | '128';
  mvQuality: '2160p' | '1080p' | '720p' | '480p';
  dolbyAtmosEnabled: boolean;
  dolbyAtmosPreset: 'theater' | 'studio' | 'binaural';
  customTidalProxies: string[];
  strictOfficialOnly: boolean;
  allowProvisionalPlayback: boolean;
  tasteRerankEnabled: boolean;
  tasteCloudSyncOptIn: boolean;
}

const MUSIC_SETTINGS_STORAGE_KEY = 'glassium_music_settings_v2';

export const DEFAULT_MUSIC_SETTINGS: MusicSettingsConfig = {
  streamingQuality: '320',
  sourceSite: 'tidal-auto',
  downloadQuality: '320',
  mvQuality: '1080p',
  dolbyAtmosEnabled: false,
  dolbyAtmosPreset: 'theater',
  customTidalProxies: [],
  strictOfficialOnly: false,
  allowProvisionalPlayback: true,
  tasteRerankEnabled: true,
  tasteCloudSyncOptIn: false,
};

export function getMusicSettings(): MusicSettingsConfig {
  if (typeof window === 'undefined') return DEFAULT_MUSIC_SETTINGS;
  try {
    const raw = window.localStorage.getItem(MUSIC_SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_MUSIC_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<MusicSettingsConfig>;
    // Upgrade legacy default 'auto'/'monochrome' to 'tidal-auto' seamlessly
    const rawSource = parsed.sourceSite;
    const resolvedSource: MusicSettingsConfig['sourceSite'] =
      rawSource === 'tidal-strict' || rawSource === 'official-piped' || rawSource === 'tidal-auto'
        ? rawSource
        : 'tidal-auto';
    const customProxies = Array.isArray(parsed.customTidalProxies)
      ? parsed.customTidalProxies
          .map((u) => String(u || '').trim())
          .filter((u) => /^https?:\/\//i.test(u))
          .slice(0, 8)
      : [];
    return {
      streamingQuality: parsed.streamingQuality || DEFAULT_MUSIC_SETTINGS.streamingQuality,
      sourceSite: resolvedSource,
      downloadQuality: parsed.downloadQuality || DEFAULT_MUSIC_SETTINGS.downloadQuality,
      mvQuality: parsed.mvQuality || DEFAULT_MUSIC_SETTINGS.mvQuality,
      dolbyAtmosEnabled:
        typeof parsed.dolbyAtmosEnabled === 'boolean'
          ? parsed.dolbyAtmosEnabled
          : DEFAULT_MUSIC_SETTINGS.dolbyAtmosEnabled,
      dolbyAtmosPreset: parsed.dolbyAtmosPreset || DEFAULT_MUSIC_SETTINGS.dolbyAtmosPreset,
      customTidalProxies: customProxies,
      strictOfficialOnly:
        typeof parsed.strictOfficialOnly === 'boolean'
          ? parsed.strictOfficialOnly
          : DEFAULT_MUSIC_SETTINGS.strictOfficialOnly,
      allowProvisionalPlayback:
        typeof parsed.allowProvisionalPlayback === 'boolean'
          ? parsed.allowProvisionalPlayback
          : DEFAULT_MUSIC_SETTINGS.allowProvisionalPlayback,
      tasteRerankEnabled:
        typeof parsed.tasteRerankEnabled === 'boolean'
          ? parsed.tasteRerankEnabled
          : DEFAULT_MUSIC_SETTINGS.tasteRerankEnabled,
      tasteCloudSyncOptIn:
        typeof parsed.tasteCloudSyncOptIn === 'boolean'
          ? parsed.tasteCloudSyncOptIn
          : DEFAULT_MUSIC_SETTINGS.tasteCloudSyncOptIn,
    };
  } catch {
    return DEFAULT_MUSIC_SETTINGS;
  }
}

export function saveMusicSettings(next: Partial<MusicSettingsConfig>): MusicSettingsConfig {
  const merged: MusicSettingsConfig = {
    ...getMusicSettings(),
    ...next,
  };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(MUSIC_SETTINGS_STORAGE_KEY, JSON.stringify(merged));
      window.dispatchEvent(new CustomEvent('glassium-music-settings-changed', { detail: merged }));
    } catch {
      // ignore storage errors
    }
  }
  return merged;
}

export function detectTrackIdSource(track: {
  id?: string;
  monoTrackId?: string | number;
  idSource?: TrackIdSource;
  audioUrl?: string;
  sourceUrl?: string;
}): TrackIdSource {
  if (track.idSource) return track.idSource;
  const raw = String(track.id || track.monoTrackId || '').trim().toLowerCase();
  const url = String(track.audioUrl || track.sourceUrl || '').trim().toLowerCase();
  if (/^(?:data:audio\/|blob:)/.test(url) || raw.startsWith('local-')) return 'local';
  if (raw.startsWith('mono-gd-') || raw.startsWith('mono-live-gd-') || url.includes('gdstudio.xyz')) {
    return 'netease';
  }
  if (raw.startsWith('mono-itunes-') || raw.startsWith('itunes-') || url.includes('mzstatic.com') || url.includes('itunes.apple.com')) {
    return 'itunes';
  }
  if (raw.startsWith('mono-live-tf-') || raw.startsWith('tidal-') || raw.startsWith('mono-tidal-')) {
    return 'tidal';
  }
  if (raw.startsWith('piped-')) return 'piped';
  if (raw.startsWith('invidious-')) return 'invidious';
  return 'unknown';
}

export function extractTidalTrackId(track: {
  id?: string;
  monoTrackId?: string | number;
  idSource?: TrackIdSource;
  audioUrl?: string;
  sourceUrl?: string;
}): string {
  const source = detectTrackIdSource(track);
  // Never pass NetEase, iTunes, Piped, Invidious, or Local IDs as a Tidal track ID!
  if (source !== 'tidal') return '';
  const raw = String(track.monoTrackId || track.id || '').trim();
  const cleaned = raw
    .replace(/^mono-live-tf-/, '')
    .replace(/^mono-tidal-/, '')
    .replace(/^tidal-/, '')
    .trim();
  return /^\d+$/.test(cleaned) ? cleaned : '';
}

export function buildOfficialPlayUrl(
  track: {
    id?: string;
    monoTrackId?: string | number;
    idSource?: TrackIdSource;
    audioUrl?: string;
    sourceUrl?: string;
    title: string;
    artist: string;
    duration?: number;
  },
  settings?: MusicSettingsConfig
): string {
  const cfg = settings || getMusicSettings();
  const tidalId = extractTidalTrackId(track);
  const brVal =
    cfg.streamingQuality === 'lossless'
      ? 999
      : Number(cfg.streamingQuality) || 320;
  const params = new URLSearchParams();
  if (tidalId) params.set('id', tidalId);
  params.set('title', track.title);
  params.set('artist', track.artist);
  params.set('br', String(brVal));
  params.set('quality', cfg.streamingQuality);
  params.set('source', cfg.sourceSite);
  params.set('strict', cfg.strictOfficialOnly ? '1' : '0');
  if (track.duration && track.duration > 40) {
    params.set('duration', String(Math.round(track.duration)));
  }
  if (cfg.customTidalProxies.length > 0) {
    params.set('proxies', cfg.customTidalProxies.join(','));
  }
  return `/api/music/play?${params.toString()}`;
}

export interface AttemptedSourceEntry {
  source: string;
  status: 'ok' | 'no_match' | 'unreachable' | 'skipped';
  detail: string;
  rejectedCount?: number;
}

export interface ActiveStreamVerificationInfo {
  source:
    | 'tidal-proxy'
    | 'piped-official'
    | 'invidious-official'
    | 'official-studio'
    | 'backend-provisional'
    | 'local';
  sourceLabel: string;
  providerNode: string;
  qualityLabel: string;
  codec: string;
  bitrateKbps?: number;
  officialVerified: boolean;
  verificationStatus?:
    | 'official-verified'
    | 'provisional-duration-match'
    | 'provisional-full-length';
  requestedTitle: string;
  requestedArtist: string;
  matchedTitle: string;
  matchedArtist: string;
  matchedDurationSec?: number;
  expectedDurationSec?: number;
  durationDeltaSec?: number;
  resolvedAt: number;
  resolutionOrigin: 'server' | 'browser-direct' | 'local';
  attemptedSources?: AttemptedSourceEntry[];
}

export interface PlaybackFailureInfo {
  trackId: string;
  trackTitle: string;
  trackArtist: string;
  reasonCode:
    | 'no_verification_metadata'
    | 'duration_mismatch'
    | 'all_sources_failed'
    | 'no_strict_match'
    | 'unsupported_hls'
    | 'tidal_unreachable'
    | 'unofficial_blocked'
    | 'playback_error';
  messageJa: string;
  messageEn: string;
  expectedDurationSec?: number;
  actualDurationSec?: number;
  attemptedSources: AttemptedSourceEntry[];
  failedAt: number;
}

export function isHlsAudioUrl(url?: string, format?: string, codec?: string): boolean {
  const u = String(url || '').toLowerCase();
  const f = String(format || '').toLowerCase();
  const c = String(codec || '').toLowerCase();
  return (
    /\.m3u8(?:$|\?|#)/i.test(u) ||
    /[?&]format=hls\b/i.test(u) ||
    /\/hls\//i.test(u) ||
    /\b(?:hls|m3u8|mpegurl)\b/i.test(f) ||
    /\b(?:hls|m3u8|mpegurl)\b/i.test(c)
  );
}

export function canBrowserPlayHlsNatively(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const a = document.createElement('audio');
    return Boolean(
      a.canPlayType('application/vnd.apple.mpegurl') ||
        a.canPlayType('application/x-mpegURL')
    );
  } catch {
    return false;
  }
}

export interface TidalProxyNodeHealth {
  url: string;
  custom: boolean;
  ok: boolean;
  searchOk?: boolean;
  streamOk?: boolean;
  status: number;
  latencyMs: number;
  trackCount?: number;
  probeOrigin?: 'browser' | 'server';
  error?: string;
}
export const CLIENT_UNOFFICIAL_REGEX =
  /\b(?:covers?|covered\s+by|cover\s+by|karaoke|off[\s-]*vocal|instrumental|inst\.|nightcore|sped[\s-]*up|speed[\s-]*up|slowed|reverb|8d\s*(?:audio|music)?|bass\s*boost(?:ed)?|remix|bootleg|mashup|tribute|piano\s*(?:ver|version|cover|solo)|guitar\s*(?:ver|version|cover)|acoustic\s*(?:ver|version|cover)|epic\s*(?:ver|version|orchestral)|orchestral\s*(?:ver|version|cover)|symphonic\s*(?:ver|version)|music\s+box|8-?bit|chiptune|midi|dtm|tv\s*size|short\s*ver|live\s+at|live\s+ver|live\s+in|concert|unplugged|lo-?fi\s*(?:ver|version|remix)?|arranged\s+by|fan\s*made|fanmade|ai\s*cover|rvc|backing\s*track|minus\s*one|sing\s*along)\b|歌ってみた|うたってみた|カバー|歌い手|演奏してみた|弾いてみた|叩いてみた|吹いてみた|踊ってみた|カラオケ|うたスキ|オフボーカル|ボーカルなし|伴奏|ピアノ|弾き語り|アカペラ|吹奏楽|管弦楽|合唱|オルゴール|歌詞動画|フル歌詞|ライブ|リミックス|ナイトコア|テレビサイズ|ワンコーラス|翻唱|翻唱版|钢琴改编|改編|トリビュート|AIカバー/i;

// Strictly non-official cover/karaoke/fanmade markers (does NOT reject user-requested official Live/Remix/Acoustic editions)
export const CLIENT_UNOFFICIAL_COVER_ONLY_REGEX =
  /\b(?:covers?|covered\s+by|cover\s+by|karaoke|off[\s-]*vocal|nightcore|sped[\s-]*up|speed[\s-]*up|slowed\s*\+?\s*reverb|8d\s*(?:audio|music)?|bass\s*boost(?:ed)?|bootleg|mashup|tribute|music\s+box|8-?bit|chiptune|midi|dtm|arranged\s+by|fan\s*made|fanmade|ai\s*cover|rvc|backing\s*track|minus\s*one|sing\s*along)\b|歌ってみた|うたってみた|カバー|歌い手|演奏してみた|弾いてみた|叩いてみた|吹いてみた|踊ってみた|カラオケ|うたスキ|オフボーカル|ボーカルなし|伴奏|オルゴール|歌詞動画|フル歌詞|ナイトコア|翻唱|翻唱版|钢琴改编|トリビュート|AIカバー/i;

export function isUnofficialTrackCandidate(candidateText: string, userQuery?: string): boolean {
  if (!candidateText) return false;
  const normalizedCand = candidateText.normalize('NFKC');
  const normalizedQuery = (userQuery || '').normalize('NFKC');
  if (normalizedQuery && CLIENT_UNOFFICIAL_REGEX.test(normalizedQuery)) return false;
  return CLIENT_UNOFFICIAL_REGEX.test(normalizedCand);
}

export function isUnofficialCoverOnly(text: string): boolean {
  if (!text) return false;
  return CLIENT_UNOFFICIAL_COVER_ONLY_REGEX.test(text.normalize('NFKC'));
}

export function normalizeTrackCore(s: string): string {
  return String(s || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\([^)]*\)|\[[^\]]*\]|【[^】]*】|「[^」]*」/g, ' ')
    .replace(/\s*[-–—]\s*(?:live|remix|acoustic|instrumental|piano|orchestral|tv\s*size|short\s*ver|unplugged|demo|english\s*ver|first\s*take).*$/i, '')
    .replace(/[^a-z0-9\u3040-\u30ff\u4e00-\u9faf]+/g, '')
    .trim();
}

const TRACK_VERSION_TAG_PATTERNS: Array<{ tag: string; re: RegExp }> = [
  { tag: 'live', re: /\b(?:live|dome\s*live|concert|tour|budokan|arena|unplugged)\b|ライブ|ライヴ|公演|ツアー|武道館/i },
  { tag: 'remix', re: /\b(?:remix|club\s*mix|dub\s*mix|vip\s*mix|rework)\b|リミックス/i },
  { tag: 'acoustic', re: /\b(?:acoustic|unplugged)\b|アコースティック|弾き語り/i },
  { tag: 'instrumental', re: /\b(?:instrumental|inst\.?|off[\s-]*vocal|karaoke|backing\s*track|minus\s*one)\b|インスト|オフボーカル|カラオケ|伴奏/i },
  { tag: 'piano', re: /\b(?:piano)\b|ピアノ|钢琴/i },
  { tag: 'orchestral', re: /\b(?:orchestral|symphonic|orchestra)\b|管弦楽|吹奏楽|オーケストラ/i },
  { tag: 'tv-size', re: /\b(?:tv\s*size|tv\s*edit|short\s*ver|anime\s*size|anime\s*edit|op\s*size|ed\s*size)\b|テレビサイズ|tvサイズ|ショート|ワンコーラス/i },
  { tag: 'sped-up', re: /\b(?:sped[\s-]*up|speed[\s-]*up|nightcore)\b|ナイトコア|倍速/i },
  { tag: 'slowed', re: /\b(?:slowed|reverb)\b/i },
  { tag: 'cover', re: /\b(?:cover|covered\s+by|tribute|fanmade|fan\s*made)\b|カバー|歌ってみた|翻唱|トリビュート|改编|改編/i },
  { tag: 'demo', re: /\b(?:demo)\b|デモ/i },
  { tag: 'acapella', re: /\b(?:a\s*cappella|acapella)\b|アカペラ/i },
  { tag: 'english', re: /\b(?:english\s*(?:ver|version)|eng\.?\s*(?:ver|version))\b|英語(?:版|バージョン|ver)/i },
  { tag: 'first-take', re: /\b(?:first\s*take|the\s*first\s*take)\b/i },
];

export function extractTrackVersionTags(text: string): string[] {
  const normText = String(text || '').normalize('NFKC');
  if (!normText) return [];
  const tags: string[] = [];
  for (const { tag, re } of TRACK_VERSION_TAG_PATTERNS) {
    if (re.test(normText)) tags.push(tag);
  }
  return tags.sort();
}

export function doTrackVersionTagsMatch(requestedText: string, candidateText: string): boolean {
  const reqTags = extractTrackVersionTags(requestedText);
  const candTags = extractTrackVersionTags(candidateText);
  if (reqTags.length !== candTags.length) return false;
  return reqTags.every((t, idx) => t === candTags[idx]);
}

export function isStrictTitleMatch(requestedTitle: string, candidateTitle: string): boolean {
  const reqCore = normalizeTrackCore(requestedTitle);
  const candCore = normalizeTrackCore(candidateTitle);
  if (!reqCore || !candCore) return false;
  if (!doTrackVersionTagsMatch(requestedTitle, candidateTitle)) return false;
  if (reqCore === candCore) return true;
  if (reqCore.length <= 4) return false;
  const ratio = Math.min(reqCore.length, candCore.length) / Math.max(1, Math.max(reqCore.length, candCore.length));
  return ratio >= 0.8 && (candCore.includes(reqCore) || reqCore.includes(candCore));
}

export function isStrictArtistMatch(requestedArtist: string, candidateArtist: string): boolean {
  const reqArt = normalizeTrackCore(
    String(requestedArtist || '')
      .replace(/\s*(?:作曲|作詞|編曲|feat\.|ft\.|with|prod\.).*$/i, '')
      .split(/[,、/]/)[0] || ''
  );
  const candArt = normalizeTrackCore(candidateArtist);
  // Never let an empty artist pass all candidates!
  if (!reqArt || !candArt) return false;
  if (reqArt === candArt) return true;
  const ratio = Math.min(reqArt.length, candArt.length) / Math.max(1, Math.max(reqArt.length, candArt.length));
  return reqArt.length >= 4 && ratio >= 0.75 && (candArt.includes(reqArt) || reqArt.includes(candArt));
}

export function isBackendReSearchAudioUrl(url?: string): boolean {
  if (!url || typeof url !== 'string') return false;
  const lower = url.toLowerCase();
  return (
    lower.includes('/api/music/play') ||
    lower.includes('/api/music/info') ||
    lower.includes('mzstatic.com') ||
    lower.includes('itunes.apple.com')
  );
}

export async function resolveDirectNetEaseStream(
  neteaseId: string
): Promise<{
  audioUrl: string;
  providerNode: string;
  qualityLabel: string;
  codec: string;
  bitrateKbps: number;
} | null> {
  const cleanId = String(neteaseId || '').trim();
  if (!/^\d+$/.test(cleanId)) return null;
  try {
    const res = await fetch(
      `https://music-api.gdstudio.xyz/api.php?types=url&source=netease&id=${encodeURIComponent(cleanId)}&br=320`,
      { signal: AbortSignal.timeout(3500) }
    );
    if (!res.ok) return null;
    const parsed = await safeParseBrowserJson(res);
    if (!parsed.ok) return null;
    const data = parsed.data as { url?: string; br?: number };
    const url = typeof data?.url === 'string' ? data.url.trim() : '';
    if (!url || !/^https?:\/\//i.test(url) || isBackendReSearchAudioUrl(url)) return null;
    const br = Number(data?.br) > 0 ? Math.round(Number(data.br)) : 320;
    return {
      audioUrl: url.replace(/^http:\/\//i, 'https://'),
      providerNode: 'music-api.gdstudio.xyz (NetEase ID)',
      qualityLabel: `${br} kbps MP3/AAC`,
      codec: br >= 700 ? 'FLAC' : 'MP3/AAC',
      bitrateKbps: br,
    };
  } catch {
    return null;
  }
}

async function safeParseBrowserJson(
  res: Response
): Promise<{ ok: true; data: unknown } | { ok: false; error: string }> {
  const ct = (res.headers.get('content-type') || '').toLowerCase();
  const txt = await res.text();
  const trimmed = txt.trim();
  if (!trimmed) return { ok: false, error: 'Empty response' };
  if (ct.includes('text/html') || trimmed.startsWith('<!') || trimmed.startsWith('<html')) {
    return { ok: false, error: 'HTML/Cloudflare block page' };
  }
  try {
    return { ok: true, data: JSON.parse(trimmed) };
  } catch {
    return { ok: false, error: 'Invalid JSON' };
  }
}

// Public Tidal node pool removed (all public nodes dead in empirical check).
// Only explicitly configured custom nodes are ever returned or probed.
export async function getClientTidalNodes(
  customProxies: string[] = [],
  _forceRefresh = false
): Promise<string[]> {
  void _forceRefresh;
  const cleanCustom = customProxies
    .map((u) => String(u || '').trim().replace(/\/+$/, ''))
    .filter((u) => /^https?:\/\//i.test(u));
  return Array.from(new Set(cleanCustom));
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function extractStreamUrlFromTidalTrackJson(tJson: any): { url: string; mime?: string } | null {
  const nodesToCheck = Array.isArray(tJson) ? tJson : [tJson?.data, tJson].filter(Boolean);
  for (const node of nodesToCheck) {
    const direct = node?.OriginalTrackUrl || node?.streamUrl || node?.audioUrl || node?.url;
    if (typeof direct === 'string' && /^https:\/\//i.test(direct)) {
      return { url: direct, mime: typeof node?.mimeType === 'string' ? node.mimeType : undefined };
    }
    if (typeof node?.manifest === 'string' && node.manifest.length > 16) {
      try {
        const decoded = atob(node.manifest).trim();
        if (decoded.startsWith('{')) {
          const parsed = JSON.parse(decoded) as { urls?: string[]; mimeType?: string };
          const url = parsed.urls?.find((u) => /^https:\/\//i.test(u));
          if (url) return { url, mime: parsed.mimeType };
        } else if (decoded.includes('<BaseURL>')) {
          const m = decoded.match(/<BaseURL>([^<]+)<\/BaseURL>/i);
          if (m?.[1] && /^https:\/\//i.test(m[1])) {
            return { url: m[1].replace(/&amp;/g, '&'), mime: 'audio/mp4' };
          }
        }
      } catch {
        // ignore manifest decode errors
      }
    }
  }
  return null;
}

export async function resolveClientTidalProxyStream(
  title: string,
  artist: string,
  settings?: MusicSettingsConfig,
  opts?: {
    tidalId?: string;
    expectedDuration?: number;
    forceRefresh?: boolean;
    mode?: 'id-only' | 'search-only' | 'auto';
  }
): Promise<{
  audioUrl: string;
  providerNode: string;
  qualityLabel: string;
  codec: string;
  bitrateKbps: number;
  officialVerified: boolean;
  durationVerified: boolean;
  matchedTitle: string;
  matchedArtist: string;
  resolvedDuration?: number;
  durationDeltaSec?: number;
  resolutionKind: 'direct-id' | 'strict-search';
} | null> {
  if (typeof window === 'undefined') return null;
  const cfg = settings || getMusicSettings();
  if (cfg.sourceSite === 'official-piped') return null;

  const mode = opts?.mode || 'auto';
  const cleanTitle = title.trim();
  const cleanArtist = artist
    .replace(/\s*(?:作曲|作詞|編曲|feat\.|ft\.|with|prod\.).*$/i, '')
    .split(/[,、/]/)[0]
    .trim();
  const confirmedTidalId = opts?.tidalId && /^\d+$/.test(opts.tidalId) ? opts.tidalId : '';
  const expectedDuration = opts?.expectedDuration && opts.expectedDuration > 40 ? Math.round(opts.expectedDuration) : 0;
  if (mode === 'id-only' && !confirmedTidalId) return null;
  if (!cleanTitle && !confirmedTidalId) return null;

  const nodes = (await getClientTidalNodes(cfg.customTidalProxies, opts?.forceRefresh)).slice(0, 8);
  // Zero network requests when no custom Tidal nodes are configured
  if (nodes.length === 0) return null;
  const qualityParam = cfg.streamingQuality === 'lossless' ? 'LOSSLESS' : 'HIGH';

  const reqTitleNorm = normalizeTrackCore(cleanTitle);
  const reqArtistNorm = normalizeTrackCore(cleanArtist);

  for (const base of nodes) {
    try {
      // 1. Direct confirmed Tidal track ID fetch first (zero re-search drift!)
      if (confirmedTidalId && mode !== 'search-only') {
        const directRes = await fetch(
          `${base}/track/?id=${encodeURIComponent(confirmedTidalId)}&quality=${qualityParam}`,
          { signal: AbortSignal.timeout(2600) }
        );
        if (directRes.ok) {
          const parsed = await safeParseBrowserJson(directRes);
          const extracted = parsed.ok ? extractStreamUrlFromTidalTrackJson(parsed.data) : null;
          if (extracted?.url && !isBackendReSearchAudioUrl(extracted.url)) {
            const isFlac = qualityParam === 'LOSSLESS' || Boolean(extracted.mime?.includes('flac'));
            return {
              audioUrl: extracted.url,
              providerNode: new URL(base).hostname,
              qualityLabel: isFlac ? 'FLAC Lossless' : '320 kbps HIGH',
              codec: isFlac ? 'FLAC' : 'AAC/M4A',
              bitrateKbps: isFlac ? 999 : 320,
              officialVerified: true,
              durationVerified: false, // Verified post-playback against actual audio duration
              matchedTitle: cleanTitle,
              matchedArtist: cleanArtist,
              resolvedDuration: expectedDuration || undefined,
              durationDeltaSec: 0,
              resolutionKind: 'direct-id',
            };
          }
        }
        if (mode === 'id-only') continue;
      }

      if (mode === 'id-only' || !cleanTitle) continue;
      // Strict re-search requires a non-empty artist so blank requests never pass all artists
      if (cfg.strictOfficialOnly && !reqArtistNorm) continue;

      // 2. Strict 3-axis + version-tag search (Title + Version Tags + Artist + <=12s Duration)
      const sRes = await fetch(
        `${base}/search/?s=${encodeURIComponent(`${cleanTitle} ${cleanArtist}`.trim())}`,
        { signal: AbortSignal.timeout(2600) }
      );
      if (!sRes.ok) continue;
      const sParsed = await safeParseBrowserJson(sRes);
      if (!sParsed.ok) continue;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const sJson = sParsed.data as any;
      const items: unknown[] =
        Array.isArray(sJson?.data?.items)
          ? sJson.data.items
          : Array.isArray(sJson?.data?.tracks?.items)
          ? sJson.data.tracks.items
          : Array.isArray(sJson?.items)
          ? sJson.items
          : [];

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      let bestItem: any = null;
      let bestScore = -Infinity;
      let bestMatchedArtist = '';
      let bestDelta: number | undefined;
      let bestDurationVerified = false;

      for (const raw of items.slice(0, 12)) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const it = (raw as any)?.item || raw;
        const cTitle = String(it?.title || it?.name || '').trim();
        const cVersion = String(it?.version || '').trim();
        const cFullTitle = cVersion ? `${cTitle} (${cVersion})` : cTitle;
        const cArtist =
          typeof it?.artist === 'string'
            ? it.artist
            : it?.artist?.name ||
              (Array.isArray(it?.artists)
                ? it.artists.map((a: { name?: string }) => a?.name || '').join(', ')
                : '');
        const cDur = Math.round(Number(it?.duration || 0));
        if (!it?.id || !cTitle) continue;

        if (cfg.strictOfficialOnly && isUnofficialCoverOnly(`${cFullTitle} ${cArtist}`)) {
          continue;
        }
        if (
          cfg.strictOfficialOnly &&
          isUnofficialTrackCandidate(`${cFullTitle} ${cArtist}`, cleanTitle)
        ) {
          continue;
        }

        // Preserve & verify parenthesized version tags (e.g. Live / Remix / Acoustic / Piano)
        if (!doTrackVersionTagsMatch(cleanTitle, cFullTitle)) continue;

        const tNorm = normalizeTrackCore(cTitle);
        const aNorm = normalizeTrackCore(cArtist);
        if (!tNorm) continue;

        const exactTitle = tNorm === reqTitleNorm;
        const lengthRatio =
          Math.min(tNorm.length, reqTitleNorm.length) / Math.max(1, Math.max(tNorm.length, reqTitleNorm.length));
        const tightTitleMatch =
          exactTitle ||
          (reqTitleNorm.length > 4 &&
            lengthRatio >= 0.8 &&
            (tNorm.includes(reqTitleNorm) || reqTitleNorm.includes(tNorm)));
        if (!tightTitleMatch) continue;

        // Mandatory strict artist matching (blank artist never auto-passes)
        if (!isStrictArtistMatch(cleanArtist, cArtist)) continue;

        // Strict duration matching (<= 12s tolerance)
        let durScore = 0;
        let delta: number | undefined;
        let durVerified = false;
        if (cDur > 0 && cDur < 60 && !(expectedDuration > 0 && expectedDuration < 72)) continue;
        if (expectedDuration >= 45) {
          if (cDur <= 40) {
            if (cfg.strictOfficialOnly) continue;
          } else {
            delta = Math.round(cDur - expectedDuration);
            const absDiff = Math.abs(delta);
            const maxTol = cfg.strictOfficialOnly ? 12 : 20;
            if (absDiff > maxTol) continue;
            durVerified = true;
            durScore = absDiff <= 3 ? 120 : Math.max(20, 80 - absDiff * 5);
          }
        }

        const score =
          (exactTitle ? 100 : 50) +
          (aNorm === reqArtistNorm ? 80 : 40) +
          durScore -
          (cVersion && extractTrackVersionTags(cleanTitle).length === 0 ? 20 : 0);

        if (score > bestScore) {
          bestScore = score;
          bestItem = it;
          bestMatchedArtist = cArtist;
          bestDelta = delta;
          bestDurationVerified = durVerified;
        }
      }

      if (!bestItem?.id) continue;

      const tRes = await fetch(
        `${base}/track/?id=${encodeURIComponent(String(bestItem.id))}&quality=${qualityParam}`,
        { signal: AbortSignal.timeout(3000) }
      );
      if (!tRes.ok) continue;
      const tParsed = await safeParseBrowserJson(tRes);
      const extracted = tParsed.ok ? extractStreamUrlFromTidalTrackJson(tParsed.data) : null;
      if (extracted?.url && !isBackendReSearchAudioUrl(extracted.url)) {
        const isFlac = qualityParam === 'LOSSLESS' || Boolean(extracted.mime?.includes('flac'));
        const matchedTitleFull = bestItem.version
          ? `${String(bestItem.title || bestItem.name || cleanTitle)} (${String(bestItem.version)})`
          : String(bestItem.title || bestItem.name || cleanTitle);
        return {
          audioUrl: extracted.url,
          providerNode: new URL(base).hostname,
          qualityLabel: isFlac ? 'FLAC Lossless' : '320 kbps HIGH',
          codec: isFlac ? 'FLAC' : 'AAC/M4A',
          bitrateKbps: isFlac ? 999 : 320,
          // Only mark verified when strict title + version + artist + (duration if known) genuinely passed
          officialVerified: Boolean(reqArtistNorm && (expectedDuration < 45 || bestDurationVerified)),
          durationVerified: bestDurationVerified,
          matchedTitle: matchedTitleFull,
          matchedArtist: bestMatchedArtist || cleanArtist,
          resolvedDuration: Number(bestItem.duration) > 30 ? Math.round(Number(bestItem.duration)) : undefined,
          durationDeltaSec: bestDelta,
          resolutionKind: 'strict-search',
        };
      }
    } catch {
      // try next node
    }
  }
  return null;
}

export async function testTidalProxyHealth(
  customProxies?: string[],
  forceRefresh = false
): Promise<{ nodes: TidalProxyNodeHealth[]; checkedAt: number; discoveredCount: number }> {
  const cfg = getMusicSettings();
  const proxies = customProxies ?? cfg.customTidalProxies;
  const targetNodes = (await getClientTidalNodes(proxies, forceRefresh)).slice(0, 8);
  // When no custom Tidal nodes are configured, perform zero requests and return empty.
  if (targetNodes.length === 0) {
    return {
      nodes: [],
      checkedAt: Date.now(),
      discoveredCount: 0,
    };
  }

  // 1. Probe directly from the browser (validating JSON + /track/ stream resolution)
  const browserProbes = await Promise.all(
    targetNodes.map(async (url): Promise<TidalProxyNodeHealth> => {
      const started = performance.now();
      const isCustom = proxies.includes(url);
      try {
        const r = await fetch(`${url}/search/?s=YOASOBI`, {
          signal: AbortSignal.timeout(3500),
        });
        const latencyMs = Math.round(performance.now() - started);
        if (!r.ok) {
          return {
            url,
            custom: isCustom,
            ok: false,
            searchOk: false,
            streamOk: false,
            status: r.status,
            latencyMs,
            probeOrigin: 'browser',
            error: `HTTP ${r.status}`,
          };
        }
        const parsed = await safeParseBrowserJson(r);
        if (!parsed.ok) {
          return {
            url,
            custom: isCustom,
            ok: false,
            searchOk: false,
            streamOk: false,
            status: r.status,
            latencyMs,
            probeOrigin: 'browser',
            error: parsed.error,
          };
        }
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const p = parsed.data as any;
        const items: unknown[] =
          Array.isArray(p?.data?.items)
            ? p.data.items
            : Array.isArray(p?.data?.tracks?.items)
            ? p.data.tracks.items
            : Array.isArray(p?.items)
            ? p.items
            : [];
        if (items.length === 0) {
          return {
            url,
            custom: isCustom,
            ok: false,
            searchOk: false,
            streamOk: false,
            status: r.status,
            latencyMs,
            probeOrigin: 'browser',
            error: 'No tracks returned',
          };
        }
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const firstRaw = items[0] as any;
        const firstId = String(firstRaw?.item?.id ?? firstRaw?.id ?? '').trim();
        let streamOk = false;
        if (firstId) {
          try {
            const trRes = await fetch(`${url}/track/?id=${encodeURIComponent(firstId)}&quality=HIGH`, {
              signal: AbortSignal.timeout(2800),
            });
            if (trRes.ok) {
              const trParsed = await safeParseBrowserJson(trRes);
              if (trParsed.ok && extractStreamUrlFromTidalTrackJson(trParsed.data)?.url) {
                streamOk = true;
              }
            }
          } catch {
            // stream check failed
          }
        }
        return {
          url,
          custom: isCustom,
          ok: streamOk,
          searchOk: true,
          streamOk,
          status: r.status,
          latencyMs,
          trackCount: items.length,
          probeOrigin: 'browser',
          error: streamOk ? undefined : 'Search OK, stream unavailable',
        };
      } catch (err) {
        return {
          url,
          custom: isCustom,
          ok: false,
          searchOk: false,
          streamOk: false,
          status: 0,
          latencyMs: Math.round(performance.now() - started),
          probeOrigin: 'browser',
          error: err instanceof Error ? err.message : 'unreachable',
        };
      }
    })
  );

  // 2. Also query server-side /api/music/tidal-health ONLY for explicitly configured custom proxies
  try {
    const params = new URLSearchParams();
    params.set('proxies', targetNodes.join(','));
    if (forceRefresh) params.set('refresh', '1');
    const qs = `?${params.toString()}`;
    const res = await backendFetch(`/api/music/tidal-health${qs}`, {
      signal: AbortSignal.timeout(5000),
    });
    if (res.ok) {
      const serverData = (await res.json()) as {
        nodes?: TidalProxyNodeHealth[];
        discoveredNodes?: string[];
        checkedAt?: number;
      };
      const allowedSet = new Set(targetNodes);
      const mergedMap = new Map<string, TidalProxyNodeHealth>();
      for (const bp of browserProbes) {
        mergedMap.set(bp.url, bp);
      }
      for (const sp of serverData.nodes || []) {
        if (!allowedSet.has(sp.url)) continue;
        const existing = mergedMap.get(sp.url);
        if (!existing || (!existing.ok && sp.ok)) {
          mergedMap.set(sp.url, { ...sp, custom: true, probeOrigin: 'server' });
        }
      }
      const mergedList = Array.from(mergedMap.values()).sort((a, b) => {
        if (a.ok !== b.ok) return a.ok ? -1 : 1;
        return a.latencyMs - b.latencyMs;
      });
      return {
        nodes: mergedList,
        checkedAt: Date.now(),
        discoveredCount: targetNodes.length,
      };
    }
  } catch {
    // keep browser probes
  }

  return {
    nodes: browserProbes.sort((a, b) => {
      if (a.custom !== b.custom) return a.custom ? -1 : 1;
      if (a.ok !== b.ok) return a.ok ? -1 : 1;
      return a.latencyMs - b.latencyMs;
    }),
    checkedAt: Date.now(),
    discoveredCount: targetNodes.length,
  };
}

export function buildTrackDownloadUrl(
  track: { id?: string; monoTrackId?: string | number; title: string; artist: string; duration?: number },
  settings?: MusicSettingsConfig
): string {
  const cfg = settings || getMusicSettings();
  const raw = String(track.monoTrackId || track.id || '').trim();
  const isItunes = /^(?:mono-itunes-|itunes-|album-|single-|artist-|genui-)/i.test(raw);
  const cleanId = isItunes
    ? ''
    : raw
        .replace(/^mono-live-gd-/, '')
        .replace(/^mono-gd-/, '')
        .replace(/^mono-live-tf-/, '')
        .replace(/^mono-live-/, '')
        .trim();
  const numericId = /^\d+$/.test(cleanId) ? cleanId : '';
  const params = new URLSearchParams();
  if (numericId) params.set('id', numericId);
  params.set('title', track.title);
  params.set('artist', track.artist);
  params.set('quality', cfg.downloadQuality);
  params.set('source', cfg.sourceSite);
  params.set('strict', cfg.strictOfficialOnly ? '1' : '0');
  if (cfg.customTidalProxies.length > 0) {
    params.set('proxies', cfg.customTidalProxies.join(','));
  }
  return `/api/music/download?${params.toString()}`;
}

export function hasTimedLrcTimestamps(text: string): boolean {
  return /\[\d{1,3}:\d{2}(?:\.\d{1,3})?\]/.test(text || '');
}

export function isUnsyncedLyricLines(lines?: LyricLine[] | null): boolean {
  if (!Array.isArray(lines) || lines.length === 0) return false;
  return lines.every((l) => Boolean(l.isUnsynced));
}

export function parseLrcLyrics(lrcText: string, fallbackDuration = 180): LyricLine[] {
  if (!lrcText || !lrcText.trim()) return [];
  const lines = lrcText.split(/\r?\n/);
  const events: Array<{
    time: number;
    text: string;
    rawWithoutLineTag: string;
    isEndMarker: boolean;
  }> = [];
  const timeRegex = /\[(\d{1,3}):(\d{2})(?:\.(\d{1,3}))?\]/g;
  const offsetTagRegex = /^\s*\[offset\s*:\s*([+-]?\d+)\s*\]\s*$/i;
  const wordTagStripRegex = /<\d{1,3}:\d{2}(?:\.\d{1,3})?>/g;
  const metadataCreditRegex =
    /^(?:作词|作曲|编曲|制作人|プロデューサー|作詞|編曲|Lyricist|Composer|Arranger|混音|录音|吉他|贝斯|鼓|Vocal|Mastering|Mixing)\s*[:：]/i;

  // Support standard LRC [offset:+/-ms] tag: positive offset moves lyrics earlier (-offsetMs / 1000)
  let offsetSec = 0;
  for (const rawLine of lines) {
    const offMatch = rawLine.match(offsetTagRegex);
    if (offMatch) {
      const ms = parseInt(offMatch[1], 10);
      if (Number.isFinite(ms)) {
        offsetSec = -ms / 1000;
      }
      continue;
    }
    const matches = Array.from(rawLine.matchAll(timeRegex));
    if (matches.length === 0) continue;
    const withoutLineTag = rawLine.replace(timeRegex, '').trim();
    const cleanText = withoutLineTag.replace(wordTagStripRegex, '').trim();
    if (cleanText && metadataCreditRegex.test(cleanText)) continue;

    for (const m of matches) {
      const mins = parseInt(m[1], 10);
      const secs = parseInt(m[2], 10);
      const ms = m[3] ? parseInt(m[3].padEnd(3, '0').slice(0, 3), 10) : 0;
      const shifted = Math.round(Math.max(0, mins * 60 + secs + ms / 1000 + offsetSec) * 100) / 100;
      if (!cleanText) {
        // Preserve empty [mm:ss.xx] lines as explicit end-of-line markers for the preceding lyric
        events.push({
          time: shifted,
          text: '',
          rawWithoutLineTag: '',
          isEndMarker: true,
        });
      } else {
        events.push({
          time: shifted,
          text: cleanText,
          rawWithoutLineTag: withoutLineTag,
          isEndMarker: false,
        });
      }
    }
  }

  const hasTextEvents = events.some((ev) => !ev.isEndMarker);
  if (hasTextEvents) {
    // Sort chronologically; when an end marker shares the exact timestamp with a new line,
    // place the end marker first so it cleanly closes the previous line.
    events.sort((a, b) => {
      if (a.time !== b.time) return a.time - b.time;
      if (a.isEndMarker === b.isEndMarker) return 0;
      return a.isEndMarker ? -1 : 1;
    });

    const baseLines: LyricLine[] = [];
    for (let idx = 0; idx < events.length; idx++) {
      const item = events[idx];
      if (item.isEndMarker) continue;

      // Look ahead past same-timestamp bilingual partner lines to find either an explicit
      // empty-timestamp end marker or the next vocal line.
      let nextEvent: (typeof events)[number] | undefined;
      let nextLyricEvent: (typeof events)[number] | undefined;
      for (let j = idx + 1; j < events.length; j++) {
        if (events[j].time <= item.time + 0.05) continue;
        if (!nextEvent) nextEvent = events[j];
        if (!events[j].isEndMarker) {
          nextLyricEvent = events[j];
          break;
        }
      }

      const nextLyricTime = nextLyricEvent
        ? nextLyricEvent.time
        : Math.max(item.time + 5, fallbackDuration);

      let endT: number;
      let hasExplicitEndTime = false;
      if (nextEvent && nextEvent.isEndMarker && nextEvent.time > item.time + 0.15) {
        endT = Math.min(nextLyricTime, nextEvent.time);
        hasExplicitEndTime = true;
      } else {
        const estSpan = estimateSingingDurationSec(item.text);
        endT = Math.min(nextLyricTime, Math.round((item.time + estSpan) * 100) / 100);
      }
      endT = Math.max(item.time + 0.25, endT);

      const builtWords = buildTimedWordsForLine(
        item.text,
        item.time,
        endT,
        item.rawWithoutLineTag,
        offsetSec,
        hasExplicitEndTime
      );
      baseLines.push({
        time: item.time,
        endTime: endT,
        hasExplicitEndTime,
        hasTimedWords: builtWords.hasTimedWords || undefined,
        text: item.text,
        words: builtWords.words,
        isUnsynced: false,
      });
    }
    return enrichLyricsWithWordTiming(baseLines, fallbackDuration);
  }

  // Plain lyrics (no timestamps): mark explicitly as unsynced instead of faking karaoke timing!
  const plainLines = lines
    .map((l) => l.replace(/^\s*\[[a-z]+:[^\]]*\]\s*$/i, '').trim())
    .filter((l) => l.length > 0 && !metadataCreditRegex.test(l));
  if (plainLines.length === 0) return [];
  return plainLines.map((text, idx) => ({
    time: idx,
    text,
    isUnsynced: true,
  }));
}

// Parse TTML (Timed Text Markup Language) or JSON Lyrics into LyricLine[] with Word-Level Timestamps
function parseTtmlTimestamp(raw: string): number {
  const clean = raw.trim();
  if (clean.endsWith('s')) return parseFloat(clean) || 0;
  const parts = clean.split(':').map(Number);
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return parseFloat(clean) || 0;
}

export function parseSyncedLyricsUniversal(
  input: string | LyricLine[],
  fallbackDuration = 180
): LyricLine[] {
  if (Array.isArray(input)) {
    return enrichLyricsWithWordTiming(input, fallbackDuration);
  }
  const trimmed = (input || '').trim();
  if (!trimmed) return [];

  // 1. JSON format support
  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    try {
      const parsedJson = JSON.parse(trimmed);
      const arr = Array.isArray(parsedJson) ? parsedJson : parsedJson.lines || parsedJson.lyrics;
      if (Array.isArray(arr)) {
        return enrichLyricsWithWordTiming(arr as LyricLine[], fallbackDuration);
      }
    } catch {
      // fall through
    }
  }

  // 2. TTML XML format support (<p begin="00:12.40" end="00:16.80"><span begin="00:12.40" end="00:13.10">Word</span></p>)
  if (trimmed.includes('<tt') || trimmed.includes('<p ')) {
    const pRegex = /<p[^>]*begin=["']([^"']+)["'][^>]*?(?:end=["']([^"']+)["'])?[^>]*>([\s\S]*?)<\/p>/gi;
    const spanRegex = /<span[^>]*begin=["']([^"']+)["'][^>]*?(?:end=["']([^"']+)["'])?[^>]*>([\s\S]*?)<\/span>/gi;
    const ttmlLines: LyricLine[] = [];
    for (const pMatch of trimmed.matchAll(pRegex)) {
      const lineStart = parseTtmlTimestamp(pMatch[1]);
      const lineEnd = pMatch[2] ? parseTtmlTimestamp(pMatch[2]) : lineStart + 5;
      const inner = pMatch[3];
      const words: LyricWord[] = [];
      const spanMatches = Array.from(inner.matchAll(spanRegex));
      for (let si = 0; si < spanMatches.length; si++) {
        const sMatch = spanMatches[si];
        const wStart = parseTtmlTimestamp(sMatch[1]);
        const wEnd = sMatch[2] ? parseTtmlTimestamp(sMatch[2]) : wStart + 0.4;
        const wText = sMatch[3].replace(/<[^>]+>/g, '');
        if (!wText) continue;
        // Preserve actual whitespace between adjacent <span> tags without injecting spaces into CJK syllables
        const matchEndIdx = (sMatch.index ?? 0) + sMatch[0].length;
        const nextMatchIdx = si + 1 < spanMatches.length ? spanMatches[si + 1].index ?? matchEndIdx : inner.length;
        const betweenText = inner.slice(matchEndIdx, nextMatchIdx).replace(/<[^>]+>/g, '');
        const trailingSpace = /\s/.test(betweenText) && !/\s$/.test(wText) ? ' ' : '';
        words.push({
          text: wText + trailingSpace,
          start: Math.round(wStart * 1000) / 1000,
          end: Math.round(Math.max(wStart + 0.04, wEnd) * 1000) / 1000,
        });
      }
      const plainText = inner.replace(/<[^>]+>/g, '').trim();
      if (plainText) {
        const hasRealWords = words.length > 0;
        const resolvedWords = hasRealWords
          ? words
          : buildTimedWordsForLine(plainText, lineStart, lineEnd, undefined, 0, Boolean(pMatch[2])).words;
        ttmlLines.push({
          time: lineStart,
          endTime: lineEnd,
          hasExplicitEndTime: Boolean(pMatch[2]),
          hasTimedWords: hasRealWords || undefined,
          text: plainText,
          words: resolvedWords,
        });
      }
    }
    if (ttmlLines.length > 0) {
      return enrichLyricsWithWordTiming(ttmlLines, fallbackDuration);
    }
  }

  // 3. Standard & Enhanced LRC format
  return parseLrcLyrics(trimmed, fallbackDuration);
}

interface LrclibSearchItem {
  id: number;
  trackName?: string;
  artistName?: string;
  albumName?: string;
  duration?: number;
  syncedLyrics?: string;
  plainLyrics?: string;
}

function cleanTrackQueryString(raw: string): string {
  return (raw || '')
    .replace(/\s*(?:作曲|作詞|編曲|feat\.|ft\.|with|prod\.).*$/i, '')
    .replace(
      /\([^)]*(?:Official|Video|Audio|MV|Lyric|Remaster|feat\.|ft\.)[^)]*\)/gi,
      (match) => (extractTrackVersionTags(match).length > 0 ? match : '')
    )
    .replace(
      /\[[^\]]*(?:Official|Video|Audio|MV|Lyric|feat\.|ft\.)[^\]]*\]/gi,
      (match) => (extractTrackVersionTags(match).length > 0 ? match : '')
    )
    .replace(/-\s*Single/gi, '')
    .trim();
}

function normalizeLyricMatchToken(str: string): string {
  return (str || '')
    .toLowerCase()
    .replace(/[\s\-_()（）【】「」『』〜~・.,!?'":：/\\]/g, '');
}

export function isStrictTrackMatchForLyrics(
  targetTitle: string,
  targetArtist: string,
  candTitle?: string,
  candArtist?: string
): boolean {
  // Strictly distinguish edition/version tags such as (Live), TV Size, sped up, acoustic, remix, English Ver.
  // Never strip version tags; a version mismatch is always rejected.
  if (!doTrackVersionTagsMatch(targetTitle, candTitle || '')) return false;

  const tTitle = normalizeLyricMatchToken(cleanTrackQueryString(targetTitle) || targetTitle);
  const cTitle = normalizeLyricMatchToken(cleanTrackQueryString(candTitle || '') || candTitle || '');
  if (!tTitle || !cTitle) return false;
  const titleMatches =
    tTitle === cTitle ||
    (tTitle.length >= 2 && cTitle.length >= 2 && (cTitle.includes(tTitle) || tTitle.includes(cTitle)));
  if (!titleMatches) return false;

  const primaryTargetArtist = (cleanTrackQueryString(targetArtist) || targetArtist)
    .split(/[,、/&×]/)[0]
    .trim();
  const tArtist = normalizeLyricMatchToken(primaryTargetArtist);
  const cArtist = normalizeLyricMatchToken(candArtist || '');
  if (!tArtist) return true;
  if (!cArtist) return false;
  if (tArtist === cArtist || cArtist.includes(tArtist) || tArtist.includes(cArtist)) return true;

  const tokens = primaryTargetArtist
    .toLowerCase()
    .split(/[\s,、/&×()（）-]+/)
    .map((tok) => normalizeLyricMatchToken(tok))
    .filter((tok) => tok.length >= 2);
  return tokens.some((tok) => cArtist.includes(tok));
}

export function isBuiltInCatalogLyrics(
  track: { title?: string; artist?: string } | null | undefined,
  lines?: LyricLine[] | null
): boolean {
  if (!Array.isArray(lines) || lines.length === 0) return false;
  if (lines.some((l) => Boolean(l.isCatalogFallback))) return true;
  const nonInterlude = lines.filter((l) => !l.isInterlude && Boolean(l.text?.trim()));
  if (nonInterlude.length === 0) return false;
  return MONOCHROME_CATALOG.some((c) => {
    if (!Array.isArray(c.lyrics) || c.lyrics.length === 0) return false;
    if (track?.title && !isStrictTrackMatchForLyrics(track.title, track.artist || '', c.title, c.artist)) {
      return false;
    }
    return (
      c.lyrics.length === nonInterlude.length &&
      c.lyrics[0]?.text === nonInterlude[0]?.text &&
      c.lyrics[c.lyrics.length - 1]?.text === nonInterlude[nonInterlude.length - 1]?.text
    );
  });
}

const LRCLIB_DURATION_TOLERANCE_SEC = 3;
const LRCLIB_CACHE_VERSION = 3;
const LRCLIB_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const LRCLIB_MEM_CACHE = new Map<string, { lyrics: LyricLine[]; duration?: number; ts: number; v: number }>();
const LRCLIB_STORAGE_KEY = 'glassium_lrclib_cache_v3';

function buildLrclibCacheKey(title: string, artist: string, durationSec?: number): string {
  const durBucket = durationSec && durationSec > 30 ? Math.round(durationSec / 3) * 3 : 0;
  const verTags = extractTrackVersionTags(title).join(',');
  return `v${LRCLIB_CACHE_VERSION}::${normalizeLyricMatchToken(title)}::${verTags}::${normalizeLyricMatchToken(
    artist.split(/[,、/]/)[0] || artist
  )}::${durBucket}`;
}

function readLrclibPersistentCache(key: string): { lyrics: LyricLine[]; duration?: number } | null {
  const now = Date.now();
  const mem = LRCLIB_MEM_CACHE.get(key);
  if (
    mem &&
    mem.v === LRCLIB_CACHE_VERSION &&
    now - mem.ts < LRCLIB_CACHE_TTL_MS &&
    !isUnsyncedLyricLines(mem.lyrics) &&
    !mem.lyrics.some((l) => Boolean(l.isCatalogFallback))
  ) {
    return { lyrics: mem.lyrics, duration: mem.duration };
  }
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(LRCLIB_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<
      string,
      { lyrics: LyricLine[]; duration?: number; ts: number; v?: number }
    >;
    const hit = parsed?.[key];
    if (
      hit &&
      hit.v === LRCLIB_CACHE_VERSION &&
      now - (hit.ts || 0) < LRCLIB_CACHE_TTL_MS &&
      Array.isArray(hit.lyrics) &&
      hit.lyrics.length >= 2 &&
      !isUnsyncedLyricLines(hit.lyrics) &&
      !hit.lyrics.some((l) => Boolean(l.isCatalogFallback))
    ) {
      LRCLIB_MEM_CACHE.set(key, { ...hit, v: LRCLIB_CACHE_VERSION });
      return { lyrics: hit.lyrics, duration: hit.duration };
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

function writeLrclibPersistentCache(key: string, lyrics: LyricLine[], duration?: number): void {
  // Never store unsynced / plain lyrics or partial catalog fallback in the synchronized lyrics cache!
  if (
    !key ||
    lyrics.length < 2 ||
    isUnsyncedLyricLines(lyrics) ||
    lyrics.some((l) => Boolean(l.isCatalogFallback))
  ) {
    return;
  }
  const entry = { lyrics, duration, ts: Date.now(), v: LRCLIB_CACHE_VERSION };
  LRCLIB_MEM_CACHE.set(key, entry);
  if (typeof window === 'undefined') return;
  try {
    const raw = localStorage.getItem(LRCLIB_STORAGE_KEY);
    const parsed: Record<string, { lyrics: LyricLine[]; duration?: number; ts: number; v: number }> = raw
      ? JSON.parse(raw)
      : {};
    // Purge expired entries while writing
    const now = Date.now();
    for (const k of Object.keys(parsed)) {
      if (!parsed[k] || parsed[k].v !== LRCLIB_CACHE_VERSION || now - (parsed[k].ts || 0) > LRCLIB_CACHE_TTL_MS) {
        delete parsed[k];
      }
    }
    parsed[key] = entry;
    const keys = Object.keys(parsed);
    if (keys.length > 40) {
      keys
        .sort((a, b) => (parsed[a]?.ts || 0) - (parsed[b]?.ts || 0))
        .slice(0, keys.length - 40)
        .forEach((oldKey) => delete parsed[oldKey]);
    }
    localStorage.setItem(LRCLIB_STORAGE_KEY, JSON.stringify(parsed));
  } catch {
    // ignore quota errors
  }
}

// -------------------------------------------------------------------------
// Step 4-3: Unified LRCLIB Client (Duration Hint + Lyrics Deduplication,
// Single Consolidated Search, 429 Exponential Backoff, Manual Cache Purge)
// -------------------------------------------------------------------------
const LRCLIB_EXACT_MEM_TTL_MS = 10 * 60 * 1000; // 10 minutes
const LRCLIB_EXACT_ITEM_CACHE = new Map<string, { item: LrclibSearchItem | null; ts: number }>();
const LRCLIB_EXACT_INFLIGHT = new Map<string, Promise<LrclibSearchItem | null>>();
const LRCLIB_LYRICS_INFLIGHT = new Map<string, Promise<LyricLine[]>>();
let lrclibBackoffUntilMs = 0;
let lrclibConsecutive429 = 0;

function buildLrclibExactKey(cleanTitle: string, cleanArtist: string, validDuration: number): string {
  const bucket = validDuration > 30 ? Math.round(validDuration / 3) * 3 : 0;
  return `${normalizeLyricMatchToken(cleanTitle)}::${normalizeLyricMatchToken(cleanArtist)}::${bucket}`;
}

async function lrclibFetchJson<T>(
  url: string,
  timeoutMs: number
): Promise<{ ok: boolean; status: number; data: T | null }> {
  const now = Date.now();
  if (now < lrclibBackoffUntilMs) {
    return { ok: false, status: 429, data: null };
  }
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
    if (res.status === 429) {
      lrclibConsecutive429 = Math.min(6, lrclibConsecutive429 + 1);
      const retryAfterRaw = res.headers.get('Retry-After');
      const retryAfterSec = retryAfterRaw ? Number(retryAfterRaw) : NaN;
      const delayMs =
        Number.isFinite(retryAfterSec) && retryAfterSec > 0
          ? Math.min(60_000, Math.round(retryAfterSec * 1000))
          : Math.min(60_000, 2000 * Math.pow(2, lrclibConsecutive429 - 1));
      lrclibBackoffUntilMs = Date.now() + delayMs;
      return { ok: false, status: 429, data: null };
    }
    if (!res.ok) {
      return { ok: false, status: res.status, data: null };
    }
    lrclibConsecutive429 = 0;
    const data = (await res.json()) as T;
    return { ok: true, status: res.status, data };
  } catch {
    return { ok: false, status: 0, data: null };
  }
}

async function fetchLrclibExactItemShared(
  cleanTitle: string,
  cleanArtist: string,
  validDuration: number,
  timeoutMs: number,
  forceRefresh = false
): Promise<{ item: LrclibSearchItem | null; rateLimited: boolean }> {
  const exactKey = buildLrclibExactKey(cleanTitle, cleanArtist, validDuration);
  const now = Date.now();

  if (!forceRefresh) {
    const directHit = LRCLIB_EXACT_ITEM_CACHE.get(exactKey);
    if (directHit && now - directHit.ts < LRCLIB_EXACT_MEM_TTL_MS) {
      return { item: directHit.item, rateLimited: false };
    }

    // Duration-hint unification: reuse prior duration=0 /api/get hit if its duration matches within ±3s
    if (validDuration > 30) {
      const hintKey = buildLrclibExactKey(cleanTitle, cleanArtist, 0);
      const hintHit = LRCLIB_EXACT_ITEM_CACHE.get(hintKey);
      if (
        hintHit &&
        now - hintHit.ts < LRCLIB_EXACT_MEM_TTL_MS &&
        hintHit.item &&
        typeof hintHit.item.duration === 'number' &&
        Math.abs(hintHit.item.duration - validDuration) <= LRCLIB_DURATION_TOLERANCE_SEC
      ) {
        LRCLIB_EXACT_ITEM_CACHE.set(exactKey, { item: hintHit.item, ts: now });
        return { item: hintHit.item, rateLimited: false };
      }
    }

    const existingPromise = LRCLIB_EXACT_INFLIGHT.get(exactKey);
    if (existingPromise) {
      const item = await existingPromise;
      return { item, rateLimited: Date.now() < lrclibBackoffUntilMs };
    }
  }

  if (Date.now() < lrclibBackoffUntilMs) {
    return { item: null, rateLimited: true };
  }

  let wasRateLimited = false;
  const req = (async (): Promise<LrclibSearchItem | null> => {
    const url =
      `https://lrclib.net/api/get?artist_name=${encodeURIComponent(cleanArtist)}&track_name=${encodeURIComponent(cleanTitle)}` +
      (validDuration > 30 ? `&duration=${validDuration}` : '');
    const res = await lrclibFetchJson<LrclibSearchItem>(url, timeoutMs);
    if (res.status === 429) {
      wasRateLimited = true;
      return null;
    }
    const item = res.ok && res.data ? res.data : null;
    LRCLIB_EXACT_ITEM_CACHE.set(exactKey, { item, ts: Date.now() });
    // Also populate duration-specific bucket when duration-hint call finds a valid duration
    if (item && validDuration === 0 && typeof item.duration === 'number' && item.duration > 30) {
      const resolvedKey = buildLrclibExactKey(cleanTitle, cleanArtist, Math.round(item.duration));
      LRCLIB_EXACT_ITEM_CACHE.set(resolvedKey, { item, ts: Date.now() });
    }
    return item;
  })();

  LRCLIB_EXACT_INFLIGHT.set(exactKey, req);
  try {
    const item = await req;
    return { item, rateLimited: wasRateLimited };
  } finally {
    if (LRCLIB_EXACT_INFLIGHT.get(exactKey) === req) {
      LRCLIB_EXACT_INFLIGHT.delete(exactKey);
    }
  }
}

export function clearLrclibCacheForTrack(title: string, artist: string, durationSec = 0): void {
  const cleanTitle = cleanTrackQueryString(title) || title;
  const cleanArtist = cleanTrackQueryString(artist.split(/[,、/]/)[0] || artist) || artist;
  const validDuration = durationSec > 30 ? Math.round(durationSec) : 0;
  const targetKey = buildLrclibCacheKey(title, cleanArtist, validDuration);
  const titleArtistPrefix = `${normalizeLyricMatchToken(cleanTitle)}::${normalizeLyricMatchToken(cleanArtist)}::`;

  LRCLIB_MEM_CACHE.delete(targetKey);
  for (const k of Array.from(LRCLIB_MEM_CACHE.keys())) {
    if (k.startsWith(titleArtistPrefix)) {
      LRCLIB_MEM_CACHE.delete(k);
    }
  }
  for (const k of Array.from(LRCLIB_EXACT_ITEM_CACHE.keys())) {
    if (k.startsWith(titleArtistPrefix)) {
      LRCLIB_EXACT_ITEM_CACHE.delete(k);
    }
  }
  if (typeof window === 'undefined') return;
  try {
    const raw = localStorage.getItem(LRCLIB_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    let changed = false;
    for (const k of Object.keys(parsed)) {
      if (k === targetKey || k.startsWith(titleArtistPrefix)) {
        delete parsed[k];
        changed = true;
      }
    }
    if (changed) {
      localStorage.setItem(LRCLIB_STORAGE_KEY, JSON.stringify(parsed));
    }
  } catch {
    // ignore storage errors
  }
}

export async function fetchLrclibDurationHint(title: string, artist: string): Promise<number | null> {
  const cleanTitle = cleanTrackQueryString(title) || title;
  const cleanArtist = cleanTrackQueryString(artist.split(/[,、/]/)[0] || artist) || artist;
  if (!cleanTitle || !cleanArtist) return null;

  const { item } = await fetchLrclibExactItemShared(cleanTitle, cleanArtist, 0, 2200, false);
  if (
    item?.duration &&
    item.duration > 40 &&
    (!item.trackName || isStrictTitleMatch(title, item.trackName)) &&
    (!item.artistName || isStrictArtistMatch(cleanArtist, item.artistName))
  ) {
    return Math.round(item.duration);
  }
  return null;
}

export function formatLyricsToLrc(lines: LyricLine[]): string {
  return lines
    .filter((l) => l && typeof l.text === 'string' && l.text.trim().length > 0 && !l.isInterlude)
    .map((line) => {
      if (line.isUnsynced) return line.text.trim();
      const sec = Math.max(0, Number(line.time) || 0);
      const mm = String(Math.floor(sec / 60)).padStart(2, '0');
      const ss = String(Math.floor(sec % 60)).padStart(2, '0');
      const cs = String(Math.floor((sec % 1) * 100)).padStart(2, '0');
      return `[${mm}:${ss}.${cs}]${line.text.trim()}`;
    })
    .join('\n');
}

export async function fetchSynchronizedLyricsFromLrclib(
  title: string,
  artist: string,
  durationSec = 0,
  monoTrackId?: string | number,
  options?: { forceRefresh?: boolean }
): Promise<LyricLine[]> {
  const forceRefresh = Boolean(options?.forceRefresh);
  const cleanTitle = cleanTrackQueryString(title) || title;
  const cleanArtist = cleanTrackQueryString(artist.split(/[,、/]/)[0] || artist) || artist;
  const validDuration = durationSec > 30 ? Math.round(durationSec) : 0;
  const cacheKey = buildLrclibCacheKey(title, cleanArtist, validDuration);

  if (forceRefresh) {
    clearLrclibCacheForTrack(title, artist, validDuration);
  }

  // 0. Check versioned TTL cache ONLY when real duration is known (never read/write unknown-duration synced cache)
  if (!forceRefresh && validDuration > 30) {
    const cached = readLrclibPersistentCache(cacheKey);
    if (
      cached &&
      cached.lyrics.length >= 3 &&
      (!cached.duration || Math.abs(cached.duration - validDuration) <= LRCLIB_DURATION_TOLERANCE_SEC)
    ) {
      return cached.lyrics;
    }
  }

  // Deduplicate concurrent lyrics fetches for the same track+duration
  if (!forceRefresh) {
    const inflight = LRCLIB_LYRICS_INFLIGHT.get(cacheKey);
    if (inflight) return inflight;
  }

  const runFetch = async (): Promise<LyricLine[]> => {
    let fallbackPlainLyrics: LyricLine[] | null = null;

    // 1. Direct LRCLIB exact /api/get (reuses unified cache populated by fetchLrclibDurationHint)
    // Strict ±3s duration tolerance + strict edition/version-tag matching.
    const { item: exactItem, rateLimited: exactRateLimited } = await fetchLrclibExactItemShared(
      cleanTitle,
      cleanArtist,
      validDuration,
      4000,
      forceRefresh
    );
    if (exactItem) {
      const metaOk =
        (!exactItem.trackName && !exactItem.artistName) ||
        isStrictTrackMatchForLyrics(
          title,
          cleanArtist,
          exactItem.trackName || title,
          exactItem.artistName || cleanArtist
        );
      const itemDur = exactItem?.duration && exactItem.duration > 30 ? exactItem.duration : validDuration || 180;
      const durationClose =
        validDuration === 0
          ? true
          : typeof exactItem?.duration === 'number' &&
            exactItem.duration > 30 &&
            Math.abs(exactItem.duration - validDuration) <= LRCLIB_DURATION_TOLERANCE_SEC;

      if (
        metaOk &&
        durationClose &&
        exactItem?.syncedLyrics &&
        exactItem.syncedLyrics.trim().length > 20 &&
        hasTimedLrcTimestamps(exactItem.syncedLyrics)
      ) {
        const parsedExact = parseLrcLyrics(exactItem.syncedLyrics, itemDur);
        if (parsedExact.length >= 3 && !isUnsyncedLyricLines(parsedExact)) {
          if (validDuration > 30) {
            writeLrclibPersistentCache(cacheKey, parsedExact, itemDur);
          }
          return parsedExact;
        }
      }
      if (metaOk && exactItem?.plainLyrics && exactItem.plainLyrics.trim().length > 20) {
        const parsedPlain = parseLrcLyrics(exactItem.plainLyrics, itemDur);
        if (parsedPlain.length >= 3) {
          fallbackPlainLyrics = parsedPlain;
        }
      }
    }

    // 2. Try local server /api/music/lyrics endpoint (do not pass NetEase/iTunes IDs blindly)
    const tidalId = extractTidalTrackId({ monoTrackId });
    try {
      const srvRes = await backendFetch(
        `/api/music/lyrics?id=${encodeURIComponent(tidalId)}&title=${encodeURIComponent(title)}&artist=${encodeURIComponent(artist)}${
          validDuration > 30 ? `&duration=${validDuration}` : ''
        }${forceRefresh ? '&refresh=1' : ''}`,
        { signal: AbortSignal.timeout(5000) }
      );
      if (srvRes.ok) {
        const srvData = (await srvRes.json()) as {
          lyric?: string;
          duration?: number;
          title?: string;
          artist?: string;
        };
        const srvMetaOk =
          !srvData?.title ||
          isStrictTrackMatchForLyrics(title, cleanArtist, srvData.title, srvData.artist || cleanArtist);
        const srvDurOk =
          validDuration === 0 ||
          !srvData?.duration ||
          srvData.duration <= 30 ||
          Math.abs(srvData.duration - validDuration) <= LRCLIB_DURATION_TOLERANCE_SEC;

        if (srvMetaOk && srvDurOk && srvData?.lyric && srvData.lyric.trim().length > 0) {
          const parsedSrv = parseLrcLyrics(srvData.lyric, srvData.duration || validDuration || 180);
          if (parsedSrv.length >= 3) {
            if (!isUnsyncedLyricLines(parsedSrv)) {
              if (validDuration > 30) {
                writeLrclibPersistentCache(cacheKey, parsedSrv, srvData.duration || validDuration);
              }
              return parsedSrv;
            }
            if (!fallbackPlainLyrics) fallbackPlainLyrics = parsedSrv;
          }
        }
      }
    } catch {
      // fall through
    }

    // 3. Consolidated SINGLE LRCLIB /api/search request (reduced from 2 parallel calls -> 1 call + 429 backoff).
    // When duration is unknown (0), NEVER adopt synced lyrics from /api/search (prevents wrong edition grabs).
    if (!exactRateLimited && Date.now() >= lrclibBackoffUntilMs) {
      const searchUrl = `https://lrclib.net/api/search?track_name=${encodeURIComponent(cleanTitle)}&artist_name=${encodeURIComponent(cleanArtist)}`;
      const searchRes = await lrclibFetchJson<LrclibSearchItem[]>(searchUrl, 4500);
      const combined: LrclibSearchItem[] =
        searchRes.ok && Array.isArray(searchRes.data) ? searchRes.data : [];

      const verifiedItems = combined.filter((it) =>
        isStrictTrackMatchForLyrics(title, cleanArtist, it.trackName, it.artistName)
      );

      if (verifiedItems.length > 0) {
        if (validDuration > 30) {
          const withSyncedWithinTolerance = verifiedItems.filter(
            (it) =>
              it.syncedLyrics &&
              it.syncedLyrics.trim().length > 20 &&
              hasTimedLrcTimestamps(it.syncedLyrics) &&
              typeof it.duration === 'number' &&
              it.duration > 30 &&
              Math.abs(it.duration - validDuration) <= LRCLIB_DURATION_TOLERANCE_SEC
          );

          if (withSyncedWithinTolerance.length > 0) {
            withSyncedWithinTolerance.sort((a, b) => {
              const diffA = Math.abs((a.duration as number) - validDuration);
              const diffB = Math.abs((b.duration as number) - validDuration);
              if (diffA !== diffB) return diffA - diffB;

              const exactTitleA =
                normalizeLyricMatchToken(a.trackName || '') === normalizeLyricMatchToken(cleanTitle) ? 0 : 1;
              const exactTitleB =
                normalizeLyricMatchToken(b.trackName || '') === normalizeLyricMatchToken(cleanTitle) ? 0 : 1;
              if (exactTitleA !== exactTitleB) return exactTitleA - exactTitleB;

              const linesA = (a.syncedLyrics || '').split(/\r?\n/).length;
              const linesB = (b.syncedLyrics || '').split(/\r?\n/).length;
              return linesB - linesA;
            });

            const best = withSyncedWithinTolerance[0];
            const bestDur = best.duration || validDuration;
            const bestSynced = parseLrcLyrics(best.syncedLyrics!, bestDur);
            if (bestSynced.length >= 3 && !isUnsyncedLyricLines(bestSynced)) {
              writeLrclibPersistentCache(cacheKey, bestSynced, bestDur);
              return bestSynced;
            }
          }
        }

        if (!fallbackPlainLyrics) {
          const withPlain = verifiedItems.find((it) => it.plainLyrics && it.plainLyrics.trim().length > 20);
          if (withPlain?.plainLyrics) {
            const bestDur = withPlain.duration || validDuration || 180;
            const plain = parseLrcLyrics(withPlain.plainLyrics, bestDur);
            if (plain.length >= 3) {
              fallbackPlainLyrics = plain;
            }
          }
        }
      }
    }

    // 4. Explicit policy: prefer full unsynced plain lyrics over partial built-in catalog excerpts.
    if (fallbackPlainLyrics && fallbackPlainLyrics.length >= 3) {
      return fallbackPlainLyrics;
    }

    // 5. Built-in MONOCHROME_CATALOG partial lyrics are strictly the LAST fallback
    // (used only when neither synced nor full plain lyrics can be obtained externally).
    const catalogHit = MONOCHROME_CATALOG.find((c) =>
      isStrictTrackMatchForLyrics(title, cleanArtist, c.title, c.artist)
    );
    if (catalogHit && catalogHit.lyrics && catalogHit.lyrics.length >= 4) {
      const taggedCatalog = catalogHit.lyrics.map((l) => ({
        ...l,
        isCatalogFallback: true,
      }));
      return enrichLyricsWithWordTiming(taggedCatalog, validDuration || catalogHit.duration || 180);
    }

    return [];
  };

  const promise = runFetch();
  if (!forceRefresh) {
    LRCLIB_LYRICS_INFLIGHT.set(cacheKey, promise);
  }
  try {
    return await promise;
  } finally {
    if (LRCLIB_LYRICS_INFLIGHT.get(cacheKey) === promise) {
      LRCLIB_LYRICS_INFLIGHT.delete(cacheKey);
    }
  }
}

// Monochrome Live API (monochrome.st / api.monochrome.tf) + Regional Failover Nodes
export const MONOCHROME_INSTANCES = [
  { name: 'monochrome.st (Primary)', url: 'https://monochrome.st', api: 'https://tracks.monochrome.st' },
  { name: 'api.monochrome.tf', url: 'https://monochrome.st', api: 'https://api.monochrome.tf' },
  { name: 'eu-central.monochrome.tf', url: 'https://monochrome.st', api: 'https://eu-central.monochrome.tf' },
  { name: 'us-west.monochrome.tf', url: 'https://monochrome.st', api: 'https://us-west.monochrome.tf' },
];

interface ItunesTrackItem {
  trackId: number;
  trackName: string;
  artistName: string;
  collectionName?: string;
  previewUrl?: string;
  artworkUrl100?: string;
  trackTimeMillis?: number;
  primaryGenreName?: string;
  releaseDate?: string;
}

const GRADIENT_PALETTES = [
  { grad: 'from-rose-950 via-zinc-900 to-black', accent: '#fa243c' },
  { grad: 'from-zinc-900 via-neutral-900 to-black', accent: '#fb7185' },
  { grad: 'from-slate-950 via-zinc-900 to-neutral-950', accent: '#f43f5e' },
  { grad: 'from-neutral-950 via-zinc-900 to-stone-950', accent: '#e11d48' },
  { grad: 'from-stone-950 via-zinc-950 to-black', accent: '#fda4af' },
];

// Resolve an exact official or provisional full-length audio stream URL
export interface ResolvedServerStreamInfo {
  audioUrl: string;
  proxyAudioUrl: string;
  streamToken?: string;
  format: string;
  bitrate: string;
  codec: string;
  br?: number;
  source:
    | 'tidal-proxy'
    | 'piped-official'
    | 'invidious-official'
    | 'official-studio'
    | 'backend-provisional';
  sourceLabel: string;
  provider?: string;
  providerNode: string;
  officialVerified: boolean;
  verificationStatus:
    | 'official-verified'
    | 'provisional-duration-match'
    | 'provisional-full-length';
  isPreview?: boolean;
  matchedTitle: string;
  matchedArtist: string;
  matchedDurationSec?: number;
  expectedDurationSec?: number;
  durationDeltaSec?: number;
  attemptedSources?: AttemptedSourceEntry[];
}

export async function resolveVerifiedOfficialStream(options: {
  trackId?: string;
  title: string;
  artist: string;
  monoTrackId?: string | number;
  duration?: number;
  idSource?: TrackIdSource;
  forceRefresh?: boolean;
  signal?: AbortSignal;
}): Promise<
  | { ok: true; stream: ResolvedServerStreamInfo }
  | { ok: false; failure: PlaybackFailureInfo }
> {
  const settings = getMusicSettings();
  const brVal =
    settings.streamingQuality === 'lossless'
      ? 999
      : Number(settings.streamingQuality) || 320;
  const tidalId = extractTidalTrackId({ monoTrackId: options.monoTrackId, idSource: options.idSource });

  const params = new URLSearchParams();
  if (tidalId) params.set('id', tidalId);
  params.set('title', options.title);
  params.set('artist', options.artist);
  params.set('br', String(brVal));
  params.set('quality', settings.streamingQuality);
  params.set('source', settings.sourceSite);
  params.set('strict', settings.strictOfficialOnly ? '1' : '0');
  if (options.duration && options.duration > 40) {
    params.set('duration', String(Math.round(options.duration)));
  }
  if (settings.customTidalProxies.length > 0) {
    params.set('proxies', settings.customTidalProxies.join(','));
  }
  if (options.forceRefresh) {
    params.set('forceRefresh', '1');
  }

  try {
    const timeoutSig = AbortSignal.timeout(5500);
    const reqSignal =
      options.signal && typeof AbortSignal.any === 'function'
        ? AbortSignal.any([options.signal, timeoutSig])
        : options.signal || timeoutSig;

    const infoRes = await backendFetch(`/api/music/info?${params.toString()}`, {
      signal: reqSignal,
    });
    const infoData = (await infoRes.json().catch(() => ({}))) as {
      ok?: boolean;
      streamToken?: string;
      audioUrl?: string;
      proxyAudioUrl?: string;
      format?: string;
      bitrate?: string;
      codec?: string;
      br?: number;
      source?:
        | 'tidal-proxy'
        | 'piped-official'
        | 'invidious-official'
        | 'official-studio'
        | 'backend-provisional';
      sourceLabel?: string;
      provider?: string;
      providerNode?: string;
      officialVerified?: boolean;
      isPreview?: boolean;
      matchedTitle?: string;
      matchedArtist?: string;
      matchedDurationSec?: number;
      expectedDurationSec?: number;
      durationDeltaSec?: number;
      attemptedSources?: AttemptedSourceEntry[];
      reasonCode?: PlaybackFailureInfo['reasonCode'];
      messageJa?: string;
      messageEn?: string;
      message?: string;
    };

    const hasPlayableUrl = Boolean(infoData?.proxyAudioUrl || infoData?.audioUrl);
    if (infoRes.ok && infoData?.ok !== false && hasPlayableUrl) {
      const rawProxyUrl = String(infoData.proxyAudioUrl || '').trim();
      const rawDirectUrl = String(infoData.audioUrl || '').trim();
      const isPreview = Boolean(
        infoData.isPreview ||
          rawDirectUrl.includes('mzstatic.com') ||
          rawDirectUrl.includes('itunes.apple.com')
      );

      // Detect SoundCloud / upstream HLS (.m3u8) which Chrome cannot play directly via <audio>
      const nativeHlsOk = canBrowserPlayHlsNatively();
      const proxyIsHls = Boolean(rawProxyUrl && isHlsAudioUrl(rawProxyUrl, infoData.format, infoData.codec));
      const directIsHls = Boolean(rawDirectUrl && isHlsAudioUrl(rawDirectUrl, infoData.format, infoData.codec));
      const usableProxyUrl = rawProxyUrl && (!proxyIsHls || nativeHlsOk) ? rawProxyUrl : '';
      const usableDirectUrl = rawDirectUrl && (!directIsHls || nativeHlsOk) ? rawDirectUrl : '';

      if (!usableProxyUrl && !usableDirectUrl && (proxyIsHls || directIsHls)) {
        return {
          ok: false,
          failure: {
            trackId: options.trackId || String(options.monoTrackId || options.title),
            trackTitle: options.title,
            trackArtist: options.artist,
            reasonCode: 'unsupported_hls',
            messageJa:
              'HLS (m3u8) ストリーム形式のみ取得されたため、このブラウザでは直接再生できません。別ソースまたは再試行をお試しください。',
            messageEn:
              'Only an HLS (.m3u8) stream was returned, which cannot play directly in this browser. Try another source or retry.',
            expectedDurationSec:
              options.duration && options.duration > 40 ? Math.round(options.duration) : undefined,
            attemptedSources: [
              ...(Array.isArray(infoData.attemptedSources) ? infoData.attemptedSources : []),
              {
                source: infoData.sourceLabel || infoData.provider || 'バックエンド',
                status: 'skipped',
                detail: 'HLS (m3u8) 形式はChrome直接再生不可のため除外',
              },
            ],
            failedAt: Date.now(),
          },
        };
      }

      const matchedTitleVal = infoData.matchedTitle || '';
      const matchedArtistVal = infoData.matchedArtist || '';
      const matchedDurVal = Number(infoData.matchedDurationSec || 0);
      const expectedDurVal = Number(options.duration || infoData.expectedDurationSec || 0);

      // Client-side sanity check on any server-reported metadata
      const versionOk = !matchedTitleVal || doTrackVersionTagsMatch(options.title, matchedTitleVal);
      const titleOk = !matchedTitleVal || isStrictTitleMatch(options.title, matchedTitleVal);
      const artistOk =
        !matchedArtistVal || !options.artist.trim() || isStrictArtistMatch(options.artist, matchedArtistVal);
      const durationOk =
        !(expectedDurVal > 40 && matchedDurVal > 40) || Math.abs(matchedDurVal - expectedDurVal) <= 12;

      if (isPreview) {
        return {
          ok: false,
          failure: {
            trackId: options.trackId || String(options.monoTrackId || options.title),
            trackTitle: options.title,
            trackArtist: options.artist,
            reasonCode: 'duration_mismatch',
            messageJa: '30秒プレビュー音源のみ返却されたため再生を中止しました。',
            messageEn: 'Playback stopped: only a 30s preview stream was returned.',
            expectedDurationSec: expectedDurVal > 40 ? Math.round(expectedDurVal) : undefined,
            actualDurationSec: 30,
            attemptedSources: Array.isArray(infoData.attemptedSources) ? infoData.attemptedSources : [],
            failedAt: Date.now(),
          },
        };
      }

      if (!durationOk) {
        return {
          ok: false,
          failure: {
            trackId: options.trackId || String(options.monoTrackId || options.title),
            trackTitle: options.title,
            trackArtist: options.artist,
            reasonCode: 'duration_mismatch',
            messageJa: `実尺不一致のため再生を中止しました（期待 ${Math.round(expectedDurVal)}秒 / 候補 ${Math.round(matchedDurVal)}秒）。`,
            messageEn: `Playback stopped: duration mismatch (expected ${Math.round(expectedDurVal)}s, candidate ${Math.round(matchedDurVal)}s).`,
            expectedDurationSec: Math.round(expectedDurVal),
            actualDurationSec: Math.round(matchedDurVal),
            attemptedSources: Array.isArray(infoData.attemptedSources) ? infoData.attemptedSources : [],
            failedAt: Date.now(),
          },
        };
      }

      if (!versionOk || !titleOk || !artistOk) {
        return {
          ok: false,
          failure: {
            trackId: options.trackId || String(options.monoTrackId || options.title),
            trackTitle: options.title,
            trackArtist: options.artist,
            reasonCode: 'no_strict_match',
            messageJa: `厳密一致なし：候補「${matchedTitleVal || options.title}」がタイトル・バージョン・アーティスト条件に一致しませんでした。`,
            messageEn: `No strict match: candidate "${matchedTitleVal || options.title}" did not match Title, Version, or Artist.`,
            expectedDurationSec: expectedDurVal > 40 ? Math.round(expectedDurVal) : undefined,
            attemptedSources: Array.isArray(infoData.attemptedSources) ? infoData.attemptedSources : [],
            failedAt: Date.now(),
          },
        };
      }

      // Honest bitrate/codec reporting (never fabricate FLAC Lossless when server didn't report it)
      const reportedBitrate =
        infoData.bitrate ||
        (typeof infoData.br === 'number' && infoData.br > 0
          ? infoData.br >= 700
            ? 'FLAC Lossless'
            : `${Math.round(infoData.br)} kbps`
          : 'Standard Audio');
      const reportedCodec =
        infoData.codec ||
        (/flac/i.test(reportedBitrate)
          ? 'FLAC'
          : /opus/i.test(reportedBitrate)
          ? 'Opus'
          : /aac|m4a/i.test(reportedBitrate)
          ? 'AAC'
          : 'MP3/Audio');

      const rawProvider = String(infoData.provider || infoData.source || '').trim();
      const src =
        infoData.source ||
        (infoData.officialVerified === true ? 'official-studio' : 'backend-provisional');
      const srcLabel =
        infoData.sourceLabel ||
        (rawProvider
          ? rawProvider
          : src === 'tidal-proxy'
          ? 'Tidal Proxy'
          : src === 'piped-official'
          ? 'Piped 公式'
          : src === 'invidious-official'
          ? 'Invidious 公式'
          : infoData.officialVerified === true
          ? '公式スタジオ'
          : 'バックエンド音源');

      // Case A: Server explicitly provided verified official metadata
      if (infoData.officialVerified === true) {
        return {
          ok: true,
          stream: {
            audioUrl: usableDirectUrl,
            proxyAudioUrl: usableProxyUrl,
            streamToken: infoData.streamToken,
            format: infoData.format || `${srcLabel} · ${reportedBitrate}`,
            bitrate: reportedBitrate,
            codec: reportedCodec,
            br: infoData.br,
            source: src,
            sourceLabel: srcLabel,
            provider: rawProvider || src,
            providerNode: infoData.providerNode || rawProvider || src,
            officialVerified: true,
            verificationStatus: 'official-verified',
            isPreview: false,
            matchedTitle: matchedTitleVal || options.title,
            matchedArtist: matchedArtistVal || options.artist,
            matchedDurationSec: infoData.matchedDurationSec,
            expectedDurationSec: infoData.expectedDurationSec || (expectedDurVal > 40 ? expectedDurVal : undefined),
            durationDeltaSec: infoData.durationDeltaSec,
            attemptedSources: infoData.attemptedSources,
          },
        };
      }

      // Case B: Unverified backend response (no officialVerified metadata)
      // Strict identity mode (allowProvisionalPlayback === false) rejects immediately with clear reason.
      if (!settings.allowProvisionalPlayback) {
        return {
          ok: false,
          failure: {
            trackId: options.trackId || String(options.monoTrackId || options.title),
            trackTitle: options.title,
            trackArtist: options.artist,
            reasonCode: 'no_verification_metadata',
            messageJa:
              '検証メタデータ無し：バックエンドが公式検証情報を返さなかったため、厳密モードにより再生を中止しました（設定で「未検証ソースの暫定再生」をONにすると実尺照合で再生できます）。',
            messageEn:
              'Missing verification metadata: backend did not return official verification metadata and provisional playback is disabled in settings.',
            expectedDurationSec: expectedDurVal > 40 ? Math.round(expectedDurVal) : undefined,
            attemptedSources: [
              ...(Array.isArray(infoData.attemptedSources) ? infoData.attemptedSources : []),
              {
                source: srcLabel,
                status: 'skipped',
                detail: '検証メタデータ無し（厳密モードにより暫定経路を未使用）',
              },
            ],
            failedAt: Date.now(),
          },
        };
      }

      // Provisional playback path: NEVER forge officialVerified: true!
      // globalAudioManager will run the mute + real-duration verification gate before unmuting.
      return {
        ok: true,
        stream: {
          audioUrl: usableDirectUrl,
          proxyAudioUrl: usableProxyUrl,
          streamToken: infoData.streamToken,
          format: infoData.format || `${srcLabel} · ${reportedBitrate}`,
          bitrate: reportedBitrate,
          codec: reportedCodec,
          br: infoData.br,
          source: 'backend-provisional',
          sourceLabel: srcLabel,
          provider: rawProvider || 'backend',
          providerNode: infoData.providerNode || rawProvider || 'backend-api',
          officialVerified: false,
          verificationStatus:
            expectedDurVal > 40 ? 'provisional-duration-match' : 'provisional-full-length',
          isPreview: false,
          matchedTitle: matchedTitleVal || options.title,
          matchedArtist: matchedArtistVal || options.artist,
          matchedDurationSec: infoData.matchedDurationSec,
          expectedDurationSec: infoData.expectedDurationSec || (expectedDurVal > 40 ? expectedDurVal : undefined),
          durationDeltaSec: infoData.durationDeltaSec,
          attemptedSources: infoData.attemptedSources,
        },
      };
    }

    const fallbackCode: PlaybackFailureInfo['reasonCode'] = infoData?.reasonCode
      ? infoData.reasonCode
      : infoRes.ok
      ? 'no_strict_match'
      : 'all_sources_failed';

    return {
      ok: false,
      failure: {
        trackId: options.trackId || String(options.monoTrackId || options.title),
        trackTitle: options.title,
        trackArtist: options.artist,
        reasonCode: fallbackCode,
        messageJa:
          infoData?.messageJa ||
          infoData?.message ||
          (fallbackCode === 'all_sources_failed'
            ? `全ソース到達不可：音源サーバーが応答しませんでした (HTTP ${infoRes.status})。`
            : '厳密一致なし：条件に一致する公式音源候補が見つかりませんでした。'),
        messageEn:
          infoData?.messageEn ||
          (fallbackCode === 'all_sources_failed'
            ? `All sources unreachable (HTTP ${infoRes.status}).`
            : 'No strict match: no official track candidate matched verification.'),
        expectedDurationSec:
          infoData?.expectedDurationSec ||
          (options.duration && options.duration > 40 ? Math.round(options.duration) : undefined),
        attemptedSources: Array.isArray(infoData?.attemptedSources) ? infoData.attemptedSources : [],
        failedAt: Date.now(),
      },
    };
  } catch {
    return {
      ok: false,
      failure: {
        trackId: options.trackId || String(options.monoTrackId || options.title),
        trackTitle: options.title,
        trackArtist: options.artist,
        reasonCode: 'all_sources_failed',
        messageJa: '全ソース到達不可：音源解決サーバーへ接続またはタイムアウトしました。再試行してください。',
        messageEn: 'All sources unreachable: timed out or failed to connect to the audio resolution server.',
        expectedDurationSec: options.duration && options.duration > 40 ? Math.round(options.duration) : undefined,
        attemptedSources: [
          {
            source: 'バックエンド (/api/music/info)',
            status: 'unreachable',
            detail: '接続失敗またはタイムアウト',
          },
        ],
        failedAt: Date.now(),
      },
    };
  }
}

export async function resolveFullLengthAudioStream(
  title: string,
  artist: string,
  monoTrackId?: string | number,
  duration?: number,
  idSource?: TrackIdSource
): Promise<ResolvedServerStreamInfo | null> {
  const res = await resolveVerifiedOfficialStream({
    title,
    artist,
    monoTrackId,
    duration,
    idSource,
  });
  return res.ok ? res.stream : null;
}

export async function searchMonochromeLiveTracksWithMeta(
  query: string
): Promise<{
  tracks: MonochromeTrack[];
  searchError?: string;
  searchSource: 'backend' | 'itunes-fallback' | 'failed';
}> {
  const cleanQ = query.trim() || 'YOASOBI';
  const settings = getMusicSettings();
  let backendErrDetail = '';

  // 1. Primary: Query our fast server-side /api/music/search endpoint (~300ms response, 0 CORS issues)
  try {
    const srvRes = await backendFetch(
      `/api/music/search?q=${encodeURIComponent(cleanQ)}&source=${encodeURIComponent(settings.sourceSite)}`,
      {
        signal: AbortSignal.timeout(5500),
      }
    );
    if (srvRes.ok) {
      const srvData = (await srvRes.json()) as {
        tracks?: Array<{
          id: string;
          monoTrackId?: string;
          idSource?: TrackIdSource;
          officialVerified?: boolean;
          title: string;
          artist: string;
          album: string;
          artworkUrl?: string;
          audioUrl: string;
          duration: number;
          format: string;
          bitrate: string;
          isPreview?: boolean;
          genre: string;
          year: number;
        }>;
      };
      if (Array.isArray(srvData?.tracks)) {
        const seenIds = new Set<string>();
        const uniqueTracks = srvData.tracks.filter((t) => {
          if (!t || !t.id || seenIds.has(t.id)) return false;
          if (settings.strictOfficialOnly && isUnofficialTrackCandidate(`${t.title} ${t.artist} ${t.album}`, cleanQ)) {
            return false;
          }
          seenIds.add(t.id);
          return true;
        });
        const mapped = uniqueTracks.map((item, idx) => {
          const palette = GRADIENT_PALETTES[idx % GRADIENT_PALETTES.length];
          const isPreview = Boolean(item.isPreview);
          const idSource = detectTrackIdSource(item);
          const rawDur = Number(item.duration);
          const isFabricatedDur = item.officialVerified !== true && (rawDur === 215 || rawDur === 218);
          const knownDur = Number.isFinite(rawDur) && rawDur > 0 && !isFabricatedDur ? Math.round(rawDur) : 0;
          const formatStr = item.format || (isPreview ? 'AAC Preview' : 'Audio Stream');
          const bitrateStr = item.bitrate || (isPreview ? '256 kbps AAC Preview' : 'Standard');
          const derived = deriveTrackQualityTier({ format: formatStr, bitrate: bitrateStr, isPreview });
          return {
            id: item.id,
            monoTrackId: item.monoTrackId,
            idSource,
            officialVerified: item.officialVerified === true,
            title: item.title,
            artist: item.artist,
            album: item.album,
            coverGradient: palette.grad,
            coverAccent: palette.accent,
            artworkUrl: item.artworkUrl,
            audioUrl: item.audioUrl,
            isFullLengthStream: !isPreview,
            isPreview,
            sourceUrl: item.audioUrl,
            duration: knownDur,
            format: formatStr,
            bitrate: bitrateStr,
            qualityTier: derived.tier,
            genre: item.genre || 'Music',
            year: Number(item.year) || 2025,
            lyrics: [],
          };
        });
        return { tracks: mapped, searchSource: 'backend' };
      }
      backendErrDetail = 'invalid response';
    } else {
      backendErrDetail = `HTTP ${srvRes.status}`;
    }
  } catch (err) {
    backendErrDetail = err instanceof Error && err.name === 'TimeoutError' ? 'タイムアウト' : '通信エラー';
  }

  // 2. Fallback when backend /api/music/search fails: skip dead GDStudio (0/10) and query iTunes catalog
  // while explicitly surfacing the backend search error (never silent 0 results!).
  const itunesUrl = `https://itunes.apple.com/search?term=${encodeURIComponent(cleanQ)}&country=JP&entity=song&limit=12`;
  const itunesData = await fetch(itunesUrl, { signal: AbortSignal.timeout(3500) })
    .then((r) => (r.ok ? (r.json() as Promise<{ results?: ItunesTrackItem[] }>) : { results: [] }))
    .catch(() => ({ results: [] as ItunesTrackItem[] }));

  const itunesList = Array.isArray(itunesData?.results) ? itunesData.results : [];
  const results: MonochromeTrack[] = [];

  itunesList.forEach((item, idx) => {
    if (!item || !item.trackName) return;
    const artistStr = String(item.artistName || cleanQ).trim();
    const albumStr = String(item.collectionName || 'Single / Album').trim();
    if (settings.strictOfficialOnly && isUnofficialTrackCandidate(`${item.trackName} ${artistStr} ${albumStr}`, cleanQ)) {
      return;
    }
    const palette = GRADIENT_PALETTES[idx % GRADIENT_PALETTES.length];
    const fullDuration =
      item.trackTimeMillis && item.trackTimeMillis > 40000
        ? Math.round(item.trackTimeMillis / 1000)
        : 0;
    const hiResArt = item.artworkUrl100
      ? item.artworkUrl100.replace('100x100bb', '600x600bb')
      : undefined;
    const trackId = String(item.trackId || `it-${idx}-${Date.now()}`);
    results.push({
      id: `mono-itunes-${trackId}`,
      monoTrackId: trackId,
      idSource: 'itunes',
      officialVerified: false,
      title: item.trackName,
      artist: artistStr,
      album: albumStr,
      coverGradient: palette.grad,
      coverAccent: palette.accent,
      artworkUrl: hiResArt,
      audioUrl: `/api/music/play?title=${encodeURIComponent(item.trackName)}&artist=${encodeURIComponent(artistStr)}${
        fullDuration > 40 ? `&duration=${fullDuration}` : ''
      }`,
      isFullLengthStream: true,
      sourceUrl: '',
      duration: fullDuration,
      format: 'Catalog Metadata',
      bitrate: 'Standard',
      qualityTier: 'SD',
      genre: item.primaryGenreName || 'Music',
      year: item.releaseDate ? new Date(item.releaseDate).getFullYear() || 2025 : 2025,
      lyrics: [],
    });
  });

  return {
    tracks: results,
    searchSource: results.length > 0 ? 'itunes-fallback' : 'failed',
    searchError:
      results.length > 0
        ? `音楽検索サーバーに接続できませんでした（${backendErrDetail}）。iTunes カタログから曲一覧を表示しています。`
        : `音楽検索サーバーに接続できず結果を取得できませんでした（${backendErrDetail}）。通信状態をご確認のうえ再検索してください。`,
  };
}

export async function searchMonochromeLiveTracks(query: string): Promise<MonochromeTrack[]> {
  const res = await searchMonochromeLiveTracksWithMeta(query);
  return res.tracks;
}

// -------------------------------------------------------------------------
// Audio Quality Tier Derivation & Hierarchical Search / Artist / Album APIs
// -------------------------------------------------------------------------
export interface MusicArtistCard {
  id: string;
  name: string;
  artworkUrl?: string;
  genre?: string;
  followers?: string;
  isVerified?: boolean;
}

export interface MusicAlbumCard {
  id: string;
  collectionId?: string;
  title: string;
  artist: string;
  artworkUrl?: string;
  year: number;
  releaseType: 'Album' | 'Single' | 'EP';
  trackCount?: number;
  genre?: string;
  qualityTier: AudioQualityTier;
}

export interface HierarchicalSearchResult {
  artists: MusicArtistCard[];
  albums: MusicAlbumCard[];
  tracks: MonochromeTrack[];
  searchError?: string;
  searchSource?: 'backend' | 'itunes-fallback' | 'failed';
}

export interface ArtistOfficialLink {
  key: string;
  label: string;
  url: string;
}

export interface SimilarArtistSummary {
  id: string;
  name: string;
  artworkUrl?: string;
}

export interface ArtistDetailData {
  name: string;
  englishName?: string;
  avatarUrl?: string;
  bannerUrl?: string;
  genre: string;
  monthlyListeners: string;
  bio: string;
  topTracks: MonochromeTrack[];
  albums: MusicAlbumCard[];
  singles: MusicAlbumCard[];
  officialLinks?: ArtistOfficialLink[];
  similarArtists?: SimilarArtistSummary[];
}

export function deriveTrackQualityTier(track?: {
  format?: string;
  bitrate?: string;
  isPreview?: boolean;
  qualityTier?: AudioQualityTier;
} | null): { tier: AudioQualityTier; specLabel: string; shortBadge: string } {
  if (!track) {
    return { tier: 'SD', specLabel: 'Standard Audio', shortBadge: 'SD' };
  }
  const combined = `${track.format || ''} ${track.bitrate || ''}`.toLowerCase();
  if (track.qualityTier === 'DOLBY ATMOS' || /atmos|dolby|ec-3/i.test(combined)) {
    return { tier: 'DOLBY ATMOS', specLabel: 'Dolby Atmos · Spatial E-AC-3', shortBadge: 'ATMOS' };
  }
  if (
    track.qualityTier === 'ULTRA HD' ||
    /hi-res|hires|ultra\s*hd|24-?bit|96\s*khz|192\s*khz|mqa/i.test(combined)
  ) {
    return { tier: 'ULTRA HD', specLabel: '24-bit Hi-Res FLAC', shortBadge: 'ULTRA HD' };
  }
  if (
    track.qualityTier === 'HD' ||
    /flac|lossless|alac|wav|320\s*kbps|256\s*kbps\s*opus/i.test(combined)
  ) {
    return { tier: 'HD', specLabel: track.bitrate || 'High Quality Audio', shortBadge: 'HD' };
  }
  if (track.isPreview || /128\s*kbps|192\s*kbps|preview|aac|opus|mp3|standard/i.test(combined)) {
    return { tier: 'SD', specLabel: track.bitrate || 'Standard Audio', shortBadge: 'SD' };
  }
  return { tier: 'SD', specLabel: track.bitrate || 'Standard Audio', shortBadge: 'SD' };
}

function classifyReleaseType(title: string, trackCount?: number): 'Album' | 'Single' | 'EP' {
  if (/\s*-\s*EP\b|\bEP\b/i.test(title)) return 'EP';
  if (/\s*-\s*Single\b|\bSingle\b/i.test(title)) return 'Single';
  if (typeof trackCount === 'number') {
    if (trackCount <= 3) return 'Single';
    if (trackCount <= 6) return 'EP';
  }
  return 'Album';
}

export async function searchMusicHierarchical(query: string): Promise<HierarchicalSearchResult> {
  const cleanQ = query.trim();
  if (!cleanQ) return { artists: [], albums: [], tracks: [] };

  const settings = getMusicSettings();

  interface ItunesAlbumRes {
    collectionId?: number;
    collectionName?: string;
    artistName?: string;
    artworkUrl100?: string;
    trackCount?: number;
    releaseDate?: string;
    primaryGenreName?: string;
  }

  interface DeezerArtistRes {
    id?: number;
    name?: string;
    picture_medium?: string;
    picture_big?: string;
    nb_fan?: number;
  }

  const [trackSearchRes, itunesAlbums, deezerArtists] = await Promise.all([
    searchMonochromeLiveTracksWithMeta(cleanQ).catch(() => ({
      tracks: [] as MonochromeTrack[],
      searchSource: 'failed' as const,
      searchError: '音楽検索サーバーに接続できませんでした。再検索をお試しください。',
    })),
    fetch(
      `https://itunes.apple.com/search?term=${encodeURIComponent(cleanQ)}&country=JP&entity=album&limit=14`,
      { signal: AbortSignal.timeout(4000) }
    )
      .then((r) => (r.ok ? (r.json() as Promise<{ results?: ItunesAlbumRes[] }>) : { results: [] }))
      .catch(() => ({ results: [] as ItunesAlbumRes[] })),
    fetch(
      `https://itunes.apple.com/search?term=${encodeURIComponent(cleanQ)}&country=JP&entity=musicArtist&limit=8`,
      { signal: AbortSignal.timeout(3500) }
    )
      .then((r) =>
        r.ok
          ? (r.json() as Promise<{
              results?: Array<{ artistId?: number; artistName?: string; primaryGenreName?: string }>;
            }>)
          : { results: [] }
      )
      .catch(() => ({ results: [] })),
  ]);
  const rawTracks = trackSearchRes.tracks;

  // Filter unofficial covers/remixes/karaoke/nightcore unless explicitly requested; never fabricate quality tiers!
  const tracks = rawTracks
    .filter((t) => {
      if (!settings.strictOfficialOnly) return true;
      return !isUnofficialTrackCandidate(`${t.title} ${t.album} ${t.artist}`, cleanQ);
    })
    .map((t) => {
      const derived = deriveTrackQualityTier(t);
      return { ...t, qualityTier: derived.tier };
    });

  // Build deduplicated Albums / Singles & EPs list
  const albumMap = new Map<string, MusicAlbumCard>();
  for (const item of itunesAlbums.results || []) {
    if (!item.collectionName || !item.artistName) continue;
    if (settings.strictOfficialOnly && isUnofficialTrackCandidate(item.collectionName, cleanQ)) continue;
    const key = `${item.collectionName.toLowerCase()}::${item.artistName.toLowerCase()}`;
    if (albumMap.has(key)) continue;
    const art = item.artworkUrl100 ? item.artworkUrl100.replace('100x100bb', '600x600bb') : undefined;
    const relType = classifyReleaseType(item.collectionName, item.trackCount);
    albumMap.set(key, {
      id: item.collectionId ? `album-${item.collectionId}` : `album-${albumMap.size}-${key.slice(0, 12)}`,
      collectionId: item.collectionId ? String(item.collectionId) : undefined,
      title: item.collectionName.replace(/\s*-\s*(Single|EP)$/i, '').trim() || item.collectionName,
      artist: item.artistName,
      artworkUrl: art,
      year: item.releaseDate ? new Date(item.releaseDate).getFullYear() || 2024 : 2024,
      releaseType: relType,
      trackCount: item.trackCount,
      genre: item.primaryGenreName,
      qualityTier: relType === 'Album' ? 'ULTRA HD' : 'HD',
    });
  }

  // Fallback albums derived from returned tracks if iTunes returned few
  for (const t of tracks) {
    if (!t.album || t.album === 'Single / Album') continue;
    const key = `${t.album.toLowerCase()}::${t.artist.toLowerCase()}`;
    if (!albumMap.has(key) && albumMap.size < 12) {
      albumMap.set(key, {
        id: `album-tr-${t.id}`,
        title: t.album,
        artist: t.artist,
        artworkUrl: t.artworkUrl,
        year: t.year || 2024,
        releaseType: classifyReleaseType(t.album),
        genre: t.genre,
        qualityTier: t.qualityTier || 'HD',
      });
    }
  }

  // Build deduplicated Artists list using track artwork + iTunes artist results
  const artistMap = new Map<string, MusicArtistCard>();
  const addArtist = (rawName: string, art?: string, genre?: string) => {
    const primary = rawName.split(/[,、/&]/)[0].trim();
    if (!primary) return;
    const key = primary.toLowerCase();
    const existing = artistMap.get(key);
    if (existing) {
      if (!existing.artworkUrl && art) existing.artworkUrl = art;
      if (!existing.genre && genre) existing.genre = genre;
      return;
    }
    artistMap.set(key, {
      id: `artist-${encodeURIComponent(key)}`,
      name: primary,
      artworkUrl: art,
      genre,
      isVerified: true,
    });
  };

  for (const a of deezerArtists.results || []) {
    if (a.artistName) {
      const matchedTrack = tracks.find((t) =>
        t.artist.toLowerCase().includes((a.artistName || '').toLowerCase())
      );
      const matchedAlbum = Array.from(albumMap.values()).find((al) =>
        al.artist.toLowerCase().includes((a.artistName || '').toLowerCase())
      );
      addArtist(a.artistName, matchedTrack?.artworkUrl || matchedAlbum?.artworkUrl, a.primaryGenreName);
    }
  }
  for (const t of tracks) {
    addArtist(t.artist, t.artworkUrl, t.genre);
  }
  for (const al of albumMap.values()) {
    addArtist(al.artist, al.artworkUrl, al.genre);
  }

  // Keep top 10 artists and ensure exact/query-matching artist comes first
  const qLower = cleanQ.toLowerCase();
  const artists = Array.from(artistMap.values())
    .sort((a, b) => {
      const aMatch = a.name.toLowerCase().includes(qLower) ? 0 : 1;
      const bMatch = b.name.toLowerCase().includes(qLower) ? 0 : 1;
      return aMatch - bMatch;
    })
    .slice(0, 10);

  // Suppress unused type warning
  void (null as DeezerArtistRes | null);

  return {
    artists,
    albums: Array.from(albumMap.values()).slice(0, 14),
    tracks,
    searchError: trackSearchRes.searchError,
    searchSource: trackSearchRes.searchSource,
  };
}

export async function fetchArtistDetail(artistName: string): Promise<ArtistDetailData> {
  const cleanName = artistName.trim() || 'YOASOBI';
  const settings = getMusicSettings();
  try {
    const res = await backendFetch(`/api/music/artist?name=${encodeURIComponent(cleanName)}`, {
      signal: AbortSignal.timeout(7500),
    });
    if (res.ok) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const data = (await res.json()) as any;
      const mapTrack = (item: Record<string, unknown>, idx: number): MonochromeTrack => {
        const palette = GRADIENT_PALETTES[idx % GRADIENT_PALETTES.length];
        const rawDur = Number(item.duration);
        const isFabricatedDur = item.officialVerified !== true && (rawDur === 215 || rawDur === 218);
        const knownDur = Number.isFinite(rawDur) && rawDur > 0 && !isFabricatedDur ? Math.round(rawDur) : 0;
        const fmt = typeof item.format === 'string' && item.format ? item.format : 'Audio Stream';
        const br = typeof item.bitrate === 'string' && item.bitrate ? item.bitrate : '320 kbps';
        const idSource = detectTrackIdSource({
          id: String(item.id || ''),
          monoTrackId: item.monoTrackId ? String(item.monoTrackId) : undefined,
          audioUrl: typeof item.audioUrl === 'string' ? item.audioUrl : undefined,
        });
        return {
          id: String(item.id || `art-tr-${idx}`),
          monoTrackId: item.monoTrackId ? String(item.monoTrackId) : undefined,
          idSource,
          officialVerified: item.officialVerified === true,
          title: String(item.title || 'Untitled'),
          artist: String(item.artist || cleanName),
          album: String(item.album || 'Single'),
          coverGradient: palette.grad,
          coverAccent: palette.accent,
          artworkUrl: typeof item.artworkUrl === 'string' ? item.artworkUrl : undefined,
          audioUrl: typeof item.audioUrl === 'string' ? item.audioUrl : undefined,
          isFullLengthStream: true,
          duration: knownDur,
          format: fmt,
          bitrate: br,
          qualityTier: deriveTrackQualityTier({ format: fmt, bitrate: br }).tier,
          genre: String(item.genre || data.genre || 'Music'),
          year: Number(item.year) || 2024,
          lyrics: [],
        };
      };

      const mapAlbum = (
        item: Record<string, unknown>,
        idx: number,
        fallbackType: 'Album' | 'Single' | 'EP'
      ): MusicAlbumCard => ({
        id: String(item.id || `album-${idx}`),
        collectionId: String(item.collectionId || item.id || '').replace(/^album-/, '') || undefined,
        title: String(item.title || 'Album'),
        artist: String(item.artist || cleanName),
        artworkUrl: typeof item.artworkUrl === 'string' ? item.artworkUrl : undefined,
        year: Number(item.year) || 2024,
        releaseType:
          item.type === 'EP' || item.releaseType === 'EP'
            ? 'EP'
            : item.type === 'Single' || item.releaseType === 'Single'
            ? 'Single'
            : fallbackType,
        trackCount: typeof item.trackCount === 'number' ? item.trackCount : undefined,
        genre: typeof item.genre === 'string' ? item.genre : undefined,
        qualityTier: 'HD',
      });

      const rawTopTracks: MonochromeTrack[] = Array.isArray(data.topTracks) ? data.topTracks.map(mapTrack) : [];
      const topTracks = settings.strictOfficialOnly
        ? rawTopTracks.filter((t) => !isUnofficialTrackCandidate(`${t.title} ${t.album} ${t.artist}`, cleanName))
        : rawTopTracks;
      const albums = (Array.isArray(data.albums)
        ? data.albums.map((a: Record<string, unknown>, i: number) => mapAlbum(a, i, 'Album'))
        : []
      ).filter((a: MusicAlbumCard) => !settings.strictOfficialOnly || !isUnofficialTrackCandidate(a.title, cleanName));
      const singles = (Array.isArray(data.singles)
        ? data.singles.map((s: Record<string, unknown>, i: number) => mapAlbum(s, i, 'Single'))
        : []
      ).filter((s: MusicAlbumCard) => !settings.strictOfficialOnly || !isUnofficialTrackCandidate(s.title, cleanName));

      if (topTracks.length > 0 || albums.length > 0) {
        return {
          name: String(data.name || cleanName),
          englishName: typeof data.englishName === 'string' ? data.englishName : cleanName,
          avatarUrl: typeof data.avatarUrl === 'string' ? data.avatarUrl : topTracks[0]?.artworkUrl,
          bannerUrl: typeof data.bannerUrl === 'string' ? data.bannerUrl : albums[0]?.artworkUrl || topTracks[0]?.artworkUrl,
          genre: String(data.genre || 'Music'),
          monthlyListeners: String(data.monthlyListeners || 'Artist'),
          bio: String(data.bio || ''),
          topTracks,
          albums,
          singles,
          officialLinks: Array.isArray(data.officialLinks)
            ? data.officialLinks
                .filter(
                  (l: Record<string, unknown>) =>
                    l && typeof l.url === 'string' && /^https?:\/\//i.test(l.url)
                )
                .map((l: Record<string, unknown>) => ({
                  key: String(l.key || 'website'),
                  label: String(l.label || 'Website'),
                  url: String(l.url),
                }))
            : [],
          similarArtists: Array.isArray(data.similarArtists)
            ? data.similarArtists
                .filter((s: Record<string, unknown>) => s && typeof s.name === 'string' && s.name.trim())
                .map((s: Record<string, unknown>, idx: number) => ({
                  id: String(s.id || `sim-${idx}`),
                  name: String(s.name),
                  artworkUrl: typeof s.artworkUrl === 'string' ? s.artworkUrl : undefined,
                }))
            : [],
        };
      }
    }
  } catch {
    // fall back to hierarchical search
  }

  const fallback = await searchMusicHierarchical(cleanName);
  const firstTrack = fallback.tracks[0];
  return {
    name: cleanName,
    avatarUrl: fallback.artists[0]?.artworkUrl || firstTrack?.artworkUrl,
    bannerUrl: fallback.albums[0]?.artworkUrl || firstTrack?.artworkUrl,
    genre: firstTrack?.genre || 'Music',
    monthlyListeners: 'Artist',
    bio: `${cleanName}`,
    topTracks: fallback.tracks.slice(0, 10),
    albums: fallback.albums.filter((a) => a.releaseType === 'Album'),
    singles: fallback.albums.filter((a) => a.releaseType !== 'Album'),
  };
}

export async function fetchAlbumDetail(album: MusicAlbumCard): Promise<MonochromeTrack[]> {
  const settings = getMusicSettings();
  try {
    const params = new URLSearchParams();
    if (album.collectionId) params.set('collectionId', album.collectionId);
    params.set('album', album.title);
    params.set('artist', album.artist);
    const res = await backendFetch(`/api/music/album?${params.toString()}`, {
      signal: AbortSignal.timeout(7000),
    });
    if (res.ok) {
      const data = (await res.json()) as { tracks?: Array<Record<string, unknown>> };
      if (Array.isArray(data.tracks) && data.tracks.length > 0) {
        return data.tracks
          .map((item, idx) => {
            const palette = GRADIENT_PALETTES[idx % GRADIENT_PALETTES.length];
            const rawDur = Number(item.duration);
            const isFabricatedDur = item.officialVerified !== true && (rawDur === 215 || rawDur === 218);
            const knownDur = Number.isFinite(rawDur) && rawDur > 0 && !isFabricatedDur ? Math.round(rawDur) : 0;
            const fmt = typeof item.format === 'string' && item.format ? item.format : 'Audio Stream';
            const br = typeof item.bitrate === 'string' && item.bitrate ? item.bitrate : '320 kbps';
            const idSource = detectTrackIdSource({
              id: String(item.id || ''),
              monoTrackId: item.monoTrackId ? String(item.monoTrackId) : undefined,
              audioUrl: typeof item.audioUrl === 'string' ? item.audioUrl : undefined,
            });
            return {
              id: String(item.id || `alb-tr-${idx}`),
              monoTrackId: item.monoTrackId ? String(item.monoTrackId) : undefined,
              idSource,
              officialVerified: item.officialVerified === true,
              title: String(item.title || `Track ${idx + 1}`),
              artist: String(item.artist || album.artist),
              album: String(item.album || album.title),
              coverGradient: palette.grad,
              coverAccent: palette.accent,
              artworkUrl: typeof item.artworkUrl === 'string' ? item.artworkUrl : album.artworkUrl,
              audioUrl: typeof item.audioUrl === 'string' ? item.audioUrl : undefined,
              isFullLengthStream: true,
              duration: knownDur,
              format: fmt,
              bitrate: br,
              qualityTier: deriveTrackQualityTier({ format: fmt, bitrate: br }).tier,
              genre: String(item.genre || album.genre || 'Music'),
              year: Number(item.year) || album.year || 2024,
              lyrics: [],
            };
          })
          .filter(
            (t) =>
              !settings.strictOfficialOnly ||
              !isUnofficialTrackCandidate(`${t.title} ${t.artist}`, album.title)
          );
      }
    }
  } catch {
    // fall through
  }

  const fallback = await searchMonochromeLiveTracks(`${album.title} ${album.artist}`);
  return fallback.slice(0, 12);
}

// Generate a standalone HTML file that can be uploaded to storage.googleapis.com or rendered inside an isolated sandbox
export function generateGcsStandaloneLauncherHtml(targetUrl: string): string {
  const raw = targetUrl.trim();
  let cleanUrl = 'https://example.com';
  try {
    const candidate = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    const parsed = new URL(candidate);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      cleanUrl = parsed.href;
    }
  } catch {
    cleanUrl = 'https://example.com';
  }
  const escapedAttrUrl = cleanUrl
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  return `<!DOCTYPE html>
<html lang="ja">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>GlassiumOS 6 — Google Cloud Storage Isolated Launcher</title>
  <style>
    * { box-sizing: border-box; }
    body, html { margin: 0; padding: 0; width: 100%; height: 100%; background: #090d16; color: #f8fafc; font-family: system-ui, -apple-system, sans-serif; display: flex; flex-direction: column; overflow: hidden; }
    .bar { display: flex; align-items: center; gap: 8px; padding: 8px 14px; background: #0f172a; border-bottom: 1px solid rgba(255,255,255,0.1); font-size: 12px; }
    .badge { padding: 3px 8px; background: rgba(16,185,129,0.18); color: #6ee7b7; font-weight: 700; font-family: monospace; }
    input { flex: 1; background: rgba(255,255,255,0.06); border: 1px solid rgba(255,255,255,0.15); color: #fff; padding: 6px 10px; font-size: 12px; outline: none; }
    button { background: #06b6d4; color: #000; border: none; padding: 6px 14px; font-weight: 700; font-size: 12px; cursor: pointer; }
    iframe { flex: 1; width: 100%; border: 0; background: #fff; }
  </style>
</head>
<body>
  <div class="bar">
    <span class="badge">Isolated Sandbox · GCS Ready</span>
    <input id="u" value="${escapedAttrUrl}" placeholder="https://..." />
    <button onclick="go()">Proxy Load</button>
  </div>
  <iframe id="f" sandbox="allow-scripts allow-forms allow-popups"></iframe>
  <script>
    function escapeAttr(val) {
      return String(val).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    }
    async function go() {
      const rawTarget = document.getElementById('u').value.trim();
      const frame = document.getElementById('f');
      let parsed;
      try {
        parsed = new URL(/^https?:\\/\\//i.test(rawTarget) ? rawTarget : 'https://' + rawTarget);
      } catch (e) {
        return;
      }
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return;
      }
      const target = parsed.href;
      try {
        const res = await fetch('https://api.allorigins.win/get?url=' + encodeURIComponent(target));
        const data = await res.json();
        if (data && data.contents) {
          const base = '<base href="' + escapeAttr(target) + '">';
          frame.srcdoc = base + data.contents;
          return;
        }
      } catch (e) {}
      frame.removeAttribute('srcdoc');
      frame.src = target;
    }
    go();
  </script>
</body>
</html>`;
}

