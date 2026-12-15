// -------------------------------------------------------------------------
// GlassiumOS 5 u5 — Centralized Backend Connector, Startup Wakeup & Diagnostics
// Manages the backend base URL via VITE_BACKEND_URL (default:
// https://backend-fnys.onrender.com) and optional custom server override in Settings.
// -------------------------------------------------------------------------

const BACKEND_URL_STORAGE_KEY = 'glassium_koyeb_backend_url';
const OBSOLETE_BACKEND_URLS = ['https://glassiumos-backend-2.onrender.com'];
export const FALLBACK_BACKEND_URL = 'https://backend-fnys.onrender.com';

export function isValidBackendUrl(rawUrl: string): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol === 'https:') return true;
    if (
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function getEnvBackendUrl(): string {
  try {
    const envUrl = (import.meta as unknown as { env?: Record<string, string> }).env
      ?.VITE_BACKEND_URL;
    if (envUrl && isValidBackendUrl(envUrl)) {
      return envUrl.trim().replace(/\/+$/, '');
    }
  } catch {
    // ignore env access errors
  }
  return FALLBACK_BACKEND_URL;
}

export const DEFAULT_BACKEND_URL = getEnvBackendUrl();

export type BackendErrorCategory =
  | 'none'
  | 'cold_start'
  | 'cors'
  | 'not_found'
  | 'timeout'
  | 'http_error'
  | 'network';

export interface BackendDiagnosticResult {
  ok: boolean;
  url: string;
  healthUrl: string;
  statusCode: number;
  latencyMs: number;
  errorType: BackendErrorCategory;
  titleJa: string;
  titleEn: string;
  detailJa: string;
  detailEn: string;
  engines: string[];
}

export interface BackendConnectionState {
  status: 'waking' | 'connected' | 'standby';
  url: string;
  engines: string[];
  latencyMs: number;
  lastChecked: number;
  lastDiagnostic?: BackendDiagnosticResult;
}

const DEFAULT_ENGINES = [
  'ultraviolet',
  'scramjet',
  'wisp',
  'music',
  'entertainment',
  'ai',
  'roblox',
];

let currentConnectionState: BackendConnectionState = {
  status: 'waking',
  url: DEFAULT_BACKEND_URL,
  engines: DEFAULT_ENGINES,
  latencyMs: 0,
  lastChecked: 0,
};

function emitBackendStatus(state: BackendConnectionState): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(new CustomEvent('glassium-backend-status', { detail: state }));
  } catch {
    // ignore event dispatch errors
  }
}

export function getBackendConnectionState(): BackendConnectionState {
  return currentConnectionState;
}

function isObsoleteDefaultUrl(url: string): boolean {
  const cleaned = url.trim().replace(/\/+$/, '').toLowerCase();
  return OBSOLETE_BACKEND_URLS.some((oldUrl) => cleaned === oldUrl);
}

export function getBackendBaseUrl(): string {
  const envDefault = getEnvBackendUrl();
  if (typeof window === 'undefined') return envDefault;
  try {
    const saved = localStorage.getItem(BACKEND_URL_STORAGE_KEY);
    if (saved) {
      if (isObsoleteDefaultUrl(saved)) {
        localStorage.setItem(BACKEND_URL_STORAGE_KEY, envDefault);
        return envDefault;
      }
      if (isValidBackendUrl(saved)) {
        return saved.trim().replace(/\/+$/, '');
      }
    }
  } catch {
    // ignore storage errors
  }
  return envDefault;
}

export function getBackendWsBaseUrl(): string {
  const base = getBackendBaseUrl();
  if (base.startsWith('https://')) return `wss://${base.slice('https://'.length)}`;
  if (base.startsWith('http://')) return `ws://${base.slice('http://'.length)}`;
  return base;
}

export function setBackendBaseUrl(url: string): void {
  if (typeof window === 'undefined') return;
  const candidate = (url || '').trim();
  const envDefault = getEnvBackendUrl();
  const cleaned = (isValidBackendUrl(candidate) ? candidate : envDefault).replace(/\/+$/, '');
  try {
    localStorage.setItem(BACKEND_URL_STORAGE_KEY, cleaned);
    window.dispatchEvent(
      new CustomEvent('glassium-backend-url-changed', { detail: { url: cleaned } })
    );
  } catch {
    // ignore
  }
}

export function isStaticHostWithoutBackend(): boolean {
  if (typeof window === 'undefined') return false;
  if (hasIntegratedLocalServer()) return false;
  return currentConnectionState.status !== 'connected';
}

export function hasIntegratedLocalServer(): boolean {
  if (typeof window === 'undefined') return true;
  const host = window.location.hostname.toLowerCase();
  if (
    host.endsWith('.github.io') ||
    host.includes('script.google.com') ||
    host.includes('googleusercontent.com') ||
    host.endsWith('.dpdns.org') ||
    host.endsWith('.pages.dev') ||
    host.endsWith('.netlify.app') ||
    host.endsWith('.vercel.app') ||
    host.endsWith('.web.app') ||
    host.endsWith('.firebaseapp.com')
  ) {
    return false;
  }
  return true;
}

/**
 * Resolves a relative server path like `/api/music/play?...`, `/api/proxy?...`,
 * `/health`, or `/wisp/` to the active Backend Server full URL on external/custom domain hosts.
 */
export function resolveBackendUrl(pathOrUrl: string): string {
  if (!pathOrUrl) return pathOrUrl;
  if (/^https?:\/\//i.test(pathOrUrl) || /^wss?:\/\//i.test(pathOrUrl)) {
    return pathOrUrl;
  }
  const normalized = pathOrUrl.startsWith('./')
    ? pathOrUrl.slice(1)
    : pathOrUrl.startsWith('/')
    ? pathOrUrl
    : `/${pathOrUrl}`;

  if (
    hasIntegratedLocalServer() &&
    (normalized === '/health' ||
      normalized.startsWith('/api/') ||
      normalized.startsWith('/uv/service/') ||
      normalized.startsWith('/scramjet/') ||
      normalized.startsWith('/wisp') ||
      normalized.startsWith('/bare'))
  ) {
    return normalized;
  }

  const base = getBackendBaseUrl();
  if (!base) return pathOrUrl;

  if (
    normalized === '/health' ||
    normalized.startsWith('/api/') ||
    normalized.startsWith('/wisp') ||
    normalized.startsWith('/bare')
  ) {
    if (normalized.startsWith('/wisp')) {
      return `${getBackendWsBaseUrl()}${normalized}`;
    }
    return `${base}${normalized}`;
  }
  return pathOrUrl;
}

// Keep a reference to the native browser fetch before any patching
const nativeFetch: typeof fetch =
  typeof window !== 'undefined' && typeof window.fetch === 'function'
    ? window.fetch.bind(window)
    : fetch;

/**
 * Classifies network/fetch errors and HTTP status codes into actionable diagnostics
 * (Render sleep / cold start, CORS block, 404 Not Found, Timeout, etc.).
 */
export async function diagnoseBackendUrl(customUrl?: string): Promise<BackendDiagnosticResult> {
  const useLocal = !customUrl && hasIntegratedLocalServer();
  const base = customUrl
    ? customUrl.trim().replace(/\/+$/, '')
    : useLocal && typeof window !== 'undefined'
    ? window.location.origin
    : getBackendBaseUrl();

  let healthUrl = useLocal ? '/health' : `${base}/health`;
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();

  try {
    let res = await nativeFetch(healthUrl, {
      method: 'GET',
      mode: useLocal ? 'same-origin' : 'cors',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(useLocal ? 6000 : 25000),
    });

    // Backward compatibility: fallback once to /api/health if /health returns 404
    if (res.status === 404) {
      const legacyUrl = useLocal ? '/api/health' : `${base}/api/health`;
      const legacyRes = await nativeFetch(legacyUrl, {
        method: 'GET',
        mode: useLocal ? 'same-origin' : 'cors',
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(useLocal ? 6000 : 12000),
      }).catch(() => null);
      if (legacyRes && legacyRes.ok) {
        res = legacyRes;
        healthUrl = legacyUrl;
      }
    }

    const latencyMs = Math.max(
      1,
      Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0)
    );

    if (res.ok) {
      const data = await res.json().catch(() => ({}));
      const engines = Array.isArray(data.engines)
        ? data.engines
        : Array.isArray(data.capabilities)
        ? data.capabilities
        : DEFAULT_ENGINES;

      const isColdWake = !useLocal && latencyMs > 3200;
      return {
        ok: true,
        url: base,
        healthUrl,
        statusCode: res.status,
        latencyMs,
        errorType: 'none',
        titleJa: isColdWake
          ? `オンライン (Render スリープ復帰: ${(latencyMs / 1000).toFixed(1)}秒)`
          : `オンライン (${latencyMs}ms)`,
        titleEn: isColdWake
          ? `Online (Woke from Render sleep in ${(latencyMs / 1000).toFixed(1)}s)`
          : `Online (${latencyMs}ms)`,
        detailJa: `稼働エンジン: ${engines.join(', ')}`,
        detailEn: `Active engines: ${engines.join(', ')}`,
        engines,
      };
    }

    if (res.status === 404) {
      return {
        ok: false,
        url: base,
        healthUrl,
        statusCode: 404,
        latencyMs,
        errorType: 'not_found',
        titleJa: '404 Not Found (/health が見つかりません)',
        titleEn: '404 Not Found (/health endpoint missing)',
        detailJa:
          'サーバーは応答していますが、古い server.js がデプロイされているか URL パスが誤っています。最新の server.js をデプロイしてください。',
        detailEn:
          'Server responded with 404. Ensure the latest backend server.js is deployed at this URL.',
        engines: [],
      };
    }

    if (res.status === 502 || res.status === 503 || res.status === 504) {
      return {
        ok: false,
        url: base,
        healthUrl,
        statusCode: res.status,
        latencyMs,
        errorType: 'cold_start',
        titleJa: `スリープ起動中 (HTTP ${res.status})`,
        titleEn: `Waking from sleep (HTTP ${res.status})`,
        detailJa:
          'Renderサーバーがスリープから起動中です。15〜30秒待ってから再試行してください。',
        detailEn:
          'Render instance is waking up from sleep. Retry in 15-30 seconds.',
        engines: [],
      };
    }

    return {
      ok: false,
      url: base,
      healthUrl,
      statusCode: res.status,
      latencyMs,
      errorType: 'http_error',
      titleJa: `サーバーエラー (HTTP ${res.status})`,
      titleEn: `Server Error (HTTP ${res.status})`,
      detailJa: `バックエンド ${healthUrl} がステータス ${res.status} を返しました。`,
      detailEn: `Backend ${healthUrl} returned HTTP ${res.status}.`,
      engines: [],
    };
  } catch (err: unknown) {
    const latencyMs = Math.max(
      1,
      Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0)
    );
    const errName = err instanceof Error ? err.name : '';
    const errMsg = err instanceof Error ? err.message : String(err || '');
    const lower = errMsg.toLowerCase();

    if (
      errName === 'TimeoutError' ||
      errName === 'AbortError' ||
      lower.includes('timed out') ||
      lower.includes('timeout')
    ) {
      return {
        ok: false,
        url: base,
        healthUrl,
        statusCode: 0,
        latencyMs,
        errorType: 'cold_start',
        titleJa: `スリープ起動中 / タイムアウト (${Math.round(latencyMs / 1000)}s)`,
        titleEn: `Waking from sleep / Timeout (${Math.round(latencyMs / 1000)}s)`,
        detailJa:
          'Render インスタンスがスリープから起動中です。少し待ってから再接続すると接続できます。',
        detailEn:
          'Render instance is waking up from sleep. Retry in a few seconds.',
        engines: [],
      };
    }

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return {
        ok: false,
        url: base,
        healthUrl,
        statusCode: 0,
        latencyMs,
        errorType: 'network',
        titleJa: 'オフライン / ネットワーク未接続',
        titleEn: 'Offline / Network Unavailable',
        detailJa: 'インターネット接続を確認してから再試行してください。',
        detailEn: 'Check your internet connection and try again.',
        engines: [],
      };
    }

    if (
      lower.includes('failed to fetch') ||
      lower.includes('networkerror') ||
      lower.includes('load failed') ||
      errName === 'TypeError'
    ) {
      return {
        ok: false,
        url: base,
        healthUrl,
        statusCode: 0,
        latencyMs,
        errorType: 'cors',
        titleJa: 'スリープ起動中またはCORS応答待機 (Failed to fetch)',
        titleEn: 'Waking from sleep or CORS Unavailable',
        detailJa: `対象URL (${base}) がスリープ起動中、または CORS ポリシーにより待機状態です。`,
        detailEn: `Backend ${base} is waking from sleep or blocked by CORS policy.`,
        engines: [],
      };
    }

    return {
      ok: false,
      url: base,
      healthUrl,
      statusCode: 0,
      latencyMs,
      errorType: 'network',
      titleJa: `通信エラー (${errMsg || 'Unknown'})`,
      titleEn: `Network Error (${errMsg || 'Unknown'})`,
      detailJa: `${healthUrl} への接続に失敗しました。`,
      detailEn: `Failed to connect to ${healthUrl}.`,
      engines: [],
    };
  }
}

/**
 * Checks `/health` and updates global OS backend connection state cleanly.
 */
export async function autoConnectBackendServer(): Promise<BackendConnectionState> {
  const base = hasIntegratedLocalServer() && typeof window !== 'undefined'
    ? window.location.origin
    : getBackendBaseUrl();

  currentConnectionState = {
    ...currentConnectionState,
    status: 'waking',
    url: base,
  };
  emitBackendStatus(currentConnectionState);

  const diag = await diagnoseBackendUrl();
  const isSleeping =
    !diag.ok && (diag.errorType === 'cold_start' || diag.errorType === 'timeout');

  currentConnectionState = {
    status: diag.ok ? 'connected' : isSleeping ? 'waking' : 'standby',
    url: diag.url,
    engines: diag.engines.length > 0 ? diag.engines : DEFAULT_ENGINES,
    latencyMs: diag.latencyMs,
    lastChecked: Date.now(),
    lastDiagnostic: diag,
  };

  emitBackendStatus(currentConnectionState);
  return currentConnectionState;
}

let startupWakeupPromise: Promise<BackendConnectionState> | null = null;

/**
 * Invokes `/health` strictly once on OS startup to wake Render from sleep
 * and populate System Monitor connection telemetry without duplicate requests.
 */
export function wakeupBackendOnStartup(): Promise<BackendConnectionState> {
  if (!startupWakeupPromise) {
    startupWakeupPromise = autoConnectBackendServer().catch(() => currentConnectionState);
  }
  return startupWakeupPromise;
}

/**
 * Server-first fetch router that converts relative `/api/*` and `/health` calls
 * into full backend URLs on static / custom-domain hosts.
 */
export async function backendFetch(
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<Response> {
  let urlStr = '';
  if (typeof input === 'string') {
    urlStr = input;
  } else if (input instanceof URL) {
    urlStr = input.toString();
  } else if (typeof Request !== 'undefined' && input instanceof Request) {
    urlStr = input.url;
  }

  const base = getBackendBaseUrl();
  let cleanPath = urlStr;
  if (typeof window !== 'undefined' && urlStr.startsWith(window.location.origin)) {
    cleanPath = urlStr.slice(window.location.origin.length);
  } else if (urlStr.startsWith('./')) {
    cleanPath = urlStr.slice(1);
  }

  const isBackendApiRoute = cleanPath.startsWith('/api/') || cleanPath === '/health';

  if (hasIntegratedLocalServer() && isBackendApiRoute) {
    return nativeFetch(cleanPath, init);
  }

  if (base && isBackendApiRoute) {
    const targetUrl = `${base}${cleanPath}`;
    return nativeFetch(targetUrl, {
      ...init,
      mode: 'cors',
      signal: init?.signal ?? AbortSignal.timeout(25000),
    });
  }

  return nativeFetch(input, init);
}

let interceptorInstalled = false;
let healthCheckIntervalId: number | null = null;

export function installBackendFetchInterceptor(): void {
  if (typeof window === 'undefined' || interceptorInstalled) return;
  interceptorInstalled = true;

  try {
    const envDefault = getEnvBackendUrl();
    const existing = localStorage.getItem(BACKEND_URL_STORAGE_KEY);
    if (!existing || !isValidBackendUrl(existing) || isObsoleteDefaultUrl(existing)) {
      localStorage.setItem(BACKEND_URL_STORAGE_KEY, envDefault);
    }
  } catch {
    // ignore
  }

  try {
    Object.defineProperty(window, 'fetch', {
      value: backendFetch,
      configurable: true,
      writable: true,
    });
  } catch {
    // Environment has non-configurable window.fetch; direct backendFetch handles routing.
  }

  void wakeupBackendOnStartup();
  if (healthCheckIntervalId !== null) {
    window.clearInterval(healthCheckIntervalId);
  }
  healthCheckIntervalId = window.setInterval(() => {
    autoConnectBackendServer().catch(() => {});
  }, 9 * 60 * 1000);
}
