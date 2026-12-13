// -------------------------------------------------------------------------
// GlassiumOS 5 — Automatic Render Backend Connector & Diagnostics Engine
// Automatically connects to https://glassiumos-backend-2.onrender.com (or saved
// custom backend URL), routes all /api/* requests with full URLs, and classifies
// errors cleanly (Render sleeping / cold start, CORS, 404, timeout).
// -------------------------------------------------------------------------

const BACKEND_URL_STORAGE_KEY = 'glassium_koyeb_backend_url';
export const DEFAULT_BACKEND_URL = 'https://glassiumos-backend-2.onrender.com';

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
  status: 'connecting' | 'connected' | 'standby';
  url: string;
  engines: string[];
  latencyMs: number;
  lastChecked: number;
  lastDiagnostic?: BackendDiagnosticResult;
}

let currentConnectionState: BackendConnectionState = {
  status: 'connecting',
  url: DEFAULT_BACKEND_URL,
  engines: ['ultraviolet', 'scramjet', 'wisp', 'music', 'entertainment', 'ai', 'roblox'],
  latencyMs: 0,
  lastChecked: 0,
};

export function getBackendConnectionState(): BackendConnectionState {
  return currentConnectionState;
}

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

export function getBackendBaseUrl(): string {
  if (typeof window === 'undefined') return DEFAULT_BACKEND_URL;
  try {
    const saved = localStorage.getItem(BACKEND_URL_STORAGE_KEY);
    if (saved && isValidBackendUrl(saved)) {
      return saved.trim().replace(/\/+$/, '');
    }
  } catch {
    // ignore storage errors
  }
  const envUrl = (import.meta as unknown as { env?: Record<string, string> }).env
    ?.VITE_BACKEND_URL;
  if (envUrl && isValidBackendUrl(envUrl)) {
    return envUrl.trim().replace(/\/+$/, '');
  }
  return DEFAULT_BACKEND_URL;
}

export function setBackendBaseUrl(url: string): void {
  if (typeof window === 'undefined') return;
  const candidate = url.trim();
  const cleaned = (isValidBackendUrl(candidate) ? candidate : DEFAULT_BACKEND_URL).replace(
    /\/+$/,
    ''
  );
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
 * or `/wisp/` to the active Backend Server full URL on external/custom domain hosts.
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
    (normalized.startsWith('/api/') ||
      normalized.startsWith('/uv/service/') ||
      normalized.startsWith('/scramjet/') ||
      normalized.startsWith('/wisp'))
  ) {
    return normalized;
  }

  const base = getBackendBaseUrl();
  if (!base) return pathOrUrl;

  if (
    normalized.startsWith('/api/') ||
    normalized.startsWith('/wisp') ||
    normalized.startsWith('/bare')
  ) {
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

  const healthUrl = useLocal ? '/api/health' : `${base}/api/health`;
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();

  try {
    const res = await nativeFetch(healthUrl, {
      method: 'GET',
      mode: useLocal ? 'same-origin' : 'cors',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(useLocal ? 6000 : 25000),
    });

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
        : ['ultraviolet', 'scramjet', 'wisp', 'music', 'entertainment', 'ai', 'roblox'];

      const isColdWake = !useLocal && latencyMs > 3200;
      return {
        ok: true,
        url: base,
        healthUrl,
        statusCode: res.status,
        latencyMs,
        errorType: 'none',
        titleJa: isColdWake
          ? `接続成功 (Render スリープ復帰: ${Math.round(latencyMs / 100) / 10}秒)`
          : `接続成功 (${latencyMs}ms)`,
        titleEn: isColdWake
          ? `Connected (Woke from Render sleep in ${(latencyMs / 1000).toFixed(1)}s)`
          : `Connected (${latencyMs}ms)`,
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
        titleJa: '404 Not Found (/api/health が見つかりません)',
        titleEn: '404 Not Found (/api/health endpoint missing)',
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
        titleJa: `Render スリープ中・起動待ち (HTTP ${res.status})`,
        titleEn: `Render Sleeping / Starting Up (HTTP ${res.status})`,
        detailJa:
          '無料枠サーバーがスリープから起動中、または再起動直後です。15〜30秒待ってから再試行してください。',
        detailEn:
          'Free-tier Render instance is waking up from sleep or restarting. Retry in 15-30 seconds.',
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

    if (errName === 'TimeoutError' || errName === 'AbortError' || lower.includes('timed out') || lower.includes('timeout')) {
      return {
        ok: false,
        url: base,
        healthUrl,
        statusCode: 0,
        latencyMs,
        errorType: 'cold_start',
        titleJa: `タイムアウト / Render スリープ中 (${Math.round(latencyMs / 1000)}s)`,
        titleEn: `Timeout / Render Cold Start (${Math.round(latencyMs / 1000)}s)`,
        detailJa:
          'Render インスタンスがスリープ状態で起動に時間がかかっています。「再試行」すると起動が完了して接続できます。',
        detailEn:
          'Request timed out while Render free tier is waking up from sleep. Click Retry in a few seconds.',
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

    if (lower.includes('failed to fetch') || lower.includes('networkerror') || lower.includes('load failed') || errName === 'TypeError') {
      // Distinguish likely Render sleep/502 without CORS headers vs explicit CORS misconfiguration
      return {
        ok: false,
        url: base,
        healthUrl,
        statusCode: 0,
        latencyMs,
        errorType: 'cors',
        titleJa: 'CORS ブロック / サーバー応答不可 (Failed to fetch)',
        titleEn: 'CORS Error or Backend Unreachable',
        detailJa: `対象URL (${base}) への通信が CORS ポリシーまたは Render スリープ停止によりブロックされました。Render ダッシュボードで稼働状態と CORS ヘッダを確認してください。`,
        detailEn: `Request to ${base} was blocked by CORS headers or the backend is offline/sleeping.`,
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
 * Automatically pings the active backend server (/api/health) to verify connection
 * and honestly reports standby state + diagnostics if unreachable.
 */
export async function autoConnectBackendServer(): Promise<BackendConnectionState> {
  const diag = await diagnoseBackendUrl();
  currentConnectionState = {
    status: diag.ok ? 'connected' : 'standby',
    url: diag.url,
    engines:
      diag.engines.length > 0
        ? diag.engines
        : ['ultraviolet', 'scramjet', 'wisp', 'music', 'entertainment', 'ai', 'roblox'],
    latencyMs: diag.latencyMs,
    lastChecked: Date.now(),
    lastDiagnostic: diag,
  };

  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('glassium-backend-status', { detail: currentConnectionState })
    );
  }
  return currentConnectionState;
}

/**
 * Server-first fetch router that converts relative `/api/*` calls into full backend URLs
 * on static / custom-domain hosts (e.g. https://glassiumos.dpdns.org -> Render backend).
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

  const isBackendApiRoute = cleanPath.startsWith('/api/');

  // 1. If running on the integrated Express server host, hit local server.ts directly
  if (hasIntegratedLocalServer() && isBackendApiRoute) {
    return nativeFetch(cleanPath, init);
  }

  // 2. Always use full URL pointing to Render/custom backend on static & custom domain hosts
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
    const existing = localStorage.getItem(BACKEND_URL_STORAGE_KEY);
    if (!existing || !isValidBackendUrl(existing)) {
      localStorage.setItem(BACKEND_URL_STORAGE_KEY, DEFAULT_BACKEND_URL);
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

  autoConnectBackendServer().catch(() => {});
  if (healthCheckIntervalId !== null) {
    window.clearInterval(healthCheckIntervalId);
  }
  healthCheckIntervalId = window.setInterval(() => {
    autoConnectBackendServer().catch(() => {});
  }, 9 * 60 * 1000);
}
