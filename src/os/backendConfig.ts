// -------------------------------------------------------------------------
// GlassiumOS 5 u5 — Centralized Backend Connector, Startup Wakeup & Diagnostics
// Manages the backend base URL via VITE_BACKEND_URL (default:
// https://backend-fnys.onrender.com) and optional custom server override in Settings.
// -------------------------------------------------------------------------

const BACKEND_URL_STORAGE_KEY = 'glassium_koyeb_backend_url';
const BACKEND_URL_VERSION_KEY = 'glassium_backend_url_schema_v';
const BACKEND_CUSTOM_ENABLED_KEY = 'glassium_backend_custom_enabled';
const CURRENT_BACKEND_URL_SCHEMA_VERSION = '2026-render-fnys-v2';
export const OBSOLETE_BACKEND_HOSTS = ['glassiumos-backend-2.onrender.com'] as const;
export const FALLBACK_BACKEND_URL = 'https://backend-fnys.onrender.com';

export function normalizeBackendBaseUrl(rawUrl: string): string {
  let trimmed = (rawUrl || '').trim();
  if (!trimmed) return '';
  if (!/^https?:\/\//i.test(trimmed)) {
    const isLocalHost =
      /^(localhost|127\.0\.0\.1|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/i.test(trimmed);
    trimmed = `${isLocalHost ? 'http' : 'https'}://${trimmed}`;
  }
  try {
    const parsed = new URL(trimmed);
    let path = parsed.pathname.replace(/\/+$/, '');
    path = path.replace(/\/(api\/health|healthz|health|api\/wisp-info|wisp|bare|api)$/i, '');
    return `${parsed.origin}${path}`;
  } catch {
    return trimmed.replace(/\/+$/, '');
  }
}

export function isValidBackendUrl(rawUrl: string): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  try {
    const normalized = normalizeBackendBaseUrl(rawUrl);
    if (!normalized) return false;
    const parsed = new URL(normalized);
    if (parsed.protocol === 'https:') return true;
    if (
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' ||
        parsed.hostname === '127.0.0.1' ||
        parsed.hostname.startsWith('192.168.') ||
        parsed.hostname.startsWith('10.'))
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
      return normalizeBackendBaseUrl(envUrl);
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
  technicalDetail?: string;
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
  'bare',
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

function extractHostnameForCheck(rawUrl: string): string {
  const trimmed = (rawUrl || '').trim().toLowerCase();
  if (!trimmed) return '';
  try {
    const normalized = normalizeBackendBaseUrl(trimmed);
    if (normalized) {
      return new URL(normalized).hostname.toLowerCase();
    }
  } catch {
    // fall through to string host extraction
  }
  const stripped = trimmed.replace(/^[a-z][a-z0-9+.-]*:\/\//i, '');
  return (stripped.split(/[/?#:]/)[0] || '').trim().toLowerCase();
}

export function isObsoleteBackendUrl(rawUrl: string): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  const host = extractHostnameForCheck(rawUrl);
  if (!host) return false;
  return OBSOLETE_BACKEND_HOSTS.some(
    (oldHost) => host === oldHost || host.endsWith(`.${oldHost}`)
  );
}

function migrateBackendUrlStorageIfNeeded(): void {
  if (typeof window === 'undefined') return;
  const envDefault = getEnvBackendUrl();
  try {
    const storedVersion = localStorage.getItem(BACKEND_URL_VERSION_KEY);
    if (storedVersion !== CURRENT_BACKEND_URL_SCHEMA_VERSION) {
      // One-time reset when the default backend changes so stale Koyeb / legacy custom URLs are cleared
      localStorage.setItem(BACKEND_URL_STORAGE_KEY, envDefault);
      localStorage.setItem(BACKEND_CUSTOM_ENABLED_KEY, '0');
      localStorage.setItem(BACKEND_URL_VERSION_KEY, CURRENT_BACKEND_URL_SCHEMA_VERSION);
      return;
    }

    const saved = localStorage.getItem(BACKEND_URL_STORAGE_KEY);
    if (saved && (isObsoleteBackendUrl(saved) || !isValidBackendUrl(saved))) {
      localStorage.setItem(BACKEND_URL_STORAGE_KEY, envDefault);
      localStorage.setItem(BACKEND_CUSTOM_ENABLED_KEY, '0');
    }
  } catch {
    // ignore storage errors
  }
}

export function isCustomBackendUrlEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  migrateBackendUrlStorageIfNeeded();
  try {
    const enabled = localStorage.getItem(BACKEND_CUSTOM_ENABLED_KEY) === '1';
    if (!enabled) return false;
    const saved = localStorage.getItem(BACKEND_URL_STORAGE_KEY);
    if (!saved || isObsoleteBackendUrl(saved) || !isValidBackendUrl(saved)) {
      return false;
    }
    return normalizeBackendBaseUrl(saved) !== getEnvBackendUrl();
  } catch {
    return false;
  }
}

export function setCustomBackendUrlEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  const envDefault = getEnvBackendUrl();
  try {
    localStorage.setItem(BACKEND_URL_VERSION_KEY, CURRENT_BACKEND_URL_SCHEMA_VERSION);
    localStorage.setItem(BACKEND_CUSTOM_ENABLED_KEY, enabled ? '1' : '0');
    if (!enabled) {
      localStorage.setItem(BACKEND_URL_STORAGE_KEY, envDefault);
    }
    const activeUrl = getBackendBaseUrl();
    window.dispatchEvent(
      new CustomEvent('glassium-backend-url-changed', {
        detail: { url: activeUrl, isCustom: isCustomBackendUrlEnabled() },
      })
    );
  } catch {
    // ignore
  }
}

export function getBackendBaseUrl(): string {
  const envDefault = getEnvBackendUrl();
  if (typeof window === 'undefined') return envDefault;
  migrateBackendUrlStorageIfNeeded();
  try {
    const saved = localStorage.getItem(BACKEND_URL_STORAGE_KEY);
    if (saved) {
      if (isObsoleteBackendUrl(saved)) {
        localStorage.setItem(BACKEND_URL_STORAGE_KEY, envDefault);
        localStorage.setItem(BACKEND_CUSTOM_ENABLED_KEY, '0');
        return envDefault;
      }
      const customEnabled = localStorage.getItem(BACKEND_CUSTOM_ENABLED_KEY) === '1';
      if (customEnabled && isValidBackendUrl(saved)) {
        return normalizeBackendBaseUrl(saved);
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

export function setBackendBaseUrl(
  url: string,
  options?: { enableCustom?: boolean }
): void {
  if (typeof window === 'undefined') return;
  const envDefault = getEnvBackendUrl();
  const normalized = normalizeBackendBaseUrl(url || '');
  const isAllowedCustom =
    Boolean(normalized) &&
    isValidBackendUrl(normalized) &&
    !isObsoleteBackendUrl(normalized) &&
    normalized !== envDefault &&
    options?.enableCustom !== false;
  const cleaned = isAllowedCustom ? normalized : envDefault;
  try {
    localStorage.setItem(BACKEND_URL_VERSION_KEY, CURRENT_BACKEND_URL_SCHEMA_VERSION);
    localStorage.setItem(BACKEND_URL_STORAGE_KEY, cleaned);
    localStorage.setItem(BACKEND_CUSTOM_ENABLED_KEY, isAllowedCustom ? '1' : '0');
    window.dispatchEvent(
      new CustomEvent('glassium-backend-url-changed', {
        detail: { url: cleaned, isCustom: isAllowedCustom },
      })
    );
  } catch {
    // ignore
  }
}

function isKnownStaticHostname(): boolean {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname.toLowerCase();
  return (
    host.endsWith('.github.io') ||
    host.includes('script.google.com') ||
    host.includes('googleusercontent.com') ||
    host.endsWith('.dpdns.org') ||
    host.endsWith('.pages.dev') ||
    host.endsWith('.netlify.app') ||
    host.endsWith('.vercel.app') ||
    host.endsWith('.web.app') ||
    host.endsWith('.firebaseapp.com') ||
    host.endsWith('.workers.dev') ||
    host.endsWith('.surge.sh') ||
    host.endsWith('.glitch.me')
  );
}

// Tri-state local server verification:
// null = unverified yet, true = verified same-origin Express /health JSON, false = static host / no local backend
let localServerVerified: boolean | null =
  typeof window === 'undefined' ? true : isKnownStaticHostname() ? false : null;

export function hasIntegratedLocalServer(): boolean {
  if (typeof window === 'undefined') return true;
  if (isKnownStaticHostname()) {
    localServerVerified = false;
    return false;
  }
  // If explicitly verified false (e.g. Render static site returning 404 or SPA HTML), route to remote backend
  if (localServerVerified === false) return false;
  return true;
}

export function isStaticHostWithoutBackend(): boolean {
  if (typeof window === 'undefined') return false;
  if (hasIntegratedLocalServer() && localServerVerified === true) return false;
  return currentConnectionState.status !== 'connected';
}

/**
 * Resolves a relative server path like `/api/music/play?...`, `/api/proxy?...`,
 * `/health`, or `/wisp/` to the active Backend Server full URL on static/custom-domain hosts.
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

  const canUseSameOrigin =
    hasIntegratedLocalServer() &&
    (normalized.startsWith('/uv/service/') ||
      normalized.startsWith('/scramjet/') ||
      localServerVerified === true);

  if (
    canUseSameOrigin &&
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

async function parseJsonHealthResponse(res: Response): Promise<{
  isBackendJson: boolean;
  engines: string[];
}> {
  const cType = (res.headers.get('content-type') || '').toLowerCase();
  if (cType.includes('text/html')) {
    return { isBackendJson: false, engines: [] };
  }
  try {
    const text = await res.clone().text();
    if (!text || text.trim().startsWith('<')) {
      return { isBackendJson: false, engines: [] };
    }
    const data = JSON.parse(text) as {
      ok?: boolean;
      status?: string;
      service?: string;
      engines?: unknown[];
      capabilities?: unknown[];
    };
    const looksLikeHealth =
      Boolean(data) &&
      (data.ok === true ||
        data.status === 'online' ||
        typeof data.service === 'string' ||
        Array.isArray(data.engines) ||
        Array.isArray(data.capabilities));
    const engines = Array.isArray(data?.engines)
      ? data.engines.map(String)
      : Array.isArray(data?.capabilities)
      ? data.capabilities.map(String)
      : DEFAULT_ENGINES;
    return { isBackendJson: looksLikeHealth, engines };
  } catch {
    return { isBackendJson: false, engines: [] };
  }
}

async function probeEndpointGroup(
  base: string,
  sameOrigin: boolean,
  timeoutMs: number
): Promise<{
  res: Response | null;
  healthUrl: string;
  isJsonHealth: boolean;
  engines: string[];
  error?: unknown;
}> {
  const paths = ['/health', '/api/health', '/'];
  let lastRes: Response | null = null;
  let lastUrl = sameOrigin ? '/health' : `${base}/health`;
  let lastError: unknown;

  for (const p of paths) {
    const candidateUrl = sameOrigin ? p : `${base}${p}`;
    lastUrl = candidateUrl;
    try {
      const res = await nativeFetch(candidateUrl, {
        method: 'GET',
        mode: sameOrigin ? 'same-origin' : 'cors',
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(timeoutMs),
      });
      lastRes = res;
      if (res.ok) {
        const parsed = await parseJsonHealthResponse(res);
        if (parsed.isBackendJson) {
          return {
            res,
            healthUrl: candidateUrl,
            isJsonHealth: true,
            engines: parsed.engines,
          };
        }
        // Returned 200 HTML (e.g. SPA fallback on Vite / static hosting) — keep trying / fallback to remote
        continue;
      }
      if (res.status !== 404) {
        return {
          res,
          healthUrl: candidateUrl,
          isJsonHealth: false,
          engines: [],
        };
      }
    } catch (err) {
      lastError = err;
      // On timeout/network abort for /health, do not burn another 25s on /api/health unless local
      if (!sameOrigin) break;
    }
  }

  return {
    res: lastRes,
    healthUrl: lastUrl,
    isJsonHealth: false,
    engines: [],
    error: lastError,
  };
}

/**
 * Classifies network/fetch errors and HTTP status codes into actionable diagnostics
 * (Render sleep / cold start, CORS block, 404 Not Found, Timeout, etc.),
 * automatically falling back from missing/HTML same-origin endpoints to the configured Render backend.
 */
export async function diagnoseBackendUrl(customUrl?: string): Promise<BackendDiagnosticResult> {
  const normalizedCustom = customUrl ? normalizeBackendBaseUrl(customUrl) : '';
  const shouldProbeLocalFirst = !normalizedCustom && hasIntegratedLocalServer();
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();

  // Step 1: If on a domain that might host Express locally, verify same-origin `/health` actually returns JSON
  if (shouldProbeLocalFirst && typeof window !== 'undefined') {
    const localProbe = await probeEndpointGroup(window.location.origin, true, 4000);
    if (localProbe.res && localProbe.res.ok && localProbe.isJsonHealth) {
      localServerVerified = true;
      const latencyMs = Math.max(
        1,
        Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0)
      );
      return {
        ok: true,
        url: window.location.origin,
        healthUrl: localProbe.healthUrl,
        statusCode: localProbe.res.status,
        latencyMs,
        errorType: 'none',
        titleJa: `オンライン (${latencyMs}ms · ローカルサーバー)`,
        titleEn: `Online (${latencyMs}ms · Local Server)`,
        detailJa: `稼働エンジン: ${localProbe.engines.join(', ')}`,
        detailEn: `Active engines: ${localProbe.engines.join(', ')}`,
        engines: localProbe.engines,
      };
    }
    // Same-origin returned 404, SPA HTML, or failed -> treat as static frontend and route to remote Render backend
    localServerVerified = false;
  }

  const base = normalizedCustom || getBackendBaseUrl();

  // Step 2: Probe remote backend with Render free-tier cold-start retry (up to ~35s total)
  let remoteProbe = await probeEndpointGroup(base, false, 20000);
  if (
    !remoteProbe.isJsonHealth &&
    (!remoteProbe.res || [502, 503, 504].includes(remoteProbe.res.status))
  ) {
    // Emit waking state while giving Render a second pass to finish cold boot
    currentConnectionState = {
      ...currentConnectionState,
      status: 'waking',
      url: base,
    };
    emitBackendStatus(currentConnectionState);
    remoteProbe = await probeEndpointGroup(base, false, 20000);
  }

  const latencyMs = Math.max(
    1,
    Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0)
  );

  if (remoteProbe.res && remoteProbe.res.ok && remoteProbe.isJsonHealth) {
    const isColdWake = latencyMs > 3200;
    return {
      ok: true,
      url: base,
      healthUrl: remoteProbe.healthUrl,
      statusCode: remoteProbe.res.status,
      latencyMs,
      errorType: 'none',
      titleJa: isColdWake
        ? `オンライン (Render スリープ復帰: ${(latencyMs / 1000).toFixed(1)}秒)`
        : `オンライン (${latencyMs}ms)`,
      titleEn: isColdWake
        ? `Online (Woke from Render sleep in ${(latencyMs / 1000).toFixed(1)}s)`
        : `Online (${latencyMs}ms)`,
      detailJa: `接続先: ${base} · 稼働エンジン: ${remoteProbe.engines.join(', ')}`,
      detailEn: `Target: ${base} · Active engines: ${remoteProbe.engines.join(', ')}`,
      engines: remoteProbe.engines,
    };
  }

  if (remoteProbe.res) {
    if (remoteProbe.res.status === 404 || remoteProbe.res.ok) {
      return {
        ok: false,
        url: base,
        healthUrl: remoteProbe.healthUrl,
        statusCode: remoteProbe.res.status === 200 ? 404 : remoteProbe.res.status,
        latencyMs,
        errorType: 'not_found',
        titleJa: '404 Not Found (バックエンドAPIが見つかりません)',
        titleEn: '404 Not Found (Backend API missing)',
        detailJa: `接続先 ${base} は応答しましたが、/health JSON が見つかりませんでした。URL にサブパスが含まれていないか、最新の server.js がデプロイされているか確認してください。`,
        detailEn: `Server ${base} responded without /health JSON. Verify the base URL and that latest server.js is deployed.`,
        engines: [],
      };
    }

    if ([502, 503, 504].includes(remoteProbe.res.status)) {
      return {
        ok: false,
        url: base,
        healthUrl: remoteProbe.healthUrl,
        statusCode: remoteProbe.res.status,
        latencyMs,
        errorType: 'cold_start',
        titleJa: 'サーバーを起動しています',
        titleEn: 'Server is waking up',
        detailJa:
          'バックエンドサーバーがスリープから復帰中です。15〜30秒ほど待ってから「再試行」を押してください。',
        detailEn:
          'The backend server is waking from sleep. Please wait 15-30 seconds and retry.',
        technicalDetail: `HTTP ${remoteProbe.res.status} · ${remoteProbe.healthUrl}`,
        engines: [],
      };
    }

    return {
      ok: false,
      url: base,
      healthUrl: remoteProbe.healthUrl,
      statusCode: remoteProbe.res.status,
      latencyMs,
      errorType: 'http_error',
      titleJa: 'サーバーから応答エラーが返されました',
      titleEn: 'Server returned an error',
      detailJa: 'バックエンド側で一時的なエラーが発生しています。しばらくしてから再試行してください。',
      detailEn: 'The backend returned a temporary error. Please retry shortly.',
      technicalDetail: `HTTP ${remoteProbe.res.status} · ${remoteProbe.healthUrl}`,
      engines: [],
    };
  }

  const err = remoteProbe.error;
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
      healthUrl: remoteProbe.healthUrl,
      statusCode: 0,
      latencyMs,
      errorType: 'cold_start',
      titleJa: 'サーバーの応答に時間がかかっています',
      titleEn: 'Server response timed out',
      detailJa:
        'バックエンドが起動中の可能性があります。数秒待ってから「再試行」を押してください。',
      detailEn:
        'The backend may still be starting up. Wait a few seconds and click Retry.',
      technicalDetail: `Timeout (${Math.round(latencyMs / 1000)}s) · ${remoteProbe.healthUrl}`,
      engines: [],
    };
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {
      ok: false,
      url: base,
      healthUrl: remoteProbe.healthUrl,
      statusCode: 0,
      latencyMs,
      errorType: 'network',
      titleJa: 'オフライン状態です',
      titleEn: 'You appear to be offline',
      detailJa: 'インターネット接続を確認してから再試行してください。',
      detailEn: 'Check your internet connection and try again.',
      technicalDetail: `navigator.onLine=false · ${remoteProbe.healthUrl}`,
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
      healthUrl: remoteProbe.healthUrl,
      statusCode: 0,
      latencyMs,
      errorType: 'cors',
      titleJa: 'バックエンドに接続できませんでした',
      titleEn: 'Could not reach the backend server',
      detailJa:
        'サーバーがスリープから起動中、または一時的に応答していません。少し待ってから「再試行」を押すか、接続先URLを確認してください。',
      detailEn:
        'The server may be waking up or unreachable right now. Wait a moment and click Retry, or verify the server URL.',
      technicalDetail: `${errName || 'NetworkError'}: ${errMsg || 'Failed to fetch'} · ${remoteProbe.healthUrl}`,
      engines: [],
    };
  }

  return {
    ok: false,
    url: base,
    healthUrl: remoteProbe.healthUrl,
    statusCode: 0,
    latencyMs,
    errorType: 'network',
    titleJa: '接続に失敗しました',
    titleEn: 'Connection failed',
    detailJa: 'バックエンドへの通信に失敗しました。設定URLまたは通信環境を確認して再試行してください。',
    detailEn: 'Could not connect to the backend. Check the URL or network and retry.',
    technicalDetail: `${errMsg || 'Unknown error'} · ${remoteProbe.healthUrl}`,
    engines: [],
  };
}

/**
 * Checks `/health` and updates global OS backend connection state cleanly.
 */
export async function autoConnectBackendServer(): Promise<BackendConnectionState> {
  const initialBase =
    hasIntegratedLocalServer() && localServerVerified === true && typeof window !== 'undefined'
      ? window.location.origin
      : getBackendBaseUrl();

  currentConnectionState = {
    ...currentConnectionState,
    status: 'waking',
    url: initialBase,
  };
  emitBackendStatus(currentConnectionState);

  const diag = await diagnoseBackendUrl();
  const isSleeping =
    !diag.ok && (diag.errorType === 'cold_start' || diag.errorType === 'timeout' || diag.errorType === 'cors');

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
 * Invokes `/health` on OS startup to wake Render from sleep
 * and populate System Monitor connection telemetry without duplicate requests.
 */
export function wakeupBackendOnStartup(): Promise<BackendConnectionState> {
  if (!startupWakeupPromise) {
    startupWakeupPromise = autoConnectBackendServer().catch(() => currentConnectionState);
  }
  return startupWakeupPromise;
}

const HTML_CAPABLE_API_PREFIXES = [
  '/api/proxy',
  '/api/html-runner',
  '/api/gdrive/html',
  '/api/entertainment/player',
  '/api/entertainment/embed-proxy',
  '/api/wisp',
];

function isSpaHtmlFallback(cleanPath: string, res: Response): boolean {
  const cType = (res.headers.get('content-type') || '').toLowerCase();
  if (!cType.includes('text/html')) return false;
  return !HTML_CAPABLE_API_PREFIXES.some((prefix) => cleanPath.startsWith(prefix));
}

/**
 * Server-first fetch router that converts relative `/api/*` and `/health` calls
 * into full backend URLs, and seamlessly falls back to the remote Render backend
 * whenever a same-origin static host returns 404 or an SPA HTML shell.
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
    cleanPath = urlStr.slice(window.location.origin.length) || '/';
  } else if (urlStr.startsWith('./')) {
    cleanPath = urlStr.slice(1);
  }

  const isBackendApiRoute =
    cleanPath.startsWith('/api/') ||
    cleanPath === '/health' ||
    cleanPath === '/healthz';

  if (hasIntegratedLocalServer() && isBackendApiRoute) {
    try {
      const localRes = await nativeFetch(cleanPath, init);
      const invalidLocal =
        localRes.status === 404 ||
        localRes.status === 502 ||
        localRes.status === 503 ||
        (localRes.ok && isSpaHtmlFallback(cleanPath, localRes));
      if (!invalidLocal) {
        if (cleanPath === '/health' || cleanPath === '/api/health') {
          localServerVerified = true;
        }
        return localRes;
      }
      // Static preview or host lacking full Express route -> route to remote backend
      if (cleanPath === '/health' || cleanPath === '/api/health') {
        localServerVerified = false;
      }
    } catch {
      if (cleanPath === '/health' || cleanPath === '/api/health') {
        localServerVerified = false;
      }
    }
  }

  if (base && isBackendApiRoute) {
    const targetUrl = `${base}${cleanPath}`;
    return nativeFetch(targetUrl, {
      ...init,
      mode: 'cors',
      signal: init?.signal ?? AbortSignal.timeout(35000),
    });
  }

  return nativeFetch(input, init);
}

let interceptorInstalled = false;
let healthCheckIntervalId: number | null = null;

export function installBackendFetchInterceptor(): void {
  if (typeof window === 'undefined' || interceptorInstalled) return;
  interceptorInstalled = true;

  migrateBackendUrlStorageIfNeeded();
  try {
    const envDefault = getEnvBackendUrl();
    const existing = localStorage.getItem(BACKEND_URL_STORAGE_KEY);
    if (!existing || !isValidBackendUrl(existing) || isObsoleteBackendUrl(existing)) {
      localStorage.setItem(BACKEND_URL_STORAGE_KEY, envDefault);
      localStorage.setItem(BACKEND_CUSTOM_ENABLED_KEY, '0');
    } else {
      const normalized = normalizeBackendBaseUrl(existing);
      if (normalized && normalized !== existing) {
        localStorage.setItem(BACKEND_URL_STORAGE_KEY, normalized);
      }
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

  const isAiStudioPreview =
    typeof window !== 'undefined' && /^ais-(dev|pre)-.*\.run\.app$/i.test(window.location.hostname);

  if (isAiStudioPreview) {
    localServerVerified = true;
    currentConnectionState = {
      status: 'connected',
      url: window.location.origin,
      engines: DEFAULT_ENGINES,
      latencyMs: 1,
      lastChecked: Date.now(),
    };
    emitBackendStatus(currentConnectionState);
    return;
  }

  void wakeupBackendOnStartup();
  if (healthCheckIntervalId !== null) {
    window.clearInterval(healthCheckIntervalId);
  }
  healthCheckIntervalId = window.setInterval(() => {
    autoConnectBackendServer().catch(() => {});
  }, 9 * 60 * 1000);
}
