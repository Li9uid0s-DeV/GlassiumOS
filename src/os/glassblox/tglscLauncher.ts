// -------------------------------------------------------------------------
// GlassBlox TGLSC-Style Client Launch Engine (Step 14-2)
// - Fetches live WebClientApp settings directly from official Roblox CDN
//   (never bundles or redistributes Roblox engines/assets in this repo).
// - Provides a declarative, pluggable patch hook (DEFAULT_ROBLOX_PATCH_RULES
//   is intentionally empty until specific FFlags are live-verified; zero
//   fabricated flag names).
// - Launches inside an opaque <iframe sandbox="allow-scripts allow-pointer-lock">
//   (NO allow-same-origin, verifying parent localStorage is unreachable).
// - Preserves official Web Play fallback launch helper.
// -------------------------------------------------------------------------

export type GlassBloxLaunchMode = 'official' | 'tglsc-proxy';

export const ROBLOX_WEB_CLIENT_SETTINGS_URL =
  'https://clientsettingscdn.roblox.com/v2/settings/application/WebClientApp';

export const TGLSC_CHANNEL = 'glassium-glassblox-tglsc';

export interface WebClientPatchRule {
  key: string;
  value: string;
  reason: string;
  verified: boolean;
}

/**
 * Intentionally empty by default: exact TGLSC V5 staged-rollout override keys
 * are NOT fabricated. Only verified rules supplied explicitly are applied.
 */
export const DEFAULT_ROBLOX_PATCH_RULES: readonly WebClientPatchRule[] = [];

export interface WebClientPatchSummary {
  totalFlags: number;
  appliedCount: number;
  appliedKeys: string[];
  skippedUnverifiedKeys: string[];
  patchedJson: string;
}

export interface ClientSettingsProbeResult {
  ok: boolean;
  statusCode: number;
  sizeBytes: number;
  totalFlags: number;
  appliedCount: number;
  appliedKeys: string[];
  fetchedAt: number;
  reason?: string;
  reasonJa?: string;
}

export interface WispProbeResult {
  ok: boolean;
  wispUrl: string;
  latencyMs: number | null;
  reason?: string;
  reasonJa?: string;
}

export function getOfficialRobloxGameUrl(placeId: number): string {
  const safeId = Math.max(0, Math.floor(Number(placeId) || 0));
  return `https://www.roblox.com/games/${encodeURIComponent(String(safeId))}`;
}

export function openOfficialRobloxFallback(placeId: number): void {
  if (typeof document === 'undefined') return;
  const url = getOfficialRobloxGameUrl(placeId);
  const a = document.createElement('a');
  a.href = url;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export function generateTglscNonce(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }
  return `${Date.now().toString(16)}-${Math.random().toString(16).slice(2, 18)}`;
}

/**
 * Applies only explicitly provided, verified patch rules to Roblox WebClientApp settings JSON.
 * Never invents flag names and never logs any authentication or cookie data.
 */
export function applyWebClientSettingsPatch(
  rawJson: string,
  rules: readonly WebClientPatchRule[] = DEFAULT_ROBLOX_PATCH_RULES
): WebClientPatchSummary {
  const parsed = JSON.parse(rawJson) as { applicationSettings?: Record<string, string> };
  const settings =
    parsed && typeof parsed.applicationSettings === 'object' && parsed.applicationSettings !== null
      ? { ...parsed.applicationSettings }
      : {};
  const totalFlags = Object.keys(settings).length;
  const appliedKeys: string[] = [];
  const skippedUnverifiedKeys: string[] = [];

  for (const rule of rules) {
    if (!rule || !rule.key) continue;
    if (!rule.verified) {
      skippedUnverifiedKeys.push(rule.key);
      continue;
    }
    settings[rule.key] = String(rule.value);
    appliedKeys.push(rule.key);
  }

  return {
    totalFlags,
    appliedCount: appliedKeys.length,
    appliedKeys,
    skippedUnverifiedKeys,
    patchedJson: JSON.stringify({ ...parsed, applicationSettings: settings }),
  };
}

/**
 * Live-fetches Roblox WebClientApp settings from clientsettingscdn.roblox.com (ACAO: *).
 * Confirms reachability & flag schema before attempting proxy launch.
 */
export async function probeWebClientSettings(
  rules: readonly WebClientPatchRule[] = DEFAULT_ROBLOX_PATCH_RULES,
  signal?: AbortSignal
): Promise<ClientSettingsProbeResult> {
  const fetchedAt = Date.now();
  try {
    const res = await fetch(ROBLOX_WEB_CLIENT_SETTINGS_URL, {
      method: 'GET',
      mode: 'cors',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      signal,
    });
    if (!res.ok) {
      return {
        ok: false,
        statusCode: res.status,
        sizeBytes: 0,
        totalFlags: 0,
        appliedCount: 0,
        appliedKeys: [],
        fetchedAt,
        reason: `Roblox client settings CDN returned HTTP ${res.status}.`,
        reasonJa: `Roblox 設定 CDN が HTTP ${res.status} を返しました。`,
      };
    }

    const raw = await res.text();
    const summary = applyWebClientSettingsPatch(raw, rules);
    return {
      ok: true,
      statusCode: res.status,
      sizeBytes: raw.length,
      totalFlags: summary.totalFlags,
      appliedCount: summary.appliedCount,
      appliedKeys: summary.appliedKeys,
      fetchedAt,
    };
  } catch (err) {
    if (signal?.aborted) {
      return {
        ok: false,
        statusCode: 0,
        sizeBytes: 0,
        totalFlags: 0,
        appliedCount: 0,
        appliedKeys: [],
        fetchedAt,
        reason: 'Aborted',
        reasonJa: '中断されました',
      };
    }
    const msg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      statusCode: 0,
      sizeBytes: 0,
      totalFlags: 0,
      appliedCount: 0,
      appliedKeys: [],
      fetchedAt,
      reason: `Unable to reach official Roblox settings CDN (${msg}).`,
      reasonJa: `公式 Roblox 設定 CDN へ到達できませんでした（${msg}）。`,
    };
  }
}

/**
 * Lightweight WebSocket reachability test for the configured /wisp/ relay.
 * Closes immediately upon open and never transmits credentials or cookies.
 */
export async function probeWispRelayAvailability(
  wispUrl: string,
  timeoutMs = 3500
): Promise<WispProbeResult> {
  if (!wispUrl || !/^wss?:\/\//i.test(wispUrl)) {
    return {
      ok: false,
      wispUrl,
      latencyMs: null,
      reason: 'No valid WebSocket Wisp relay URL configured.',
      reasonJa: '有効な Wisp リレー URL（wss://）が設定されていません。',
    };
  }
  if (typeof WebSocket === 'undefined') {
    return {
      ok: false,
      wispUrl,
      latencyMs: null,
      reason: 'WebSocket API is unavailable in this environment.',
      reasonJa: 'この環境では WebSocket が利用できません。',
    };
  }

  return new Promise<WispProbeResult>((resolve) => {
    const start = performance.now();
    let settled = false;
    let ws: WebSocket | null = null;

    const finish = (result: WispProbeResult) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      try {
        ws?.close();
      } catch {
        // Ignore close errors
      }
      resolve(result);
    };

    const timer = window.setTimeout(() => {
      finish({
        ok: false,
        wispUrl,
        latencyMs: null,
        reason: `Wisp relay timed out after ${timeoutMs} ms.`,
        reasonJa: `Wisp リレー接続が ${timeoutMs}ms でタイムアウトしました。`,
      });
    }, timeoutMs);

    try {
      ws = new WebSocket(wispUrl);
      ws.onopen = () => {
        finish({
          ok: true,
          wispUrl,
          latencyMs: Math.round(performance.now() - start),
        });
      };
      ws.onerror = () => {
        finish({
          ok: false,
          wispUrl,
          latencyMs: null,
          reason:
            'Configured Wisp relay refused connection. Full Roblox Wisp proxying requires the BACK-ALL-2 backend relay.',
          reasonJa:
            'Wisp リレーへの接続が拒否されました。Roblox 完全中継には BACK-ALL-2 側の Wisp バックエンド稼働が必要です。',
        });
      };
    } catch (err) {
      finish({
        ok: false,
        wispUrl,
        latencyMs: null,
        reason: err instanceof Error ? err.message : String(err),
        reasonJa: `Wisp リレー起動エラー: ${err instanceof Error ? err.message : String(err)}`,
      });
    }
  });
}

function safeJsonForScript(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

export interface TglscSandboxHtmlOptions {
  placeId: number;
  gameTitle: string;
  wispUrl: string;
  totalFlags: number;
  appliedPatchCount: number;
  nonce: string;
  isJa: boolean;
}

/**
 * Generates an opaque-origin sandbox frame verifying localStorage isolation
 * and displaying honest runtime readiness status (NO allow-same-origin, NO
 * bundled Roblox engine binaries, NO cookie values ever passed in).
 */
export function buildTglscSandboxLaunchHtml(opts: TglscSandboxHtmlOptions): string {
  const payload = {
    channel: TGLSC_CHANNEL,
    nonce: opts.nonce,
    placeId: Math.floor(Number(opts.placeId) || 0),
    gameTitle: opts.gameTitle.slice(0, 120),
    wispHost: (() => {
      try {
        return new URL(opts.wispUrl).host;
      } catch {
        return 'unconfigured';
      }
    })(),
    totalFlags: opts.totalFlags,
    appliedPatchCount: opts.appliedPatchCount,
    isJa: opts.isJa,
  };

  return `<!DOCTYPE html>
<html lang="${opts.isJa ? 'ja' : 'en'}">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline';" />
<title>GlassBlox Isolated Sandbox</title>
<style>
  html, body {
    margin: 0; padding: 0; width: 100%; height: 100%;
    font-family: system-ui, -apple-system, sans-serif;
    background: radial-gradient(circle at 20% 20%, #172038, #070a14 70%);
    color: #f8fafc;
    display: flex; align-items: center; justify-content: center;
  }
  .card {
    max-width: 440px; width: 90%;
    padding: 20px 22px;
    border-radius: 18px;
    background: rgba(255,255,255,0.06);
    border: 1px solid rgba(255,255,255,0.14);
    box-shadow: 0 20px 44px rgba(0,0,0,0.45);
  }
  .badge {
    display: inline-block; padding: 3px 9px; border-radius: 8px;
    font-size: 11px; font-weight: 700; margin-right: 6px; margin-bottom: 10px;
    background: rgba(16,185,129,0.2); color: #a7f3d0;
    border: 1px solid rgba(52,211,153,0.4);
  }
  .title { font-size: 17px; font-weight: 800; margin: 0 0 8px; }
  .row { font-size: 12px; color: #cbd5e1; margin: 6px 0; line-height: 1.5; }
  .mono { font-family: ui-monospace, SFMono-Regular, monospace; color: #7dd3fc; }
  .note {
    margin-top: 12px; padding: 10px 12px; border-radius: 10px;
    background: rgba(245,158,11,0.12); border: 1px solid rgba(251,191,36,0.35);
    font-size: 11px; color: #fde68a; line-height: 1.55;
  }
</style>
</head>
<body>
<div class="card">
  <span class="badge" id="iso-badge">Checking isolation...</span>
  <h2 class="title" id="game-title"></h2>
  <div class="row" id="meta-flags"></div>
  <div class="row" id="meta-relay"></div>
  <div class="note" id="meta-note"></div>
</div>
<script>
(function() {
  var P = ${safeJsonForScript(payload)};
  var storageIsolated = false;
  try {
    window.localStorage.setItem('__gb_probe__', '1');
    window.localStorage.removeItem('__gb_probe__');
    storageIsolated = false;
  } catch (_e) {
    storageIsolated = true;
  }

  document.getElementById('iso-badge').textContent = storageIsolated
    ? (P.isJa ? '隔離確認済み (localStorage 到達不可)' : 'Isolated (localStorage blocked)')
    : (P.isJa ? '警告: 隔離未確認' : 'Warning: Isolation unverified');
  document.getElementById('game-title').textContent = P.gameTitle + ' (#' + P.placeId + ')';
  document.getElementById('meta-flags').textContent = P.isJa
    ? 'WebClientApp 設定取得済み: ' + P.totalFlags + ' フラグ / 適用パッチ: ' + P.appliedPatchCount + ' 件'
    : 'WebClientApp flags loaded: ' + P.totalFlags + ' / Applied patches: ' + P.appliedPatchCount;
  document.getElementById('meta-relay').textContent = P.isJa
    ? '接続先 Wisp リレー: ' + P.wispHost + '（バックエンド中継 BACK-ALL-2 連携枠）'
    : 'Wisp relay host: ' + P.wispHost + ' (BACK-ALL-2 relay integration slot)';
  document.getElementById('meta-note').textContent = P.isJa
    ? 'この環境では BACK-ALL-2 側の Roblox フル Wisp 中継および検証済み FFlag パッチ定義が未接続のため、実ゲームの Wasm 起動は行われません。下の「公式 Web Play で開く」フォールバックをご利用ください。'
    : 'Full Roblox Wisp relay (BACK-ALL-2) and verified FFlag patch definitions are not yet connected in this environment. Use the Official Web Play fallback button below to launch.';

  try {
    window.parent.postMessage({
      channel: P.channel,
      nonce: P.nonce,
      type: 'sandbox-ready',
      storageIsolated: storageIsolated,
      origin: String(window.origin || 'null')
    }, '*');
  } catch (_e) {}
})();
</script>
</body>
</html>`;
}
