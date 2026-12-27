// -------------------------------------------------------------------------
// GlassiumOS GameHub External Adapter: TGLSC-CDN (Step 12-2)
// Endpoint: https://glseries.net/api/cdn (configurable via source settings)
// Security: Strict https:// validation, sandbox="allow-scripts" (no
// allow-same-origin), honest reachability probe (no silent 404 blank frames),
// and preserves TGLSC's built-in player footer as specified.
// -------------------------------------------------------------------------

import { normalizeGameCategory, sanitizeHttpsUrl } from '../sourceStorage';
import type { GameSourceAdapter, NormalizedGameEntry, ResolvedPlayTarget } from '../types';

export const TGLSC_DEFAULT_ENDPOINT = 'https://glseries.net/api/cdn';
export const TGLSC_CACHE_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours (stale-while-revalidate)

interface TglscRawItem {
  id?: string | number;
  title?: string;
  category?: string;
  status?: string | null;
  type?: string;
  slug?: string;
  thumbnail?: string;
  game_url?: string;
  embed_url?: string;
}

interface TglscApiResponse {
  success?: boolean;
  total?: number;
  cdn_proxy_path?: string;
  data?: TglscRawItem[];
}

function getOriginFromEndpoint(endpoint: string): string {
  try {
    return new URL(endpoint).origin;
  } catch {
    return 'https://glseries.net';
  }
}

export const tglscCdnAdapter: GameSourceAdapter = {
  meta: {
    id: 'tglsc-cdn',
    label: 'TGLSC-CDN',
    labelJa: 'TGLSC-CDN（外部）',
    shortBadge: 'TGLSC',
    description: 'External hosted game catalog API (~200 web titles). Endpoint is configurable if the default mirror changes.',
    descriptionJa: '外部ホスト型ゲームカタログ API（約200本）。配信ミラー変更時は設定からエンドポイント URL を差し替え可能です。',
    isExternal: true,
    defaultEnabled: true,
    defaultEndpoint: TGLSC_DEFAULT_ENDPOINT,
    endpointHint: 'https://glseries.net/api/cdn',
    rightsNotice: 'External third-party catalog. Rights to listed games are not guaranteed by GlassiumOS.',
    rightsNoticeJa: '外部サードパーティカタログです。掲載ゲームの権利は GlassiumOS では保証されません。',
    badgeColor: '#a78bfa',
  },
  cacheTtlMs: TGLSC_CACHE_TTL_MS,

  async fetchCatalog({ endpoint, signal }) {
    const resolvedEndpoint = sanitizeHttpsUrl(endpoint) || TGLSC_DEFAULT_ENDPOINT;
    const baseOrigin = getOriginFromEndpoint(resolvedEndpoint);

    const timeoutSignal =
      typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(10000) : undefined;
    const combinedSignal =
      signal && timeoutSignal && typeof AbortSignal.any === 'function'
        ? AbortSignal.any([signal, timeoutSignal])
        : signal || timeoutSignal;

    const res = await fetch(resolvedEndpoint, {
      method: 'GET',
      mode: 'cors',
      credentials: 'omit',
      signal: combinedSignal,
    });

    if (!res.ok) {
      throw new Error(`TGLSC-CDN HTTP ${res.status}`);
    }

    const json = (await res.json()) as TglscApiResponse | TglscRawItem[];
    const rawList = Array.isArray(json)
      ? json
      : Array.isArray(json?.data)
      ? json.data
      : [];

    if (!Array.isArray(rawList) || rawList.length === 0) {
      throw new Error('TGLSC-CDN returned an empty catalog');
    }

    const items: NormalizedGameEntry[] = [];
    let droppedCount = 0;

    for (const raw of rawList) {
      if (!raw || typeof raw !== 'object') {
        droppedCount += 1;
        continue;
      }

      const title = typeof raw.title === 'string' ? raw.title.trim() : '';
      const rawEmbed =
        typeof raw.embed_url === 'string' && raw.embed_url.trim()
          ? raw.embed_url.trim()
          : typeof raw.game_url === 'string' && raw.game_url.trim()
          ? raw.game_url.trim()
          : '';
      const embedUrl = sanitizeHttpsUrl(rawEmbed, baseOrigin);

      if (!title || !embedUrl) {
        droppedCount += 1;
        continue;
      }

      // Skip non-game app entries if explicitly marked type === 'app'
      if (typeof raw.type === 'string' && raw.type.toLowerCase() === 'app') {
        droppedCount += 1;
        continue;
      }

      const sourceGameId = String(raw.id ?? raw.slug ?? title.toLowerCase().replace(/[^a-z0-9]+/g, '-')).trim();
      if (!sourceGameId) {
        droppedCount += 1;
        continue;
      }

      const rawCategory = typeof raw.category === 'string' ? raw.category.trim() : '';
      const category = normalizeGameCategory(rawCategory);
      const thumbnailUrl = sanitizeHttpsUrl(raw.thumbnail, baseOrigin);
      const slug = typeof raw.slug === 'string' && raw.slug.trim() ? raw.slug.trim() : undefined;
      const status =
        raw.status === 'popular' || raw.status === 'new' ? raw.status : null;

      const tags: string[] = ['TGLSC-CDN', category];
      if (rawCategory && rawCategory.toLowerCase() !== category.toLowerCase()) {
        tags.push(rawCategory);
      }
      if (status) tags.push(status);

      items.push({
        uid: `tglsc-cdn:${sourceGameId}`,
        sourceId: 'tglsc-cdn',
        sourceGameId,
        title,
        slug,
        category,
        rawCategory: rawCategory || undefined,
        thumbnailUrl,
        embedUrl,
        mirrorUrls: [embedUrl],
        playMode: 'iframe-url',
        status,
        engineType: 'HTML5',
        shortDescription: `${rawCategory || category} web game from external TGLSC-CDN.`,
        shortDescriptionJa: `外部ソース TGLSC-CDN の ${rawCategory || category} Web ゲーム。`,
        fullDescription: `Hosted externally by TGLSC-CDN (${baseOrigin}). Runs inside a sandboxed cross-origin iframe without parent-origin access.`,
        fullDescriptionJa: `外部ソース TGLSC-CDN（${baseOrigin}）から配信されるゲームです。親オリジン権限なしの隔離 iframe 内で実行されます。`,
        controls: 'Keyboard / Mouse (see in-game instructions)',
        controlsJa: 'キーボード / マウス操作（ゲーム内案内に準拠）',
        tags,
        accentHex: '#a78bfa',
        isRecommended: status === 'popular',
      });
    }

    return {
      items,
      droppedCount,
      fetchedAt: Date.now(),
      endpointUsed: resolvedEndpoint,
    };
  },

  /**
   * Honest direct reachability check before mounting the external iframe.
   * - If CORS allows reading HTTP status and upstream returns 4xx/5xx (e.g. 404),
   *   immediately surfaces a clear error rather than rendering a blank/404 frame.
   * - If CORS blocks header inspection (TypeError), allows direct cross-origin
   *   iframe mount while relying on GameHub's load/timeout/recovery banner.
   */
  async resolvePlayTarget(entry, { signal }): Promise<ResolvedPlayTarget> {
    const safeUrl = sanitizeHttpsUrl(entry.embedUrl);
    if (!safeUrl) {
      return {
        kind: 'error',
        reason: 'Invalid or non-HTTPS embed URL.',
        reasonJa: '無効な配信 URL（HTTPS 以外）のため再生できません。',
      };
    }

    try {
      const timeoutSignal =
        typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(5000) : undefined;
      const combinedSignal =
        signal && timeoutSignal && typeof AbortSignal.any === 'function'
          ? AbortSignal.any([signal, timeoutSignal])
          : signal || timeoutSignal;

      const res = await fetch(safeUrl, {
        method: 'GET',
        mode: 'cors',
        credentials: 'omit',
        signal: combinedSignal,
      });

      if (!res.ok) {
        return {
          kind: 'error',
          statusCode: res.status,
          reason: `TGLSC-CDN upstream returned HTTP ${res.status} for this game path. You can swap the TGLSC-CDN endpoint in Source Settings or open the URL externally.`,
          reasonJa: `TGLSC-CDN の配信先が HTTP ${res.status} を返しました。配信元サーバー側でパスが停止している可能性があります。ソース設定から別ミラーのエンドポイントへ変更するか、外部タブで確認してください。`,
          openExternalUrl: safeUrl,
        };
      }

      return {
        kind: 'iframe-url',
        url: safeUrl,
        reachabilityChecked: true,
      };
    } catch {
      if (signal?.aborted) {
        return {
          kind: 'error',
          reason: 'Launch cancelled.',
          reasonJa: '起動がキャンセルされました。',
        };
      }
      // CORS-restricted cross-origin hosts throw TypeError on mode:'cors' fetch
      // even when directly iframe-embeddable. Mount directly with active watchdog.
      return {
        kind: 'iframe-url',
        url: safeUrl,
        reachabilityChecked: false,
      };
    }
  },
};
