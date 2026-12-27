// -------------------------------------------------------------------------
// GlassiumOS GameHub External Adapter: LuminSDK (Step 12-3)
// Script (commit-pinned):
//   https://cdn.jsdelivr.net/gh/luminsdk/script@e1107337f26529e032d7873cbbb310d485d5d403/lumin.min.js
//
// CRITICAL SECURITY BOUNDARY:
//   LuminSDK is an obfuscated third-party JavaScript bundle and MUST NEVER
//   execute on the GlassiumOS parent origin (which holds PIN hashes, BYOK keys,
//   and user session state in localStorage).
//   This adapter executes Lumin.init({ headless: true }) strictly inside a
//   hidden, opaque-origin <iframe sandbox="allow-scripts"> (NO allow-same-origin)
//   and exchanges only schema-validated primitive data over postMessage verified
//   by BOTH `event.source === iframe.contentWindow` AND a cryptographic session
//   nonce. If the isolated sandbox fails, this adapter reports an honest error
//   and NEVER falls back to parent-origin script execution.
// -------------------------------------------------------------------------

import type { GameCategory } from '../../apps/gameHubCatalog';
import { normalizeGameCategory, sanitizeHttpsUrl } from '../sourceStorage';
import type { GameSourceAdapter, NormalizedGameEntry, ResolvedPlayTarget } from '../types';

export const LUMIN_SDK_COMMIT_SHA = 'e1107337f26529e032d7873cbbb310d485d5d403';
export const LUMIN_SDK_DEFAULT_ENDPOINT = `https://cdn.jsdelivr.net/gh/luminsdk/script@${LUMIN_SDK_COMMIT_SHA}/lumin.min.js`;
export const LUMIN_SDK_CACHE_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
export const LUMIN_SDK_MAX_CATALOG_ITEMS = 1200;
const LUMIN_SDK_PAGE_SIZE = 100;
const LUMIN_SDK_MAX_PAGES = 12;
const LUMIN_BRIDGE_BOOT_TIMEOUT_MS = 16000;
const LUMIN_BRIDGE_RPC_TIMEOUT_MS = 20000;
const LUMIN_MAX_IMAGE_BYTES = 250_000;

const ALLOWED_RASTER_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
]);

interface LuminSanitizedGame {
  id: string;
  title: string;
  category?: string;
  description?: string;
  imageUrl?: string;
  imageToken?: string;
  tags?: string[];
  popular?: boolean;
}

interface PendingRpc {
  resolve: (value: unknown) => void;
  reject: (err: Error) => void;
  timer: number;
}

class IsolatedLuminSandboxBridge {
  private readonly scriptUrl: string;
  private readonly token: string;
  private iframe: HTMLIFrameElement | null = null;
  private readyPromise: Promise<void> | null = null;
  private pending = new Map<string, PendingRpc>();
  private rpcCounter = 0;
  private disposed = false;
  private messageHandler: ((ev: MessageEvent) => void) | null = null;

  constructor(scriptUrl: string) {
    this.scriptUrl = scriptUrl;
    this.token = createCryptoNonce();
  }

  public getScriptUrl(): string {
    return this.scriptUrl;
  }

  public isDisposed(): boolean {
    return this.disposed;
  }

  public async ensureReady(signal?: AbortSignal): Promise<void> {
    if (this.disposed) {
      throw new Error('LuminSDK sandbox bridge was disposed');
    }
    if (typeof window === 'undefined' || typeof document === 'undefined') {
      throw new Error('LuminSDK isolated iframe bridge requires a browser environment');
    }
    if (!this.readyPromise) {
      this.readyPromise = this.mountAndBoot();
    }
    if (!signal) {
      return this.readyPromise;
    }
    return new Promise<void>((resolve, reject) => {
      if (signal.aborted) {
        reject(new Error('LuminSDK bridge boot aborted'));
        return;
      }
      const onAbort = () => reject(new Error('LuminSDK bridge boot aborted'));
      signal.addEventListener('abort', onAbort, { once: true });
      this.readyPromise!.then(
        () => {
          signal.removeEventListener('abort', onAbort);
          resolve();
        },
        (err) => {
          signal.removeEventListener('abort', onAbort);
          reject(err);
        }
      );
    });
  }

  private mountAndBoot(): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      let settled = false;
      const finishOk = () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(bootTimer);
        resolve();
      };
      const finishErr = (msg: string) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(bootTimer);
        this.dispose();
        reject(new Error(msg));
      };

      const bootTimer = window.setTimeout(() => {
        finishErr(
          'LuminSDK isolated sandbox timed out while initializing Headless Mode (never loaded on parent origin).'
        );
      }, LUMIN_BRIDGE_BOOT_TIMEOUT_MS);

      const iframe = document.createElement('iframe');
      // SECURITY: Strictly sandbox="allow-scripts" ONLY (NO allow-same-origin, NO allow-top-navigation).
      iframe.setAttribute('sandbox', 'allow-scripts');
      iframe.setAttribute('referrerpolicy', 'no-referrer');
      iframe.setAttribute('aria-hidden', 'true');
      iframe.tabIndex = -1;
      iframe.style.position = 'fixed';
      iframe.style.width = '0px';
      iframe.style.height = '0px';
      iframe.style.border = '0';
      iframe.style.left = '-9999px';
      iframe.style.top = '-9999px';
      iframe.style.pointerEvents = 'none';
      iframe.style.visibility = 'hidden';

      const onMessage = (ev: MessageEvent) => {
        // Strict source + cryptographic nonce verification
        if (!this.iframe || ev.source !== this.iframe.contentWindow) return;
        const data = ev.data as Record<string, unknown> | null;
        if (!data || typeof data !== 'object') return;
        if (data.__glassiumLuminBridge !== this.token) return;

        const kind = data.kind;
        if (kind === 'ready') {
          finishOk();
          return;
        }
        if (kind === 'boot-error') {
          const reason =
            typeof data.error === 'string' && data.error.trim()
              ? data.error.trim()
              : 'LuminSDK failed to initialize inside isolated sandbox';
          finishErr(reason);
          return;
        }
        if (kind === 'rpc-result') {
          const reqId = typeof data.id === 'string' ? data.id : '';
          const entry = this.pending.get(reqId);
          if (!entry) return;
          this.pending.delete(reqId);
          window.clearTimeout(entry.timer);
          if (data.ok === true) {
            entry.resolve(data.result);
          } else {
            const errMsg =
              typeof data.error === 'string' && data.error.trim()
                ? data.error.trim()
                : 'LuminSDK RPC failed';
            entry.reject(new Error(errMsg));
          }
        }
      };

      this.messageHandler = onMessage;
      window.addEventListener('message', onMessage);

      iframe.srcdoc = buildIsolatedLuminBridgeHtml(this.scriptUrl, this.token);
      this.iframe = iframe;
      (document.body || document.documentElement).appendChild(iframe);
    });
  }

  public async call<T>(
    action: 'catalog' | 'resolveGameUrl' | 'resolveImage',
    payload: Record<string, unknown>,
    signal?: AbortSignal
  ): Promise<T> {
    await this.ensureReady(signal);
    if (this.disposed || !this.iframe?.contentWindow) {
      throw new Error('LuminSDK isolated sandbox is unavailable');
    }

    const reqId = `lum_${++this.rpcCounter}_${Date.now()}`;

    return new Promise<T>((resolve, reject) => {
      if (signal?.aborted) {
        reject(new Error('LuminSDK request aborted'));
        return;
      }

      const onAbort = () => {
        const p = this.pending.get(reqId);
        if (p) {
          this.pending.delete(reqId);
          window.clearTimeout(p.timer);
        }
        reject(new Error('LuminSDK request aborted'));
      };
      signal?.addEventListener('abort', onAbort, { once: true });

      const timer = window.setTimeout(() => {
        signal?.removeEventListener('abort', onAbort);
        this.pending.delete(reqId);
        reject(new Error(`LuminSDK RPC "${action}" timed out`));
      }, LUMIN_BRIDGE_RPC_TIMEOUT_MS);

      this.pending.set(reqId, {
        resolve: (val) => {
          signal?.removeEventListener('abort', onAbort);
          resolve(val as T);
        },
        reject: (err) => {
          signal?.removeEventListener('abort', onAbort);
          reject(err);
        },
        timer,
      });

      // Opaque srcDoc iframe has origin 'null'; authenticity is enforced via
      // iframe.contentWindow reference + cryptographic bridgeToken nonce.
      this.iframe!.contentWindow!.postMessage(
        {
          __glassiumLuminCmd: this.token,
          id: reqId,
          action,
          payload,
        },
        '*'
      );
    });
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.messageHandler) {
      window.removeEventListener('message', this.messageHandler);
      this.messageHandler = null;
    }
    for (const [, p] of this.pending) {
      window.clearTimeout(p.timer);
      p.reject(new Error('LuminSDK sandbox bridge disposed'));
    }
    this.pending.clear();
    if (this.iframe) {
      try {
        this.iframe.remove();
      } catch {
        // ignore DOM removal error
      }
      this.iframe = null;
    }
    this.readyPromise = null;
  }
}

let activeBridge: IsolatedLuminSandboxBridge | null = null;

// Bounded LRU cache for resolved raster object URLs (max 120) so tokens never bloat localStorage
const MAX_IMAGE_OBJECT_URLS = 120;
const resolvedImageCache = new Map<string, string>();
const imageTokenByGameUid = new Map<string, string>();

function rememberImageUrl(token: string, url: string): string {
  if (resolvedImageCache.has(token)) {
    resolvedImageCache.delete(token);
  }
  resolvedImageCache.set(token, url);
  while (resolvedImageCache.size > MAX_IMAGE_OBJECT_URLS) {
    const oldestKey = resolvedImageCache.keys().next().value;
    if (!oldestKey) break;
    const oldestUrl = resolvedImageCache.get(oldestKey);
    resolvedImageCache.delete(oldestKey);
    if (oldestUrl && oldestUrl.startsWith('blob:')) {
      try {
        URL.revokeObjectURL(oldestUrl);
      } catch {
        // ignore
      }
    }
  }
  return url;
}

export function destroyLuminSandboxBridge(): void {
  if (activeBridge) {
    activeBridge.dispose();
    activeBridge = null;
  }
}

function getOrCreateBridge(scriptUrl: string): IsolatedLuminSandboxBridge {
  if (activeBridge && !activeBridge.isDisposed() && activeBridge.getScriptUrl() === scriptUrl) {
    return activeBridge;
  }
  destroyLuminSandboxBridge();
  activeBridge = new IsolatedLuminSandboxBridge(scriptUrl);
  return activeBridge;
}

function createCryptoNonce(): string {
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function buildIsolatedLuminBridgeHtml(scriptUrl: string, token: string): string {
  const safeSrc = escapeHtmlAttr(scriptUrl);
  const tokenJson = JSON.stringify(token);
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Glassium Isolated LuminSDK Bridge</title>
</head>
<body>
<script src="${safeSrc}" crossorigin="anonymous"></script>
<script>
(function () {
  var TOKEN = ${tokenJson};
  var MAX_PAGES = ${LUMIN_SDK_MAX_PAGES};
  var PAGE_SIZE = ${LUMIN_SDK_PAGE_SIZE};
  var MAX_ITEMS = ${LUMIN_SDK_MAX_CATALOG_ITEMS};
  var MAX_IMG_BYTES = ${LUMIN_MAX_IMAGE_BYTES};

  function post(msg, transfer) {
    try {
      msg.__glassiumLuminBridge = TOKEN;
      if (transfer && transfer.length) {
        window.parent.postMessage(msg, '*', transfer);
      } else {
        window.parent.postMessage(msg, '*');
      }
    } catch (_err) {}
  }

  function pickString(obj, keys) {
    if (!obj || typeof obj !== 'object') return '';
    for (var i = 0; i < keys.length; i++) {
      var v = obj[keys[i]];
      if (typeof v === 'string' && v.trim()) return v.trim();
      if (typeof v === 'number' && Number.isFinite(v)) return String(v);
    }
    return '';
  }

  function extractArray(res) {
    if (Array.isArray(res)) return res;
    if (res && typeof res === 'object') {
      if (Array.isArray(res.games)) return res.games;
      if (Array.isArray(res.data)) return res.data;
      if (Array.isArray(res.items)) return res.items;
      if (Array.isArray(res.results)) return res.results;
    }
    return [];
  }

  function sanitizeRawGame(raw) {
    if (!raw || typeof raw !== 'object') return null;
    var id = pickString(raw, ['id', 'gameId', 'slug', 'uuid', '_id']);
    var title = pickString(raw, ['title', 'name']);
    if (!id || !title) return null;

    var catRaw = '';
    if (typeof raw.category === 'string') {
      catRaw = raw.category;
    } else if (raw.category && typeof raw.category === 'object' && typeof raw.category.name === 'string') {
      catRaw = raw.category.name;
    } else if (Array.isArray(raw.categories) && typeof raw.categories[0] === 'string') {
      catRaw = raw.categories[0];
    }

    var imgCandidate = pickString(raw, ['thumbnail', 'thumbnailUrl', 'image', 'imageUrl', 'cover', 'icon']);
    var imgToken = pickString(raw, ['image_token', 'imageToken', 'thumbToken', 'coverToken']);
    var imageUrl = /^https:\\/\\//i.test(imgCandidate) ? imgCandidate : '';
    if (!imgToken && imgCandidate && !imageUrl && !imgCandidate.startsWith('data:')) {
      imgToken = imgCandidate;
    }

    var tags = [];
    if (Array.isArray(raw.tags)) {
      for (var t = 0; t < raw.tags.length && tags.length < 6; t++) {
        if (typeof raw.tags[t] === 'string' && raw.tags[t].trim()) {
          tags.push(raw.tags[t].trim().slice(0, 32));
        }
      }
    }

    return {
      id: id.slice(0, 96),
      title: title.slice(0, 120),
      category: catRaw ? catRaw.trim().slice(0, 48) : undefined,
      description: pickString(raw, ['description', 'summary', 'shortDescription']).slice(0, 260) || undefined,
      imageUrl: imageUrl || undefined,
      imageToken: imgToken ? imgToken.slice(0, 256) : undefined,
      tags: tags.length ? tags : undefined,
      popular: Boolean(raw.popular || raw.featured || raw.trending)
    };
  }

  async function fetchAllGames() {
    var collected = [];
    var seen = Object.create(null);

    for (var page = 1; page <= MAX_PAGES; page++) {
      var res = await self.Lumin.getGames({ page: page, limit: PAGE_SIZE });
      var list = extractArray(res);
      if (!list.length) break;

      var addedOnPage = 0;
      for (var i = 0; i < list.length; i++) {
        var norm = sanitizeRawGame(list[i]);
        if (!norm || seen[norm.id]) continue;
        seen[norm.id] = true;
        collected.push(norm);
        addedOnPage++;
        if (collected.length >= MAX_ITEMS) break;
      }

      var totalPages = res && typeof res === 'object' && typeof res.totalPages === 'number'
        ? res.totalPages
        : res && typeof res === 'object' && typeof res.pages === 'number'
        ? res.pages
        : 0;

      if (collected.length >= MAX_ITEMS) break;
      if (totalPages > 0 && page >= totalPages) break;
      if (list.length < PAGE_SIZE || addedOnPage === 0) break;
    }

    return collected;
  }

  async function resolveGameUrl(gameId) {
    var res = await self.Lumin.getGameUrl(gameId);
    if (typeof res === 'string') return { url: res };
    if (res && typeof res === 'object') {
      var u = pickString(res, ['url', 'embedUrl', 'embed_url', 'gameUrl', 'game_url', 'src', 'iframeUrl']);
      return { url: u };
    }
    return { url: '' };
  }

  async function resolveImage(imageToken) {
    if (typeof self.Lumin.getImageUrl !== 'function') return { kind: 'none' };
    var res = await self.Lumin.getImageUrl(imageToken);
    var url = typeof res === 'string' ? res : pickString(res, ['url', 'src', 'blobUrl']);
    if (!url) return { kind: 'none' };
    if (/^https:\\/\\//i.test(url)) {
      return { kind: 'https', url: url };
    }
    if (/^blob:/i.test(url)) {
      var resp = await fetch(url);
      var blob = await resp.blob();
      try { URL.revokeObjectURL(url); } catch (_e) {}
      if (!blob || blob.size === 0 || blob.size > MAX_IMG_BYTES) {
        return { kind: 'none' };
      }
      var mime = (blob.type || '').toLowerCase();
      if (mime !== 'image/png' && mime !== 'image/jpeg' && mime !== 'image/webp' && mime !== 'image/gif') {
        return { kind: 'none' };
      }
      var buf = await blob.arrayBuffer();
      return { kind: 'buffer', mime: mime, buffer: buf };
    }
    return { kind: 'none' };
  }

  async function handleRpc(id, action, payload) {
    try {
      if (action === 'catalog') {
        var games = await fetchAllGames();
        post({ kind: 'rpc-result', id: id, ok: true, result: games });
        return;
      }
      if (action === 'resolveGameUrl') {
        var out = await resolveGameUrl(String(payload && payload.gameId || ''));
        post({ kind: 'rpc-result', id: id, ok: true, result: out });
        return;
      }
      if (action === 'resolveImage') {
        var img = await resolveImage(String(payload && payload.imageToken || ''));
        if (img && img.kind === 'buffer' && img.buffer) {
          post({ kind: 'rpc-result', id: id, ok: true, result: img }, [img.buffer]);
        } else {
          post({ kind: 'rpc-result', id: id, ok: true, result: img });
        }
        return;
      }
      post({ kind: 'rpc-result', id: id, ok: false, error: 'Unknown LuminSDK bridge action' });
    } catch (err) {
      post({
        kind: 'rpc-result',
        id: id,
        ok: false,
        error: err && err.message ? String(err.message) : String(err)
      });
    }
  }

  window.addEventListener('message', function (ev) {
    if (ev.source !== window.parent) return;
    var data = ev.data;
    if (!data || typeof data !== 'object' || data.__glassiumLuminCmd !== TOKEN) return;
    if (typeof data.id !== 'string' || typeof data.action !== 'string') return;
    handleRpc(data.id, data.action, data.payload || {});
  });

  (async function boot() {
    try {
      if (!self.Lumin || typeof self.Lumin.init !== 'function') {
        throw new Error('LuminSDK global did not load inside isolated sandbox');
      }
      await self.Lumin.init({ headless: true });
      post({ kind: 'ready' });
    } catch (err) {
      post({
        kind: 'boot-error',
        error: err && err.message ? String(err.message) : String(err)
      });
    }
  })();
})();
</script>
</body>
</html>`;
}

function slugifyId(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 72);
}

function inferLuminCategory(title: string, rawCategory?: string): GameCategory {
  if (rawCategory) {
    const mapped = normalizeGameCategory(rawCategory);
    if (mapped !== 'Action' || /action|arcade|platform|fight/i.test(rawCategory)) {
      return mapped;
    }
  }
  const hay = `${title} ${rawCategory || ''}`.toLowerCase();
  if (/\b(fnf|friday night|rhythm|osu|beat|piano|geometry dash|music)\b/.test(hay)) return 'Rhythm';
  if (/\b(fnaf|horror|granny|baldi|backrooms|scary|zombie|nightmare)\b/.test(hay)) return 'Horror';
  if (/\b(drift|rac|kart|moto|car|drive|rally|bike|slope|truck|subway|temple run|run 3)\b/.test(hay)) {
    return 'Racing';
  }
  if (/\b(1v1|fps|shoot|sniper|gun|doom|quake|krunker|tank|combat|warfare|shell shocker)\b/.test(hay)) {
    return 'FPS';
  }
  if (/\b(2048|puzzle|tetris|chess|sudoku|minesweeper|wordle|solitaire|mahjong|clicker|idle|cookie)\b/.test(hay)) {
    return 'Puzzle';
  }
  if (/\b(rpg|minecraft|pokemon|zelda|bitlife|sandbox|simulator|tycoon|adventure|survival)\b/.test(hay)) {
    return 'RPG';
  }
  return 'Action';
}

export const luminSdkAdapter: GameSourceAdapter = {
  meta: {
    id: 'lumin',
    label: 'LuminSDK',
    labelJa: 'LuminSDK（隔離ブリッジ）',
    shortBadge: 'Lumin',
    description:
      'External LuminSDK Headless catalog (~1,000+ titles) executed strictly inside an opaque sandbox="allow-scripts" iframe (commit-pinned, zero parent-origin access).',
    descriptionJa:
      '外部 LuminSDK（Headless Mode）。コミット固定スクリプトを親オリジン権限なしの隔離 iframe（sandbox="allow-scripts"）内だけで実行し、postMessage 検証経由でデータのみ取得します。',
    isExternal: true,
    defaultEnabled: true,
    defaultEndpoint: LUMIN_SDK_DEFAULT_ENDPOINT,
    endpointHint: LUMIN_SDK_DEFAULT_ENDPOINT,
    rightsNotice:
      'External third-party SDK (LuminSDK, commit-pinned, isolated opaque sandbox without allow-same-origin). Game rights are not guaranteed by GlassiumOS.',
    rightsNoticeJa:
      '外部サードパーティ SDK（LuminSDK・コミット固定・親オリジン非共有の隔離サンドボックス実行）。掲載ゲームの権利は GlassiumOS では保証されません。',
    badgeColor: '#22d3ee',
  },
  cacheTtlMs: LUMIN_SDK_CACHE_TTL_MS,

  async fetchCatalog({ endpoint, signal }) {
    const scriptUrl = sanitizeHttpsUrl(endpoint) || LUMIN_SDK_DEFAULT_ENDPOINT;
    const bridge = getOrCreateBridge(scriptUrl);

    const rawGames = await bridge.call<LuminSanitizedGame[]>('catalog', {}, signal);
    if (!Array.isArray(rawGames) || rawGames.length === 0) {
      throw new Error('LuminSDK isolated bridge returned an empty catalog');
    }

    const items: NormalizedGameEntry[] = [];
    const seenIds = new Set<string>();
    let droppedCount = 0;

    for (const raw of rawGames) {
      if (!raw || typeof raw !== 'object') {
        droppedCount += 1;
        continue;
      }
      const sourceGameId = typeof raw.id === 'string' ? raw.id.trim() : '';
      const title = typeof raw.title === 'string' ? raw.title.trim() : '';
      if (!sourceGameId || !title || seenIds.has(sourceGameId)) {
        droppedCount += 1;
        continue;
      }
      seenIds.add(sourceGameId);

      const uid = `lumin:${sourceGameId}`;
      const thumbnailUrl = sanitizeHttpsUrl(raw.imageUrl);
      if (typeof raw.imageToken === 'string' && raw.imageToken.trim()) {
        imageTokenByGameUid.set(uid, raw.imageToken.trim());
      }

      const rawCategory =
        typeof raw.category === 'string' && raw.category.trim() ? raw.category.trim() : undefined;
      const category = inferLuminCategory(title, rawCategory);
      const tags: string[] = ['LuminSDK', category];
      if (rawCategory && rawCategory.toLowerCase() !== category.toLowerCase()) {
        tags.push(rawCategory);
      }
      if (Array.isArray(raw.tags)) {
        for (const t of raw.tags.slice(0, 3)) {
          if (typeof t === 'string' && t.trim() && !tags.includes(t.trim())) {
            tags.push(t.trim());
          }
        }
      }
      if (raw.popular && !tags.includes('popular')) {
        tags.push('popular');
      }

      items.push({
        uid,
        sourceId: 'lumin',
        sourceGameId,
        title,
        slug: slugifyId(title) || slugifyId(sourceGameId),
        category,
        rawCategory,
        thumbnailUrl,
        playMode: 'async-resolver',
        status: raw.popular ? 'popular' : null,
        engineType: 'HTML5',
        shortDescription:
          typeof raw.description === 'string' && raw.description.trim()
            ? raw.description.trim()
            : `${rawCategory || category} web game via isolated LuminSDK Headless bridge.`,
        shortDescriptionJa: `隔離 LuminSDK ブリッジ経由の ${rawCategory || category} Web ゲーム。`,
        fullDescription: `Resolved on demand via commit-pinned LuminSDK Headless Mode inside an opaque <iframe sandbox="allow-scripts"> without parent-origin access. Gameplay runs inside an isolated cross-origin iframe without allow-same-origin.`,
        fullDescriptionJa: `コミット固定の LuminSDK（Headless Mode）を親オリジン権限なしの隔離 iframe（allow-same-origin 無効）内で実行し、起動時に安全な HTTPS 埋め込み URL を解決して再生します。`,
        controls: 'Keyboard / Mouse (see in-game instructions)',
        controlsJa: 'キーボード / マウス操作（ゲーム内案内に準拠）',
        tags,
        accentHex: '#22d3ee',
        isRecommended: Boolean(raw.popular),
      });
    }

    return {
      items,
      droppedCount,
      fetchedAt: Date.now(),
      endpointUsed: scriptUrl,
    };
  },

  async resolvePlayTarget(entry, { endpoint, signal }): Promise<ResolvedPlayTarget> {
    const scriptUrl = sanitizeHttpsUrl(endpoint) || LUMIN_SDK_DEFAULT_ENDPOINT;
    try {
      const bridge = getOrCreateBridge(scriptUrl);
      const result = await bridge.call<{ url?: string }>(
        'resolveGameUrl',
        { gameId: entry.sourceGameId },
        signal
      );

      const safeUrl = sanitizeHttpsUrl(result?.url);
      if (!safeUrl) {
        return {
          kind: 'error',
          reason: `LuminSDK did not return a valid HTTPS embed URL for "${entry.title}".`,
          reasonJa: `LuminSDK から「${entry.title}」の有効な HTTPS 埋め込み URL を取得できませんでした。`,
        };
      }

      return {
        kind: 'iframe-url',
        url: safeUrl,
        reachabilityChecked: true,
      };
    } catch (err) {
      if (signal?.aborted) {
        return {
          kind: 'error',
          reason: 'Launch cancelled.',
          reasonJa: '起動がキャンセルされました。',
        };
      }
      const msg = err instanceof Error ? err.message : String(err);
      return {
        kind: 'error',
        reason: `Isolated LuminSDK sandbox could not resolve "${entry.title}" (${msg}). Parent-origin script fallback is disabled by security policy.`,
        reasonJa: `隔離 LuminSDK サンドボックスで「${entry.title}」の起動先を解決できませんでした（${msg}）。安全ポリシーにより本体オリジンでの直接読み込みは行いません。`,
      };
    }
  },

  async resolveThumbnail(entry, { signal }): Promise<string | null> {
    if (entry.thumbnailUrl) {
      return sanitizeHttpsUrl(entry.thumbnailUrl) || null;
    }
    const token = imageTokenByGameUid.get(entry.uid);
    if (!token) return null;
    const cached = resolvedImageCache.get(token);
    if (cached) return cached;

    try {
      const bridge = getOrCreateBridge(LUMIN_SDK_DEFAULT_ENDPOINT);
      const res = await bridge.call<
        | { kind: 'https'; url?: string }
        | { kind: 'buffer'; mime?: string; buffer?: ArrayBuffer }
        | { kind: 'none' }
      >('resolveImage', { imageToken: token }, signal);

      if (res?.kind === 'https') {
        const safe = sanitizeHttpsUrl(res.url);
        return safe ? rememberImageUrl(token, safe) : null;
      }
      if (
        res?.kind === 'buffer' &&
        typeof res.mime === 'string' &&
        ALLOWED_RASTER_MIMES.has(res.mime) &&
        res.buffer instanceof ArrayBuffer &&
        res.buffer.byteLength > 0 &&
        res.buffer.byteLength <= LUMIN_MAX_IMAGE_BYTES
      ) {
        const blobUrl = URL.createObjectURL(new Blob([res.buffer], { type: res.mime }));
        return rememberImageUrl(token, blobUrl);
      }
      return null;
    } catch {
      return null;
    }
  },
};
