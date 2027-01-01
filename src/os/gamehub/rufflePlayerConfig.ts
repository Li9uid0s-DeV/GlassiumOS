// -------------------------------------------------------------------------
// GlassiumOS Flash / Ruffle Isolated Player Configuration (Step 13-2)
// - Strictly version-pinned CDN (@ruffle-rs/ruffle@0.8.0, NO @latest)
// - License: MIT OR Apache-2.0 (see RUFFLE_README.md for update procedure)
// - Runs strictly inside an opaque <iframe sandbox="allow-scripts allow-pointer-lock">
//   (NO allow-same-origin, NO allow-top-navigation, NO parent-origin access)
// -------------------------------------------------------------------------

export const RUFFLE_VERSION = '0.8.0';
export const RUFFLE_CDN_BASE = `https://cdn.jsdelivr.net/npm/@ruffle-rs/ruffle@${RUFFLE_VERSION}/`;
export const RUFFLE_SCRIPT_URL = `${RUFFLE_CDN_BASE}ruffle.js`;
export const RUFFLE_CHANNEL = 'glassium-ruffle';
export const RUFFLE_MAX_SWF_BYTES = 50 * 1024 * 1024; // 50 MB safety cap

export interface SwfProbeResult {
  ok: boolean;
  statusCode: number;
  contentType: string;
  contentLength: number | null;
  reason?: string;
  reasonJa?: string;
}

export function isAllowedSwfUrl(rawUrl: string | undefined): boolean {
  if (!rawUrl) return false;
  try {
    const u = new URL(rawUrl.trim());
    if (u.protocol !== 'https:') return false;
    if (u.username || u.password) return false;
    if (!u.hostname || u.hostname.length < 3) return false;
    return true;
  } catch {
    return false;
  }
}

export function generateRuffleNonce(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }
  return `${Date.now().toString(16)}-${Math.random().toString(16).slice(2, 18)}`;
}

function isAcceptableSwfContentType(ct: string): boolean {
  const lower = ct.toLowerCase();
  if (!lower) return true;
  if (lower.includes('text/html') || lower.includes('application/json') || lower.includes('text/plain')) {
    return false;
  }
  return (
    lower.includes('shockwave-flash') ||
    lower.includes('octet-stream') ||
    lower.includes('futuresplash') ||
    lower.includes('swf')
  );
}

/**
 * Lightweight SWF reachability check before initializing the Ruffle WASM runtime.
 * Tries HEAD first; falls back to GET with Range: bytes=0-0 when a CDN blocks HEAD (403/405).
 */
export async function probeSwfReachability(
  swfUrl: string,
  signal?: AbortSignal
): Promise<SwfProbeResult> {
  if (!isAllowedSwfUrl(swfUrl)) {
    return {
      ok: false,
      statusCode: 0,
      contentType: '',
      contentLength: null,
      reason: 'Only HTTPS SWF URLs are allowed.',
      reasonJa: 'HTTPS 以外の SWF URL は許可されていません。',
    };
  }

  const runProbe = async (method: 'HEAD' | 'GET'): Promise<Response> => {
    const headers: Record<string, string> = {};
    if (method === 'GET') {
      headers.Range = 'bytes=0-0';
    }
    return fetch(swfUrl, {
      method,
      headers,
      mode: 'cors',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      signal,
    });
  };

  try {
    let res = await runProbe('HEAD');
    if (res.status === 403 || res.status === 405 || res.status === 501) {
      res = await runProbe('GET');
    }

    const ct = res.headers.get('content-type') || '';
    const rawCl = res.headers.get('content-length');
    const contentRange = res.headers.get('content-range');
    let contentLength: number | null = rawCl ? Number(rawCl) : null;
    if (contentRange) {
      const m = contentRange.match(/\/(\d+)$/);
      if (m) contentLength = Number(m[1]);
    }
    if (contentLength !== null && !Number.isFinite(contentLength)) {
      contentLength = null;
    }

    if (!res.ok && res.status !== 206) {
      return {
        ok: false,
        statusCode: res.status,
        contentType: ct,
        contentLength,
        reason: `SWF host returned HTTP ${res.status}.`,
        reasonJa: `SWF 配信元が HTTP ${res.status} を返しました。`,
      };
    }

    if (!isAcceptableSwfContentType(ct)) {
      return {
        ok: false,
        statusCode: res.status,
        contentType: ct,
        contentLength,
        reason: `Unexpected Content-Type (${ct}) for SWF file.`,
        reasonJa: `SWF 以外の形式（${ct}）が返されました。`,
      };
    }

    if (contentLength !== null && contentLength <= 0) {
      return {
        ok: false,
        statusCode: res.status,
        contentType: ct,
        contentLength,
        reason: 'SWF file appears empty (0 bytes).',
        reasonJa: 'SWF ファイルが空（0バイト）です。',
      };
    }

    if (contentLength !== null && contentLength > RUFFLE_MAX_SWF_BYTES) {
      return {
        ok: false,
        statusCode: res.status,
        contentType: ct,
        contentLength,
        reason: `SWF exceeds 50 MB safety limit (${(contentLength / (1024 * 1024)).toFixed(1)} MB).`,
        reasonJa: `SWF が安全上限 50MB を超えています（${(contentLength / (1024 * 1024)).toFixed(1)} MB）。`,
      };
    }

    return {
      ok: true,
      statusCode: res.status,
      contentType: ct,
      contentLength,
    };
  } catch (err) {
    if (signal?.aborted) {
      return {
        ok: false,
        statusCode: 0,
        contentType: '',
        contentLength: null,
        reason: 'Aborted',
        reasonJa: '中断されました',
      };
    }
    const msg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      statusCode: 0,
      contentType: '',
      contentLength: null,
      reason: `Network/CORS check failed (${msg}). The server may block cross-origin opaque iframe access.`,
      reasonJa: `通信または CORS 確認に失敗しました（${msg}）。配信元が隔離 iframe からの取得を許可していない可能性があります。`,
    };
  }
}

export interface RuffleSrcDocOptions {
  swfUrl: string;
  nonce: string;
  initialVolume?: number;
  initialMuted?: boolean;
  letterbox?: 'on' | 'off';
  backgroundColor?: string;
  initialSharedObjectEntries?: Record<string, string>;
}

function safeJsonForScript(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

/**
 * Generates an isolated HTML document for `<iframe sandbox="allow-scripts allow-pointer-lock" srcDoc={...}>`.
 * Never grants allow-same-origin, never loads scripts from the parent origin, disables ExternalInterface.
 */
export function buildRuffleSandboxSrcDoc(opts: RuffleSrcDocOptions): string {
  const cfg = {
    channel: RUFFLE_CHANNEL,
    nonce: opts.nonce,
    cdnBase: RUFFLE_CDN_BASE,
    scriptUrl: RUFFLE_SCRIPT_URL,
    swfUrl: opts.swfUrl,
    volume: typeof opts.initialVolume === 'number' ? Math.max(0, Math.min(1, opts.initialVolume)) : 0.85,
    muted: Boolean(opts.initialMuted),
    letterbox: opts.letterbox === 'off' ? 'off' : 'on',
    backgroundColor: opts.backgroundColor || '#070a14',
    initialSoEntries:
      opts.initialSharedObjectEntries && typeof opts.initialSharedObjectEntries === 'object'
        ? opts.initialSharedObjectEntries
        : {},
  };

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval' https://cdn.jsdelivr.net; connect-src https:; img-src https: data: blob:; style-src 'unsafe-inline'; media-src https: data: blob:; worker-src blob:;" />
<title>Ruffle Isolated Player</title>
<style>
  html, body {
    margin: 0;
    padding: 0;
    width: 100%;
    height: 100%;
    overflow: hidden;
    background: ${safeJsonForScript(cfg.backgroundColor).replace(/^"|"$/g, '')};
    touch-action: manipulation;
  }
  #ruffle-mount {
    width: 100%;
    height: 100%;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  ruffle-player {
    width: 100% !important;
    height: 100% !important;
    display: block;
  }
</style>
</head>
<body>
<div id="ruffle-mount"></div>
<script>
(function() {
  var CFG = ${safeJsonForScript(cfg)};
  var player = null;
  var disposed = false;

  function emit(type, payload) {
    try {
      var msg = { channel: CFG.channel, nonce: CFG.nonce, type: type };
      if (payload) {
        for (var k in payload) {
          if (Object.prototype.hasOwnProperty.call(payload, k)) msg[k] = payload[k];
        }
      }
      window.parent.postMessage(msg, '*');
    } catch (_e) {}
  }

  // Confirm opaque origin cannot reach parent localStorage BEFORE installing virtual shim
  var storageIsolated = false;
  try {
    var _ls = window.localStorage;
    _ls.setItem('__glassium_probe__', '1');
    _ls.removeItem('__glassium_probe__');
    storageIsolated = false;
  } catch (_err) {
    storageIsolated = true;
  }

  // Install virtual in-memory localStorage shim backed by parent-mediated IndexedDB/Firestore via nonce postMessage
  var soStore = Object.create(null);
  var initialSo = CFG.initialSoEntries || {};
  for (var sk in initialSo) {
    if (Object.prototype.hasOwnProperty.call(initialSo, sk) && typeof initialSo[sk] === 'string') {
      soStore[sk] = initialSo[sk];
    }
  }
  var soSyncTimer = null;
  function snapshotSoStore() {
    var copy = {};
    var keys = Object.keys(soStore);
    for (var i = 0; i < keys.length; i++) {
      copy[keys[i]] = soStore[keys[i]];
    }
    return copy;
  }
  function scheduleSoSync(immediate) {
    if (soSyncTimer) {
      clearTimeout(soSyncTimer);
      soSyncTimer = null;
    }
    if (immediate) {
      emit('so-sync', { entries: snapshotSoStore() });
      return;
    }
    soSyncTimer = setTimeout(function() {
      soSyncTimer = null;
      emit('so-sync', { entries: snapshotSoStore() });
    }, 350);
  }
  var virtualLsInstalled = false;
  try {
    var virtualLocalStorage = {
      getItem: function(k) {
        var key = String(k);
        return Object.prototype.hasOwnProperty.call(soStore, key) ? soStore[key] : null;
      },
      setItem: function(k, v) {
        var key = String(k);
        var val = String(v);
        if (soStore[key] === val) return;
        soStore[key] = val;
        scheduleSoSync(false);
      },
      removeItem: function(k) {
        var key = String(k);
        if (!Object.prototype.hasOwnProperty.call(soStore, key)) return;
        delete soStore[key];
        scheduleSoSync(false);
      },
      clear: function() {
        soStore = Object.create(null);
        scheduleSoSync(false);
      },
      key: function(i) {
        var keys = Object.keys(soStore);
        return i >= 0 && i < keys.length ? keys[i] : null;
      },
      get length() {
        return Object.keys(soStore).length;
      }
    };
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      enumerable: true,
      get: function() { return virtualLocalStorage; }
    });
    virtualLsInstalled = true;
  } catch (_shimErr) {
    virtualLsInstalled = false;
  }

  emit('sandbox-check', {
    storageIsolated: storageIsolated,
    virtualStorageReady: virtualLsInstalled,
    origin: String(window.origin || 'null')
  });

  // Forward Ruffle console warnings/errors cleanly so unsupported AS3/site-lock notices are never swallowed
  var origWarn = console.warn;
  var origErr = console.error;
  console.warn = function() {
    try {
      var text = Array.prototype.slice.call(arguments).map(function(a) { return String(a); }).join(' ');
      if (text && /ruffle|action\\s*script|avm2|unsupported|sitelock|site.?lock|error/i.test(text)) {
        emit('warning', { message: text.slice(0, 320) });
      }
    } catch (_e) {}
    return origWarn.apply(console, arguments);
  };
  console.error = function() {
    try {
      var text = Array.prototype.slice.call(arguments).map(function(a) { return String(a); }).join(' ');
      if (text) emit('warning', { message: text.slice(0, 320), severity: 'error' });
    } catch (_e) {}
    return origErr.apply(console, arguments);
  };

  function applyAudio(vol, muted) {
    if (!player) return;
    try {
      if (typeof player.volume === 'number' || 'volume' in player) {
        player.volume = muted ? 0 : vol;
      }
    } catch (_e) {}
  }

  function disposePlayer() {
    disposed = true;
    try {
      if (soSyncTimer) scheduleSoSync(true);
    } catch (_e) {}
    try {
      if (player) {
        try { player.volume = 0; } catch (_e) {}
        try { if (typeof player.pause === 'function') player.pause(); } catch (_e) {}
        try { if (typeof player.remove === 'function') player.remove(); } catch (_e) {}
        player = null;
      }
      var mount = document.getElementById('ruffle-mount');
      if (mount) mount.innerHTML = '';
    } catch (_e) {}
  }

  window.addEventListener('message', function(ev) {
    if (ev.source !== window.parent) return;
    var d = ev.data;
    if (!d || typeof d !== 'object') return;
    if (d.channel !== CFG.channel || d.nonce !== CFG.nonce) return;

    if (d.type === 'set-audio') {
      if (typeof d.volume === 'number') CFG.volume = Math.max(0, Math.min(1, d.volume));
      if (typeof d.muted === 'boolean') CFG.muted = d.muted;
      applyAudio(CFG.volume, CFG.muted);
    } else if (d.type === 'pause') {
      try { if (player && typeof player.pause === 'function') player.pause(); } catch (_e) {}
    } else if (d.type === 'resume') {
      try { if (player && typeof player.play === 'function') player.play(); } catch (_e) {}
    } else if (d.type === 'dispose') {
      disposePlayer();
    }
  });

  window.addEventListener('error', function(ev) {
    emit('error', { message: (ev && ev.message) ? String(ev.message).slice(0, 320) : 'Runtime error in Ruffle sandbox' });
  });

  window.addEventListener('unhandledrejection', function(ev) {
    var msg = ev && ev.reason ? String(ev.reason.message || ev.reason) : 'Unhandled promise rejection';
    emit('error', { message: msg.slice(0, 320) });
  });

  // Configure version-pinned Ruffle before loading ruffle.js
  window.RufflePlayer = window.RufflePlayer || {};
  window.RufflePlayer.config = {
    publicPath: CFG.cdnBase,
    autoplay: 'on',
    unmuteOverlay: 'hidden',
    letterbox: CFG.letterbox,
    scale: 'showAll',
    allowScriptAccess: false,
    warnOnUnsupportedContent: true,
    showSwfDownload: false,
    contextMenu: 'off',
    splashScreen: false,
    maxExecutionDuration: 15,
    logLevel: 'warn',
    socketProxy: [],
    backgroundColor: CFG.backgroundColor
  };

  emit('loading-runtime', {});
  var script = document.createElement('script');
  script.src = CFG.scriptUrl;
  script.crossOrigin = 'anonymous';
  script.async = true;
  script.onerror = function() {
    if (disposed) return;
    emit('error', { message: 'Failed to load Ruffle runtime from pinned CDN.' });
  };
  script.onload = function() {
    if (disposed) return;
    try {
      var ruffle = window.RufflePlayer && window.RufflePlayer.newest();
      if (!ruffle) {
        emit('error', { message: 'RufflePlayer.newest() returned empty.' });
        return;
      }
      player = ruffle.createPlayer();
      player.style.width = '100%';
      player.style.height = '100%';
      var mount = document.getElementById('ruffle-mount');
      mount.innerHTML = '';
      mount.appendChild(player);

      emit('loading-swf', {});
      player.ruffle().load({
        url: CFG.swfUrl,
        allowScriptAccess: false,
        autoplay: 'on',
        unmuteOverlay: 'hidden',
        letterbox: CFG.letterbox,
        scale: 'showAll',
        warnOnUnsupportedContent: true,
        backgroundColor: CFG.backgroundColor
      }).then(function() {
        if (disposed) return;
        applyAudio(CFG.volume, CFG.muted);
        emit('ready', { storageIsolated: storageIsolated });
      }).catch(function(err) {
        if (disposed) return;
        emit('error', { message: (err && err.message ? err.message : String(err)).slice(0, 320) });
      });
    } catch (err) {
      emit('error', { message: (err && err.message ? err.message : String(err)).slice(0, 320) });
    }
  };
  document.head.appendChild(script);
})();
</script>
</body>
</html>`;
}
