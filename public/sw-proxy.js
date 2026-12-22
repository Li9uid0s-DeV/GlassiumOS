// =========================================================================
// GlassiumOS 5 — Unified Ultraviolet (/uv/service/) & Scramjet (/scramjet/service/)
// + BareMux / Wisp v1 / Bare v3 Service Worker Proxy Engine
// Canonical Service Worker source: public/sw-proxy.js (root duplicate removed)
// Supports both root (/) and subdirectory deployments (/GlassiumOS/)
// =========================================================================
const SW_VERSION = 'glassium-wisp-uv-scramjet-v6.1';
const DEFAULT_BACKEND_SERVER = 'https://backend-fnys.onrender.com';
const DEFAULT_WISP_SERVER = 'wss://backend-fnys.onrender.com/wisp/';
const DEFAULT_BARE_SERVER = 'https://backend-fnys.onrender.com/bare/';
const OBSOLETE_BACKEND_HOSTS = ['glassiumos-backend-2.onrender.com'];
const SW_CONFIG_DB_NAME = '$glassium_sw_config';
const SW_CONFIG_STORE_NAME = 'config';

function getSwBasePath() {
  try {
    if (self.registration && self.registration.scope) {
      const p = new URL(self.registration.scope).pathname;
      return p.endsWith('/') ? p : p + '/';
    }
  } catch {
    // ignore
  }
  try {
    const path = (self.location && self.location.pathname) || '/';
    const idx = path.lastIndexOf('/');
    return idx >= 0 ? path.slice(0, idx + 1) : '/';
  } catch {
    return '/';
  }
}

const BASE_PATH = getSwBasePath();

function isObsoleteHost(hostname) {
  const h = String(hostname || '').trim().toLowerCase();
  if (!h) return true;
  return OBSOLETE_BACKEND_HOSTS.some((oldHost) => h === oldHost || h.endsWith('.' + oldHost));
}

function isLocalDevHost(hostname) {
  const h = String(hostname || '').trim().toLowerCase();
  return (
    h === 'localhost' ||
    h === '127.0.0.1' ||
    h.startsWith('192.168.') ||
    h.startsWith('10.')
  );
}

function validateSwHttpsUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return { ok: false, reason: 'invalid_type', obsolete: false };
  const trimmed = rawUrl.trim();
  if (!trimmed) return { ok: false, reason: 'empty', obsolete: false };
  try {
    const parsed = new URL(trimmed);
    if (isObsoleteHost(parsed.hostname)) {
      return { ok: false, reason: 'obsolete_host', obsolete: true };
    }
    if (parsed.protocol === 'https:') {
      return { ok: true, url: parsed.href, obsolete: false };
    }
    if (parsed.protocol === 'http:' && isLocalDevHost(parsed.hostname)) {
      return { ok: true, url: parsed.href, obsolete: false };
    }
    return { ok: false, reason: 'https_required', obsolete: false };
  } catch {
    const bareHost = trimmed.replace(/^[a-z][a-z0-9+.-]*:\/\//i, '').split(/[/?#:]/)[0] || '';
    return {
      ok: false,
      reason: isObsoleteHost(bareHost) ? 'obsolete_host' : 'invalid_url',
      obsolete: isObsoleteHost(bareHost),
    };
  }
}

function validateSwWispUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return { ok: false, reason: 'invalid_type', obsolete: false };
  const trimmed = rawUrl.trim();
  if (!trimmed) return { ok: false, reason: 'empty', obsolete: false };
  try {
    const parsed = new URL(trimmed);
    if (isObsoleteHost(parsed.hostname)) {
      return { ok: false, reason: 'obsolete_host', obsolete: true };
    }
    if (parsed.protocol === 'wss:') {
      return { ok: true, url: parsed.href, obsolete: false };
    }
    if (parsed.protocol === 'https:') {
      parsed.protocol = 'wss:';
      return { ok: true, url: parsed.href, obsolete: false };
    }
    if ((parsed.protocol === 'ws:' || parsed.protocol === 'http:') && isLocalDevHost(parsed.hostname)) {
      parsed.protocol = 'ws:';
      return { ok: true, url: parsed.href, obsolete: false };
    }
    return { ok: false, reason: 'wss_or_https_required', obsolete: false };
  } catch {
    const bareHost = trimmed.replace(/^[a-z][a-z0-9+.-]*:\/\//i, '').split(/[/?#:]/)[0] || '';
    return {
      ok: false,
      reason: isObsoleteHost(bareHost) ? 'obsolete_host' : 'invalid_url',
      obsolete: isObsoleteHost(bareHost),
    };
  }
}

let activeConfig = {
  wispServer: DEFAULT_WISP_SERVER,
  bareServer: DEFAULT_BARE_SERVER,
  backendServer: DEFAULT_BACKEND_SERVER,
  engine: 'scramjet', // 'scramjet' | 'ultraviolet'
  relayNode: 'auto',
};

function saveSwConfigToIDB(cfg) {
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(SW_CONFIG_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(SW_CONFIG_STORE_NAME)) {
          db.createObjectStore(SW_CONFIG_STORE_NAME);
        }
      };
      req.onsuccess = () => {
        try {
          const db = req.result;
          const tx = db.transaction(SW_CONFIG_STORE_NAME, 'readwrite');
          tx.objectStore(SW_CONFIG_STORE_NAME).put(cfg, 'activeConfig');
          tx.oncomplete = () => resolve(true);
          tx.onerror = () => resolve(false);
        } catch {
          resolve(false);
        }
      };
      req.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

function loadSwConfigFromIDB() {
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(SW_CONFIG_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(SW_CONFIG_STORE_NAME)) {
          db.createObjectStore(SW_CONFIG_STORE_NAME);
        }
      };
      req.onsuccess = () => {
        try {
          const db = req.result;
          const tx = db.transaction(SW_CONFIG_STORE_NAME, 'readonly');
          const getReq = tx.objectStore(SW_CONFIG_STORE_NAME).get('activeConfig');
          getReq.onsuccess = () => {
            const stored = getReq.result;
            if (stored && typeof stored === 'object') {
              const wispCheck = validateSwWispUrl(stored.wispServer);
              const bareCheck = validateSwHttpsUrl(stored.bareServer);
              const backendCheck = validateSwHttpsUrl(stored.backendServer);
              activeConfig = {
                wispServer: wispCheck.ok ? wispCheck.url : DEFAULT_WISP_SERVER,
                bareServer: bareCheck.ok ? bareCheck.url : DEFAULT_BARE_SERVER,
                backendServer: backendCheck.ok ? backendCheck.url.replace(/\/+$/, '') : DEFAULT_BACKEND_SERVER,
                engine: stored.engine === 'ultraviolet' ? 'ultraviolet' : 'scramjet',
                relayNode: typeof stored.relayNode === 'string' ? stored.relayNode : 'auto',
              };
            }
            resolve(activeConfig);
          };
          getReq.onerror = () => resolve(activeConfig);
        } catch {
          resolve(activeConfig);
        }
      };
      req.onerror = () => resolve(activeConfig);
    } catch {
      resolve(activeConfig);
    }
  });
}

const swConfigReadyPromise = loadSwConfigFromIDB();

// =========================================================================
// 1. Load Official Ultraviolet (UVServiceWorker) & Scramjet (ScramjetServiceWorker)
// =========================================================================
try {
  importScripts(BASE_PATH + 'uv/uv.bundle.js');
  importScripts(BASE_PATH + 'uv/uv.config.js');
  importScripts((self.__uv$config && self.__uv$config.sw) || BASE_PATH + 'uv/uv.sw.js');
} catch (err) {
  console.warn('[sw-proxy] Ultraviolet SW script load warning:', err);
}

try {
  importScripts(BASE_PATH + 'scramjet/scramjet.config.js');
  importScripts(BASE_PATH + 'scramjet/scramjet.all.js');
} catch (err) {
  console.warn('[sw-proxy] Scramjet SW script load warning:', err);
}

let uvSw = null;
try {
  if (typeof UVServiceWorker !== 'undefined') {
    uvSw = new UVServiceWorker(self.__uv$config);
  }
} catch (err) {
  console.warn('[sw-proxy] UVServiceWorker init warning:', err);
}

let scramjetSw = null;
try {
  if (typeof $scramjetLoadWorker === 'function') {
    const sjWorkerMod = $scramjetLoadWorker();
    if (sjWorkerMod && sjWorkerMod.ScramjetServiceWorker) {
      scramjetSw = new sjWorkerMod.ScramjetServiceWorker();
    }
  } else if (typeof ScramjetServiceWorker !== 'undefined') {
    scramjetSw = new ScramjetServiceWorker();
  }
} catch (err) {
  console.warn('[sw-proxy] ScramjetServiceWorker init warning:', err);
}

let scramjetInitPromise = null;

async function seedScramjetConfigInIDB(cfg) {
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open('$scramjet', 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        const stores = ['config', 'cookies', 'redirectTrackers', 'referrerPolicies', 'publicSuffixList'];
        for (const name of stores) {
          if (!db.objectStoreNames.contains(name)) {
            db.createObjectStore(name);
          }
        }
      };
      req.onsuccess = () => {
        try {
          const db = req.result;
          const tx = db.transaction('config', 'readwrite');
          tx.objectStore('config').put(cfg, 'config');
          tx.oncomplete = () => resolve(true);
          tx.onerror = () => resolve(false);
        } catch {
          resolve(false);
        }
      };
      req.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

function buildSerializableScramjetConfig() {
  const baseCfg = self.__scramjet$config || {};
  const encodeFn =
    (baseCfg.codec && baseCfg.codec.encode) ||
    function (url) {
      return url ? encodeURIComponent(String(url)) : '';
    };
  const decodeFn =
    (baseCfg.codec && baseCfg.codec.decode) ||
    function (url) {
      if (!url) return '';
      try {
        return decodeURIComponent(String(url));
      } catch {
        return String(url);
      }
    };

  return {
    prefix: baseCfg.prefix || BASE_PATH + 'scramjet/service/',
    globals: {
      wrapfn: '$scramjet$wrap',
      wrappropertybase: '$scramjet__',
      wrappropertyfn: '$scramjet$prop',
      cleanrestfn: '$scramjet$clean',
      importfn: '$scramjet$import',
      rewritefn: '$scramjet$rewrite',
      metafn: '$scramjet$meta',
      setrealmfn: '$scramjet$setrealm',
      pushsourcemapfn: '$scramjet$pushsourcemap',
      trysetfn: '$scramjet$tryset',
      templocid: '$scramjet$temploc',
      tempunusedid: '$scramjet$tempunused',
    },
    files: {
      wasm: (baseCfg.files && baseCfg.files.wasm) || BASE_PATH + 'scramjet/scramjet.wasm.wasm',
      all: (baseCfg.files && baseCfg.files.all) || BASE_PATH + 'scramjet/scramjet.all.js',
      sync: (baseCfg.files && baseCfg.files.sync) || BASE_PATH + 'scramjet/scramjet.sync.js',
    },
    flags: {
      serviceworkers: false,
      syncxhr: false,
      strictRewrites: true,
      rewriterLogs: false,
      captureErrors: true,
      cleanErrors: false,
      scramitize: false,
      sourcemaps: true,
      destructureRewrites: false,
      interceptDownloads: false,
      allowInvalidJs: true,
      allowFailedIntercepts: true,
    },
    siteFlags: {},
    codec: {
      encode: encodeFn.toString(),
      decode: decodeFn.toString(),
    },
  };
}

async function ensureScramjetSwReady() {
  if (!scramjetSw) return false;
  if (scramjetSw.config) return true;
  if (scramjetInitPromise) return scramjetInitPromise;

  scramjetInitPromise = (async () => {
    try {
      await scramjetSw.loadConfig();
      if (scramjetSw.config) return true;
    } catch {
      // IDB might not have config yet
    }
    try {
      const cfg = buildSerializableScramjetConfig();
      await seedScramjetConfigInIDB(cfg);
      await scramjetSw.loadConfig();
      return Boolean(scramjetSw.config);
    } catch {
      return false;
    } finally {
      scramjetInitPromise = null;
    }
  })();

  return scramjetInitPromise;
}

// =========================================================================
// 2. Fallback URL Codecs & Path Helpers (Subdirectory + Custom Domain Safe)
// =========================================================================
const clientSessionMap = new Map();

function uvEncodeUrl(url) {
  if (!url) return '';
  if (self.__uv$config && typeof self.__uv$config.encodeUrl === 'function') {
    return self.__uv$config.encodeUrl(String(url));
  }
  return encodeURIComponent(
    String(url)
      .split('')
      .map((ch, idx) => (idx % 2 ? String.fromCharCode(ch.charCodeAt(0) ^ 2) : ch))
      .join('')
  );
}

function uvDecodeUrl(encoded) {
  if (!encoded) return '';
  let raw = String(encoded).replace(/^\/+/, '');
  if (raw.startsWith('uv://')) raw = raw.slice(5);
  try {
    let queryTail = '';
    const qIdx = raw.indexOf('?');
    if (qIdx !== -1 && !raw.slice(0, qIdx).includes('://')) {
      queryTail = raw.slice(qIdx);
      raw = raw.slice(0, qIdx);
    }
    if (self.__uv$config && typeof self.__uv$config.decodeUrl === 'function' && /^hvtr/i.test(raw)) {
      return self.__uv$config.decodeUrl(raw) + queryTail;
    }
    if (/^hvtr/i.test(raw)) {
      const unescaped = decodeURIComponent(raw);
      return (
        unescaped
          .split('')
          .map((ch, idx) => (idx % 2 ? String.fromCharCode(ch.charCodeAt(0) ^ 2) : ch))
          .join('') + queryTail
      );
    }
    return decodeURIComponent(raw) + queryTail;
  } catch {
    return raw;
  }
}

function scramjetEncodeUrl(url) {
  if (!url) return '';
  if (self.__scramjet$config && typeof self.__scramjet$config.encodeUrl === 'function') {
    return self.__scramjet$config.encodeUrl(String(url));
  }
  return encodeURIComponent(String(url));
}

function scramjetDecodeUrl(encoded) {
  if (!encoded) return '';
  let raw = String(encoded).replace(/^\/+/, '');
  if (raw.startsWith('scramjet://')) raw = raw.slice(11);
  try {
    let queryTail = '';
    const qIdx = raw.indexOf('?');
    if (qIdx !== -1 && !raw.slice(0, qIdx).includes('://')) {
      queryTail = raw.slice(qIdx);
      raw = raw.slice(0, qIdx);
    }
    return decodeURIComponent(raw) + queryTail;
  } catch {
    return raw;
  }
}

function getUvPrefix() {
  return (self.__uv$config && self.__uv$config.prefix) || BASE_PATH + 'uv/service/';
}

function getScramjetPrefix() {
  return (self.__scramjet$config && self.__scramjet$config.prefix) || BASE_PATH + 'scramjet/service/';
}

function buildServiceProxyPath(targetUrl, engine) {
  if (engine === 'ultraviolet') {
    return getUvPrefix() + uvEncodeUrl(targetUrl);
  }
  return getScramjetPrefix() + scramjetEncodeUrl(targetUrl);
}

function isProxyRuntimeOrHostAsset(pathname, searchParams) {
  if (!pathname) return true;
  if (searchParams && searchParams.has('__os_direct')) return true;

  const uvPrefix = getUvPrefix();
  const sjPrefix = getScramjetPrefix();
  const sjWasm = (self.__scramjet$config && self.__scramjet$config.files && self.__scramjet$config.files.wasm) || BASE_PATH + 'scramjet/scramjet.wasm.wasm';

  // Scramjet expects its WASM URL to be transformed by ScramjetServiceWorker when requested by a proxied page
  if (pathname === sjWasm) {
    return false;
  }
  if (pathname.startsWith(uvPrefix) || pathname.startsWith(sjPrefix)) {
    return false;
  }
  if (pathname.includes('/uv/service/') || pathname.includes('/scramjet/service/')) {
    return false;
  }

  // Static proxy libraries & BareMux/Epoxy/Bare scripts MUST NEVER be intercepted as proxied sites
  if (
    pathname.startsWith(BASE_PATH + 'uv/') ||
    pathname.startsWith(BASE_PATH + 'scramjet/') && /\.(js|mjs|json|map)$/i.test(pathname) ||
    pathname.startsWith(BASE_PATH + 'baremux/') ||
    pathname.startsWith(BASE_PATH + 'epoxy/') ||
    pathname.startsWith(BASE_PATH + 'bare/') ||
    pathname.startsWith(BASE_PATH + 'assets/') ||
    pathname.startsWith(BASE_PATH + 'src/') ||
    pathname.startsWith(BASE_PATH + '@') ||
    pathname.startsWith(BASE_PATH + 'node_modules/') ||
    pathname.startsWith(BASE_PATH + 'api/') ||
    pathname === BASE_PATH ||
    pathname === BASE_PATH + 'index.html' ||
    pathname === BASE_PATH + 'sw-proxy.js' ||
    pathname === BASE_PATH + 'favicon.svg' ||
    pathname === BASE_PATH + 'site.svg' ||
    pathname === BASE_PATH + 'index.svg'
  ) {
    return true;
  }

  // Allow legacy /scramjet/<encoded> URLs without extension
  if (pathname.startsWith(BASE_PATH + 'scramjet/')) {
    return false;
  }

  if (
    /\.(?:js|mjs|css|ts|tsx|svg|png|jpg|jpeg|webp|woff|woff2|json|mp3|m4a|flac|ogg|wav|mp4|wasm)$/i.test(pathname)
  ) {
    return true;
  }

  return false;
}

function extractTargetFromPath(urlObj) {
  const pathname = urlObj.pathname;
  const uvPrefix = getUvPrefix();
  const sjPrefix = getScramjetPrefix();

  if (pathname.startsWith(uvPrefix)) {
    let decoded = uvDecodeUrl(pathname.slice(uvPrefix.length));
    if (urlObj.search && !decoded.includes('?')) decoded += urlObj.search;
    return { targetUrl: decoded, engine: 'ultraviolet' };
  }

  if (pathname.startsWith(sjPrefix)) {
    let decoded = scramjetDecodeUrl(pathname.slice(sjPrefix.length));
    if (urlObj.search && !decoded.includes('?')) decoded += urlObj.search;
    return { targetUrl: decoded, engine: 'scramjet' };
  }

  const uvMatch = pathname.match(/\/uv\/service\/(.+)$/);
  if (uvMatch && uvMatch[1]) {
    let decoded = uvDecodeUrl(uvMatch[1]);
    if (urlObj.search && !decoded.includes('?')) decoded += urlObj.search;
    return { targetUrl: decoded, engine: 'ultraviolet' };
  }

  const sjServiceMatch = pathname.match(/\/scramjet\/service\/(.+)$/);
  if (sjServiceMatch && sjServiceMatch[1]) {
    let decoded = scramjetDecodeUrl(sjServiceMatch[1]);
    if (urlObj.search && !decoded.includes('?')) decoded += urlObj.search;
    return { targetUrl: decoded, engine: 'scramjet' };
  }

  const sjLegacyMatch = pathname.match(/\/scramjet\/(.+)$/);
  if (sjLegacyMatch && sjLegacyMatch[1] && !/\.(?:js|mjs|wasm|json)$/i.test(sjLegacyMatch[1])) {
    let decoded = scramjetDecodeUrl(sjLegacyMatch[1]);
    if (urlObj.search && !decoded.includes('?')) decoded += urlObj.search;
    return { targetUrl: decoded, engine: 'scramjet' };
  }

  return null;
}

function extractTargetFromRefererOrClient(request, urlObj) {
  if (request.referrer) {
    try {
      const refUrl = new URL(request.referrer);
      const refInfo = extractTargetFromPath(refUrl);
      if (refInfo && refInfo.targetUrl) {
        const baseTarget = new URL(
          refInfo.targetUrl.startsWith('http') ? refInfo.targetUrl : 'https://' + refInfo.targetUrl
        );
        let relPath = urlObj.pathname;
        if (BASE_PATH !== '/' && relPath.startsWith(BASE_PATH)) {
          relPath = '/' + relPath.slice(BASE_PATH.length);
        }
        const resolved = new URL(relPath + urlObj.search, baseTarget.origin).href;
        return { targetUrl: resolved, engine: refInfo.engine };
      }
    } catch {
      // ignore
    }
  }

  if (request.clientId && clientSessionMap.has(request.clientId)) {
    const sess = clientSessionMap.get(request.clientId);
    if (sess && sess.origin) {
      try {
        let relPath = urlObj.pathname;
        if (BASE_PATH !== '/' && relPath.startsWith(BASE_PATH)) {
          relPath = '/' + relPath.slice(BASE_PATH.length);
        }
        const resolved = new URL(relPath + urlObj.search, sess.origin).href;
        return { targetUrl: resolved, engine: sess.engine || activeConfig.engine };
      } catch {
        // ignore
      }
    }
  }

  return null;
}

// =========================================================================
// 3. Fallback Rewriter + Bare v3 / CORS Relay (for browsers without SharedWorker)
// =========================================================================
function rewriteCssUrls(cssText, baseTargetUrl, engine) {
  if (!cssText || typeof cssText !== 'string') return cssText;
  let baseObj;
  try {
    baseObj = new URL(baseTargetUrl);
  } catch {
    return cssText;
  }

  return cssText.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/gi, (full, quote, rawUrl) => {
    const trimmed = rawUrl.trim();
    if (
      !trimmed ||
      trimmed.startsWith('data:') ||
      trimmed.startsWith('blob:') ||
      trimmed.startsWith('#') ||
      trimmed.includes('/uv/service/') ||
      trimmed.includes('/scramjet/')
    ) {
      return full;
    }
    try {
      const abs = new URL(trimmed, baseObj.href).href;
      return `url(${quote}${buildServiceProxyPath(abs, engine)}${quote})`;
    } catch {
      return full;
    }
  });
}

function buildFallbackInjectedRuntime(targetUrlObj, engine, wispServer) {
  const originStr = targetUrlObj.origin;
  const hrefStr = targetUrlObj.href;
  const uvPref = getUvPrefix();
  const sjPref = getScramjetPrefix();

  return `<script data-proxy-runtime="${engine}">
(function() {
  var TARGET_ORIGIN = ${JSON.stringify(originStr)};
  var TARGET_HREF = ${JSON.stringify(hrefStr)};
  var PROXY_ENGINE = ${JSON.stringify(engine)};
  var UV_PREFIX = ${JSON.stringify(uvPref)};
  var SJ_PREFIX = ${JSON.stringify(sjPref)};
  var WISP_SERVER = ${JSON.stringify(wispServer)};

  window.__GLASSIUM_SW_PROXY__ = true;
  window.__ORIGIN_URL__ = TARGET_HREF;
  window.__WISP_SERVER__ = WISP_SERVER;

  function uvEncode(str) {
    if (!str) return '';
    return encodeURIComponent(
      String(str)
        .split('')
        .map(function(ch, idx) { return idx % 2 ? String.fromCharCode(ch.charCodeAt(0) ^ 2) : ch; })
        .join('')
    );
  }

  function toProxyUrl(inputUrl) {
    if (!inputUrl || typeof inputUrl !== 'string') return inputUrl;
    var trimmed = inputUrl.trim();
    if (
      !trimmed ||
      trimmed.startsWith('data:') ||
      trimmed.startsWith('blob:') ||
      trimmed.startsWith('javascript:') ||
      trimmed.startsWith('mailto:') ||
      trimmed.startsWith('#') ||
      trimmed.indexOf('/uv/service/') !== -1 ||
      trimmed.indexOf('/scramjet/') !== -1
    ) {
      return inputUrl;
    }
    try {
      var resolved = new URL(trimmed, TARGET_HREF);
      if (resolved.origin === window.location.origin) {
        resolved = new URL(resolved.pathname + resolved.search + resolved.hash, TARGET_ORIGIN);
      }
      if (PROXY_ENGINE === 'ultraviolet') {
        return UV_PREFIX + uvEncode(resolved.href);
      }
      return SJ_PREFIX + encodeURIComponent(resolved.href);
    } catch (e) {
      return inputUrl;
    }
  }

  var origFetch = window.fetch;
  if (origFetch) {
    window.fetch = function(input, init) {
      try {
        if (typeof input === 'string') input = toProxyUrl(input);
        else if (input instanceof URL) input = toProxyUrl(input.href);
        else if (input && typeof input === 'object' && typeof input.url === 'string') {
          input = new Request(toProxyUrl(input.url), input);
        }
      } catch (e) {}
      return origFetch.call(this, input, init);
    };
  }

  var origXhrOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function(method, url, async, user, password) {
    try {
      if (typeof url === 'string') url = toProxyUrl(url);
      else if (url && typeof url.href === 'string') url = toProxyUrl(url.href);
    } catch (e) {}
    return origXhrOpen.call(this, method, url, async !== false, user, password);
  };

  document.addEventListener('click', function(e) {
    var a = e.target && e.target.closest ? e.target.closest('a') : null;
    if (!a) return;
    var rawHref = a.getAttribute('data-orig-href') || a.getAttribute('href');
    if (!rawHref || rawHref.startsWith('#') || rawHref.startsWith('javascript:')) return;
    if (rawHref.indexOf('/uv/service/') !== -1 || rawHref.indexOf('/scramjet/') !== -1) return;
    e.preventDefault();
    try {
      var abs = new URL(rawHref, TARGET_HREF).href;
      window.parent.postMessage({ type: 'LIQUID_BROWSER_NAV', url: abs }, '*');
      window.location.href = toProxyUrl(abs);
    } catch (err) {}
  }, true);
})();
</script>`;
}

function rewriteHtmlDocument(rawHtml, targetUrlStr, engine, wispServer) {
  let targetUrl;
  try {
    targetUrl = new URL(targetUrlStr.startsWith('http') ? targetUrlStr : 'https://' + targetUrlStr);
  } catch {
    return rawHtml;
  }

  let html = rawHtml
    .replace(/<meta[^>]*http-equiv=["']?Content-Security-Policy["']?[^>]*>/gi, '')
    .replace(/<meta[^>]*http-equiv=["']?X-Frame-Options["']?[^>]*>/gi, '')
    .replace(/\sintegrity=["'][^"']*["']/gi, '')
    .replace(/\scrossorigin=["'][^"']*["']/gi, '');

  html = html.replace(
    /(<(?:script|link|img|audio|video|source|iframe|embed|a|form)\b[^>]*?\s)(src|href|action)=(["'])([^"']+)\3/gi,
    (fullMatch, tagPrefix, attrName, quote, attrVal) => {
      const trimmed = attrVal.trim();
      if (
        !trimmed ||
        trimmed.startsWith('data:') ||
        trimmed.startsWith('blob:') ||
        trimmed.startsWith('javascript:') ||
        trimmed.startsWith('mailto:') ||
        trimmed.startsWith('#') ||
        trimmed.includes('/uv/service/') ||
        trimmed.includes('/scramjet/')
      ) {
        return fullMatch;
      }
      try {
        const resolved = new URL(trimmed, targetUrl.href).href;
        const proxied = buildServiceProxyPath(resolved, engine);
        const origAttr =
          attrName.toLowerCase() === 'href'
            ? ` data-orig-href=${quote}${trimmed}${quote}`
            : attrName.toLowerCase() === 'action'
            ? ` data-orig-action=${quote}${trimmed}${quote}`
            : '';
        return `${tagPrefix}${attrName}=${quote}${proxied}${quote}${origAttr}`;
      } catch {
        return fullMatch;
      }
    }
  );

  html = rewriteCssUrls(html, targetUrl.href, engine);
  const runtimeScript = buildFallbackInjectedRuntime(targetUrl, engine, wispServer);

  if (/<head[^>]*>/i.test(html)) {
    html = html.replace(/<head[^>]*>/i, (match) => match + runtimeScript);
  } else if (/<html[^>]*>/i.test(html)) {
    html = html.replace(/<html[^>]*>/i, (match) => match + '<head>' + runtimeScript + '</head>');
  } else {
    html = '<!DOCTYPE html><html><head>' + runtimeScript + '</head><body>' + html + '</body></html>';
  }

  return html;
}

async function fetchUpstreamViaBareAndRelays(targetUrlStr, request) {
  const cleanTarget = targetUrlStr.startsWith('http') ? targetUrlStr : 'https://' + targetUrlStr;
  const method = request ? request.method || 'GET' : 'GET';
  const acceptHeader = (request && request.headers && request.headers.get('accept')) || '*/*';

  await swConfigReadyPromise;

  // Transport 1: Direct TOMPHTTP Bare v3 Server (https://backend-fnys.onrender.com/bare/v3/)
  try {
    const targetUrlObj = new URL(cleanTarget);
    const bareCheck = validateSwHttpsUrl(activeConfig.bareServer);
    const safeBareBase = bareCheck.ok ? bareCheck.url : DEFAULT_BARE_SERVER;
    const bareEndpoint = safeBareBase.replace(/\/+$/, '') + '/v3/';
    const bareHeaders = {
      Accept: acceptHeader,
      Host: targetUrlObj.host,
      'User-Agent': navigator.userAgent || 'Mozilla/5.0',
    };
    const bareInit = {
      method: method === 'HEAD' ? 'GET' : method,
      mode: 'cors',
      headers: {
        'x-bare-url': cleanTarget,
        'x-bare-headers': JSON.stringify(bareHeaders),
      },
      signal: AbortSignal.timeout(12000),
    };
    if (method !== 'GET' && method !== 'HEAD' && request) {
      try {
        bareInit.body = await request.clone().arrayBuffer();
      } catch {
        // ignore
      }
    }
    const bareRes = await fetch(bareEndpoint, bareInit);
    if (bareRes.ok) {
      let innerHeaders = {};
      try {
        innerHeaders = JSON.parse(bareRes.headers.get('x-bare-headers') || '{}');
      } catch {
        // ignore
      }
      const cType =
        innerHeaders['content-type'] ||
        innerHeaders['Content-Type'] ||
        bareRes.headers.get('content-type') ||
        'text/html; charset=utf-8';
      const status = parseInt(bareRes.headers.get('x-bare-status') || '200', 10) || 200;
      const buf = await bareRes.arrayBuffer();
      if (buf.byteLength > 0) {
        return {
          buffer: buf,
          contentType: cType,
          status,
          finalUrl: cleanTarget,
          transport: 'bare-v3 (' + bareEndpoint + ')',
        };
      }
    }
  } catch {
    // Fall through to CORS edge relays
  }

  // Transport 2: CorsProxy.io
  try {
    const cpRes = await fetch('https://corsproxy.io/?url=' + encodeURIComponent(cleanTarget), {
      signal: AbortSignal.timeout(7500),
    });
    if (cpRes.ok) {
      const cType = cpRes.headers.get('content-type') || 'text/html; charset=utf-8';
      const buf = await cpRes.arrayBuffer();
      if (buf.byteLength > 0) {
        return { buffer: buf, contentType: cType, status: cpRes.status, finalUrl: cleanTarget, transport: 'corsproxy-edge' };
      }
    }
  } catch {
    // ignore
  }

  // Transport 3: AllOrigins Raw
  try {
    const aoRaw = await fetch('https://api.allorigins.win/raw?url=' + encodeURIComponent(cleanTarget), {
      signal: AbortSignal.timeout(7500),
    });
    if (aoRaw.ok) {
      const cType = aoRaw.headers.get('content-type') || 'text/html; charset=utf-8';
      const buf = await aoRaw.arrayBuffer();
      if (buf.byteLength > 0) {
        return { buffer: buf, contentType: cType, status: aoRaw.status, finalUrl: cleanTarget, transport: 'allorigins-raw' };
      }
    }
  } catch {
    // ignore
  }

  return null;
}

async function isInternalEngineErrorResponse(res, engine) {
  if (!res || res.status !== 500) return false;
  try {
    const clone = res.clone();
    const text = await clone.text();
    if (engine === 'ultraviolet') {
      return text.includes('uvHostname') || text.includes('bare-mux') || text.includes('there are no bare clients');
    }
    return text.includes('<title>Scramjet</title>') || text.includes('errorTrace') || text.includes('bare-mux') || text.includes('there are no bare clients');
  } catch {
    return false;
  }
}

// =========================================================================
// 4. Service Worker Lifecycle & Message Listener
// =========================================================================
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      try {
        const cacheNames = await caches.keys();
        await Promise.all(cacheNames.map((name) => caches.delete(name)));
      } catch {
        // ignore
      }
      await self.clients.claim();
    })()
  );
});

self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data || typeof data !== 'object') return;

  if (data.type === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }

  if (data.type === 'CONFIGURE_WISP_SW') {
    const rejected = [];

    if (typeof data.wispServer === 'string' && data.wispServer.trim()) {
      const check = validateSwWispUrl(data.wispServer);
      if (check.ok) {
        activeConfig.wispServer = check.url;
      } else {
        rejected.push({ field: 'wispServer', reason: check.reason });
        if (check.obsolete) {
          activeConfig.wispServer = DEFAULT_WISP_SERVER;
        }
      }
    }

    if (typeof data.bareServer === 'string' && data.bareServer.trim()) {
      const check = validateSwHttpsUrl(data.bareServer);
      if (check.ok) {
        activeConfig.bareServer = check.url;
      } else {
        rejected.push({ field: 'bareServer', reason: check.reason });
        if (check.obsolete) {
          activeConfig.bareServer = DEFAULT_BARE_SERVER;
        }
      }
    }

    if (typeof data.backendServer === 'string' && data.backendServer.trim()) {
      const check = validateSwHttpsUrl(data.backendServer);
      if (check.ok) {
        activeConfig.backendServer = check.url.replace(/\/+$/, '');
      } else {
        rejected.push({ field: 'backendServer', reason: check.reason });
        if (check.obsolete) {
          activeConfig.backendServer = DEFAULT_BACKEND_SERVER;
        }
      }
    }

    if (data.engine === 'ultraviolet' || data.engine === 'scramjet') {
      activeConfig.engine = data.engine;
    }
    if (typeof data.relayNode === 'string') {
      activeConfig.relayNode = data.relayNode;
    }

    saveSwConfigToIDB(activeConfig).catch(() => {});

    if (event.source && typeof event.source.postMessage === 'function') {
      event.source.postMessage({
        type: 'WISP_SW_CONFIGURED',
        version: SW_VERSION,
        basePath: BASE_PATH,
        config: activeConfig,
        rejected,
      });
    }
  }
});

// =========================================================================
// 5. Unified Fetch Router: UVServiceWorker + ScramjetServiceWorker + Fallback
// =========================================================================
function stripFrameBlockingHeaders(res) {
  if (!res) return res;
  try {
    const newHeaders = new Headers(res.headers);
    newHeaders.delete('x-frame-options');
    newHeaders.delete('content-security-policy');
    newHeaders.delete('content-security-policy-report-only');
    newHeaders.set('cross-origin-resource-policy', 'cross-origin');
    return new Response(res.body, {
      status: res.status,
      statusText: res.statusText,
      headers: newHeaders,
    });
  } catch {
    return res;
  }
}

self.addEventListener('fetch', (event) => {
  if (event.request.destination === 'audio' || event.request.destination === 'video') {
    const reqUrlCheck = new URL(event.request.url);
    if (!reqUrlCheck.pathname.includes('/uv/service/') && !reqUrlCheck.pathname.includes('/scramjet/')) {
      return;
    }
  }

  const reqUrl = new URL(event.request.url);
  if (reqUrl.origin !== self.location.origin) {
    return;
  }

  if (isProxyRuntimeOrHostAsset(reqUrl.pathname, reqUrl.searchParams)) {
    return;
  }

  const uvPrefix = getUvPrefix();
  const sjPrefix = getScramjetPrefix();
  const sjWasmPath = (self.__scramjet$config && self.__scramjet$config.files && self.__scramjet$config.files.wasm) || BASE_PATH + 'scramjet/scramjet.wasm.wasm';

  const isUvPath =
    (uvSw && uvSw.route(event)) ||
    reqUrl.pathname.startsWith(uvPrefix) ||
    reqUrl.pathname.includes('/uv/service/');

  const isScramjetPath =
    reqUrl.pathname.startsWith(sjPrefix) ||
    reqUrl.pathname === sjWasmPath ||
    reqUrl.pathname.includes('/scramjet/service/') ||
    (reqUrl.pathname.startsWith(BASE_PATH + 'scramjet/') && !/\.(?:js|mjs|json|map)$/i.test(reqUrl.pathname));

  const hasProxyReferrer =
    Boolean(event.request.referrer) &&
    (event.request.referrer.includes('/uv/service/') || event.request.referrer.includes('/scramjet/'));

  if (!isUvPath && !isScramjetPath && !hasProxyReferrer) {
    return;
  }

  event.respondWith(
    (async () => {
      // 1. Route to Official UVServiceWorker
      if (isUvPath && uvSw && uvSw.route(event)) {
        try {
          const uvRes = await uvSw.fetch(event);
          if (!(await isInternalEngineErrorResponse(uvRes, 'ultraviolet'))) {
            return stripFrameBlockingHeaders(uvRes);
          }
        } catch {
          // Fall through to Bare v3 fallback below
        }
      }

      // 2. Route to Official ScramjetServiceWorker
      if (isScramjetPath && scramjetSw) {
        try {
          await ensureScramjetSwReady();
          if (scramjetSw.config && scramjetSw.route(event)) {
            const sjRes = await scramjetSw.fetch(event);
            if (!(await isInternalEngineErrorResponse(sjRes, 'scramjet'))) {
              return stripFrameBlockingHeaders(sjRes);
            }
          }
        } catch {
          // Fall through to Bare v3 fallback below
        }
      }

      // 3. Fallback handler (e.g. if BareMux SharedWorker isn't supported or leaked root-relative subresource)
      let routeInfo = extractTargetFromPath(reqUrl);
      if (!routeInfo && hasProxyReferrer) {
        routeInfo = extractTargetFromRefererOrClient(event.request, reqUrl);
      }
      if (!routeInfo || !routeInfo.targetUrl) {
        return fetch(event.request);
      }

      let cleanTarget = String(routeInfo.targetUrl).trim();
      if (!/^https?:\/\//i.test(cleanTarget)) {
        cleanTarget = 'https://' + cleanTarget;
      }

      const engine = routeInfo.engine || activeConfig.engine || 'scramjet';
      try {
        const targetObj = new URL(cleanTarget);
        if (event.clientId && (event.request.mode === 'navigate' || event.request.destination === 'document' || event.request.destination === 'iframe')) {
          clientSessionMap.set(event.clientId, { origin: targetObj.origin, href: targetObj.href, engine });
        }
      } catch {
        // ignore
      }

      const upstream = await fetchUpstreamViaBareAndRelays(cleanTarget, event.request);
      if (upstream && upstream.buffer) {
        const cType = (upstream.contentType || '').toLowerCase();
        const finalUrl = upstream.finalUrl || cleanTarget;
        const outHeaders = {
          'Content-Type': upstream.contentType || 'application/octet-stream',
          'Access-Control-Allow-Origin': '*',
          'Cross-Origin-Resource-Policy': 'cross-origin',
          'X-Glasispect-SW': SW_VERSION,
          'X-Proxy-Engine': engine,
          'X-Wisp-Transport': upstream.transport || activeConfig.bareServer,
        };

        if (cType.includes('text/html') || cType.includes('application/xhtml+xml')) {
          const rawHtml = new TextDecoder('utf-8').decode(upstream.buffer);
          const rewritten = rewriteHtmlDocument(rawHtml, finalUrl, engine, activeConfig.wispServer);
          outHeaders['Content-Type'] = 'text/html; charset=utf-8';
          return new Response(rewritten, { status: 200, headers: outHeaders });
        }

        if (cType.includes('text/css') || /\.css(\?|$)/i.test(finalUrl)) {
          const rawCss = new TextDecoder('utf-8').decode(upstream.buffer);
          const rewrittenCss = rewriteCssUrls(rawCss, finalUrl, engine);
          outHeaders['Content-Type'] = 'text/css; charset=utf-8';
          return new Response(rewrittenCss, { status: 200, headers: outHeaders });
        }

        return new Response(upstream.buffer, { status: upstream.status || 200, headers: outHeaders });
      }

      return new Response(
        `<!DOCTYPE html><html lang="ja"><head><meta charset="utf-8"><style>body{margin:0;background:#090d16;color:#f8fafc;font-family:system-ui,sans-serif;display:flex;align-items:center;justify-content:center;height:100vh}.card{max-width:520px;padding:28px;background:rgba(15,23,42,.9);border-top:2px solid #06b6d4}h3{margin:0 0 8px;color:#38bdf8}p{font-size:13px;color:#94a3b8;line-height:1.6}.meta{font-family:monospace;font-size:11px;color:#67e8f9;background:rgba(0,0,0,.4);padding:8px 10px;margin:12px 0;word-break:break-all}button{padding:8px 16px;background:#06b6d4;color:#000;border:0;font-weight:700;cursor:pointer;font-size:12px}</style></head><body><div class="card"><h3>${engine.toUpperCase()} Proxy Tunnel</h3><p>ターゲットへの接続がタイムアウトしたか、アクセスが制限されています。</p><div class="meta">Target: ${cleanTarget}<br/>Wisp: ${activeConfig.wispServer}<br/>Bare: ${activeConfig.bareServer}</div><button onclick="window.location.reload()">再試行</button></div></body></html>`,
        { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
      );
    })()
  );
});
